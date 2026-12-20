// Run after npm run build: node --experimental-strip-types scripts/generate-gallery.mjs
import { writeGalleryIndex } from './gallery-index.mjs';
import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { preview } from 'vite';
import { SAMPLES, sampleSourcePath } from '../src/sample-library.ts';
import { launchTestBrowser, withCleanup } from '../../modeler-v2/scripts/browser-session.mjs';
const root = new URL('../public/samples/', import.meta.url);
const hash = data => createHash('sha256').update(data).digest('hex');
const title = sample => (sample.split('/').at(-1) ?? sample).replace(/\.scene\.json$|\.mdg$/g, '').replace(/^\d+-/, '').replace(/^trace-/, '').replace(/-/g, ' ').replace(/\b\w/g, c => c.toUpperCase()).replace(/\bDna\b/, 'DNA').replace(/\bPov\b/, 'POV');
const catalog = { version: 1, entries: SAMPLES.map(sample => ({ sample, manifest: './' + sampleSourcePath(sample).replace(/\.mdg$/, '.scene.json') })) };
const requested = process.argv.slice(2);
const indexOnly = requested.length === 1 && requested[0] === '--index-only';
if (!indexOnly && requested.some(sample => !SAMPLES.includes(sample))) throw Error('Unknown sample requested');
const selected = catalog.entries.filter(item => !requested.length || requested.includes(item.sample));
const provenance = requested.length ? JSON.parse(await readFile(new URL('gallery-provenance.json', root), 'utf8')) : { version: 1, generator: 'scripts/generate-gallery.mjs', entries: {} };
// Registry removals retire provenance too, including during selected regeneration.
for (const sample of Object.keys(provenance.entries))
  if (!SAMPLES.includes(sample)) delete provenance.entries[sample];
