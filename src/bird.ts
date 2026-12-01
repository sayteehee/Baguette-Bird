import {
  BufferGeometry,
  Color,
  CubicBezierCurve,
  DoubleSide,
  Group,
  Material,
  Mesh,
  MeshBasicMaterial,
  PerspectiveCamera,
  Shape,
  ShapeGeometry,
  Vector2,
  Vector3,
} from 'three';
import { SVGLoader, type StrokeStyle } from 'three/addons/loaders/SVGLoader.js';
import birdSvg from '../bird.svg?raw';
import { CONFIG } from './config';
import { Player } from './player';
import { INK } from './toon';

type PartName = 'legBack' | 'legFront' | 'body' | 'head' | 'baguette';

// Pivot points in SVG units (from the brief).
const PIVOTS: Record<PartName, [number, number]> = {
  legBack: [272, 688],
  legFront: [350, 690],
  body: [0, 0],
  head: [300, 380],
  baguette: [300, 470],
};

// SVG element id -> animated part. The `wing-raised` group in the SVG is
// actually the baguette tucked under his wing (outline plus two score marks);
// its un-named paths resolve via their parent group.
const ID_TO_PART: Record<string, PartName> = {
  'leg-back': 'legBack',
  'leg-front': 'legFront',
  body: 'body',
  'wing-folded': 'body',
  'head-neck-beak': 'head',
  eye: 'head',
  'wing-raised': 'baguette',
};

// Order the lines draw themselves in during the intro.
const DRAW_ORDER = ['leg-back', 'leg-front', 'body', 'wing-folded', 'head-neck-beak', 'eye'];

// The bird stands on its feet: this SVG point becomes the model's origin.
const ANCHOR = new Vector2(290, 886);
const SVG_HEIGHT = 836; // top of head (~50) to toes (~886)

// The tattoo has no chest line because the baguette covers it. We add one,
// shown in full when his wing is empty and clipped to the baguette's outline
// when he's carrying one.
const CHEST = new CubicBezierCurve(
  new Vector2(232, 325), // front of the neck
  new Vector2(212, 362),
  new Vector2(180, 405),
  new Vector2(172, 455), // front of the body
);

const DEG = Math.PI / 180;
const _cam = new Vector3();

// The bird is cut from paper: a cream fill and a halo behind the ink lines keep
// him readable against busy cobbles and facades.
const PAPER = '#f4efe4';
const HALO_EXTRA = 28; // halo stroke is this much wider than the ink, in SVG units
const CRUST_HOT = new Color('#e3a24a');
const CRUST_COLD = new Color('#d6cbb2');

// Steam wisps rise from along the baguette's crust (SVG x), clear of the beak.
const STEAM_X = [92, 130, 168];
/** Warmth thresholds shared with the delivery tips: hot, lukewarm, else cold. */
export const WARM_HOT = 0.6;
export const WARM_LUKEWARM = 0.25;

/** One SVG path of the bird, flattened to polylines, with the part it animates with. */
interface BirdPath {
  id: string;
  part: PartName;
  subPaths: Vector2[][];
}

let cachedPaths: BirdPath[] | null = null;

/** The tattoo's paths, parsed once and shared by the player and every customer bird. */
function birdPaths(): BirdPath[] {
  if (cachedPaths) return cachedPaths;
  cachedPaths = [];
  for (const shapePath of new SVGLoader().parse(birdSvg).paths) {
    const node = shapePath.userData?.node as Element | undefined;
    if (!node) continue;
    const id = node.id || (node.parentElement?.id ?? '');
    const part = ID_TO_PART[id];
    if (!part) continue;
    const subPaths = shapePath.subPaths.map((s) => s.getPoints(24)).filter((p) => p.length >= 2);
    cachedPaths.push({ id, part, subPaths });
  }
  return cachedPaths;
}

/** Place SVG space so the bird's feet are at the origin and it is `height` tall. */
function svgSpaceGroup(height: number): Group {
  const k = height / SVG_HEIGHT;
  const g = new Group();
  g.scale.set(k, -k, k);
  g.position.set(-ANCHOR.x * k, ANCHOR.y * k, 0);
  return g;
}

/** A group that rotates its contents around an SVG-space pivot point. */
function pivotGroup(parent: Group, [px, py]: [number, number]): Group {
  const pivot = new Group();
  pivot.position.set(px, py, 0);
  const offset = new Group();
  offset.position.set(-px, -py, 0);
  pivot.add(offset);
  parent.add(pivot);
  return pivot;
}

