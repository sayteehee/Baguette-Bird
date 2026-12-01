import { Group, Object3D, SphereGeometry, Vector3 } from 'three';
import { inked } from './toon';

const UP = new Vector3(0, 1, 0);

/** Stand an object on the sphere surface at unit direction `dir`. */
export function placeOnSurface(obj: Object3D, dir: Vector3, radius: number, lift = 0): void {
  const n = dir.clone().normalize();
  obj.position.copy(n).multiplyScalar(radius + lift);
  obj.quaternion.setFromUnitVectors(UP, n);
}

/** The planet itself: a paved sphere with an ink silhouette. The city sits on top. */
export class Planet {
  readonly group = new Group();

  constructor(readonly radius: number) {
    this.group.add(inked(new SphereGeometry(radius, 128, 96), '#c9c0ae', 0.12));
  }
}
