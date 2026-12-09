import type { EnvironmentMap } from '@modeler/render';
import { fetchSceneResource, loadScene, loadSceneEnvironment, parseSceneManifest } from '@modeler/scene';

export { ENVIRONMENT_DEMOS } from './sample-library';

/** Prepare bundled demo dependencies together; the caller owns acceptance/versioning. */
export async function prepareEnvironmentDemo(url: string): Promise<{
  source: string;
  environment: EnvironmentMap;
  environmentName: string;
}> {
  const response = await fetch(url);
  if (!response.ok) throw Error(`Scene HTTP ${response.status}`);
  const parsed = parseSceneManifest(await response.text());
  if (!parsed.ok) throw Error(parsed.diagnostics.map((d) => `${d.code}: ${d.message}`).join('; '));
  const options = { baseURL: response.url, load: fetchSceneResource };
  const [scene, environment] = await Promise.all([
    loadScene(parsed.value, options), loadSceneEnvironment(parsed.value, options),
  ]);
  if (!scene.ok) throw Error(scene.diagnostics.map((d) => `${d.code}: ${d.message}`).join('; '));
  if (!environment.ok) throw Error(environment.diagnostics.map((d) => `${d.code}: ${d.message}`).join('; '));
  if (!environment.value) throw Error('Demo manifest requires an environment');
  return {
    source: scene.value.source,
    environment: environment.value,
    environmentName: parsed.value.render?.environment?.resource ?? 'Environment',
  };
}
