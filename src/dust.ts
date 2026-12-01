import { Group, Mesh, MeshBasicMaterial, RingGeometry, Vector3 } from 'three';
import { Player } from './player';
import { INK } from './toon';

const PUFFS = 6;
const LIFE = 0.45; // seconds

/** Little ink rings that burst out from the bird's feet when he lands a hop. */
export class Dust {
  readonly group = new Group();
  private readonly rings: { mesh: Mesh; age: number; offset: Vector3 }[] = [];
  private wasGrounded = true;

  constructor(private readonly radius: number) {
    const geo = new RingGeometry(0.06, 0.11, 12);
    geo.rotateX(-Math.PI / 2);
    for (let i = 0; i < PUFFS; i++) {
      const mesh = new Mesh(geo, new MeshBasicMaterial({ color: INK, transparent: true, depthWrite: false }));
      mesh.visible = false;
      this.group.add(mesh);
      this.rings.push({ mesh, age: LIFE, offset: new Vector3() });
    }
  }

  update(dt: number, player: Player): void {
    if (!this.wasGrounded && player.grounded) {
      // Burst: rings spread out around the feet in the ground plane.
      const side = new Vector3().crossVectors(player.up, player.facing);
      this.rings.forEach((r, i) => {
        const a = (i / PUFFS) * Math.PI * 2 + Math.random() * 0.4;
        r.offset.copy(player.facing).multiplyScalar(Math.cos(a)).addScaledVector(side, Math.sin(a));
        r.age = 0;
        r.mesh.position.copy(player.up).multiplyScalar(this.radius + 0.12);
        r.mesh.quaternion.copy(player.object.quaternion);
      });
    }
    this.wasGrounded = player.grounded;

    for (const r of this.rings) {
      r.age += dt;
      const t = r.age / LIFE;
      r.mesh.visible = t < 1;
      if (t >= 1) continue;
      r.mesh.position.addScaledVector(r.offset, dt * 2.2 * (1 - t));
      r.mesh.scale.setScalar(1 + t * 1.5);
      (r.mesh.material as MeshBasicMaterial).opacity = 0.7 * (1 - t);
    }
  }
}
