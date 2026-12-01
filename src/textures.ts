import { CanvasTexture, RepeatWrapping, SRGBColorSpace } from 'three';
import { mulberry32 } from './rng';
import { INK } from './toon';

function canvasTexture(w: number, h: number, draw: (g: CanvasRenderingContext2D) => void): CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  draw(canvas.getContext('2d')!);
  const tex = new CanvasTexture(canvas);
  tex.colorSpace = SRGBColorSpace;
  tex.wrapS = RepeatWrapping;
  tex.wrapT = RepeatWrapping;
  tex.anisotropy = 4;
  return tex;
}

// Facade textures are one window bay, full height: u repeats per bay, v runs
// 0..1 from street to eave. Canvas y runs down from the eave.

/**
 * Classic Haussmann: a shopfront, five storeys of tall windows, and continuous
 * wrought-iron balconies on the 2nd and 5th floors.
 */
export function classicFacade(): CanvasTexture {
  const W = 128;
  const H = 512;
  return canvasTexture(W, H, (g) => {
    g.fillStyle = '#ece2cc';
    g.fillRect(0, 0, W, H);
    g.strokeStyle = INK;
    g.lineCap = 'round';

    // Canvas y runs down from the eave; storeys are listed top to bottom.
    const ground = H * 0.2;
    const storey = (H - ground) / 5;
    const groundTop = H - ground;

    // Ground floor: rusticated joints and a dark shopfront.
    g.strokeStyle = 'rgba(26,26,26,0.25)';
    g.lineWidth = 2;
    for (let y = groundTop + 18; y < H; y += 18) {
      g.beginPath();
      g.moveTo(0, y);
      g.lineTo(W, y);
      g.stroke();
    }
    g.fillStyle = '#3b4a52';
    g.fillRect(22, groundTop + 16, W - 44, ground - 22);
    g.strokeStyle = INK;
    g.lineWidth = 4;
    g.strokeRect(22, groundTop + 16, W - 44, ground - 22);

    // Cornice above the ground floor and at the eave.
    g.lineWidth = 6;
    for (const y of [groundTop, 3]) {
      g.beginPath();
      g.moveTo(0, y);
      g.lineTo(W, y);
      g.stroke();
    }

    // Upper storeys, i = 0 is the top (5th) floor.
    for (let i = 0; i < 5; i++) {
      const top = i * storey;
      const wx = 38;
      const ww = W - 76;
      const wy = top + storey * 0.22;
      const wh = storey * 0.62;
      g.fillStyle = '#a9b8bf';
      g.fillRect(wx, wy, ww, wh);
      g.lineWidth = 4;
      g.strokeRect(wx, wy, ww, wh);
      g.lineWidth = 2;
      g.beginPath();
      g.moveTo(wx + ww / 2, wy);
      g.lineTo(wx + ww / 2, wy + wh);
      g.moveTo(wx, wy + wh * 0.35);
      g.lineTo(wx + ww, wy + wh * 0.35);
      g.stroke();

      // Balcony railing: continuous on the 2nd and 5th floors, per-window otherwise.
      const continuous = i === 0 || i === 3;
      const x0 = continuous ? 0 : wx - 4;
      const x1 = continuous ? W : wx + ww + 4;
      const ry = wy + wh;
      const rh = storey * 0.16;
      g.lineWidth = 4;
      g.beginPath();
      g.moveTo(x0, ry);
      g.lineTo(x1, ry);
      g.moveTo(x0, ry - rh);
      g.lineTo(x1, ry - rh);
      g.stroke();
      g.lineWidth = 2;
      g.beginPath();
      for (let x = x0 + 4; x < x1; x += 7) {
        g.moveTo(x, ry - rh);
        g.lineTo(x, ry);
      }
      g.stroke();
    }
  });
}

