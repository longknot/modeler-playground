import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { extname, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { launchTestBrowser } from '../../modeler-v2/scripts/browser-session.mjs';

// Verify the same build at both supported mounts; positional paths select a subset.
const mounts = process.argv.length > 2 ? process.argv.slice(2) : ['/', '/modeler-playground/'];
for (const base of mounts) await checkPages(base);

async function checkPages(base) {
  // A strict static server, without SPA fallback, makes escaped or missing URLs fail.
  assert.ok(base.startsWith('/') && base.endsWith('/') && !base.includes('..'));
  const root = fileURLToPath(new URL('../dist/', import.meta.url));
  const types = {
    '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css',
    '.json': 'application/json', '.ttf': 'font/ttf', '.otf': 'font/otf',
    '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml',
  };
  const server = createServer(async (request, response) => {
    try {
      const path = decodeURIComponent(new URL(request.url, 'http://localhost').pathname);
      if (!path.startsWith(base)) throw Error('Outside deployment base');
      const relative = path.slice(base.length) || 'index.html';
      const file = resolve(root, relative);
      if (!file.startsWith(`${resolve(root)}${sep}`)) throw Error('Outside dist');
      const bytes = await readFile(file);
      response.writeHead(200, { 'content-type': types[extname(file)] ?? 'application/octet-stream' });
      response.end(bytes);
    } catch {
      response.writeHead(404);
      response.end('Not found');
    }
  });
  await new Promise((accept, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', accept);
  });
  const origin = `http://127.0.0.1:${server.address().port}`;
  const home = `${origin}${base}`;
  const verified = new Set();
  const kinds = new Set();
  async function get(url) {
    const parsed = new URL(url, home);
    assert.equal(parsed.origin, origin, `Unexpected external asset: ${url}`);
    assert.ok(parsed.pathname.startsWith(base), `Asset escaped deployment base: ${url}`);
    const response = await fetch(parsed);
    assert.equal(response.status, 200, `Missing built asset: ${parsed.href}`);
    const bytes = new Uint8Array(await response.arrayBuffer());
    assert.ok(bytes.length > 0, `Empty asset: ${parsed.href}`);
    verified.add(parsed.href);
    return bytes;
  }
  let session;
  try {
    const html = new TextDecoder().decode(await get(home));
    for (const match of html.matchAll(/(?:src|href)="([^"#]+)"/g)) {
      if (!match[1].startsWith('data:')) await get(new URL(match[1], home).href);
    }
    const catalogURL = `${home}samples/gallery.json`;
    const catalog = JSON.parse(new TextDecoder().decode(await get(catalogURL)));
    assert.ok(catalog.entries.length > 0);
    for (const entry of catalog.entries) {
      const url = new URL(entry.manifest, catalogURL);
      const manifest = JSON.parse(new TextDecoder().decode(await get(url.href)));
      if (!manifest.source.startsWith('data:')) await get(new URL(manifest.source, url).href);
      for (const resource of Object.values(manifest.resources ?? {})) {
        kinds.add(resource.kind);
        if (!resource.uri.startsWith('data:')) await get(new URL(resource.uri, url).href);
      }
    }
    for (const kind of ['font', 'mesh', 'image', 'environment']) assert.ok(kinds.has(kind), `No ${kind} asset audited`);

    session = await launchTestBrowser();
    const context = await session.browser.newContext({ viewport: { width: 1280, height: 900 } });
    await session.prepareContext(context);
    const page = await context.newPage();
    page.setDefaultTimeout(45000);
    const errors = [];
    const requests = new Set();
    page.on('pageerror', error => errors.push(error.message));
    page.on('request', request => {
      const url = new URL(request.url());
      if (url.protocol === 'http:' && url.origin === origin && url.pathname !== '/favicon.ico') {
        requests.add(url.pathname);
        if (!url.pathname.startsWith(base)) errors.push(`Escaped base: ${url.pathname}`);
      }
    });
    page.on('response', response => {
      if (response.status() >= 400 && !response.url().endsWith('/favicon.ico')) errors.push(`HTTP ${response.status()}: ${response.url()}`);
    });
    await page.goto(`${home}?sample=meshes/imported-meshes.scene.json`);
    await page.waitForFunction(() =>
      document.querySelector('#document-name')?.textContent === 'meshes/imported-meshes.scene.json' &&
      document.querySelector('#source-state')?.textContent === 'Compiled',
    );
    await page.waitForFunction(() => document.querySelector('#gallery-pane')?.getAttribute('data-loaded') === 'true');
    assert.equal(await page.locator('.gallery-card').count(), catalog.entries.length);
    await page.waitForFunction(() => document.documentElement.classList.contains('icons-ready'));
    await page.click('#show-assets');
    await page.locator('#asset-font-name').fill('PagesSmokeFont');
    await page.selectOption('#bundled-font', 'OpenSans-Bold.ttf');
    await page.click('#asset-font-commit');
    await page.locator('[data-resource="PagesSmokeFont"]').waitFor();
    await page.waitForFunction(() => document.querySelector('#source-state')?.textContent === 'Compiled');
    for (const path of ['samples/gallery.json', 'samples/meshes/imported-meshes.scene.json', 'samples/meshes/pyramid.obj', 'fonts/open-sans/OpenSans-Bold.ttf', 'icons/codicon.ttf']) {
      assert.ok(requests.has(`${base}${path}`), `Browser did not request ${path}`);
    }
    assert.deepEqual(errors, []);
    console.log(`[pages] ${base}: ${catalog.entries.length} manifests and ${verified.size} built URLs verified; query sample, gallery, font import and icons passed (${session.mode}).`);
  } finally {
    try { await session?.close(); }
    finally {
      server.closeAllConnections();
      await new Promise((accept, reject) => server.close(error => error ? reject(error) : accept()));
    }
  }
}
