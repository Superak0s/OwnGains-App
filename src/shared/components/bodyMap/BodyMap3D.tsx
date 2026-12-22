import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AccessibilityInfo,
  PixelRatio,
  StyleSheet,
  TouchableOpacity,
  View,
} from "react-native";
import { GLView, type ExpoWebGLRenderingContext } from "expo-gl";
import {
  Gesture,
  GestureDetector,
  GestureHandlerRootView,
} from "react-native-gesture-handler";
import { useFocusEffect } from "@react-navigation/native";
import { useAuth } from "@shared/context/AuthContext";
import { useTheme, type ThemeColors } from "@shared/context/ThemeContext";
import { loadFromStorage, STORAGE_KEYS } from "@shared/services/storage";
import type { RecoveryMuscleGroup } from "@shared/types";
import { toRgbHex } from "@utils/color";
import { Icon, type IconName } from "../Icon";
import { radius, space } from "../ui";
import {
  BODY_CENTER,
  VERTEX_FLOATS,
  VIEW_HEIGHT,
  getBodyMesh,
  pickMuscle,
  rotationOf,
  type BodyView,
} from "./bodyMesh";

const HEIGHT = 480;
const MAX_ZOOM = 5;
const MAX_PITCH = 0.9;
const RADIANS_PER_POINT = 0.011;
/** How far the upper body and the legs sit from the middle at the start zoom, in points. */
const HALF_BODY = 140;
const START_VIEW: BodyView = { yaw: -0.35, pitch: 0, zoom: 1.7, x: 0, y: HALF_BODY };
const OUTLINE_WIDTH = 2.4;
const BORDER_WIDTH = 3.2;
const EDGE_FADE = 22;
const SELECT_FADE_MS = 180;

// Neighbouring muscles differ in tone. The ones in neither list keep the middle tone.
const LIGHTER: readonly string[] = [
  "abs_upper", "biceps", "chest_upper", "hamstrings", "lower_back", "quads", "shoulders_side", "traps",
];
const DARKER: readonly string[] = [
  "abductors", "adductors", "back_upper", "neck", "obliques", "shoulders_front", "shoulders_rear", "triceps",
];

const VERTEX_SHADER = `
attribute vec3 aPosition;
attribute vec3 aNormal;
attribute vec2 aData;
attribute vec4 aSurface;
uniform mat3 uRotation;
uniform vec3 uCenter;
uniform vec2 uScale;
uniform vec2 uOffset;
uniform float uSide;
uniform vec3 uColors[GROUPS];
varying vec3 vNormal;
varying vec3 vColor;
varying vec4 vSurface;
varying float vFibre;
varying float vDepth;
void main() {
  vec3 side = vec3(uSide, 1.0, 1.0);
  vec3 p = uRotation * (aPosition * side - uCenter);
  gl_Position = vec4(p.xy * uScale + uOffset, -p.z * 0.0008, 1.0);
  vNormal = uRotation * (aNormal * side);
  vColor = uColors[int(aData.y + 0.5)];
  vSurface = aSurface;
  vFibre = aData.x;
  vDepth = 0.6 + p.z * 0.0008;
}`;

