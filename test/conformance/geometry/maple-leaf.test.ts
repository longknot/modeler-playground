import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { createModeler } from '../../../../modeler-v2/src/index.js';
import {
  stream,
  geometry,
} from '../../../../modeler-v2/test/conformance/geometry/linerule-helpers.js';

const root = new URL('../../../', import.meta.url);

it('[GEO-R034] [RND-R107] fills an ordered symmetric maple boundary with opposite caps and separate veins/stem', () => {
  const source = readFileSync(new URL('public/samples/experimental/maple-leaf.mdg', root), 'utf8');
  expect(readFileSync(new URL('src/sample-library.ts', root), 'utf8')).toContain(
    "'experimental/maple-leaf.mdg'",
  );
  expect(readFileSync(new URL('public/samples/experimental/README.md', root), 'utf8')).toContain(
    'maple-leaf.mdg',
  );
  const isolated = (rule: string) => source.replace('startshape SCENE', `startshape ${rule}`);
  const body = geometry(isolated('LAMINA'));
  const profile = stream(`${isolated('LAMINA')}\nlinerule LEAF_PROFILE`).lineProfile;
  if (!profile) throw Error('Missing leaf profile');
  expect(profile.closed).toBe(true);
  expect(profile.cap).toBe(true);
  const points = profile.points;
  expect(points.length).toBeGreaterThan(40);
  let area = 0;
  for (let i = 0; i < points.length; i++) {
    const a = points[i]?.position;
    const b = points[(i + 1) % points.length]?.position;
    if (!a || !b) throw Error('Missing boundary point');
    area += a[0] * b[1] - b[0] * a[1];
  }
  area = Math.abs(area / 2);
  expect(area).toBeGreaterThan(5);
  const caps = [0, 0];
  const keys = new Set<string>();
  const key = (x: number, y: number, z: number) =>
    [x, y, z].map((v) => Math.round(v * 100000)).join(',');
  const p = body.positions;
  for (let i = 0; i < p.length; i += 4)
    keys.add(key(p[i] as number, p[i + 1] as number, p[i + 2] as number));
  for (let i = 0; i < p.length; i += 4)
    expect(keys.has(key(-(p[i] as number), p[i + 1] as number, p[i + 2] as number))).toBe(true);
  for (let i = 0; i < p.length; i += 12) {
    const z = p[i + 2] as number;
    if (Math.abs(z - (p[i + 6] as number)) > 1e-6 || Math.abs(z - (p[i + 10] as number)) > 1e-6)
      continue;
    const signed =
      ((p[i + 4] as number) - (p[i] as number)) * ((p[i + 9] as number) - (p[i + 1] as number)) -
      ((p[i + 5] as number) - (p[i + 1] as number)) * ((p[i + 8] as number) - (p[i] as number));
    const index = Math.abs(z) < 1e-6 ? 0 : 1;
    caps[index] = (caps[index] as number) + signed / 2;
  }
  expect(caps[0]).toBeCloseTo(-area, 4);
  expect(caps[1]).toBeCloseTo(area, 4);
  const primary = stream(isolated('VEIN_AXIS'))
    .commands.filter((c) => c.kind === 'segment')
    .slice(0, 6);
  expect(primary).toHaveLength(6);
  for (const [i, command] of primary.entries()) {
    if (command.kind !== 'segment') throw Error('Expected segment');
    expect(command.from.position[2]).toBeCloseTo(i * 0.52, 6);
    expect(command.to.position[2]).toBeCloseTo((i + 1) * 0.52, 6);
  }
  const veins = geometry(isolated('VEINS'));
  const stem = geometry(isolated('STEM'));
  expect(veins.positions.length).toBeGreaterThan(100);
  expect(stem.positions.length).toBeGreaterThan(0);
  expect(Math.min(...Array.from(stem.positions).filter((_, i) => i % 4 === 1))).toBeLessThan(-0.5);
  let positions = new Float32Array();
  const view = createModeler({
    backend: {
      resize() {},
      upload(g) {
        positions = g.positions.slice();
        for (const a of [g.positions, g.normals, g.colors])
          expect(a.every(Number.isFinite)).toBe(true);
      },
      render() {},
      isAvailable: () => true,
      capturePixels: async () => new Uint8Array(),
      dispose() {},
    },
  });
  try {
    expect(view.compile(source)).toMatchObject({ ok: true });
    const initial = positions.slice();
    view.seek(1);
    view.seek(0);
    expect(positions).toEqual(initial);
    expect(view.compile(source)).toMatchObject({ ok: true });
    expect(positions).toEqual(initial);
  } finally {
    view.dispose();
  }
});
