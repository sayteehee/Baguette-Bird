import type { Material, WebGLProgramParametersWithUniforms } from 'three';

/**
 * Add a shader patch to a material without clobbering earlier ones, so effects
 * (cutout, hatching, ...) can stack. `key` must be unique per patch variant so
 * three compiles a separate program for it.
 */
export function patchShader(
  material: Material,
  key: string,
  patch: (shader: WebGLProgramParametersWithUniforms) => void,
): void {
  const prev = material.onBeforeCompile;
  const prevKey = material.customProgramCacheKey;
  material.onBeforeCompile = (shader, renderer) => {
    prev.call(material, shader, renderer);
    patch(shader);
  };
  material.customProgramCacheKey = () => `${prevKey.call(material)}|${key}`;
}
