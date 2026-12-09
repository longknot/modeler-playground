import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { loadFont } from '../../../../modeler-v2/src/fonts/index.js';
import { createModeler } from '../../../../modeler-v2/src/index.js';

it('[RND-R111] [GEO-R042] renders and repeats the actual font plaque with .02 permissive bevels', () => {
  const root = new URL('../../../public/', import.meta.url);
  const font = loadFont(
    Uint8Array.from(readFileSync(new URL('fonts/open-sans/OpenSans-Bold.ttf', root))).buffer,
  );
  if (!font.ok) throw Error('font');
  // Preserve the SPEC0450 witness while the interactive sample advances to SPEC0470.
  const s = readFileSync(new URL('samples/text-cutout-circle.mdg', root), 'utf8').replace(
    'edgecollapse true',
    'permissive true',
  );
  expect(s).toContain('width .02');
  expect(s).toContain('permissive true');
  let positions = new Float32Array();
  const view = createModeler({
    fonts: { 'local-font': font.font },
    backend: {
      resize() {},
      upload(g) {
        positions = g.positions.slice();
        expect(g.normals.every(Number.isFinite)).toBe(true);
      },
      render() {},
      isAvailable: () => true,
      capturePixels: async () => new Uint8Array(),
      dispose() {},
    },
  });
  try {
    expect(view.compile(s)).toMatchObject({ ok: true });
    const first = Buffer.from(positions.buffer);
    view.seek(1);
    view.seek(0);
    expect(Buffer.from(positions.buffer).equals(first)).toBe(true);
    expect(view.compile(s).ok).toBe(true);
    expect(Buffer.from(positions.buffer).equals(first)).toBe(true);
    expect(view.compile(s.replace('permissive true', 'permissive false')).ok).toBe(false);
  } finally {
    view.dispose();
  }
}, 30000);
