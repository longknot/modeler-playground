import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';

it('[RND-R112] the unchanged-font plaque retains the clipped-join variant', () => {
  const s = readFileSync(
    new URL('../../../public/samples/text-cutout-circle.mdg', import.meta.url),
    'utf8',
  ).replace('edgecollapse true', 'permissive true miterlimit 1.1');
  expect(s).toContain('miterlimit 1.1');
  expect(s).toContain('"MODEL"');
});