/** Closed outlines for the paper fills: body (with chest), head, and the baguette. */
function silhouette(): { body: Vector2[]; head: Vector2[]; baguette: Vector2[] } {
  const first = (id: string) => birdPaths().find((p) => p.id === id)?.subPaths[0] ?? [];
  const chest = CHEST.getPoints(32).reverse();
  return {
    // Back and belly, then up the chest to the front of the neck.
    body: [...first('body'), ...chest],
    head: first('head-neck-beak'),
    baguette: birdPaths().find((p) => p.part === 'baguette')?.subPaths[0] ?? [],
  };
}

function fillGeometry(outline: Vector2[]): ShapeGeometry | null {
  return outline.length >= 3 ? new ShapeGeometry(new Shape(outline)) : null;
}

/**
 * A still copy of the tattoo bird (no baguette) for the neighbours who order
 * bread: the same line art, optionally in a beret, with a head that can nod.
 */
export function lineBird(
  height: number,
  strokeWidth: number,
  material: Material,
  beret?: Material,
  fillMaterial?: Material,
): { object: Group; head: Group } {
  const object = new Group();
  const svgSpace = svgSpaceGroup(height);
  object.add(svgSpace);
  const body = pivotGroup(svgSpace, PIVOTS.body);
  const head = pivotGroup(svgSpace, PIVOTS.head);
  const style = SVGLoader.getStrokeStyle(strokeWidth, INK, 'round', 'round');
  const add = (into: Group, points: Vector2[]) => {
    const geo = SVGLoader.pointsToStroke(points, style);
    if (geo) (into.children[0] as Group).add(new Mesh(geo, material));
  };
  for (const path of birdPaths()) {
    if (path.part === 'baguette') continue;
    for (const points of path.subPaths) add(path.part === 'head' ? head : body, points);
  }
  add(body, CHEST.getPoints(32));
  // Paper fill a hair behind the lines, so wall and window textures don't show through.
  const sil = silhouette();
  for (const [into, outline] of [
    [body, sil.body],
    [head, sil.head],
  ] as const) {
    const geo = fillMaterial && fillGeometry(outline);
    if (!geo) continue;
    const fill = new Mesh(geo, fillMaterial);
    fill.position.z = -6;
    (into.children[0] as Group).add(fill);
  }
  if (beret) {
    // A flat cap tipped over the back of the head, with a little stalk on top.
    const cap = new Shape();
    cap.absellipse(360, 66, 74, 24, 0, Math.PI * 2, false, -0.18);
    const stalk = new Shape();
    stalk.absellipse(372, 38, 9, 12, 0, Math.PI * 2, false, 0);
    (head.children[0] as Group).add(new Mesh(new ShapeGeometry([cap, stalk]), beret));
  }
  return { object, head };
}

/** One stroked sub-path; its geometry is rebuilt while it draws on (or off). */
interface Stroke {
  mesh: Mesh;
  points: Vector2[];
  cumulative: number[]; // arc length at each point
  delay: number; // seconds after its draw-on starts
  baguette: boolean;
  chest?: boolean;
  shown: number; // fraction currently drawn, to skip rebuilding when unchanged
}

/**
 * The tattoo bird as flat line art, always shown in side profile like the SVG.
 *
 * The drawing sits on a vertical card that turns around the surface normal to
 * face the camera, so you never see it edge-on. It mirrors itself (a quick
 * paper flip) when you walk the other way on screen. Parts hinge around the
 * pivots from the brief for the head bob, walk cycle and hop.
 *
 * The baguette under his wing starts hidden: it draws itself on when he picks
 * one up and un-draws when it's delivered.
 */
export class Bird {
  readonly object = new Group(); // billboard card + flip
  private readonly parts = {} as Record<PartName, Group>;
  private readonly strokes: Stroke[] = [];
  private readonly style: StrokeStyle;
  // Drawn as an overlay on a flat card, so layering is by render order, not depth:
  // paper (-2), baguette crust (-1), then ink (0) on top.
  private readonly material = overlayMaterial(INK, 1);
  private readonly paper = overlayMaterial(PAPER, 0); // fades in once the lines are drawn
  private readonly crustPaper = overlayMaterial(PAPER, 0);
  private readonly crust = overlayMaterial('#e3a24a', 0);

