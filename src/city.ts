import { Color, Group, Material, Mesh, Texture, Vector3 } from 'three';
import { LineMaterial } from 'three/addons/lines/LineMaterial.js';
import { LineSegments2 } from 'three/addons/lines/LineSegments2.js';
import { LineSegmentsGeometry } from 'three/addons/lines/LineSegmentsGeometry.js';
import { CONFIG } from './config';
import { eiffelTower } from './eiffel';
import { Ground, Rect } from './ground';
import { FACES, Face, Geo, NO_UV, UV, faceDir, frameAt } from './cubesphere';
import { withCutout } from './cutout';
import { mulberry32 } from './rng';
import { BuildingStyle, ROOF_TEXTURES, ROOF_TOPS, RoofKind, STYLES, pickStyle, pickTint } from './styles';
import { INK, toon } from './toon';

// --- Colliders ---------------------------------------------------------------------

/** A convex block footprint on the sphere, bounded by four great-circle planes. */
interface Footprint {
  center: Vector3;
  cosReach: number; // broad-phase: skip unless up·center exceeds this
  normals: Vector3[]; // inward-pointing plane normals
}

/** A street-facing ground-floor wall where a shop can go. */
export interface Storefront {
  dir: Vector3; // unit direction to the middle of the wall's foot
  outward: Vector3; // tangent pointing from the wall into the street
  along: Vector3; // tangent along the wall
  width: number;
}

/** One grid cell: its curb line (`outer`), building/lawn line (`inner`), and what's on it. */
export interface Cell {
  face: Face;
  outer: Rect;
  inner: Rect;
  kind: 'block' | 'square' | 'tower';
}

/**
 * Procedural Haussmann Paris wrapped around the planet: blocks of cream
 * limestone buildings with zinc mansard roofs and chimneys, separated by
 * streets on a cube-sphere grid, plus a few tree-lined squares.
 */
export class City {
  readonly group = new Group();
  readonly storefronts: Storefront[] = [];
  readonly cells: Cell[] = [];
  /** Middle of each building's flat roof top, for rooftop props like flagpoles. */
  readonly rooftops: { dir: Vector3; radius: number; style: string }[] = [];
  private readonly footprints: Footprint[] = [];
  private readonly lineMaterial: LineMaterial;
  private readonly edges: number[] = [];

  // One batched mesh per facade style and per roof kind; tints ride in vertex colours.
  private readonly facades = new Map<BuildingStyle, Geo>(STYLES.map((s) => [s, new Geo()]));
  private readonly mansards = new Map<RoofKind, Geo>((['zinc', 'slate', 'tile'] as RoofKind[]).map((k) => [k, new Geo()]));
  private readonly firewalls = new Geo();
  private readonly roofs = new Geo();
  private readonly chimneys = new Geo();

