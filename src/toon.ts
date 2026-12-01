import {
  BackSide,
  BufferGeometry,
  Color,
  ColorRepresentation,
  DataTexture,
  Group,
  Mesh,
  MeshToonMaterial,
  NearestFilter,
  RedFormat,
  ShaderMaterial,
} from 'three';
import { withHatching } from './ink';

// Three-band toon ramp, shared by every toon material.
const ramp = new DataTexture(new Uint8Array([90, 175, 255]), 3, 1, RedFormat);
ramp.minFilter = NearestFilter;
ramp.magFilter = NearestFilter;
ramp.generateMipmaps = false;
ramp.needsUpdate = true;

export const INK = '#1a1a1a';

/** Toon-shaded material with pen hatching in its shadow bands. */
export function toon(color: ColorRepresentation): MeshToonMaterial {
  return withHatching(new MeshToonMaterial({ color, gradientMap: ramp }));
}

/** Inverted-hull outline: back faces pushed out along normals, drawn in ink. */
export function outlineMaterial(thickness: number, color: ColorRepresentation = INK): ShaderMaterial {
  return new ShaderMaterial({
    side: BackSide,
    uniforms: {
      thickness: { value: thickness },
      color: { value: new Color(color) },
    },
    vertexShader: /* glsl */ `
      uniform float thickness;
      void main() {
        vec4 p = vec4(position + normal * thickness, 1.0);
        #ifdef USE_INSTANCING
          p = instanceMatrix * p;
        #endif
        gl_Position = projectionMatrix * modelViewMatrix * p;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 color;
      void main() { gl_FragColor = vec4(color, 1.0); }
    `,
  });
}

/** A toon-shaded mesh with an ink outline, returned as one group. */
export function inked(geometry: BufferGeometry, color: ColorRepresentation, thickness = 0.05): Group {
  const g = new Group();
  g.add(new Mesh(geometry, toon(color)));
  g.add(new Mesh(geometry, outlineMaterial(thickness)));
  return g;
}
