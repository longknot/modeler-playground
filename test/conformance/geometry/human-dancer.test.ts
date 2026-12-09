import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { geometry } from '../../../../modeler-v2/test/conformance/geometry/linerule-helpers.js';

const root = new URL('../../../', import.meta.url);

const read = (path: string) => readFileSync(new URL(path, root), 'utf8');

const source = () => read('public/samples/human-dancer.mdg');

it('[GEO-R065] builds a finite proportioned adult with detailed anatomy', () => {
  const text = source();
  for (const part of [
    'PELVIS',
    'SPINE',
    'CHEST',
    'HEAD',
    'EYES',
    'NOSE',
    'MOUTH',
    'HAIR',
    'EARS',
    'HAND',
    'DIGITS',
    'THIGH_L',
    'SHIN_L',
    'FOOT_L',
  ])
    expect(text).toContain(`rule ${part}`);
  const mesh = geometry(text);
  expect(mesh.positions.length).toBeGreaterThan(10000);
  expect(mesh.positions.length / 12).toBeLessThan(100000);
  for (const buffer of [mesh.positions, mesh.normals, mesh.colors])
    expect(buffer.every(Number.isFinite)).toBe(true);
});

it('[GEO-R066] closes deterministically and independently articulates its limbs', () => {
  const text = source();
  const at = (t: number) => geometry(text, t).positions;
  const start = at(0);
  const middle = at(2);
  expect(middle).not.toEqual(start);
  expect(at(4)).not.toEqual(middle);
  expect(at(2)).toEqual(middle);
  const end = at(8);
  expect(end.length).toBe(start.length);
  let error = 0;
  for (let i = 0; i < end.length; i++)
    error = Math.max(error, Math.abs((end[i] ?? 0) - (start[i] ?? 0)));
  expect(error).toBeLessThan(1e-6);
  for (const name of [
    'GROOVE',
    'SPINE_ROLL',
    'HEAD_NOD',
    'SHOULDER_L',
    'ELBOW_L',
    'WRIST_L',
    'HIP_L',
    'KNEE_L',
    'ANKLE_L',
  ]) {
    const isolated = text.replace(/rule (\w+) : (\w+)/g, (all, rule, track) =>
      track === `T_${name}` ? all : `rule ${rule}`,
    );
    expect(geometry(isolated, 0.25).positions, name).not.toEqual(geometry(isolated, 0).positions);
  }
});

it('[GEO-R066] keeps both actual shoe soles on the floor at every authored key', () => {
  const onlyShoes = source()
    .replace(/\bBALL\s*\{[^}]*\}/g, '')
    .replace(/\/\/ mesh (M_\w+) begin[\s\S]*?\/\/ mesh \1 end/g, (all, name) =>
      name === 'M_SHOE' ? all : `rule ${name} {}`,
    );
  for (let t = 0; t <= 8; t += 0.25) {
    const p = geometry(onlyShoes, t).positions;
    expect(p.length).toBeGreaterThan(0);
    for (const offset of [0, p.length / 2]) {
      let min = Number.POSITIVE_INFINITY;
      for (let i = offset + 2; i < offset + p.length / 2; i += 4)
        min = Math.min(min, p[i] ?? Number.POSITIVE_INFINITY);
      expect(Math.abs(min), `sole at ${t}`).toBeLessThan(0.005);
    }
  }
}, 30000);

it('[RND-R145] registers a searchable human dancer with a rendered gallery image', () => {
  expect(read('src/sample-library.ts')).toContain("'human-dancer.mdg'");
  const catalog = JSON.parse(read('public/samples/gallery.json'));
  expect(catalog.entries).toContainEqual({
    sample: 'human-dancer.mdg',
    manifest: './human-dancer.scene.json',
  });
  const m = JSON.parse(read('public/samples/human-dancer.scene.json'));
  expect(m.title).toBe('Human Dancer');
  expect(m.tags).toEqual(expect.arrayContaining(['human', 'dance', 'animation']));
  expect(
    Buffer.from(m.resources[m.thumbnail.resource].uri.split(',')[1], 'base64')
      .subarray(0, 8)
      .toString('hex'),
  ).toBe('89504e470d0a1a0a');
});