/** Zinc mansard slope with standing seams and a dormer window per bay. */
export function zincRoof(): CanvasTexture {
  const W = 128;
  const H = 128;
  return canvasTexture(W, H, (g) => {
    g.fillStyle = '#7d8b97';
    g.fillRect(0, 0, W, H);
    g.strokeStyle = 'rgba(230,235,240,0.35)';
    g.lineWidth = 2;
    for (let x = 8; x < W; x += 16) {
      g.beginPath();
      g.moveTo(x, 0);
      g.lineTo(x, H);
      g.stroke();
    }
    // Dormer: cream frame, pediment, dark glass.
    const dx = 44;
    const dw = 40;
    const dy = 46;
    const dh = 56;
    g.fillStyle = '#ece2cc';
    g.beginPath();
    g.moveTo(dx - 6, dy);
    g.lineTo(dx + dw / 2, dy - 18);
    g.lineTo(dx + dw + 6, dy);
    g.closePath();
    g.fill();
    g.fillRect(dx - 6, dy, dw + 12, dh);
    g.fillStyle = '#3b4a52';
    g.fillRect(dx + 4, dy + 8, dw - 8, dh - 14);
    g.strokeStyle = INK;
    g.lineWidth = 3;
    g.beginPath();
    g.moveTo(dx - 6, dy);
    g.lineTo(dx + dw / 2, dy - 18);
    g.lineTo(dx + dw + 6, dy);
    g.closePath();
    g.stroke();
    g.strokeRect(dx - 6, dy, dw + 12, dh);
  });
}

/** Window with an ink frame and cross mullion. */
function drawWindow(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, glass = '#a9b8bf') {
  g.fillStyle = glass;
  g.fillRect(x, y, w, h);
  g.strokeStyle = INK;
  g.lineWidth = 4;
  g.strokeRect(x, y, w, h);
  g.lineWidth = 2;
  g.beginPath();
  g.moveTo(x + w / 2, y);
  g.lineTo(x + w / 2, y + h);
  g.moveTo(x, y + h * 0.35);
  g.lineTo(x + w, y + h * 0.35);
  g.stroke();
}

function drawRailing(g: CanvasRenderingContext2D, x0: number, x1: number, y: number, h: number) {
  g.strokeStyle = INK;
  g.lineWidth = 4;
  g.beginPath();
  g.moveTo(x0, y);
  g.lineTo(x1, y);
  g.moveTo(x0, y - h);
  g.lineTo(x1, y - h);
  g.stroke();
  g.lineWidth = 2;
  g.beginPath();
  for (let x = x0 + 4; x < x1; x += 7) {
    g.moveTo(x, y - h);
    g.lineTo(x, y);
  }
  g.stroke();
}

function hline(g: CanvasRenderingContext2D, y: number, width: number) {
  g.strokeStyle = INK;
  g.lineWidth = width;
  g.beginPath();
  g.moveTo(0, y);
  g.lineTo(128, y);
  g.stroke();
}

/**
 * Faubourg: an older, lower plaster building. Four storeys of smaller windows
 * with painted shutters and flower boxes over a painted wooden shopfront.
 */
