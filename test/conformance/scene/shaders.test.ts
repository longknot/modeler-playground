import { expect, it } from 'vitest';
import {
  portableManifest,
  prepareDocument,
  removeResource,
  sourceURI,
} from '../../../src/scene-document';
import { assignShaders, sceneShadersEnabled, selectShader } from '../../../src/scene-shaders';
import { resourceUsage } from '../../../src/asset-panel-model';

it('[RND-R184] round trips bindings and removes only dependent variants', async () => {
  const source = 'startshape S\nrule S { BALL {} }';
  const webgl2 = { vertex: 'v', fragment: 'f' };
  const shader = (uri: string) => ({ kind: 'shader' as const, uri });
  const manifest = assignShaders(
    {
      version: 1,
      source: sourceURI(source),
      resources: { v: shader('vertex.glsl'), f: shader(sourceURI('F')), g: shader(sourceURI('W')) },
      presets: { water: { render: { shaders: { webgl2 } } } },
    },
    'v',
    'f',
    'g',
  );
  expect(() => assignShaders(manifest, 'v', '', 'g')).toThrow();
  expect(resourceUsage(manifest, source).byName.v).toHaveLength(2);
  const saved = await portableManifest(manifest, source, 'https://example.test/', async () =>
    new TextEncoder().encode('V'),
  );
  expect(saved.resources?.v?.uri).toMatch(/^data:/);
  expect((await prepareDocument(saved)).shaders).toEqual({
    webgl2: { vertex: 'V', fragment: 'F' },
    webgpu: 'W',
  });
  const next = removeResource(saved, 'f');
  expect(next.render?.shaders).toEqual({ webgpu: 'g' });
  expect(next.presets?.water?.render?.shaders).toBeUndefined();
  expect(next.resources?.v).toBeDefined();
  expect(assignShaders(next, '', '', '').render?.shaders).toBeUndefined();
});
it('[RND-R185] defaults to assigned scene shaders and selects only compatible variants', () => {
  const webgl2 = { vertex: 'v', fragment: 'f' };
  const variants = { webgl2, webgpu: 'w' };
  expect(sceneShadersEnabled(variants)).toBe(true);
  expect(sceneShadersEnabled(variants, false)).toBe(false);
  expect(sceneShadersEnabled(null, true)).toBe(false);
  expect(selectShader(variants, false, 'webgpu', false).shader).toBeUndefined();
  expect(selectShader(variants, true, 'webgpu', false).shader).toBe('w');
  expect(selectShader(variants, true, 'webgl2', false).shaders).toBe(webgl2);
  for (const fallback of [
    selectShader(variants, true, 'pathtracer', false),
    selectShader({ webgl2 }, true, 'webgpu', false),
    selectShader(variants, true, 'webgl2', true),
  ]) {
    expect(fallback.shader).toBeUndefined();
    expect(fallback.shaders).toBeUndefined();
    expect(fallback.message).toMatch(/Built-in/);
  }
});
