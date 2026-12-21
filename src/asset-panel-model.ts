import { parse } from '../../modeler-v2/src/language/index.js';
import type { SceneManifest, SceneResource, SceneRender } from '../../modeler-v2/src/scene/index.js';
export type AssetKind = SceneResource['kind'];
export function assetOperationError(
  manifest: SceneManifest,
  name: string,
  kind: AssetKind,
  replace?: string,
): string | null {
  if (!name.trim() || name.length > 256) return 'Choose a resource name (1–256 characters)';
  const existing = Object.hasOwn(manifest.resources ?? {}, name)
    ? manifest.resources?.[name]
    : undefined;
  if (replace !== undefined) {
    if (name !== replace) return 'Replacement must preserve resource identity';
    if (!existing || existing.kind !== kind) return 'Replacement resource kind changed';
  } else if (existing)
    return `“${name}” already exists; choose another name or use its Replace button`;
  return null;
}
const quoted = (name: string) => `"${name.replaceAll('\\', '\\\\').replaceAll('"', '\\"')}"`;
export function assetReference(name: string, kind: AssetKind): string {
  return kind === 'font'
    ? `GLYPHS(${quoted(name)}, "Text", .002)`
    : kind === 'image'
      ? `MATERIAL { texture ${quoted(name)} }`
      : kind === 'mesh'
        ? `MESH(${quoted(name)}) { R .8 G .8 B .8 }`
        : kind === 'shader' ? JSON.stringify(name) : JSON.stringify({ resource: name });
}
export function resourceUsage(
  manifest: SceneManifest,
  source: string,
): { parsed: boolean; byName: Record<string, string[]> } {
  const byName: Record<string, string[]> = Object.create(null);
  const add = (name: unknown, reason: string) => {
    if (typeof name === 'string' && name) {
      const list = (byName[name] ??= []);
      if (!list.includes(reason)) list.push(reason);
    }
  };
  const parsed = parse(source);
  function visit(value: unknown): void {
    if (!value || typeof value !== 'object') return;
    if (Array.isArray(value)) {
      for (const item of value) visit(item);
      return;
    }
    const node = value as Record<string, unknown>;
    if (node.kind === 'command' && node.glyphs && typeof node.glyphs === 'object')
      add((node.glyphs as Record<string, unknown>).font, 'Model font');
    if (node.kind === 'command' && typeof node.mesh === 'string') add(node.mesh, 'Model mesh');
    if (node.kind === 'material' && Array.isArray(node.properties))
      for (const property of node.properties)
        if (property.name === 'texture') add(property.text, 'Model texture');
    for (const item of Object.values(node)) visit(item);
  }
  if (parsed.ok) visit(parsed.ast);
  function shaderUsage(render:SceneRender|undefined,scope:string) {
    add(render?.shaders?.webgl2?.vertex,scope+' WebGL2 vertex');
    add(render?.shaders?.webgl2?.fragment,scope+' WebGL2 fragment');
    add(render?.shaders?.webgpu,scope+' WebGPU');
  }
  manifest.audio?.tracks.forEach((track, i) => add(track.resource, `Audio track ${i+1}`));
  shaderUsage(manifest.render,'Scene');
  add(manifest.thumbnail?.resource, 'Gallery thumbnail');
  add(manifest.render?.environment?.resource, 'Active environment');
  for (const [name, preset] of Object.entries(manifest.presets ?? {})) {
    shaderUsage(preset.render,'Preset '+name);
    add(preset.render?.environment?.resource, `Preset ${name}`);
    add(preset.thumbnail?.resource, `Preset ${name} thumbnail`);
  }
  return { parsed: parsed.ok, byName };
}