  private time = 0;
  private flip = 1; // 1 = facing left (as drawn), -1 = mirrored
  private flipTarget = 1;
  private walkPhase = 0;
  private legBack = 0;
  private legFront = 0;
  private baguetteTilt = 0;
  private carrying = false;
  private carryClock = 0; // seconds into the baguette's draw-on; runs backwards to un-draw
  private readonly maskedChest = new Group(); // chest line minus the part behind the baguette
  private warmth = 0; // 0 cold .. 1 fresh from the oven
  private readonly steam: Mesh[] = [];
  private readonly steamStyle = SVGLoader.getStrokeStyle(7, INK, 'round', 'round');

  constructor() {
    // SVG space: y points down, so mirror Y; place the anchor at the origin.
    const svgSpace = svgSpaceGroup(CONFIG.birdHeight);
    this.object.add(svgSpace);

    for (const name of Object.keys(PIVOTS) as PartName[]) this.parts[name] = pivotGroup(svgSpace, PIVOTS[name]);

    this.style = SVGLoader.getStrokeStyle(CONFIG.birdStrokeWidth, INK, 'round', 'round');

    let baguetteIndex = 0;
    let baguetteOutline: Vector2[] = [];
    for (const { id, part, subPaths } of birdPaths()) {
      const baguette = part === 'baguette';
      const order = DRAW_ORDER.indexOf(id);

      subPaths.forEach((points, i) => {
        const cumulative = [0];
        for (let j = 1; j < points.length; j++) {
          cumulative.push(cumulative[j - 1] + points[j].distanceTo(points[j - 1]));
        }
        const mesh = new Mesh(new BufferGeometry(), this.material);
        mesh.visible = false;
        (this.parts[part].children[0] as Group).add(mesh);
        // Intro strokes stagger by part; baguette strokes stagger outline first, then score marks.
        if (baguette && baguetteIndex === 0) baguetteOutline = points;
        const delay = baguette ? baguetteIndex++ * 0.12 : order * 0.16 + i * 0.05;
        this.strokes.push({ mesh, points, cumulative, delay, baguette, shown: 0 });
      });
    }

    this.addChest(baguetteOutline);
    this.addPaper();

    // Wisps of steam curling up off a warm baguette.
    const baguette = this.parts.baguette.children[0] as Group;
    for (let i = 0; i < STEAM_X.length; i++) {
      const mesh = new Mesh(new BufferGeometry(), this.material);
      mesh.visible = false;
      baguette.add(mesh);
      this.steam.push(mesh);
    }
  }

  /** Full chest line (draws on with the body) plus its clipped twin for when he carries. */
  private addChest(baguetteOutline: Vector2[]): void {
    const body = this.parts.body.children[0] as Group;
    const points = CHEST.getPoints(32);
    const cumulative = [0];
    for (let j = 1; j < points.length; j++) cumulative.push(cumulative[j - 1] + points[j].distanceTo(points[j - 1]));
    const mesh = new Mesh(new BufferGeometry(), this.material);
    mesh.visible = false;
    body.add(mesh);
    // Draw on right after the body outline.
    const delay = (DRAW_ORDER.indexOf('body') + 0.5) * 0.16;
    this.strokes.push({ mesh, points, cumulative, delay, baguette: false, chest: true, shown: 0 });

    // The baguette outline is open along the body; the polygon test closes it.
    for (const run of clipOutside(points, baguetteOutline)) {
      const geo = SVGLoader.pointsToStroke(run, this.style);
      if (geo) this.maskedChest.add(new Mesh(geo, this.material));
    }
    this.maskedChest.visible = false;
    body.add(this.maskedChest);
  }

  /** Paper fill and a paper halo behind the lines, plus a crust-coloured baguette. */
  private addPaper(): void {
    const halo = SVGLoader.getStrokeStyle(CONFIG.birdStrokeWidth + HALO_EXTRA, PAPER, 'round', 'round');
    const under = (part: PartName, geo: BufferGeometry | null, material: Material, order: number) => {
      if (!geo) return;
      const mesh = new Mesh(geo, material);
      mesh.renderOrder = order;
      (this.parts[part].children[0] as Group).add(mesh);
    };
    const sil = silhouette();
    under('body', fillGeometry(sil.body), this.paper, -2);
    under('head', fillGeometry(sil.head), this.paper, -2);
    // Halo around the outline and legs (the folded wing sits inside the fill).
    for (const { id, part, subPaths } of birdPaths()) {
      if (!['body', 'head-neck-beak', 'leg-back', 'leg-front'].includes(id)) continue;
      for (const points of subPaths) under(part, SVGLoader.pointsToStroke(points, halo), this.paper, -2);
    }
    under('body', SVGLoader.pointsToStroke(CHEST.getPoints(32), halo), this.paper, -2);
    // The baguette: crust colour inside, its own halo so it reads over the body.
    under('baguette', SVGLoader.pointsToStroke([...sil.baguette, sil.baguette[0]], halo), this.crustPaper, -1.5);
    under('baguette', fillGeometry(sil.baguette), this.crust, -1);
  }