// vSurface is openness, then the distances in mm to the next muscle, crease and skin.
const FRAGMENT_SHADER = `
precision highp float;
varying vec3 vNormal;
varying vec3 vColor;
varying vec4 vSurface;
varying float vFibre;
varying float vDepth;
uniform vec3 uColors[GROUPS];
uniform vec3 uLight;
uniform vec3 uLines[2];
uniform float uPixels;
uniform float uWidth;
void main() {
  vec3 n = normalize(vNormal);
  if (n.z < 0.0) n = -n;
  float flesh = smoothstep(0.0, 34.0, vSurface.w);
  vec3 base = mix(uColors[0], vColor, flesh);
  float crease = mix(0.7, 1.0, smoothstep(0.0, 5.0, vSurface.y)) * mix(0.72, 1.0, smoothstep(0.0, 3.5, vSurface.z));
  float open = smoothstep(0.1, 0.85, vSurface.x) * mix(1.0, crease, flesh);
  float key = max(0.0, dot(n, vec3(-0.45, 0.57, 0.69)) * 0.72 + 0.28);
  float fill = 0.5 + 0.5 * dot(n, vec3(0.78, -0.1, 0.62));
  float light = (0.72 * key * key + 0.34 * fill) * mix(0.4, 1.0, open);
  float strands = sin(vFibre * 1.35) * 0.6 + sin(vFibre * 0.57 + 1.3) * 0.4;
  light *= 1.0 + 0.13 * strands * flesh * smoothstep(0.6, 2.0, uPixels) * smoothstep(1.0, 6.0, vSurface.y);
  vec3 color = mix(base * (0.26 + 0.36 * base), base, smoothstep(0.0, 0.85, light));
  float sheen = pow(max(0.0, dot(n, vec3(-0.25, 0.32, 0.914))), 18.0);
  float rim = pow(1.0 - n.z, 3.0) * smoothstep(-0.3, 0.7, n.y + 0.3 * n.x);
  color = mix(color, uLight, (0.2 * sheen + 0.22 * rim) * open);
  float width = min(uWidth, 3.1 * uPixels);
  float line = 1.0 - smoothstep(width - 0.7, width + 0.7, vSurface.y * uPixels);
  float seam = 1.0 - smoothstep(width * 0.4 - 0.7, width * 0.4 + 0.7, vSurface.z * uPixels);
  // The second line color takes over on muscles too close in color to the first.
  vec3 ink = mix(uLines[1], uLines[0], step(0.43, distance(vColor, uLines[0])));
  color = mix(color, ink, max(line, 0.3 * seam) * smoothstep(0.1, 0.7, flesh));
  gl_FragColor = vec4(color, vDepth);
}`;

const OUTLINE_VERTEX_SHADER = `
attribute vec2 aCorner;
varying vec2 vUv;
void main() {
  vUv = aCorner * 0.5 + 0.5;
  gl_Position = vec4(aCorner, 0.0, 1.0);
}`;

// The body texture holds the depth in alpha, 0 where there is no body.
const OUTLINE_FRAGMENT_SHADER = `
precision highp float;
varying vec2 vUv;
uniform sampler2D uBody;
uniform vec2 uStep;
uniform vec2 uFade;
uniform vec3 uLine;
void main() {
  vec4 body = texture2D(uBody, vUv);
  float inside = step(0.05, body.a);
  float edge = 0.0;
  float jump = 0.0;
  for (int i = 0; i < 12; i++) {
    float angle = float(i) * 0.5236;
    float near = texture2D(uBody, vUv + vec2(cos(angle), sin(angle)) * uStep).a;
    edge += abs(step(0.05, near) - inside);
    jump += smoothstep(0.02, 0.04, abs(near - body.a));
  }
  float line = max(min(edge / 4.0, 1.0), 0.8 * min(jump / 6.0, 1.0));
  vec2 margin = min(vUv, 1.0 - vUv) / uFade;
  float fade = smoothstep(0.0, 1.0, margin.x) * smoothstep(0.0, 1.0, margin.y);
  gl_FragColor = vec4(mix(body.rgb * inside, uLine, line), max(inside, line)) * fade;
}`;

type Rgb = readonly [number, number, number];

