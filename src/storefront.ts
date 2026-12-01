import {
  CanvasTexture,
  CylinderGeometry,
  DoubleSide,
  Group,
  Material,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  PlaneGeometry,
  SRGBColorSpace,
  Sprite,
  SpriteMaterial,
} from 'three';
import type { Storefront } from './city';
import { CONFIG } from './config';
import { withCutout } from './cutout';
import { INK, inked } from './toon';

const CREAM = '#f3ead6';
const GOLD = '#d9a55b';

function canvas(w: number, h: number, draw: (g: CanvasRenderingContext2D) => void): CanvasTexture {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  draw(c.getContext('2d')!);
  const tex = new CanvasTexture(c);
  tex.colorSpace = SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

/** A golden baguette with score marks, drawn on a canvas. */
export function drawBaguette(g: CanvasRenderingContext2D, x: number, y: number, len: number, thick: number, angle: number) {
  g.save();
  g.translate(x, y);
  g.rotate(angle);
  g.fillStyle = GOLD;
  g.strokeStyle = INK;
  g.lineWidth = Math.max(2, thick * 0.14);
  g.beginPath();
  g.roundRect(-len / 2, -thick / 2, len, thick, thick / 2);
  g.fill();
  g.stroke();
  g.lineWidth = Math.max(1.5, thick * 0.1);
  g.beginPath();
  for (let i = -1.5; i <= 1.5; i++) {
    const sx = (i * len) / 5;
    g.moveTo(sx - thick * 0.35, thick * 0.2);
    g.lineTo(sx + thick * 0.35, -thick * 0.2);
  }
  g.stroke();
  g.restore();
}

export function drawSign(g: CanvasRenderingContext2D, w: number, h: number, bg: string, title: string, sub?: string) {
  g.fillStyle = bg;
  g.fillRect(0, 0, w, h);
  g.strokeStyle = INK;
  g.lineWidth = 10;
  g.strokeRect(5, 5, w - 10, h - 10);
  g.fillStyle = CREAM;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.font = `bold ${sub ? 46 : 52}px Georgia, 'Times New Roman', serif`;
  g.fillText(title, w / 2, sub ? 44 : 52);
  if (sub) {
    g.font = `italic 30px Georgia, 'Times New Roman', serif`;
    g.fillText(sub, w / 2, 86);
  }
  g.lineWidth = 4;
  g.beginPath();
  g.moveTo(14, 110);
  g.lineTo(w - 14, 110);
  g.stroke();
}

/** Local frame on the wall: X along the wall, Y up (surface normal), Z out into the street. */
export function wallFrame(sf: Storefront, radius: number): Matrix4 {
  const along = sf.along.clone();
  if (along.clone().cross(sf.dir).dot(sf.outward) < 0) along.negate();
  return new Matrix4()
    .makeBasis(along, sf.dir, sf.outward)
    .setPosition(sf.dir.clone().multiplyScalar(radius).addScaledVector(sf.outward, 0.05));
}

function wallGroup(sf: Storefront, radius: number): Group {
  const g = new Group();
  g.matrixAutoUpdate = false;
  g.matrix.copy(wallFrame(sf, radius));
  return g;
}

function signPanel(tex: CanvasTexture, w: number, h: number): Mesh {
  const geo = new PlaneGeometry(w, h);
  geo.translate(0, h / 2, 0);
  return new Mesh(geo, withCutout(new MeshBasicMaterial({ map: tex })));
}

/** Green boulangerie shopfront: sign plus a window full of bread. */
export function buildBoulangerie(sf: Storefront, radius: number): Group {
  const g = wallGroup(sf, radius);
  const w = Math.min(sf.width - 0.3, 3.2);
  const tex = canvas(512, 256, (c) => {
    drawSign(c, 512, 256, '#2f5d50', 'BOULANGERIE');
    c.fillStyle = '#f6e7c4';
    c.fillRect(40, 128, 432, 108);
    c.strokeStyle = INK;
    c.lineWidth = 6;
    c.strokeRect(40, 128, 432, 108);
    for (let i = 0; i < 4; i++) drawBaguette(c, 120 + i * 90, 185, 120, 22, -0.5 + (i % 2) * 0.25);
  });
  g.add(signPanel(tex, w, 1.6));
  return g;
}

/** Café front: burgundy sign, striped awning and a couple of terrace tables. */
export function buildCafe(sf: Storefront, radius: number, name: string): Group {
  const g = wallGroup(sf, radius);
  const w = Math.min(sf.width - 0.3, 3.2);
  const tex = canvas(512, 256, (c) => {
    drawSign(c, 512, 256, '#7a2e2a', 'CAFÉ', name);
    c.fillStyle = '#f2c66d';
    c.fillRect(40, 128, 432, 108);
    c.strokeStyle = INK;
    c.lineWidth = 6;
    c.strokeRect(40, 128, 432, 108);
    c.beginPath();
    for (const x of [184, 328]) {
      c.moveTo(x, 128);
      c.lineTo(x, 236);
    }
    c.stroke();
  });
  g.add(signPanel(tex, w, 1.6));

  // Awning: hangs from the wall above the sign and tips down toward the street.
  const stripes = canvas(256, 64, (c) => {
    for (let i = 0; i < 8; i++) {
      c.fillStyle = i % 2 ? CREAM : '#b8382f';
      c.fillRect(i * 32, 0, 32, 64);
    }
    c.strokeStyle = INK;
    c.lineWidth = 6;
    c.strokeRect(3, 3, 250, 58);
  });
  const tilt = 0.4;
  const depth = 1.0;
  const awningGeo = new PlaneGeometry(w + 0.2, depth);
  awningGeo.rotateX(Math.PI / 2 + tilt);
  awningGeo.translate(0, 1.95 - (depth / 2) * Math.sin(tilt), (depth / 2) * Math.cos(tilt));
  g.add(new Mesh(awningGeo, withCutout(new MeshBasicMaterial({ map: stripes, side: DoubleSide }))));

  // Terrace tables (round top on a stem), out on the sidewalk.
  const top = new CylinderGeometry(0.3, 0.3, 0.06, 16);
  top.translate(0, 0.75, 0);
  const stem = new CylinderGeometry(0.035, 0.06, 0.75, 8);
  stem.translate(0, 0.375, 0);
  for (const x of [-w / 4, w / 4]) {
    const t = new Group();
    t.add(inked(top, '#d8d2c4', 0.03), inked(stem, '#2a2a2a', 0.02));
    t.position.set(x, CONFIG.curbHeight, CONFIG.sidewalkWidth / 2);
    g.add(t);
  }
  g.traverse((o) => {
    if (o instanceof Mesh) withCutout(o.material as Material);
  });
  return g;
}

export type MarkerIcon = 'bread' | 'cup' | 'door' | 'balcony';

const markerCache = new Map<string, CanvasTexture>();

/**
 * A floating icon above a destination, in an ink circle with a coloured ring
 * that matches its order ticket: a baguette, a coffee cup, a front door or a
 * balcony.
 */
export function markerTexture(kind: MarkerIcon, ring: string): CanvasTexture {
  const key = `${kind}|${ring}`;
  const cached = markerCache.get(key);
  if (cached) return cached;
  const tex = canvas(160, 160, (c) => {
    c.fillStyle = CREAM;
    c.strokeStyle = INK;
    c.lineWidth = 8;
    c.beginPath();
    c.arc(80, 80, 66, 0, Math.PI * 2);
    c.fill();
    c.stroke();
    c.strokeStyle = ring;
    c.lineWidth = 9;
    c.beginPath();
    c.arc(80, 80, 73, 0, Math.PI * 2);
    c.stroke();
    c.strokeStyle = INK;
    c.lineWidth = 3;
    c.beginPath();
    c.arc(80, 80, 78, 0, Math.PI * 2);
    c.stroke();
    if (kind === 'bread') {
      drawBaguette(c, 80, 80, 104, 30, -0.6);
    } else if (kind === 'door') {
      // Arched double door with a fanlight and two knobs.
      c.fillStyle = '#2f5d50';
      c.strokeStyle = INK;
      c.lineWidth = 6;
      c.beginPath();
      c.moveTo(52, 124);
      c.lineTo(52, 66);
      c.arc(80, 66, 28, Math.PI, 0);
      c.lineTo(108, 124);
      c.closePath();
      c.fill();
      c.stroke();
      c.lineWidth = 4;
      c.beginPath();
      c.moveTo(52, 66);
      c.lineTo(108, 66);
      c.moveTo(80, 66);
      c.lineTo(80, 124);
      c.stroke();
      c.fillStyle = GOLD;
      for (const x of [72, 88]) {
        c.beginPath();
        c.arc(x, 98, 4, 0, Math.PI * 2);
        c.fill();
      }
    } else if (kind === 'balcony') {
      // French window behind a wrought-iron rail.
      c.fillStyle = '#9fb7c4';
      c.strokeStyle = INK;
      c.lineWidth = 6;
      c.fillRect(56, 36, 48, 66);
      c.strokeRect(56, 36, 48, 66);
      c.lineWidth = 4;
      c.beginPath();
      c.moveTo(80, 36);
      c.lineTo(80, 102);
      c.stroke();
      c.lineWidth = 6;
      c.beginPath();
      c.moveTo(40, 100);
      c.lineTo(120, 100);
      c.moveTo(40, 124);
      c.lineTo(120, 124);
      for (let x = 44; x <= 116; x += 12) {
        c.moveTo(x, 100);
        c.lineTo(x, 124);
      }
      c.stroke();
    } else {
      c.fillStyle = '#7a2e2a';
      c.lineWidth = 6;
      c.beginPath();
      c.moveTo(46, 62);
      c.lineTo(104, 62);
      c.lineTo(98, 112);
      c.lineTo(52, 112);
      c.closePath();
      c.fill();
      c.stroke();
      c.beginPath();
      c.arc(108, 82, 12, -Math.PI / 2, Math.PI / 2);
      c.stroke();
      c.lineWidth = 4;
      c.beginPath();
      for (const x of [64, 80, 96]) {
        c.moveTo(x, 52);
        c.quadraticCurveTo(x + 6, 42, x, 32);
      }
      c.stroke();
    }
  });
  markerCache.set(key, tex);
  return tex;
}

/** A marker sprite; swap its icon or ring with `markerTexture`. */
export function markerSprite(kind: MarkerIcon, ring: string): Sprite {
  // No depth write: the ink pass would outline the sprite's invisible square.
  const sprite = new Sprite(new SpriteMaterial({ map: markerTexture(kind, ring), depthWrite: false, transparent: true }));
  sprite.scale.setScalar(1.8);
  return sprite;
}