export function faubourgFacade(shutter: string, shop: string): CanvasTexture {
  const W = 128;
  const H = 512;
  const rand = mulberry32(shutter.length * 31 + shop.charCodeAt(1));
  return canvasTexture(W, H, (g) => {
    g.fillStyle = '#f2ede3';
    g.fillRect(0, 0, W, H);
    for (let i = 0; i < 400; i++) {
      g.fillStyle = rand() < 0.5 ? 'rgba(120,105,85,0.08)' : 'rgba(255,255,255,0.25)';
      g.fillRect(rand() * W, rand() * H, 3, 3);
    }
    const ground = H * 0.24;
    const groundTop = H - ground;
    const storey = groundTop / 4;

    // Painted wooden shopfront with a glazed panel and door.
    g.fillStyle = shop;
    g.fillRect(10, groundTop + 10, W - 20, ground - 10);
    g.fillStyle = '#c9b98f';
    g.fillRect(20, groundTop + 34, 58, ground - 50);
    g.fillStyle = '#3b4a52';
    g.fillRect(86, groundTop + 34, 26, ground - 34);
    g.strokeStyle = INK;
    g.lineWidth = 4;
    g.strokeRect(10, groundTop + 10, W - 20, ground - 10);
    g.strokeRect(20, groundTop + 34, 58, ground - 50);
    g.strokeRect(86, groundTop + 34, 26, ground - 34);
    hline(g, groundTop, 5);
    hline(g, 3, 6);

    for (let i = 0; i < 4; i++) {
      const top = i * storey;
      const ww = 36;
      const wx = (W - ww) / 2;
      const wy = top + storey * 0.2;
      const wh = storey * 0.6;
      // Shutters, folded open either side.
      for (const sx of [wx - 18, wx + ww + 2]) {
        g.fillStyle = shutter;
        g.fillRect(sx, wy, 16, wh);
        g.strokeStyle = INK;
        g.lineWidth = 3;
        g.strokeRect(sx, wy, 16, wh);
        g.lineWidth = 1.5;
        g.beginPath();
        for (let y = wy + 6; y < wy + wh; y += 6) {
          g.moveTo(sx, y);
          g.lineTo(sx + 16, y);
        }
        g.stroke();
      }
      drawWindow(g, wx, wy, ww, wh);
      // Flower boxes on the lower two storeys.
      if (i >= 2) {
        g.fillStyle = '#7a5a3a';
        g.fillRect(wx - 4, wy + wh, ww + 8, 8);
        g.strokeStyle = INK;
        g.lineWidth = 2.5;
        g.strokeRect(wx - 4, wy + wh, ww + 8, 8);
        for (let k = 0; k < 6; k++) {
          g.fillStyle = k % 2 ? '#c8443a' : '#6f8f55';
          g.beginPath();
          g.arc(wx + 2 + k * 7, wy + wh - 1, 4, 0, Math.PI * 2);
          g.fill();
        }
      }
    }
  });
}

/**
 * Grand Haussmann: tall arched ground floor, pilasters between bays, carved
 * pediments over the 2nd-floor windows and a balcony on every storey.
 */
export function grandFacade(): CanvasTexture {
  const W = 128;
  const H = 512;
  return canvasTexture(W, H, (g) => {
    g.fillStyle = '#efe5d0';
    g.fillRect(0, 0, W, H);
    const ground = H * 0.22;
    const groundTop = H - ground;
    const storey = groundTop / 5;

    // Pilasters at the bay edges.
    g.fillStyle = 'rgba(255,255,255,0.35)';
    g.fillRect(0, 0, 8, groundTop);
    g.fillRect(W - 8, 0, 8, groundTop);
    g.strokeStyle = 'rgba(26,26,26,0.35)';
    g.lineWidth = 2;
    g.beginPath();
    g.moveTo(8, 0);
    g.lineTo(8, groundTop);
    g.moveTo(W - 8, 0);
    g.lineTo(W - 8, groundTop);
    g.stroke();

    // Heavy rustication and an arched opening.
    g.strokeStyle = 'rgba(26,26,26,0.3)';
    g.lineWidth = 3;
    g.beginPath();
    for (let y = groundTop + 14; y < H; y += 14) {
      g.moveTo(0, y);
      g.lineTo(W, y);
    }
    g.stroke();
    g.fillStyle = '#3b4a52';
    g.beginPath();
    g.moveTo(24, H);
    g.lineTo(24, groundTop + 50);
    g.arc(64, groundTop + 50, 40, Math.PI, 0);
    g.lineTo(104, H);
    g.closePath();
    g.fill();
    g.strokeStyle = INK;
    g.lineWidth = 5;
    g.stroke();
    hline(g, groundTop, 7);
    hline(g, 3, 7);

    for (let i = 0; i < 5; i++) {
      const top = i * storey;
      const ww = 50;
      const wx = (W - ww) / 2;
      const wy = top + storey * 0.24;
      const wh = storey * 0.6;
      drawWindow(g, wx, wy, ww, wh);
      // Pediment over the noble floor (2nd), cornice hoods elsewhere.
      g.strokeStyle = INK;
      g.fillStyle = '#e4d8bf';
      g.lineWidth = 3;
      g.beginPath();
      if (i === 3) {
        g.moveTo(wx - 8, wy - 4);
        g.lineTo(wx + ww / 2, wy - 18);
        g.lineTo(wx + ww + 8, wy - 4);
        g.closePath();
      } else {
        g.rect(wx - 6, wy - 8, ww + 12, 5);
      }
      g.fill();
      g.stroke();
      const continuous = i === 0 || i === 3;
      drawRailing(g, continuous ? 0 : wx - 6, continuous ? W : wx + ww + 6, wy + wh, storey * 0.16);
    }
  });
}

