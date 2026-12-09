import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { createModeler } from '../../../../modeler-v2/src/index.js';
import { fakeBackend } from '../../../../modeler-v2/test/conformance/api/helpers.js';

function required<T>(value: T | undefined): T {
  if (value === undefined) throw Error('Missing witness value');
  return value;
}

const fingerprint = (data: Float32Array) =>
  createHash('sha256')
    .update(new Uint8Array(data.buffer, data.byteOffset, data.byteLength))
    .digest('hex');

it('[RND-R070] [RND-R073] spike tendrils mirror sample keeps green diffuse growth and two mirror panels', () => {
  const source = readFileSync(
    new URL('../../../public/samples/pathtracer/trace-tendrils-mirrors.mdg', import.meta.url),
    'utf8',
  );
  const fake = fakeBackend();
  const model = createModeler({
    backend: {
      ...fake,
      getCapabilities: () => ({
        contractVersion: 1,
        technology: 'custom',
        mode: 'path-traced',
        supportedFeatures: [],
        enabledFeatures: [],
        supportedMaterialModels: ['surface-v1'],
      }),
    },
  });
  try {
    expect(model.compile(source)).toEqual({ ok: true, diagnostics: [] });
    const original = required(fake.state.uploads.at(-1));
    const materials = required(original.materials);
    const ids = required(original.materialIds);
    const branch = (m: (typeof materials)[number]) =>
      Math.abs(m.baseColor[1] - 0.7) < 1e-6 && Math.abs(m.baseColor[2] - 0.2) < 1e-6;
    const branchIds = Array.from(ids).filter((id) => branch(required(materials[id])));
    expect(branchIds.length).toBeGreaterThan(1000);
    expect(branchIds.length).toBeLessThan(50000);
    expect(Array.from(ids).filter((id) => required(materials[id]).reflectivity === 1)).toHaveLength(
      4,
    );
    expect(ids.length - branchIds.length).toBe(8);
    let green = 0;
    ids.forEach((id, t) => {
      const m = required(materials[id]);
      expect(m.metallicity).toBe(0);
      expect(m.transmission).toBe(0);
      if (branch(m)) {
        if (m.baseColor[1] > m.baseColor[0]) green++;
        for (let v = 0; v < 3; v++) {
          const x = required(original.positions[t * 12 + v * 4]);
          const y = required(original.positions[t * 12 + v * 4 + 1]);
          const z = required(original.positions[t * 12 + v * 4 + 2]);
          expect(x).toBeGreaterThan(-3);
          expect(x).toBeLessThan(3);
          expect(y).toBeGreaterThan(0.005);
          expect(y).toBeLessThan(5);
          expect(z).toBeGreaterThan(-3);
          expect(z).toBeLessThan(2.625);
        }
      }
    });
    expect(green).toBeGreaterThan(100);
    expect(original.positions.every(Number.isFinite)).toBe(true);
    expect(original.bones.every((v) => v === 0)).toBe(true);
    expect(original.primitives?.length ?? 0).toBe(0);
    expect(required(fake.state.renders.at(-1)).lights).toEqual([
      { position: [-3, 7, -4], color: [60, 56, 50], radius: 0.5 },
    ]);
    for (const metallicity of [0, 0.5, 1]) {
      model.setParams({ metallicity });
      expect(model.compile(source).ok).toBe(true);
      const g = required(fake.state.uploads.at(-1));
      const changed = required(g.materials);
      expect(fingerprint(g.positions)).toBe(fingerprint(original.positions));
      expect(fingerprint(g.colors)).toBe(fingerprint(original.colors));
      expect(changed).toEqual(materials.map((m) => (branch(m) ? { ...m, metallicity } : m)));
      const targets = Array.from(required(g.materialIds)).filter((id) => {
        const m = required(changed[id]);
        return m.metallicity === 1 || m.reflectivity === 1;
      });
      expect(targets.length).toBe(4 + (metallicity === 1 ? branchIds.length : 0));
    }
  } finally {
    model.dispose();
  }
});
