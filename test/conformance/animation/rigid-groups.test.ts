import { readFileSync } from 'node:fs';
import { afterEach, expect, it, vi } from 'vitest';

const RIGID = readFileSync(
  new URL('../../../../modeler-v2/test/fixtures/models/anim-rigid-groups.mdg', import.meta.url),
  'utf8',
);

afterEach(() => vi.restoreAllMocks());

it('[ANIM-R040] packages the exact rotating fixture as the public rigid-motion sample', () => {
  const sample = readFileSync(
    new URL('../../../public/samples/rigid-motion.mdg', import.meta.url),
    'utf8',
  );
  expect(sample).toBe(RIGID);
  expect(
    readFileSync(new URL('../../../src/sample-library.ts', import.meta.url), 'utf8'),
  ).toContain("'rigid-motion.mdg'");
});
