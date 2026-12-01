import {
  BufferGeometry,
  CanvasTexture,
  CylinderGeometry,
  DoubleSide,
  Group,
  InstancedMesh,
  Material,
  Matrix4,
  MeshBasicMaterial,
  PlaneGeometry,
  Quaternion,
  SphereGeometry,
  SRGBColorSpace,
  Vector3,
} from 'three';
import { City } from './city';
import { withCutout } from './cutout';
import { mulberry32 } from './rng';
import { patchShader } from './shaderPatch';
import { wallFrame } from './storefront';
import { INK, toon } from './toon';

const Y = new Vector3(0, 1, 0);
// One wind for the whole planet; each flag flies along its local tangent.
const WIND = new Vector3(0.6, 0.2, 0.77).normalize();
const FLAG_W = 0.8;
const FLAG_H = 0.53;

const flagUniforms = { uFlagTime: { value: 0 } };

function tricolore(): CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 192;
  c.height = 128;
  const g = c.getContext('2d')!;
  ['#2c4f9e', '#f4f0e6', '#d9463b'].forEach((col, i) => {
    g.fillStyle = col;
    g.fillRect(i * 64, 0, 64, 128);
  });
  g.strokeStyle = INK;
  g.lineWidth = 6;
  g.strokeRect(3, 3, 186, 122);
  const tex = new CanvasTexture(c);
  tex.colorSpace = SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

/** Flag cloth that ripples: more toward the fly end, each instance out of phase. */
function flagMaterial(): MeshBasicMaterial {
  const m = new MeshBasicMaterial({ map: tricolore(), side: DoubleSide });
  patchShader(m, 'flag-wave', (shader) => {
    Object.assign(shader.uniforms, flagUniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float uFlagTime;')
      .replace(
        '#include <begin_vertex>',
        /* glsl */ `
        #include <begin_vertex>
        float flagPhase = 0.0;
        #ifdef USE_INSTANCING
          flagPhase = dot(instanceMatrix[3].xyz, vec3(1.7, 2.3, 1.1));
        #endif
        float fly = uv.x; // 0 at the pole, 1 at the free end
        transformed.z += sin(fly * 7.0 - uFlagTime * 5.0 + flagPhase) * 0.075 * fly;
        transformed.y += sin(fly * 5.0 - uFlagTime * 3.7 + flagPhase) * 0.025 * fly;
        `,
      );
  });
  return withCutout(m);
}

/** Tangent at unit `up` pointing downwind. */
function downwind(up: Vector3): Vector3 {
  const t = WIND.clone().addScaledVector(up, -WIND.dot(up));
  if (t.lengthSq() < 1e-6) t.set(1, 0, 0).addScaledVector(up, -up.x); // wind straight up/down: any tangent
  return t.normalize();
}

/** Flag matrix: hoist corner at `at`, cloth flying along `fly`, upright along `up`. */
function flagMatrix(at: Vector3, fly: Vector3, up: Vector3): Matrix4 {
  const y = up.clone().addScaledVector(fly, -up.dot(fly)).normalize();
  const z = fly.clone().cross(y);
  return new Matrix4().makeBasis(fly, y, z).setPosition(at);
}

/**
 * Tricolores around the city: flagpoles on some rooftops (most often the grand
 * buildings) and short angled poles off some facades above the shops.
 */
export class Flags {
  readonly group = new Group();

  constructor(city: City, radius: number, avoid: Vector3[] = []) {
    const rand = mulberry32(1789);
    const poles: Matrix4[] = [];
    const finials: Matrix4[] = [];
    const flags: Matrix4[] = [];
    const clear = (d: Vector3) => avoid.every((a) => a.angleTo(d) * radius > 2.4);

    // Rooftop flagpoles.
    for (const roof of city.rooftops) {
      if (rand() > (roof.style === 'grand' ? 0.35 : 0.05)) continue;
      const up = roof.dir;
      const base = up.clone().multiplyScalar(roof.radius - 0.05);
      const len = 1.5 + rand() * 0.4;
      const q = new Quaternion().setFromUnitVectors(Y, up);
      poles.push(new Matrix4().compose(base, q, new Vector3(1, len, 1)));
      const tip = base.clone().addScaledVector(up, len);
      finials.push(new Matrix4().compose(tip, q, new Vector3(1, 1, 1)));
      flags.push(flagMatrix(tip.clone().addScaledVector(up, -0.06), downwind(up), up));
    }

    // Wall flags: a short pole angled up and out from the first floor.
    const tilt = (40 * Math.PI) / 180;
    for (const sf of city.storefronts) {
      if (rand() > 0.09 || !clear(sf.dir)) continue;
      const frame = wallFrame(sf, radius);
      const w = Math.min(sf.width - 0.4, 2.6);
      // Left of centre, away from any blade sign at the right end of the shop.
      const base = new Vector3(-w / 4, 2.15, 0).applyMatrix4(frame);
      const dir = new Vector3(0, Math.sin(tilt), Math.cos(tilt)).transformDirection(frame);
      const len = 1.0;
      poles.push(new Matrix4().compose(base, new Quaternion().setFromUnitVectors(Y, dir), new Vector3(1, len, 1)));
      const tip = base.clone().addScaledVector(dir, len);
      finials.push(new Matrix4().compose(tip, new Quaternion().setFromUnitVectors(Y, dir), new Vector3(1, 1, 1)));
      // The cloth flies along the wall, whichever way is downwind, hanging from the tip.
      const along = sf.along.clone();
      if (along.dot(downwind(sf.dir)) < 0) along.negate();
      flags.push(flagMatrix(tip, along, sf.dir));
    }

    const pole = new CylinderGeometry(0.022, 0.03, 1, 6).translate(0, 0.5, 0);
    const finial = new SphereGeometry(0.055, 8, 6);
    const cloth = new PlaneGeometry(FLAG_W, FLAG_H, 12, 1).translate(FLAG_W / 2, -FLAG_H / 2, 0);
    const add = (geo: BufferGeometry, mat: Material, list: Matrix4[]) => {
      if (!list.length) return;
      const mesh = new InstancedMesh(geo, mat, list.length);
      list.forEach((m, i) => mesh.setMatrixAt(i, m));
      mesh.frustumCulled = false;
      this.group.add(mesh);
    };
    add(pole, withCutout(toon('#2b3330')), poles);
    add(finial, withCutout(toon('#c9a227')), finials);
    add(cloth, flagMaterial(), flags);
  }

  update(time: number): void {
    flagUniforms.uFlagTime.value = time;
  }
}
