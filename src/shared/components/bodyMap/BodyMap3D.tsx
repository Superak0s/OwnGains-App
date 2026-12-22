import React, { useEffect, useMemo, useRef } from "react";
import { PixelRatio, StyleSheet, TouchableOpacity, View } from "react-native";
import { GLView, type ExpoWebGLRenderingContext } from "expo-gl";
import {
  Gesture,
  GestureDetector,
  GestureHandlerRootView,
} from "react-native-gesture-handler";
import { useTheme, type ThemeColors } from "@shared/context/ThemeContext";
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
const OUTLINE_WIDTH = 1.6;

const VERTEX_SHADER = `
attribute vec3 aPosition;
attribute vec3 aNormal;
attribute vec2 aData;
uniform mat3 uRotation;
uniform vec3 uCenter;
uniform vec2 uScale;
uniform vec2 uOffset;
uniform float uSide;
uniform vec3 uColors[GROUPS];
varying vec3 vNormal;
varying vec3 vColor;
varying float vId;
void main() {
  vec3 side = vec3(uSide, 1.0, 1.0);
  vec3 p = uRotation * (aPosition * side - uCenter);
  gl_Position = vec4(p.xy * uScale + uOffset, -p.z * 0.0008, 1.0);
  vNormal = uRotation * (aNormal * side);
  vColor = uColors[int(aData.y + 0.5)] * mix(0.42, 1.0, aData.x);
  vId = (aData.y + 1.0) / 255.0;
}`;

const FRAGMENT_SHADER = `
precision mediump float;
varying vec3 vNormal;
varying vec3 vColor;
varying float vId;
void main() {
  vec3 n = normalize(vNormal);
  if (n.z < 0.0) n = -n;
  float light = 0.6 + 0.62 * max(0.0, dot(n, normalize(vec3(-0.35, 0.55, 0.75))));
  gl_FragColor = vec4(min(vColor * light, 1.0), vId);
}`;

const OUTLINE_VERTEX_SHADER = `
attribute vec2 aCorner;
varying vec2 vUv;
void main() {
  vUv = aCorner * 0.5 + 0.5;
  gl_Position = vec4(aCorner, 0.0, 1.0);
}`;

// The body texture holds the muscle's id in alpha, so an outline is where nearby ids differ.
const OUTLINE_FRAGMENT_SHADER = `
precision highp float;
varying vec2 vUv;
uniform sampler2D uBody;
uniform vec2 uStep;
uniform vec3 uLine;
void main() {
  vec4 body = texture2D(uBody, vUv);
  float different = 0.0;
  for (int i = 0; i < 12; i++) {
    float angle = float(i) * 0.5236;
    float id = texture2D(uBody, vUv + vec2(cos(angle), sin(angle)) * uStep).a;
    different += step(0.002, abs(id - body.a));
  }
  float line = min(different / 4.0, 1.0);
  float inside = step(0.002, body.a);
  gl_FragColor = vec4(mix(body.rgb * inside, uLine, line), max(inside, line));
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
  return {
    accent,
    line: text[1] < background[1] ? text : background,
    skin: mix(grey, rgb(colors.surface), 0.45),
    // Selected muscles must stand out, so themes with a red accent get grey muscles.
    muscle: contrast < 0.45 ? grey : mix(flesh, grey, 0.38),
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
  const program = createProgram(
    gl,
    VERTEX_SHADER.replace("GROUPS", String(mesh.groups.length)),
    FRAGMENT_SHADER,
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
  const uStep = gl.getUniformLocation(outline, "uStep");
  const uLine = gl.getUniformLocation(outline, "uLine");
  gl.useProgram(program);
  gl.uniform3f(uniform("uCenter"), ...BODY_CENTER);

  return (view: BodyView, groupColors: readonly Rgb[], line: Rgb) => {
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
  const view = useRef<BodyView>({ ...START_VIEW });
  const size = useRef({ width: 0, height: HEIGHT });
  const render = useRef<ReturnType<typeof createRenderer>>(null);
  const frame = useRef<number | null>(null);

  const palette = useMemo(() => {
    const { accent, line, muscle, skin } = paletteOf(colors);
    // "back_lower" and "lower_back" are both the lower back, and older entries hold either.
    const isSelected = (group: string) =>
      selected.includes(group) ||
      (group === "lower_back" && selected.includes("back_lower"));
    const groupColors = getBodyMesh().groups.map((group) => {
      if (!group) return skin;
      return isSelected(group) ? accent : muscle;
    });
    return { groupColors, line };
  }, [colors, selected]);
  const latest = useRef({ palette, selected, onPress });

  const actions = useRef({
    draw() {
      frame.current ??= requestAnimationFrame(() => {
        frame.current = null;
        const { groupColors, line } = latest.current.palette;
        render.current?.(view.current, groupColors, line);
      });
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
    latest.current = { palette, selected, onPress };
    actions.current.draw();
  }, [palette, selected, onPress]);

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
        const { x, y } = view.current;
        actions.current.move({ x: x + e.focalX - last.x, y: y + e.focalY - last.y });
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
