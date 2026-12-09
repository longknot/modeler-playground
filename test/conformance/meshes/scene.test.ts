import { expect, it } from 'vitest';
import type { SceneManifest } from '../../../../modeler-v2/src/scene/index.js';
import { assetReference, resourceUsage } from '../../../src/asset-panel-model.js';
import {
  dataURI,
  portableManifest,
  prepareDocument,
  sourceURI,
} from '../../../src/scene-document.js';

const obj = new TextEncoder().encode('v 0 0 0\nv 1 0 0\nv 0 1 0\nf 1 2 3');

const stl = new TextEncoder().encode(
  'solid T\nfacet normal 0 0 0\nouter loop\nvertex 0 0 0\nvertex 1 0 0\nvertex 0 1 0\nendloop\nendfacet\nendsolid T',
);

it('[MSH-R007] preserves portable mesh formats/bytes and special names with copied references and usage', async () => {
  const name = '__proto__';
  const constructorName: string = 'constructor';
  const source = `startshape S\nrule S {${assetReference(name, 'mesh')}}`;
  const manifest: SceneManifest = {
    version: 1,
    source: sourceURI(source),
    resources: Object.fromEntries([
      [name, { kind: 'mesh', format: 'obj', uri: dataURI(obj) }],
      ['constructor', { kind: 'mesh', format: 'stl', uri: dataURI(stl) }],
    ]),
  };
  expect(resourceUsage(manifest, source).byName[name]).toContain('Model mesh');
  const saved = await portableManifest(manifest, source, 'https://example.test/');
  expect(saved.resources?.[name]?.format).toBe('obj');
  expect(saved.resources?.[constructorName]?.format).toBe('stl');
  const reopened = await prepareDocument(saved);
  expect(reopened.meshes?.[name]?.positions.length).toBe(9);
  expect(reopened.meshes?.[constructorName]?.positions.length).toBe(9);
  expect(saved.resources?.[name]?.uri).toBe(manifest.resources?.[name]?.uri);
});
