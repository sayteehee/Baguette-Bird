import { CircleGeometry, Group, Matrix4, Mesh, MeshBasicMaterial, Object3D, Quaternion, Vector3 } from 'three';
import { CONFIG } from './config';
import { MoveAxis } from './input';
import { INK } from './toon';

const _right = new Vector3();
const _wish = new Vector3();
const _axis = new Vector3();
const _basis = new Matrix4();

/** Remove the component of `v` along unit `n`, leaving it tangent to the sphere. */
function projectOnTangent(v: Vector3, n: Vector3): Vector3 {
  return v.addScaledVector(n, -v.dot(n));
}

/**
 * A character that walks on the planet surface.
 *
 * State is kept in world space as a surface frame: `up` (the surface normal,
 * i.e. opposite to gravity) and `facing` (a tangent). Walking rotates the whole
 * frame around the planet centre, so "forward" stays along a great circle and
 * the character is always upright relative to the ground.
 */
export class Player {
  readonly object = new Group();
  readonly up = new Vector3(0, 1, 0);
  readonly facing = new Vector3(0, 0, -1);
  readonly velocity = new Vector3(); // tangent, world space
  altitude = 0;
  grounded = true;

  private verticalSpeed = 0;
  private jumpBuffer = 0;
  private squash = 0;
  private walkPhase = 0;
  private readonly visual = new Group(); // squash/bob applied here
  private readonly shadow: Mesh;

  /** Optional collision step: may push `up` out of obstacles and trim `velocity`. */
  collider?: (up: Vector3, velocity: Vector3) => void;

  /** Rotation applied to the surface frame this frame (for the camera to follow). */
  readonly frameMotion = new Quaternion();

  constructor(private readonly radius: number) {
    this.object.add(this.visual);

    const shadowGeo = new CircleGeometry(0.55, 24);
    shadowGeo.rotateX(-Math.PI / 2);
    this.shadow = new Mesh(
      shadowGeo,
      new MeshBasicMaterial({ color: INK, transparent: true, opacity: 0.3, depthWrite: false }),
    );
  }

  /** Trigger a hop as if Space were pressed (e.g. a celebration). */
  hop(): void {
    this.jumpBuffer = CONFIG.jumpBuffer;
  }

  /** Attach the visual model (e.g. the bird); it inherits squash, stretch and bob. */
  attach(model: Object3D): void {
    this.visual.add(model);
  }

  /** Blob shadow lives in world space so it stays on the ground during hops. */
  get shadowObject(): Mesh {
    return this.shadow;
  }

  get speedFraction(): number {
    return Math.min(1, this.velocity.length() / CONFIG.walkSpeed);
  }

  /**
   * @param heading camera-forward tangent; input is interpreted relative to it.
   */
  update(dt: number, axis: MoveAxis, jumpPressed: boolean, heading: Vector3): void {
    const c = CONFIG;

    // --- Desired direction, relative to the camera heading -------------------
    _right.crossVectors(heading, this.up).normalize();
    _wish.set(0, 0, 0).addScaledVector(heading, axis.y).addScaledVector(_right, axis.x);
    projectOnTangent(_wish, this.up);
    const wishLen = _wish.length();
    if (wishLen > 1) _wish.divideScalar(wishLen);
    const moving = wishLen > 0.01;

    // --- Accelerate the tangent velocity toward the target -------------------
    const control = this.grounded ? 1 : c.airControl;
    const rate = (moving ? c.accel : c.decel) * control;
    const target = _axis.copy(_wish).multiplyScalar(c.walkSpeed);
    this.velocity.lerp(target, 1 - Math.exp(-rate * dt));
    projectOnTangent(this.velocity, this.up);

    // --- Turn to face the move direction -------------------------------------
    if (moving) {
      const dir = target.normalize();
      // A direct lerp through a 180° turn passes through zero; nudge sideways.
      if (this.facing.dot(dir) < -0.98) this.facing.addScaledVector(_right, 0.1);
      this.facing.lerp(dir, 1 - Math.exp(-c.turnSpeed * dt));
    }
    projectOnTangent(this.facing, this.up).normalize();

    // --- Move: rotate the surface frame around the planet centre -------------
    this.frameMotion.identity();
    const speed = this.velocity.length();
    if (speed * dt > 1e-6) {
      _axis.crossVectors(this.up, this.velocity).normalize();
      const angle = (speed * dt) / (this.radius + this.altitude);
      this.frameMotion.setFromAxisAngle(_axis, angle);
      this.up.applyQuaternion(this.frameMotion).normalize();
      this.facing.applyQuaternion(this.frameMotion);
      this.velocity.applyQuaternion(this.frameMotion);
    }
    if (this.collider) {
      this.collider(this.up, this.velocity);
      projectOnTangent(this.facing, this.up).normalize();
    }

    // --- Hop: 1D gravity along the surface normal ----------------------------
    if (jumpPressed) this.jumpBuffer = c.jumpBuffer;
    else this.jumpBuffer = Math.max(0, this.jumpBuffer - dt);

    if (this.grounded && this.jumpBuffer > 0) {
      this.verticalSpeed = c.jumpSpeed;
      this.grounded = false;
      this.jumpBuffer = 0;
      this.squash = -0.6; // stretch on take-off
    }
    if (!this.grounded) {
      this.verticalSpeed -= c.gravity * dt;
      this.altitude += this.verticalSpeed * dt;
      if (this.altitude <= 0) {
        this.altitude = 0;
        this.verticalSpeed = 0;
        this.grounded = true;
        this.squash = 1; // squash on landing
      }
    }

    this.updateVisual(dt, speed);
  }

  private updateVisual(dt: number, speed: number): void {
    // Orient: local Y = surface normal, local Z = facing.
    _right.crossVectors(this.up, this.facing);
    _basis.makeBasis(_right, this.up, this.facing);
    this.object.quaternion.setFromRotationMatrix(_basis);
    this.object.position.copy(this.up).multiplyScalar(this.radius + this.altitude);

    // Squash & stretch, decaying back to rest.
    this.squash *= Math.exp(-10 * dt);
    const s = this.squash;
    this.visual.scale.set(1 + 0.2 * s, 1 - 0.3 * s, 1 + 0.2 * s);

    // Little bounce while walking on the ground.
    this.walkPhase += speed * dt * 2.2;
    const bob = this.grounded ? Math.abs(Math.sin(this.walkPhase)) * 0.08 * this.speedFraction : 0;
    this.visual.position.y = bob;

    // Shadow stays on the ground, shrinking as we rise.
    this.shadow.position.copy(this.up).multiplyScalar(this.radius + 0.03);
    this.shadow.quaternion.copy(this.object.quaternion);
    this.shadow.scale.setScalar(1 / (1 + this.altitude * 0.35));
  }
}
