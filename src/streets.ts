import { Vector3 } from 'three';
import { FACES, faceDir } from './cubesphere';

// Samples per block along each street; ~2 world units apart on a radius-20 planet.
const STEPS_PER_BLOCK = 4;
// You're "in" a street segment within this many world units of its centre line (half a road).
const IN_STREET = 1.3;
// A bend sharper than this (radians) is a corner: directions stop there until you reach it.
const TURN = 0.45;

const _a = new Vector3();
const _b = new Vector3();
const _p = new Vector3();

/** How a point joins the network: the street segments it stands in. */
interface Entry {
  segments: number[]; // indices into `segments`
  nodes: number[]; // their end nodes
}

/**
 * The street network as a graph, for walking distances and turn-by-turn
 * directions. Streets run along the cube-sphere grid lines, so nodes are
 * points sampled along those lines and segments link neighbouring samples.
 *
 * Each destination gets a distance field (street distance from every node),
 * computed once. Asking "how far, and which way?" from anywhere is then a
 * look at the segment the bird is standing in.
 */
export class Streets {
  private readonly nodes: Vector3[] = []; // unit directions
  private readonly links: number[][] = [];
  private readonly segments: [number, number][] = [];
  private readonly fields = new Map<Vector3, { field: Float32Array; entry: Entry }>();

  constructor(
    private readonly radius: number,
    grid: number,
  ) {
    const index = new Map<string, number>();
    const node = (d: Vector3): number => {
      const key = `${Math.round(d.x * 2000)},${Math.round(d.y * 2000)},${Math.round(d.z * 2000)}`;
      let i = index.get(key);
      if (i === undefined) {
        i = this.nodes.length;
        index.set(key, i);
        this.nodes.push(d);
        this.links.push([]);
      }
      return i;
    };
    const link = (a: number, b: number) => {
      if (a === b || this.links[a].includes(b)) return;
      this.links[a].push(b);
      this.links[b].push(a);
      this.segments.push([a, b]);
    };

    const samples = grid * STEPS_PER_BLOCK;
    for (const face of FACES) {
      for (let k = 0; k <= grid; k++) {
        const line = -1 + (2 * k) / grid;
        let prevU = -1;
        let prevV = -1;
        for (let m = 0; m <= samples; m++) {
          const t = -1 + (2 * m) / samples;
          const u = node(faceDir(face, line, t)); // street along the face's v direction
          const v = node(faceDir(face, t, line)); // street along its u direction
          if (m > 0) {
            link(prevU, u);
            link(prevV, v);
          }
          prevU = u;
          prevV = v;
        }
      }
    }
  }

  /** Street distance from `from` (a point in the street) to `goal`, in world units. */
  distance(from: Vector3, goal: Vector3): number {
    return this.best(from, goal).distance;
  }

  /**
   * Which way to walk: a point ahead along the shortest street route that can
   * be reached in a straight line (it never cuts a corner), plus the route length.
   */
  route(from: Vector3, goal: Vector3, ahead = 3.5, out = new Vector3()): number {
    const { distance, node } = this.best(from, goal);
    const { field } = this.target(goal);
    const R = this.radius;
    if (node < 0) {
      out.copy(goal);
      return distance;
    }
    // Follow the field downhill until we're far enough ahead of the bird, but
    // stop at a corner: aiming past it would cut across the block.
    let i = node;
    let prev = from;
    for (let guard = 0; guard < 64; guard++) {
      const gap = from.angleTo(this.nodes[i]) * R;
      if (gap >= ahead) break;
      let next = i;
      for (const j of this.links[i]) if (field[j] < field[next]) next = j;
      // At the end of the network, the goal itself is just down this street.
      const after = next === i ? goal : this.nodes[next];
      _a.subVectors(this.nodes[i], prev);
      _b.subVectors(after, this.nodes[i]);
      if (gap > 1 && _a.angleTo(_b) > TURN) break;
      if (next === i) {
        out.copy(goal);
        return distance;
      }
      prev = this.nodes[i];
      i = next;
    }
    out.copy(this.nodes[i]);
    return distance;
  }

  /** Join the network from the segment(s) the bird stands in, choosing the shortest way on. */
  private best(from: Vector3, goal: Vector3): { distance: number; node: number } {
    const { field, entry: goalEntry } = this.target(goal);
    const entry = this.entry(from);
    const R = this.radius;
    // Same street segment as the goal: just walk there.
    if (entry.segments.some((s) => goalEntry.segments.includes(s))) {
      return { distance: from.angleTo(goal) * R, node: -1 };
    }
    let distance = Infinity;
    let node = -1;
    for (const i of entry.nodes) {
      const total = from.angleTo(this.nodes[i]) * R + field[i];
      if (total < distance) {
        distance = total;
        node = i;
      }
    }
    return { distance, node };
  }

  /** The segments a point stands in (or the nearest one, if it's somehow off the streets). */
  private entry(p: Vector3): Entry {
    const R = this.radius;
    const segments: number[] = [];
    let nearest = -1;
    let nearestGap = Infinity;
    this.segments.forEach(([i, j], s) => {
      const a = this.nodes[i];
      // Cheap reject: segments are ~2 units long, so anything far from an end is out.
      if (p.dot(a) < 0.98) return;
      const b = this.nodes[j];
      _b.subVectors(b, a);
      const t = Math.min(1, Math.max(0, _p.subVectors(p, a).dot(_b) / _b.lengthSq()));
      const gap = _p.copy(a).addScaledVector(_b, t).distanceTo(p) * R;
      if (gap <= IN_STREET) segments.push(s);
      if (gap < nearestGap) {
        nearestGap = gap;
        nearest = s;
      }
    });
    if (!segments.length && nearest >= 0) segments.push(nearest);
    const nodes = [...new Set(segments.flatMap((s) => this.segments[s]))];
    return { segments, nodes };
  }

  /** Street distance from every node to `goal`, computed on first use (Dijkstra). */
  private target(goal: Vector3): { field: Float32Array; entry: Entry } {
    const cached = this.fields.get(goal);
    if (cached) return cached;
    const R = this.radius;
    const n = this.nodes.length;
    const field = new Float32Array(n).fill(Infinity);
    // Enter the network at the ends of the goal's own street segment.
    const entry = this.entry(goal);
    for (const i of entry.nodes) field[i] = goal.angleTo(this.nodes[i]) * R;
    const done = new Uint8Array(n);
    for (;;) {
      let i = -1;
      for (let j = 0; j < n; j++) if (!done[j] && field[j] < Infinity && (i < 0 || field[j] < field[i])) i = j;
      if (i < 0) break;
      done[i] = 1;
      for (const j of this.links[i]) {
        const d = field[i] + this.nodes[i].angleTo(this.nodes[j]) * R;
        if (d < field[j]) field[j] = d;
      }
    }
    const result = { field, entry };
    this.fields.set(goal, result);
    return result;
  }
}
