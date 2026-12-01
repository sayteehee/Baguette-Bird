import { PerspectiveCamera, Vector3 } from 'three';
import { CONFIG } from './config';
import { Player } from './player';

const _base = new Vector3();
const _target = new Vector3();
const _look = new Vector3();

/**
 * Third-person follow camera for a spherical world.
 *
 * Keeps its own `heading` tangent (the direction the camera looks along the
 * surface). The heading is carried along with the player's frame rotation, so
 * walking straight never makes the camera spin, then lazily swings behind the
 * player's facing. The camera's up vector tracks the surface normal, so the
 * horizon stays level and the planet appears to rotate underneath.
 */
export class CameraRig {
  readonly heading: Vector3;
  private readonly pos = new Vector3();
  private readonly up = new Vector3();

  constructor(
    readonly camera: PerspectiveCamera,
    private readonly player: Player,
    private readonly radius: number,
  ) {
    this.heading = player.facing.clone();
    this.computeTarget(_target, _look);
    this.pos.copy(_target);
    this.up.copy(player.up);
    this.apply(_look);
  }

  update(dt: number, dragX: number): void {
    const c = CONFIG;
    const p = this.player;

    // Carry the heading along with the player's movement over the sphere.
    this.heading.applyQuaternion(p.frameMotion);

    // Mouse / touch drag orbits around the player.
    if (dragX !== 0) this.heading.applyAxisAngle(p.up, -dragX * c.mouseSensitivity);

    // Swing behind the player while they move away from the camera. Moving
    // toward the camera does not swing it, so walking "back" stays readable.
    const away = this.heading.dot(p.facing);
    const follow = Math.min(1, Math.max(0, (away + 0.3) / 1.3)) * p.speedFraction;
    if (follow > 0) this.heading.lerp(p.facing, 1 - Math.exp(-c.camFollowRate * follow * dt));

    this.heading.addScaledVector(p.up, -this.heading.dot(p.up)).normalize();

    this.computeTarget(_target, _look);
    this.pos.lerp(_target, 1 - Math.exp(-c.camPosDamping * dt));
    this.up.lerp(p.up, 1 - Math.exp(-c.camUpDamping * dt)).normalize();
    this.apply(_look);
  }

  private computeTarget(target: Vector3, look: Vector3): void {
    const c = CONFIG;
    const p = this.player;
    _base.copy(p.up).multiplyScalar(this.radius + p.altitude * c.camJumpFollow);
    target.copy(_base).addScaledVector(p.up, c.camHeight).addScaledVector(this.heading, -c.camDistance);
    look.copy(_base).addScaledVector(p.up, c.camLookHeight).addScaledVector(this.heading, c.camLookAhead);
  }

  private apply(look: Vector3): void {
    this.camera.position.copy(this.pos);
    this.camera.up.copy(this.up);
    this.camera.lookAt(look);
  }
}
