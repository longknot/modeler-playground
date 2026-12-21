import type { SceneManifest, SceneRender, SceneShaders } from '../../modeler-v2/src/scene/index.js';

export function assignShaders(
  manifest: SceneManifest,
  vertex: string,
  fragment: string,
  webgpu: string,
): SceneManifest {
  if (Boolean(vertex) !== Boolean(fragment))
    throw Error('Select both WebGL2 stages or clear both.');
  const render = { ...manifest.render };
  if (!vertex && !webgpu) delete render.shaders;
  else
    render.shaders = {
      ...(vertex ? { webgl2: { vertex, fragment } } : {}),
      ...(webgpu ? { webgpu } : {}),
    };
  return { ...manifest, render };
}

// Only called on a private structured clone of the document.
export function detachShader(
  render: { shaders?: SceneRender['shaders'] } | undefined,
  name: string,
): void {
  if (!render?.shaders) return;
  const bindings = { ...render.shaders };
  if (bindings.webgl2?.vertex === name || bindings.webgl2?.fragment === name)
    delete bindings.webgl2;
  if (bindings.webgpu === name) delete bindings.webgpu;
  if (bindings.webgl2 || bindings.webgpu) render.shaders = bindings;
  else delete render.shaders;
}

export function sceneShadersEnabled(group: SceneShaders | null, preference = true): boolean {
  return group !== null && preference;
}

export function selectShader(
  group: SceneShaders | null,
  enabled: boolean,
  backend: string,
  mapped: boolean,
): { message: string; shader?: string; shaders?: SceneShaders['webgl2'] } {
  if (!group || !enabled) return { message: '' };
  if (backend === 'pathtracer')
    return { message: 'Built-in shading · Scene shaders require a raster backend.' };
  if (mapped)
    return { message: 'Built-in shading · Material images and environment maps require it.' };
  if (backend === 'webgpu' && group.webgpu) return { message: 'Custom WGSL', shader: group.webgpu };
  if (backend === 'webgl2' && group.webgl2)
    return { message: 'Custom GLSL', shaders: group.webgl2 };
  return { message: 'Built-in shading · No shader assigned for this backend.' };
}
