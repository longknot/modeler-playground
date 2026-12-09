import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { geometry } from '../../../../modeler-v2/test/conformance/geometry/linerule-helpers.js';

const root = new URL('../../../', import.meta.url);

const read = (path: string) => readFileSync(new URL(path, root), 'utf8');

const source = () => read('public/samples/christmas-tree.mdg');

it('[GEO-R063] builds finite Christmas character geometry with authored anatomy', () => {
  const text = source();
  for (const part of [
    'LOWER_TIER',
    'MIDDLE_TIER',
    'TOP_TIER',
    'TRUNK',
    'STAR',
    'ORNAMENT',
    'EYE',
    'SMILE',
    'LEFT_ARM',
    'RIGHT_ARM',
    'HAND',
    'FINGER',
  ])
    expect(text).toContain(`rule ${part}`);
  const mesh = geometry(text);
  expect(mesh.positions.length).toBeGreaterThan(1000);
  expect(mesh.positions.length).toBeLessThan(1000000);
  for (const buffer of [mesh.positions, mesh.normals, mesh.colors])
    expect(buffer.every(Number.isFinite)).toBe(true);
});

it('[GEO-R064] sways and waves deterministically and closes at eight seconds', () => {
  const text = source();
  const at = (t: number) => Array.from(geometry(text, t).positions);
  const initial = at(0);
  const moving = at(2);
  expect(moving).not.toEqual(initial);
  expect(at(4)).not.toEqual(moving);
  expect(at(2)).toEqual(moving);
  expect(at(8)).toEqual(initial);
  const steady = text.replace('rule TREE : SWAY', 'rule TREE');
  expect(geometry(steady, 2).positions).not.toEqual(geometry(steady, 0).positions);
});

it('[RND-R144] registers direct loading and a searchable rendered gallery card', () => {
  expect(read('src/sample-library.ts')).toContain("'christmas-tree.mdg'");
  const catalog = JSON.parse(read('public/samples/gallery.json'));
  expect(catalog.entries).toContainEqual({
    sample: 'christmas-tree.mdg',
    manifest: './christmas-tree.scene.json',
  });
  const manifest = JSON.parse(read('public/samples/christmas-tree.scene.json'));
  expect(manifest.title).toBe('Happy Christmas Tree');
  expect(manifest.source).toBe('./christmas-tree.mdg');
  expect(manifest.tags).toEqual(expect.arrayContaining(['christmas', 'animation']));
  const uri = manifest.resources[manifest.thumbnail.resource].uri;
  expect(Buffer.from(uri.split(',')[1], 'base64').subarray(0, 8).toString('hex')).toBe(
    '89504e470d0a1a0a',
  );
});
