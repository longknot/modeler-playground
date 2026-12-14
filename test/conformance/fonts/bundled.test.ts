import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { loadFont } from '../../../../modeler-v2/src/fonts/index.js';
import type { GeometryBuffers } from '../../../../modeler-v2/src/geometry/index.js';
import { createModeler } from '../../../../modeler-v2/src/index.js';

it('[RND-R087] bundled Open Sans styles carry license and compile capped text deterministically', () => {
  const base = new URL('../../../public/', import.meta.url);
  const license = readFileSync(new URL('fonts/open-sans/OFL.txt', base), 'utf8');
  expect(license).toContain('SIL OPEN FONT LICENSE');
  expect(license).toContain('Open Sans Project Authors');
  const source = readFileSync(new URL('../../fixtures/public/samples/extruded-text.mdg', import.meta.url), 'utf8');
  const signatures = new Set<string>();
  for (const file of [
    'OpenSans-Regular.ttf',
    'OpenSans-Italic.ttf',
    'OpenSans-Bold.ttf',
    'OpenSans_Condensed-Regular.ttf',
  ]) {
    const bytes = Uint8Array.from(readFileSync(new URL(`fonts/open-sans/${file}`, base)));
    const loaded = loadFont(bytes.buffer);
    expect(loaded.ok).toBe(true);
    if (!loaded.ok) throw Error(file);
    let geometry: GeometryBuffers | undefined;
    const view = createModeler({
      fonts: { 'local-font': loaded.font },
      backend: {
        resize() {},
        upload(g) {
          geometry = g;
        },
        render() {},
        isAvailable() {
          return true;
        },
        capturePixels: async () => new Uint8Array(),
        dispose() {},
      },
    });
    expect(view.compile(source)).toEqual({ ok: true, diagnostics: [] });
    const positions = geometry?.positions.slice();
    expect(positions?.length).toBeGreaterThan(300);
    expect(geometry?.normals.every(Number.isFinite)).toBe(true);
    const zs = Array.from(positions ?? []).filter((_, i) => i % 4 === 2);
    expect(Math.max(...zs) - Math.min(...zs)).toBeGreaterThan(0.2);
    signatures.add(Array.from(positions ?? []).join(','));
    view.seek(0);
    expect(geometry?.positions).toEqual(positions);
    view.dispose();
  }
  expect(signatures.size).toBe(4);
});
