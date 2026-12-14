import type { GeometryBuffers } from '../../modeler-v2/src/geometry/index.js';
import { createModeler } from '../../modeler-v2/src/index.js';
import {
  decodeRadianceHDR,
  loadScene,
  loadSceneEnvironment,
  loadSceneResource,
  parseSceneManifest,
  type SceneResourceLoader,
} from '../../modeler-v2/src/scene/index.js';

/** Live-gallery smoke: validates resources and compilation without prescribing artwork. */
export async function compileSample(sample: string, url: URL, load: SceneResourceLoader): Promise<void> {
  try {
    const parsed = parseSceneManifest(new TextDecoder().decode(await load(url.href)));
    if (!parsed.ok) throw Error(JSON.stringify(parsed.diagnostics));
    const options = { baseURL: url.href, load };
    const prepared = await loadScene(parsed.value, options);
    if (!prepared.ok) throw Error(JSON.stringify(prepared.diagnostics));
    for (const [name, resource] of Object.entries(parsed.value.resources ?? {})) {
      const loaded = await loadSceneResource(parsed.value, name, options);
      if (!loaded.ok) throw Error(JSON.stringify(loaded.diagnostics));
      if (!loaded.value.length) throw Error(`${name}: empty resource`);
      if (resource.kind === 'environment') {
        const decoded = decodeRadianceHDR(loaded.value);
        if (!decoded.ok) throw Error(`${name}: ${JSON.stringify(decoded.diagnostics)}`);
      }
    }
    const environment = await loadSceneEnvironment(parsed.value, options);
    if (!environment.ok) throw Error(JSON.stringify(environment.diagnostics));
    let uploaded: readonly GeometryBuffers[] = [];
    const view = createModeler({
      fonts: prepared.value.fonts,
      meshes: prepared.value.meshes,
      backend: {
        getCapabilities: () => ({
          contractVersion: 1,
          technology: 'custom',
          mode: 'custom',
          maxBones: 65536,
          supportedMaterialModels: ['surface-v1'],
          supportedMaterialTextures: true,
          supportedFeatures: [],
          enabledFeatures: [],
        }),
        resize() {},
        upload(geometry) { uploaded = [geometry]; },
        uploadParts(parts) { uploaded = parts; },
        render() {},
        isAvailable: () => true,
        capturePixels: async () => new Uint8Array(),
        dispose() {},
      },
    });
    try {
      const compiled = view.compile(prepared.value.source);
      if (!compiled.ok) throw Error(JSON.stringify(compiled.diagnostics));
      let nonempty = false;
      for (const geometry of uploaded) {
        for (const [name, values] of Object.entries({
          positions: geometry.positions, normals: geometry.normals,
          colors: geometry.colors, weights: geometry.weights,
        })) if (!values.every(Number.isFinite)) throw Error(`nonfinite ${name}`);
        for (const primitive of geometry.primitives ?? []) {
          if (!primitive.center.every(Number.isFinite) || !Number.isFinite(primitive.radius))
            throw Error('nonfinite primitive');
        }
        nonempty ||= geometry.positions.length > 0 || Boolean(geometry.primitives?.length);
      }
      if (!nonempty) throw Error('empty geometry');
    } finally { view.dispose(); }
  } catch (error) {
    throw Error(`${sample}: ${error instanceof Error ? error.message : String(error)}`, { cause: error });
  }
}
