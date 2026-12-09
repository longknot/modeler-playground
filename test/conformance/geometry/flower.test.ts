import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { createModeler } from '../../../../modeler-v2/src/index.js';
import { stream } from '../../../../modeler-v2/test/conformance/geometry/linerule-helpers.js';

const root = new URL('../../../', import.meta.url);

it('[GEO-R035] [RND-R108] assembles capped petal rings, pollen, leaves and an attached continuous stem', () => {
  const source = readFileSync(new URL('public/samples/experimental/flower.mdg', root), 'utf8');
  expect(readFileSync(new URL('src/sample-library.ts', root), 'utf8')).toContain(
    "'experimental/flower.mdg'",
  );
  expect(readFileSync(new URL('public/samples/experimental/README.md', root), 'utf8')).toContain(
    'flower.mdg',
  );
  const evaluated = stream(source);
  const segments = evaluated.commands.filter((c) => c.kind === 'segment');
  const petals = segments.filter((c) => c.profile === 'PETAL_PROFILE');
  const stem = segments.filter((c) => c.profile === 'STEM_PROFILE');
  expect(petals).toHaveLength(24);
  expect(stem).toHaveLength(20);
  expect(segments.filter((c) => c.profile === 'LEAF_PROFILE')).toHaveLength(2);
  for (let i = 1; i < stem.length; i++)
    expect(stem[i]?.from.position).toEqual(stem[i - 1]?.to.position);
  expect(stem[0]?.from.position).toEqual([0, 0, 0]);
  const endpoint = stem.at(-1)?.to.position;
  if (!endpoint) throw Error('Missing stem');
  expect(endpoint[1]).toBeGreaterThan(2.4);
  const balls = evaluated.commands.filter((c) => c.kind === 'ball');
  expect(balls).toHaveLength(21);
  const center = balls.find((c) => Math.abs(c.frame.scale - 0.32) < 1e-8);
  expect(center?.frame.position).toEqual(endpoint);
  const outer = petals.filter((c) => Math.abs(c.from.scale - 1) < 1e-8);
  const inner = petals.filter((c) => Math.abs(c.from.scale - 0.76) < 1e-8);
  expect(outer).toHaveLength(12);
  expect(inner).toHaveLength(12);
  for (const c of petals)
    expect(
      Math.hypot(...c.to.position.map((v, i) => v - (c.from.position[i] as number))),
    ).toBeCloseTo(0.018 * c.from.scale, 6);
  const capProfile = stream(`${source}\nlinerule PETAL_PROFILE`).lineProfile;
  expect(capProfile?.closed).toBe(true);
  expect(capProfile?.cap).toBe(true);
  expect(capProfile?.points.length).toBeGreaterThan(10);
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
    expect(initial.length).toBeGreaterThan(0);
    expect(initial.length / 12).toBeLessThan(100000);
    view.seek(1);
    view.seek(0);
    expect(positions).toEqual(initial);
    expect(view.compile(source)).toMatchObject({ ok: true });
    expect(positions).toEqual(initial);
  } finally {
    view.dispose();
  }
});
