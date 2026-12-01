import { Group, Mesh, Quaternion, SphereGeometry, Vector3 } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { withCutout } from './cutout';
import { CONFIG } from './config';
import { mulberry32 } from './rng';
import { outlineMaterial, toon } from './toon';

interface Cloud {
  pivot: Group; // spins around the planet centre
  axis: Vector3;
  speed: number;
}

const Y = new Vector3(0, 1, 0);

/**
 * Puffy toon clouds with ink outlines, drifting slowly around the planet
 * above the rooftops. Each cloud is a few merged spheres (two draw calls).
 */
export class Clouds {
  readonly group = new Group();
  private readonly clouds: Cloud[] = [];

  constructor(radius: number, count = CONFIG.cloudCount) {
    const rand = mulberry32(8);
    const fill = withCutout(toon('#fbfaf5'));
    const ink = withCutout(outlineMaterial(0.12));

    for (let i = 0; i < count; i++) {
      // A lumpy row of puffs, biggest in the middle, flat on the bottom.
      const puffs = 3 + Math.floor(rand() * 3);
      const parts = [];
      for (let p = 0; p < puffs; p++) {
        const x = (p - (puffs - 1) / 2) * 1.5 + (rand() - 0.5) * 0.4;
        const r = 1.3 + (1 - Math.abs(x) / (puffs * 0.9)) * 0.9 + rand() * 0.3;
        const g = new SphereGeometry(r, 14, 10);
        g.scale(1, 0.8, 0.9);
        g.translate(x, r * 0.35, (rand() - 0.5) * 0.8);
        parts.push(g);
      }
      const geo = mergeGeometries(parts);

      const cloud = new Group();
      cloud.add(new Mesh(geo, fill), new Mesh(geo, ink));
      // Even spread over the sphere (Fibonacci), jittered so it doesn't look gridded.
      const y = 1 - ((i + 0.5) / count) * 2;
      const ring = Math.sqrt(1 - y * y);
      const theta = i * Math.PI * (3 - Math.sqrt(5));
      const dir = new Vector3(Math.cos(theta) * ring, y, Math.sin(theta) * ring)
        .add(new Vector3(rand() - 0.5, rand() - 0.5, rand() - 0.5).multiplyScalar(0.35))
        .normalize();
      // Two layers: smaller, quicker clouds low; big slow ones high.
      const high = rand() < 0.45;
      cloud.position.copy(dir).multiplyScalar(radius + (high ? 19 + rand() * 5 : 13.5 + rand() * 3));
      cloud.quaternion
        .setFromUnitVectors(Y, dir)
        .multiply(new Quaternion().setFromAxisAngle(Y, rand() * Math.PI * 2));
      cloud.scale.setScalar(high ? 1.1 + rand() * 0.6 : 0.6 + rand() * 0.45);

      const pivot = new Group();
      pivot.add(cloud);
      this.group.add(pivot);
      this.clouds.push({
        pivot,
        axis: new Vector3(rand() - 0.5, rand() - 0.5, rand() - 0.5).normalize(),
        speed: (high ? 0.006 : 0.012) + rand() * 0.008,
      });
    }
  }

  update(dt: number): void {
    for (const c of this.clouds) c.pivot.rotateOnWorldAxis(c.axis, c.speed * dt);
  }
}
