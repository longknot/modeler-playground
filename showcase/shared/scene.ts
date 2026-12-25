import { loadSceneEnvironment, fetchSceneResource, loadScene, parseSceneManifest } from '@modeler/scene';
import type { Params } from '@modeler';
import { loadMaterialImages } from '../../src/texture-assets';
import type { Experience } from '../entries';

export async function loadShowcaseScene(entry: Experience, documentURL: string) {
  const url = new URL('../../samples/' + entry.sample, documentURL);
  const response = await fetch(url);
  if (!response.ok) throw Error(`Scene HTTP ${response.status}`);
  const parsed = parseSceneManifest(await response.text());
  if (!parsed.ok) throw Error(parsed.diagnostics.map((d) => d.message).join(' / '));
  const scene = await loadScene(parsed.value, { baseURL: response.url, load: fetchSceneResource });
  if (!scene.ok) throw Error(scene.diagnostics.map((d) => d.message).join(' / '));
  const { source } = scene.value;
  const images = await loadMaterialImages(parsed.value, source, response.url);
  const environment = await loadSceneEnvironment(parsed.value, {
    baseURL: response.url,
    load: fetchSceneResource,
  });
  if (!environment.ok) throw Error(environment.diagnostics.map((d) => d.message).join(' / '));
  return {
    source,
    images,
    environmentMap: environment.value ?? undefined,
    shadows: parsed.value.render?.shadows,
  };
}

export function readPose(presets: Readonly<Record<string, Params>>, name: string) {
  const pose = presets[name];
  const value = (key: string) => {
    const n = pose?.[key];
    if (typeof n !== 'number' || !Number.isFinite(n))
      throw Error(`Missing camera setting ${key} in preset ${name}`);
    return n;
  };
  return {
    X: value('X'),
    Y: value('Y'),
    Z: value('Z'),
    Heading: value('Heading'),
    Pitch: value('Pitch'),
  };
}
