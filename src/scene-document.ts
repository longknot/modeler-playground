import {detachShader} from './scene-shaders';
import {loadMaterialImages} from './texture-assets';
import { fetchSceneResource, loadScene, loadSceneEnvironment, loadSceneShaders, loadSceneResource, parseSceneManifest, type SceneAudioTrack, type SceneManifest, type SceneResourceLoader, type SceneResource } from '../../modeler-v2/src/scene/index.js';
export const SCENE_LIMIT = 64 * 1024 * 1024;
export function dataURI(bytes: Uint8Array, mime = 'application/octet-stream'): string {
  let binary = '';
  for (let i=0;i<bytes.length;i+=8192) binary += String.fromCharCode(...bytes.subarray(i,i+8192));
  return `data:${mime};base64,${btoa(binary)}`;
}
export function sourceURI(source: string): string { return dataURI(new TextEncoder().encode(source),'text/plain;charset=utf-8'); }
export function serializeScene(manifest: SceneManifest, limit=SCENE_LIMIT): string {
 const json=JSON.stringify(manifest);if(new TextEncoder().encode(json).length>limit)throw Error('Scene JSON exceeds byte limit');return json;
}
export function checkedManifest(manifest: SceneManifest): SceneManifest {
  const json=serializeScene(manifest);
  const result=parseSceneManifest(json);if(!result.ok)throw Error(result.diagnostics[0]?.message);return result.value;
}
export async function prepareDocument(manifest: SceneManifest, baseURL?: string) {
  const accepted=checkedManifest(manifest);
  const options={...(baseURL ? {baseURL}:{}),load:fetchSceneResource};
  const [scene,environment,shaders]=await Promise.all([loadScene(accepted,options),loadSceneEnvironment(accepted,options),loadSceneShaders(accepted,options)]);
  if(!scene.ok)throw Error(scene.diagnostics[0]?.message);
  if(!environment.ok)throw Error(environment.diagnostics[0]?.message);
  if(!shaders.ok)throw Error(shaders.diagnostics[0]?.message);
  const images=await loadMaterialImages(accepted,scene.value.source,baseURL);
  return {...scene.value,environment:environment.value,shaders:shaders.value,images};
}
export async function portableManifest(manifest: SceneManifest, source: string, baseURL: string, load: SceneResourceLoader=fetchSceneResource): Promise<SceneManifest> {
  if(new TextEncoder().encode(source).length>16*1024*1024)throw Error('Source exceeds 16MiB');
  const next=structuredClone(checkedManifest({...manifest,source:sourceURI(source)}));
  const resources: Record<string, SceneResource>=Object.create(null);
  for(const [name,resource] of Object.entries(next.resources??{})){
    const bytes=await loadSceneResource(next,name,{baseURL,load});if(!bytes.ok)throw Error(bytes.diagnostics[0]?.message);
    resources[name]={...resource,uri:dataURI(bytes.value)};
  }
  const saved=checkedManifest({...next,resources});
  await prepareDocument(saved);
  return saved;
}
export function withTracks(manifest: SceneManifest, tracks: readonly SceneAudioTrack[]): SceneManifest {
  const { audio: _old, ...rest } = manifest;
  return tracks.length ? { ...rest, audio: { tracks } } : rest;
}
export function removeResource(manifest: SceneManifest, name: string): SceneManifest {
  const next=structuredClone(manifest);const resources={...next.resources};delete resources[name];
  const result: SceneManifest={...next,resources};
  if(result.thumbnail?.resource===name)delete (result as {thumbnail?:unknown}).thumbnail;
  if(result.render?.environment?.resource===name)delete (result.render as {environment?:unknown}).environment;
  detachShader(result.render,name);
  for(const preset of Object.values(result.presets??{}))detachShader(preset.render,name);
  return checkedManifest(withTracks(result, result.audio?.tracks.filter(t => t.resource !== name) ?? []));
}
