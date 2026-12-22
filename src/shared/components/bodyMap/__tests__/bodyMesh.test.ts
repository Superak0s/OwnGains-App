import { RECOVERY_MUSCLE_GROUPS } from "@shared/types";
import {
  BODY_CENTER,
  VERTEX_FLOATS,
  VIEW_HEIGHT,
  getBodyMesh,
  pickMuscle,
  type BodyView,
} from "../bodyMesh";

const size = { width: 360, height: 420 };
const front: BodyView = { yaw: 0, pitch: 0, zoom: 1, x: 0, y: 0 };
const back: BodyView = { ...front, yaw: Math.PI };
const mesh = getBodyMesh();

const pickAt = (view: BodyView, x: number, y: number) => {
  const scale = (view.zoom * size.height) / VIEW_HEIGHT;
  return pickMuscle(
    mesh,
    view,
    size,
    size.width / 2 + view.x + x * scale,
    size.height / 2 + view.y - (y - BODY_CENTER[1]) * scale,
  );
};

describe("bodyMesh", () => {
  it("holds every muscle group except the lower back duplicate", () => {
    expect(new Set(mesh.groups)).toEqual(
      new Set([null, ...RECOVERY_MUSCLE_GROUPS.filter((g) => g !== "back_lower")]),
    );
  });

  it("decodes unit normals and valid indices", () => {
    const { vertices, indices } = mesh;
    let worst = 0;
    for (let o = 0; o < vertices.length; o += VERTEX_FLOATS) {
      worst = Math.max(
        worst,
        Math.abs(Math.hypot(vertices[o + 3], vertices[o + 4], vertices[o + 5]) - 1),
      );
    }
    expect(worst).toBeLessThan(1e-3);
    expect(indices.reduce((most, i) => Math.max(most, i), 0)).toBe(
      vertices.length / VERTEX_FLOATS - 1,
    );
  });

  it("marks where each muscle ends, so every one of them gets an outline", () => {
    const { vertices, groups } = mesh;
    const nearest = groups.map(() => Infinity);
    for (let o = 0; o < vertices.length; o += VERTEX_FLOATS) {
      const [openness, border, , skin] = vertices.subarray(o + 8, o + 12);
      const group = vertices[o + 7];
      nearest[group] = Math.min(nearest[group], border);
      expect(openness >= 0 && openness <= 1).toBe(true);
      if (groups[group] === null) expect(skin).toBe(0);
    }
    expect(nearest).toEqual(groups.map(() => 0));
  });

  it("picks the muscle facing the viewer on both halves", () => {
    for (const side of [1, -1]) {
      expect(pickAt(front, side * 90, 1200)).toBe("chest_lower");
      expect(pickAt(front, side * 130, 550)).toBe("quads");
      expect(pickAt(back, side * 90, 780)).toBe("glutes");
      expect(pickAt(back, side * 90, 550)).toBe("hamstrings");
    }
  });

  it("follows zoom and offset", () => {
    expect(pickAt({ ...front, zoom: 3, x: 40, y: 120 }, 90, 1200)).toBe("chest_lower");
  });

  it("ignores taps on the head and beside the body", () => {
    expect(pickAt(front, 0, 1560)).toBeNull();
    expect(pickMuscle(mesh, front, size, 5, 5)).toBeNull();
  });

  it("can reach every muscle from the front, the back or the sides", () => {
    const found = new Set<string | null>();
    for (let yaw = 0; yaw < 6.2; yaw += Math.PI / 2) {
      for (let y = 40; y < size.height; y += 12) {
        for (let x = 80; x < 280; x += 8) {
          found.add(pickMuscle(mesh, { ...front, yaw }, size, x, y));
        }
      }
    }
    expect(mesh.groups.filter((g) => !found.has(g))).toEqual([]);
  });
});
