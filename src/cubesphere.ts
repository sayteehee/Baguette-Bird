import { BufferGeometry, Color, Float32BufferAttribute, Vector3 } from 'three';

// --- Cube-sphere grid ------------------------------------------------------------
// Each cube face is split into an N×N grid of cells (tan-warped so cells are
// close to equal size on the sphere). Streets run along cell boundaries; each
// cell is a city block, or occasionally a small square.

export interface Face {
  n: Vector3;
  u: Vector3;
  v: Vector3;
}

export const FACES: Face[] = (
  [
    [new Vector3(1, 0, 0), new Vector3(0, 0, 1)],
    [new Vector3(-1, 0, 0), new Vector3(0, 0, 1)],
    [new Vector3(0, 1, 0), new Vector3(1, 0, 0)],
    [new Vector3(0, -1, 0), new Vector3(1, 0, 0)],
    [new Vector3(0, 0, 1), new Vector3(1, 0, 0)],
    [new Vector3(0, 0, -1), new Vector3(1, 0, 0)],
  ] as const
).map(([n, u]) => ({ n, u, v: n.clone().cross(u) }));

/** Face parameters (a, b) in [-1, 1] to a unit direction. */
export function faceDir(face: Face, a: number, b: number): Vector3 {
  const q = Math.PI / 4;
  return face.n
    .clone()
    .addScaledVector(face.u, Math.tan(a * q))
    .addScaledVector(face.v, Math.tan(b * q))
    .normalize();
}

/** Tangent frame at unit direction `d`. */
export function frameAt(d: Vector3): [Vector3, Vector3] {
  const ref = Math.abs(d.y) < 0.9 ? new Vector3(0, 1, 0) : new Vector3(1, 0, 0);
  const t1 = ref.cross(d).normalize();
  const t2 = d.clone().cross(t1);
  return [t1, t2];
}

// --- Geometry helpers --------------------------------------------------------------

export type UV = [number, number];

/** Accumulates flat-shaded triangles; quads are flipped to face `outward`. Optional per-quad tint. */
export class Geo {
  private pos: number[] = [];
  private uv: number[] = [];
  private col: number[] = [];

  quad(p: Vector3[], t: UV[], outward: Vector3, color?: Color): void {
    const n = p[1].clone().sub(p[0]).cross(p[2].clone().sub(p[0]));
    const order = n.dot(outward) >= 0 ? [0, 1, 2, 0, 2, 3] : [0, 3, 2, 0, 2, 1];
    for (const i of order) {
      this.pos.push(p[i].x, p[i].y, p[i].z);
      this.uv.push(t[i][0], t[i][1]);
      if (color) this.col.push(color.r, color.g, color.b);
      else this.col.push(1, 1, 1);
    }
  }

  build(): BufferGeometry {
    const g = new BufferGeometry();
    g.setAttribute('position', new Float32BufferAttribute(this.pos, 3));
    g.setAttribute('uv', new Float32BufferAttribute(this.uv, 2));
    g.setAttribute('color', new Float32BufferAttribute(this.col, 3));
    g.computeVertexNormals();
    return g;
  }
}

export const NO_UV: UV[] = [
  [0, 0],
  [0, 0],
  [0, 0],
  [0, 0],
];
