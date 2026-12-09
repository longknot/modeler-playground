import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { geometry } from '../../../../modeler-v2/test/conformance/geometry/linerule-helpers.js';

const root = new URL('../../../', import.meta.url);

const read = (path: string) => readFileSync(new URL(path, root), 'utf8');

const source = () => read('public/samples/skirt-dancer.mdg');

it('[GEO-R067] authors the requested outfit, face, hands and tied purple tassel', () => {
  const text = source();
  for (const name of [
    'SKIRT',
    'TROUSERS',
    'TSHIRT',
    'HAIR',
    'TASSEL',
    'EYES',
    'MOUTH',
    'HAND',
    'DIGITS',
  ])
    expect(text).toContain(`rule ${name}`);
  for (const color of ['R 1 G .16 B .48', 'R 1 G .35 B .04', 'R 1 G .8 B .09', 'R .42 G .09 B .7'])
    expect(text).toContain(color);
});

it('[GEO-R068] reduces actual vertices by at least 60 percent at every comparison pose', () => {
  const text = source();
  const previous = JSON.parse(read('test/fixtures/reference/human-dancer-vertices.json')) as {
    sourceCommit: string;
    sourceSHA256: string;
    samples: { time: number; vertices: number }[];
  };
  expect(previous.sourceCommit).toBe('68932234218119d894afe64be22d81db44d30312');
  expect(previous.sourceSHA256).toBe('78e80e0b4cb064b3fd6214b3b69ed8f4fef8b94a194c3a01abdb6c4fd7bc17a1');
  expect(previous.samples.map(sample => sample.time)).toEqual([0, .5, 2, 4, 6, 8]);
  for (const { time: t, vertices: baseline } of previous.samples) {
    expect(baseline).toBe(29688);
    const mesh = geometry(text, t);
    const vertices = mesh.positions.length / 4;
    expect(vertices).toBeGreaterThan(0);
    expect(vertices).toBeLessThanOrEqual(6000);
    expect(vertices).toBeLessThanOrEqual(0.4 * baseline);
    for (const buffer of [mesh.positions, mesh.normals, mesh.colors])
      expect(buffer.every(Number.isFinite)).toBe(true);
  }
  expect(text).toContain('LINETO(LIMB_PROFILE)');
});

it('[GEO-R069] dances with independent tassel and joint motion and a deterministic closed loop', () => {
  const text = source();
  const at = (t: number) => geometry(text, t).positions;
  const start = at(0);
  const middle = at(0.5);
  expect(middle).not.toEqual(start);
  expect(at(0.5)).toEqual(middle);
  expect(at(2)).not.toEqual(middle);
  const end = at(8);
  expect(end.length).toBe(start.length);
  let error = 0;
  for (let i = 0; i < end.length; i++)
    error = Math.max(error, Math.abs((end[i] ?? 0) - (start[i] ?? 0)));
  expect(error).toBeLessThan(1e-6);
  for (const name of [
    'GROOVE',
    'TORSO',
    'LOOK',
    'ARM_L',
    'ARM_R',
    'ELBOW_L',
    'ELBOW_R',
    'HIP_L',
    'HIP_R',
    'KNEE_L',
    'KNEE_R',
    'PONY',
    'FRINGE',
  ]) {
    const isolated = text.replace(/rule (\w+) : (\w+)/g, (all, rule, track) =>
      track === `T_${name}` ? all : `rule ${rule}`,
    );
    expect(geometry(isolated, 0.25).positions, name).not.toEqual(geometry(isolated, 0).positions);
  }
});

it('[GEO-R069] keeps actual shoe soles on the floor at every quarter-second key', () => {
  const text = source().replace(/\/\/ mesh (M_\w+) begin[\s\S]*?\/\/ mesh \1 end/g, (all, name) =>
    name === 'M_SHOE' ? all : `rule ${name} {}`,
  );
  for (let t = 0; t <= 8; t += 0.25) {
    const p = geometry(text, t).positions;
    expect(p.length).toBeGreaterThan(0);
    for (const offset of [0, p.length / 2]) {
      let min = Number.POSITIVE_INFINITY;
      for (let i = offset + 2; i < offset + p.length / 2; i += 4)
        min = Math.min(min, p[i] ?? Number.POSITIVE_INFINITY);
      expect(Math.abs(min), `sole at ${t}`).toBeLessThan(0.005);
    }
  }
});

it('[RND-R146] registers a rendered searchable gallery card with current provenance', () => {
  expect(read('src/sample-library.ts')).toContain("'skirt-dancer.mdg'");
  const catalog = JSON.parse(read('public/samples/gallery.json'));
  expect(catalog.entries).toContainEqual({
    sample: 'skirt-dancer.mdg',
    manifest: './skirt-dancer.scene.json',
  });
  const m = JSON.parse(read('public/samples/skirt-dancer.scene.json'));
  expect(m.title).toBe('Skirt Dancer');
  expect(m.tags).toEqual(expect.arrayContaining(['girl', 'skirt', 'dance', 'animation']));
  expect(
    Buffer.from(m.resources[m.thumbnail.resource].uri.split(',')[1], 'base64')
      .subarray(0, 8)
      .toString('hex'),
  ).toBe('89504e470d0a1a0a');
  const provenance = JSON.parse(read('public/samples/gallery-provenance.json'));
  expect(provenance.entries['skirt-dancer.mdg'].sourceSHA256).toBe(
    createHash('sha256').update(source()).digest('hex'),
  );
});
