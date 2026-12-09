import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { geometry } from '../../../../modeler-v2/test/conformance/geometry/linerule-helpers.js';

it('[RND-R109] exposes the three-disc comparison sample with finite output', () => {
  const root = new URL('../../../', import.meta.url);
  const s = readFileSync(new URL('public/samples/experimental/beveled-disc.mdg', root), 'utf8');
  expect(geometry(s).positions.length).toBeGreaterThan(0);
  expect(readFileSync(new URL('src/sample-library.ts', root), 'utf8')).toContain(
    "'experimental/beveled-disc.mdg'",
  );
  expect(readFileSync(new URL('public/samples/experimental/README.md', root), 'utf8')).toContain(
    'beveled-disc.mdg',
  );
});
