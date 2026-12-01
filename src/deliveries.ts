import {
  DoubleSide,
  Group,
  Mesh,
  MeshBasicMaterial,
  PerspectiveCamera,
  Quaternion,
  Scene,
  Shape,
  ShapeGeometry,
  Sprite,
  SpriteMaterial,
  Vector3,
} from 'three';
import { Bird, WARM_HOT, WARM_LUKEWARM } from './bird';
import { City, Storefront } from './city';
import { Customer, CustomerKind } from './customers';
import { Player } from './player';
import { mulberry32 } from './rng';
import { MarkerIcon, buildBoulangerie, buildCafe, markerSprite, markerTexture } from './storefront';
import { INK } from './toon';

// --- The round's rules -----------------------------------------------------------------
const ORDERS_PER_ROUND = 6;
const MAX_OPEN = 3; // orders out at once (and baguettes under one wing)
const FIRST_ORDERS = 2; // open when the bakery opens
const ORDER_GAP = 9; // seconds between new orders while fewer than MAX_OPEN are out
const COOL_TIME = 45; // seconds from oven to stone cold
const INTRO = 1.8; // let the bird draw himself on before the round starts
const ARRIVE = 1.5; // world units from a stop's street spot that count as arrived
const BALCONY_HOP = 0.5; // altitude needed to hand bread up to a balcony

const TICKET_COLORS = ['#c0392b', '#2b6cb0', '#3e8a4a'];
const BAKERY_RING = '#d9a55b';
const BEST_KEY = 'baguette-bird.best';

const CAFE_NAMES = ['Le Petit Zinc', 'Café des Oiseaux', 'Café de la Lune'];
const DOOR_NAMES = ['Mme Mésange', 'M. Moineau', 'Mlle Fauvette'];
const BALCONY_NAMES = ['M. Pigeon', 'Mme Hirondelle', 'M. Merle'];
const SPAWN = new Vector3(0, 1, 0);

type StopKind = 'bakery' | 'cafe' | CustomerKind;
const ICONS: Record<StopKind, MarkerIcon> = { bakery: 'bread', cafe: 'cup', door: 'door', balcony: 'balcony' };

interface Stop {
  name: string;
  where: string; // second line on the ticket
  kind: StopKind;
  door: Vector3; // unit direction of the spot in the street in front of it
  marker: Sprite;
  customer?: Customer;
}

interface Order {
  stop: Stop;
  color: string;
  carried: boolean;
  pickedAt: number; // round clock when it left the bakery
  el?: { root: HTMLElement; bar: HTMLElement; label: HTMLElement };
}

interface Arrow {
  pivot: Group;
  fill: MeshBasicMaterial;
}

interface Best {
  tips: number;
  time: number;
}

type Phase = 'intro' | 'running' | 'done';

const _t = new Vector3();
const _q = new Quaternion();

function grade(warmth: number): { label: string; tip: number } {
  if (warmth >= WARM_HOT) return { label: 'hot', tip: 3 };
  if (warmth >= WARM_LUKEWARM) return { label: 'warm', tip: 2 };
  return { label: 'cold', tip: 1 };
}

