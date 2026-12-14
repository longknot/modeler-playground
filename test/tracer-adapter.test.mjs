import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createServer } from 'vite';
const server = await createServer({
  configFile: false,
  server: { middlewareMode: true, hmr: false },
  logLevel: 'silent',
});
let adapter;
try {
  adapter = await server.ssrLoadModule('/src/tracer-adapter.ts');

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
