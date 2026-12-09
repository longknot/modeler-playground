import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { buildGeometry } from '../../../../modeler-v2/src/geometry/index.js';
import { stream } from '../../../../modeler-v2/test/conformance/geometry/linerule-helpers.js';

it('[ANIM-R031] keeps the explicitly dynamic bundled breathing ring deforming and repeatable', () => {
  const s = readFileSync(
    new URL('../../../public/samples/breathing-ring.mdg', import.meta.url),
    'utf8',
  );
  expect(s).toContain('rule SCENE dynamic');
  const a = buildGeometry(stream(s, 0));
  const b = buildGeometry(stream(s, 2));
  const c = buildGeometry(stream(s, 4));
  if (!a.ok || !b.ok || !c.ok) throw Error('geometry');
  expect(a.buffers.positions).not.toEqual(b.buffers.positions);
  expect(a.buffers.positions).toEqual(c.buffers.positions);
});
