import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { loadFont } from '../../../../modeler-v2/src/fonts/index.js';
import { createModeler } from '../../../../modeler-v2/src/index.js';

function capArea(p: Float32Array, z: number) {
  let area = 0;
  for (let i = 0; i < p.length; i += 12)
    if ([i + 2, i + 6, i + 10].every((j) => Math.abs((p[j] ?? 0) - z) < 1e-6))
      area +=
        Math.abs(
          ((p[i + 4] ?? 0) - (p[i] ?? 0)) * ((p[i + 9] ?? 0) - (p[i + 1] ?? 0)) -
            ((p[i + 5] ?? 0) - (p[i + 1] ?? 0)) * ((p[i + 8] ?? 0) - (p[i] ?? 0)),
        ) / 2;
  return area;
}

it('[RND-R110] [GEO-R040] preserves the strict bundled-font beveled plaque contract', () => {
  const base = new URL('../../../public/', import.meta.url);
  const loaded = loadFont(
    Uint8Array.from(readFileSync(new URL('fonts/open-sans/OpenSans-Bold.ttf', base))).buffer,
  );
  if (!loaded.ok) throw Error('font');
  // Keep SPEC0440 strict witnesses on identical outlines; SPEC0450 tests the actual permissive scene.
  const s = readFileSync(new URL('samples/text-cutout-circle.mdg', base), 'utf8')
    .replace('width .02', 'width .001')
    .replace('permissive true', 'permissive false')
    .replace(/miterlimit\s+[\d.]+/g, '')
    .replace('edgecollapse true', '');
  expect(s).toContain('BEVEL');
  let positions = new Float32Array();
  const view = createModeler({
    fonts: { 'local-font': loaded.font },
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
    const result = view.compile(s);
    expect(result).toMatchObject({ ok: true });
    expect(view.compile(s.replace(/width \.001/g, 'width .02'))).toMatchObject({
      ok: false,
      diagnostics: [expect.objectContaining({ code: 'GEO-E005' })],
    });
    expect(view.compile(s).ok).toBe(true);
    const first = Buffer.from(positions.buffer.slice(0));
    view.seek(1);
    view.seek(0);
    expect(Buffer.from(positions.buffer).equals(first)).toBe(true);
    expect(view.compile(s).ok).toBe(true);
    expect(Buffer.from(positions.buffer).equals(first)).toBe(true);
    const capContains = (x: number, y: number) => {
      for (let i = 0; i < positions.length; i += 12) {
        if (![i + 2, i + 6, i + 10].every((j) => Math.abs((positions[j] ?? 0) - 0.14) < 1e-6))
          continue;
        const a = [positions[i] ?? 0, positions[i + 1] ?? 0];
        const b = [positions[i + 4] ?? 0, positions[i + 5] ?? 0];
        const c = [positions[i + 8] ?? 0, positions[i + 9] ?? 0];
        const orient = (u: readonly number[], v: readonly number[], px: number, py: number) =>
          ((v[0] ?? 0) - (u[0] ?? 0)) * (py - (u[1] ?? 0)) -
          ((v[1] ?? 0) - (u[1] ?? 0)) * (px - (u[0] ?? 0));
        const signs = [orient(a, b, x, y), orient(b, c, x, y), orient(c, a, x, y)];
        if (signs.every((v) => v >= -1e-9) || signs.every((v) => v <= 1e-9)) return true;
      }
      return false;
    };
    const outlines = loaded.font.outline('MODEL', 0.002);
    let counters = 0;
    for (const ring of outlines) {
      let twiceArea = 0;
      let cx = 0;
      let cy = 0;
      for (let i = 0; i < ring.length; i++) {
        const a = ring[i];
        const b = ring[(i + 1) % ring.length];
        if (!a || !b) throw Error('glyph');
        const cross = a[0] * b[1] - b[0] * a[1];
        twiceArea += cross;
        cx += (a[0] + b[0]) * cross;
        cy += (a[1] + b[1]) * cross;
      }
      if (twiceArea > 0) {
        expect(
          capContains((cx / (3 * twiceArea)) * 0.8 - 1.49, (cy / (3 * twiceArea)) * 0.8 - 0.29),
        ).toBe(true);
        counters++;
      }
    }
    expect(counters).toBe(2);
    for (const index of [1, 3]) {
      const ring = outlines[index];
      if (!ring) throw Error('glyph');
      const left = Math.min(...ring.map((p) => p[0])) * 0.8 - 1.49;
      expect(capContains(left + 0.025, 0)).toBe(false);
    }
    const beveledArea = capArea(positions, 0.14);
    expect(beveledArea).toBeGreaterThan(5);
    expect(view.compile(s.replace(/BEVEL\s*\{[^}]*\}/, '')).ok).toBe(true);
    expect(beveledArea).toBeLessThan(capArea(positions, 0.14));
  } finally {
    view.dispose();
  }
}, 30000);
