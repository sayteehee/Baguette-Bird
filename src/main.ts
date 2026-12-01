import GUI from 'lil-gui';
import {
  Clock,
  Vector3,
  DirectionalLight,
  HemisphereLight,
  Object3D,
  PerspectiveCamera,
  Scene,
  WebGLRenderer,
} from 'three';
import { Bird } from './bird';
import { CameraRig } from './cameraRig';
import { City } from './city';
import { CONFIG } from './config';
import { updateCutout } from './cutout';
import { Deliveries } from './deliveries';
import { Dust } from './dust';
import { Flags } from './flags';
import { InkPass, OVERLAY_LAYER } from './ink';
import { Input, MoveAxis } from './input';
import { Planet } from './planet';
import { Player } from './player';
import { buildStreetProps } from './props';
import { buildShops } from './shops';
import { Clouds } from './sky';

// --- Renderer, scene, camera ---------------------------------------------------
// Transparent canvas: the sky gradient is the page background (see style.css).
const renderer = new WebGLRenderer({ antialias: true, alpha: true });
renderer.setClearColor(0x000000, 0);
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
document.body.appendChild(renderer.domElement);

const scene = new Scene();

const camera = new PerspectiveCamera(55, window.innerWidth / window.innerHeight, 0.1, 500);
scene.add(camera);

// --- Lighting --------------------------------------------------------------------
// The key light rides with the camera so whichever side of the tiny planet
// you're on is always lit.
scene.add(new HemisphereLight('#ffffff', '#8a8070', 0.9));
const key = new DirectionalLight('#ffffff', 1.6);
key.position.set(6, 10, 4);
const keyTarget = new Object3D();
keyTarget.position.set(0, 0, -10);
camera.add(key, keyTarget);
key.target = keyTarget;

// --- World -----------------------------------------------------------------------
const planet = new Planet(CONFIG.planetRadius);
scene.add(planet.group);
const city = new City(CONFIG.planetRadius);
city.setResolution(window.innerWidth, window.innerHeight);
scene.add(city.group);

const player = new Player(CONFIG.planetRadius);
player.collider = (up, velocity) => city.resolve(up, velocity);
scene.add(player.object, player.shadowObject);
const bird = new Bird();
player.attach(bird.object);
bird.object.traverse((o) => o.layers.set(OVERLAY_LAYER));
const deliveries = new Deliveries(scene, city, player, bird, CONFIG.planetRadius);
const shops = buildShops(city.storefronts, CONFIG.planetRadius, deliveries.shopDoors);
scene.add(shops.group);
scene.add(buildStreetProps(city, CONFIG.planetRadius, deliveries.shopDoors, shops.fronts));
const flags = new Flags(city, CONFIG.planetRadius);
scene.add(flags.group);
const clouds = new Clouds(CONFIG.planetRadius);
scene.add(clouds.group);
const dust = new Dust(CONFIG.planetRadius);
scene.add(dust.group);

const input = new Input(renderer.domElement);
const rig = new CameraRig(camera, player, CONFIG.planetRadius);

// --- Tuning panel (for dialling in the movement feel) ------------------------------
const gui = new GUI({ title: 'Movement tuning' });
const walk = gui.addFolder('Walk');
walk.add(CONFIG, 'walkSpeed', 1, 20, 0.1);
walk.add(CONFIG, 'accel', 1, 40, 0.5);
walk.add(CONFIG, 'decel', 1, 40, 0.5);
walk.add(CONFIG, 'turnSpeed', 1, 40, 0.5);
walk.add(CONFIG, 'airControl', 0, 1, 0.05);
const hop = gui.addFolder('Hop');
hop.add(CONFIG, 'gravity', 5, 80, 1);
hop.add(CONFIG, 'jumpSpeed', 2, 25, 0.5);
const cam = gui.addFolder('Camera');
cam.add(CONFIG, 'camDistance', 3, 25, 0.5);
cam.add(CONFIG, 'camHeight', 0, 20, 0.5);
cam.add(CONFIG, 'camLookAhead', -5, 10, 0.5);
cam.add(CONFIG, 'camLookHeight', -5, 10, 0.5);
cam.add(CONFIG, 'camPosDamping', 1, 30, 0.5);
cam.add(CONFIG, 'camUpDamping', 1, 30, 0.5);
cam.add(CONFIG, 'camFollowRate', 0, 10, 0.1);
cam.add(CONFIG, 'camJumpFollow', 0, 1, 0.05);
cam.add(CONFIG, 'cutoutRadius', 0, 0.4, 0.01);
const look = gui.addFolder('Ink look');
look.add(CONFIG, 'hatchSpacing', 0.04, 0.5, 0.01);
look.add(CONFIG, 'hatchStrength', 0, 1, 0.05);
look.add(CONFIG, 'hatchMid', 0, 1, 0.01);
look.add(CONFIG, 'hatchDark', 0, 1, 0.01);
look.add(CONFIG, 'edgeThreshold', 0.005, 0.5, 0.005);
look.add(CONFIG, 'edgeStrength', 0, 1, 0.05);
gui.close();
// Players don't need the panel: show it in dev, or in a build with #tune on the URL.
if (!import.meta.env.DEV && location.hash !== '#tune') gui.hide();

// --- Loop ------------------------------------------------------------------------
window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
  city.setResolution(window.innerWidth, window.innerHeight);
  ink.setSize();
});

const ink = new InkPass(renderer);
const clock = new Clock();
const birdCenter = new Vector3();
let elapsed = 0;
function frame(dt: number, axis: MoveAxis, jump: boolean, dragX: number): void {
  player.update(dt, axis, jump, rig.heading);
  rig.update(dt, dragX);
  deliveries.update(dt, camera);
  elapsed += dt;
  clouds.update(dt);
  flags.update(elapsed);
  dust.update(dt, player);
  bird.update(dt, player, camera);
  birdCenter.copy(player.up).multiplyScalar(CONFIG.planetRadius + player.altitude + CONFIG.birdHeight * 0.5);
  updateCutout(renderer, camera, birdCenter, CONFIG.cutoutRadius);
  ink.render(scene, camera);
}

renderer.setAnimationLoop(() => {
  frame(Math.min(clock.getDelta(), 1 / 20), input.axis, input.consumeJump(), input.consumeDragX());
});

// Dev-only handle for poking at state from the browser console.
if (import.meta.env.DEV) Object.assign(window, { game: { player, rig, city, frame, deliveries, CONFIG, scene } });
