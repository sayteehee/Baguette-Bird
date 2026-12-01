import {
  BufferGeometry,
  CanvasTexture,
  DoubleSide,
  FrontSide,
  Group,
  Mesh,
  MeshBasicMaterial,
  PlaneGeometry,
  SRGBColorSpace,
  Side,
  Vector3,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { Storefront } from './city';
import { CONFIG } from './config';
import { withCutout } from './cutout';
import { mulberry32 } from './rng';
import { drawSign, wallFrame } from './storefront';
import { INK } from './toon';

type G = CanvasRenderingContext2D;

// Window display area inside a 512×256 sign cell.
const WX = 40;
const WY = 128;
const WW = 432;
const WH = 108;

interface ShopType {
  title: string;
  sub?: string;
  color: string; // painted fascia
  window: string; // display background
  display?: (g: G, rand: () => number) => void;
  awning?: number; // stripe colour row, if it has an awning
  blade?: 'tabac' | 'pharmacie'; // projecting sign
  weight: number;
}

function dots(g: G, rand: () => number, colors: string[], n: number, r: number, yMin = WY + 20, yMax = WY + WH - 14) {
  for (let i = 0; i < n; i++) {
    g.fillStyle = colors[Math.floor(rand() * colors.length)];
    g.beginPath();
    g.arc(WX + 20 + rand() * (WW - 40), yMin + rand() * (yMax - yMin), r * (0.7 + rand() * 0.6), 0, Math.PI * 2);
    g.fill();
    g.strokeStyle = INK;
    g.lineWidth = 2;
    g.stroke();
  }
}

function shelf(g: G, y: number) {
  g.fillStyle = '#7a5a3a';
  g.fillRect(WX, y, WW, 6);
  g.strokeStyle = INK;
  g.lineWidth = 2;
  g.strokeRect(WX, y, WW, 6);
}

const SHOPS: ShopType[] = [
  {
    title: 'FROMAGERIE',
    sub: 'Chez Marcel',
    color: '#3e5a33',
    window: '#f3e7c4',
    weight: 1,
    awning: 1,
    display: (g) => {
      shelf(g, WY + WH - 18);
      for (let i = 0; i < 6; i++) {
        const x = WX + 40 + i * 68;
        g.fillStyle = i % 2 ? '#f2c94c' : '#e8d9a8';
        g.beginPath();
        g.ellipse(x, WY + WH - 38, 28, 18, 0, 0, Math.PI * 2);
        g.fill();
        g.strokeStyle = INK;
        g.lineWidth = 3;
        g.stroke();
        // A wedge cut out of every other wheel.
        if (i % 2 === 0) {
          g.fillStyle = '#f3e7c4';
          g.beginPath();
          g.moveTo(x, WY + WH - 38);
          g.lineTo(x + 28, WY + WH - 44);
          g.lineTo(x + 26, WY + WH - 28);
          g.closePath();
          g.fill();
          g.stroke();
        }
      }
    },
  },
  {
    title: 'PÂTISSERIE',
    sub: 'Aux Délices',
    color: '#4d2c4a',
    window: '#f8e8ec',
    weight: 1,
    awning: 3,
    display: (g, rand) => {
      for (let i = 0; i < 5; i++) {
        const x = WX + 50 + i * 84;
        const y = WY + WH - 22;
        g.strokeStyle = INK;
        g.lineWidth = 3;
        g.beginPath();
        g.moveTo(x - 30, y);
        g.lineTo(x + 30, y);
        g.moveTo(x, y);
        g.lineTo(x, y + 14);
        g.stroke();
        g.fillStyle = ['#f4b6c2', '#f7e3a1', '#c98b5e', '#ffffff'][Math.floor(rand() * 4)];
        g.beginPath();
        g.arc(x, y, 24, Math.PI, 0);
        g.closePath();
        g.fill();
        g.stroke();
        g.fillStyle = '#c8443a';
        g.beginPath();
        g.arc(x, y - 26, 5, 0, Math.PI * 2);
        g.fill();
      }
    },
  },
  {
    title: 'LIBRAIRIE',
    sub: 'Le Livre Ouvert',
    color: '#22344d',
    window: '#efe4cc',
    weight: 1,
    display: (g, rand) => {
      for (const sy of [WY + 50, WY + WH - 6]) {
        shelf(g, sy);
        for (let x = WX + 6; x < WX + WW - 16; ) {
          const w = 10 + rand() * 12;
          const h = 26 + rand() * 14;
          g.fillStyle = ['#8e3b2e', '#2f5d50', '#22344d', '#c9a227', '#6b4a7a', '#d8cbb0'][Math.floor(rand() * 6)];
          g.fillRect(x, sy - h, w, h);
          g.strokeStyle = INK;
          g.lineWidth = 2;
          g.strokeRect(x, sy - h, w, h);
          x += w + 1;
        }
      }
    },
  },
  {
    title: 'FLEURISTE',
    sub: 'Les Jardins',
    color: '#2f6b6b',
    window: '#eef3e6',
    weight: 1,
    awning: 1,
    display: (g, rand) => {
      g.strokeStyle = '#4f7a3a';
      g.lineWidth = 3;
      g.beginPath();
      for (let i = 0; i < 26; i++) {
        const x = WX + 16 + rand() * (WW - 32);
        g.moveTo(x, WY + WH);
        g.lineTo(x + (rand() - 0.5) * 20, WY + 40 + rand() * 30);
      }
      g.stroke();
      dots(g, rand, ['#e05a6a', '#f2c94c', '#f4f0e6', '#b07ad0', '#ef8a3c'], 30, 9, WY + 24, WY + 70);
    },
  },
  {
    title: 'TABAC',
    sub: 'Le Balto',
    color: '#1f1f1f',
    window: '#e9dfc9',
    weight: 1,
    blade: 'tabac',
    display: (g, rand) => {
      // Newspapers on a rack.
      for (let i = 0; i < 8; i++) {
        const x = WX + 14 + i * 52;
        g.fillStyle = '#f4f0e6';
        g.fillRect(x, WY + 26, 40, 54);
        g.strokeStyle = INK;
        g.lineWidth = 2;
        g.strokeRect(x, WY + 26, 40, 54);
        g.fillStyle = rand() < 0.5 ? '#c8443a' : '#22344d';
        g.fillRect(x + 4, WY + 30, 32, 8);
        g.fillStyle = '#9a9488';
        for (let l = 0; l < 4; l++) g.fillRect(x + 4, WY + 44 + l * 8, 32, 3);
      }
    },
  },
  {
    title: 'PHARMACIE',
    sub: 'du Marché',
    color: '#2e6b4a',
    window: '#f4f7f3',
    weight: 1,
    blade: 'pharmacie',
    display: (g) => {
      shelf(g, WY + 52);
      shelf(g, WY + WH - 6);
      for (let i = 0; i < 9; i++) {
        for (const sy of [WY + 52, WY + WH - 6]) {
          g.fillStyle = i % 3 === 0 ? '#ffffff' : i % 3 === 1 ? '#9fd0b5' : '#e9e2d0';
          g.fillRect(WX + 14 + i * 46, sy - 30, 30, 30);
          g.strokeStyle = INK;
          g.lineWidth = 2;
          g.strokeRect(WX + 14 + i * 46, sy - 30, 30, 30);
        }
      }
    },
  },
  {
    title: 'BOUCHERIE',
    sub: 'Maison Robert',
    color: '#7a2328',
    window: '#f7ece6',
    weight: 0.7,
    awning: 0,
    display: (g) => {
      g.strokeStyle = INK;
      g.lineWidth = 3;
      g.beginPath();
      g.moveTo(WX, WY + 22);
      g.lineTo(WX + WW, WY + 22);
      g.stroke();
      for (let i = 0; i < 6; i++) {
        const x = WX + 40 + i * 70;
        g.beginPath();
        g.moveTo(x, WY + 22);
        g.lineTo(x, WY + 34);
        g.stroke();
        g.fillStyle = '#c96b62';
        g.beginPath();
        g.ellipse(x, WY + 62, 16, 28, 0, 0, Math.PI * 2);
        g.fill();
        g.stroke();
        g.fillStyle = '#f4e3d6';
        g.beginPath();
        g.ellipse(x, WY + 84, 7, 7, 0, 0, Math.PI * 2);
        g.fill();
        g.stroke();
      }
    },
  },
  {
    title: 'ÉPICERIE',
    sub: 'Fine',
    color: '#a87a2a',
    window: '#f6edd6',
    weight: 1,
    awning: 2,
    display: (g) => {
      for (let i = 0; i < 5; i++) {
        const x = WX + 10 + i * 86;
        g.fillStyle = '#b58a5a';
        g.fillRect(x, WY + WH - 40, 76, 40);
        g.strokeStyle = INK;
        g.lineWidth = 3;
        g.strokeRect(x, WY + WH - 40, 76, 40);
        const fruit = ['#e05a3a', '#f2c94c', '#7fb04a', '#ef8a3c', '#9b3b6a'][i];
        for (let k = 0; k < 7; k++) {
          g.fillStyle = fruit;
          g.beginPath();
          g.arc(x + 10 + (k % 4) * 18 + (k > 3 ? 9 : 0), WY + WH - 44 - (k > 3 ? 12 : 0), 9, 0, Math.PI * 2);
          g.fill();
          g.lineWidth = 2;
          g.stroke();
        }
      }
    },
  },
  {
    title: 'VINS',
    sub: 'Cave du Coin',
    color: '#5a1f2e',
    window: '#efe2cc',
    weight: 0.8,
    display: (g) => {
      shelf(g, WY + WH - 6);
      for (let i = 0; i < 14; i++) {
        const x = WX + 18 + i * 30;
        g.fillStyle = i % 3 === 0 ? '#6b1f2b' : '#2f4a2f';
        g.beginPath();
        g.moveTo(x - 9, WY + WH - 6);
        g.lineTo(x - 9, WY + WH - 50);
        g.quadraticCurveTo(x - 9, WY + WH - 62, x - 3, WY + WH - 66);
        g.lineTo(x - 3, WY + WH - 82);
        g.lineTo(x + 3, WY + WH - 82);
        g.lineTo(x + 3, WY + WH - 66);
        g.quadraticCurveTo(x + 9, WY + WH - 62, x + 9, WY + WH - 50);
        g.lineTo(x + 9, WY + WH - 6);
        g.closePath();
        g.fill();
        g.strokeStyle = INK;
        g.lineWidth = 2;
        g.stroke();
        g.fillStyle = '#f4f0e6';
        g.fillRect(x - 7, WY + WH - 40, 14, 12);
      }
    },
  },
  {
    title: 'CHOCOLATIER',
    sub: 'Maison Cacao',
    color: '#4a2f22',
    window: '#f3e6d3',
    weight: 0.7,
    display: (g) => {
      for (let i = 0; i < 5; i++) {
        const x = WX + 22 + i * 82;
        g.fillStyle = ['#6b3f2a', '#e9dccb', '#8e3b2e', '#6b3f2a', '#e9dccb'][i];
        g.fillRect(x, WY + 40, 62, 56);
        g.strokeStyle = INK;
        g.lineWidth = 3;
        g.strokeRect(x, WY + 40, 62, 56);
        g.strokeStyle = '#c9a227';
        g.lineWidth = 5;
        g.beginPath();
        g.moveTo(x + 31, WY + 40);
        g.lineTo(x + 31, WY + 96);
        g.moveTo(x, WY + 68);
        g.lineTo(x + 62, WY + 68);
        g.stroke();
      }
    },
  },
  {
    title: 'CRÊPERIE',
    sub: 'Ty Breizh',
    color: '#22344d',
    window: '#f6e9cf',
    weight: 0.7,
    awning: 2,
    display: (g) => {
      for (let i = 0; i < 4; i++) {
        const x = WX + 60 + i * 104;
        g.fillStyle = '#e2b56b';
        g.beginPath();
        g.arc(x, WY + 62, 36, 0, Math.PI * 2);
        g.fill();
        g.strokeStyle = INK;
        g.lineWidth = 3;
        g.stroke();
        g.strokeStyle = '#b07a3a';
        g.lineWidth = 2;
        g.beginPath();
        g.arc(x, WY + 62, 24, 0, Math.PI * 2);
        g.arc(x, WY + 62, 12, 0, Math.PI * 2);
        g.stroke();
      }
    },
  },
  {
    title: 'BRASSERIE',
    sub: 'du Port',
    color: '#1f1f1f',
    window: '#f2c66d',
    weight: 0.9,
    awning: 0,
    display: (g) => {
      // Warm window with lamps and glass frames.
      g.strokeStyle = INK;
      g.lineWidth = 4;
      g.beginPath();
      for (const x of [WX + WW / 3, WX + (2 * WW) / 3]) {
        g.moveTo(x, WY);
        g.lineTo(x, WY + WH);
      }
      g.stroke();
      for (let i = 0; i < 3; i++) {
        const x = WX + WW / 6 + (i * WW) / 3;
        g.fillStyle = '#fff2c4';
        g.beginPath();
        g.arc(x, WY + 30, 12, 0, Math.PI * 2);
        g.fill();
        g.lineWidth = 2;
        g.stroke();
        g.beginPath();
        g.moveTo(x, WY);
        g.lineTo(x, WY + 18);
        g.stroke();
      }
    },
  },
  {
    title: 'CHAPELLERIE',
    sub: 'Mme Hortense',
    color: '#3f4a55',
    window: '#efe7da',
    weight: 0.5,
    display: (g, rand) => {
      for (let i = 0; i < 5; i++) {
        const x = WX + 50 + i * 84;
        const y = WY + 80;
        g.fillStyle = ['#2a2a2a', '#8e3b2e', '#c9b38a', '#22344d', '#6b4a7a'][Math.floor(rand() * 5)];
        g.beginPath();
        g.ellipse(x, y, 34, 8, 0, 0, Math.PI * 2);
        g.fill();
        g.strokeStyle = INK;
        g.lineWidth = 3;
        g.stroke();
        g.beginPath();
        g.roundRect(x - 18, y - 32, 36, 32, [10, 10, 0, 0]);
        g.fill();
        g.stroke();
        g.strokeStyle = '#f4f0e6';
        g.lineWidth = 4;
        g.beginPath();
        g.moveTo(x - 18, y - 8);
        g.lineTo(x + 18, y - 8);
        g.stroke();
      }
    },
  },
  {
    title: 'GALERIE',
    sub: "d'Art",
    color: '#ece4d4',
    window: '#f7f4ee',
    weight: 0.6,
    display: (g, rand) => {
      for (let i = 0; i < 3; i++) {
        const x = WX + 30 + i * 136;
        g.fillStyle = '#c9a227';
        g.fillRect(x, WY + 18, 104, 74);
        g.strokeStyle = INK;
        g.lineWidth = 3;
        g.strokeRect(x, WY + 18, 104, 74);
        g.fillStyle = ['#7fa6c9', '#e0a96d', '#9bb07a'][i];
        g.fillRect(x + 10, WY + 28, 84, 54);
        g.fillStyle = '#f4f0e6';
        g.beginPath();
        g.arc(x + 30 + rand() * 40, WY + 48, 10, 0, Math.PI * 2);
        g.fill();
      }
    },
  },
];

// Ground floors that aren't shops: a carriage door, or a shuttered shop to let.
const PORTE_COCHERE = SHOPS.length;
const A_LOUER = SHOPS.length + 1;
const CELLS = SHOPS.length + 2;
const COLS = 4;
const ROWS = Math.ceil(CELLS / COLS);
const CW = 512;
const CH = 256;

function makeTexture(w: number, h: number, draw: (g: G) => void): CanvasTexture {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  draw(c.getContext('2d')!);
  const tex = new CanvasTexture(c);
  tex.colorSpace = SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

/** All shop fronts in one texture: a 512×256 cell per shop type. */
function shopAtlas(): CanvasTexture {
  const rand = mulberry32(99);
  return makeTexture(COLS * CW, ROWS * CH, (g) => {
    SHOPS.forEach((shop, i) => {
      g.save();
      g.translate((i % COLS) * CW, Math.floor(i / COLS) * CH);
      drawSign(g, CW, CH, shop.color, shop.title, shop.sub);
      if (shop.color === '#ece4d4') {
        // Pale fascia: redo the lettering in ink so it reads.
        g.fillStyle = shop.color;
        g.fillRect(12, 12, CW - 24, 92);
        g.fillStyle = INK;
        g.textAlign = 'center';
        g.textBaseline = 'middle';
        g.font = `bold 46px Georgia, 'Times New Roman', serif`;
        g.fillText(shop.title, CW / 2, 44);
        g.font = `italic 30px Georgia, 'Times New Roman', serif`;
        g.fillText(shop.sub ?? '', CW / 2, 86);
      }
      g.fillStyle = shop.window;
      g.fillRect(WX, WY, WW, WH);
      shop.display?.(g, rand);
      g.strokeStyle = INK;
      g.lineWidth = 6;
      g.strokeRect(WX, WY, WW, WH);
      g.restore();
    });

    // Porte cochère: tall green double door with an arched fanlight.
    g.save();
    g.translate((PORTE_COCHERE % COLS) * CW, Math.floor(PORTE_COCHERE / COLS) * CH);
    g.fillStyle = '#e4d8bf';
    g.fillRect(0, 0, CW, CH);
    g.fillStyle = '#2f4a3a';
    g.beginPath();
    g.moveTo(156, CH);
    g.lineTo(156, 90);
    g.arc(256, 90, 100, Math.PI, 0);
    g.lineTo(356, CH);
    g.closePath();
    g.fill();
    g.strokeStyle = INK;
    g.lineWidth = 8;
    g.stroke();
    g.lineWidth = 4;
    g.beginPath();
    g.moveTo(256, 90);
    g.lineTo(256, CH);
    g.moveTo(156, 100);
    g.lineTo(356, 100);
    g.stroke();
    for (const x of [176, 276]) for (const y of [120, 180]) g.strokeRect(x, y, 60, 46);
    g.fillStyle = '#c9a227';
    g.beginPath();
    g.arc(244, 170, 6, 0, Math.PI * 2);
    g.arc(268, 170, 6, 0, Math.PI * 2);
    g.fill();
    g.restore();

    // À louer: shop shutter pulled down with a little sign.
    g.save();
    g.translate((A_LOUER % COLS) * CW, Math.floor(A_LOUER / COLS) * CH);
    g.fillStyle = '#9a9a94';
    g.fillRect(0, 0, CW, CH);
    g.strokeStyle = 'rgba(26,26,26,0.35)';
    g.lineWidth = 2;
    g.beginPath();
    for (let y = 8; y < CH; y += 10) {
      g.moveTo(0, y);
      g.lineTo(CW, y);
    }
    g.stroke();
    g.strokeStyle = INK;
    g.lineWidth = 10;
    g.strokeRect(5, 5, CW - 10, CH - 10);
    g.fillStyle = '#f4f0e6';
    g.fillRect(176, 96, 160, 64);
    g.lineWidth = 4;
    g.strokeRect(176, 96, 160, 64);
    g.fillStyle = '#c8443a';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.font = `bold 30px Georgia, 'Times New Roman', serif`;
    g.fillText('À LOUER', 256, 128);
    g.restore();
  });
}

/** Striped awning fabric: four colour rows, each cream and a colour. */
function awningTexture(): CanvasTexture {
  const colors = ['#b8382f', '#2f6b4a', '#22344d', '#c99a2e'];
  return makeTexture(256, 256, (g) => {
    colors.forEach((c, row) => {
      for (let i = 0; i < 8; i++) {
        g.fillStyle = i % 2 ? '#f3ead6' : c;
        g.fillRect(i * 32, row * 64, 32, 64);
      }
      g.strokeStyle = INK;
      g.lineWidth = 6;
      g.strokeRect(3, row * 64 + 3, 250, 58);
    });
  });
}

/** Projecting blade signs: the red tabac "carotte" and the green pharmacy cross. */
function bladeTexture(): CanvasTexture {
  return makeTexture(256, 128, (g) => {
    // Tabac carotte: red lozenge with TABAC.
    g.fillStyle = '#c8302b';
    g.beginPath();
    g.moveTo(64, 6);
    g.lineTo(120, 64);
    g.lineTo(64, 122);
    g.lineTo(8, 64);
    g.closePath();
    g.fill();
    g.strokeStyle = INK;
    g.lineWidth = 5;
    g.stroke();
    g.fillStyle = '#f4f0e6';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.font = `bold 20px Georgia, 'Times New Roman', serif`;
    g.fillText('TABAC', 64, 64);
    // Pharmacy cross.
    g.fillStyle = '#2fae5a';
    g.beginPath();
    for (const [x, y, w, h] of [
      [168, 22, 48, 84],
      [150, 40, 84, 48],
    ]) {
      g.rect(x, y, w, h);
    }
    g.fill();
    g.strokeStyle = INK;
    g.lineWidth = 5;
    g.beginPath();
    g.moveTo(168, 22);
    g.lineTo(216, 22);
    g.lineTo(216, 40);
    g.lineTo(234, 40);
    g.lineTo(234, 88);
    g.lineTo(216, 88);
    g.lineTo(216, 106);
    g.lineTo(168, 106);
    g.lineTo(168, 88);
    g.lineTo(150, 88);
    g.lineTo(150, 40);
    g.lineTo(168, 40);
    g.closePath();
    g.stroke();
  });
}

/** Re-map a plane's 0..1 UVs into a sub-rectangle [u0,u1]×[v0,v1] of an atlas. */
function remapUV(geo: BufferGeometry, u0: number, u1: number, v0: number, v1: number): void {
  const uv = geo.getAttribute('uv');
  for (let i = 0; i < uv.count; i++) {
    uv.setXY(i, u0 + uv.getX(i) * (u1 - u0), v0 + uv.getY(i) * (v1 - v0));
  }
}

function pickWeighted<T extends { weight: number }>(list: T[], rand: () => number): T {
  let r = rand() * list.reduce((s, x) => s + x.weight, 0);
  for (const x of list) {
    r -= x.weight;
    if (r <= 0) return x;
  }
  return list[0];
}

/**
 * Dress the ground floors: most street walls get a French business (painted
 * fascia, name, window display, sometimes an awning or a projecting sign),
 * the rest a carriage door or a shuttered shop. Returns the street spots in
 * front of each shop so trees can keep clear of them.
 */
export function buildShops(
  storefronts: Storefront[],
  radius: number,
  avoid: Vector3[],
): { group: Group; fronts: Vector3[] } {
  const rand = mulberry32(64);
  const panels: BufferGeometry[] = [];
  const awnings: BufferGeometry[] = [];
  const blades: BufferGeometry[] = [];
  const fronts: Vector3[] = [];
  const h = 1.3;
  const pad = 2 / CW; // keep mipmaps from bleeding between atlas cells

  for (const sf of storefronts) {
    if (avoid.some((a) => a.angleTo(sf.dir) * radius < 2.4)) continue;
    const roll = rand();
    if (roll > 0.72) continue; // leave some plain ground floors

    const frame = wallFrame(sf, radius);
    const w = Math.min(sf.width - 0.4, 2.6);
    const cell = roll < 0.6 ? SHOPS.indexOf(pickWeighted(SHOPS, rand)) : roll < 0.67 ? PORTE_COCHERE : A_LOUER;
    const shop = SHOPS[cell] as ShopType | undefined;

    const panel = new PlaneGeometry(w, h);
    panel.translate(0, h / 2, 0);
    const col = cell % COLS;
    const row = Math.floor(cell / COLS);
    remapUV(panel, col / COLS + pad, (col + 1) / COLS - pad, 1 - (row + 1) / ROWS + pad, 1 - row / ROWS - pad);
    panel.applyMatrix4(frame);
    panels.push(panel);
    fronts.push(sf.dir.clone().multiplyScalar(radius).addScaledVector(sf.outward, 1).normalize());

    if (shop?.awning !== undefined) {
      const tilt = 0.4;
      const depth = Math.min(0.9, CONFIG.sidewalkWidth + 0.2);
      const a = new PlaneGeometry(w + 0.15, depth);
      a.rotateX(Math.PI / 2 + tilt);
      a.translate(0, h + 0.35 - (depth / 2) * Math.sin(tilt), (depth / 2) * Math.cos(tilt));
      remapUV(a, 0, 1, 1 - (shop.awning + 1) / 4 + 0.01, 1 - shop.awning / 4 - 0.01);
      a.applyMatrix4(frame);
      awnings.push(a);
    }

    if (shop?.blade) {
      // A small sign sticking out from the wall at one end: two one-sided faces
      // back to back, so the lettering reads the right way from both directions.
      const left = shop.blade === 'tabac' ? 0 : 0.5;
      for (const side of [1, -1]) {
        const b = new PlaneGeometry(0.55, 0.55);
        b.rotateY((side * Math.PI) / 2);
        b.translate(w / 2 + 0.05 + side * 0.004, h + 0.55, 0.38);
        remapUV(b, left, left + 0.5, 0, 1);
        b.applyMatrix4(frame);
        blades.push(b);
      }
    }
  }

  const group = new Group();
  const add = (geos: BufferGeometry[], map: CanvasTexture, side: Side, alphaTest = 0) => {
    if (!geos.length) return;
    const material = withCutout(new MeshBasicMaterial({ map, side, alphaTest }));
    group.add(new Mesh(mergeGeometries(geos), material));
  };
  add(panels, shopAtlas(), FrontSide);
  add(awnings, awningTexture(), DoubleSide);
  add(blades, bladeTexture(), FrontSide, 0.5); // lozenge and cross have transparent corners
  return { group, fronts };
}