function rgb(color: string): Rgb {
  const n = Number.parseInt((toRgbHex(color) ?? "#808080").slice(1), 16);
  return [(n >> 16) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}

const mix = (a: Rgb, b: Rgb, t: number): Rgb => [
  a[0] + (b[0] - a[0]) * t,
  a[1] + (b[1] - a[1]) * t,
  a[2] + (b[2] - a[2]) * t,
];

function paletteOf(colors: ThemeColors) {
  const accent = rgb(colors.accent);
  const error = rgb(colors.error);
  // Dark themes use a pale error color, which reads as pink skin instead of muscle.
  const flesh = error[1] > 0.45 ? mix(error, [error[0], 0, 0], 0.5) : error;
  const grey = rgb(colors.textMuted);
  const contrast = Math.hypot(...accent.map((c, i) => c - flesh[i]));
  const [text, background] = [rgb(colors.textPrimary), rgb(colors.background)];
  const isDark = text[1] > background[1];
  const line = isDark ? background : text;
  // Selected muscles must stand out, so themes with a red accent get grey muscles.
  const isGrey = contrast < 0.45;
  const base = isDark && !isGrey ? mix(flesh, grey, 0.3) : flesh;
  const paleness = isGrey ? 0.34 : 0.28;
  const muscle = mix(isGrey ? grey : base, background, isDark ? 0.12 : paleness);
  const light = mix(isDark ? text : rgb(colors.surface), muscle, 0.25);
  return {
    accent,
    line,
    light,
    skin: mix(grey, background, 0.45),
    muscleOf(group: string) {
      if (LIGHTER.includes(group)) return mix(muscle, light, 0.09);
      return DARKER.includes(group) ? mix(muscle, line, 0.08) : muscle;
    },
  };
}

const clamp = (value: number, limit: number) =>
  Math.max(-limit, Math.min(limit, value));

function createProgram(gl: ExpoWebGLRenderingContext, vertex: string, fragment: string) {
  const program = gl.createProgram();
  for (const [type, source] of [
    [gl.VERTEX_SHADER, vertex],
    [gl.FRAGMENT_SHADER, fragment],
  ] as const) {
    const shader = gl.createShader(type);
    if (!shader) return null;
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
  }
  gl.linkProgram(program);
  return gl.getProgramParameter(program, gl.LINK_STATUS) ? program : null;
}

function createRenderer(gl: ExpoWebGLRenderingContext) {
  const mesh = getBodyMesh();
  const groups = String(mesh.groups.length);
  const program = createProgram(
    gl,
    VERTEX_SHADER.replace("GROUPS", groups),
    FRAGMENT_SHADER.replace("GROUPS", groups),
  );
  const outline = createProgram(gl, OUTLINE_VERTEX_SHADER, OUTLINE_FRAGMENT_SHADER);
  if (!program || !outline) return null;

  const bodyBuffer = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, bodyBuffer);
  gl.bufferData(gl.ARRAY_BUFFER, mesh.vertices, gl.STATIC_DRAW);
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, mesh.indices, gl.STATIC_DRAW);
  const cornerBuffer = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, cornerBuffer);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);

  const attribute = (
    owner: WebGLProgram,
    name: string,
    size: number,
    stride: number,
    offset: number,
  ) => {
    const location = gl.getAttribLocation(owner, name);
    return () => {
      gl.enableVertexAttribArray(location);
      gl.vertexAttribPointer(location, size, gl.FLOAT, false, stride * 4, offset * 4);
    };
  };
  const bodyAttributes = [
    attribute(program, "aPosition", 3, VERTEX_FLOATS, 0),
    attribute(program, "aNormal", 3, VERTEX_FLOATS, 3),
    attribute(program, "aData", 2, VERTEX_FLOATS, 6),
    attribute(program, "aSurface", 4, VERTEX_FLOATS, 8),
  ];
  const cornerAttribute = attribute(outline, "aCorner", 2, 2, 0);

  const texture = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, texture);
  for (const [name, value] of [
    [gl.TEXTURE_MIN_FILTER, gl.NEAREST],
    [gl.TEXTURE_MAG_FILTER, gl.NEAREST],
    [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE],
    [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE],
  ]) {
    gl.texParameteri(gl.TEXTURE_2D, name, value);
  }
  const depth = gl.createRenderbuffer();
  gl.bindRenderbuffer(gl.RENDERBUFFER, depth);
  const framebuffer = gl.createFramebuffer();
  let allocated = "";
  const allocate = (width: number, height: number) => {
    if (allocated === `${width}x${height}`) return;
    allocated = `${width}x${height}`;
    gl.texImage2D(
      gl.TEXTURE_2D, 0, gl.RGBA, width, height, 0, gl.RGBA, gl.UNSIGNED_BYTE, null,
    );
    gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT16, width, height);
    gl.framebufferTexture2D(
      gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0,
    );
    gl.framebufferRenderbuffer(
      gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, depth,
    );
  };

  gl.clearColor(0, 0, 0, 0);

  const uniform = (name: string) => gl.getUniformLocation(program, name);
  const uRotation = uniform("uRotation");
  const uScale = uniform("uScale");
  const uOffset = uniform("uOffset");
  const uSide = uniform("uSide");
  const uColors = uniform("uColors");
  const uPixels = uniform("uPixels");
  const uWidth = uniform("uWidth");
  const uLight = uniform("uLight");
  const uLines = uniform("uLines");
  const uStep = gl.getUniformLocation(outline, "uStep");
  const uFade = gl.getUniformLocation(outline, "uFade");
  const uLine = gl.getUniformLocation(outline, "uLine");
  gl.useProgram(program);
  gl.uniform3f(uniform("uCenter"), ...BODY_CENTER);

  return (
    view: BodyView,
    groupColors: readonly Rgb[],
    line: Rgb,
    light: Rgb,
    darkBorders: boolean,
  ) => {
    const width = gl.drawingBufferWidth;
    const height = gl.drawingBufferHeight;
    const r = rotationOf(view);
    const scale = (2 * view.zoom) / VIEW_HEIGHT;
    const pixels = PixelRatio.get() * 2;
    gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffer);
    allocate(width, height);
    gl.viewport(0, 0, width, height);
    gl.enable(gl.DEPTH_TEST);
    gl.useProgram(program);
    gl.bindBuffer(gl.ARRAY_BUFFER, bodyBuffer);
    bodyAttributes.forEach((bind) => bind());
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.uniformMatrix3fv(uRotation, false, [
      r[0], r[3], r[6], r[1], r[4], r[7], r[2], r[5], r[8],
    ]);
    gl.uniform2f(uScale, (scale * height) / width, scale);
    gl.uniform2f(uOffset, (view.x * pixels) / width, (-view.y * pixels) / height);
    gl.uniform3fv(uColors, groupColors.flat());
    gl.uniform1f(uPixels, (view.zoom * height) / VIEW_HEIGHT);
    gl.uniform1f(uWidth, (BORDER_WIDTH * PixelRatio.get()) / 2);
    gl.uniform3f(uLight, ...light);
    gl.uniform3fv(uLines, darkBorders ? [...line, ...light] : [...light, ...line]);
    for (const side of [1, -1]) {
      gl.uniform1f(uSide, side);
      gl.drawElements(gl.TRIANGLES, mesh.indices.length, gl.UNSIGNED_SHORT, 0);
    }

    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.disable(gl.DEPTH_TEST);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.useProgram(outline);
    gl.bindBuffer(gl.ARRAY_BUFFER, cornerBuffer);
    cornerAttribute();
    const reach = (OUTLINE_WIDTH * PixelRatio.get()) / 2;
    gl.uniform2f(uStep, reach / width, reach / height);
    // The whole body fits at zoom 1, so the fade only reaches its margin there.
    const fade = EDGE_FADE * Math.min(view.zoom, 2) * PixelRatio.get();
    gl.uniform2f(uFade, fade / 2 / width, fade / height);
    gl.uniform3f(uLine, ...line);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.endFrameEXP();
  };
}