/**
 * Brick and stone (Place des Vosges style): red brick with stone window
 * surrounds and string courses over a stone arcade.
 */
export function brickFacade(): CanvasTexture {
  const W = 128;
  const H = 512;
  const rand = mulberry32(17);
  return canvasTexture(W, H, (g) => {
    g.fillStyle = '#a9553f';
    g.fillRect(0, 0, W, H);
    // Brick courses with staggered joints and a little colour variation.
    for (let row = 0, y = 0; y < H; row++, y += 8) {
      for (let x = row % 2 ? -8 : 0; x < W; x += 16) {
        g.fillStyle = ['#a9553f', '#9e4c38', '#b25d45', '#a35140'][Math.floor(rand() * 4)];
        g.fillRect(x + 1, y + 1, 14, 6);
      }
    }
    const ground = H * 0.24;
    const groundTop = H - ground;
    const storey = groundTop / 4;

    // Stone arcade.
    g.fillStyle = '#e6dccb';
    g.fillRect(0, groundTop, W, ground);
    g.fillStyle = '#3b4a52';
    g.beginPath();
    g.moveTo(18, H);
    g.lineTo(18, groundTop + 56);
    g.arc(64, groundTop + 56, 46, Math.PI, 0);
    g.lineTo(110, H);
    g.closePath();
    g.fill();
    g.strokeStyle = INK;
    g.lineWidth = 5;
    g.stroke();
    hline(g, groundTop, 6);
    hline(g, 3, 6);

    for (let i = 0; i < 4; i++) {
      const top = i * storey;
      const ww = 44;
      const wx = (W - ww) / 2;
      const wy = top + storey * 0.2;
      const wh = storey * 0.62;
      // Stone surround and a string course under each storey.
      g.fillStyle = '#e6dccb';
      g.fillRect(wx - 9, wy - 9, ww + 18, wh + 18);
      g.strokeStyle = INK;
      g.lineWidth = 2.5;
      g.strokeRect(wx - 9, wy - 9, ww + 18, wh + 18);
      drawWindow(g, wx, wy, ww, wh);
      g.fillStyle = '#e6dccb';
      g.fillRect(0, top + storey - 6, W, 6);
      g.strokeRect(-2, top + storey - 6, W + 4, 6);
    }
  });
}

