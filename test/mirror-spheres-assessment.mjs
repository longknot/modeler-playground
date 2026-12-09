// Diagnostic only: reads private accumulation buffers; does not change the renderer API.
import assert from 'node:assert/strict';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { launchTestBrowser, withCleanup } from '../../modeler-v2/scripts/browser-session.mjs';
import { createServer } from 'vite';

const output = process.env.SPHERE_OUTPUT ?? '/tmp/mirror-spheres-assessment';
await mkdir(output, { recursive: true });
const server = await createServer({
  configFile: fileURLToPath(new URL('../vite.config.ts', import.meta.url)),
  logLevel: 'error',
  server: {
    host: '127.0.0.1',
    port: 0,
    hmr: false,
    fs: { allow: [fileURLToPath(new URL('../../', import.meta.url))] },
  },
});
let browser;
let browserSession;
await withCleanup(
  async () => {
    await server.listen();
    const address = server.httpServer.address();
    browserSession = await launchTestBrowser();
    browser = browserSession.browser;
    const page = await browser.newPage();
    // A blank document avoids starting the wrapper's unrelated initial preview.
    await page.route('**/assessment.html', (route) =>
      route.fulfill({
        contentType: 'text/html',
        body: '<!doctype html><body></body>',
      }),
    );
    await page.goto(`http://127.0.0.1:${address.port}/assessment.html`);
    const rows =
      process.env.SPHERE_RESUME === '1'
        ? JSON.parse(await readFile(`${output}/results.json`, 'utf8').catch(() => '[]'))
        : [];
    for (const isolate of [true, false]) {
      for (const seed of isolate ? [0, 1] : [0]) {
        for (const mode of ['ordinary', 'replacement', 'suppression']) {
          if (
            rows.some(
              (row) =>
                row.seed === seed &&
                row.mode === mode &&
                row.isolate === isolate &&
                row.candidates === (mode === 'ordinary' ? 0 : 1),
            )
          )
            continue;
          const result = await page.evaluate(
            async ({ isolate, seed, mode, library }) => {
              const { createWebGPUPathTracerBackend } = await import(`${library}/render/index.ts`);
              const { createModeler } = await import(`${library}/index.ts`);
              const source = await (await fetch('/samples/trace-mirror-spheres-64.mdg')).text();
              const backend = await createWebGPUPathTracerBackend(
                document.createElement('canvas'),
                {
                  features: ['shadows'],
                  previewSamples: 64,
                  maxSurfaceInteractions: 8,
                  seed,
                  indirectLighting: {
                    mode: 'bvh-normal-maps',
                    resolution: 8,
                    isolate,
                  },
                  reflectionSampling:
                    mode === 'ordinary'
                      ? { mode: 'ordinary' }
                      : {
                          mode: 'targeted-replacement',
                          candidates: 1,
                          suppressUntargeted: mode === 'suppression',
                          suppressChains: mode === 'suppression',
                        },
                },
              );
              // Add COPY_SRC to diagnostic allocations only, keeping shader math unchanged.
              const device = backend.device;
              const createBuffer = device.createBuffer.bind(device);
              device.createBuffer = (desc) =>
                createBuffer({
                  ...desc,
                  usage:
                    desc.usage |
                    (desc.usage & GPUBufferUsage.STORAGE ? GPUBufferUsage.COPY_SRC : 0),
                });
              const model = createModeler({ backend });
              try {
                model.resize(128, 128, 1);
                const compiled = model.compile(source);
                if (!compiled.ok) throw Error(JSON.stringify(compiled));
                const geometry = backend.accepted.geometry;
                const balls = geometry.primitives?.filter((p) => p.kind === 'ball') ?? [];
                if (balls.length !== 64) throw Error(`Expected64 balls, got${balls.length}`);
                const stats = backend.getIndirectLightingStats();
                if (mode !== 'ordinary' && stats.reflectionTargets !== 64)
                  throw Error('Missing sphere targets');
                if (!stats.clusters)
                  throw Error(
                    'No diffuse normal-map clusters: ' +
                      JSON.stringify({
                        stats,
                        materials: geometry.materials,
                        primitives: balls.length,
                        packed: backend.accepted.scene.packed.length / 36,
                        ids: Array.from(geometry.materialIds.slice(0, 5)),
                      }),
                  );
                const started = performance.now();
                for (let sample = 0; sample < 64; sample++) {
                  backend.submit(backend.target, backend.accepted.frame, sample, false);
                  if (sample % 8 === 7) await device.queue.onSubmittedWorkDone();
                }
                const read = device.createBuffer({
                  size: 128 * 128 * 16,
                  usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ,
                });
                const encoder = device.createCommandEncoder();
                encoder.copyBufferToBuffer(backend.target.sum, 0, read, 0, read.size);
                device.queue.submit([encoder.finish()]);
                await read.mapAsync(GPUMapMode.READ);
                const rgba = new Float32Array(read.getMappedRange()).slice();
                read.unmap();
                read.destroy();
                const luminance = [];
                const display = new Uint8ClampedArray(128 * 128 * 4);
                for (let i = 0; i < rgba.length; i += 4) {
                  if (rgba[i + 3] !== 64) throw Error('Wrong sample accumulation');
                  const rgb = [rgba[i], rgba[i + 1], rgba[i + 2]].map((v) => v / 64);
                  if (!rgb.every(Number.isFinite)) throw Error('Nonfinite radiance');
                  luminance.push(rgb[0] * 0.2126 + rgb[1] * 0.7152 + rgb[2] * 0.0722);
                  rgb.forEach((v, c) => {
                    const x = 1 - Math.exp(-Math.max(0, v));
                    display[i + c] =
                      255 * (x <= 0.0031308 ? 12.92 * x : 1.055 * x ** (1 / 2.4) - 0.055);
                  });
                  display[i + 3] = 255;
                }
                const canvas = document.createElement('canvas');
                canvas.width = 128;
                canvas.height = 128;
                canvas.getContext('2d').putImageData(new ImageData(display, 128, 128), 0, 0);
                const sorted = [...luminance].sort((a, b) => a - b);
                const quantile = (q) => sorted[Math.ceil(q * sorted.length) - 1];
                return {
                  seed,
                  mode,
                  isolate,
                  width: 128,
                  samples: 64,
                  interactions: 8,
                  candidates: mode === 'ordinary' ? 0 : 1,
                  mean: luminance.reduce((a, b) => a + b, 0) / luminance.length,
                  p99: quantile(0.99),
                  p999: quantile(0.999),
                  max: sorted.at(-1),
                  above1: luminance.filter((v) => v > 1).length,
                  above10: luminance.filter((v) => v > 10).length,
                  above100: luminance.filter((v) => v > 100).length,
                  wallMs: performance.now() - started,
                  stats,
                  luminance,
                  png: canvas.toDataURL('image/png').split(',')[1],
                  adapter: Object.fromEntries(
                    ['vendor', 'architecture', 'device', 'description'].map((key) => [
                      key,
                      backend.device.adapterInfo?.[key] ?? 'unknown',
                    ]),
                  ),
                };
              } finally {
                model.dispose();
              }
            },
            {
              isolate,
              seed,
              mode,
              library: `/@fs${fileURLToPath(new URL('../../modeler-v2/src', import.meta.url))}`,
            },
          );
          const name = `${isolate ? 'indirect' : 'full'}-${seed}-${mode}`;
          await writeFile(`${output}/${name}.png`, Buffer.from(result.png, 'base64'));
          const { png, luminance, ...summary } = result;
          await writeFile(`${output}/${name}-luminance.json`, JSON.stringify(luminance));
          assert.ok(summary.mean > 0, 'Nonempty lighting');
          rows.push(summary);
          console.log(JSON.stringify(summary));
          await writeFile(`${output}/results.json`, JSON.stringify(rows, null, 2));
        }
      }
    }
  },
  () =>
    withCleanup(
      async () => browserSession?.close(),
      () => server.close(),
    ),
);
