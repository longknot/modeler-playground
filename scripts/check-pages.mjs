import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { extname, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { experiences } from '../showcase/entries.ts';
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
    '.webp': 'image/webp', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml',
  };
  const server = createServer(async (request, response) => {
    try {
      const path = decodeURIComponent(new URL(request.url, 'http://localhost').pathname);
      if (!path.startsWith(base)) throw Error('Outside deployment base');
      const relative = path.slice(base.length) + (path.endsWith('/') ? 'index.html' : '');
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
  async function get(url, contentType) {
    const parsed = new URL(url, home);
    assert.equal(parsed.origin, origin, `Unexpected external asset: ${url}`);
    assert.ok(parsed.pathname.startsWith(base), `Asset escaped deployment base: ${url}`);
    const response = await fetch(parsed);
    assert.equal(response.status, 200, `Missing built asset: ${parsed.href}`);
    if (contentType) assert.match(response.headers.get('content-type') ?? '', contentType);
    const bytes = new Uint8Array(await response.arrayBuffer());
    assert.ok(bytes.length > 0, `Empty asset: ${parsed.href}`);
    verified.add(parsed.href);
    return bytes;
  }
  let session;
  try {
    // GOV-R009: verify the exact checked bundle and its original-named map.
    for (const [published, original] of [
      ['modeler.umd.js', 'modeler.umd.cjs'],
      ['modeler.umd.cjs.map', 'modeler.umd.cjs.map'],
    ]) {
      const bytes = await get(`${home}lib/${published}`, published.endsWith('.js') ? /^(?:text|application)\/javascript\b/i : undefined);
      assert.deepEqual(bytes, new Uint8Array(await readFile(new URL(`../../modeler-v2/dist/${original}`, import.meta.url))), `Standalone asset differs from checked library: ${published}`);
    }
    const html = new TextDecoder().decode(await get(home));
    for (const match of html.matchAll(/<([a-z][\w-]*)\b[^>]*?\b(?:src|href)="([^"#]+)"/gi)) {
      // Navigation anchors are checked through real activation below; audit every embedded asset.
      if (match[1].toLowerCase() !== 'a' && !match[2].startsWith('data:')) await get(new URL(match[2], home).href);
    }
    const catalogURL = `${home}samples/gallery.json`;
    const catalog = JSON.parse(new TextDecoder().decode(await get(catalogURL)));
    const selected = catalog.entries[0];
    for (const entry of catalog.entries) {
      await get(new URL(entry.thumbnail, catalogURL).href, /^image\/webp\b/i);
      const url = new URL(entry.manifest, catalogURL);
      const manifest = JSON.parse(new TextDecoder().decode(await get(url.href)));
      if (!manifest.source.startsWith('data:')) await get(new URL(manifest.source, url).href);
      for (const resource of Object.values(manifest.resources ?? {})) {
        if (!resource.uri.startsWith('data:')) await get(new URL(resource.uri, url).href);
      }
    }

    session = await launchTestBrowser();
    const context = await session.browser.newContext({ viewport: { width: 1280, height: 900 } });
    await session.prepareContext(context);
    // GOV-R009: a blank document has no playground imports or Modeler global.
    const standalone = await context.newPage();
    const standaloneErrors = [];
    standalone.on('pageerror', error => standaloneErrors.push(error.message));
    await standalone.setContent('<canvas width="128" height="128"></canvas>');
    assert.equal(await standalone.evaluate(() => typeof globalThis.Modeler), 'undefined');
    await standalone.addScriptTag({ url: `${home}lib/modeler.umd.js` });
    const standaloneResult = await standalone.evaluate(() => {
      if (typeof globalThis.Modeler?.createModeler !== 'function') throw Error('Missing Modeler.createModeler');
      const canvas = document.querySelector('canvas');
      const view = Modeler.createModeler({ element: canvas });
      try {
        const result = view.compile(`startshape SCENE
rule SCENE {
  LINETO { x 0.5 y 0.5 R 1 G 0.4 B 0.1 }
  LINETO { x 0.5 y -0.5 R 1 G 0.4 B 0.1 }
  LINETO { x -0.5 y -0.5 R 1 G 0.4 B 0.1 }
  LINETO { x -0.5 y 0.5 R 1 G 0.4 B 0.1 }
  LINETO { x 0.5 y 0.5 R 1 G 0.4 B 0.1 }
}`);
        if (!result.ok) throw Error(JSON.stringify(result.diagnostics));
        const gl = canvas.getContext('webgl2');
        if (!gl) throw Error('WebGL2 unavailable');
        const pixels = new Uint8Array(canvas.width * canvas.height * 4);
        gl.readPixels(0, 0, canvas.width, canvas.height, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
        // Orange geometry must differ from the neutral clear color.
        let geometryPixels = 0;
        for (let i = 0; i < pixels.length; i += 4) {
          if (pixels[i] > 30 && pixels[i] > pixels[i + 1] * 1.5 && pixels[i] > pixels[i + 2] * 2) geometryPixels++;
        }
        return { geometryPixels, glError: gl.getError() };
      } finally {
        view.dispose();
      }
    });
    assert.ok(standaloneResult.geometryPixels > 20, `Standalone UMD rendered no visible geometry: ${JSON.stringify(standaloneResult)}`);
    assert.equal(standaloneResult.glError, 0);
    assert.deepEqual(standaloneErrors, []);
    await standalone.close();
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
    const queryURL = selected ? `${home}?sample=${encodeURIComponent(selected.sample)}` : home;
    await page.goto(queryURL);
    if (selected) {
      await page.waitForFunction(name =>
        document.querySelector('#document-name')?.textContent === name &&
        document.querySelector('#source-state')?.textContent === 'Compiled', selected.sample);
    } else {
      // An empty catalog has no query witness; exercise source compilation explicitly.
      await page.locator('#file').setInputFiles({ name: 'pages-smoke.mdg', mimeType: 'text/plain',
        buffer: Buffer.from('startshape S\nrule S { BALL {} }') });
      await page.waitForFunction(() => document.querySelector('#source-state')?.textContent === 'Compiled');
    }
    await page.waitForFunction(() => document.querySelector('#gallery-pane')?.getAttribute('data-loaded') === 'true');
    assert.equal(await page.locator('.gallery-card').count(), catalog.entries.length);
    if (selected) await page.waitForFunction(() => {
      const image = document.querySelector('.gallery-card img');
      return image?.naturalWidth === 192 && image.naturalHeight === 192;
    });
    await page.waitForFunction(() => document.documentElement.classList.contains('icons-ready'));
    const github = page.getByRole('link', { name: 'GitHub', exact: true });
    const docs = page.getByRole('menuitem', { name: 'Documentation', exact: true });
    assert.equal(await github.getAttribute('href'), 'https://github.com/longknot/modeler');
    assert.equal(await github.locator('.codicon-github').evaluate(el => getComputedStyle(el, '::before').content), `"${String.fromCodePoint(0xea84)}"`);
    for (const [width, height] of [[1440, 900], [390, 844], [667, 375]]) {
      await page.setViewportSize({ width, height });
      const box = await github.boundingBox();
      const minimum = width <= 820 ? 44 : 40;
      assert.ok(box.width >= minimum && box.height >= minimum, `GitHub target at ${width}`);
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
      await page.locator('#action-menu-button').focus();
      await page.keyboard.press('ArrowUp');
      assert.equal(await docs.evaluate(el => el === document.activeElement), true);
      assert.equal(await docs.getAttribute('href'), 'https://longknot.github.io/modeler-docs/');
      await page.keyboard.press('ArrowDown');
      assert.equal(await page.locator('#compile').evaluate(el => el === document.activeElement), true);
      await page.keyboard.press('Escape');
      assert.equal(await page.locator('#action-menu-button').evaluate(el => el === document.activeElement), true);
      await page.screenshot({path: `/tmp/webapp-links-${base === '/' ? 'root' : 'project'}-${width}.png`});
    }
    await page.setViewportSize({ width: 1280, height: 900 });
    // Exercise native new-tab activation without fetching the external websites.
    for (const [link, url, keyboard] of [
      [github, 'https://github.com/longknot/modeler', true],
      [docs, 'https://longknot.github.io/modeler-docs/', false],
      [docs, 'https://longknot.github.io/modeler-docs/', 'Space'],
      [docs, 'https://longknot.github.io/modeler-docs/', 'Enter'],
    ]) {
      await context.route(url, route => route.fulfill({ contentType: 'text/html', body: '<title>External link test</title>' }));
      if (link === docs) await page.locator('#action-menu-button').click();
      assert.equal(await link.getAttribute('target'), '_blank');
      const rel = (await link.getAttribute('rel')).split(/\s+/);
      assert.ok(rel.includes('noopener') && rel.includes('noreferrer'));
      const popup = page.waitForEvent('popup');
      if (keyboard) { await link.focus(); await page.keyboard.press(keyboard === true ? 'Enter' : keyboard); }
      else await link.click();
      const opened = await popup;
      await opened.waitForURL(url, { waitUntil: 'domcontentloaded' });
      assert.equal(opened.url(), url);
      await opened.close();
      assert.equal(await page.locator('#action-menu').isVisible(), false);
    }
    await page.evaluate(() => document.documentElement.classList.remove('icons-ready'));
    assert.equal(await github.innerText(), 'GitHub');
    assert.equal(await github.locator('.ui-icon').isVisible(), false);
    await page.evaluate(() => document.documentElement.classList.add('icons-ready'));
    await page.click('#show-assets');
    await page.locator('#asset-font-name').fill('PagesSmokeFont');
    await page.selectOption('#bundled-font', 'OpenSans-Bold.ttf');
    await page.click('#asset-font-commit');
    await page.locator('[data-resource="PagesSmokeFont"]').waitFor();
    await page.waitForFunction(() => document.querySelector('#source-state')?.textContent === 'Compiled');
    for (const path of ['samples/gallery.json', 'fonts/open-sans/OpenSans-Bold.ttf', 'icons/codicon.ttf']) {
      assert.ok(requests.has(`${base}${path}`), `Browser did not request ${path}`);
    }
    const fallback = await context.newPage();
    await fallback.route('**/icons/codicon.ttf', route => route.abort());
    await fallback.setViewportSize({ width: 390, height: 844 });
    await fallback.goto(queryURL);
    if (!selected) await fallback.locator('#file').setInputFiles({ name: 'pages-smoke.mdg', mimeType: 'text/plain',
      buffer: Buffer.from('startshape S\nrule S { BALL {} }') });
    await fallback.waitForFunction(() => document.querySelector('#source-state')?.textContent === 'Compiled');
    await fallback.evaluate(() => document.fonts.ready);
    assert.equal(await fallback.locator('html').evaluate(el => el.classList.contains('icons-ready')), false);
    assert.equal(await fallback.locator('#github').innerText(), 'GitHub');
    assert.equal(await fallback.locator('#github .ui-icon').isVisible(), false);
    assert.equal(await fallback.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
    await fallback.locator('#action-menu-button').click();
    assert.equal(await fallback.getByRole('menuitem', { name: 'Documentation', exact: true }).isVisible(), true);
    await fallback.screenshot({path: `/tmp/webapp-links-${base === '/' ? 'root' : 'project'}-fallback.png`});
    await fallback.close();
    await checkShowcase(page, home, catalog, requests);
    assert.deepEqual(errors, []);
    console.log(`[pages] ${base}: ${catalog.entries.length} manifests and ${verified.size} built URLs verified; showcase, standalone UMD compile/render, query sample, gallery, font import and icons passed (${session.mode}).`);
  } finally {
    try { await session?.close(); }
    finally {
      server.closeAllConnections();
      await new Promise((accept, reject) => server.close(error => error ? reject(error) : accept()));
    }
  }
}

// GOV-R013, RND-R214, RND-R215. Follow the live registry so art can change independently.
async function checkShowcase(page, home, catalog, requests) {
  const landing = home + 'showcase/';
  const href = link => link.evaluate(a => a.href);
  assert.equal(await href(page.locator('#gallery-pane a[href="./showcase/"]')), landing);
  const ready = async () => {
    await page.locator('#status[hidden], #status.error').waitFor({ state: 'attached' });
    assert.ok(await page.locator('#status').isHidden(), await page.locator('#status').textContent());
    assert.equal(await page.locator('#screen').evaluate(c => c.getContext('webgl2').getError()), 0);
  };
  await page.setViewportSize({ width: 390, height: 844 });
  for (let i = 0; i < Math.max(1, experiences.length); i++) {
    requests.clear();
    await page.goto(landing);
    await page.evaluate(() => Promise.all(Array.from(document.images, img => img.decode())));
    assert.equal(await page.locator('article').count(), experiences.length);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    for (const path of requests) assert.doesNotMatch(path, /\/(samples\/|assets\/(modeler|playground|experience)-)/);
    const entry = experiences[i];
    if (!entry) break;
    assert.ok(catalog.entries.some(item => item.sample === entry.sample));
    const card = page.locator('article').nth(i);
    assert.equal(await card.locator('h2').textContent(), entry.title);
    const editor = new URL(await href(card.locator('.edit')));
    assert.equal(editor.searchParams.get('sample'), entry.sample);
    assert.equal(editor.origin + editor.pathname, home);
    const choice = entry.views.at(-1);
    await card.getByRole('radio', { name: choice.preset, exact: true }).focus();
    await page.keyboard.press('Space');
    assert.equal(await card.locator('.hero').evaluate(img => img.src), new URL(choice.image, landing).href);
    const app = landing + entry.slug + '/';
    await card.locator('.launch').click();
    assert.equal(page.url(), app + '?view=' + encodeURIComponent(choice.preset));
    await ready();
    assert.ok(requests.has(new URL('samples/' + entry.sample, home).pathname));
    for (const path of requests) assert.doesNotMatch(path, /\/assets\/playground-/);
    await page.reload();
    await ready();
    assert.equal(await href(page.locator('#links a').first()), entry.kind === 'animation' ? landing + '#' + entry.slug : landing);
    assert.equal(await href(page.locator('#editor-link')), editor.href);
    if (entry.kind === 'animation') {
      // RND-R216, RND-R217, RND-R218. Launch settings come from the live registry.
      const current = page.locator('#timeline');
      assert.equal(Number(await current.inputValue()), choice.time);
      assert.equal(await page.locator('#cameras [aria-pressed=true]').textContent(), choice.preset);
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      await page.locator('#chapters button').nth(1).click();
      const position = Number(await current.inputValue());
      assert.ok(position > 0);
      if (await page.locator('#mist').count()) {
        await page.locator('#mist').press('Home');
        await page.locator('#blur').press('Home');
        await page.locator('#sun').press('End');
      } else {
        await page.locator('#paints button').nth(1).click();
        await page.selectOption('#lighting', { index: 2 });
        await page.mouse.move(160, 310);
        await page.mouse.down();
        await page.mouse.move(230, 315);
        await page.mouse.up();
      }
      assert.equal(Number(await current.inputValue()), position);
      await page.locator('#reset').click();
      assert.equal(Number(await current.inputValue()), choice.time);
      await page.selectOption('#speed', '.25');
      await page.locator('#play').click();
      await page.waitForFunction(t => Number(document.querySelector('#timeline').value) > t, choice.time);
      await page.locator('#play').click();
      await page.locator('#hide').click();
      assert.ok(await page.locator('#hud').isHidden());
      await page.locator('#hide').click();
    } else {
      const bearing = await page.locator('#bearing').evaluate(c => c.toDataURL());
      await page.keyboard.down('ArrowRight');
      await page.waitForFunction(initial => document.querySelector('#bearing').toDataURL() !== initial, bearing);
      await page.keyboard.up('ArrowRight');
      await page.keyboard.press('r');
      assert.ok(await page.locator('#bearing').evaluate((c, initial) => c.toDataURL() === initial, bearing));
      await page.keyboard.press('h');
      assert.ok(await page.locator('#hud').isHidden());
      await page.keyboard.press('h');
    }
    await page.locator('#editor-link').click();
    await page.waitForFunction(name =>
      document.querySelector('#document-name')?.textContent === name &&
      document.querySelector('#source-state')?.textContent === 'Compiled', entry.sample);
    assert.equal(await href(page.locator('#launch-experience:not([hidden])')), app);
  }
}