  /** Tuck a baguette under his wing (draws on) or hand it over (un-draws). */
  setCarrying(on: boolean): void {
    this.carrying = on;
  }

  /** Hand one baguette over while keeping others: the one under his wing redraws. */
  handOff(): void {
    if (this.carrying) this.carryClock = 0;
  }

  /** How warm the bread under his wing is (0..1); warmer bread steams more. */
  setWarmth(w: number): void {
    this.warmth = w;
  }

  update(dt: number, player: Player, camera: PerspectiveCamera): void {
    this.time += dt;
    const full = 0.24 + CONFIG.birdDrawDuration;
    this.carryClock = this.carrying ? Math.min(full, this.carryClock + dt) : Math.max(0, this.carryClock - dt * 1.5);
    this.drawStrokes();
    this.updateChest();
    this.updateSteam(this.carrying && this.carryClock >= full);
    // Paper fades in as the intro lines finish; the crust as the baguette's outline does.
    this.paper.opacity = Math.min(1, Math.max(0, (this.time - 1.0) / 0.5));
    const crust = Math.min(1, Math.max(0, (this.carryClock - 0.2) / 0.3));
    this.crust.opacity = this.crustPaper.opacity = crust;
    this.crust.color.copy(CRUST_COLD).lerp(CRUST_HOT, this.warmth);
    this.faceCamera(player, camera, dt);
    this.animate(dt, player);
  }

  // --- Line draw-on, like the stroke-dashoffset prototype ---
  private drawStrokes(): void {
    for (const s of this.strokes) {
      const clock = s.baguette ? this.carryClock : this.time - 0.3;
      const t = Math.min(1, Math.max(0, (clock - s.delay) / CONFIG.birdDrawDuration));
      if (t === s.shown) continue;
      s.shown = t;
      const eased = 1 - Math.pow(1 - t, 3);
      const total = s.cumulative[s.cumulative.length - 1];
      const pts = t >= 1 ? s.points : partialPath(s.points, s.cumulative, total * eased);
      const geo = pts.length >= 2 ? SVGLoader.pointsToStroke(pts, this.style) : null;
      s.mesh.visible = !!geo && t > 0;
      if (geo) {
        s.mesh.geometry.dispose();
        s.mesh.geometry = geo;
      }
    }
  }

  /** Swap to the clipped chest once the baguette is mostly drawn, and back as it un-draws. */
  private updateChest(): void {
    const chest = this.strokes.find((s) => s.chest)!;
    if (chest.shown < 1) return; // still drawing on in the intro
    const masked = this.carryClock > 0.2;
    chest.mesh.visible = !masked;
    this.maskedChest.visible = masked;
  }

  /**
   * Steam: three wisps when the bread is hot, one when it's lukewarm, none when
   * cold. Each wisp rises off the crust, grows, then thins away, on a loop.
   */
  private updateSteam(show: boolean): void {
    const wisps = !show ? 0 : this.warmth >= WARM_HOT ? 3 : this.warmth >= WARM_LUKEWARM ? 1 : 0;
    this.steam.forEach((mesh, i) => {
      // With a single wisp, use the middle one.
      const active = wisps === 3 || (wisps === 1 && i === 1);
      const phase = (this.time * 0.55 + i / 3) % 1;
      const length = 70 * Math.sin(Math.PI * phase);
      mesh.visible = active && length > 6;
      if (!mesh.visible) return;
      const x0 = STEAM_X[i] - phase * 14;
      const y0 = 258 - phase * 85;
      const pts: Vector2[] = [];
      for (let k = 0; k <= 10; k++) {
        const f = k / 10;
        pts.push(new Vector2(x0 + Math.sin(k * 0.9 + this.time * 5 + i * 2) * 8 * (0.3 + f), y0 - length * f));
      }
      const geo = SVGLoader.pointsToStroke(pts, this.steamStyle);
      if (!geo) return;
      mesh.geometry.dispose();
      mesh.geometry = geo;
    });
  }

