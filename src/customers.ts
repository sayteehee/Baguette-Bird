import {
  BoxGeometry,
  CanvasTexture,
  DoubleSide,
  Group,
  Material,
  Mesh,
  MeshBasicMaterial,
  PerspectiveCamera,
  PlaneGeometry,
  SRGBColorSpace,
  Vector3,
} from 'three';
import { lineBird } from './bird';
import type { Storefront } from './city';
import { CONFIG } from './config';
import { withCutout } from './cutout';
import { wallFrame } from './storefront';
import { INK, inked } from './toon';

export type CustomerKind = 'door' | 'balcony';

/** Height of a balcony floor above the street; just within a hop. */
export const BALCONY_HEIGHT = 1.45;

const DOOR_COLORS = ['#2f5d50', '#6b2f2b', '#2f4f6f', '#3e5a33'];
const BERET_COLORS = [INK, '#b8382f', '#2f4f6f'];

const inkMaterial = withCutout(new MeshBasicMaterial({ color: INK, side: DoubleSide }));
const paperMaterial = withCutout(new MeshBasicMaterial({ color: '#f4efe4', side: DoubleSide }));
const _cam = new Vector3();
const _player = new Vector3();

function canvasTexture(w: number, h: number, draw: (g: CanvasRenderingContext2D) => void): CanvasTexture {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  draw(c.getContext('2d')!);
  const tex = new CanvasTexture(c);
  tex.colorSpace = SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

/** A tall double front door with a fanlight and a house number. */
function doorTexture(color: string, number: number): CanvasTexture {
  return canvasTexture(128, 224, (g) => {
    g.fillStyle = color;
    g.strokeStyle = INK;
    g.lineWidth = 6;
    g.beginPath();
    g.moveTo(8, 220);
    g.lineTo(8, 64);
    g.arc(64, 64, 56, Math.PI, 0);
    g.lineTo(120, 220);
    g.closePath();
    g.fill();
    g.stroke();
    // Fanlight, split down the middle, two panels per leaf.
    g.fillStyle = '#9fb7c4';
    g.beginPath();
    g.arc(64, 64, 44, Math.PI, 0);
    g.closePath();
    g.fill();
    g.stroke();
    g.lineWidth = 4;
    g.beginPath();
    g.moveTo(64, 64);
    g.lineTo(64, 220);
    g.stroke();
    for (const x of [18, 72]) {
      g.strokeRect(x, 82, 38, 54);
      g.strokeRect(x, 150, 38, 54);
    }
    // Enamel house number, Paris blue.
    g.fillStyle = '#2b4f8a';
    g.fillRect(40, 26, 48, 30);
    g.strokeStyle = '#f3ead6';
    g.lineWidth = 3;
    g.strokeRect(43, 29, 42, 24);
    g.fillStyle = '#f3ead6';
    g.font = 'bold 20px Georgia, serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(String(number), 64, 42);
  });
}

/** Tall French window opening onto the balcony, curtains half drawn. */
function windowTexture(): CanvasTexture {
  return canvasTexture(128, 192, (g) => {
    // Pale glass and cream curtains, so the ink bird in front stays legible.
    g.fillStyle = '#c3d3da';
    g.fillRect(0, 0, 128, 192);
    g.fillStyle = '#f1e6cf';
    g.fillRect(8, 8, 26, 176);
    g.fillRect(94, 8, 26, 176);
    g.strokeStyle = INK;
    g.lineWidth = 8;
    g.strokeRect(4, 4, 120, 184);
    g.lineWidth = 4;
    g.beginPath();
    g.moveTo(64, 4);
    g.lineTo(64, 188);
    g.stroke();
  });
}

/**
 * A neighbour who orders bread: a line-art bird in a beret, waiting at a front
 * door on the sidewalk or leaning on a first-floor balcony (you hop to reach
 * those). They face whichever way the player is, hop impatiently while their
 * order is open, and jump for joy when it arrives.
 */
export class Customer {
  readonly group = new Group();
  private readonly card = new Group(); // turns to face the camera, mirrors toward the player
  private readonly bounce = new Group();
  private readonly head: Group;
  private waiting = false;
  private cheerTime = 1;
  private flip = 1;
  private time: number;

  constructor(sf: Storefront, radius: number, readonly kind: CustomerKind, index: number) {
    this.group.matrixAutoUpdate = false;
    this.group.matrix.copy(wallFrame(sf, radius));
    this.time = index * 0.77;
    const beret = withCutout(new MeshBasicMaterial({ color: BERET_COLORS[index % BERET_COLORS.length], side: DoubleSide }));
    const { object, head } = lineBird(kind === 'door' ? 1.5 : 1.3, 15, inkMaterial, beret, paperMaterial);
    this.head = head;
    this.bounce.add(object);
    this.card.add(this.bounce);
    this.group.add(this.card);

    if (kind === 'door') {
      const door = new PlaneGeometry(1.0, 1.75);
      door.translate(0, 0.875 + CONFIG.curbHeight, 0.01);
      // alphaTest trims the canvas corners around the arch.
      const doorMaterial = new MeshBasicMaterial({ map: doorTexture(DOOR_COLORS[index % DOOR_COLORS.length], 3 + index * 4), alphaTest: 0.5 });
      this.group.add(new Mesh(door, withCutout(doorMaterial)));
      this.card.position.set(0.85, CONFIG.curbHeight, CONFIG.sidewalkWidth * 0.5);
    } else {
      const y = BALCONY_HEIGHT;
      const depth = 0.55;
      const win = new PlaneGeometry(1.0, 1.45);
      win.translate(0, y + 0.72, 0.01);
      this.group.add(new Mesh(win, withCutout(new MeshBasicMaterial({ map: windowTexture() }))));
      const slab = new BoxGeometry(1.5, 0.09, depth);
      slab.translate(0, y - 0.045, depth / 2);
      const floor = inked(slab, '#d9cfbd', 0.025);
      // Wrought-iron rail: a top bar and balusters, along the front and sides.
      const rail = new Group();
      const bar = (w: number, h: number, d: number, x: number, yy: number, z: number) => {
        const m = new Mesh(new BoxGeometry(w, h, d), inkMaterial);
        m.position.set(x, yy, z);
        rail.add(m);
      };
      bar(1.5, 0.05, 0.05, 0, y + 0.5, depth);
      bar(0.05, 0.05, depth, -0.75, y + 0.5, depth / 2);
      bar(0.05, 0.05, depth, 0.75, y + 0.5, depth / 2);
      for (let k = 0; k <= 8; k++) bar(0.025, 0.5, 0.025, -0.75 + (1.5 * k) / 8, y + 0.25, depth);
      for (const m of [floor, rail]) {
        m.traverse((o) => {
          if (o instanceof Mesh) withCutout(o.material as Material);
        });
        this.group.add(m);
      }
      this.card.position.set(0.15, y, depth * 0.45);
    }
  }

  /** True while this neighbour has an order out: they fidget. */
  setWaiting(on: boolean): void {
    this.waiting = on;
  }

  /** Jump for joy: bread has arrived. */
  cheer(): void {
    this.cheerTime = 0;
  }

  update(dt: number, camera: PerspectiveCamera, playerPosition: Vector3): void {
    this.time += dt;
    this.cheerTime += dt;

    // Billboard around the wall frame's up axis, like the player's bird.
    this.group.updateWorldMatrix(true, false);
    _cam.copy(camera.position);
    this.group.worldToLocal(_cam).sub(this.card.position);
    const yaw = Math.atan2(_cam.x, _cam.z);
    this.card.rotation.y = yaw;

    // Look toward the player: the drawing faces left, so mirror when he's to the right on screen.
    _player.copy(playerPosition);
    this.group.worldToLocal(_player).sub(this.card.position);
    const right = _player.x * Math.cos(yaw) - _player.z * Math.sin(yaw);
    const target = right > 0.3 ? -1 : right < -0.3 ? 1 : this.flip > 0 ? 1 : -1;
    this.flip += (target - this.flip) * (1 - Math.exp(-14 * dt));
    this.bounce.scale.x = this.flip;

    // Cheer: two quick hops. Waiting: a small impatient hop every couple of seconds.
    let lift = 0;
    let squash = 0;
    if (this.cheerTime < 0.9) {
      const t = (this.cheerTime % 0.45) / 0.45;
      lift = Math.sin(Math.PI * t) * 0.45;
      squash = -0.15 * Math.sin(Math.PI * t);
    } else if (this.waiting) {
      const t = (this.time % 2.3) / 0.32;
      if (t < 1) {
        lift = Math.sin(Math.PI * t) * 0.14;
        squash = -0.08 * Math.sin(Math.PI * t);
      }
    }
    this.bounce.position.y = lift;
    this.bounce.scale.y = 1 + squash * -1;
    const nod = this.cheerTime < 0.9 ? -12 : this.waiting ? Math.sin(this.time * 3) * 6 : -1 + 4 * Math.sin(this.time * 2);
    this.head.rotation.z = (nod * Math.PI) / 180;
  }
}
