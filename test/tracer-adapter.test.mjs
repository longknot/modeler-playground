import { readFile } from 'node:fs/promises';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createServer } from 'vite';
const server = await createServer({
  configFile: false,
  server: { middlewareMode: true, hmr: false },
  logLevel: 'silent',
});
let adapter;
let createModeler;
try {
  adapter = await server.ssrLoadModule('/src/tracer-adapter.ts');
  ({ createModeler } = await server.ssrLoadModule(
    new URL('../../modeler-v2/src/index.ts', import.meta.url).pathname,
  ));
} finally {
  await server.close();
}
const { tracerPreviewFrame, tracerSceneLighting } = adapter;
function geometry(material = false, h = 0) {
  return {
    positions: new Float32Array(12),
    normals: new Float32Array(9),
    colors: Float32Array.from([0.7, 0.9, 0.65, 0, 0.7, 0.9, 0.65, 0, 0.7, 0.9, 0.65, 0]),
    weights: Float32Array.from([0.32, 0, h, 0, 0.32, 0, h, 0, 0.32, 0, h, 0]),
    bones: new Uint16Array(3),
    ...(material ? { materialIds: new Uint32Array([0]) } : {}),
  };
}
test('tracer adapter leaves fallback construction to the shared preview rig', () => {
  const frame = { viewProjection: new Float32Array(16) };
  assert.equal(tracerPreviewFrame(frame, false), frame);
  assert.equal(tracerPreviewFrame(frame, true), frame);
  const lit = { ...frame, lights: [{ position: [1, 2, 3], color: [1, 1, 1] }] };
  assert.equal(tracerPreviewFrame(lit, false), lit);
});


test('legacy distant lights normalize reference irradiance, with explicit opt-out', () => {
  const frame = {
    viewProjection: new Float32Array(16),
    lights: [{ position: [0, 0, -400], color: [1, 1, 1] }],
  };
  const converted = tracerPreviewFrame(frame, true, { legacy: true, center: [0, 0, 0] });
  assert.ok(Math.abs(converted.lights[0].color[0] / (Math.PI * 160000) - 1) < 1e-10);
  assert.equal(tracerPreviewFrame(frame, true, { legacy: false }), frame);
  assert.equal(tracerPreviewFrame(frame, true, { legacy: true, physical: true }), frame);
  assert.deepEqual(frame.lights[0].color, [1, 1, 1]);
});

test('lighting reference follows geometry bounds and detects explicit materials', () => {
  const g = geometry();
  g.positions.set([10, 20, 30, 1, 14, 24, 34, 1, 12, 22, 32, 1]);
  assert.deepEqual(tracerSceneLighting(g), { legacy: true, center: [12, 22, 32] });
  assert.equal(tracerSceneLighting({ ...g, materialIds: new Uint32Array([0]) }).legacy, false);
  assert.equal(
    tracerSceneLighting({ ...g, materialIds: new Uint32Array([0xffffffff]) }).legacy,
    true,
  );
});

test('metallic tendrils sample has pure metal growth, four plane triangles and diffuse receivers', async () => {
  const source = await readFile(
    new URL('../public/samples/pathtracer/trace-metallic-tendrils.mdg', import.meta.url),
    'utf8',
  );
  let geometry;
  const backend = {
    getCapabilities() {
      return {
        contractVersion: 1,
        technology: 'custom',
        mode: 'path-traced',
        supportedFeatures: [],
        enabledFeatures: [],
        supportedMaterialModels: ['surface-v1'],
      };
    },
    resize() {},
    upload(g) {
      geometry = g;
    },
    render() {},
    isAvailable() {
      return true;
    },
    async capturePixels() {
      return new Uint8Array(4);
    },
    dispose() {},
  };
  const view = createModeler({ backend });
  try {
    assert.deepEqual(view.compile(source), { ok: true, diagnostics: [] });
    const types = geometry.materials.map((m) =>
      m.metallicity === 1
        ? 'metal'
        : m.reflectivity === 1 && m.metallicity === 0
          ? 'mirror'
          : m.reflectivity === 0 && m.metallicity === 0
            ? 'diffuse'
            : 'other',
    );
    const counts = { metal: 0, mirror: 0, diffuse: 0, other: 0 };
    const low = [Infinity, Infinity, Infinity],
      high = [-Infinity, -Infinity, -Infinity];
    geometry.materialIds.forEach((id, t) => {
      const kind = types[id];
      assert.ok(kind);
      counts[kind]++;
      if (kind === 'metal')
        for (let v = 0; v < 3; v++)
          for (let k = 0; k < 3; k++) {
            const x = geometry.positions[t * 12 + v * 4 + k];
            low[k] = Math.min(low[k], x);
            high[k] = Math.max(high[k], x);
          }
    });
    assert.ok(counts.metal > 1000 && counts.metal < 50000);
    assert.equal(counts.mirror, 4);
    assert.ok(counts.diffuse >= 400);
    assert.equal(counts.other, 0);
    assert.ok(low[1] > 0.005 && high[1] < 5, 'Tendrils fit above floor inside room');
    assert.ok(
      low[0] > -3.2 && high[0] < 3.2 && low[2] > -3 && high[2] < 2.5,
      'Tendrils fit between mirror panels',
    );
    assert.ok(
      geometry.bones.every((v) => v === 0),
      'Static bone-zero scene',
    );
    assert.equal(geometry.primitives?.length ?? 0, 0);
    console.log(`metallic tendrils geometry ${JSON.stringify({ counts, low, high })}`);
  } finally {
    view.dispose();
  }
});
