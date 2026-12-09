import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { loadFont } from '../../../../modeler-v2/src/fonts/index.js';
import type { GeometryBuffers } from '../../../../modeler-v2/src/geometry/index.js';
import { createModeler } from '../../../../modeler-v2/src/index.js';

it('[RND-R087] circle text cutout has open letter strokes, filled counters and outward walls', () => {
  const base = new URL('../../../public/', import.meta.url);
  const bytes = Uint8Array.from(readFileSync(new URL('fonts/open-sans/OpenSans-Bold.ttf', base)));
  const loaded = loadFont(bytes.buffer);
  if (!loaded.ok) throw Error('Font failed');
  // Preserve the original sharp-cap area/volume contract; SPEC0440 tests the upgraded sample.
  const source = readFileSync(new URL('samples/text-cutout-circle.mdg', base), 'utf8').replace(
    /BEVEL\s*\{[^}]*\}/,
    '',
  );
  let mesh: GeometryBuffers | undefined;
  const view = createModeler({
    fonts: { 'local-font': loaded.font },
    backend: {
      resize() {},
      upload(g) {
        mesh = g;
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
  if (!mesh) throw Error('No geometry');
  const positions = mesh.positions.slice();
  const normals = mesh.normals;
  const rings = loaded.font.outline('MODEL', 0.002);
  const ringArea = (ring: readonly (readonly [number, number])[]) =>
    ring.reduce((sum, a, i) => {
      const b = ring[(i + 1) % ring.length];
      return sum + (b ? a[0] * b[1] - b[0] * a[1] : 0);
    }, 0) / 2;
  const textArea = Math.abs(rings.reduce((sum, ring) => sum + ringArea(ring), 0)) * 0.8 ** 2;
  const circleArea = (128 * 2 ** 2 * Math.sin((2 * Math.PI) / 128)) / 2;
  const expectedArea = circleArea - textArea;
  let capArea = 0;
  let volume = 0;
  let cavityVertices = 0;
  for (let i = 0; i < positions.length; i += 12) {
    const ax = positions[i] ?? 0;
    const ay = positions[i + 1] ?? 0;
    const az = positions[i + 2] ?? 0;
    const bx = positions[i + 4] ?? 0;
    const by = positions[i + 5] ?? 0;
    const bz = positions[i + 6] ?? 0;
    const cx = positions[i + 8] ?? 0;
    const cy = positions[i + 9] ?? 0;
    const cz = positions[i + 10] ?? 0;
    if (Math.abs(az - bz) < 1e-7 && Math.abs(az - cz) < 1e-7) {
      capArea += Math.abs((bx - ax) * (cy - ay) - (by - ay) * (cx - ax)) / 2;
    }
    volume += (ax * (by * cz - bz * cy) + ay * (bz * cx - bx * cz) + az * (bx * cy - by * cx)) / 6;
    for (let j = 0; j < 3; j++) {
      const p = i + j * 4;
      const n = (i / 4) * 3 + j * 3;
      const x = positions[p] ?? 0;
      const y = positions[p + 1] ?? 0;
      const nx = normals[n] ?? 0;
      const ny = normals[n + 1] ?? 0;
      const nz = normals[n + 2] ?? 0;
      expect(Number.isFinite(nx + ny + nz)).toBe(true);
      if (Math.abs(nz) < 0.5) {
        if (Math.hypot(x, y) > 1.99) expect(x * nx + y * ny).toBeGreaterThan(0);
        else cavityVertices++;
      }
    }
  }
  expect(cavityVertices).toBeGreaterThan(100);
  expect(capArea / 2).toBeCloseTo(expectedArea, 5);
  // Signed volume catches inverted cavity walls even when the caps look right.
  expect(volume).toBeCloseTo(expectedArea * 0.28, 5);
  view.seek(0);
  expect(mesh.positions).toEqual(positions);
  view.dispose();
});
