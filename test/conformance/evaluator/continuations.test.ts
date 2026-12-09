import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { createMulberry32 } from '../../../../modeler-v2/src/api/rng.js';
import { evaluate } from '../../../../modeler-v2/src/evaluator/index.js';
import { buildGeometry } from '../../../../modeler-v2/src/geometry/index.js';
import { lowerProgram, parse } from '../../../../modeler-v2/src/language/index.js';

function document(source: string) {
  const p = parse(source);
  if (!p.ok) throw Error(JSON.stringify(p.diagnostics));
  const l = lowerProgram(p.ast, source);
  if (!l.ok) throw Error('lower');
  return l.document;
}

function run(s: string) {
  return evaluate(document(s).scene, { seed: 0, t: 0, rng: createMulberry32() });
}

it('[RND-R095] modular continuation sample builds connected finite geometry', () => {
  const s = readFileSync(
    new URL('../../../public/samples/continuation-track.mdg', import.meta.url),
    'utf8',
  );
  const r = run(s);
  expect(r.ok).toBe(true);
  if (!r.ok) return;
  const g = buildGeometry(r.stream);
  expect(g.ok).toBe(true);
  if (g.ok) {
    expect(g.buffers.positions.length).toBeGreaterThan(100);
    expect(g.buffers.positions.every(Number.isFinite)).toBe(true);
  }
  const segments = r.stream.commands.flatMap((c) => (c.kind === 'segment' ? [c] : []));
  segments.slice(1).forEach((c, i) => expect(c.from.position).toEqual(segments[i]?.to.position));
});