  constructor(private readonly radius: number) {
    const c = CONFIG;
    const rand = mulberry32(42);
    const N = c.cityGrid;
    const ground = new Ground(radius, (a, b) => this.edge(a, b));
    // Half a road and the sidewalk width, in face-parameter units.
    const s = ground.toParam(c.streetWidth / 2);
    const sw = ground.toParam(c.sidewalkWidth);

    FACES.forEach((face, fi) => {
      ground.addRoads(face);
      // One square per face (none on the spawn face). The one on the face
      // straight ahead of the spawn gets the Eiffel Tower, so it's on the horizon at the start.
      // The tower square sits on the edge of its face nearest the spawn (j = 0 borders +Y).
      const randomCell = Math.floor(rand() * N * N);
      const squareCell = fi === 5 ? 1 * N + 0 : randomCell;
      for (let i = 0; i < N; i++) {
        for (let j = 0; j < N; j++) {
          // Curb line, then the building line one sidewalk further in.
          const outer: Rect = [-1 + (2 * i) / N + s, -1 + (2 * (i + 1)) / N - s, -1 + (2 * j) / N + s, -1 + (2 * (j + 1)) / N - s];
          const inner: Rect = [outer[0] + sw, outer[1] - sw, outer[2] + sw, outer[3] - sw];
          ground.addSidewalk(face, outer, inner);
          // The bird keeps to the road: every cell is solid from the curb in.
          const [o0, o1, o2, o3] = outer;
          this.addFootprint([faceDir(face, o0, o2), faceDir(face, o1, o2), faceDir(face, o1, o3), faceDir(face, o0, o3)]);
          ground.addCrossings(face, outer, s);
          const [a0, a1, b0, b1] = inner;
          const kind = i * N + j === squareCell && fi !== 2 ? (fi === 5 ? 'tower' : 'square') : 'block';
          this.cells.push({ face, outer, inner, kind });
          if (kind === 'block') this.addBlock(face, a0, a1, b0, b1, rand);
          else this.addSquare(face, a0, a1, b0, b1, kind === 'tower');
        }
      }
    });
    this.group.add(...ground.meshes());

    const mat = (m: Material) => {
      m.polygonOffset = true;
      m.polygonOffsetFactor = 1;
      m.polygonOffsetUnits = 1;
      return withCutout(m);
    };
    const tinted = (map?: () => Texture) => {
      const m = toon('#ffffff');
      m.vertexColors = true;
      if (map) m.map = map();
      return mat(m);
    };
    for (const [style, geo] of this.facades) this.group.add(new Mesh(geo.build(), tinted(style.facade)));
    for (const [kind, geo] of this.mansards) this.group.add(new Mesh(geo.build(), tinted(ROOF_TEXTURES[kind])));
    this.group.add(
      new Mesh(this.firewalls.build(), tinted()),
      new Mesh(this.roofs.build(), tinted()),
      new Mesh(this.chimneys.build(), tinted()),
    );

    const lineGeo = new LineSegmentsGeometry();
    lineGeo.setPositions(this.edges);
    this.lineMaterial = withCutout(new LineMaterial({ color: INK, linewidth: c.inkLineWidth }));
    this.group.add(new LineSegments2(lineGeo, this.lineMaterial));
  }

  /** Fat ink lines are sized in pixels and need the viewport size. */
  setResolution(width: number, height: number): void {
    this.lineMaterial.resolution.set(width, height);
  }

  // --- Blocks ------------------------------------------------------------------------

  private addBlock(face: Face, a0: number, a1: number, b0: number, b1: number, rand: () => number): void {

    // Split the block into lots: mostly 2×2, sometimes 3×2 or a pair of big
    // buildings. Each lot is its own building; many share the block's style.
    const r = rand();
    const [na, nb] = r < 0.6 ? [2, 2] : r < 0.85 ? (rand() < 0.5 ? [3, 2] : [2, 3]) : rand() < 0.5 ? [2, 1] : [1, 2];
    const splits = (lo: number, hi: number, n: number) => {
      const cuts = [lo];
      for (let k = 1; k < n; k++) cuts.push(lo + ((hi - lo) * (k + (rand() - 0.5) * 0.35)) / n);
      cuts.push(hi);
      return cuts;
    };
    const as = splits(a0, a1, na);
    const bs = splits(b0, b1, nb);
    const blockStyle = pickStyle(rand);
    for (let i = 0; i < na; i++) {
      for (let j = 0; j < nb; j++) {
        const [la0, la1, lb0, lb1] = [as[i], as[i + 1], bs[j], bs[j + 1]];
        // Edges not on the block's outline are party walls between neighbours.
        const interior = [lb0 !== b0, la1 !== a1, lb1 !== b1, la0 !== a0];
        const style = rand() < 0.6 ? blockStyle : pickStyle(rand);
        this.addBuilding(face, la0, la1, lb0, lb1, interior, style, rand);
      }
    }
  }

