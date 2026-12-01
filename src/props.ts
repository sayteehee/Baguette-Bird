import {
  BoxGeometry,
  BufferGeometry,
  Color,
  CylinderGeometry,
  Group,
  InstancedMesh,
  Material,
  Matrix4,
  Quaternion,
  SphereGeometry,
  Vector2,
  Vector3,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { City } from './city';
import { CONFIG } from './config';
import { faceDir } from './cubesphere';
import { withCutout } from './cutout';
import type { Rect } from './ground';
import { mulberry32 } from './rng';
import { outlineMaterial, toon } from './toon';

const Y = new Vector3(0, 1, 0);

/** Lumpy crown: a few overlapping spheres merged into one shape. */
function blobs(parts: [number, number, number, number][]): BufferGeometry {
  return mergeGeometries(
    parts.map(([x, y, z, r]) => new SphereGeometry(r, 12, 9).translate(x, y, z)),
  );
}

const BUSH_LEAVES = ['#6f8f55', '#7a9a5e', '#5f7f4c', '#86a468'];
const BLOOM_LEAVES = ['#5f7f4c', '#678a52', '#58774a'];
const BLOOMS = ['#e88aa6', '#d9463b', '#9a7ad0', '#f2c94c', '#f6f1e6', '#ef8a3c'];

/** Paris street-tree species. Weights: how often each lines a sidewalk / fills a square. */
const SPECIES = [
  {
    name: 'platane', // London plane: the classic, with a big cloudy crown and pale bark
    geometry: () =>
      blobs([
        [0, 0, 0, 0.7],
        [0.45, 0.12, 0.1, 0.5],
        [-0.4, 0.08, -0.2, 0.55],
        [0.05, 0.38, -0.32, 0.45],
        [-0.1, 0.3, 0.35, 0.42],
      ]),
    trunk: 1.6,
    canopyY: 2.0,
    leaves: ['#8aa673', '#93a87a', '#7f9a6a'],
    bark: ['#b8ab8f', '#a39578', '#c4b89c'],
    rowWeight: 0.4,
    squareWeight: 0.3,
  },
  {
    name: 'tilleul', // box-pruned linden, clipped square along the avenues
    geometry: () => new BoxGeometry(1.25, 0.95, 1.25),
    trunk: 1.7,
    canopyY: 2.15,
    leaves: ['#6f8f55', '#7a9a5e', '#678750'],
    bark: ['#6b5440', '#5e4a38'],
    rowWeight: 0.3,
    squareWeight: 0.1,
  },
  {
    name: 'marronnier', // horse chestnut: tall oval crown, darker green
    geometry: () => new SphereGeometry(0.72, 12, 10).scale(1, 1.35, 1),
    trunk: 1.5,
    canopyY: 2.25,
    leaves: ['#5f7f4c', '#678a52', '#58774a'],
    bark: ['#5e4a38', '#6b5440'],
    rowWeight: 0.2,
    squareWeight: 0.2,
  },
  {
    name: 'peuplier', // Lombardy poplar: slim and tall
    geometry: () => new SphereGeometry(0.42, 10, 12).scale(1, 2.5, 1),
    trunk: 1.1,
    canopyY: 2.15,
    leaves: ['#7f9a5a', '#8aa660'],
    bark: ['#8a7a62'],
    rowWeight: 0.1,
    squareWeight: 0.15,
  },
  {
    name: 'cerisier', // cherry in blossom, squares only
    geometry: () =>
      blobs([
        [0, 0, 0, 0.6],
        [0.4, -0.05, 0.15, 0.42],
        [-0.38, 0.05, -0.1, 0.45],
        [0.05, 0.3, -0.25, 0.4],
      ]),
    trunk: 1.3,
    canopyY: 1.75,
    leaves: ['#f0b7c6', '#ecc3cf', '#f5d0da'],
    bark: ['#5a3f35'],
    rowWeight: 0,
    squareWeight: 0.35,
  },
];

/** Collects transforms for one prop part, then becomes a single InstancedMesh (plus outline). */
class Batch {
  readonly matrices: Matrix4[] = [];
  readonly colors: Color[] = [];

  constructor(
    private readonly geometry: BufferGeometry,
    private readonly material: Material,
    private readonly outline = 0,
  ) {}

  add(m: Matrix4, color?: Color): void {
    this.matrices.push(m);
    if (color) this.colors.push(color);
  }

  build(group: Group): void {
    if (!this.matrices.length) return;
    const meshes = [new InstancedMesh(this.geometry, withCutout(this.material), this.matrices.length)];
    if (this.outline) {
      meshes.push(new InstancedMesh(this.geometry, withCutout(outlineMaterial(this.outline)), this.matrices.length));
    }
    for (const mesh of meshes) {
      this.matrices.forEach((m, i) => mesh.setMatrixAt(i, m));
      mesh.frustumCulled = false; // instances span the whole planet
    }
    this.colors.forEach((c, i) => meshes[0].setColorAt(i, c));
    group.add(...meshes);
  }
}

/** Matrix standing a prop upright on the sphere at `dir`, lifted `lift`, spun and scaled. */
function standing(dir: Vector3, radius: number, lift: number, spin: number, scale: Vector3): Matrix4 {
  const q = new Quaternion().setFromUnitVectors(Y, dir).multiply(new Quaternion().setFromAxisAngle(Y, spin));
  return new Matrix4().compose(dir.clone().multiplyScalar(radius + lift), q, scale);
}

/**
 * Street furniture: rows of trees or bushes along the sidewalks, trees and
 * flowering bushes in the squares, and a Paris lamppost on each sidewalk corner. Everything is instanced (one draw
 * call per part). None of it needs collision: the bird keeps to the road.
 *
 * `avoid` are spots to keep well clear (the boulangerie and café doors);
 * `nudge` only keeps trees from standing right in front of other shop signs.
 */
export function buildStreetProps(city: City, radius: number, avoid: Vector3[], nudge: Vector3[] = []): Group {
  const group = new Group();
  const rand = mulberry32(21);
  const R = radius;
  const lift = CONFIG.curbHeight;
  const toParam = (world: number) => world / R / (Math.PI / 4);
  const clear = (d: Vector3, world: number) =>
    avoid.every((a) => a.angleTo(d) * R > world) && nudge.every((a) => a.angleTo(d) * R > 1.0);

  // Trees: a shared trunk batch (bark tinted per tree) and one canopy batch per species.
  const trunkGeo = new CylinderGeometry(0.09, 0.13, 1.6, 7);
  trunkGeo.translate(0, 0.8, 0);
  const trunks = new Batch(trunkGeo, toon('#ffffff'), 0.03);
  const species = SPECIES.map((sp) => ({ ...sp, batch: new Batch(sp.geometry(), toon('#ffffff'), 0.05) }));
  const rowSpecies = species.filter((sp) => sp.rowWeight > 0);

  const plantTree = (d: Vector3, sp: (typeof species)[number], size: number) => {
    const s = size * (0.88 + rand() * 0.24);
    const spin = rand() * Math.PI * 2;
    trunks.add(
      standing(d, R, lift, spin, new Vector3(s, (s * sp.trunk) / 1.6, s)),
      new Color(sp.bark[Math.floor(rand() * sp.bark.length)]),
    );
    const canopy = standing(d, R, lift, spin, new Vector3(s, s, s));
    canopy.multiply(new Matrix4().makeTranslation(0, sp.canopyY, 0));
    sp.batch.add(canopy, new Color(sp.leaves[Math.floor(rand() * sp.leaves.length)]));
  };
  const pick = <T extends { w: number }>(list: T[]) => {
    let r = rand() * list.reduce((sum, x) => sum + x.w, 0);
    for (const x of list) if ((r -= x.w) <= 0) return x;
    return list[0];
  };

  // Bushes: low lumpy shrubs with no trunk; flowering ones get little blooms.
  const bushGeo = blobs([
    [0, 0, 0, 0.42],
    [0.32, -0.05, 0.1, 0.32],
    [-0.3, -0.04, -0.12, 0.34],
    [0.05, 0.1, -0.26, 0.3],
    [-0.04, 0.06, 0.28, 0.3],
  ]).scale(1, 0.8, 1);
  const bushes = new Batch(bushGeo, toon('#ffffff'), 0.04);
  const flowers = new Batch(new SphereGeometry(0.075, 6, 5), toon('#ffffff'));

  const plantBush = (d: Vector3, bloom: string | null) => {
    const s = 0.85 + rand() * 0.35;
    const m = standing(d, R, lift + 0.26 * s, rand() * Math.PI * 2, new Vector3(s, s, s));
    bushes.add(m, new Color(pickFrom(bloom ? BLOOM_LEAVES : BUSH_LEAVES)));
    if (!bloom) return;
    // Blooms scattered over the upper half of the bush.
    for (let k = 0; k < 9; k++) {
      const a = rand() * Math.PI * 2;
      const e = 0.25 + rand() * 1.1;
      const p = new Vector3(Math.cos(a) * Math.cos(e) * 0.46, Math.sin(e) * 0.36 + 0.04, Math.sin(a) * Math.cos(e) * 0.46);
      const color = rand() < 0.85 ? bloom : pickFrom(BLOOMS);
      flowers.add(m.clone().multiply(new Matrix4().makeTranslation(p.x, p.y, p.z)), new Color(color));
    }
  };
  const pickFrom = (list: string[]) => list[Math.floor(rand() * list.length)];

  // Lampposts: dark post, glowing lantern with an ink outline, little cap.
  const postGeo = new CylinderGeometry(0.035, 0.06, 2.1, 6);
  postGeo.translate(0, 1.05, 0);
  const lanternGeo = new CylinderGeometry(0.13, 0.08, 0.3, 6);
  lanternGeo.translate(0, 2.25, 0);
  const capGeo = new CylinderGeometry(0.02, 0.16, 0.12, 6);
  capGeo.translate(0, 2.46, 0);
  const posts = new Batch(postGeo, toon('#2b3330'));
  const lanterns = new Batch(lanternGeo, toon('#f1d98f'), 0.025);
  const caps = new Batch(capGeo, toon('#2b3330'));

  const plantLamp = (d: Vector3) => {
    const m = standing(d, R, lift, rand() * Math.PI, new Vector3(1, 1, 1));
    posts.add(m);
    lanterns.add(m);
    caps.add(m);
  };

  const sidewalkMid = toParam(CONFIG.sidewalkWidth / 2);
  const lampInset = toParam(0.28);
  const corners = ([a0, a1, b0, b1]: Rect) => [
    new Vector2(a0, b0),
    new Vector2(a1, b0),
    new Vector2(a1, b1),
    new Vector2(a0, b1),
  ];

  for (const cell of city.cells) {
    const { face, outer, inner } = cell;
    const O = corners(outer);
    const mid = O[0].clone().add(O[2]).multiplyScalar(0.5);

    // A lamp on each sidewalk corner.
    for (const c of O) {
      const p = c.clone().addScaledVector(mid.clone().sub(c).normalize(), lampInset * Math.SQRT2);
      const d = faceDir(face, p.x, p.y);
      if (clear(d, 1.6)) plantLamp(d);
    }

    // Rows of trees or bushes along some of the sidewalks, set in from the corners.
    for (let k = 0; k < 4; k++) {
      if (rand() > 0.6) continue;
      const S = O[k];
      const E = O[(k + 1) % 4];
      const along = E.clone().sub(S);
      const L = along.length();
      along.normalize();
      const inward = mid.clone().sub(S.clone().add(E).multiplyScalar(0.5)).normalize();
      // Evenly spaced row, centred on the side, at least 0.8 from each corner.
      const Lw = L / toParam(1);
      const spacing = 2.2;
      const count = Math.floor((Lw - 1.6) / spacing) + 1;
      // About a third of rows are a hedge of bushes (green, or one flower colour),
      // planted closer together; the rest are one tree species, like an avenue.
      if (rand() < 0.35) {
        const bloom = rand() < 0.55 ? pickFrom(BLOOMS) : null;
        const bushSpacing = 1.15;
        const n = Math.floor((Lw - 1.4) / bushSpacing) + 1;
        const from = (Lw - (n - 1) * bushSpacing) / 2;
        for (let m = 0; m < n; m++) {
          const p = S.clone().addScaledVector(along, toParam(from + m * bushSpacing)).addScaledVector(inward, sidewalkMid);
          const d = faceDir(face, p.x, p.y);
          if (clear(d, 2.2)) plantBush(d, bloom);
        }
        continue;
      }
      const sp = pick(rowSpecies.map((x) => ({ ...x, w: x.rowWeight }))) as (typeof species)[number];
      const start = (Lw - (count - 1) * spacing) / 2;
      for (let m = 0; m < count; m++) {
        const p = S.clone().addScaledVector(along, toParam(start + m * spacing)).addScaledVector(inward, sidewalkMid);
        const d = faceDir(face, p.x, p.y);
        if (clear(d, 2.2)) plantTree(d, sp, 1);
      }
    }

    // Square: a tree near each corner of the lawn and bushes between (none under the Eiffel Tower).
    if (cell.kind === 'square') {
      const [a0, a1, b0, b1] = inner;
      for (const [x, y] of [
        [0.25, 0.25],
        [0.75, 0.25],
        [0.75, 0.75],
        [0.25, 0.75],
      ]) {
        const sp = pick(species.map((x) => ({ ...x, w: x.squareWeight }))) as (typeof species)[number];
        plantTree(faceDir(face, a0 + (a1 - a0) * x, b0 + (b1 - b0) * y), sp, 1.2);
      }
      // A bush in the middle of each lawn edge, flowering more often than not.
      for (const [x, y] of [
        [0.5, 0.1],
        [0.9, 0.5],
        [0.5, 0.9],
        [0.1, 0.5],
      ]) {
        plantBush(faceDir(face, a0 + (a1 - a0) * x, b0 + (b1 - b0) * y), rand() < 0.7 ? pickFrom(BLOOMS) : null);
      }
    }
  }

  for (const b of [trunks, ...species.map((sp) => sp.batch), bushes, flowers, posts, lanterns, caps]) b.build(group);
  return group;
}