  // --- Billboard around the surface normal, mirror for screen direction ---
  private faceCamera(player: Player, camera: PerspectiveCamera, dt: number): void {
    const parent = this.object.parent!;
    parent.updateWorldMatrix(true, false);
    _cam.copy(camera.position);
    parent.worldToLocal(_cam);
    const yaw = Math.atan2(_cam.x, _cam.z);
    this.object.rotation.y = yaw;

    // The card's +X is screen-right. Facing is the parent's +Z, so facing·cardX = -sin(yaw).
    if (player.speedFraction > 0.15) {
      const screenRight = -Math.sin(yaw);
      if (screenRight > 0.2) this.flipTarget = -1;
      else if (screenRight < -0.2) this.flipTarget = 1;
    }
    // Lerp through zero for a quick paper-flip turn.
    this.flip += (this.flipTarget - this.flip) * (1 - Math.exp(-18 * dt));
    this.object.scale.x = this.flip;
  }

  // --- Head bob, walk cycle, hop tuck ---
  private animate(dt: number, player: Player): void {
    const speed = player.speedFraction;
    const grounded = player.grounded;

    // Head: idle bob between -5° and +3° over ~3 s, plus a nod while walking.
    this.walkPhase += speed * dt * CONFIG.birdStepRate;
    const idleBob = -1 + 4 * Math.sin((this.time * Math.PI * 2) / 3);
    const nod = Math.sin(this.walkPhase * 2) * 4 * speed;
    this.parts.head.rotation.z = (idleBob * (1 - speed) + nod) * DEG;

    // Legs: alternate swing on the ground, tuck back in the air.
    let backTarget: number;
    let frontTarget: number;
    if (grounded) {
      const swing = Math.sin(this.walkPhase) * 26 * speed;
      backTarget = swing;
      frontTarget = -swing;
    } else {
      backTarget = -22;
      frontTarget = -14;
    }
    const k = 1 - Math.exp(-20 * dt);
    this.legBack += (backTarget - this.legBack) * k;
    this.legFront += (frontTarget - this.legFront) * k;
    this.parts.legBack.rotation.z = this.legBack * DEG;
    this.parts.legFront.rotation.z = this.legFront * DEG;

    // Baguette: jostles a little with each step and clamps tight mid-hop.
    const tiltTarget = grounded ? Math.sin(this.walkPhase * 2) * 2.5 * speed : -5;
    this.baguetteTilt += (tiltTarget - this.baguetteTilt) * (1 - Math.exp(-12 * dt));
    this.parts.baguette.rotation.z = this.baguetteTilt * DEG;
  }
}

/** A flat colour for the bird overlay: no depth, layered by render order. */
function overlayMaterial(color: string, opacity: number): MeshBasicMaterial {
  return new MeshBasicMaterial({ color, side: DoubleSide, transparent: true, opacity, depthTest: false, depthWrite: false });
}

/** Ray-casting point-in-polygon test. */
function insidePolygon(p: Vector2, poly: Vector2[]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i];
    const b = poly[j];
    if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) inside = !inside;
  }
  return inside;
}

/** The runs of a polyline that lie outside a polygon, with exact crossing points. */
function clipOutside(points: Vector2[], poly: Vector2[]): Vector2[][] {
  const runs: Vector2[][] = [];
  let run: Vector2[] = [];
  const crossing = (out: Vector2, inn: Vector2) => {
    let lo = out.clone();
    let hi = inn.clone();
    for (let k = 0; k < 16; k++) {
      const mid = lo.clone().lerp(hi, 0.5);
      if (insidePolygon(mid, poly)) hi = mid;
      else lo = mid;
    }
    return lo;
  };
  for (let i = 0; i < points.length; i++) {
    const inside = insidePolygon(points[i], poly);
    const prevInside = i > 0 && insidePolygon(points[i - 1], poly);
    if (!inside) {
      if (i > 0 && prevInside) run.push(crossing(points[i], points[i - 1]));
      run.push(points[i]);
    } else if (i > 0 && !prevInside) {
      run.push(crossing(points[i - 1], points[i]));
      if (run.length >= 2) runs.push(run);
      run = [];
    }
  }
  if (run.length >= 2) runs.push(run);
  return runs;
}

/** The first `length` units of a polyline, ending on an interpolated point. */
function partialPath(points: Vector2[], cumulative: number[], length: number): Vector2[] {
  const out: Vector2[] = [points[0]];
  for (let i = 1; i < points.length; i++) {
    if (cumulative[i] <= length) {
      out.push(points[i]);
      continue;
    }
    const segment = cumulative[i] - cumulative[i - 1];
    const f = segment > 0 ? (length - cumulative[i - 1]) / segment : 0;
    if (f > 0.001) out.push(points[i - 1].clone().lerp(points[i], f));
    break;
  }
  return out;
}