function clock(seconds: number): string {
  const s = Math.floor(seconds);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

function loadBest(): Best | null {
  try {
    const raw = localStorage.getItem(BEST_KEY);
    return raw ? (JSON.parse(raw) as Best) : null;
  } catch {
    return null;
  }
}

function saveBest(best: Best): void {
  try {
    localStorage.setItem(BEST_KEY, JSON.stringify(best));
  } catch {
    // Private mode or blocked storage: the record just won't stick.
  }
}

/**
 * The morning round ("la tournée"): orders come in from cafés and neighbours,
 * up to three at a time. Pick them up together at the boulangerie, then plan a
 * route; bread cools from the moment it leaves the oven, and warmer bread earns
 * bigger tips. Cold bread still counts, it just tips less. Six orders make a
 * round; the best round is remembered.
 */
export class Deliveries {
  private phase: Phase = 'intro';
  private readonly bakery: Stop;
  private readonly customers: Stop[] = [];
  private readonly open: Order[] = [];
  private issued = 0;
  private delivered = 0;
  private lastDelivered: Stop | null = null;
  private lastIssue = 0;
  private time = 0; // since load, for animation
  private roundTime = 0;
  private tally = { hot: 0, warm: 0, cold: 0, tips: 0 };
  private best = loadBest();
  private hintCooldown = 0;
  private shownClock = -1;
  private readonly arrows: Arrow[] = [];

  private readonly roundEl = document.getElementById('round')!;
  private readonly statsEl: HTMLElement;
  private readonly ticketsEl: HTMLElement;
  private readonly toastEl = document.getElementById('toast')!;
  private readonly hintEl = document.getElementById('hint')!;
  private readonly tallyEl = document.getElementById('tally')!;
  private toastTimer = 0;

  constructor(
    scene: Scene,
    city: City,
    private readonly player: Player,
    private readonly bird: Bird,
    private readonly radius: number,
  ) {
    const rand = mulberry32(3);
    const R = radius;

    // Boulangerie: a short walk from the spawn crossroads.
    const near = city.storefronts.filter((s) => {
      const a = s.dir.angleTo(SPAWN);
      return a > 0.45 && a < 0.75;
    });
    // Fallback: whichever shopfront is closest to that distance.
    const bakerySf = near.length
      ? near[Math.floor(rand() * near.length)]
      : city.storefronts.reduce((best, s) =>
          Math.abs(s.dir.angleTo(SPAWN) - 0.6) < Math.abs(best.dir.angleTo(SPAWN) - 0.6) ? s : best,
        );
    scene.add(buildBoulangerie(bakerySf, R));
    this.bakery = this.makeStop(scene, bakerySf, 'la boulangerie', '', 'bakery');

    // Customers, spread around the planet: cafés far apart, neighbours in between.
    const pool = [...city.storefronts].sort(() => rand() - 0.5);
    const taken: Vector3[] = [bakerySf.dir, SPAWN];
    const pick = (minAngle: number): Storefront | undefined => {
      const i = pool.findIndex((sf) => taken.every((d) => d.angleTo(sf.dir) >= minAngle));
      if (i < 0) return undefined;
      const [sf] = pool.splice(i, 1);
      taken.push(sf.dir);
      return sf;
    };
    for (const name of CAFE_NAMES) {
      const sf = pick(0.9);
      if (!sf) continue;
      scene.add(buildCafe(sf, R, name));
      this.customers.push(this.makeStop(scene, sf, name, 'café', 'cafe'));
    }
    const neighbours: [string, CustomerKind][] = [
      ...DOOR_NAMES.map((n): [string, CustomerKind] => [n, 'door']),
      ...BALCONY_NAMES.map((n): [string, CustomerKind] => [n, 'balcony']),
    ];
    neighbours.forEach(([name, kind], i) => {
      const sf = pick(0.5);
      if (!sf) return;
      const customer = new Customer(sf, R, kind, i);
      scene.add(customer.group);
      const stop = this.makeStop(scene, sf, name, kind === 'door' ? 'at the door' : 'on the balcony · hop!', kind);
      stop.customer = customer;
      this.customers.push(stop);
    });

    // Ground arrows around the bird, one per place you can go right now.
    for (let i = 0; i <= MAX_OPEN; i++) this.arrows.push(this.makeArrow(player));

    this.roundEl.innerHTML = '<div class="stats"></div><div class="tickets"></div>';
    this.statsEl = this.roundEl.querySelector('.stats')!;
    this.ticketsEl = this.roundEl.querySelector('.tickets')!;
    this.statsEl.textContent = 'The boulangerie is opening…';

    // Start a new round from the tally card.
    window.addEventListener('keydown', (e) => {
      if (this.phase === 'done' && (e.code === 'Enter' || e.code === 'Space') && !e.repeat) this.startRound();
    });
    this.tallyEl.addEventListener('click', (e) => {
      if ((e.target as HTMLElement).closest('button')) this.startRound();
    });
  }

  private makeStop(scene: Scene, sf: Storefront, name: string, where: string, kind: StopKind): Stop {
    const R = this.radius;
    const door = sf.dir.clone().multiplyScalar(R).addScaledVector(sf.outward, 1.3).normalize();
    const marker = markerSprite(ICONS[kind], BAKERY_RING);
    marker.visible = false;
    scene.add(marker);
    return { name, where, kind, door, marker };
  }

  /** A chevron on the ground, in the ticket's colour with an ink rim. */
  private makeArrow(player: Player): Arrow {
    const chevron = new Shape();
    chevron.moveTo(0, -0.62);
    chevron.lineTo(0.42, 0.14);
    chevron.lineTo(0, -0.06);
    chevron.lineTo(-0.42, 0.14);
    chevron.closePath();
    const geo = new ShapeGeometry(chevron);
    geo.rotateX(-Math.PI / 2); // shape -Y becomes +Z (forward)
    const rim = new Mesh(geo, new MeshBasicMaterial({ color: INK, side: DoubleSide, depthWrite: false }));
    rim.scale.setScalar(1.3);
    rim.position.set(0, 0.06, 1.75);
    const fill = new MeshBasicMaterial({ color: BAKERY_RING, side: DoubleSide, depthWrite: false });
    const body = new Mesh(geo, fill);
    body.position.set(0, 0.08, 1.8);
    const pivot = new Group();
    pivot.add(rim, body);
    pivot.visible = false;
    player.object.add(pivot);
    return { pivot, fill };
  }

  /** Street spots in front of every stop, to keep clear of trees, lamps and other shops. */
  get shopDoors(): Vector3[] {
    return [this.bakery, ...this.customers].map((s) => s.door);
  }

  // --- Round flow ------------------------------------------------------------------------

  private startRound(): void {
    for (const o of this.open) o.stop.customer?.setWaiting(false);
    this.open.length = 0;
    this.issued = 0;
    this.delivered = 0;
    this.roundTime = 0;
    this.lastIssue = 0;
    this.lastDelivered = null;
    this.tally = { hot: 0, warm: 0, cold: 0, tips: 0 };
    this.bird.setCarrying(false);
    this.tallyEl.hidden = true;
    this.phase = 'running';
    for (let i = 0; i < FIRST_ORDERS; i++) this.issueOrder();
    this.showToast('The morning round begins!');
  }

  private issueOrder(): void {
    const busy = new Set(this.open.map((o) => o.stop));
    const choices = this.customers.filter((s) => !busy.has(s) && s !== this.lastDelivered);
    const stop = choices[Math.floor(Math.random() * choices.length)];
    const color = TICKET_COLORS.find((c) => !this.open.some((o) => o.color === c))!;
    this.open.push({ stop, color, carried: false, pickedAt: 0 });
    stop.customer?.setWaiting(true);
    this.issued++;
    this.lastIssue = this.roundTime;
    this.renderTickets();
  }

  private finish(): void {
    this.phase = 'done';
    this.renderStats();
    // The tally card takes over from the last "Merci!" toast.
    this.toastEl.classList.remove('show');
    this.toastTimer = 0;
    const { hot, warm, cold, tips } = this.tally;
    const time = this.roundTime;
    const prev = this.best;
    const record = !prev || tips > prev.tips || (tips === prev.tips && time < prev.time);
    if (record) {
      this.best = { tips, time };
      saveBest(this.best);
    }
    const bestLine = record
      ? prev
        ? '<p class="record">New best round!</p>'
        : ''
      : `<p class="best">Best: ${prev!.tips} € in ${clock(prev!.time)}</p>`;
    this.tallyEl.innerHTML = `
      <h2>Round complete!</h2>
      <p class="grades"><span>${hot} hot</span><span>${warm} warm</span><span>${cold} cold</span></p>
      <p class="score">${tips} € in tips <small>in ${clock(time)}</small></p>
      ${bestLine}
      <button type="button">Another round</button>
      <p class="again">or press Enter</p>`;
    this.tallyEl.hidden = false;
    this.renderTickets();
  }

  // --- Per frame -------------------------------------------------------------------------

  private warmth(o: Order): number {
    return o.carried ? Math.max(0, 1 - (this.roundTime - o.pickedAt) / COOL_TIME) : 1;
  }

  private near(stop: Stop): boolean {
    return this.player.up.angleTo(stop.door) < ARRIVE / this.radius;
  }

  update(dt: number, camera: PerspectiveCamera): void {
    this.time += dt;
    this.hintCooldown = Math.max(0, this.hintCooldown - dt);
    if (this.toastTimer > 0) {
      this.toastTimer -= dt;
      if (this.toastTimer <= 0) this.toastEl.classList.remove('show');
    }

    if (this.phase === 'intro' && this.time > INTRO) this.startRound();
    if (this.phase === 'running') this.runRound(dt);

    const carried = this.open.filter((o) => o.carried);
    this.bird.setWarmth(carried.length ? Math.max(...carried.map((o) => this.warmth(o))) : 0);

    for (const stop of this.customers) stop.customer?.update(dt, camera, this.player.object.position);
    this.updateMarkers();
    this.updateArrows();
    this.updateHud();
  }

  private runRound(dt: number): void {
    this.roundTime += dt;

    // New orders trickle in while there's room under the wing.
    const due = this.open.length === 0 || this.roundTime - this.lastIssue >= ORDER_GAP;
    if (this.issued < ORDERS_PER_ROUND && this.open.length < MAX_OPEN && due) this.issueOrder();

    // Pick up: every waiting order leaves the oven together.
    const waiting = this.open.filter((o) => !o.carried);
    if (waiting.length && this.near(this.bakery)) {
      for (const o of waiting) {
        o.carried = true;
        o.pickedAt = this.roundTime;
      }
      this.bird.setCarrying(true);
      this.player.hop();
      this.showToast(waiting.length === 1 ? 'One baguette, fresh from the oven!' : `${waiting.length} baguettes, fresh from the oven!`);
      this.renderTickets();
    }

    // Drop off.
    for (const o of [...this.open]) {
      if (!this.near(o.stop)) continue;
      if (!o.carried) {
        this.hint('Pick it up at the <b>boulangerie</b> first!');
        continue;
      }
      if (o.stop.kind === 'balcony' && this.player.altitude < BALCONY_HOP) {
        this.hint('Hop to reach the balcony! <b>Space</b>');
        continue;
      }
      this.deliver(o);
    }

    if (this.delivered === ORDERS_PER_ROUND) this.finish();
  }

  private deliver(o: Order): void {
    const { label, tip } = grade(this.warmth(o));
    this.tally.tips += tip;
    if (label === 'hot') this.tally.hot++;
    else if (label === 'warm') this.tally.warm++;
    else this.tally.cold++;
    this.delivered++;
    this.lastDelivered = o.stop;
    this.open.splice(this.open.indexOf(o), 1);
    o.stop.customer?.setWaiting(false);
    o.stop.customer?.cheer();
    // A new order soon after a delivery, but not instantly.
    this.lastIssue = Math.max(this.lastIssue, this.roundTime - ORDER_GAP + 2.5);

    const stillCarrying = this.open.some((x) => x.carried);
    if (stillCarrying) this.bird.handOff();
    else this.bird.setCarrying(false);
    if (o.stop.kind !== 'balcony') this.player.hop();

    const reaction = label === 'hot' ? 'Merci! Still warm!' : label === 'warm' ? 'Merci!' : 'Merci… a bit cold.';
    this.showToast(`${reaction} <span class="tip">+${tip} €</span>`);
    this.renderTickets();
  }

  private updateMarkers(): void {
    const R = this.radius;
    const bob = Math.sin(this.time * 2.5) * 0.35;
    const running = this.phase === 'running';
    const bakeryWanted = running && this.open.some((o) => !o.carried);
    for (const stop of [this.bakery, ...this.customers]) {
      const order = this.open.find((o) => o.stop === stop);
      const visible = running && (stop === this.bakery ? bakeryWanted : !!order);
      stop.marker.visible = visible;
      if (!visible) continue;
      const mat = stop.marker.material as SpriteMaterial;
      const map = markerTexture(ICONS[stop.kind], order ? order.color : BAKERY_RING);
      if (mat.map !== map) {
        mat.map = map;
        mat.needsUpdate = true;
      }
      // Orders you can't deliver yet are shown faded.
      mat.opacity = order && !order.carried ? 0.5 : 1;
      stop.marker.position.copy(stop.door).multiplyScalar(R + 6.5 + bob);
    }
  }

  /** Each arrow lies along the surface toward its goal; hidden when you're nearly there. */
  private updateArrows(): void {
    const R = this.radius;
    const up = this.player.up;
    const goals: [Stop, string][] = [];
    if (this.phase === 'running') {
      if (this.open.some((o) => !o.carried)) goals.push([this.bakery, BAKERY_RING]);
      for (const o of this.open) if (o.carried) goals.push([o.stop, o.color]);
    }
    _q.copy(this.player.object.quaternion).invert();
    this.arrows.forEach((arrow, i) => {
      const goal = goals[i];
      const show = !!goal && up.angleTo(goal[0].door) > 5 / R;
      arrow.pivot.visible = show;
      if (!show) return;
      arrow.fill.color.set(goal[1]);
      _t.copy(goal[0].door).addScaledVector(up, -goal[0].door.dot(up)).applyQuaternion(_q);
      arrow.pivot.rotation.y = Math.atan2(_t.x, _t.z);
      const pulse = 0.94 + 0.06 * Math.sin(this.time * 4 + i);
      arrow.pivot.scale.setScalar(pulse);
    });
  }

  // --- HUD -------------------------------------------------------------------------------

  /** Rebuild the order tickets (when orders change). */
  private renderTickets(): void {
    this.ticketsEl.innerHTML = '';
    for (const o of this.open) {
      const root = document.createElement('div');
      root.className = 'ticket';
      root.style.setProperty('--c', o.color);
      root.innerHTML = `<div class="name">${o.stop.name} <small>${o.stop.where}</small></div>
        <div class="status"><span class="warmth"><i></i></span><span class="label"></span></div>`;
      o.el = { root, bar: root.querySelector('.warmth i')!, label: root.querySelector('.label')! };
      this.ticketsEl.appendChild(root);
    }
    this.shownClock = -1;
  }

  private renderStats(): void {
    this.statsEl.innerHTML = `<b>La tournée</b><span>${this.delivered}/${ORDERS_PER_ROUND}</span><span>${this.tally.tips} €</span><span>${clock(this.roundTime)}</span>`;
  }

  private updateHud(): void {
    if (this.phase !== 'running') return;
    const second = Math.floor(this.roundTime);
    if (second !== this.shownClock) {
      this.shownClock = second;
      this.renderStats();
    }
    for (const o of this.open) {
      if (!o.el) continue;
      o.el.root.classList.toggle('pending', !o.carried);
      if (!o.carried) {
        o.el.bar.style.width = '0%';
        o.el.label.textContent = 'pick up at the boulangerie';
        continue;
      }
      const w = this.warmth(o);
      o.el.bar.style.width = `${(w * 100).toFixed(1)}%`;
      o.el.label.textContent = grade(w).label;
    }
  }

  private showToast(html: string): void {
    this.toastEl.innerHTML = html;
    this.toastEl.classList.add('show');
    this.toastTimer = 1.8;
  }

  /** A short nudge near the bird, at most every couple of seconds. */
  private hint(html: string): void {
    if (this.hintCooldown > 0) return;
    this.hintCooldown = 2.5;
    this.hintEl.innerHTML = html;
    this.hintEl.classList.remove('show');
    void this.hintEl.offsetWidth; // restart the fade
    this.hintEl.classList.add('show');
  }
}