interface BodyMap3DProps {
  readonly selected: readonly string[];
  readonly onPress: (muscle: RecoveryMuscleGroup) => void;
}

/**
 * A muscular body to turn, zoom and tap.
 *
 * @remarks
 * Screen readers can't reach muscles drawn on it, so pair it with a list of the same choices.
 */
export function BodyMap3D({ selected, onPress }: BodyMap3DProps): React.JSX.Element {
  const { colors } = useTheme();
  const { user } = useAuth();
  const userId = user?.id ?? null;
  const [darkBorders, setDarkBorders] = useState<boolean | null>(null);
  const reduceMotion = useRef(false);
  const view = useRef<BodyView>({ ...START_VIEW });
  const size = useRef({ width: 0, height: HEIGHT });
  const render = useRef<ReturnType<typeof createRenderer>>(null);
  const frame = useRef<number | null>(null);

  const palette = useMemo(() => {
    const { accent, light, line, muscleOf, skin } = paletteOf(colors);
    // "back_lower" and "lower_back" are both the lower back, and older entries hold either.
    const isSelected = (group: string) =>
      selected.includes(group) ||
      (group === "lower_back" && selected.includes("back_lower"));
    const groupColors = getBodyMesh().groups.map((group) => {
      if (!group) return skin;
      return isSelected(group) ? accent : muscleOf(group);
    });
    return { groupColors, light, line };
  }, [colors, selected]);
  const latest = useRef({ palette, darkBorders, selected, onPress });
  const shown = useRef(palette.groupColors);
  const fade = useRef({ from: palette.groupColors, start: 0 });

  const actions = useRef({
    /** Draws at once, because waiting for the next frame halves the frame rate while turning. */
    draw() {
      if (frame.current !== null) cancelAnimationFrame(frame.current);
      frame.current = null;
      const { darkBorders: dark, palette: next } = latest.current;
      if (dark === null) return;
      const { groupColors, light, line } = next;
      const { from, start } = fade.current;
      const t = Math.min((Date.now() - start) / SELECT_FADE_MS, 1);
      shown.current = groupColors.map((color, i) => mix(from[i], color, t));
      render.current?.(view.current, shown.current, line, light, dark);
      if (t < 1) frame.current = requestAnimationFrame(() => actions.current.draw());
    },
    move(next: Partial<BodyView>) {
      const v = Object.assign(view.current, next);
      v.zoom = Math.max(1, Math.min(MAX_ZOOM, v.zoom));
      v.pitch = clamp(v.pitch, MAX_PITCH);
      v.x = clamp(v.x, ((v.zoom - 1) * HEIGHT) / 4);
      v.y = clamp(v.y, ((v.zoom - 1) * HEIGHT) / 2);
      actions.current.draw();
    },
    /** Zooms while keeping the body point under (fx, fy) in place. */
    zoomTo(zoom: number, fx = size.current.width / 2, fy = HEIGHT / 2) {
      const v = view.current;
      const next = Math.max(1, Math.min(MAX_ZOOM, zoom));
      const ratio = next / v.zoom;
      const cx = fx - size.current.width / 2;
      const cy = fy - HEIGHT / 2;
      actions.current.move({
        zoom: next,
        x: cx - (cx - v.x) * ratio,
        y: cy - (cy - v.y) * ratio,
      });
    },
    tap(x: number, y: number) {
      const hit = pickMuscle(getBodyMesh(), view.current, size.current, x, y);
      if (!hit) return;
      const storedAsBackLower =
        hit === "lower_back" && latest.current.selected.includes("back_lower");
      latest.current.onPress(storedAsBackLower ? "back_lower" : hit);
    },
  });

  useEffect(() => {
    if (latest.current.palette !== palette) {
      fade.current = { from: shown.current, start: reduceMotion.current ? 0 : Date.now() };
    }
    latest.current = { palette, darkBorders, selected, onPress };
    actions.current.draw();
  }, [palette, darkBorders, selected, onPress]);

  useFocusEffect(
    useCallback(() => {
      let active = true;
      void loadFromStorage<boolean>(STORAGE_KEYS.DARK_MUSCLE_OUTLINES, userId).then((on) => {
        if (active) setDarkBorders(on === true);
      });
      return () => {
        active = false;
      };
    }, [userId]),
  );

  useEffect(() => {
    AccessibilityInfo.isReduceMotionEnabled()
      .then((on) => (reduceMotion.current = on))
      .catch(() => {});
  }, []);

  useEffect(
    () => () => {
      if (frame.current !== null) cancelAnimationFrame(frame.current);
      frame.current = null;
    },
    [],
  );

  const gesture = useMemo(() => {
    const last = { x: 0, y: 0, scale: 1 };
    // Only a sideways start turns the body, so a vertical swipe still scrolls the screen.
    const turn = Gesture.Pan()
      .runOnJS(true)
      .maxPointers(1)
      .activeOffsetX([-8, 8])
      .failOffsetY([-12, 12])
      .onStart((e) => {
        last.x = e.translationX;
        last.y = e.translationY;
      })
      .onUpdate((e) => {
        const { yaw, pitch } = view.current;
        actions.current.move({
          yaw: yaw + (e.translationX - last.x) * RADIANS_PER_POINT,
          pitch: pitch + (e.translationY - last.y) * RADIANS_PER_POINT,
        });
        last.x = e.translationX;
        last.y = e.translationY;
      });
    const zoom = Gesture.Pinch()
      .runOnJS(true)
      .onStart((e) => {
        last.x = e.focalX;
        last.y = e.focalY;
        last.scale = e.scale;
      })
      .onUpdate((e) => {
        // Lifting one finger moves the focal point to the other one.
        if (e.numberOfPointers < 2) return;
        view.current.x += e.focalX - last.x;
        view.current.y += e.focalY - last.y;
        actions.current.zoomTo(
          (view.current.zoom * e.scale) / last.scale,
          e.focalX,
          e.focalY,
        );
        last.x = e.focalX;
        last.y = e.focalY;
        last.scale = e.scale;
      });
    const tap = Gesture.Tap()
      .runOnJS(true)
      .maxDistance(10)
      .onEnd((e, success) => {
        if (success) actions.current.tap(e.x, e.y);
      });
    return Gesture.Simultaneous(turn, zoom, tap);
  }, []);

  const showOtherHalf = () => {
    const { y } = view.current;
    actions.current.move({ zoom: START_VIEW.zoom, x: 0, y: y > 0 ? -HALF_BODY : HALF_BODY });
  };

  const controls: readonly [IconName, string, () => void][] = [
    ["plus", "Zoom in", () => actions.current.zoomTo(view.current.zoom * 1.5)],
    ["minus", "Zoom out", () => actions.current.zoomTo(view.current.zoom / 1.5)],
    ["swapVertical", "Switch between upper body and legs", showOtherHalf],
    [
      "sync",
      "Turn body around",
      () => actions.current.move({ yaw: view.current.yaw + Math.PI }),
    ],
  ];

  return (
    <GestureHandlerRootView style={styles.root}>
      <GestureDetector gesture={gesture}>
        <View
          style={styles.root}
          collapsable={false}
          testID="body-map"
          onLayout={(e) => {
            size.current = e.nativeEvent.layout;
          }}
        >
          <GLView
            style={StyleSheet.absoluteFill}
            onContextCreate={(gl) => {
              render.current = createRenderer(gl);
              actions.current.draw();
            }}
          />
        </View>
      </GestureDetector>
      <View style={styles.controls}>
        {controls.map(([icon, label, onControl]) => (
          <TouchableOpacity
            key={icon}
            accessibilityRole="button"
            accessibilityLabel={label}
            onPress={onControl}
            style={[
              styles.control,
              { backgroundColor: colors.surface, borderColor: colors.inputBorder },
            ]}
          >
            <Icon name={icon} />
          </TouchableOpacity>
        ))}
      </View>
    </GestureHandlerRootView>
  );
}

const styles = StyleSheet.create({
  root: { height: HEIGHT, alignSelf: "stretch" },
  controls: { position: "absolute", right: 0, bottom: 0, gap: space.sm },
  control: {
    width: 44,
    height: 44,
    borderRadius: radius.pill,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
});