for (const item of selected) {
  const url = new URL(item.manifest, root); let manifest;
  try { manifest = JSON.parse(await readFile(url, 'utf8')); } catch { manifest = { version: 1, source: './' + sampleSourcePath(item.sample).split('/').at(-1) }; }
  const sourceURL = new URL(manifest.source, url); const source = await readFile(sourceURL, 'utf8');
  manifest.title ??= title(item.sample);
  manifest.description ??= source.split('\n').find(line => line.startsWith('// '))?.slice(3) || `Procedural ${title(item.sample).toLowerCase()} model.`;
  manifest.tags ??= [...new Set([item.sample.includes('/') ? item.sample.split('/')[0] : 'basics', ...title(item.sample).toLowerCase().split(' '), ...(/\bduration\b/.test(source) ? ['animation'] : []), ...(/MATERIAL/.test(source) ? ['materials'] : []), ...(/GLYPHS/.test(source) ? ['text', 'fonts'] : [])])];
  await writeFile(url, JSON.stringify(manifest) + '\n');
}
const server = indexOnly ? null : await preview({ configFile: fileURLToPath(new URL('../vite.config.ts', import.meta.url)), logLevel: 'silent', preview: { host: '127.0.0.1', port: 0 } });
let session;
try {
  session = await launchTestBrowser(); const context = await session.browser.newContext({ viewport: { width: 1100, height: 800 }, deviceScaleFactor: 1 });
  await session.prepareContext(context); const page = await context.newPage();
  if (server) {
    const base = `http://127.0.0.1:${server.httpServer.address().port}`;
    await page.goto(base); await page.waitForFunction(() => document.querySelector('#source-state').textContent === 'Compiled');
    // Render a square camera view for gallery art, independent of the interactive layout.
    // Integer origins keep screenshot rounding from adding a row or column.
    await page.addStyleTag({ content: '#view { position: fixed; top: 120px; right: 0; width: 512px; height: 512px; z-index: 100; pointer-events: none; }' });
    await page.waitForFunction(() => {
      const canvas = document.querySelector('#canvas');
      return canvas.width === 512 && canvas.height === 512;
    });
    // Small deterministic tracing settings for thumbnails; raster remains native.
    await page.selectOption('#trace-resolution', '128', { force: true }); await page.selectOption('#trace-samples', '8', { force: true });
    for (const [index, item] of selected.entries()) {
      const url = new URL(item.manifest, root); const manifest = JSON.parse(await readFile(url, 'utf8'));
      const traced = item.sample.split('/').at(-1).startsWith('trace-');
      const backend = (item.sample.startsWith('environments/') || item.sample.startsWith('textures/')) ? 'webgpu' : traced ? 'pathtracer' : 'webgl2';
      // Select the source before switching from the prior backend (which can reject materials).
      await page.selectOption('#sample', item.sample);
      await page.waitForFunction(name => document.querySelector('#document-name').textContent === name && !['Loading', 'Compiling'].includes(document.querySelector('#source-state').textContent), item.sample, { timeout: 60000 });
      if (await page.locator('#backend').inputValue() !== backend) await page.selectOption('#backend', backend);
      await page.waitForFunction(() => ['Compiled', 'Failed'].includes(document.querySelector('#source-state').textContent), null, { timeout: 60000 });
      if (await page.locator('#source-state').textContent() !== 'Compiled') throw Error(`${item.sample}: ${await page.locator('#status').textContent()}`);
      if (await page.locator('#play').textContent() === 'Pause') await page.locator('#play').click();
      if (traced) await page.waitForFunction(() => document.querySelector('#trace-progress').dataset.complete === 'true', null, { timeout: 120000 });
      const screenshot = await page.locator('#canvas').screenshot({
        style: '#scene-parameter-controls { visibility: hidden; }',
      });
      const uri = await page.evaluate(async data => {
        const image = await createImageBitmap(new Blob([new Uint8Array(data)], { type: 'image/png' }));
        if (image.width !== image.height) throw Error('Expected a square gallery render');
        const canvas = document.createElement('canvas'); canvas.width = canvas.height = 192;
        const ctx = canvas.getContext('2d'); ctx.drawImage(image, 0, 0, 192, 192); image.close();
        const pixels = ctx.getImageData(0, 0, 192, 192).data;
        let visible = 0; for (let i = 0; i < pixels.length; i += 4) if (pixels[i] + pixels[i + 1] + pixels[i + 2] > 30) visible++;
        if (visible < 20) throw Error('Empty rendered thumbnail');
        return canvas.toDataURL('image/png');
      }, Array.from(screenshot));
      manifest.resources ??= {}; manifest.resources.GalleryPreview = { kind: 'image', uri };
      manifest.thumbnail = { resource: 'GalleryPreview', alt: `${manifest.title} rendered at the start of the scene` };
      await writeFile(url, JSON.stringify(manifest) + '\n');
      const dependencies = {};
      for (const resource of Object.values(manifest.resources)) if (!resource.uri.startsWith('data:')) {
        const dependency = new URL(resource.uri, url); dependencies[fileURLToPath(dependency).replace(fileURLToPath(root), '')] = hash(await readFile(dependency));
      }
      if (manifest.tags.includes('fonts')) {
        const path = '../fonts/open-sans/OpenSans-Bold.ttf'; dependencies[path] = hash(await readFile(new URL(path, root)));
      }
      provenance.entries[item.sample] = { sourceSHA256: hash(await readFile(new URL(manifest.source, url))), dependencies, renderer: backend, time: 0, width: 192, height: 192, ...(traced ? { samples: 8, interactions: 3, resolution: 128 } : {}) };
      console.log(`${index + 1}/${catalog.entries.length} ${item.sample}`);
    }
  }
  await writeGalleryIndex(page, root, catalog.entries, provenance);
  await context.close();
} finally {
  await withCleanup(async () => session?.close(), async () => server && new Promise((resolve, reject) => server.httpServer.close(e => e ? reject(e) : resolve())));
}
