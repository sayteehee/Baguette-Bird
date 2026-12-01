import { Mesh, Vector2, Vector3 } from 'three';
import { CONFIG } from './config';
import { Face, Geo, NO_UV, UV, faceDir } from './cubesphere';
import { cobbleTexture, flagstoneTexture } from './textures';
import { toon } from './toon';

/** An axis-aligned rectangle in face parameters: [a0, a1, b0, b1]. */
export type Rect = [number, number, number, number];

const COBBLE_TILE = 2.4; // world units per cobblestone texture repeat
const FLAG_TILE = 1.4; // world units per sidewalk texture repeat
const ZEBRA_PERIOD = 0.45; // world units per stripe + gap

function corners([a0, a1, b0, b1]: Rect): Vector2[] {
  return [new Vector2(a0, b0), new Vector2(a1, b0), new Vector2(a1, b1), new Vector2(a0, b1)];
}

/**
 * The street level of the city: cobbled roads over the whole planet, a raised
 * flagstone sidewalk with an inked curb around every block and square, and
 * zebra crossings near each intersection.
 */
export class Ground {
  private readonly roads = new Geo();
  private readonly sidewalks = new Geo();
  private readonly curbs = new Geo();
  private readonly crossings = new Geo();

  constructor(
    private readonly radius: number,
    private readonly edge: (a: Vector3, b: Vector3) => void,
  ) {}

  /** World distance to face-parameter units (accurate enough on the tan-warped grid). */
  toParam(world: number): number {
    return world / this.radius / (Math.PI / 4);
  }

  private uv(p: Vector2, tile: number): UV {
    const k = ((Math.PI / 4) * this.radius) / tile;
    return [p.x * k, p.y * k];
  }

  private at(face: Face, p: Vector2, lift: number): Vector3 {
    return faceDir(face, p.x, p.y).multiplyScalar(this.radius + lift);
  }

  /** Cobbled road surface covering one whole cube face. */
  addRoads(face: Face): void {
    const steps = 48;
    const p = (i: number, j: number) => new Vector2(-1 + (2 * i) / steps, -1 + (2 * j) / steps);
    for (let i = 0; i < steps; i++) {
      for (let j = 0; j < steps; j++) {
        const q = [p(i, j), p(i + 1, j), p(i + 1, j + 1), p(i, j + 1)];
        this.roads.quad(
          q.map((v) => this.at(face, v, 0.01)),
          q.map((v) => this.uv(v, COBBLE_TILE)),
          face.n,
        );
      }
    }
  }

  /** Raised sidewalk ring between the curb (`outer`) and the building line (`inner`). */
  addSidewalk(face: Face, outer: Rect, inner: Rect): void {
    const h = CONFIG.curbHeight;
    const O = corners(outer);
    const I = corners(inner);
    const center = this.at(face, O[0].clone().add(O[2]).multiplyScalar(0.5), 0);

    for (let k = 0; k < 4; k++) {
      const n = (k + 1) % 4;
      const lengthWorld = O[k].distanceTo(O[n]) / this.toParam(1);
      const segs = Math.max(2, Math.ceil(lengthWorld / 0.8));
      for (let m = 0; m < segs; m++) {
        const t0 = m / segs;
        const t1 = (m + 1) / segs;
        const o0 = O[k].clone().lerp(O[n], t0);
        const o1 = O[k].clone().lerp(O[n], t1);
        const i0 = I[k].clone().lerp(I[n], t0);
        const i1 = I[k].clone().lerp(I[n], t1);
        const top = [o0, o1, i1, i0];
        this.sidewalks.quad(
          top.map((v) => this.at(face, v, h)),
          top.map((v) => this.uv(v, FLAG_TILE)),
          this.at(face, o0, 0),
        );
        // Curb face, outward toward the road.
        const a = this.at(face, o0, 0);
        const b = this.at(face, o1, 0);
        const outward = a.clone().add(b).multiplyScalar(0.5).sub(center);
        this.curbs.quad([a, b, this.at(face, o1, h), this.at(face, o0, h)], NO_UV, outward);
        this.edge(this.at(face, o0, h + 0.005), this.at(face, o1, h + 0.005));
      }
    }
  }

  /**
   * Zebra crossings near both ends of each side of a block. Each block paints
   * the half of the road on its side; the block across the street paints the
   * other half, so the stripes meet in the middle.
   */
  addCrossings(face: Face, outer: Rect, halfRoad: number): void {
    const O = corners(outer);
    const mid = O[0].clone().add(O[2]).multiplyScalar(0.5);
    const gap = this.toParam(0.35);
    const width = this.toParam(1.3);
    const period = this.toParam(ZEBRA_PERIOD);
    const stripes = Math.ceil(halfRoad / period);

    for (let k = 0; k < 4; k++) {
      const S = O[k];
      const E = O[(k + 1) % 4];
      const L = S.distanceTo(E);
      if (L < 2 * (gap + width)) continue;
      const along = E.clone().sub(S).normalize();
      const out = new Vector2(along.y, -along.x);
      if (out.dot(S.clone().add(E).multiplyScalar(0.5).sub(mid)) < 0) out.negate();

      for (const t0 of [gap, L - gap - width]) {
        const t1 = t0 + width;
        const p = (t: number, d: number) => S.clone().addScaledVector(along, t).addScaledVector(out, d);
        // Bars run parallel to the curb, stepping out toward the middle of the road.
        for (let m = 0; m < stripes; m++) {
          const d0 = (m + 0.25) * period;
          const d1 = Math.min(halfRoad, d0 + period / 2);
          if (d1 <= d0) break;
          const q = [p(t0, d0), p(t1, d0), p(t1, d1), p(t0, d1)];
          this.crossings.quad(
            q.map((v) => this.at(face, v, 0.02)),
            NO_UV,
            face.n,
          );
        }
      }
    }
  }

  meshes(): Mesh[] {
    const road = toon('#ffffff');
    road.map = cobbleTexture();
    const walk = toon('#ffffff');
    walk.map = flagstoneTexture();
    return [
      new Mesh(this.roads.build(), road),
      new Mesh(this.sidewalks.build(), walk),
      new Mesh(this.curbs.build(), toon('#bdb4a2')),
      new Mesh(this.crossings.build(), toon('#efebe1')),
    ];
  }
}
