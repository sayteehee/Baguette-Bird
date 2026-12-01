import {
  Camera,
  DepthTexture,
  HalfFloatType,
  Material,
  Mesh,
  OrthographicCamera,
  PerspectiveCamera,
  PlaneGeometry,
  Scene,
  ShaderMaterial,
  Vector2,
  WebGLRenderTarget,
  WebGLRenderer,
} from 'three';
import { CONFIG } from './config';
import { patchShader } from './shaderPatch';

// --- Hatching ------------------------------------------------------------------------
// Toon materials get pen hatching in their shadow bands: one stroke direction in
// the half-shade, cross-hatching in the darkest band. Strokes are planar slices
// in world space, so they stay put as the camera moves, and they fade to a flat
// tone where they'd get finer than a pixel.

export const hatchUniforms = {
  uHatchSpacing: { value: CONFIG.hatchSpacing },
  uHatchStrength: { value: CONFIG.hatchStrength },
  uHatchMid: { value: CONFIG.hatchMid },
  uHatchDark: { value: CONFIG.hatchDark },
};

const HATCH_VERTEX_DECL = /* glsl */ `
#include <common>
varying vec3 vInkWorld;
`;

const HATCH_VERTEX = /* glsl */ `
#include <project_vertex>
vec4 inkWorld = vec4(transformed, 1.0);
#ifdef USE_INSTANCING
  inkWorld = instanceMatrix * inkWorld;
#endif
vInkWorld = (modelMatrix * inkWorld).xyz;
`;

const HATCH_FRAGMENT_DECL = /* glsl */ `
#include <common>
varying vec3 vInkWorld;
uniform float uHatchSpacing;
uniform float uHatchStrength;
uniform float uHatchMid;
uniform float uHatchDark;

// Anti-aliased parallel strokes along coordinate x; fades to average ink when too fine.
float inkStrokes(float x) {
  float f = x / uHatchSpacing;
  float w = fwidth(f);
  float d = abs(fract(f + 0.5) - 0.5);
  float halfWidth = 0.14;
  float line = 1.0 - smoothstep(halfWidth - w, halfWidth + w, d);
  return mix(line, halfWidth * 2.0, smoothstep(0.3, 0.6, w));
}
`;

const HATCH_FRAGMENT = /* glsl */ `
{
  // How lit this fragment is, independent of its texture colour.
  const vec3 LUMA = vec3(0.2126, 0.7152, 0.0722);
  float shade = dot(outgoingLight, LUMA) / max(dot(diffuseColor.rgb, LUMA), 1e-4);
  float mid = 1.0 - smoothstep(uHatchMid - 0.02, uHatchMid + 0.02, shade);
  float dark = 1.0 - smoothstep(uHatchDark - 0.02, uHatchDark + 0.02, shade);
  float a = inkStrokes(dot(vInkWorld, vec3(0.80, 0.48, 0.36)));
  float b = inkStrokes(dot(vInkWorld, vec3(-0.30, 0.75, 0.59)));
  float ink = max(a * mid * 0.6, max(a, b) * dark);
  outgoingLight = mix(outgoingLight, outgoingLight * 0.25, ink * uHatchStrength);
}
#include <opaque_fragment>
`;

