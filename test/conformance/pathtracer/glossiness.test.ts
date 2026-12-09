import { readFileSync, readdirSync } from 'node:fs';
import { expect, it } from 'vitest';
import { parse } from '../../../../modeler-v2/src/language/index.js';

it('[RND-R085] preserves valid authored glossiness samples and ideal fixture syntax', () => {
  const folder = new URL('../../../public/samples/', import.meta.url);
  for (const name of readdirSync(folder).filter(
    (n) => n.startsWith('trace-') && n.endsWith('.mdg'),
  )) {
    expect(parse(readFileSync(new URL(name, folder), 'utf8')).ok, name).toBe(true);
  }
});