  private addBuilding(
    face: Face,
    a0: number,
    a1: number,
    b0: number,
    b1: number,
    interior: boolean[], // per edge: bottom, right, top, left
    style: BuildingStyle,
    rand: () => number,
  ): void {
    const R = this.radius;
    const dirs = [faceDir(face, a0, b0), faceDir(face, a1, b0), faceDir(face, a1, b1), faceDir(face, a0, b1)];
    const center = faceDir(face, (a0 + a1) / 2, (b0 + b1) / 2);
    const h = style.height[0] + rand() * (style.height[1] - style.height[0]);
    const hr = style.roofHeight[0] + rand() * (style.roofHeight[1] - style.roofHeight[0]);
    const inset = style.roofInset;
    const tint = pickTint(style.facadeTints, rand);
    const roofTint = pickTint(style.roofTints, rand);
    const firewall = new Color(style.firewall).multiply(tint);
    const roofTop = new Color(ROOF_TOPS[style.roof]).multiply(roofTint);
    const mansards = this.mansards.get(style.roof)!;

    const base = dirs.map((d) => d.clone().multiplyScalar(R - 0.3));
    const foot = dirs.map((d) => d.clone().multiplyScalar(R));
    const eave = dirs.map((d) => d.clone().multiplyScalar(R + h));
    const top = dirs.map((d) => d.clone().lerp(center, inset).normalize().multiplyScalar(R + h + hr));

    for (let i = 0; i < 4; i++) {
      const j = (i + 1) % 4;
      const outward = dirs[i].clone().add(dirs[j]).multiplyScalar(0.5).sub(center);
      const bays = Math.max(1, Math.round((dirs[i].distanceTo(dirs[j]) * R) / style.bayWidth));
      const uvs: UV[] = [
        [0, 0],
        [bays, 0],
        [bays, 1],
        [0, 1],
      ];
      const wall = [base[i], base[j], eave[j], eave[i]];
      if (interior[i]) this.firewalls.quad(wall, uvs, outward, firewall);
      else this.facades.get(style)!.quad(wall, uvs, outward, tint);
      const width = dirs[i].distanceTo(dirs[j]) * R;
      if (!interior[i] && width > 1.8) {
        const mid = dirs[i].clone().add(dirs[j]).normalize();
        const tangent = (v: Vector3) => v.addScaledVector(mid, -v.dot(mid)).normalize();
        this.storefronts.push({
          dir: mid,
          outward: tangent(outward.clone()),
          along: tangent(dirs[j].clone().sub(dirs[i])),
          width,
        });
      }
      mansards.quad([eave[i], eave[j], top[j], top[i]], uvs, outward, roofTint);

      this.edge(foot[i], eave[i]);
      this.edge(eave[i], eave[j]);
      this.edge(eave[i], top[i]);
      this.edge(top[i], top[j]);
    }
    this.roofs.quad(top, NO_UV, center, roofTop);
    this.rooftops.push({ dir: center, radius: R + h + hr, style: style.name });

    // A chimney stack or two on the roof.
    const stacks = 1 + Math.floor(rand() * 2);
    for (let k = 0; k < stacks; k++) {
      const d = faceDir(face, a0 + (a1 - a0) * (0.3 + rand() * 0.4), b0 + (b1 - b0) * (0.3 + rand() * 0.4));
      this.addChimney(d, R + h + hr - 0.1, pickTint(style.chimneyTints, rand));
    }
  }

  private addChimney(d: Vector3, baseRadius: number, color: Color): void {
    const [t1, t2] = frameAt(d);
    const hw = 0.14;
    const hd = 0.32;
    const ht = 0.55;
    const corner = (x: number, z: number, y: number) =>
      d.clone().multiplyScalar(baseRadius + y).addScaledVector(t1, x).addScaledVector(t2, z);
    const lo = [corner(-hw, -hd, 0), corner(hw, -hd, 0), corner(hw, hd, 0), corner(-hw, hd, 0)];
    const hi = [corner(-hw, -hd, ht), corner(hw, -hd, ht), corner(hw, hd, ht), corner(-hw, hd, ht)];
    const mid = d.clone().multiplyScalar(baseRadius + ht / 2);
    for (let i = 0; i < 4; i++) {
      const j = (i + 1) % 4;
      const outward = lo[i].clone().add(lo[j]).multiplyScalar(0.5).sub(d.clone().multiplyScalar(baseRadius));
      this.chimneys.quad([lo[i], lo[j], hi[j], hi[i]], NO_UV, outward, color);
      this.edge(lo[i], hi[i]);
      this.edge(hi[i], hi[j]);
    }
    this.chimneys.quad(hi, NO_UV, hi[0].clone().sub(mid).projectOnVector(d), color);
  }

