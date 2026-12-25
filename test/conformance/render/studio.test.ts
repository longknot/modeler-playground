import { expect, it } from 'vitest';
import { portableManifest, prepareDocument, sourceURI } from '../../../src/scene-document';
import { rasterShadows, withShadows } from '../../../src/studio';

it('[RND-R205] keeps automatic and explicit raster choices independent of file names and restores portable shadows', async () => {
  const source = 'startshape S\nrule S { BALL {} }';
  const shadows = {
    mode: 'contact',
    bounds: [0.2, 0, 2],
    casters: 'moving',
    ground: -0.1,
    strength: 0.6,
    resolution: 256,
    softness: 0.3,
  } as const;
  const original = { version: 1, source: sourceURI(source), render: {} } as const;
  const edited = withShadows(original, shadows);
  const saved = await portableManifest(edited, source, 'https://example.test/');
  const loaded = (await prepareDocument(saved)).manifest;
  for (const tech of ['webgl2', 'webgpu']) {
    expect(rasterShadows(loaded, tech, false)).toEqual(shadows);
    expect(rasterShadows(loaded, tech, true)).toBeUndefined();
    expect(rasterShadows(original, tech, false)).toBeUndefined();
    expect(rasterShadows(withShadows(loaded, false), tech, false)).toBeUndefined();
    expect(rasterShadows(withShadows(loaded, { mode: 'pcss' }), tech, false)).toEqual({
      mode: 'pcss',
    });
  }
  expect(rasterShadows(loaded, 'pathtracer', false)).toBeUndefined();
  expect(edited.render?.shadows).toEqual(shadows);
});
