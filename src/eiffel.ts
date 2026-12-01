import { Vector3 } from 'three';

/**
 * The Eiffel Tower as pure ink line work, to match the tattoo: four curved
 * legs, base arches, lattice cross-bracing, three decks and an antenna.
 * Returns pairs of points, one pair per line segment.
 *
 * Built in a local frame on the planet surface: `up` is the surface normal at
 * the tower's centre, `t1`/`t2` the tangent axes its base square lines up with.
 */
export function eiffelTower(
  up: Vector3,
  baseRadius: number,
  t1: Vector3,
  t2: Vector3,
  halfBase: number,
): Vector3[] {
  const H = 10; // top deck
  const segments: Vector3[] = [];
  const at = (x: number, h: number, z: number) =>
    up.clone().multiplyScalar(baseRadius + h).addScaledVector(t1, x).addScaledVector(t2, z);
  const line = (a: Vector3, b: Vector3) => segments.push(a, b);

  // Half-width of the tower at height h: the classic concave flare.
  const w = (h: number) => 0.12 + (halfBase - 0.12) * Math.pow(Math.max(0, 1 - h / H), 2.3);
  const CORNERS: [number, number][] = [
    [-1, -1],
    [1, -1],
    [1, 1],
    [-1, 1],
  ];
  const corner = (k: number, h: number) => at(CORNERS[k][0] * w(h), h, CORNERS[k][1] * w(h));

  // Legs.
  for (let k = 0; k < 4; k++) {
    for (let h = 0; h < H; h += 0.25) line(corner(k, h), corner(k, Math.min(H, h + 0.25)));
  }

  // Horizontal rings at each lattice level, with X-bracing between levels.
  const levels = [2.0, 2.9, 3.9, 5.0, 6.2, 7.5, 8.8, H];
  for (const h of levels) for (let k = 0; k < 4; k++) line(corner(k, h), corner((k + 1) % 4, h));
  for (let i = 0; i < levels.length - 1; i++) {
    for (let k = 0; k < 4; k++) {
      const n = (k + 1) % 4;
      line(corner(k, levels[i]), corner(n, levels[i + 1]));
      line(corner(n, levels[i]), corner(k, levels[i + 1]));
    }
  }

  // Decks overhang the lattice a little: first, second and top.
  for (const [h, over] of [
    [2.0, 0.3],
    [3.9, 0.22],
    [H, 0.18],
  ]) {
    const d = (k: number) => at(CORNERS[k][0] * (w(h) + over), h, CORNERS[k][1] * (w(h) + over));
    const d2 = (k: number) => at(CORNERS[k][0] * (w(h) + over), h + 0.22, CORNERS[k][1] * (w(h) + over));
    for (let k = 0; k < 4; k++) {
      const n = (k + 1) % 4;
      line(d(k), d(n));
      line(d2(k), d2(n));
      line(d(k), d2(k));
    }
  }

  // Base arches on each side, springing from the legs.
  const springH = 0.35;
  const peak = 1.6;
  for (let side = 0; side < 4; side++) {
    const steps = 16;
    let prev: Vector3 | null = null;
    for (let i = 0; i <= steps; i++) {
      const s = -1 + (2 * i) / steps; // -1..1 across the side
      const h = springH + (peak - springH) * Math.sqrt(1 - s * s);
      const half = w(h);
      // Points on the face of the tower for this side.
      const [x, z] =
        side === 0 ? [s * half, -half] : side === 1 ? [half, s * half] : side === 2 ? [s * half, half] : [-half, s * half];
      const p = at(x, h, z);
      if (prev) line(prev, p);
      prev = p;
    }
  }

  // Top lantern and antenna.
  line(at(0, H + 0.22, 0), at(0, H + 2.2, 0));
  for (let k = 0; k < 4; k++) {
    const n = (k + 1) % 4;
    line(at(CORNERS[k][0] * 0.1, H + 0.9, CORNERS[k][1] * 0.1), at(CORNERS[n][0] * 0.1, H + 0.9, CORNERS[n][1] * 0.1));
  }

  return segments;
}