  // --- Squares -----------------------------------------------------------------------

  private addSquare(face: Face, a0: number, a1: number, b0: number, b1: number, tower: boolean): void {
    const R = this.radius;
    const lawn = new Geo();
    const steps = 8;
    const at = (x: number, y: number) =>
      faceDir(face, a0 + ((a1 - a0) * x) / steps, b0 + ((b1 - b0) * y) / steps).multiplyScalar(R + CONFIG.curbHeight + 0.02);
    const mid = faceDir(face, (a0 + a1) / 2, (b0 + b1) / 2);
    for (let x = 0; x < steps; x++) {
      for (let y = 0; y < steps; y++) {
        lawn.quad([at(x, y), at(x + 1, y), at(x + 1, y + 1), at(x, y + 1)], NO_UV, mid);
      }
    }
    this.group.add(new Mesh(lawn.build(), toon('#a7b98f')));
    const ring = [at(0, 0), at(steps, 0), at(steps, steps), at(0, steps)];
    for (let i = 0; i < 4; i++) {
      // Follow the curve with short segments so the outline hugs the ground.
      for (let k = 0; k < steps; k++) {
        const p = ring[i].clone().lerp(ring[(i + 1) % 4], k / steps).setLength(R + CONFIG.curbHeight + 0.04);
        const q = ring[i].clone().lerp(ring[(i + 1) % 4], (k + 1) / steps).setLength(R + CONFIG.curbHeight + 0.04);
        this.edge(p, q);
      }
    }

    if (tower) {
      const center = faceDir(face, (a0 + a1) / 2, (b0 + b1) / 2);
      const t1 = face.u.clone().addScaledVector(center, -face.u.dot(center)).normalize();
      const t2 = center.clone().cross(t1);
      const halfBase = (Math.min(a1 - a0, b1 - b0) / 2) * (Math.PI / 4) * R * 0.85;
      const segments = eiffelTower(center, R + CONFIG.curbHeight, t1, t2, halfBase);
      for (let i = 0; i < segments.length; i += 2) this.edge(segments[i], segments[i + 1]);
    }
  }

  // --- Collision ---------------------------------------------------------------------

  private addFootprint(corners: Vector3[]): void {
    const center = corners.reduce((acc, p) => acc.add(p), new Vector3()).normalize();
    const normals = corners.map((p, i) => {
      const n = p.clone().cross(corners[(i + 1) % 4]).normalize();
      return n.dot(center) < 0 ? n.negate() : n;
    });
    const reach = Math.max(...corners.map((p) => p.angleTo(center))) + 0.1;
    this.footprints.push({ center, cosReach: Math.cos(reach), normals });
  }

  private edge(a: Vector3, b: Vector3): void {
    this.edges.push(a.x, a.y, a.z, b.x, b.y, b.z);
  }

  /**
   * Push the player's surface position `up` back off any curb (each cell is
   * solid from its curb line in) and remove the velocity that points into it,
   * so he slides along.
   */
  resolve(up: Vector3, velocity: Vector3): void {
    const pr = CONFIG.playerRadius / this.radius;

    for (const fp of this.footprints) {
      if (up.dot(fp.center) < fp.cosReach) continue;
      let pen = Infinity;
      let hit: Vector3 | null = null;
      for (const n of fp.normals) {
        const d = up.dot(n) + pr; // > 0 means inside this edge (with the player's radius)
        if (d <= 0) {
          hit = null;
          break;
        }
        if (d < pen) {
          pen = d;
          hit = n;
        }
      }
      if (hit) {
        up.addScaledVector(hit, -pen).normalize();
        const into = velocity.dot(hit);
        if (into > 0) velocity.addScaledVector(hit, -into);
      }
    }

    velocity.addScaledVector(up, -velocity.dot(up));
  }
}