/** Dark slate mansard with fish-scale courses and a round œil-de-bœuf dormer. */
export function slateRoof(): CanvasTexture {
  const W = 128;
  const H = 128;
  return canvasTexture(W, H, (g) => {
    g.fillStyle = '#545e6b';
    g.fillRect(0, 0, W, H);
    g.strokeStyle = 'rgba(220,228,235,0.25)';
    g.lineWidth = 2;
    for (let row = 0, y = 6; y < H; row++, y += 10) {
      g.beginPath();
      for (let x = row % 2 ? -6 : 0; x < W + 12; x += 12) {
        g.moveTo(x, y);
        g.arc(x + 6, y, 6, Math.PI, 0, true);
      }
      g.stroke();
    }
    // Round dormer with a little hood.
    g.fillStyle = '#ece2cc';
    g.beginPath();
    g.arc(64, 70, 22, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = '#3b4a52';
    g.beginPath();
    g.arc(64, 70, 13, 0, Math.PI * 2);
    g.fill();
    g.strokeStyle = INK;
    g.lineWidth = 3;
    g.beginPath();
    g.arc(64, 70, 22, 0, Math.PI * 2);
    g.stroke();
    g.beginPath();
    g.arc(64, 70, 13, 0, Math.PI * 2);
    g.stroke();
  });
}

/** Terracotta tile roof with overlapping courses and a small skylight. */
export function tileRoof(): CanvasTexture {
  const W = 128;
  const H = 128;
  const rand = mulberry32(23);
  return canvasTexture(W, H, (g) => {
    g.fillStyle = '#b4603f';
    g.fillRect(0, 0, W, H);
    for (let row = 0, y = 0; y < H; row++, y += 11) {
      for (let x = row % 2 ? -8 : 0; x < W; x += 16) {
        g.fillStyle = ['#b4603f', '#a8573a', '#bd6a47', '#ad5b3b'][Math.floor(rand() * 4)];
        g.beginPath();
        g.roundRect(x + 1, y, 14, 10, [0, 0, 6, 6]);
        g.fill();
      }
      g.strokeStyle = 'rgba(80,35,20,0.45)';
      g.lineWidth = 2;
      g.beginPath();
      g.moveTo(0, y + 10);
      g.lineTo(W, y + 10);
      g.stroke();
    }
    g.fillStyle = '#3b4a52';
    g.fillRect(50, 52, 28, 22);
    g.strokeStyle = INK;
    g.lineWidth = 3;
    g.strokeRect(50, 52, 28, 22);
  });
}

/** Paris pavés: staggered rows of rounded granite setts with dark joints. */
export function cobbleTexture(): CanvasTexture {
  const S = 256;
  const rand = mulberry32(11);
  const tones = ['#aaa293', '#a39b8c', '#b2aa9a', '#9d9587', '#a8a090'];
  return canvasTexture(S, S, (g) => {
    g.fillStyle = '#857e72';
    g.fillRect(0, 0, S, S);
    const rows = 12;
    const rh = S / rows;
    const sw = S / 8;
    for (let r = 0; r < rows; r++) {
      const offset = r % 2 ? sw / 2 : 0;
      // One extra stone so the staggered rows wrap seamlessly.
      for (let k = -1; k < 8; k++) {
        g.fillStyle = tones[Math.floor(rand() * tones.length)];
        g.beginPath();
        g.roundRect(k * sw + offset + 2, r * rh + 2, sw - 4, rh - 4, 5);
        g.fill();
      }
    }
  });
}

/** Sidewalk flagstones: large pale slabs with fine joints. */
export function flagstoneTexture(): CanvasTexture {
  const S = 128;
  const rand = mulberry32(5);
  return canvasTexture(S, S, (g) => {
    g.fillStyle = '#d8d0bf';
    g.fillRect(0, 0, S, S);
    // A little speckle so the slabs don't look like plastic.
    for (let i = 0; i < 260; i++) {
      g.fillStyle = rand() < 0.5 ? 'rgba(120,110,95,0.12)' : 'rgba(255,255,255,0.18)';
      g.fillRect(rand() * S, rand() * S, 2, 2);
    }
    g.strokeStyle = '#b5ab98';
    g.lineWidth = 3;
    g.beginPath();
    for (const x of [1.5, 64]) {
      g.moveTo(x, 0);
      g.lineTo(x, S);
      g.moveTo(0, x);
      g.lineTo(S, x);
    }
    g.stroke();
  });
}
