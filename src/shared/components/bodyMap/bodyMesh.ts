import { toByteArray } from "base64-js";
import type { RecoveryMuscleGroup } from "@shared/types";

/**
 * Floats per vertex in {@link BodyMesh.vertices}: position (3), normal (3), millimetres across the
 * muscle fibres, group index, openness to light, and the distances in millimetres to the next
 * muscle, crease and skin.
 */
export const VERTEX_FLOATS = 12;
/** Middle of the body in mesh millimetres. */
export const BODY_CENTER = [0, 781, 90] as const;
/** Height in millimetres that fills the view at zoom 1, with some margin around the body. */
export const VIEW_HEIGHT = 1800;

const TAP_RINGS_PX = [0, 6, 12];

/** Right half of the body. The left half is the same data with x negated. */
export interface BodyMesh {
  /** Muscle of each group index. Null is skin, hands, feet and head. */
  readonly groups: readonly (RecoveryMuscleGroup | null)[];
  readonly vertices: Float32Array;
  readonly indices: Uint16Array;
}

export interface BodyView {
  yaw: number;
  pitch: number;
  zoom: number;
  /** Offset of the body from the middle of the view, in points, y down. */
  x: number;
  y: number;
}

interface RawMesh {
  readonly groups: readonly (string | null)[];
  readonly counts: readonly number[];
  readonly positions: string;
  readonly normals: string;
  readonly fibre: string;
  readonly surface: string;
  readonly indices: string;
}

export function decodeBodyMesh(raw: RawMesh): BodyMesh {
  const positions = new Int16Array(toByteArray(raw.positions).buffer);
  const normals = new Int8Array(toByteArray(raw.normals).buffer);
  const fibre = new Int16Array(toByteArray(raw.fibre).buffer);
  const surface = toByteArray(raw.surface);
  const indices = new Uint16Array(toByteArray(raw.indices).buffer);
  const vertices = new Float32Array(fibre.length * VERTEX_FLOATS);
  for (let v = 0; v < fibre.length; v++) {
    const o = v * VERTEX_FLOATS;
    for (let k = 0; k < 3; k++) vertices[o + k] = positions[v * 3 + k] / 10;
    // Normals are octahedral: the lower half of the sphere is folded over the upper one.
    const a = normals[v * 2] / 127;
    const b = normals[v * 2 + 1] / 127;
    const z = 1 - Math.abs(a) - Math.abs(b);
    const x = z < 0 ? (1 - Math.abs(b)) * (a < 0 ? -1 : 1) : a;
    const y = z < 0 ? (1 - Math.abs(a)) * (b < 0 ? -1 : 1) : b;
    const length = Math.hypot(x, y, z);
    vertices[o + 3] = x / length;
    vertices[o + 4] = y / length;
    vertices[o + 5] = z / length;
    vertices[o + 6] = fibre[v] / 100;
    vertices[o + 8] = surface[v * 4] / 255;
    vertices[o + 9] = surface[v * 4 + 1] / 10;
    vertices[o + 10] = surface[v * 4 + 2] / 10;
    vertices[o + 11] = surface[v * 4 + 3] / 4;
  }

  let group = 0;
  let groupEnd = raw.counts[0] * 3;
  for (let i = 0; i < indices.length; i++) {
    while (i >= groupEnd) groupEnd += raw.counts[++group] * 3;
    vertices[indices[i] * VERTEX_FLOATS + 7] = group;
  }
  return {
    groups: raw.groups as BodyMesh["groups"],
    vertices,
    indices,
  };
}

let cached: BodyMesh | null = null;

/** Decoded on first use, so opening the app doesn't pay for it. */
export function getBodyMesh(): BodyMesh {
  return (cached ??= decodeBodyMesh(require("./bodyMesh.json") as RawMesh));
}

/** Row-major rotation: yaw around the body's axis, then pitch towards the viewer. */
export function rotationOf({ yaw, pitch }: BodyView): number[] {
  const c = Math.cos(yaw);
  const s = Math.sin(yaw);
  const C = Math.cos(pitch);
  const S = Math.sin(pitch);
  return [c, 0, s, S * s, C, -S * c, -C * s, S, C * c];
}

/**
 * Finds the muscle drawn at a point of the view.
 *
 * @param px - Points from the left edge of the view.
 * @param py - Points from the top edge of the view.
 * @returns The frontmost muscle, or one within a fingertip when the point itself is not on a muscle.
 */
export function pickMuscle(
  mesh: BodyMesh,
  view: BodyView,
  size: { readonly width: number; readonly height: number },
  px: number,
  py: number,
): RecoveryMuscleGroup | null {
  const { vertices, indices, groups } = mesh;
  const r = rotationOf(view);
  const scale = (view.zoom * size.height) / VIEW_HEIGHT;
  const count = vertices.length / VERTEX_FLOATS;
  const halves = [1, -1].map((side) => {
    const projected = new Float32Array(count * 3);
    for (let v = 0; v < count; v++) {
      const o = v * VERTEX_FLOATS;
      const x = vertices[o] * side - BODY_CENTER[0];
      const y = vertices[o + 1] - BODY_CENTER[1];
      const z = vertices[o + 2] - BODY_CENTER[2];
      projected[v * 3] =
        (r[0] * x + r[1] * y + r[2] * z) * scale + size.width / 2 + view.x;
      projected[v * 3 + 1] =
        size.height / 2 + view.y - (r[3] * x + r[4] * y + r[5] * z) * scale;
      projected[v * 3 + 2] = r[6] * x + r[7] * y + r[8] * z;
    }
    return projected;
  });

  const groupAt = (x: number, y: number): RecoveryMuscleGroup | null => {
    let depth = -Infinity;
    let hit = 0;
    for (const p of halves) {
      for (let i = 0; i < indices.length; i += 3) {
        const a = indices[i] * 3;
        const b = indices[i + 1] * 3;
        const c = indices[i + 2] * 3;
        const ax = p[a] - x;
        const bx = p[b] - x;
        const cx = p[c] - x;
        if ((ax > 0 && bx > 0 && cx > 0) || (ax < 0 && bx < 0 && cx < 0)) continue;
        const ay = p[a + 1] - y;
        const by = p[b + 1] - y;
        const cy = p[c + 1] - y;
        const wa = bx * cy - by * cx;
        const wb = cx * ay - cy * ax;
        const wc = ax * by - ay * bx;
        const area = wa + wb + wc;
        if (area === 0 || wa * area < 0 || wb * area < 0 || wc * area < 0) continue;
        const z = (wa * p[a + 2] + wb * p[b + 2] + wc * p[c + 2]) / area;
        if (z > depth) {
          depth = z;
          hit = vertices[indices[i] * VERTEX_FLOATS + 7];
        }
      }
    }
    return groups[hit];
  };

  for (const ring of TAP_RINGS_PX) {
    for (let k = 0; k < (ring ? 8 : 1); k++) {
      const angle = (k * Math.PI) / 4;
      const muscle = groupAt(px + ring * Math.cos(angle), py + ring * Math.sin(angle));
      if (muscle) return muscle;
    }
  }
  return null;
}