/** Add shadow hatching to a toon material. */
export function withHatching<T extends Material>(material: T): T {
  patchShader(material, 'hatch', (shader) => {
    Object.assign(shader.uniforms, hatchUniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', HATCH_VERTEX_DECL)
      .replace('#include <project_vertex>', HATCH_VERTEX);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', HATCH_FRAGMENT_DECL)
      .replace('#include <opaque_fragment>', HATCH_FRAGMENT);
  });
  return material;
}

// --- Ink outline pass ----------------------------------------------------------------
// The world renders into an offscreen target; a full-screen pass then draws ink
// wherever depth jumps (silhouettes and steps), with a slight hand-drawn wobble.

/** Layer for things drawn crisp on top of the ink pass (the bird). */
export const OVERLAY_LAYER = 1;

const EDGE_SHADER = {
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = vec4(position.xy, 0.0, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    #include <packing>
    uniform sampler2D tColor;
    uniform sampler2D tDepth;
    uniform vec2 uTexel;
    uniform float uNear;
    uniform float uFar;
    uniform float uEdgeThreshold;
    uniform float uEdgeStrength;
    uniform float uWobble;
    varying vec2 vUv;

    float viewZ(vec2 uv) {
      return -perspectiveDepthToViewZ(texture2D(tDepth, uv).x, uNear, uFar);
    }
    float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
    float noise(vec2 p) {
      vec2 i = floor(p);
      vec2 f = fract(p);
      vec2 u = f * f * (3.0 - 2.0 * f);
      return mix(mix(hash(i), hash(i + vec2(1, 0)), u.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), u.x), u.y);
    }

    void main() {
      vec4 color = texture2D(tColor, vUv);
      // Wobble the sample position a little so lines look hand-drawn.
      vec2 wob = (vec2(noise(vUv * 9.0), noise(vUv * 9.0 + 17.3)) - 0.5) * uTexel * uWobble;
      vec2 uv = vUv + wob;
      float z = viewZ(uv);
      float zl = viewZ(uv - vec2(uTexel.x, 0.0));
      float zr = viewZ(uv + vec2(uTexel.x, 0.0));
      float zd = viewZ(uv - vec2(0.0, uTexel.y));
      float zu = viewZ(uv + vec2(0.0, uTexel.y));
      // Laplacian of depth, relative to distance: ~0 on smooth surfaces, large at steps.
      float lap = abs(zl + zr + zu + zd - 4.0 * z) / max(z, 1e-3);
      float edge = smoothstep(uEdgeThreshold, uEdgeThreshold * 2.5, lap) * uEdgeStrength;
      // Ink is premultiplied-opaque; the transparent sky stays transparent elsewhere.
      vec3 ink = vec3(0.0103); // #1a1a1a in linear
      gl_FragColor = vec4(mix(color.rgb, ink, edge), max(color.a, edge));
      #include <colorspace_fragment>
    }
  `,
};

export class InkPass {
  private readonly target: WebGLRenderTarget;
  private readonly quadScene = new Scene();
  private readonly quadCamera = new OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private readonly material: ShaderMaterial;
  private readonly size = new Vector2();

  constructor(private readonly renderer: WebGLRenderer) {
    renderer.getDrawingBufferSize(this.size);
    this.target = new WebGLRenderTarget(this.size.x, this.size.y, {
      type: HalfFloatType,
      samples: 4,
      depthTexture: new DepthTexture(this.size.x, this.size.y),
    });
    this.material = new ShaderMaterial({
      ...EDGE_SHADER,
      uniforms: {
        tColor: { value: this.target.texture },
        tDepth: { value: this.target.depthTexture },
        uTexel: { value: new Vector2() },
        uNear: { value: 0.1 },
        uFar: { value: 500 },
        uEdgeThreshold: { value: CONFIG.edgeThreshold },
        uEdgeStrength: { value: CONFIG.edgeStrength },
        uWobble: { value: 1.2 },
      },
      depthTest: false,
      depthWrite: false,
      transparent: true,
    });
    this.quadScene.add(new Mesh(new PlaneGeometry(2, 2), this.material));
    this.setSize();
  }

  /** Call after the renderer is resized. */
  setSize(): void {
    this.renderer.getDrawingBufferSize(this.size);
    this.target.setSize(this.size.x, this.size.y);
    // Sample ~1.4 CSS pixels apart so line weight matches the other ink lines.
    const px = this.renderer.getPixelRatio() * 1.4;
    this.material.uniforms.uTexel.value.set(px / this.size.x, px / this.size.y);
  }

  /** Render the world through the ink pass, then the overlay layer crisp on top. */
  render(scene: Scene, camera: PerspectiveCamera | Camera): void {
    const r = this.renderer;
    const u = this.material.uniforms;
    if (camera instanceof PerspectiveCamera) {
      u.uNear.value = camera.near;
      u.uFar.value = camera.far;
    }
    u.uEdgeThreshold.value = CONFIG.edgeThreshold;
    u.uEdgeStrength.value = CONFIG.edgeStrength;
    hatchUniforms.uHatchSpacing.value = CONFIG.hatchSpacing;
    hatchUniforms.uHatchStrength.value = CONFIG.hatchStrength;
    hatchUniforms.uHatchMid.value = CONFIG.hatchMid;
    hatchUniforms.uHatchDark.value = CONFIG.hatchDark;

    camera.layers.set(0);
    r.setRenderTarget(this.target);
    r.clear();
    r.render(scene, camera);

    r.setRenderTarget(null);
    r.clear();
    r.render(this.quadScene, this.quadCamera);

    // The bird: drawn last and crisp. The see-through cutout already keeps
    // the world from covering him, so he can skip the world's depth.
    r.autoClear = false;
    r.clearDepth();
    camera.layers.set(OVERLAY_LAYER);
    r.render(scene, camera);
    camera.layers.set(0);
    r.autoClear = true;
  }
}
