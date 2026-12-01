import { BackSide, Camera, Material, Vector2, Vector3, WebGLRenderer } from 'three';
import { patchShader } from './shaderPatch';

/**
 * See-through cutout: any fragment of the city that sits between the camera
 * and the bird, inside a soft circle around him on screen, is discarded, so
 * walls and roofs never hide the player. Works on any material by patching its
 * fragment shader, and uses only gl_FragCoord, so it covers fat lines too.
 */
const uniforms = {
  uCutCenter: { value: new Vector2() }, // drawing-buffer pixels
  uCutRadius: { value: 0 }, // drawing-buffer pixels
  uCutDepth: { value: 0 }, // window-space depth; nearer fragments get cut
  uCutDepthBack: { value: 0 }, // for inverted-hull outlines: cut back faces a little past the bird
};

const CHUNK = /* glsl */ `
uniform vec2 uCutCenter;
uniform float uCutRadius;
uniform float uCutDepth;
uniform float uCutDepthBack;
void main() {
  // Outline hulls are drawn from their back faces, which sit behind the fill;
  // cut those to a little past the bird so no ink shell is left in the hole.
  #ifdef CUTOUT_BACKFACES
  float cutLimit = uCutDepthBack;
  #else
  float cutLimit = uCutDepth;
  #endif
  if (gl_FragCoord.z < cutLimit) {
    // A clean circle: the ink pass then outlines the hole with a single line,
    // like a vignette in a sketchbook. (A dithered rim turns into ink noise.)
    if (distance(gl_FragCoord.xy, uCutCenter) < uCutRadius) discard;
  }
`;

export function withCutout<T extends Material>(material: T): T {
  // Patching twice would declare the uniforms twice and break the shader.
  if (material.userData.cutout) return material;
  material.userData.cutout = true;
  // Inverted-hull outlines (BackSide). Three flips the winding for these, so
  // gl_FrontFacing can't tell them apart; flag the whole material instead.
  const backFaces = material.side === BackSide;
  patchShader(material, backFaces ? 'cutout-back' : 'cutout', (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.fragmentShader = (backFaces ? '#define CUTOUT_BACKFACES\n' : '') + shader.fragmentShader.replace('void main() {', CHUNK);
  });
  return material;
}

const _p = new Vector3();
const _near = new Vector3();
const _far = new Vector3();
const _size = new Vector2();

/** Call once per frame with the point to keep visible (the bird's middle). */
export function updateCutout(renderer: WebGLRenderer, camera: Camera, target: Vector3, radiusFraction: number): void {
  renderer.getDrawingBufferSize(_size);
  _p.copy(target).project(camera);
  uniforms.uCutCenter.value.set((_p.x * 0.5 + 0.5) * _size.x, (_p.y * 0.5 + 0.5) * _size.y);
  uniforms.uCutRadius.value = radiusFraction * _size.y;

  // Only cut what is clearly in front of the bird: compare against a point
  // pulled 1.5 units from him toward the camera.
  _near.copy(camera.position).sub(target).setLength(1.5).add(target).project(camera);
  // Behind the camera (or off-screen depth): disable.
  uniforms.uCutDepth.value = _p.z > 1 ? 0 : _near.z * 0.5 + 0.5;
  // Outline shells of things straddling the bird (a tree beside him) reach behind him.
  _far.copy(target).sub(camera.position).setLength(2.5).add(target).project(camera);
  uniforms.uCutDepthBack.value = _p.z > 1 ? 0 : Math.min(1, _far.z * 0.5 + 0.5);
}
