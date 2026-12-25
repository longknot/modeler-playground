import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { after, before, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { preview } from 'vite';
import { SAMPLES } from './fixtures/sample-library.ts';
import { launchTestBrowser, withCleanup } from '../../modeler-v2/scripts/browser-session.mjs';

// Wrapper UI checks are separate from the library's requirement-tagged suite.
let server;
let browser;
let browserSession;
let baseURL;

before(async () => {
  server = await preview({
    configFile: fileURLToPath(new URL('../vite.browser-tests.config.ts', import.meta.url)),
    build: { outDir: process.env.MODELER_BROWSER_TEST_DIST ?? 'test-dist' },
    logLevel: 'silent',
    preview: { host: '127.0.0.1', port: 0, open: false },
  });
  const address = server.httpServer.address();
  assert.ok(address && typeof address !== 'string');
  baseURL = `http://127.0.0.1:${address.port}`;
  browserSession = await launchTestBrowser();
  browser = browserSession.browser;
});

after(async () =>
  withCleanup(
    async () => browserSession?.close(),
    async () => {
      if (server)
        await new Promise((resolve, reject) => {
          server.httpServer.close((error) => (error ? reject(error) : resolve()));
        });
    },
  ),
);

async function openPage(options = {}, setup) {
  const context = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    ...options,
  });
  await browserSession.prepareContext(context);
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await setup?.(page);
  // Editor and backend-switch regressions start from a known WebGL2 baseline.
  await page.goto(baseURL + '/?backend=webgl2');
  await waitForState(page, 'Compiled');
  // Editor workflow tests explicitly enter Editor; startup has its own assertions.
  await page.locator('#show-editor').click();
  return { page, errors, close: () => context.close() };
}

async function waitForState(page, label) {
  await page.waitForFunction(
    (state) => document.querySelector('#source-state').textContent === state,
    label,
  );
}

async function expandRayControls(page) {
  const panel = page.locator('#trace-controls');
  const summary = panel.locator(':scope > summary');
  await summary.waitFor({ state: 'visible' });
  if (!(await panel.evaluate(element => element.open))) await summary.click();
}

async function selectTraceOption(page, selector, value, options) {
  await expandRayControls(page);
  return page.selectOption(selector, value, options);
}

async function fillTraceField(page, selector, value) {
  await expandRayControls(page);
  return page.locator(selector).fill(value);
}

async function selectSample(page, name) {
  name = name.startsWith('trace-') ? `pathtracer/${name}` : name;
  await page.selectOption('#sample', name);
  try {
    await page.waitForFunction(
      (sample) => document.querySelector('#document-name').textContent === sample && document.querySelector('#source-state').textContent === 'Compiled', name);
  } catch(error) {
    console.log('sample failure', name, await page.locator('#source-state').textContent(), await page.locator('#status').textContent(), await page.locator('#diagnostics').textContent());
    throw error;
  }
}

async function selectAssetTarget(page,kind,name) {
 if(!(await page.locator('#assets-pane').isVisible()))await page.click('#show-assets');
 const existing=await page.locator('#asset-manifest').evaluate((el,name)=>Object.hasOwn(JSON.parse(el.value).resources??{},name),name);
 if(existing)await page.getByRole('button',{name:`Replace ${name}`,exact:true}).click();
 else await page.locator(`#asset-${kind}-name`).fill(name);
}
async function importAssetFile(page,kind,payload) {
 const name=await page.locator(`#asset-${kind}-name`).inputValue();await selectAssetTarget(page,kind,name);
 await page.locator(kind==='font'?'#font-file':`#asset-${kind}-file`).setInputFiles(payload);
 await page.locator(`#asset-${kind}-commit`).click();
}
async function importBundledFont(page,value,name='local-font') {
 await selectAssetTarget(page,'font',name);await page.selectOption('#bundled-font',value);await page.click('#asset-font-commit');
}

async function expectLoadedFont(page,filename) {
 assert.equal(await page.locator('[data-resource="local-font"]').count(),1);
 assert.equal(await page.locator('[data-resource="local-font"] .asset-origin').textContent(),filename);
}
async function importFontFile(page,payload) {
 await selectAssetTarget(page,'font','local-font');await page.locator('#font-file').setInputFiles(payload);await page.click('#asset-font-commit');
}

// Wait for ResizeObserver and the queued redraw, without a timing assertion.
async function waitForFullPreview(page, native = true) {
  await page.waitForFunction((native) => {
    const canvas = document.querySelector('#canvas');
    const rect = canvas.getBoundingClientRect();
    const viewport = document.querySelector('#view').getBoundingClientRect();
    const scale = native ? devicePixelRatio : 1;
    return (
      rect.width > 0 && rect.height > 0 &&
      ['left','right','top','bottom'].every(edge => Math.abs(rect[edge] - viewport[edge]) < 0.1) &&
      canvas.width === Math.round(viewport.width * scale) &&
      canvas.height === Math.round(viewport.height * scale)
    );
  }, native);
}

async function layout(page) {
  await waitForFullPreview(page);
  return page.evaluate(() => {
    const rect = document.querySelector('#canvas').getBoundingClientRect();
    const status = document.querySelector('#status').getBoundingClientRect();
    return {
      pageWidth:
        document.documentElement.scrollWidth +
        (window.innerWidth - document.documentElement.clientWidth),
      pageHeight: document.documentElement.scrollHeight,
      width: innerWidth,
      height: innerHeight,
      canvasWidth: rect.width,
      canvasHeight: rect.height,
      statusBottom: status.bottom,
    };
  });
}

async function coloredBounds(page, image) {
  return page.evaluate(
    async (data) => {
      const bitmap = await createImageBitmap(
        new Blob([new Uint8Array(data)], { type: 'image/png' }),
      );
      const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
      const ctx = canvas.getContext('2d');
      ctx.drawImage(bitmap, 0, 0);
      const pixels = ctx.getImageData(0, 0, bitmap.width, bitmap.height).data;
      let colored = 0;
      let opaque = 0;
      let warm = 0;
      let green = 0;
      let minX = bitmap.width;
      let minY = bitmap.height;
      let maxX = -1;
      let maxY = -1;
      for (let y = 0; y < bitmap.height; y++)
        for (let x = 0; x < bitmap.width; x++) {
          const i = (y * bitmap.width + x) * 4;
          if (pixels[i] + pixels[i + 1] + pixels[i + 2] > 20) {
            colored++;
            if (
              pixels[i] > 60 &&
              pixels[i] > pixels[i + 1] * 1.25 &&
              pixels[i] > pixels[i + 2] * 1.25
            )
              warm++;
            if (
              pixels[i + 1] > 40 &&
              pixels[i + 1] > pixels[i] * 1.2 &&
              pixels[i + 1] > pixels[i + 2] * 1.2
            )
              green++;
            if (pixels[i + 3] === 255) opaque++;
            minX = Math.min(minX, x);
            maxX = Math.max(maxX, x);
            minY = Math.min(minY, y);
            maxY = Math.max(maxY, y);
          }
        }
      const inset = Math.min(minX, minY, bitmap.width - 1 - maxX, bitmap.height - 1 - maxY);
      bitmap.close();
      return {
        inset,
        width: maxX - minX + 1,
        height: maxY - minY + 1,
        colored,
        opaque,
        warm,
        green,
      };
    },
    [...image],
  );
}

test('[RND-R088] workspace keeps status visible and fills the preview across viewport sizes and DPR', async () => {
  for (const deviceScaleFactor of [1, 2]) {
    const session = await openPage({ deviceScaleFactor });
    try {
      await selectSample(session.page, 'sphere.mdg');
      for (const [width, height] of [
        [1440, 900],
        [1280, 720],
        [900, 950],
        [900, 720],
        [821, 720],
        [820, 1180],
        [768, 1024],
        [390, 844],
        [360, 640],
      ]) {
        await session.page.setViewportSize({ width, height });
        const result = await layout(session.page);
        assert.equal(result.pageWidth, width, `horizontal overflow at ${width}px`);
        assert.equal(result.pageHeight, height, `vertical overflow at ${width}px`);
        assert.ok(result.canvasWidth > 0 && result.canvasHeight > 0);
        assert.ok(result.statusBottom <= height + 1);
        assert.equal(await session.page.locator('#source-state').textContent(), 'Compiled');
        if (height === 950 || width === 360) {
          if (height === 950) assert.ok(result.canvasHeight > result.canvasWidth);
          else assert.ok(result.canvasWidth > result.canvasHeight);
          const bounds = await coloredBounds(
            session.page,
            await session.page.locator('#canvas').screenshot(),
          );
          assert.ok(bounds.width > 15, 'resizing preserves a visible model');
          assert.ok(Math.abs(bounds.width - bounds.height) <= 3, 'resized sphere remains circular');
        }
      }
      await session.page.setViewportSize({ width: 667, height: 375 });
      const landscape = await layout(session.page);
      assert.equal(landscape.pageWidth, 667);
      assert.ok(landscape.statusBottom <= 376);
      await session.page.locator('#preview-heading').scrollIntoViewIfNeeded();
      assert.ok((await session.page.locator('#status').boundingBox()).y >= 0);
      assert.equal(await session.page.locator('#play').count(), 1);
      assert.equal(await session.page.locator('#timeline').count(), 1);
      assert.equal(await session.page.locator('#params').textContent(), '');
      assert.deepEqual(session.errors, []);
    } finally {
      await session.close();
    }
  }
});

test('edits, failed compilation, resize, and shortcut recovery keep preview/export state accurate', async () => {
  const session = await openPage();
  const { page } = session;
  try {
    const source = await page.locator('#editor').evaluate((e) => e.value);
    await page.locator('#editor .cm-content').fill(`${source}\n// Edited source\n`);
    await waitForState(page, 'Edited');
    assert.equal(await page.locator('#stl').isDisabled(), true);
    assert.equal(await page.locator('#png').isDisabled(), true);
    assert.match(await page.locator('#preview-note').textContent(), /Last successful render/);
    assert.equal(await page.locator('#sample').inputValue(), '');
    await page.setViewportSize({ width: 390, height: 844 });
    await layout(page);
    await waitForState(page, 'Edited');
    await page.locator('#editor .cm-content').fill(source);
    await waitForState(page, 'Compiled');
    assert.equal(await page.locator('#stl').isEnabled(), true);

    await page
      .locator('#editor .cm-content')
      .fill('startshape SCENE\nrule SCENE { NOT_A_DRAWABLE }');
    await clickAction(page, '#compile');
    await waitForState(page, 'Failed');
    assert.match(await page.locator('#diagnostics').textContent(), /EVAL-E006/);
    assert.match(
      await page.locator('#preview-note').textContent(),
      /Last successful render.*failed/,
    );
    assert.equal(await page.locator('#png').isDisabled(), true);
    await page.setViewportSize({ width: 1280, height: 720 });
    await layout(page);
    await waitForState(page, 'Failed');
    assert.match(await page.locator('#status').textContent(), /Compilation failed/);

    await page.locator('#editor .cm-content').fill(source);
    assert.equal(await page.locator('#diagnostics').isHidden(), true);
    // Failed compilation clears the library's compiled state: restoring text
    // alone cannot re-enable exports until another successful compile.
    assert.equal(await page.locator('#stl').isDisabled(), true);
    await page.keyboard.press('Control+Enter');
    await waitForState(page, 'Compiled');
    assert.equal(await page.locator('#diagnostics').isHidden(), true);
    assert.equal(await page.locator('#preview-note').isHidden(), true);
    assert.equal(await page.locator('#png').isEnabled(), true);
    assert.deepEqual(session.errors, []);
  } finally {
    await session.close();
  }
});

test('exports produce a nonempty STL and square PNG, with useful confirmation', async () => {
  const session = await openPage();
  const { page } = session;
  try {
    await selectSample(page, 'sphere.mdg');
    const stlEvent = page.waitForEvent('download');
    await clickAction(page, '#stl');
    const stl = await stlEvent;
    assert.equal(await stl.failure(), null);
    const bytes = await readFile(await browserSession.downloadPath(stl));
    const triangleCount = bytes.readUInt32LE(80);
    assert.ok(triangleCount > 0);
    assert.equal(bytes.length, 84 + triangleCount * 50);
    assert.match(await page.locator('#status').textContent(), /Exported model.stl/);

    const pngEvent = page.waitForEvent('download');
    await clickAction(page, '#png');
    const png = await pngEvent;
    assert.equal(await png.failure(), null);
    const image = await readFile(await browserSession.downloadPath(png));
    assert.equal(image.subarray(1, 4).toString(), 'PNG');
    assert.equal(image.readUInt32BE(16), 1024);
    assert.equal(image.readUInt32BE(20), 1024);
    const bounds = await coloredBounds(page, image);
    assert.ok(bounds.width > 150, 'PNG contains the rendered sphere');
    assert.ok(Math.abs(bounds.width - bounds.height) <= 2, 'sphere remains circular in PNG');
    assert.match(await page.locator('#status').textContent(), /Exported model.png/);
    assert.deepEqual(session.errors, []);
  } finally {
    await session.close();
  }
});

test('ring surface remains opaque in the canvas and PNG without an A transform', async () => {
  const session = await openPage();
  const { page } = session;
  try {
    await page.selectOption('#sample', 'ring.mdg');
    await page.waitForFunction(
      () => document.querySelector('#document-name').textContent === 'ring.mdg',
    );
    await waitForState(page, 'Compiled');
    const canvasPixels = await page.evaluate(() => {
      const canvas = document.querySelector('#canvas');
      const gl = canvas.getContext('webgl2');
      // Read in the draw's task: the context does not preserve its drawing buffer.
      document.querySelector('#compile').click();
      const pixels = new Uint8Array(canvas.width * canvas.height * 4);
      gl.readPixels(0, 0, canvas.width, canvas.height, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
      let colored = 0;
      let opaque = 0;
      for (let i = 0; i < pixels.length; i += 4) {
        if (pixels[i] + pixels[i + 1] + pixels[i + 2] <= 20) continue;
        colored++;
        if (pixels[i + 3] === 255) opaque++;
      }
      return { colored, opaque };
    });
    assert.ok(canvasPixels.colored > 1000, 'canvas contains the ring surface');
    assert.equal(canvasPixels.opaque, canvasPixels.colored, 'surface pixels are opaque');

    const pngEvent = page.waitForEvent('download');
    await clickAction(page, '#png');
    const png = await pngEvent;
    assert.equal(await png.failure(), null);
    const image = await readFile(await browserSession.downloadPath(png));
    const pngPixels = await page.evaluate(
      async (data) => {
        const bitmap = await createImageBitmap(
          new Blob([new Uint8Array(data)], { type: 'image/png' }),
        );
        const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
        const context = canvas.getContext('2d');
        context.drawImage(bitmap, 0, 0);
        const pixels = context.getImageData(0, 0, bitmap.width, bitmap.height).data;
        bitmap.close();
        let colored = 0;
        let opaque = 0;
        for (let i = 0; i < pixels.length; i += 4) {
          if (pixels[i] + pixels[i + 1] + pixels[i + 2] <= 20) continue;
          colored++;
          if (pixels[i + 3] === 255) opaque++;
        }
        return { colored, opaque };
      },
      [...image],
    );
    assert.ok(pngPixels.colored > 1000, 'PNG retains the filled ring surface');
    assert.equal(pngPixels.opaque, pngPixels.colored, 'PNG surface pixels are opaque');
    assert.deepEqual(session.errors, []);
  } finally {
    await session.close();
  }
});

test('sample and file loading update document names, including reopening the same file', async () => {
  const session = await openPage();
  const { page } = session;
  try {
    await page.selectOption('#sample', 'ring.mdg');
    await page.waitForFunction(
      () => document.querySelector('#document-name').textContent === 'ring.mdg',
    );
    await waitForState(page, 'Compiled');
    assert.equal(await page.locator('#play').isDisabled(), true);

    const source = await page.locator('#editor').evaluate((e) => e.value);
    await page.selectOption('#sample', 'sphere.mdg');
    await page.waitForFunction(
      () => document.querySelector('#document-name').textContent === 'sphere.mdg',
    );
    await waitForState(page, 'Compiled');
    for (let i = 0; i < 2; i++) {
      await page.locator('#file').setInputFiles({
        name: 'my-model.mdg',
        mimeType: 'text/plain',
        buffer: Buffer.from(source),
      });
      await waitForState(page, 'Compiled');
      assert.equal(await page.locator('#document-name').textContent(), 'my-model.mdg');
      assert.equal(await page.locator('#sample').inputValue(), '');
      assert.equal(await page.locator('#file').inputValue(), '');
    }
    await page.route('**/samples/sphere.mdg', (route) => route.abort());
    await page.selectOption('#sample', 'sphere.mdg');
    await waitForState(page, 'Load failed');
    assert.equal(await page.locator('#png').isDisabled(), true);
    assert.equal(await page.locator('#editor .cm-content').isEnabled(), true);
    await clickAction(page, '#compile');
    await waitForState(page, 'Compiled');
    assert.deepEqual(session.errors, []);
  } finally {
    await session.close();
  }
});

test('source and file controls show keyboard focus; status has live semantics', async () => {
  const session = await openPage();
  const { page } = session;
  try {
    await page.locator('#sample').focus();
    await page.keyboard.press('Tab');
    assert.equal(await page.locator('#file').evaluate((e) => e === document.activeElement), true);
    assert.equal(
      await page.locator('.file-button:has(#file)').evaluate((e) => getComputedStyle(e).outlineStyle),
      'solid',
    );
    await page.locator('#editor .cm-content').focus();
    await page.keyboard.press('ArrowRight');
    assert.equal(
      await page.locator('#editor .cm-content').evaluate((e) => getComputedStyle(e).outlineStyle),
      'solid',
    );
    assert.equal(await page.locator('#status').getAttribute('role'), 'status');
    assert.equal(await page.locator('#status').getAttribute('aria-live'), 'polite');
  } finally {
    await session.close();
  }
});

test('animation sample plays, pauses, and seeks with the timeline', async () => {
  const session = await openPage();
  const { page } = session;
  try {
    await page.locator('#file').setInputFiles({name:'animation.mdg',mimeType:'text/plain',buffer:await readFile(new URL('./fixtures/public/samples/animation.mdg',import.meta.url))});
    await page.waitForFunction(
      () =>
        document.querySelector('#editor').value.includes('Animated orbit demo') &&
        document.querySelector('#source-state').textContent === 'Compiled',
    );
    assert.equal(await page.locator('#play').isEnabled(), true);
    assert.equal(await page.locator('#timeline').isEnabled(), true);

    const initial = await page.locator('#time').textContent();
    await page.locator('#play').click();
    await page.waitForFunction(
      (before) => document.querySelector('#time').textContent !== before,
      initial,
    );
    assert.equal(await page.locator('#play').textContent(), 'Pause');
    await page.locator('#play').click();
    assert.equal(await page.locator('#play').textContent(), 'Play');

    await page.locator('#timeline').evaluate((element) => {
      element.value = '3';
      element.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await page.waitForFunction(() =>
      document.querySelector('#time').textContent.startsWith('3.00'),
    );
    const bounds = await coloredBounds(page, await page.locator('#canvas').screenshot());
    assert.ok(bounds.width > 40, 'animated scene remains visible after seeking');
    assert.deepEqual(session.errors, []);
  } finally {
    await session.close();
  }
});

test('[RND-R205] shadow controls preserve animation time and travel with a renamed scene', async () => {
  const session = await openPage();
  const { page } = session;
  try {
    const source = await readFile(new URL('./fixtures/public/samples/animation.mdg', import.meta.url));
    const open = async (name, buffer, mimeType) => {
      await page.locator('#file').setInputFiles({ name, buffer, mimeType });
      await page.waitForFunction(
        name => document.querySelector('#document-name').textContent === name, name,
      );
      await waitForState(page, 'Compiled');
    };
    await open('motion.mdg', source, 'text/plain');
    await page.locator('#timeline').evaluate(element => {
      element.value = '3';
      element.dispatchEvent(new Event('input'));
    });
    await page.click('#shadow-summary');
    assert.equal(await page.inputValue('#shadow-mode'), 'off');
    await page.selectOption('#shadow-mode', 'contact');
    await waitForState(page, 'Compiled');
    await page.fill('#shadow-ground', '-0.25');
    await page.press('#shadow-ground', 'Enter');
    await page.locator('#shadow-ground').blur();
    await waitForState(page, 'Compiled');
    assert.equal(await page.inputValue('#timeline'), '3');
    const pending = page.waitForEvent('download');
    await clickAction(page, '#save-scene');
    const bytes = await readFile(await browserSession.downloadPath(await pending));
    assert.equal(JSON.parse(bytes.toString()).render.shadows.ground, -0.25);
    await page.selectOption('#shadow-mode', 'pcss');
    await waitForState(page, 'Compiled');
    assert.ok(await page.isDisabled('#shadow-ground'));
    await open('copy.scene.json', bytes, 'application/json');
    assert.equal(await page.inputValue('#shadow-mode'), 'contact');
    assert.equal(await page.inputValue('#shadow-ground'), '-0.25');
    assert.equal(await page.inputValue('#backend'), 'webgl2');
    await open('fresh.mdg', source, 'text/plain');
    assert.equal(await page.inputValue('#shadow-mode'), 'off');
    assert.deepEqual(session.errors, []);
  } finally {
    await session.close();
  }
});

test('primitives sample plays a camera orbit and supports quarter-turn seeking', async () => {
  const session = await openPage();
  const { page } = session;
  try {
    await page.selectOption('#sample', 'primitives.mdg');
    await page.waitForFunction(
      () =>
        document.querySelector('#document-name').textContent === 'primitives.mdg' &&
        document.querySelector('#source-state').textContent === 'Compiled',
    );
    assert.equal(await page.locator('#play').isEnabled(), true);
    assert.equal(await page.locator('#timeline').isEnabled(), true);
    assert.equal(await page.locator('#time').textContent(), '0.00 / 12.00s');
    const initial = await page.locator('#canvas').screenshot();
    await page.locator('#timeline').evaluate((element) => {
      element.value = '3';
      element.dispatchEvent(new Event('input', { bubbles: true }));
    });
    assert.equal(await page.locator('#time').textContent(), '3.00 / 12.00s');
    assert.notDeepEqual(await page.locator('#canvas').screenshot(), initial);

    await page.locator('#play').click();
    await page.waitForFunction(
      () => document.querySelector('#time').textContent !== '3.00 / 12.00s',
    );
    await page.locator('#play').click();
    assert.equal(await page.locator('#play').textContent(), 'Play');
    await page.locator('#timeline').evaluate((element) => {
      element.value = '12';
      element.dispatchEvent(new Event('input', { bubbles: true }));
    });
    assert.equal(await page.locator('#time').textContent(), '12.00 / 12.00s');
    const bounds = await coloredBounds(page, await page.locator('#canvas').screenshot());
    assert.ok(bounds.width > 150 && bounds.height > 150, 'display remains framed after orbit');
    assert.deepEqual(session.errors, []);
  } finally {
    await session.close();
  }
});

test('WebGL2 unavailability explains the failure and keeps exports disabled', async () => {
  const context = await browser.newContext();
  try {
    const page = await context.newPage();
    await page.addInitScript(() => {
      const getContext = HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext = function (type, ...args) {
        return type === 'webgl2' ? null : getContext.call(this, type, ...args);
      };
    });
    await page.goto(baseURL + '/?backend=webgl2');
    await waitForState(page, 'Unavailable');
    assert.match(await page.locator('#preview-note').textContent(), /WebGL2/);
    assert.equal(await page.locator('#stl').isDisabled(), true);
    assert.equal(await page.locator('#png').isDisabled(), true);
    await clickAction(page, '#compile');
    await waitForState(page, 'Unavailable');
  } finally {
    await context.close();
  }
});

async function requireWebGPU(page, t) {
  const available = await page.evaluate(async () => Boolean(await navigator.gpu?.requestAdapter()));
  if (!available) {
    if (process.env.REQUIRE_WEBGPU === '1') assert.fail('WebGPU adapter required for this run');
    t.skip('WebGPU adapter unavailable');
  }
  return available;
}

test('WebGPU renders sphere, ring and primitives, exports PNG/STL, and plays the camera orbit', async (t) => {
  const session = await openPage({ deviceScaleFactor: 2 });
  const { page } = session;
  try {
    if (!(await requireWebGPU(page, t))) return;
    const source = await page.locator('#editor').evaluate((e) => e.value);
    await page.selectOption('#backend', 'webgpu');
    await page.waitForFunction(
      () => document.querySelector('#backend-status').textContent === 'WebGPU',
    );
    await waitForState(page, 'Compiled');
    assert.equal(await page.locator('#editor').evaluate((e) => e.value), source);
    await layout(page);
    for (const sample of ['sphere.mdg', 'ring.mdg', 'primitives.mdg']) {
      await page.selectOption('#sample', sample);
      await page.waitForFunction(
        (name) =>
          document.querySelector('#document-name').textContent === name &&
          document.querySelector('#source-state').textContent === 'Compiled',
        sample,
      );
      const screen = await coloredBounds(page, await page.locator('#canvas').screenshot());
      assert.ok(screen.width > 100 && screen.height > 100, `${sample}: filled WebGPU preview`);
      const event = page.waitForEvent('download');
      await clickAction(page, '#png');
      const image = await readFile(await browserSession.downloadPath(await event));
      assert.equal(image.readUInt32BE(16), 1024);
      const bounds = await coloredBounds(page, image);
      assert.ok(bounds.width > 150 && bounds.height > 150, `${sample}: rendered WebGPU PNG`);
      assert.equal(bounds.opaque, bounds.colored, `${sample}: opaque surface`);
      assert.ok(bounds.colored > bounds.width * bounds.height * 0.1, `${sample}: filled surface`);
    }
    const first = await page.locator('#canvas').screenshot();
    await page.locator('#timeline').evaluate((element) => {
      element.value = '3';
      element.dispatchEvent(new Event('input', { bubbles: true }));
    });
    assert.equal(await page.locator('#time').textContent(), '3.00 / 12.00s');
    assert.notDeepEqual(await page.locator('#canvas').screenshot(), first);
    await page.locator('#play').click();
    await page.waitForFunction(
      () => document.querySelector('#time').textContent !== '3.00 / 12.00s',
    );
    await page.locator('#play').click();
    const stlEvent = page.waitForEvent('download');
    await clickAction(page, '#stl');
    const stl = await readFile(await browserSession.downloadPath(await stlEvent));
    assert.ok(stl.readUInt32LE(80) > 0);
    await page.locator('#canvas').screenshot({ path: '/tmp/modeler-webgpu-webapp.png' });
    const preserved = await page.locator('#editor').evaluate((e) => e.value);
    await page.selectOption('#backend', 'webgl2');
    await waitForState(page, 'Compiled');
    assert.equal(await page.locator('#backend-status').textContent(), 'WebGL2');
    assert.equal(await page.locator('#editor').evaluate((e) => e.value), preserved);
    const glSTLEvent = page.waitForEvent('download');
    await clickAction(page, '#stl');
    assert.deepEqual(
      await readFile(await browserSession.downloadPath(await glSTLEvent)),
      stl,
      'STL is backend independent',
    );
    assert.deepEqual(session.errors, []);
  } finally {
    await session.close();
  }
});

test('WebGPU unavailable and delayed startup preserve edited source and allow explicit WebGL2 recovery', async () => {
  const context = await browser.newContext();
  try {
    await context.addInitScript(() =>
      Object.defineProperty(navigator, 'gpu', {
        value: undefined,
        configurable: true,
      }),
    );
    const page = await context.newPage();
    await page.goto(`${baseURL}/?backend=webgpu`);
    await waitForState(page, 'Unavailable');
    assert.match(await page.locator('#preview-note').textContent(), /WebGPU/);
    assert.equal(await page.locator('#backend').inputValue(), 'webgpu');
    assert.equal(await page.locator('#png').isDisabled(), true);
    const source = await page.locator('#editor').evaluate((e) => e.value);
    await page.selectOption('#backend', 'webgl2');
    await waitForState(page, 'Compiled');
    assert.equal(await page.locator('#editor').evaluate((e) => e.value), source);
    await page.locator('#show-editor').click();
    // Hold adapter acquisition, then abandon it while it is still outstanding.
    await page.evaluate(() => {
      window.finishAdapter = null;
      Object.defineProperty(navigator, 'gpu', {
        value: {
          requestAdapter: () =>
            new Promise((resolve) => {
              window.finishAdapter = resolve;
            }),
        },
        configurable: true,
      });
    });
    await page
      .locator('#editor .cm-content')
      .fill(
        'startshape S\nparam int count = 2 [1, 8]\npreset large { count = 6 }\nrule S { LINETO { x $count } }\n// preserve while switching',
      );
    await clickAction(page, '#compile');
    await waitForState(page, 'Compiled');
    await page.locator('#params input').evaluate((element) => {
      element.value = '4';
      element.dispatchEvent(new Event('input', { bubbles: true }));
    });
    const edited = await page.locator('#editor').evaluate((e) => e.value);
    await page.selectOption('#backend', 'webgpu');
    assert.equal(await page.locator('#compile').isDisabled(), true);
    assert.equal(await page.locator('#params input').isDisabled(), true);
    assert.equal(await page.locator('#presets select').isDisabled(), true);
    await page.selectOption('#backend', 'webgl2');
    await waitForState(page, 'Compiled');
    await page.evaluate(() => window.finishAdapter(null));
    await page.waitForTimeout(50);
    assert.equal(await page.locator('#backend-status').textContent(), 'WebGL2');
    assert.equal(await page.locator('#editor').evaluate((e) => e.value), edited);
    assert.equal(await page.locator('#params input').inputValue(), '4');
    assert.equal(await page.locator('#params input').isEnabled(), true);
    assert.equal(await page.locator('#png').isEnabled(), true);
  } finally {
    await context.close();
  }
});

test('tendrils sample has seeded branching tubes and a full camera orbit on both backends', async (t) => {
  const session = await openPage();
  const { page } = session;
  try {
    let firstSTL;
    for (const backend of ['webgl2', 'webgpu']) {
      if (backend === 'webgpu' && !(await requireWebGPU(page, t))) return;
      await page.selectOption('#backend', backend);
      await waitForState(page, 'Compiled');
      await page.selectOption('#sample', 'legacy/tendrils.mdg');
      await page.waitForFunction(
        () =>
          document.querySelector('#document-name').textContent === 'legacy/tendrils.mdg' &&
          document.querySelector('#source-state').textContent === 'Compiled',
      );
      assert.equal(await page.locator('#time').textContent(), '0.00 / 16.00s');
      const initial = await page
        .locator('#canvas')
        .screenshot({ path: `/tmp/modeler-tendrils-${backend}.png` });
      const screen = await coloredBounds(page, initial);
      assert.ok(
        screen.colored > 1000 && screen.width > 150 && screen.height > 150,
        'curled tubes are visible',
      );
      const stlEvent = page.waitForEvent('download');
      await clickAction(page, '#stl');
      const stl = await readFile(await browserSession.downloadPath(await stlEvent));
      assert.ok(stl.readUInt32LE(80) > 10000, 'profiled branch geometry');
      if (firstSTL) assert.deepEqual(stl, firstSTL, 'seeded geometry is backend independent');
      else firstSTL = stl;
      const pngEvent = page.waitForEvent('download');
      await clickAction(page, '#png');
      const png = await readFile(await browserSession.downloadPath(await pngEvent));
      const bounds = await coloredBounds(page, png);
      assert.ok(
        bounds.colored > 5000 && bounds.width < 1000 && bounds.height < 1000,
        'export is visible and framed',
      );
      assert.equal(bounds.colored, bounds.opaque, 'tube surfaces are opaque');
      assert.ok(bounds.warm > 100 && bounds.green > 100, 'reference green-to-orange palette');
      await page.locator('#timeline').evaluate((element) => {
        element.value = '4';
        element.dispatchEvent(new Event('input', { bubbles: true }));
      });
      assert.equal(await page.locator('#time').textContent(), '4.00 / 16.00s');
      assert.notDeepEqual(
        await page.locator('#canvas').screenshot(),
        initial,
        'camera quarter turn changes the view',
      );
      for (const time of [8, 12, 16]) {
        await page.locator('#timeline').evaluate((element, time) => {
          element.value = String(time);
          element.dispatchEvent(new Event('input', { bubbles: true }));
        }, time);
        const image = await page
          .locator('#canvas')
          .screenshot({ path: `/tmp/modeler-tendrils-${backend}-${time}.png` });
        const bounds = await coloredBounds(page, image);
        const size = await page.locator('#canvas').evaluate((canvas) => canvas.width);
        assert.ok(bounds.colored > 1000, `t=${time}: headlight keeps the scene visible`);
        assert.ok(
          bounds.width < size * 0.98 && bounds.height < size * 0.98,
          `t=${time}: all curls remain framed`,
        );
      }
      await page.locator('#timeline').evaluate((element) => {
        element.value = '4';
        element.dispatchEvent(new Event('input', { bubbles: true }));
      });

      await page.locator('#play').click();
      await page.waitForFunction(
        () => document.querySelector('#time').textContent !== '4.00 / 16.00s',
      );
      await page.locator('#play').click();
    }
    assert.deepEqual(session.errors, []);
  } finally {
    await session.close();
  }
});

test('breathing ring demonstrates profile deformation with stable topology on both backends', async (t) => {
  const session = await openPage();
  const { page } = session;
  try {
    for (const backend of ['webgl2', 'webgpu']) {
      if (backend === 'webgpu' && !(await requireWebGPU(page, t))) return;
      await page.selectOption('#backend', backend);
      await waitForState(page, 'Compiled');
      await page.selectOption('#sample', 'breathing-ring.mdg');
      await page.waitForFunction(
        () =>
          document.querySelector('#document-name').textContent === 'breathing-ring.mdg' &&
          document.querySelector('#source-state').textContent === 'Compiled',
      );
      const downloadSTL = async () => {
        const event = page.waitForEvent('download');
        await clickAction(page, '#stl');
        return readFile(await browserSession.downloadPath(await event));
      };
      const first = await downloadSTL();
      assert.equal(first.readUInt32LE(80), 1728);
      const thin = await page.locator('#canvas').screenshot({
        path: `/tmp/modeler-breathing-ring-${backend}-thin.png`,
      });
      await page.locator('#timeline').evaluate((element) => {
        element.value = '2';
        element.dispatchEvent(new Event('input', { bubbles: true }));
      });
      const thick = await downloadSTL();
      assert.equal(thick.readUInt32LE(80), 1728);
      assert.notDeepEqual(
        thick,
        first,
        'surface positions change while triangle count stays fixed',
      );
      const image = await page.locator('#canvas').screenshot({
        path: `/tmp/modeler-breathing-ring-${backend}-thick.png`,
      });
      assert.notDeepEqual(image, thin);
      assert.ok((await coloredBounds(page, image)).colored > 1000, 'deformed surface is visible');
      await page.locator('#timeline').evaluate((element) => {
        element.value = '4';
        element.dispatchEvent(new Event('input', { bubbles: true }));
      });
      assert.deepEqual(await downloadSTL(), first, 'full cycle returns to identical geometry');
      await page.locator('#play').click();
      await page.waitForFunction(
        () => document.querySelector('#time').textContent !== '4.00 / 4.00s',
      );
      await page.locator('#play').click();
    }
    assert.deepEqual(session.errors, []);
  } finally {
    await session.close();
  }
});

test('solar system plays nested orbital and spin animation on both backends', async (t) => {
  const session = await openPage();
  const { page } = session;
  try {
    let expectedSTL;
    for (const backend of ['webgl2', 'webgpu']) {
      if (backend === 'webgpu' && !(await requireWebGPU(page, t))) return;
      await page.selectOption('#backend', backend);
      await waitForState(page, 'Compiled');
      await page.selectOption('#sample', 'solar-system.mdg');
      await page.waitForFunction(
        () =>
          document.querySelector('#document-name').textContent === 'solar-system.mdg' &&
          document.querySelector('#source-state').textContent === 'Compiled',
      );
      const initial = await page.locator('#canvas').screenshot();
      await page.locator('#timeline').evaluate((element) => {
        element.value = '3';
        element.dispatchEvent(new Event('input', { bubbles: true }));
      });
      const image = await page
        .locator('#canvas')
        .screenshot({ path: `/tmp/modeler-solar-${backend}.png` });
      assert.notDeepEqual(image, initial, 'orbit/spin changes the view');
      assert.ok(
        (await coloredBounds(page, image)).colored > 1000,
        'sun and orbiting bodies are visible',
      );
      const event = page.waitForEvent('download');
      await clickAction(page, '#stl');
      const stl = await readFile(await browserSession.downloadPath(await event));
      if (expectedSTL) assert.deepEqual(stl, expectedSTL, 'posed STL is backend independent');
      else expectedSTL = stl;
      await page.locator('#play').click();
      await page.waitForFunction(
        () => document.querySelector('#time').textContent !== '3.00 / 12.00s',
      );
      await page.locator('#play').click();
    }
    assert.deepEqual(session.errors, []);
  } finally {
    await session.close();
  }
});

test('[CAM-R026] [CAM-R028] [CAM-R032] [CAM-R033] [CAM-R034] [CAM-R035] mouse orbit wheel zoom and reset work for scene cameras across backend switches', async (t) => {
  const session = await openPage();
  const { page } = session;
  try {
    const download = async (button) => {
      const event = page.waitForEvent('download');
      await clickAction(page, button);
      return readFile(await browserSession.downloadPath(await event));
    };
    for (const backend of ['webgl2', 'webgpu']) {
      if (backend === 'webgpu' && !(await requireWebGPU(page, t))) return;
      await page.selectOption('#backend', backend);
      await waitForState(page, 'Compiled');
      await page.selectOption('#sample', 'primitives.mdg');
      await page.waitForFunction(
        () =>
          document.querySelector('#document-name').textContent === 'primitives.mdg' &&
          document.querySelector('#source-state').textContent === 'Compiled',
      );
      const surface = page.locator('#canvas');
      const initial = await surface.screenshot();
      const stl = await download('#stl');
      const png = await download('#png');
      const rect = await surface.boundingBox();
      assert.ok(rect);
      await page.mouse.move(rect.x + rect.width / 2, rect.y + rect.height / 2);
      await page.mouse.down();
      await page.mouse.move(rect.x + rect.width / 2 + 90, rect.y + rect.height / 2 + 40, {
        steps: 6,
      });
      await page.mouse.up();
      const rotated = await surface.screenshot({
        path: `/tmp/modeler-orbit-${backend}.png`,
      });
      assert.notDeepEqual(rotated, initial, 'pointer drag changes the authored camera view');
      assert.deepEqual(await download('#stl'), stl, 'manual rotation leaves STL unchanged');
      assert.notDeepEqual(await download('#png'), png, 'PNG uses the interactive viewpoint');
      const originalSource = await page.locator('#editor').evaluate((e) => e.value);
      await page.locator('#editor .cm-content').fill(`${originalSource}\n// pending edit`);
      assert.equal(
        await page.locator('#reset-camera').isDisabled(),
        false,
        'last compiled preview can reset while source is edited',
      );
      await page.locator('#reset-camera').click();
      await page.locator('#editor .cm-content').fill(originalSource);
      assert.deepEqual(
        await surface.screenshot(),
        initial,
        'reset restores the authored frame exactly',
      );
      assert.deepEqual(await download('#png'), png, 'reset restores PNG viewpoint');
      await surface.evaluate((element) => {
        window.wheelCount = 0;
        element.addEventListener(
          'wheel',
          () => {
            window.wheelCount++;
          },
          { once: true },
        );
      });
      await surface.hover();
      await page.mouse.wheel(0, -180);
      await page.waitForFunction(() => window.wheelCount === 1);
      assert.notDeepEqual(
        await surface.screenshot(),
        initial,
        'wheel zoom changes scene-camera radius',
      );
      await page.locator('#reset-camera').click();
      await page.locator('#timeline').evaluate((element) => {
        element.value = '3';
        element.dispatchEvent(new Event('input', { bubbles: true }));
      });
      const animated = await surface.screenshot();
      await page.mouse.move(rect.x + rect.width / 2, rect.y + rect.height / 2);
      await page.mouse.down();
      await page.mouse.move(rect.x + rect.width / 2 + 50, rect.y + rect.height / 2, { steps: 4 });
      await page.mouse.up();
      assert.notDeepEqual(
        await surface.screenshot(),
        animated,
        'drag also applies after camera seek',
      );
      await page.locator('#reset-camera').click();
      assert.equal(await page.locator('#time').textContent(), '3.00 / 12.00s');
      assert.deepEqual(await surface.screenshot(), animated, 'reset keeps current animation time');
      // Input order must use the already-rotated view, for both camera sources.
      for (const mode of ['scene', 'host']) {
        assert.equal(await page.locator('#reset-camera').isDisabled(),true,'loop begins at reset pose');
        if (mode === 'host') {
          await page.locator('#editor .cm-content').fill(`startshape SCENE
isosurface BODY { xyz -1 1 16 function { 0.7 - x*x - 2*y*y - 3*z*z } }
rule SCENE { BODY { s 2 R 0.2 G 0.65 B 1 u 0.2 } }`);
          await clickAction(page, '#compile');
          await waitForState(page, 'Compiled');
        }
        const drag = async (dx, dy) => {
          const x = rect.x + rect.width * 0.2;
          const y = rect.y + rect.height * 0.2;
          await page.mouse.move(x, y);
          await page.mouse.down();
          await page.mouse.move(x + dx, y + dy);
          await page.mouse.up();
        };
        await drag(0, 120);
        await drag(120, 0);
        const verticalFirst = await surface.screenshot();
        await page.locator('#reset-camera').click();
        await drag(120, 0);
        await drag(0, 120);
        assert.notDeepEqual(
          await surface.screenshot(),
          verticalFirst,
          `${mode}: drag order affects current-view axes`,
        );
        await page.locator('#reset-camera').click();
        await drag(0, rect.height * 0.55);
        const pastPole = await surface.screenshot();
        await drag(0, rect.height * 0.55);
        assert.notDeepEqual(
          await surface.screenshot(),
          pastPole,
          `${mode}: vertical rotation continues beyond the first pole`,
        );
        for (let i = 0; i < 4; i++) await drag(0, rect.height * 0.5);
        const looped = await surface.screenshot({
          path: `/tmp/modeler-quaternion-${backend}-${mode}.png`,
        });
        assert.ok(
          (await coloredBounds(page, looped)).colored > 100,
          `${mode}: repeated turns still render`,
        );
        await page.locator('#reset-camera').click();
      }
      if (backend === 'webgl2')
        await surface.evaluate((element) => {
          window.previousCanvas = element;
        });
      else {
        assert.equal(
          await page.evaluate(() => window.previousCanvas.style.touchAction),
          '',
          'old helper detached before canvas replacement',
        );
        assert.equal(
          await surface.evaluate((element) => element.style.touchAction),
          'none',
          'new canvas controls attached',
        );
      }
    }
    assert.deepEqual(session.errors, []);
  } finally {
    await session.close();
  }
});

test(
  'ray tracing samples forward materials, converge, orbit and export through the wrapper',
  { timeout: 240000 },
  async (t) => {
    const app = await openPage();
    const { page, errors } = app;
    try {
      if (!(await requireWebGPU(page, t))) return;
      await page.selectOption('#sample', 'pathtracer/trace-shadows.mdg');
      await page.waitForFunction(
        () =>
          document.querySelector('#backend').value === 'pathtracer' &&
          document.querySelector('#source-state').textContent === 'Compiled',
      );
      await selectTraceOption(page, '#trace-resolution', '128');
      await selectTraceOption(page, '#trace-samples', '8');
      await waitForState(page, 'Compiled');
      await page.waitForFunction(
        () => document.querySelector('#trace-progress').dataset.complete === 'true',
      );
      assert.equal(await page.locator('#canvas').evaluate((c) => c.width), 128);
      assert.equal(await page.locator('#trace-controls').isVisible(), true);
      const before = await page
        .locator('#canvas')
        .screenshot({ path: '/tmp/trace-orbit-before.png' });
      const revision = await page.locator('#trace-progress').getAttribute('data-revision');
      const box = await page.locator('#canvas').boundingBox();
      await page.mouse.move(box.x + box.width * 0.45, box.y + box.height * 0.5);
      await page.mouse.down();
      await page.mouse.move(box.x + box.width * 0.7, box.y + box.height * 0.6, {
        steps: 5,
      });
      await page.mouse.up();
      await page.waitForFunction(
        (old) =>
          document.querySelector('#trace-progress').dataset.revision !== old &&
          document.querySelector('#trace-progress').dataset.complete === 'true',
        revision,
      );
      assert.notDeepEqual(
        await page.locator('#canvas').screenshot({ path: '/tmp/trace-orbit-after.png' }),
        before,
        'Orbit changes traced image',
      );
      for (const name of ['trace-emission.mdg', 'trace-balls.mdg', 'trace-materials.mdg']) {
        await selectSample(page, name);
        await page.waitForFunction(
          () => document.querySelector('#trace-progress').dataset.complete === 'true',
        );
        const image = await page
          .locator('#canvas')
          .screenshot({ path: `/tmp/modeler-${name}.png` });
        const bounds = await coloredBounds(page, image);
        assert.ok(bounds.colored > 50, `${name} contains visible lighting`);
        assert.equal(await page.locator('#diagnostics').isHidden(), true);
      }
      const download = page.waitForEvent('download');
      await clickAction(page, '#png');
      const png = await download;
      const bytes = await readFile(await browserSession.downloadPath(png));
      const info = await coloredBounds(page, bytes);
      assert.equal(bytes.readUInt32BE(16), 128);
      assert.equal(bytes.readUInt32BE(20), 128);
      assert.ok(info.colored > 50);
      const stlDownload = page.waitForEvent('download');
      await clickAction(page, '#stl');
      assert.ok((await readFile(await browserSession.downloadPath(await stlDownload))).length > 84);
      await page.selectOption('#backend', 'webgl2');
      await selectSample(page, 'primitives.mdg');
      assert.equal(await page.locator('#trace-controls').isHidden(), true);
      assert.deepEqual(errors, []);
    } finally {
      await app.close();
    }
  },
);

test(
  'ray tracing URL entry and unavailable WebGPU preserve source and recover explicitly',
  { timeout: 120000 },
  async (t) => {
    const context = await browser.newContext({
      viewport: { width: 800, height: 650 },
    });
    const page = await context.newPage();
    try {
      await page.addInitScript(() =>
        Object.defineProperty(navigator, 'gpu', {
          value: undefined,
          configurable: true,
        }),
      );
      await page.goto(`${baseURL}/?backend=pathtracer&sample=trace-shadows.mdg`);
      await page.waitForFunction(() =>
        document.querySelector('#backend-status').textContent.includes('unavailable'),
      );
      assert.ok((await page.locator('#editor').evaluate((e) => e.value)).includes('MATERIAL'));
      await page.selectOption('#backend', 'webgl2');
      await selectSample(page, 'primitives.mdg');
    } finally {
      await context.close();
    }
  },
);

test(
  'ray tracing deep link opens the requested scene and survives quality changes during startup',
  { timeout: 120000 },
  async (t) => {
    const context = await browser.newContext({
      viewport: { width: 1000, height: 750 },
    });
    const page = await context.newPage();
    try {
      await page.goto(`${baseURL}/?backend=pathtracer&sample=trace-balls.mdg`);
      if (!(await requireWebGPU(page, t))) return;
      await selectTraceOption(page, '#trace-resolution', '128');
      await selectTraceOption(page, '#trace-samples', '8');
      await page.waitForFunction(
        () =>
          document.querySelector('#source-state').textContent === 'Compiled' &&
          document.querySelector('#trace-progress').dataset.complete === 'true',
      );
      assert.equal(await page.locator('#backend').inputValue(), 'pathtracer');
      assert.equal(await page.locator('#document-name').textContent(), 'trace-balls.mdg');
      assert.equal(await page.locator('#canvas').evaluate((c) => c.width), 128);
      const rendered = await coloredBounds(page, await page.locator('#canvas').screenshot());
      assert.ok(rendered.colored > 50);
    } finally {
      await context.close();
    }
  },
);

test(
  'ray tracing lights unlit legacy samples and preserves their authored green color',
  { timeout: 120000 },
  async (t) => {
    const app = await openPage();
    const { page } = app;
    try {
      if (!(await requireWebGPU(page, t))) return;
      await page.selectOption('#backend', 'pathtracer');
      await selectTraceOption(page, '#trace-resolution', '128');
      await selectTraceOption(page, '#trace-samples', '8');
      await waitForState(page, 'Compiled');
      await selectSample(page, 'sphere.mdg');
      await page.waitForFunction(
        () => document.querySelector('#trace-progress').dataset.complete === 'true',
      );
      const sphere = await coloredBounds(
        page,
        await page.locator('#canvas').screenshot({ path: '/tmp/trace-legacy-sphere.png' }),
      );
      assert.ok(
        sphere.colored > 100,
        'Sphere without authored lights receives preview illumination',
      );
      await selectSample(page, 'primitives.mdg');
      await page.waitForFunction(
        () => document.querySelector('#trace-progress').dataset.complete === 'true',
      );
      const primitives = await coloredBounds(
        page,
        await page.locator('#canvas').screenshot({ path: '/tmp/trace-legacy-primitives.png' }),
      );
      assert.ok(primitives.green > 30, 'Native neutral H/L preserves the authored green sphere');
      assert.deepEqual(app.errors, []);
    } finally {
      await app.close();
    }
  },
);

test(
  'ray tracing tendrils use preview-compatible light strength with physical opt-out',
  { timeout: 180000 },
  async (t) => {
    const app = await openPage();
    const { page } = app;
    try {
      if (!(await requireWebGPU(page, t))) return;
      await page.selectOption('#backend', 'pathtracer');
      await selectTraceOption(page, '#trace-resolution', '128');
      await selectTraceOption(page, '#trace-samples', '8');
      await waitForState(page, 'Compiled');
      await selectSample(page, 'legacy/tendrils.mdg');
      await page.waitForFunction(
        () => document.querySelector('#trace-progress').dataset.complete === 'true',
      );
      const lit = await coloredBounds(
        page,
        await page.locator('#canvas').screenshot({ path: '/tmp/trace-tendrils-lit.png' }),
      );
      assert.ok(lit.colored > 100, 'Full tendrils are illuminated');
      await selectTraceOption(page, '#trace-lighting', 'physical');
      await page.waitForFunction(
        () => document.querySelector('#trace-progress').dataset.complete === 'true',
      );
      const physical = await coloredBounds(page, await page.locator('#canvas').screenshot());
      assert.ok(
        physical.colored < lit.colored / 2,
        'Scene intensities retain inverse-square attenuation',
      );
      await selectTraceOption(page, '#trace-lighting', 'preview');
      await page.waitForFunction(
        () => document.querySelector('#trace-progress').dataset.complete === 'true',
      );
      assert.deepEqual(await coloredBounds(page, await page.locator('#canvas').screenshot()), lit);
      assert.deepEqual(app.errors, []);
    } finally {
      await app.close();
    }
  },
);

test(
  'ray tracing BVH normal maps expose grid, isolation and cache costs on boxes and tendrils',
  { timeout: 180000 },
  async (t) => {
    const app = await openPage();
    const { page } = app;
    try {
      if (!(await requireWebGPU(page, t))) return;
      await selectSample(page, 'trace-normal-maps.mdg');
      await selectTraceOption(page, '#trace-resolution', '128');
      await selectTraceOption(page, '#trace-samples', '8');
      await waitForState(page, 'Compiled');
      await selectTraceOption(page, '#trace-indirect', 'bvh-normal-maps');
      await waitForState(page, 'Compiled');
      await page.locator('#trace-isolate').check();
      await waitForState(page, 'Compiled');
      for (const grid of ['4', '8']) {
        await selectTraceOption(page, '#trace-normal-grid', grid);
        await waitForState(page, 'Compiled');
        await page.waitForFunction(
          () => document.querySelector('#trace-progress').dataset.complete === 'true',
        );
        assert.match(
          await page.locator('#trace-cache').textContent(),
          /Cache .* MiB .* preparation .* clusters/,
        );
        const image = await page
          .locator('#canvas')
          .screenshot({ path: `/tmp/normal-production-boxes-${grid}.png` });
        assert.ok(
          (await coloredBounds(page, image)).colored > 50,
          'Isolated indirect light remains visible',
        );
      }
      await page.locator('#trace-isolate').uncheck();
      await waitForState(page, 'Compiled');
      const started = Date.now();
      await selectSample(page, 'legacy/tendrils.mdg');
      await page.waitForFunction(
        () => document.querySelector('#trace-progress').dataset.complete === 'true',
      );
      const image = await page
        .locator('#canvas')
        .screenshot({ path: '/tmp/normal-production-tendrils.png' });
      assert.ok(
        (await coloredBounds(page, image)).colored > 100,
        'Tendrils render with normal maps',
      );
      const stats = await page.locator('#trace-cache').textContent();
      assert.match(stats, /[1-9]\d* clusters/);
      console.log(`normal-map tendrils128/8 wall=${Date.now() - started}ms ${stats}`);
      await selectTraceOption(page, '#trace-indirect', 'stochastic');
      await waitForState(page, 'Compiled');
      await page.waitForFunction(
        () => document.querySelector('#trace-progress').dataset.complete === 'true',
      );
      assert.equal(await page.locator('#trace-normal-grid').isDisabled(), true);
      assert.equal(await page.locator('#trace-cache').textContent(), '');
      assert.deepEqual(app.errors, []);
    } finally {
      await app.close();
    }
  },
);

test(
  'ray tracing reflection targets expose candidates, suppression and combined indirect controls',
  { timeout: 300000 },
  async (t) => {
    const app = await openPage();
    const { page } = app;
    try {
      if (!(await requireWebGPU(page, t))) return;
      await selectSample(page, 'trace-mirror-targets.mdg');
      await selectTraceOption(page, '#trace-resolution', '128');
      await selectTraceOption(page, '#trace-samples', '8');
      await waitForState(page, 'Compiled');
      await selectTraceOption(page, '#trace-reflections', 'targeted-replacement');
      await waitForState(page, 'Compiled');
      await page.waitForFunction(
        () => document.querySelector('#trace-progress').dataset.complete === 'true',
      );
      assert.match(await page.locator('#trace-cache').textContent(), /Mirror targets 3/);
      assert.deepEqual(
        await page
          .locator('#trace-mirror-candidates option')
          .evaluateAll((options) => options.map((o) => o.value)),
        ['0', '1', '2', '4', '8'],
      );
      assert.equal(await page.locator('#trace-suppress-chains').isChecked(), true);
      await selectTraceOption(page, '#trace-mirror-candidates', '2');
      await waitForState(page, 'Compiled');
      await page.waitForFunction(
        () => document.querySelector('#trace-progress').dataset.complete === 'true',
      );
      const image = await page
        .locator('#canvas')
        .screenshot({ path: '/tmp/reflection-target-web.png' });
      assert.ok((await coloredBounds(page, image)).colored > 100, 'Mixed mirror scene renders');
      await page.locator('#trace-suppress-untargeted').uncheck();
      await waitForState(page, 'Compiled');
      await page.waitForFunction(
        () => document.querySelector('#trace-progress').dataset.complete === 'true',
      );
      await selectTraceOption(page, '#trace-interactions', '4');
      await waitForState(page, 'Compiled');
      await page.waitForFunction(
        () => document.querySelector('#trace-progress').dataset.complete === 'true',
      );
      await selectTraceOption(page, '#trace-indirect', 'bvh-normal-maps');
      await waitForState(page, 'Compiled');
      await page.waitForFunction(
        () => document.querySelector('#trace-progress').dataset.complete === 'true',
      );
      const stats = await page.locator('#trace-cache').textContent();
      assert.match(stats, /Cache .* Mirror targets 3/);
      await selectTraceOption(page, '#trace-reflections', 'ordinary');
      await waitForState(page, 'Compiled');
      await page.waitForFunction(
        () => document.querySelector('#trace-progress').dataset.complete === 'true',
      );
      assert.equal(await page.locator('#trace-mirror-candidates').isDisabled(), true);
      assert.equal(await page.locator('#trace-suppress-chains').isDisabled(), true);
      assert.doesNotMatch(await page.locator('#trace-cache').textContent(), /Mirror targets/);
      assert.deepEqual(app.errors, []);
    } finally {
      await app.close();
    }
  },
);

test(
  '64 mirror spheres sample supports normal maps, long paths and suppression',
  { timeout: 300000 },
  async (t) => {
    const app = await openPage();
    const { page } = app;
    try {
      if (!(await requireWebGPU(page, t))) return;
      // Seed controls before backend creation; generic control events are covered above.
      await page.evaluate(() => {
        for (const [id, value] of Object.entries({
          'trace-resolution': '128',
          'trace-samples': '8',
          'trace-interactions': '8',
          'trace-indirect': 'bvh-normal-maps',
          'trace-reflections': 'targeted-replacement',
          'trace-mirror-candidates': '8',
        }))
          document.getElementById(id).value = value;
      });
      await selectSample(page, 'trace-mirror-spheres-64.mdg');
      await page.waitForFunction(
        () => document.querySelector('#trace-progress').dataset.complete === 'true',
        undefined,
        { timeout: 180000 },
      );
      assert.equal(await page.locator('#backend').inputValue(), 'pathtracer');
      assert.equal(await page.locator('#trace-normal-grid').inputValue(), '8');
      assert.equal(await page.locator('#trace-suppress-untargeted').isChecked(), true);
      assert.equal(await page.locator('#trace-suppress-chains').isChecked(), true);
      const cache = await page.locator('#trace-cache').textContent();
      assert.match(cache, /Cache .*Mirror targets 64/);
      assert.match(cache, /[1-9]\d* clusters/);
      const image = await page
        .locator('#canvas')
        .screenshot({ path: '/tmp/mirror-spheres-64-web.png' });
      assert.ok((await coloredBounds(page, image)).colored > 100, 'Sphere crowd renders');
      assert.deepEqual(app.errors, []);
    } finally {
      await app.close();
    }
  },
);

test(
  'photon mapping prepares the 64 sphere scene with maps and long paths',
  { timeout: 300000 },
  async (t) => {
    const app = await openPage();
    const { page } = app;
    try {
      if (!(await requireWebGPU(page, t))) return;
      await page.evaluate(() => {
        for (const [id, value] of Object.entries({
          'trace-resolution': '128',
          'trace-samples': '8',
          'trace-interactions': '8',
          'trace-indirect': 'bvh-normal-maps',
          'trace-reflections': 'photon-mapping',
          'trace-photons': '16384',
          'trace-photon-radius': '0.2',
          'trace-photon-depth': '4',
        }))
          document.getElementById(id).value = value;
      });
      await selectSample(page, 'trace-mirror-spheres-64.mdg');
      await page.waitForFunction(
        () => document.querySelector('#trace-progress').dataset.complete === 'true',
        undefined,
        { timeout: 180000 },
      );
      const stats = await page.locator('#trace-cache').textContent();
      assert.match(stats, /[1-9]\d* clusters/);
      assert.match(stats, /Photons [1-9]\d* deposits \/ 16384 launches · 64 targets/);
      assert.equal(await page.locator('#trace-photons').isEnabled(), true);
      assert.equal(await page.locator('#trace-mirror-candidates').isDisabled(), true);
      assert.equal(await page.locator('#trace-suppress-chains').isDisabled(), true);
      const image = await page
        .locator('#canvas')
        .screenshot({ path: '/tmp/photon-spheres-web.png' });
      assert.ok((await coloredBounds(page, image)).colored > 100);
      console.log(`photon64 UI ${stats}`);
      await selectTraceOption(page, '#trace-reflections', 'ordinary');
      await waitForState(page, 'Compiled');
      await page.waitForFunction(
        () => document.querySelector('#trace-progress').dataset.complete === 'true',
      );
      assert.equal(await page.locator('#trace-photons').isDisabled(), true);
      assert.doesNotMatch(await page.locator('#trace-cache').textContent(), /Photons/);
      assert.deepEqual(app.errors, []);
    } finally {
      await app.close();
    }
  },
);

test(
  'metallic tendrils and planar mirrors render with photon mapping',
  { timeout: 300000 },
  async (t) => {
    const app = await openPage();
    const { page } = app;
    try {
      if (!(await requireWebGPU(page, t))) return;
      await page.evaluate(() => {
        for (const [id, value] of Object.entries({
          'trace-resolution': '128',
          'trace-samples': '8',
          'trace-interactions': '8',
          'trace-indirect': 'bvh-normal-maps',
          'trace-reflections': 'photon-mapping',
          'trace-photons': '16384',
          'trace-photon-radius': '0.2',
          'trace-photon-depth': '4',
        }))
          document.getElementById(id).value = value;
      });
      await selectSample(page, 'trace-metallic-tendrils.mdg');
      await page.waitForFunction(
        () => document.querySelector('#trace-progress').dataset.complete === 'true',
        undefined,
        { timeout: 180000 },
      );
      assert.equal(await page.locator('#backend').inputValue(), 'pathtracer');
      const stats = await page.locator('#trace-cache').textContent();
      assert.match(stats, /[1-9]\d* clusters/);
      assert.match(stats, /Photons [1-9]\d* deposits \/ 16384 launches/);
      const targets = Number(stats.match(/launches · (\d+) targets/)?.[1]);
      assert.ok(targets > 1000, 'Full metallic mesh targets are included');
      const image = await page
        .locator('#canvas')
        .screenshot({ path: '/tmp/metallic-tendrils-photons.png' });
      assert.ok((await coloredBounds(page, image)).colored > 100);
      assert.equal(await page.locator('#play').isDisabled(), true, 'Authored static camera');
      console.log(`metallic tendrils UI ${stats}`);
      await selectTraceOption(page, '#trace-reflections', 'ordinary');
      await waitForState(page, 'Compiled');
      await page.waitForFunction(
        () => document.querySelector('#trace-progress').dataset.complete === 'true',
        undefined,
        { timeout: 120000 },
      );
      const ordinary = await page
        .locator('#canvas')
        .screenshot({ path: '/tmp/metallic-tendrils-ordinary.png' });
      assert.ok((await coloredBounds(page, ordinary)).colored > 100);
      assert.doesNotMatch(await page.locator('#trace-cache').textContent(), /Photons/);
      assert.deepEqual(app.errors, []);
    } finally {
      await app.close();
    }
  },
);

test(
  '[RND-R070] [RND-R073] spike green tendrils and planar mirrors support normal maps and photons',
  { timeout: 300000 },
  async (t) => {
    const app = await openPage();
    const { page } = app;
    try {
      if (!(await requireWebGPU(page, t))) return;
      await page.evaluate(() => {
        for (const [id, value] of Object.entries({
          'trace-resolution': '128',
          'trace-samples': '8',
          'trace-interactions': '8',
          'trace-indirect': 'bvh-normal-maps',
          'trace-normal-grid': '8',
          'trace-reflections': 'ordinary',
          'trace-photons': '16384',
          'trace-photon-radius': '0.2',
          'trace-photon-depth': '4',
        }))
          document.getElementById(id).value = value;
      });
      await selectSample(page, 'trace-tendrils-mirrors.mdg');
      assert.equal(await page.locator('#backend').inputValue(), 'pathtracer');
      for (const [id, value] of Object.entries({
        'trace-resolution': '128',
        'trace-samples': '8',
        'trace-interactions': '8',
        'trace-indirect': 'bvh-normal-maps',
        'trace-reflections': 'ordinary',
      }))
        assert.equal(
          await page.locator(`#${id}`).inputValue(),
          value,
          'Sample preserves selected quality',
        );
      const complete = () =>
        page.waitForFunction(
          () => document.querySelector('#trace-progress').dataset.complete === 'true',
          undefined,
          { timeout: 180000 },
        );
      await complete();
      const ordinary = await page
        .locator('#canvas')
        .screenshot({ path: '/tmp/spike-green-tendrils-ordinary.png' });
      assert.ok(
        (await coloredBounds(page, ordinary)).green > 50,
        'Diffuse green growth remains visible',
      );
      await selectTraceOption(page, '#trace-reflections', 'photon-mapping');
      await waitForState(page, 'Compiled');
      await complete();
      const stats = await page.locator('#trace-cache').textContent();
      assert.match(stats, /[1-9]\d* clusters/);
      assert.match(stats, /Photons [1-9]\d* deposits \/ 16384 launches · 4 targets/);
      console.log(`spike green tendrils UI ${stats}`);
      const capture = async () => {
        const pending = page.waitForEvent('download');
        await clickAction(page, '#png');
        const image = await readFile(await browserSession.downloadPath(await pending));
        assert.equal(image.readUInt32BE(16), 128);
        assert.equal(image.readUInt32BE(20), 128);
        return image;
      };
      const baseline = await capture();
      assert.ok((await coloredBounds(page, baseline)).green > 50);
      await page.locator('#canvas').screenshot({ path: '/tmp/spike-green-tendrils-photons.png' });
      const bounds = await page.locator('#canvas').boundingBox();
      await page.mouse.move(bounds.x + bounds.width * 0.5, bounds.y + bounds.height * 0.5);
      await page.mouse.down();
      await page.mouse.move(bounds.x + bounds.width * 0.65, bounds.y + bounds.height * 0.55, {
        steps: 8,
      });
      await page.mouse.up();
      await complete();
      assert.equal((await capture()).equals(baseline), false, 'Orbit changes scene capture');
      await page.locator('#reset-camera').click();
      await complete();
      assert.equal((await capture()).equals(baseline), true, 'Reset restores the authored camera');
      const metallicity = page
        .locator('#params label')
        .filter({ hasText: 'metallicity' })
        .locator('input');
      assert.equal(await metallicity.inputValue(), '0');
      await openParameters(page);
      await metallicity.fill('1');
      await metallicity.dispatchEvent('input');
      await waitForState(page, 'Compiled');
      await complete();
      const metallicStats = await page.locator('#trace-cache').textContent();
      assert.ok(Number(metallicStats.match(/launches · (\d+) targets/)?.[1]) > 1000);
      assert.ok((await coloredBounds(page, await capture())).colored > 100);

      assert.deepEqual(app.errors, []);
    } finally {
      await app.close();
    }
  },
);

test('[RND-R079] [RND-R080] [RND-R081] CodeMirror tools preserve source workflow', async () => {
  const app = await openPage();
  const { page } = app;
  try {
    const content = page.getByRole('textbox', { name: 'Model source' });
    const source = () => page.locator('#editor').evaluate((e) => e.value);
    const text = 'startshape S\nrule S {\nLINETO { x 1 }\n}';
    await content.fill(text);
    assert.equal(await source(), text);
    assert.equal(await page.locator('#source-state').textContent(), 'Edited');
    assert.ok((await page.locator('.cm-line span').count()) > 0, 'Syntax highlighting visible');
    assert.ok((await page.locator('.cm-lineNumbers').count()) > 0);
    await content.press('Control+Home');
    await content.press('ArrowDown');
    await content.press('End');
    await content.press('Enter');
    assert.match(await source(), /rule S \{\n {2}\n/, 'Two-space brace indentation');
    await content.press('Control+z');
    assert.equal(await source(), text);
    await content.press('Control+f');
    assert.equal(await page.locator('.cm-search').isVisible(), true);
    await page.keyboard.press('Escape');
    await page.screenshot({ path: '/tmp/codemirror-editor.png' });
    const beforeCompile = await source();
    await content.press('Control+Enter');
    await waitForState(page, 'Compiled');
    assert.equal(await source(), beforeCompile, 'Compile shortcut does not insert a newline');
    await selectSample(page, 'sphere.mdg');
    const loaded = await source();
    await content.press('Control+z');
    assert.equal(await source(), loaded, 'Loading resets history');
    await content.focus();
    await content.press('Tab');
    assert.equal(
      await content.evaluate((e) => e.contains(document.activeElement)),
      false,
      'Tab leaves editor',
    );
    assert.deepEqual(app.errors, []);
  } finally {
    await app.close();
  }
});

test('[RND-R138] WebGPU raster environment demos share controls and preserve mode transitions', { timeout: 180000 }, async (t) => {
  const app = await openPage(); const { page } = app;
  try {
    if (!(await requireWebGPU(page, t))) return;
    await page.addInitScript(() => {
      window.rasterHostComputes = 0;
      const create = GPUDevice.prototype.createComputePipelineAsync;
      GPUDevice.prototype.createComputePipelineAsync = function (...args) { window.rasterHostComputes++; return create.apply(this, args); };
    });
    const capture = async () => {
      const pending = page.waitForEvent('download'); await clickAction(page, '#png');
      return readFile(await browserSession.downloadPath(await pending));
    };
    for (const name of ['01-studio-metals', '02-daylight-diffuse', '03-glass-gallery']) {
      const sample = `environments/${name}.scene.json`;
      await page.goto(`${baseURL}/?backend=webgpu&sample=${encodeURIComponent(sample)}`);
      await waitForState(page, 'Compiled');
      assert.equal(await page.locator('#trace-controls').evaluate(panel => panel.open), false);
      await expandRayControls(page);
      assert.equal(await page.locator('#backend').inputValue(), 'webgpu');
      assert.equal(await page.locator('#trace-controls > summary').textContent(), 'Environment controls');
      assert.equal(await page.locator('#trace-only-controls').isVisible(), false);
      assert.equal(await page.locator('#raster-environment-note').isVisible(), true);
      assert.equal(await page.evaluate(() => window.rasterHostComputes), 0, 'Raster uses render pipelines without a path tracer');
      const image = await capture();
      assert.ok((await coloredBounds(page, image)).colored > 10000);
      assert.ok(image.equals(await capture()), 'Raster PNG repeats');
      await page.locator('#canvas').screenshot({ path: `/tmp/webgpu-host-${name}.png` });
    }
    const source = await page.locator('#editor').evaluate((host) => host.value);
    const before = await capture();
    await fillTraceField(page, '#trace-environment-rotation', '90'); await page.locator('#trace-environment-rotation').dispatchEvent('change'); await waitForState(page, 'Compiled');
    assert.equal(before.equals(await capture()), false, 'Raster environment rotates');
    await fillTraceField(page, '#trace-environment-intensity', '0'); await page.locator('#trace-environment-intensity').dispatchEvent('change'); await waitForState(page, 'Compiled');
    assert.equal((await coloredBounds(page, await capture())).colored, 0, 'Raster has no hidden ambient illumination');
    await fillTraceField(page, '#trace-environment-intensity', '0.6'); await page.locator('#trace-environment-intensity').dispatchEvent('change'); await waitForState(page, 'Compiled');
    await page.locator('#trace-controls > summary').click();
    assert.equal(await page.locator('#trace-controls').evaluate((panel) => panel.open), false);
    await page.selectOption('#backend', 'pathtracer'); await waitForState(page, 'Compiled');
    assert.equal(await page.locator('#trace-controls > summary').textContent(), 'Ray-tracing controls');
    assert.equal(await page.locator('#trace-controls').evaluate((panel) => panel.open), false);
    await page.selectOption('#backend', 'webgpu'); await waitForState(page, 'Compiled');
    assert.equal(await page.locator('#trace-controls').evaluate((panel) => panel.open), false);
    assert.equal(await page.locator('#trace-environment-intensity').inputValue(), '0.6');
    assert.equal(await page.locator('#trace-environment-rotation').inputValue(), '90');
    assert.equal(await page.locator('#editor').evaluate((host) => host.value), source);
    await page.locator('#trace-controls > summary').click();
    await selectSample(page, 'sphere.mdg');
    assert.equal(await page.locator('#backend').inputValue(), 'webgpu');
    assert.equal(await page.locator('#trace-controls').isVisible(), false);
    await selectSample(page, 'environments/01-studio-metals.scene.json');
    assert.equal(await page.locator('#backend').inputValue(), 'webgpu', 'Selector honours current raster mode');
    assert.equal(await page.locator('#trace-environment-name').textContent(), 'Studio');
    assert.deepEqual(app.errors, []);
  } finally { await app.close(); }
});

test('[RND-R129] [RND-R130] [RND-R131] environment demos load atomically and expose real mapped lighting controls', { timeout: 240000 }, async (t) => {
  const app = await openPage();
  const { page } = app;
  const demos = ['01-studio-metals', '02-daylight-diffuse', '03-glass-gallery'];
  const sample = (name) => `environments/${name}.scene.json`;
  const source = () => page.locator('#editor').evaluate((host) => host.value);
  const complete = () => page.waitForFunction(() => document.querySelector('#trace-progress').dataset.complete === 'true', undefined, { timeout: 60000 });
  const capture = async () => {
    const pending = page.waitForEvent('download');
    await clickAction(page, '#png');
    return readFile(await browserSession.downloadPath(await pending));
  };
  const change = async (id, value) => {
    await expandRayControls(page);
    await page.locator(id).fill(value);
    await page.locator(id).dispatchEvent('change');
    await waitForState(page, 'Compiled');
    await complete();
  };
  try {
    assert.equal(await page.locator('#sample option[value^="environments/"]').count(), 3, 'Three environment demos are selectable');
    if (!(await requireWebGPU(page, t))) return;
    await page.evaluate(() => {
      document.querySelector('#trace-resolution').value = '128';
      document.querySelector('#trace-samples').value = '8';
      document.querySelector('#trace-interactions').value = '8';
    });
    await page.selectOption('#backend','pathtracer'); await waitForState(page,'Compiled');
    await complete();
    await page.evaluate(() => {
      window.environmentDemoTextures = 0;
      window.environmentDemoLightCounts = [];
      const createTexture = GPUDevice.prototype.createTexture;
      GPUDevice.prototype.createTexture = function (descriptor) {
        if (descriptor.label === 'modeler-environment') window.environmentDemoTextures++;
        return createTexture.call(this, descriptor);
      };
      const write = GPUQueue.prototype.writeBuffer;
      GPUQueue.prototype.writeBuffer = function (buffer, offset, data, ...rest) {
        if ((buffer.usage & GPUBufferUsage.UNIFORM) && data instanceof Float32Array && data.length === 72)
          window.environmentDemoLightCounts.push(data[67]);
        return write.call(this, buffer, offset, data, ...rest);
      };
    });
    for (const name of demos) {
      const allocations = await page.evaluate(() => window.environmentDemoTextures);
      await selectSample(page, sample(name));
      await complete();
      assert.equal(await page.locator('#backend').inputValue(), 'pathtracer');
      assert.equal(await page.locator('#trace-environment-name').textContent(), name === '02-daylight-diffuse' ? 'Daylight' : 'Studio');
      assert.equal(await page.locator('#trace-environment-intensity').isEnabled(), true);
      assert.ok(await page.evaluate(() => window.environmentDemoTextures) > allocations, 'Selecting another demo replaces the immutable environment texture');
      assert.match(await source(), /startshape SCENE/);
      const image = await capture();
      const bounds = await coloredBounds(page, image);
      assert.ok(bounds.colored > 10000, `${name} shows the HDR-lit scene/background`);
      assert.ok(image.equals(await capture()), 'Fixed-budget environment PNG exports repeat');
      await page.locator('#canvas').screenshot({ path: `/tmp/environment-demo-${name}.png` });
    }
    assert.ok(await page.evaluate(() => window.environmentDemoLightCounts.length > 0 && window.environmentDemoLightCounts.every((count) => count === 0)), 'Environment demos have no injected or authored LIGHTs');
    const before = await capture();
    await change('#trace-environment-rotation', '90');
    assert.equal(before.equals(await capture()), false, 'Rotation changes the mapped view');
    await change('#trace-environment-intensity', '0');
    assert.equal((await coloredBounds(page, await capture())).colored, 0, 'No ambient/preview light remains at intensity zero');
    await selectTraceOption(page, '#trace-lighting', 'physical'); await complete();
    await selectTraceOption(page, '#trace-lighting', 'preview'); await complete();
    assert.equal(await page.evaluate(() => window.environmentDemoLightCounts.at(-1)), 0, 'Lighting selector keeps the live preview free of injected LIGHTs before PNG capture');
    assert.equal((await coloredBounds(page, await capture())).colored, 0, 'Lighting selector cannot inject preview LIGHTs into an environment scene');
    await change('#trace-environment-intensity', '0.35');
    assert.equal(await page.locator('#trace-environment-intensity').inputValue(), '0.35', 'Off-step values inside range are valid');
    assert.ok((await coloredBounds(page, await capture())).colored > 1000);
    const retainedSource = await source();
    await page.evaluate(() => { window.environmentAcceptedCanvas = document.querySelector('#canvas'); });
    for (const [id, value, accepted] of [
      ['#trace-environment-intensity', '11', '0.35'],
      ['#trace-environment-intensity', '', '0.35'],
      ['#trace-environment-rotation', '-1', '90'],
    ]) {
      await page.locator(id).fill(value);
      await page.locator(id).dispatchEvent('change');
      assert.equal(await page.locator(id).inputValue(), accepted);
      assert.equal(await page.evaluate(() => window.environmentAcceptedCanvas === document.querySelector('#canvas')), true, 'Invalid environment control preserves backend');
    }
    await selectTraceOption(page, '#trace-samples', '16');
    await waitForState(page, 'Compiled');
    await complete();
    assert.equal(await source(), retainedSource);
    assert.equal(await page.locator('#trace-environment-intensity').inputValue(), '0.35');
    const editedSource = `${await source()}\n// Environment retained after editing\n`;
    await page.getByRole('textbox', { name: 'Model source' }).fill(editedSource);
    await clickAction(page, '#compile'); await waitForState(page, 'Compiled'); await complete();
    assert.equal(await page.locator('#trace-environment-name').textContent(), 'Studio');
    assert.equal(await page.locator('#trace-environment-rotation').inputValue(), '90');
    await page.selectOption('#backend', 'webgl2'); await waitForState(page, 'Compiled');
    assert.equal(await page.locator('#trace-environment-rotation').inputValue(), '90');
    assert.ok((await coloredBounds(page, await capture())).colored > 10000);
    await page.selectOption('#backend', 'pathtracer'); await waitForState(page, 'Compiled'); await complete();
    assert.equal(await page.locator('#trace-environment-rotation').inputValue(), '90');
    await page.click('#show-editor');
    assert.equal(await page.locator('#trace-environment-intensity').inputValue(), '0.35');
    await page.click('#show-editor');

    // Failed dependency preparation preserves the accepted source, map and canvas.
    await page.route('**/environments/daylight.hdr', (route) => route.fulfill({ status: 500, body: 'unavailable' }));
    await page.evaluate(() => { window.environmentAcceptedCanvas = document.querySelector('#canvas'); });
    await page.selectOption('#sample', sample(demos[1]));
    await waitForState(page, 'Load failed');
    assert.equal(await source(), editedSource);
    assert.equal(await page.locator('#trace-environment-name').textContent(), 'Studio');
    assert.equal(await page.locator('#trace-environment-intensity').inputValue(), '0.35');
    assert.equal(await page.evaluate(() => window.environmentAcceptedCanvas === document.querySelector('#canvas')), true);
    assert.equal(await page.getByRole('textbox', { name: 'Model source' }).isEnabled(), true);
    await page.unroute('**/environments/daylight.hdr');

    await page.route('**/environments/daylight.hdr', (route) => route.fulfill({ status: 200, body: 'not a Radiance image' }));
    await page.selectOption('#sample', sample(demos[1])); await waitForState(page, 'Load failed');
    assert.equal(await source(), editedSource, 'Malformed HDR preserves accepted source');
    assert.equal(await page.locator('#trace-environment-name').textContent(), 'Studio');
    assert.equal(await page.locator('#trace-environment-intensity').inputValue(), '0.35');
    await page.unroute('**/environments/daylight.hdr');

    // A delayed failed request cannot replace a newer plain sample.
    let release;
    await page.route('**/environments/daylight.hdr', async (route) => {
      await new Promise((resolve) => { release = resolve; });
      await route.fulfill({ status: 500, body: 'late failure' });
    });
    const delayed = page.waitForRequest('**/environments/daylight.hdr');
    await page.selectOption('#sample', sample(demos[1])); await delayed;
    await selectSample(page, 'sphere.mdg');
    const plainSource = await source();
    release(); await page.waitForLoadState('networkidle');
    assert.equal(await source(), plainSource);
    assert.equal(await page.locator('#source-state').textContent(), 'Compiled');
    assert.equal(await page.locator('#trace-environment-name').textContent(), 'None');
    assert.equal(await page.locator('#trace-environment-intensity').isDisabled(), true);
    assert.equal(await page.locator('#trace-environment-rotation').isDisabled(), true);
    await page.unroute('**/environments/daylight.hdr');

    // A delayed successful request cannot replace a newer demo either.
    await page.route('**/environments/daylight.hdr', async (route) => {
      await new Promise((resolve) => { release = resolve; });
      await route.continue();
    });
    const lateSuccess = page.waitForRequest('**/environments/daylight.hdr');
    await page.selectOption('#sample', sample(demos[1])); await lateSuccess;
    await selectSample(page, sample(demos[0]));
    release(); await page.waitForLoadState('networkidle'); await complete();
    assert.equal(await page.locator('#document-name').textContent(), sample(demos[0]));
    assert.equal(await page.locator('#trace-environment-name').textContent(), 'Studio');
    await page.unroute('**/environments/daylight.hdr');

    for (const name of demos) {
      await page.goto(`${baseURL}/?backend=pathtracer&sample=${encodeURIComponent(sample(name))}`);
      await waitForState(page, 'Compiled');
      assert.equal(await page.locator('#sample').inputValue(), sample(name));
      assert.equal(await page.locator('#backend').inputValue(), 'pathtracer');
      assert.equal(await page.locator('#trace-environment-name').textContent(), name === demos[1] ? 'Daylight' : 'Studio');
    }
    await page.locator('#file').setInputFiles({ name: 'plain.mdg', mimeType: 'text/plain', buffer: Buffer.from('startshape FILE\nrule FILE { BALL }') });
    await waitForState(page, 'Compiled');
    assert.equal(await page.locator('#document-name').textContent(), 'plain.mdg');
    assert.equal(await page.locator('#trace-environment-name').textContent(), 'None');
    assert.equal(await page.locator('#trace-environment-intensity').isDisabled(), true);
    assert.deepEqual(app.errors, []);
  } finally { await app.close(); }
});

test('[RND-R132] [RND-R133] control panel disclosures preserve fonts, rendering and responsive space', { timeout: 180000 }, async (t) => {
  const app = await openPage();
  const { page } = app;
  try {
    const fontPanel = page.locator('#assets-pane');
    const fontSummary = page.locator('#show-assets');
    const rayPanel = page.locator('#trace-controls');
    const raySummary = page.locator('#trace-controls > summary');
    assert.equal(await page.locator('#source-pane #font-controls').count(),0);
    assert.equal(await fontPanel.isVisible(),false);
    assert.equal(await rayPanel.evaluate(panel=>panel.open),false);
    assert.equal(await raySummary.isVisible(),false);
    await fontSummary.click();
    let fontRequests=0;let releaseFont;
    await page.route('**/fonts/open-sans/OpenSans-Bold.ttf',async route=>{fontRequests++;await new Promise(resolve=>{releaseFont=resolve;});await route.continue();});
    const request=page.waitForRequest('**/fonts/open-sans/OpenSans-Bold.ttf');
    await importBundledFont(page,'OpenSans-Bold.ttf');await request;
    await fontSummary.click();assert.equal(await page.locator('#font-controls').isVisible(),false);
    releaseFont();await page.waitForFunction(()=>document.querySelector('#font-status').textContent.includes('Loaded OpenSans-Bold.ttf'));
    await fontSummary.focus();await fontSummary.press('Enter');
    assert.equal(await page.locator('#bundled-font').inputValue(),'');await expectLoadedFont(page,'OpenSans-Bold.ttf');
    await page.click('#show-editor');
    const content=page.getByRole('textbox',{name:'Model source'});const initial=await page.locator('#editor').evaluate(host=>host.value);
    await content.fill(initial+'\n// asset visibility edit');await fontSummary.click();await fontSummary.press('Space');
    assert.equal(await fontPanel.isVisible(),false);
    for(let i=0;i<8;i++){await page.keyboard.press('Tab');assert.equal(await page.locator('#font-controls').evaluate(body=>body.contains(document.activeElement)),false);}
    await page.click('#show-editor');await content.focus();await content.press('Control+z');
    assert.equal(await page.locator('#editor').evaluate(host=>host.value),initial);
    assert.equal(fontRequests,1);await page.unroute('**/fonts/open-sans/OpenSans-Bold.ttf');

    if (!(await requireWebGPU(page, t))) return;
    await page.evaluate(() => {
      document.querySelector('#trace-resolution').value = '128';
      document.querySelector('#trace-samples').value = '16';
    });
    await page.selectOption('#backend','pathtracer'); await waitForState(page,'Compiled');
    await selectSample(page, 'environments/01-studio-metals.scene.json');
    await expandRayControls(page);
    for (const [id, value] of [['#trace-environment-intensity', '0.7'], ['#trace-environment-rotation', '45']]) {
      await page.locator(id).fill(value); await page.locator(id).dispatchEvent('change');
      await waitForState(page, 'Compiled');
    }
    await page.waitForFunction(() => document.querySelector('#trace-progress').dataset.complete === 'true');
    const settings = () => page.evaluate(() => Object.fromEntries(
      ['bundled-font', 'trace-resolution', 'trace-samples', 'trace-interactions', 'trace-environment-intensity', 'trace-environment-rotation']
        .map((id) => [id, document.getElementById(id).value]),
    ));
    const acceptedSettings = await settings();
    const acceptedSource = await page.locator('#editor').evaluate((host) => host.value);
    await page.evaluate(() => {
      window.panelCanvas = document.querySelector('#canvas');
      window.panelEditor = document.querySelector('#editor .cm-editor');
      window.panelPipelines = 0; window.panelMapTextures = 0;
      const pipeline = GPUDevice.prototype.createComputePipelineAsync;
      GPUDevice.prototype.createComputePipelineAsync = function (...args) {
        window.panelPipelines++; return pipeline.apply(this, args);
      };
      const texture = GPUDevice.prototype.createTexture;
      GPUDevice.prototype.createTexture = function (descriptor) {
        if (descriptor.label === 'modeler-environment') window.panelMapTextures++;
        return texture.call(this, descriptor);
      };
    });
    const before = (await page.locator('#view').boundingBox()).height;
    await raySummary.press('Space');
    assert.equal(await rayPanel.evaluate((panel) => panel.open), false);
    assert.equal(await page.locator('#trace-control-fields').isVisible(), false);
    assert.equal(await raySummary.isVisible(), true);
    assert.equal(await raySummary.evaluate((summary) => summary === document.activeElement), true);
    assert.ok((await page.locator('#view').boundingBox()).height > before, 'Collapsing ray controls frees preview space');
    for (let tab = 0; tab < 8; tab++) {
      await page.keyboard.press('Tab');
      assert.equal(await page.locator('#trace-control-fields').evaluate((body) => body.contains(document.activeElement)), false);
    }
    await raySummary.press('Enter');
    assert.deepEqual(await settings(), acceptedSettings);
    await raySummary.click(); await fontSummary.click();
    await page.click('#show-editor');
    assert.equal(await fontSummary.isVisible(), true);
    assert.equal(await raySummary.isVisible(), true);
    await page.click('#show-editor');
    assert.equal(await fontPanel.isVisible(), false);
    assert.equal(await rayPanel.evaluate((panel) => panel.open), false);
    for (const [width, height] of [[1440, 900], [390, 844], [360, 640], [667, 375]]) {
      await page.setViewportSize({ width, height });
      await raySummary.scrollIntoViewIfNeeded();
      await page.waitForFunction(() => {
        const canvas = document.querySelector('#canvas');
        const rect = canvas.getBoundingClientRect();
        const viewport = document.querySelector('#view').getBoundingClientRect();
        return rect.width > 0 && Math.abs(rect.width - rect.height) < 1 && rect.width <= viewport.width && rect.height <= viewport.height && canvas.width === 128 && canvas.height === 128;
      });
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, 'Collapsed panels do not create horizontal overflow');
      assert.ok((await page.locator('#view').boundingBox()).height > 25);
    }
    assert.deepEqual(await settings(), acceptedSettings);
    assert.equal(await page.locator('#editor').evaluate((host) => host.value), acceptedSource);
    assert.equal(await page.locator('#font-status').textContent(), 'No font selected');
    assert.deepEqual(await page.evaluate(() => ({
      sameCanvas: window.panelCanvas === document.querySelector('#canvas'),
      sameEditor: window.panelEditor === document.querySelector('#editor .cm-editor'),
      pipelines: window.panelPipelines, mapTextures: window.panelMapTextures,
    })), { sameCanvas: true, sameEditor: true, pipelines: 0, mapTextures: 0 });
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.selectOption('#backend', 'webgl2'); await waitForState(page, 'Compiled');
    assert.equal(await raySummary.isVisible(), true);
    assert.equal(await raySummary.textContent(), 'Environment controls');
    assert.equal(await rayPanel.evaluate((panel) => panel.open), false);
    await page.selectOption('#backend', 'pathtracer'); await waitForState(page, 'Compiled');
    assert.equal(await raySummary.isVisible(), true);
    assert.equal(await rayPanel.evaluate((panel) => panel.open), false);
    assert.deepEqual(await settings(), acceptedSettings);
    await raySummary.press('Enter');
    assert.equal(await page.locator('#trace-control-fields').isVisible(), true);
    await raySummary.click();
    await page.screenshot({ path: '/tmp/control-panels-collapsed.png' });
    await page.reload(); await waitForState(page, 'Compiled');
    assert.equal(await fontPanel.isVisible(), false);
    assert.equal(await rayPanel.evaluate((panel) => panel.open), false);
    assert.deepEqual(app.errors, []);
  } finally { await app.close(); }
});

test('[RND-R128] editor visibility preserves workflow and expands preview across layouts', async () => {
  const app = await openPage();
  const { page } = app;
  try {
    const toggle = page.locator('#show-editor');
    assert.equal(await toggle.count(), 1, 'Editor button controls source visibility');
    assert.equal(await page.locator('#toggle-editor').count(), 0, 'No separate hide/show control');
    assert.equal(await toggle.getAttribute('aria-controls'), 'source-pane');
    assert.equal(await toggle.getAttribute('aria-pressed'), 'true');
    assert.equal(await page.getByRole('button', { name: 'Editor', exact: true }).count(), 1);
    const content = page.getByRole('textbox', { name: 'Model source' });
    const source = () => page.locator('#editor').evaluate((host) => host.value);
    const initial = 'startshape S\nrule S { BALL }';
    await content.fill(initial);
    await clickAction(page, '#compile');
    await waitForState(page, 'Compiled');
    const edited = `${initial}\n// visibility edit`;
    await content.fill(edited);
    await content.press('Control+Home');
    await content.press('Shift+ArrowRight');
    await page.evaluate(() => {
      const state = window.editorVisibilityWitness = {
        canvas: document.querySelector('#canvas'), editor: document.querySelector('#editor .cm-editor'),
        programs: 0, uploads: 0,
        createProgram: WebGL2RenderingContext.prototype.createProgram,
        bufferData: WebGL2RenderingContext.prototype.bufferData,
      };
      WebGL2RenderingContext.prototype.createProgram = function (...args) {
        state.programs++; return state.createProgram.apply(this, args);
      };
      WebGL2RenderingContext.prototype.bufferData = function (...args) {
        state.uploads++; return state.bufferData.apply(this, args);
      };
    });
    await toggle.press('Space');
    assert.equal(await toggle.textContent(), 'Editor');
    assert.equal(await page.locator('#show-gallery').getAttribute('aria-pressed'), 'false');
    assert.equal(await toggle.getAttribute('aria-pressed'), 'false');
    assert.equal(await page.locator('#source-pane').isVisible(), false);
    assert.equal(await content.count(), 0, 'Hidden source is absent from accessible textbox queries');
    assert.equal(await toggle.evaluate((button) => button === document.activeElement), true);
    assert.equal(await source(), edited);
    assert.equal(await page.locator('#source-state').textContent(), 'Edited');
    assert.equal(await page.locator('#stl').isDisabled(), true);
    await toggle.press('Enter');
    await content.focus();
    await page.keyboard.insertText('S');
    assert.equal(await source(), `S${edited.slice(1)}`, 'Editor selection survives hiding and restoring');
    await content.press('Control+z');
    assert.equal(await source(), edited, 'Undo survives hiding and restoring');
    await content.press('Control+z');
    assert.equal(await source(), initial);
    assert.equal(await page.locator('#source-state').textContent(), 'Compiled');
    assert.equal(await page.locator('#stl').isEnabled(), true);

    for (const [width, height] of [[1440, 900], [390, 844], [360, 640], [667, 375]]) {
      await page.setViewportSize({ width, height });
      await toggle.click();
      assert.equal(await page.locator('#source-pane').isVisible(), false);
      const bounds = await page.evaluate(() => {
        const layout = document.querySelector('.layout').getBoundingClientRect();
        const preview = document.querySelector('.view-pane').getBoundingClientRect();
        return { width: Math.abs(layout.width - preview.width), height: Math.abs(layout.height - preview.height), x: Math.abs(layout.x - preview.x), y: Math.abs(layout.y - preview.y) };
      });
      assert.ok(Object.values(bounds).every((gap) => gap < 1), `Preview fills layout at ${width}x${height}: ${JSON.stringify(bounds)}`);
      await layout(page);
      for (let tab = 0; tab < 8; tab++) {
        await page.keyboard.press('Tab');
        assert.equal(await page.locator('#source-pane').evaluate((pane) => pane.contains(document.activeElement)), false);
      }
      await toggle.click();
      assert.equal(await page.locator('#source-pane').isVisible(), true);
      assert.equal(await source(), initial);
    }
    const witness = await page.evaluate(() => {
      const state = window.editorVisibilityWitness;
      WebGL2RenderingContext.prototype.createProgram = state.createProgram;
      WebGL2RenderingContext.prototype.bufferData = state.bufferData;
      return { sameCanvas: state.canvas === document.querySelector('#canvas'), sameEditor: state.editor === document.querySelector('#editor .cm-editor'), programs: state.programs, uploads: state.uploads };
    });
    assert.deepEqual(witness, { sameCanvas: true, sameEditor: true, programs: 0, uploads: 0 });

    await page.setViewportSize({ width: 1440, height: 900 });
    await content.fill('startshape MISSING');
    await clickAction(page, '#compile');
    await waitForState(page, 'Failed');
    const diagnostics = await page.locator('#diagnostics').textContent();
    assert.ok(diagnostics.length > 0);
    await toggle.click();
    assert.equal(await page.locator('#diagnostics').isVisible(), false);
    await toggle.click();
    assert.equal(await page.locator('#diagnostics').isVisible(), true);
    assert.equal(await page.locator('#diagnostics').textContent(), diagnostics);
    await page.locator('#file').setInputFiles({name:'animation.mdg',mimeType:'text/plain',buffer:await readFile(new URL('./fixtures/public/samples/animation.mdg',import.meta.url))});
    await waitForState(page,'Compiled');
    await page.click('#play');
    await toggle.click();
    assert.equal(await page.locator('#play').textContent(), 'Pause', 'Hiding preserves playback');
    await toggle.click();
    assert.equal(await page.locator('#play').textContent(), 'Pause', 'Restoring preserves playback');
    await page.click('#play');
    assert.deepEqual(app.errors, []);
    await page.screenshot({ path: '/tmp/editor-visible.png' });
    await toggle.click();
    await page.screenshot({ path: '/tmp/editor-hidden.png' });
    await page.reload();
    await waitForState(page, 'Compiled');
    assert.equal(await page.locator('#source-pane').isVisible(), false, 'Reload starts with Gallery visible');
    assert.equal(await page.locator('#gallery-pane').isVisible(), true);
    await page.locator('#show-editor').click();
    assert.equal(await page.locator('#source-pane').isVisible(), true);
  } finally { await app.close(); }
});

test(
  '[RND-R085] glossiness scenes render sharp and rough metals with photon-safe controls',
  { timeout: 300000 },
  async (t) => {
    const app = await openPage();
    const { page } = app;
    try {
      if (!(await requireWebGPU(page, t))) return;
      await page.evaluate(() => {
        for (const [id, v] of Object.entries({
          'trace-resolution': '128',
          'trace-samples': '16',
          'trace-interactions': '4',
          'trace-indirect': 'bvh-normal-maps',
          'trace-reflections': 'photon-mapping',
          'trace-photons': '16384',
        }))
          document.getElementById(id).value = v;
      });
      await selectSample(page, 'trace-glossiness.mdg');
      const complete = () =>
        page.waitForFunction(
          () => document.querySelector('#trace-progress').dataset.complete === 'true',
          undefined,
          { timeout: 180000 },
        );
      await complete();
      const image = await page
        .locator('#canvas')
        .screenshot({ path: '/tmp/glossiness-comparison.png' });
      assert.ok((await coloredBounds(page, image)).colored > 100);
      assert.match(await page.locator('#trace-cache').textContent(), /launches · 1 targets/);
      await selectSample(page, 'trace-tendrils-mirrors.mdg');
      await complete();
      for (const [name, value] of [
        ['metallicity', '1'],
        ['glossiness', '0.6'],
      ]) {
        const control = page.locator('#params label').filter({ hasText: name }).locator('input');
        await openParameters(page);
        await control.fill(value);
        await control.dispatchEvent('input');
        await waitForState(page, 'Compiled');
        await complete();
      }
      assert.match(await page.locator('#trace-cache').textContent(), /launches · 4 targets/);
      const rough = await page
        .locator('#canvas')
        .screenshot({ path: '/tmp/glossy-green-tendrils.png' });
      assert.ok((await coloredBounds(page, rough)).colored > 100);
      assert.deepEqual(app.errors, []);
    } finally {
      await app.close();
    }
  },
);

test('local font picker binds glyph profiles and retains valid binding after errors', async () => {
  const session = await openPage();
  const { page, errors } = session;
  let writes = 0;
  page.on('request', (r) => {
    if (r.method() !== 'GET') writes++;
  });
  try {
    await page.locator('#file').setInputFiles({name:'glyph-profile.mdg',mimeType:'text/plain',buffer:Buffer.from('startshape S\nrule S { R .3 G .8 B .55 MOVETO {x -.5 y -.5} LINETO(P) {z .1} }\nrule P {GLYPHS("local-font","B",.002) CAP}')});
    await page.waitForFunction(
      () => document.querySelector('#document-name').textContent === 'glyph-profile.mdg',
    );
    await page.waitForFunction(() => document.body.textContent.includes('not bound'));
    const buffer = await readFile(
      new URL('../../modeler-v2/test/fixtures/fonts/profile.otf', import.meta.url),
    );
    await importFontFile(page,{ name: 'profile.otf', mimeType: 'font/otf', buffer });
    await page.waitForFunction(() =>
      document.querySelector('#font-status').textContent.includes('Loaded profile.otf'),
    );
    await waitForState(page, 'Compiled');
    const initial = await page
      .locator('#canvas')
      .screenshot({ path: '/tmp/glyph-profile-native.png' });
    const bounds = await coloredBounds(page, initial);
    assert.ok(bounds.colored > 1000);
    await importFontFile(page,{
      name: 'broken.ttf',
      mimeType: 'font/ttf',
      buffer: Buffer.from('invalid'),
    });
    await page.waitForFunction(() =>
      document.querySelector('#font-status').textContent.includes('broken.ttf:'),
    );
    await clickAction(page, '#compile');
    await waitForState(page, 'Compiled');
    assert.equal(writes, 0);
    assert.deepEqual(errors, []);
  } finally {
    await session.close();
  }
});

test('[RND-R087] bundled font selection and extruded text work without local files', async () => {
  const session = await openPage();
  const {page, errors} = session;
  page.setDefaultTimeout(25000);
  try {
    const fontRequests=[];
    page.on('request',r=>{if(r.url().includes('/fonts/'))fontRequests.push(r.url());});
    assert.equal(await page.locator('#bundled-font').inputValue(),'');
    assert.equal(await page.evaluate(()=>performance.getEntriesByType('resource').some(r=>r.name.includes('/fonts/open-sans/'))),false);
    await page.selectOption('#sample','extruded-text.mdg');
    await page.waitForFunction(()=>document.querySelector('#document-name').textContent==='extruded-text.mdg');
    await waitForState(page,'Compiled');
    assert.equal(await page.locator('#bundled-font').inputValue(),'');await expectLoadedFont(page,'OpenSans-Bold.ttf');
    for(const name of ['OpenSans-Regular.ttf','OpenSans-Italic.ttf','OpenSans-Bold.ttf','OpenSans_Condensed-Regular.ttf']) {
      await importBundledFont(page,name);
      await page.waitForFunction(name=>document.querySelector('#font-status').textContent.includes(`Loaded ${name}`),name);
      await waitForState(page,'Compiled');
      assert.ok((await coloredBounds(page,await page.locator('#canvas').screenshot())).colored>500);
    }
    assert.ok(fontRequests.every(url=>url.startsWith(baseURL)));
    await page.locator('#canvas').screenshot({path:'/tmp/open-sans-extruded-native.png'});
    await page.route('**/fonts/open-sans/OpenSans-Italic.ttf',route=>route.fulfill({status:500,body:'unavailable'}));
    await importBundledFont(page,'OpenSans-Italic.ttf');
    await page.waitForFunction(()=>document.querySelector('#font-status').textContent.includes('HTTP 500'));
    await clickAction(page, '#compile');await waitForState(page,'Compiled');
    await page.unroute('**/fonts/open-sans/OpenSans-Italic.ttf');
    // A delayed bundled completion must not replace a later choice.
    await page.route('**/fonts/open-sans/OpenSans-Regular.ttf',async route=>{
      await new Promise(resolve=>setTimeout(resolve,250));await route.continue();
    });
    await importBundledFont(page,'OpenSans-Regular.ttf');
    await importBundledFont(page,'OpenSans-Bold.ttf');
    await page.waitForFunction(()=>document.querySelector('#font-status').textContent.includes('Loaded OpenSans-Bold.ttf'));
    await page.waitForTimeout(400);
    assert.match(await page.locator('#font-status').textContent(),/Loaded OpenSans-Bold.ttf/);
    await page.reload();await waitForState(page,'Compiled');
    assert.equal(await page.locator('#bundled-font').inputValue(),'');await expectLoadedFont(page,'OpenSans-Bold.ttf');
    let releaseBold;
    const boldGate=new Promise(resolve=>{releaseBold=resolve;});
    await page.route('**/fonts/open-sans/OpenSans-Bold.ttf',async route=>{
      await boldGate;await route.continue();
    });
    const boldStarted=page.waitForRequest('**/fonts/open-sans/OpenSans-Bold.ttf');
    await page.selectOption('#sample','extruded-text.mdg');
    await boldStarted;
    await page.selectOption('#sample','primitives.mdg');
    releaseBold();
    await page.waitForFunction(()=>document.querySelector('#document-name').textContent==='primitives.mdg');
    await waitForState(page,'Compiled');
    await page.waitForTimeout(400);
    assert.equal(await page.locator('#font-status').textContent(),'No font selected');assert.equal(await page.locator('[data-resource="local-font"]').count(),0,'stale font cannot leak into the newer primitives scene');
    // A newer explicit font import cancels the pending scene rather than merging stale source.
    const acceptedSource=await page.locator('#editor').evaluate(el=>el.value);
    let releaseSource;
    const sourceGate=new Promise(resolve=>{releaseSource=resolve;});
    await page.route('**/samples/extruded-text.mdg',async route=>{
      await sourceGate;await route.continue();
    });
    const sourceStarted=page.waitForRequest('**/samples/extruded-text.mdg');
    await page.selectOption('#sample','extruded-text.mdg');
    await sourceStarted;
    await page.locator('#show-editor').click();
    await importBundledFont(page,'OpenSans-Italic.ttf');
    releaseSource();
    await page.waitForFunction(()=>document.querySelector('#font-status').textContent.includes('Loaded OpenSans-Italic.ttf'));
    await page.waitForFunction(()=>!document.querySelector('#compile').disabled);assert.equal(await page.locator('#document-name').textContent(),'primitives.mdg');assert.equal(await page.locator('#editor').evaluate(el=>el.value),acceptedSource);
    await clickAction(page,'#compile');await waitForState(page,'Compiled');
    assert.equal(await page.locator('#bundled-font').inputValue(),'');await expectLoadedFont(page,'OpenSans-Italic.ttf');
    await page.selectOption('#sample','primitives.mdg');await waitForState(page,'Compiled');
    const local=await readFile(new URL('../../modeler-v2/test/fixtures/fonts/profile.otf',import.meta.url));
    await importFontFile(page,{name:'profile.otf',mimeType:'font/otf',buffer:local});
    await page.waitForFunction(()=>document.querySelector('#font-status').textContent.includes('Loaded profile.otf'));
    assert.equal(await page.locator('#bundled-font').inputValue(),'');
    await page.setViewportSize({width:390,height:844});
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1),false);
    assert.deepEqual(errors,[]);
  } finally { await session.close(); }
});

test('[RND-R088] canvas-sized ray tracing resolves backing size and export', {timeout:180000}, async t=>{
  const app=await openPage({viewport:{width:1000,height:720},deviceScaleFactor:2});
  const {page,errors}=app;
  page.setDefaultTimeout(30000);
  const dimensions=()=>page.locator('#canvas').evaluate(c=>({width:c.width,height:c.height,cssWidth:c.getBoundingClientRect().width}));
  const matches=async()=>waitForFullPreview(page,await page.locator('#trace-resolution').inputValue()==='native');
  try {
    if(!(await requireWebGPU(page,t)))return;
    assert.equal(await page.locator('#trace-resolution').inputValue(),'canvas');
    assert.equal(await page.locator('#trace-samples').inputValue(),'128');
    await page.selectOption('#sample','pathtracer/trace-shadows.mdg');await waitForState(page,'Compiled');
    await matches();
    await selectTraceOption(page, '#trace-samples','8');await waitForState(page,'Compiled');
    await selectTraceOption(page, '#trace-resolution','384');await waitForState(page,'Compiled');
    assert.equal((await dimensions()).width,384);
    assert.equal((await dimensions()).height,384);
    const fixed=await page.locator('#canvas').boundingBox();
    const pane=await page.locator('#view').boundingBox();
    assert.equal(fixed.width,Math.min(pane.width,pane.height));
    assert.equal(fixed.width,fixed.height);
    await selectTraceOption(page, '#trace-resolution','canvas');await matches();
    let size=await dimensions();assert.equal(size.width,Math.round(size.cssWidth));
    await selectTraceOption(page, '#trace-resolution','native');await matches();
    size=await dimensions();assert.equal(size.width,Math.round(size.cssWidth*2));
    assert.notEqual(size.width,size.height);
    assert.equal(await page.locator('#trace-dimensions').textContent(),`${size.width} × ${size.height} px`);
    console.log('canvas-size: native dimensions verified; capturing');
    const download=page.waitForEvent('download');await clickAction(page, '#png');
    const png=await readFile(await browserSession.downloadPath(await download));
    assert.equal(png.readUInt32BE(16),size.width);assert.equal(png.readUInt32BE(20),size.height);
    await page.screenshot({path:'/tmp/canvas-sized-ray-tracing.png',fullPage:true});
    console.log('canvas-size: capture verified');
    // DPR-only transition; CSS viewport stays identical.
    const beforeDprRevision=await page.locator('#trace-progress').getAttribute('data-revision');
    const cdp=await page.context().newCDPSession(page);
    await cdp.send('Emulation.setDeviceMetricsOverride',{width:1000,height:720,deviceScaleFactor:1,mobile:false});
    await page.waitForFunction(()=>devicePixelRatio===1);
    console.log('DPR diagnostic',await page.evaluate(()=>({dpr:devicePixelRatio,q1:matchMedia('(resolution: 1dppx)').matches,q2:matchMedia('(resolution: 2dppx)').matches,width:document.querySelector('#canvas').width,css:document.querySelector('#canvas').style.width,status:document.querySelector('#status').textContent})));
    await matches();
    size=await dimensions();assert.equal(size.width,Math.round(size.cssWidth));
    console.log('canvas-size: DPR-only resize verified');
    // Wait for the progress poll to reflect the new backing-size revision.
    await page.waitForFunction(previous=>{const p=document.querySelector('#trace-progress');return p.dataset.revision!==previous && p.dataset.complete==='true';},beforeDprRevision);
    // Unchanged dimensions must preserve the accumulation revision.
    const revision=await page.locator('#trace-progress').getAttribute('data-revision');
    await page.evaluate(()=>window.dispatchEvent(new Event('resize')));
    await page.waitForTimeout(350);
    assert.equal(await page.locator('#trace-progress').getAttribute('data-revision'),revision);
    assert.equal(await page.evaluate(async()=>{
      const c=document.querySelector('#canvas');const before=c.width;
      document.querySelector('#view').style.width='100px';
      await new Promise(resolve=>setTimeout(resolve,80));return c.width===before;
    }),true,'automatic resize is debounced');
    await matches();
    await page.evaluate(()=>document.querySelector('#view').style.width='');await matches();
    for (const [width, height] of [[390,844],[900,650]]) {
      await page.setViewportSize({width,height});
      await matches();
      assert.ok((await page.locator('#view').boundingBox()).height > 0);
      assert.doesNotMatch(await page.locator('#status').textContent(), /Preview resize failed/);
    }
    console.log('canvas-size: automatic resize verified');
    // Rejected dimensions keep the accepted canvas and valid export resolution.
    const accepted=await dimensions();
    await page.evaluate(()=>Object.defineProperty(window,'devicePixelRatio',{configurable:true,value:1e6}));
    await selectTraceOption(page, '#trace-resolution','128');
    await selectTraceOption(page, '#trace-resolution','native');
    await page.waitForFunction(()=>document.querySelector('#status').textContent.includes('Preview resize failed'));
    assert.equal((await dimensions()).width,128);
    assert.equal(await page.locator('#trace-dimensions').textContent(),'128 × 128 px');
    const failedDownload=page.waitForEvent('download');await clickAction(page, '#png');
    const retained=await readFile(await browserSession.downloadPath(await failedDownload));assert.equal(retained.readUInt32BE(16),128);
    await page.evaluate(()=>delete window.devicePixelRatio);
    await selectTraceOption(page, '#trace-resolution','canvas');await matches();
    await page.locator('#file').setInputFiles({name:'resolution-ball.mdg',mimeType:'text/plain',buffer:Buffer.from('startshape MAIN\nrule MAIN { R 1 G 1 B 1 BALL { s .5 } }')});
    await waitForState(page,'Compiled');
    await page.selectOption('#backend','webgl2');await waitForState(page,'Compiled');
    await page.selectOption('#backend','pathtracer');await waitForState(page,'Compiled');await matches();
    assert.ok(accepted.width>0);assert.deepEqual(errors,[]);
  } finally {await app.close();}
});

test('[RND-R092] native color tints sample works across raster and tracing without shader overrides', {timeout:180000}, async t=>{
  const app=await openPage();const {page,errors}=app;
  try {
    if(!(await requireWebGPU(page,t)))return;
    await selectSample(page,'color-tints.mdg');
    for(const backend of ['webgl2','webgpu','pathtracer']){
      if(await page.locator('#backend').inputValue()!==backend)await page.selectOption('#backend',backend);
      await waitForState(page,'Compiled');
      if(backend==='pathtracer'){
        await selectTraceOption(page, '#trace-resolution','128');await selectTraceOption(page, '#trace-samples','8');await waitForState(page,'Compiled');
        await page.waitForFunction(()=>document.querySelector('#trace-progress').dataset.complete==='true');
      }
      const png=await page.locator('#canvas').screenshot({path:`/tmp/native-color-tints-${backend}.png`});
      const counts=await page.evaluate(async data=>{
        const image=await createImageBitmap(new Blob([new Uint8Array(data)],{type:'image/png'}));
        const c=new OffscreenCanvas(image.width,image.height);const ctx=c.getContext('2d');ctx.drawImage(image,0,0);image.close();
        const pixels=ctx.getImageData(0,0,c.width,c.height).data;const counts=[0,0,0];
        for(let i=0;i<pixels.length;i+=4)for(let k=0;k<3;k++)if(pixels[i+k]>30 && pixels[i+k]>pixels[i+(k+1)%3]*1.8 && pixels[i+k]>pixels[i+(k+2)%3]*1.8)counts[k]++;
        return counts;
      },Array.from(png));
      assert.ok(counts.every(n=>n>20),`${backend} red/green/blue tints: ${counts}`);
    }
    assert.deepEqual(errors,[]);
  } finally {await app.close();}
});

test('[RND-R087] [RND-R110] [RND-R111] [RND-R112] [RND-R113] circle text cutout loads its font from selector and direct URL', async () => {
  const session = await openPage();
  const { page, errors } = session;
  page.setDefaultTimeout(25000);
  try {
    await selectSample(page, 'text-cutout-circle.mdg');
    assert.equal(await page.locator('#bundled-font').inputValue(),'');await expectLoadedFont(page,'OpenSans-Bold.ttf');
    await expectLoadedFont(page,'OpenSans-Bold.ttf');
    assert.ok((await coloredBounds(page, await page.locator('#canvas').screenshot())).colored > 500);
    await page.locator('#canvas').screenshot({ path: '/tmp/text-cutout-circle-native.png' });
    const firstCapture = await page.locator('#canvas').screenshot({path:'/tmp/edge-collapse-bevel-web.png'});
    assert.deepEqual(await page.locator('#canvas').screenshot(), firstCapture);
    const capturePNG = async () => {
      const event = page.waitForEvent('download');
      await clickAction(page, '#png');
      return readFile(await browserSession.downloadPath(await event));
    };
    assert.deepEqual(await capturePNG(), await capturePNG(), 'beveled plaque PNG repeats exactly');
    const plaqueBox = await page.locator('#canvas').boundingBox();
    assert.ok(plaqueBox);
    await page.mouse.move(plaqueBox.x + plaqueBox.width/2, plaqueBox.y + plaqueBox.height/2);
    await page.mouse.wheel(0, -1400);
    await page.locator('#canvas').screenshot({path:'/tmp/edge-collapse-bevel-closeup.png'});
    await page.mouse.move(plaqueBox.x + 30, plaqueBox.y + plaqueBox.height/2);
    await page.mouse.down({button:'right'});
    await page.mouse.move(plaqueBox.x + plaqueBox.width - 30, plaqueBox.y + plaqueBox.height/2, {steps:6});
    await page.mouse.up({button:'right'});
    const limited = await page.locator('#canvas').screenshot({path:'/tmp/edge-collapse-M.png'});
    const limitedSource = await page.locator('#editor .cm-content').innerText();
    await page.locator('#editor .cm-content').fill(limitedSource.replace('edgecollapse true','permissive true'));
    await clickAction(page, '#compile');
    await waitForState(page,'Compiled');
    const unlimited = await page.locator('#canvas').screenshot({path:'/tmp/raw-permissive-M.png'});
    assert.notDeepEqual(limited,unlimited,'edge-collapse events change the M cavity geometry');
    await page.locator('#editor .cm-content').fill(limitedSource.replace('edgecollapse true','permissive true miterlimit 1.1'));
    await clickAction(page, '#compile');
    await waitForState(page,'Compiled');
    const clipped = await page.locator('#canvas').screenshot({path:'/tmp/miter-limited-M.png'});
    assert.notDeepEqual(clipped,unlimited,'miter limit still changes the raw M cavity join');
    await page.locator('#editor .cm-content').fill(limitedSource);
    await clickAction(page, '#compile');
    await waitForState(page,'Compiled');


    await page.locator('#reset-camera').click();


    assert.deepEqual(errors, []);
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    try {
      await browserSession.prepareContext(context);
      const direct = await context.newPage();
      await direct.goto(`${baseURL}/?sample=text-cutout-circle.mdg`);
      await direct.waitForFunction(() =>
        document.querySelector('#document-name').textContent === 'text-cutout-circle.mdg' &&
        document.querySelector('#source-state').textContent === 'Compiled');
      assert.equal(await direct.locator('#bundled-font').inputValue(),'');await expectLoadedFont(direct,'OpenSans-Bold.ttf');
      assert.ok((await coloredBounds(direct, await direct.locator('#canvas').screenshot())).colored > 500);
    } finally { await context.close(); }
  } finally { await session.close(); }
});

test('[RND-R093] two rail text sample loads and renders from selector and URL', async () => {
  const app = await openPage();
  const {page,errors} = app;
  page.setDefaultTimeout(25000);
  try {
    await selectSample(page,'two-rail-text.mdg');
    assert.equal(await page.locator('#bundled-font').inputValue(),'');await expectLoadedFont(page,'OpenSans-Bold.ttf');
    assert.ok((await coloredBounds(page,await page.locator('#canvas').screenshot())).colored>500);
    await page.locator('#canvas').screenshot({path:'/tmp/two-rail-text-native.png'});
    await page.goto(`${baseURL}/?sample=two-rail-text.mdg`);
    await page.waitForFunction(()=>document.querySelector('#document-name').textContent==='two-rail-text.mdg' && document.querySelector('#source-state').textContent==='Compiled');
    assert.equal(await page.locator('#bundled-font').inputValue(),'');await expectLoadedFont(page,'OpenSans-Bold.ttf');
    assert.deepEqual(errors,[]);
  } finally { await app.close(); }
});

test('[RND-R094] knots sample exposes controls and presets and opens by URL', async () => {
  const app=await openPage();
  const {page,errors}=app;
  page.setDefaultTimeout(30000);
  try {
    await selectSample(page,'legacy/knots.mdg');
    assert.equal(await page.locator('#params input[type=range]').count(),7);
    assert.equal(await page.locator('#presets option').count(),11);
    assert.ok((await coloredBounds(page,await page.locator('#canvas').screenshot())).colored>500);
    await page.locator('#canvas').screenshot({path:'/tmp/knots-native.png'});
    await openParameters(page);await page.getByLabel('Parameter preset').selectOption('p_5_16_18');
    await page.waitForFunction(()=>Array.from(document.querySelectorAll('#params .param')).find(e=>e.querySelector('span')?.textContent==='X')?.querySelector('input')?.value==='5');
    await waitForState(page,'Compiled');
    assert.ok((await coloredBounds(page,await page.locator('#canvas').screenshot())).colored>500);
    await page.goto(`${baseURL}/?sample=legacy/knots.mdg`);
    await page.waitForFunction(()=>document.querySelector('#document-name').textContent==='legacy/knots.mdg' && document.querySelector('#source-state').textContent==='Compiled');
    assert.deepEqual(errors,[]);
  } finally {await app.close();}
});

test('[RND-R095] continuation track sample renders connected modular pieces',async()=>{
 const app=await openPage();const {page,errors}=app;
 try{
  await selectSample(page,'continuation-track.mdg');
  assert.ok((await coloredBounds(page,await page.locator('#canvas').screenshot())).colored>500);
  await page.locator('#canvas').screenshot({path:'/tmp/continuation-track-native.png'});
  await page.goto(`${baseURL}/?sample=continuation-track.mdg`);
  await page.waitForFunction(()=>document.querySelector('#document-name').textContent==='continuation-track.mdg'&&document.querySelector('#source-state').textContent==='Compiled');
  assert.deepEqual(errors,[]);
 }finally{await app.close();}
});

test('[RND-R103] [RND-R104] glass sample renders with targeted replacement and Fresnel toggle', { timeout: 180000 }, async (t) => {
  const app = await openPage();
  const { page } = app;
  try {
    if (!(await requireWebGPU(page, t))) return;
    await selectSample(page, 'trace-glass.mdg');
    await selectTraceOption(page, '#trace-resolution', '128');
    await selectTraceOption(page, '#trace-samples', '8');
    await selectTraceOption(page, '#trace-interactions', '8');
    await selectTraceOption(page, '#trace-indirect', 'stochastic');
    await selectTraceOption(page, '#trace-reflections', 'targeted-replacement');
    await waitForState(page, 'Compiled');
    await page.waitForFunction(() => document.querySelector('#trace-progress').dataset.complete === 'true');
    assert.equal(await page.locator('#trace-suppress-untargeted').isChecked(), true);
    assert.equal(await page.locator('#trace-suppress-chains').isChecked(), true);
    const image = await page.locator('#canvas').screenshot({ path: '/tmp/glass-targets-web.png' });
    assert.ok((await coloredBounds(page, image)).colored > 1000, 'Targeted glass studio renders');
    const sourceBefore = await page.locator('.cm-content').innerText();
    assert.equal(await page.locator('#trace-suppress-fresnel').isChecked(), false);
    await page.locator('#trace-suppress-fresnel').check();
    await waitForState(page, 'Compiled');
    await page.waitForFunction(() => document.querySelector('#trace-progress').dataset.complete === 'true');
    const suppressed = await page.locator('#canvas').screenshot({ path: '/tmp/fresnel-suppressed-web.png' });
    assert.notDeepEqual(suppressed, image, 'Fresnel toggle changes rendered glass');
    assert.equal(await page.locator('#trace-suppress-fresnel').isChecked(), true);
    assert.equal(await page.locator('#trace-reflections').inputValue(), 'targeted-replacement');
    assert.equal(await page.locator('#trace-samples').inputValue(), '8');
    assert.equal(await page.locator('#trace-interactions').inputValue(), '8');
    assert.equal(await page.locator('.cm-content').innerText(), sourceBefore);
    await page.locator('#trace-suppress-fresnel').uncheck();
    await waitForState(page, 'Compiled');
    await page.waitForFunction(() => document.querySelector('#trace-progress').dataset.complete === 'true');
    assert.equal(await page.locator('#trace-suppress-fresnel').isChecked(), false);
    assert.deepEqual(app.errors, []);
  } finally { await app.close(); }
});

test('right drag pans the canvas and PNG while reset restores the authored view', async () => {
  const app = await openPage();
  try {
    const { page } = app;
    await selectSample(page, 'experimental/flower.mdg');
    const downloadPNG = async () => {
      const event = page.waitForEvent('download');
      await clickAction(page, '#png');
      return readFile(await browserSession.downloadPath(await event));
    };
    const initial = await page.locator('#canvas').screenshot();
    const png = await downloadPNG();
    const box = await page.locator('#canvas').boundingBox();
    assert.ok(box);
    const x = box.x + box.width / 2;
    const y = box.y + box.height / 2;
    const prevented = await page.locator('#canvas').evaluate(canvas => {
      const event = new MouseEvent('contextmenu', { cancelable: true });
      canvas.dispatchEvent(event);
      return event.defaultPrevented;
    });
    assert.equal(prevented, true);
    await page.mouse.move(x, y);
    await page.mouse.down({ button: 'right' });
    await page.mouse.move(x + 65, y + 35, { steps: 6 });
    await page.mouse.up({ button: 'right' });
    const panned = await page.locator('#canvas').screenshot({ path: '/tmp/pan-web.png' });
    assert.notDeepEqual(panned, initial);
    assert.notDeepEqual(await downloadPNG(), png, 'PNG uses panned camera');
    await page.locator('#reset-camera').click();
    assert.deepEqual(await page.locator('#canvas').screenshot(), initial);
    assert.deepEqual(await downloadPNG(), png);
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x + 45, y - 25, { steps: 5 });
    await page.mouse.up();
    assert.notDeepEqual(await page.locator('#canvas').screenshot(), initial, 'left orbit retained');
    assert.deepEqual(app.errors, []);
  } finally { await app.close(); }
});

for (const variant of [
  { name: 'translation', fixture: 'anim-translation-groups.mdg', requirement: 'ANIM-R034' },
  { name: 'rigid', fixture: 'anim-rigid-groups.mdg', requirement: 'ANIM-R040' },
  { name: '256', fixture: 'anim-bone-table-256.mdg', requirement: 'ANIM-R041' },
]) {
test(`[${variant.requirement}] retained ${variant.name} groups animate and capture on both raster backends without geometry uploads`, async (t) => {
  const source = await readFile(new URL(`../../modeler-v2/test/fixtures/models/${variant.fixture}`, import.meta.url), 'utf8');
  const session = await openPage();
  const { page } = session;
  try {
    await page.evaluate(() => {
      window.groupUploads = { gl: 0, gpu: 0 };
      const bufferData = WebGL2RenderingContext.prototype.bufferData;
      WebGL2RenderingContext.prototype.bufferData = function (...args) {
        window.groupUploads.gl++;
        return bufferData.apply(this, args);
      };
      if (typeof GPUQueue !== 'undefined') {
        const writeBuffer = GPUQueue.prototype.writeBuffer;
        GPUQueue.prototype.writeBuffer = function (buffer, ...args) {
          if (buffer.usage & GPUBufferUsage.VERTEX) window.groupUploads.gpu++;
          return writeBuffer.call(this, buffer, ...args);
        };
      }
    });
    const download = async (id) => {
      const event = page.waitForEvent('download');
      await clickAction(page, id);
      return readFile(await browserSession.downloadPath(await event));
    };
    const seek = async (time) => {
      await page.locator('#timeline').evaluate((element, value) => {
        element.value = String(value);
        element.dispatchEvent(new Event('input', { bubbles: true }));
      }, time);
    };
    let expectedSTL;
    for (const backend of ['webgl2', 'webgpu']) {
      if (backend === 'webgpu' && !(await requireWebGPU(page, t))) return;
      await page.selectOption('#backend', backend);
      await waitForState(page, 'Compiled');
      if (variant.name !== 'translation') {
        const sample = variant.name === 'rigid' ? 'rigid-motion.mdg' : 'bone-table-256.mdg';
        await selectSample(page, sample);
      }
      await page.locator('#editor .cm-content').fill(source);
      await clickAction(page, '#compile');
      await waitForState(page, 'Compiled');
      const uploads = await page.evaluate(() => ({ ...window.groupUploads }));
      assert.ok(uploads[backend === 'webgl2' ? 'gl' : 'gpu'] > 0);
      const firstSTL = await download('#stl');
      const first = await page.locator('#canvas').screenshot();
      await seek(1.25);
      const stl = await download('#stl');
      assert.equal(stl.readUInt32LE(80), firstSTL.readUInt32LE(80));
      assert.notDeepEqual(stl, firstSTL, 'posed exports follow parent and child motion');
      if (expectedSTL) assert.deepEqual(stl, expectedSTL, 'posed STL is backend independent');
      else expectedSTL = stl;
      const image = await page.locator('#canvas').screenshot({ path: `/tmp/modeler-${variant.name}-groups-${backend}.png` });
      assert.notDeepEqual(image, first);
      assert.ok((await coloredBounds(page, image)).colored > 1000);
      const png = await download('#png');
      assert.ok((await coloredBounds(page, png)).colored > 1000, 'capture shows current pose');
      if (variant.name !== 'translation') {
        await seek(4);
        assert.deepEqual(await download('#stl'), firstSTL, 'closed rigid cycle restores exact STL');
      }
      await seek(0);
      assert.deepEqual(await download('#stl'), firstSTL, 'seek restores exact STL');
      await page.locator('#play').click();
      await page.waitForFunction(() => document.querySelector('#time').textContent !== '0.00 / 4.00s');
      await page.locator('#play').click();
      assert.deepEqual(await page.evaluate(() => ({ ...window.groupUploads })), uploads, 'seek/play/capture do not upload mesh buffers');
    }
    assert.deepEqual(session.errors, []);
  } finally {
    await session.close();
  }
});

}

test('[RND-R140] [RND-R143] scene gallery chips scroll independently and reveal keyboard and touch selections', async () => {
  const app = await openPage({ viewport: { width: 390, height: 844 }, hasTouch: true });
  const { page } = app;
  try {
    await page.click('#show-gallery');
    const strip = page.getByRole('radiogroup', { name: 'Category' });
    const chips = strip.getByRole('radio');
    const first = chips.first(), last = chips.last();
    const next = page.getByRole('button', { name: 'Next categories' });
    const prev = page.getByRole('button', { name: 'Previous categories' });
    await next.waitFor();
    assert.ok(await first.isChecked());
    assert.ok(await prev.isDisabled());
    await next.tap();
    await page.waitForFunction(() => document.querySelector('#gallery-category').scrollLeft > 0);
    assert.ok(await first.isChecked());
    await prev.tap();
    await page.waitForFunction(() => document.querySelector('#gallery-category').scrollLeft === 0);
    await strip.hover();
    await page.mouse.wheel(0, 120);
    await page.waitForFunction(() => document.querySelector('#gallery-category').scrollLeft > 0);
    assert.ok(await first.isChecked());
    await first.focus();
    await page.keyboard.press('ArrowLeft');
    assert.ok(await last.isChecked());
    const revealed = () => page.waitForFunction(() => {
      const strip = document.querySelector('#gallery-category');
      const chip = strip.querySelector(':checked').getBoundingClientRect();
      const bounds = strip.getBoundingClientRect();
      return chip.left >= bounds.left - 1 && chip.right <= bounds.right + 1;
    });
    await revealed();
    await page.setViewportSize({width: 350, height: 800});
    await revealed();
    assert.ok(await next.isDisabled());
    await prev.tap();
    await page.click('#show-editor');
    await page.click('#show-gallery');
    await revealed();
    await first.tap();
    assert.ok(await first.isChecked());
    assert.equal(await page.locator('.gallery-card:visible').count(), SAMPLES.length);
    for (const [width, height] of [[740, 390], [320, 568], [375, 667], [800, 540]]) {
      await page.setViewportSize({width, height});
      const grid = await page.locator('#gallery-grid').evaluate(el => ({
        height: el.clientHeight, content: el.scrollHeight,
      }));
      assert.ok(grid.height > 100 && grid.height < grid.content, `scrollable grid at ${width}×${height}`);
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    }
  } finally { await app.close(); }
});

test('[RND-R139] [RND-R143] scene gallery indexes before previews and defers distant cards until filtered', async () => {
  const entries = SAMPLES.map((sample, i) => ({
    sample, manifest: './example.scene.json', title: 'Card ' + i,
    description: 'Example', tags: ['unique-' + i], alt: 'Preview',
    thumbnail: './thumbnails/' + i.toString(16).padStart(64, '0') + '.webp',
  }));
  const last = entries.at(-1);
  const requested = [], manifests = [];
  let release;
  const delayed = new Promise(resolve => { release = resolve; });
  let fail = true;
  const app = await openPage({}, async page => {
    page.on('request', request => {
      if (request.url().endsWith('.scene.json')) manifests.push(new URL(request.url()).pathname);
    });
    const body = Buffer.from(await page.evaluate(() => {
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = 192;
      return canvas.toDataURL('image/webp').split(',')[1];
    }), 'base64');
    await page.route('**/samples/gallery.json', route => route.fulfill({ json: {version:1, indexed:true, entries} }));
    await page.route('**/thumbnails/*.webp', async route => {
      const url = route.request().url();
      requested.push(url);
      await delayed;
      await route.fulfill({ status: fail && url.endsWith(last.thumbnail.slice(1)) ? 404 : 200, contentType:'image/webp', body });
    });
  });
  const { page } = app;
  try {
    await page.click('#show-gallery');
    await page.waitForFunction(count => document.querySelectorAll('.gallery-card').length === count, entries.length);
    assert.deepEqual(manifests, ['/samples/primitives.scene.json']);
    assert.ok(!requested.some(url => url.endsWith(last.thumbnail.slice(1))));
    await page.fill('#gallery-search', last.tags[0]);
    assert.equal(await page.locator('.gallery-card:visible').count(), 1);
    release();
    await page.locator('#gallery-retry').waitFor();
    assert.match(await page.locator('.gallery-card:visible .gallery-thumbnail').textContent(), /unavailable/);
    const meshes = page.getByRole('radio', { name: 'Meshes', exact: true });
    await meshes.check();
    fail = false;
    await page.click('#gallery-retry');
    await page.waitForFunction(() => document.querySelector('.gallery-card:not([hidden]) img')?.naturalWidth === 192);
    assert.ok(await meshes.isChecked());
    assert.equal(manifests.length, 1);
    assert.deepEqual(app.errors, []);
  } finally { release(); await app.close(); }
});

test('[RND-R139] [RND-R140] [RND-R141] [RND-R143] scene gallery browses thumbnails and preserves editor and responsive panes', { timeout: 120000 }, async () => {
  const app = await openPage({}, async page => {
    await page.addInitScript(() => {
      window.galleryURLs = { created: 0, revoked: 0 };
      const create = URL.createObjectURL.bind(URL), revoke = URL.revokeObjectURL.bind(URL);
      URL.createObjectURL = blob => { window.galleryURLs.created++; return create(blob); };
      URL.revokeObjectURL = url => { window.galleryURLs.revoked++; return revoke(url); };
    });
  });
  const { page } = app;
  try {
    await page.waitForFunction(() => document.querySelector('#gallery-pane').dataset.loaded === 'true');
    const requests = []; page.on('request', r => requests.push(new URL(r.url()).pathname));
    const original = await page.locator('#editor').evaluate(e => e.value);
    await page.locator('#editor .cm-content').fill(original + '\n// preserved edit');
    await page.evaluate(() => { window.galleryEditor = document.querySelector('#editor .cm-editor'); window.galleryCanvas = document.querySelector('#canvas'); });
    await page.locator('#show-assets').click();
    await page.locator('#show-gallery').click();
    await page.waitForFunction(() => document.querySelector('#gallery-pane').dataset.loaded === 'true');
    const count = await page.locator('.gallery-card').count(); assert.ok(count === SAMPLES.length);
    assert.equal(await page.locator('#source-pane').isVisible(), false);
    assert.equal(await page.locator('#show-gallery').getAttribute('aria-pressed'), 'true');
    assert.deepEqual(requests.filter(p => /\.(mdg|hdr|ttf|otf)$/.test(p)), [], 'browsing never loads models or dependencies');
    await page.waitForFunction(() => { const i = document.querySelector('.gallery-card img'); return i?.complete && i.naturalWidth === 192; });
    await page.locator('#gallery-search').fill(' DNA  HELIX '); assert.equal(await page.locator('.gallery-card:visible').count(), 1);
    assert.match(await page.locator('#gallery-count').textContent(), new RegExp(`1 / ${count}`));
    await page.getByRole('radio', { name: 'Architecture', exact: true }).check(); assert.equal(await page.locator('.gallery-card:visible').count(), 0);
    assert.equal(await page.locator('#gallery-empty').isVisible(), true);
    await page.locator('#gallery-clear').click(); assert.equal(await page.locator('.gallery-card:visible').count(), SAMPLES.filter(n => n.startsWith('architecture/')).length);
    const thumb = await page.locator('.gallery-card:visible .gallery-thumbnail').first().boundingBox();
    assert.ok(thumb.height > 100 && Math.abs(thumb.width - thumb.height) < 2, 'desktop previews retain a full square');
    await page.screenshot({ path: '/tmp/scene-gallery-desktop.png' });
    await page.locator('#show-gallery').click(); assert.equal(await page.locator('#gallery-pane').isVisible(), false);
    assert.equal(await page.locator('#show-gallery').getAttribute('aria-pressed'), 'false');
    assert.equal(await page.locator('#show-editor').getAttribute('aria-pressed'), 'false');
    await page.locator('#show-gallery').click(); await page.locator('#show-editor').click();
    assert.equal(await page.locator('#editor').evaluate(e => e.value), original + '\n// preserved edit');
    assert.equal(await page.locator('#assets-pane').isVisible(), false);
    assert.equal(await page.evaluate(() => window.galleryCanvas === document.querySelector('#canvas') && window.galleryEditor === document.querySelector('#editor .cm-editor')), true);
    await page.locator('#editor .cm-content').focus(); await page.keyboard.press('Control+z');
    assert.equal(await page.locator('#editor').evaluate(e => e.value), original);
    assert.equal(await page.locator('#sample').inputValue(), '');
    await page.locator('#show-gallery').click(); assert.equal(await page.locator('#gallery-category :checked').inputValue(), 'Architecture');
    for (const [width, height] of [[390, 844], [740, 390], [1440, 900]]) {
      await page.setViewportSize({ width, height }); await layout(page);
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      assert.equal(await page.locator('#source-pane').isVisible(), false);
      if (width === 390) {
        const thumb = await page.locator('.gallery-card:visible .gallery-thumbnail').first().boundingBox();
        assert.ok(thumb.height > 100, 'phone previews remain large enough to browse');
        await page.screenshot({ path: '/tmp/scene-gallery-mobile.png' });
      }
    }
    await page.getByRole('radio', { name: 'All', exact: true }).check(); await page.locator('#gallery-search').fill('sphere.mdg');
    await page.locator('.gallery-card:visible').first().focus(); await page.keyboard.press('Enter');
    await page.waitForFunction(() => document.querySelector('#document-name').textContent === 'sphere.mdg' && document.querySelector('#source-state').textContent === 'Compiled');
    assert.equal(await page.locator('.gallery-card[aria-current=true]').getAttribute('data-sample'), 'sphere.mdg');
    assert.equal(await page.locator('#sample').inputValue(), 'sphere.mdg');
    assert.equal(new URL(page.url()).searchParams.get('sample'), 'sphere.mdg');
    await page.locator('#file').setInputFiles({name:'animation.mdg',mimeType:'text/plain',buffer:await readFile(new URL('./fixtures/public/samples/animation.mdg',import.meta.url))});
    await waitForState(page,'Compiled'); await page.locator('#play').click();
    await page.waitForFunction(() => document.querySelector('#timeline').value > 0);
    const before = await page.locator('#timeline').inputValue();
    await page.locator('#show-editor').click(); await page.locator('#show-gallery').click();
    await page.waitForFunction(v => Number(document.querySelector('#timeline').value) > Number(v), before);
    assert.equal(await page.locator('#play').textContent(), 'Pause');
    const owned = await page.evaluate(() => ({ ...window.galleryURLs }));
    assert.equal(owned.created, count, 'pane/filter changes retain the same thumbnail URLs');
    assert.equal(owned.revoked, 0);
    await page.evaluate(() => dispatchEvent(new PageTransitionEvent('pagehide', { persisted: false })));
    assert.deepEqual(await page.evaluate(() => ({ ...window.galleryURLs })), { created: count, revoked: count });
    assert.deepEqual(app.errors, []);
  } finally { await app.close(); }
});

test('[RND-R142] scene gallery opens font and environment models and rejects failed or stale loads', { timeout: 120000 }, async () => {
  const app = await openPage(); const { page } = app;
  try {
    await page.locator('#show-gallery').click(); await page.waitForFunction(() => document.querySelector('#gallery-pane').dataset.loaded === 'true');
    const open = async sample => { await page.locator('#gallery-search').fill(sample); await page.locator(`.gallery-card[data-sample="${sample}"]`).click(); await page.waitForFunction(n => document.querySelector('#document-name').textContent === n && document.querySelector('#source-state').textContent === 'Compiled', sample); };
    await open('extruded-text.mdg'); assert.match(await page.locator('#font-status').textContent(), /Loaded/);
    await page.selectOption('#backend', 'webgpu'); await waitForState(page, 'Compiled');
    await open('environments/01-studio-metals.scene.json'); assert.equal(await page.locator('#backend').inputValue(), 'webgpu');
    assert.equal(await page.locator('#trace-environment-name').textContent(), 'Studio');
    await open('sphere.mdg'); assert.equal(await page.locator('#trace-environment-name').textContent(), 'None');
    const previous = await page.locator('#editor').evaluate(e => e.value);
    await page.route('**/samples/ring.mdg', r => r.fulfill({ status: 503, body: 'unavailable' }));
    await page.locator('#gallery-search').fill('ring.mdg'); await page.locator('.gallery-card[data-sample="ring.mdg"]').click(); await waitForState(page, 'Load failed');
    assert.equal(await page.locator('#editor').evaluate(e => e.value), previous);
    assert.equal(await page.locator('#sample').inputValue(), 'sphere.mdg');
    assert.equal(await page.locator('.gallery-card[aria-current=true]').getAttribute('data-sample'), 'sphere.mdg');
    assert.equal(new URL(page.url()).searchParams.get('sample'), 'sphere.mdg');
    await page.unroute('**/samples/ring.mdg');
    let release, started; const gate = new Promise(r => { release = r; }); const requested = new Promise(r => { started = r; });
    await page.route('**/samples/ring.mdg', async r => { started(); await gate; await r.continue(); });
    await page.locator('.gallery-card[data-sample="ring.mdg"]').click(); await requested;
    await page.locator('#gallery-search').fill('primitives.mdg'); await page.locator('.gallery-card[data-sample="primitives.mdg"]').click(); release();
    await page.waitForFunction(() => document.querySelector('#document-name').textContent === 'primitives.mdg' && document.querySelector('#source-state').textContent === 'Compiled');
    await page.waitForLoadState('networkidle'); assert.equal(await page.locator('.gallery-card[aria-current=true]').getAttribute('data-sample'), 'primitives.mdg');
    await page.locator('#file').setInputFiles({ name: 'custom.mdg', mimeType: 'text/plain', buffer: Buffer.from('startshape X\nrule X {}') });
    await waitForState(page, 'Compiled'); assert.equal(await page.locator('.gallery-card[aria-current=true]').count(), 0);
    assert.equal(new URL(page.url()).searchParams.has('sample'), false); assert.deepEqual(app.errors, []);
  } finally { await app.close(); }
});

test('[RND-R143] scene gallery recovers metadata failures and keeps missing previews and safe metadata usable', { timeout: 90000 }, async () => {
  const app = await openPage({}, page => page.route('**/samples/gallery.json', r => r.fulfill({ status: 500, body: 'error' })));
  const { page } = app;
  try {
    await page.locator('#show-gallery').click(); await page.locator('#gallery-retry').waitFor();
    assert.match(await page.locator('#gallery-status').textContent(), /Could not/);
    await page.unroute('**/samples/gallery.json');
    await page.route('**/samples/gallery.json', r => r.fulfill({ json: { version: 1, entries: ['sphere', 'ring', 'primitives'].map(n => ({ sample: n + '.mdg', manifest: './' + n + '.scene.json' })) } }));
    await page.route('**/samples/sphere.scene.json', r => r.fulfill({ json: { version: 1, source: './sphere.mdg', title: '<img src=x onerror=alert(1)>', thumbnail: { resource: 'thumb' }, resources: { thumb: { kind: 'image', uri: './missing-preview.png' } } } }));
    await page.route('**/samples/missing-preview.png', r => r.fulfill({ status: 404 }));
    await page.route('**/samples/ring.scene.json', r => r.fulfill({ body: 'malformed' }));
    await page.route('**/samples/primitives.scene.json', r => r.fulfill({ json: { version: 1, source: './primitives.mdg', title: '' } }));
    await page.locator('#gallery-retry').click(); await page.waitForFunction(() => document.querySelectorAll('.gallery-card').length === 2);
    assert.equal(await page.locator('.gallery-card[data-sample="sphere.mdg"] .gallery-title').textContent(), '<img src=x onerror=alert(1)>');
    assert.equal(await page.locator('.gallery-title img').count(), 0);
    assert.equal(await page.locator('.gallery-card[data-sample="primitives.mdg"] .gallery-title').textContent(), 'Primitives');
    await page.waitForFunction(() => document.querySelector('.gallery-card[data-sample="sphere.mdg"] .gallery-thumbnail').textContent.includes('Preview unavailable'));
    await page.locator('.gallery-card[data-sample="sphere.mdg"]').focus(); await page.keyboard.press('Space');
    await page.waitForFunction(() => document.querySelector('#document-name').textContent === 'sphere.mdg' && document.querySelector('#source-state').textContent === 'Compiled');
    await page.locator('#show-editor').click(); assert.equal(await page.locator('#source-pane').isVisible(), true); assert.deepEqual(app.errors, []);
  } finally { await app.close(); }
});

test('[RND-R141] scene gallery is the default on fresh loads, reloads and direct links', { timeout: 90000 }, async () => {
  const htmlContext = await browser.newContext({ javaScriptEnabled: false });
  try {
    const html = await htmlContext.newPage(); await html.goto(baseURL);
    assert.equal(await html.locator('#gallery-pane').isVisible(), true, 'initial HTML shows Gallery before JavaScript');
    assert.equal(await html.locator('#source-pane').isVisible(), false);
    assert.equal(await html.locator('#show-gallery').getAttribute('aria-pressed'), 'true');
    assert.equal(await html.locator('#toggle-editor').count(), 0);
    assert.equal(await html.locator('#show-gallery').getAttribute('aria-controls'), 'gallery-pane');
  } finally { await htmlContext.close(); }
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  await browserSession.prepareContext(context);
  const page = await context.newPage(); const errors = []; page.on('pageerror', e => errors.push(e.message));
  const defaults = async () => {
    await waitForState(page, 'Compiled');
    assert.equal(await page.locator('#gallery-pane').isVisible(), true);
    assert.equal(await page.locator('#source-pane').isVisible(), false);
    assert.equal(await page.locator('#show-gallery').getAttribute('aria-pressed'), 'true');
    assert.equal(await page.locator('#show-editor').getAttribute('aria-pressed'), 'false');
    assert.equal(await page.locator('#toggle-editor').count(), 0);
    assert.equal(await page.locator('#show-gallery').getAttribute('aria-controls'), 'gallery-pane');
    assert.equal(await page.locator('#view').isVisible(), true);
  };
  try {
    await page.goto(baseURL); await defaults();
    await page.waitForFunction(() => document.querySelector('#gallery-pane').dataset.loaded === 'true');
    assert.ok(await page.locator('.gallery-card').count() === SAMPLES.length, 'startup loads the library automatically');
    assert.equal(await page.locator('#gallery-retry').isVisible(), false, 'all startup catalog entries load without warnings');
    assert.match(await page.locator('#gallery-status').textContent(), /Choose a model/);
    assert.equal(await page.locator('#document-name').textContent(), 'primitives.mdg');
    await page.locator('#show-editor').click();
    assert.equal(await page.locator('#source-pane').isVisible(), true);
    assert.match(await page.locator('#editor').evaluate(e => e.value), /startshape/);
    await page.locator('#show-editor').click();
    await page.reload(); await defaults();
    for (const [query, expected] of [
      ['?sample=trace-balls.mdg&backend=pathtracer', 'pathtracer/trace-balls.mdg'],
      ['?backend=pathtracer', 'pathtracer/trace-shadows.mdg'],
    ]) {
      await page.goto(baseURL + '/' + query); await defaults();
      await page.waitForFunction(() => document.querySelector('#gallery-pane').dataset.loaded === 'true');
      assert.equal(await page.locator('#document-name').textContent(), expected);
      assert.equal(await page.locator('#sample').inputValue(), expected);
      assert.equal(await page.locator('.gallery-card[aria-current=true]').getAttribute('data-sample'), expected);
    }
    await page.goto(`${baseURL}/?sample=sphere.mdg&backend=webgpu`); await defaults();
    assert.equal(await page.locator('#document-name').textContent(), 'sphere.mdg');
    assert.equal(await page.locator('#backend').inputValue(), 'webgpu');
    await page.waitForFunction(() => {
      const image = document.querySelector('.gallery-card img');
      return document.querySelector('#gallery-pane').dataset.loaded === 'true' && image?.complete && image.naturalWidth === 192;
    });
    await page.screenshot({ path: '/tmp/gallery-default-desktop.png' });
    await page.route('**/samples/gallery.json', r => r.fulfill({ status: 503, body: 'unavailable' }));
    await page.reload(); await defaults(); await page.locator('#gallery-retry').waitFor();
    await page.locator('#show-editor').click(); assert.equal(await page.locator('#source-pane').isVisible(), true);
    assert.match(await page.locator('#editor').evaluate(e => e.value), /startshape/);
    await page.locator('#show-gallery').click(); await page.setViewportSize({ width: 390, height: 844 });
    await layout(page); assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await page.screenshot({ path: '/tmp/gallery-default-mobile.png' });
    assert.deepEqual(errors, []);
  } finally { await context.close(); }
});


test('[RND-R128] [RND-R141] workspace pane toggles allow no selection without disturbing the model', { timeout: 90000 }, async () => {
  const app = await openPage(); const { page } = app;
  try {
    const editorButton = page.getByRole('button', { name: 'Editor', exact: true });
    const galleryButton = page.getByRole('button', { name: 'Gallery', exact: true });
    assert.equal(await page.locator('#toggle-editor').count(), 0);
    const source = await page.locator('#editor').evaluate(e => e.value);
    await page.locator('#editor .cm-content').fill(source + '\n// preserve pane state');
    await page.evaluate(() => { window.paneEditor = document.querySelector('#editor .cm-editor'); window.paneCanvas = document.querySelector('#canvas'); });
    await galleryButton.click(); await page.waitForFunction(() => document.querySelector('#gallery-pane').dataset.loaded === 'true');
    await page.locator('#gallery-search').fill('sphere'); await editorButton.click();
    const states = [
      ['editor', 'click', null], ['gallery', 'Space', 'gallery'],
      ['gallery', 'Enter', null], ['editor', 'Enter', 'editor'],
      ['gallery', 'click', 'gallery'], ['editor', 'click', 'editor'],
      ['editor', 'click', null],
    ];
    for (const [width, height] of [[1440, 900], [390, 844], [667, 375]]) {
      await page.setViewportSize({ width, height });
      if (await editorButton.getAttribute('aria-pressed') !== 'true') await editorButton.click();
      for (const [target, action, selected] of states) {
        const button = target === 'editor' ? editorButton : galleryButton;
        if (action === 'click') await button.click(); else { await button.focus(); await button.press(action); }
        assert.equal(await editorButton.getAttribute('aria-pressed'), String(selected === 'editor'));
        assert.equal(await galleryButton.getAttribute('aria-pressed'), String(selected === 'gallery'));
        assert.equal(await page.locator('#source-pane').isVisible(), selected === 'editor');
        assert.equal(await page.locator('#gallery-pane').isVisible(), selected === 'gallery');
        assert.equal(await button.evaluate(e => e === document.activeElement), true, 'activated button keeps focus');
        if (selected === null) {
          const bounds = await page.evaluate(() => {
            const layout = document.querySelector('#workspace').getBoundingClientRect();
            const preview = document.querySelector('.view-pane').getBoundingClientRect();
            return [Math.abs(layout.width - preview.width), Math.abs(layout.height - preview.height)];
          });
          assert.ok(bounds.every(gap => gap < 1), 'unselected panes give Preview the complete main layout');
          for (let i = 0; i < 6; i++) {
            await page.keyboard.press('Tab');
            assert.equal(await page.evaluate(() => ['source-pane', 'gallery-pane'].some(id => document.getElementById(id).contains(document.activeElement))), false);
          }
        }
      }
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      await page.screenshot({ path: `/tmp/pane-toggles-none-${width}.png` });
    }
    await galleryButton.click(); assert.equal(await page.locator('#gallery-search').inputValue(), 'sphere');
    await editorButton.click(); assert.equal(await page.locator('#editor').evaluate(e => e.value), source + '\n// preserve pane state');
    assert.equal(await page.locator('#source-state').textContent(), 'Edited');
    assert.equal(await page.evaluate(() => window.paneCanvas === document.querySelector('#canvas') && window.paneEditor === document.querySelector('#editor .cm-editor')), true);
    assert.deepEqual(app.errors, []);
  } finally { await app.close(); }
});

test('[RND-R133] [RND-R088] ray tracing startup defaults are 128 samples Canvas 1x and collapsed controls', { timeout: 180000 }, async () => {
  const htmlContext = await browser.newContext({ javaScriptEnabled: false });
  try {
    const page = await htmlContext.newPage(); await page.goto(baseURL);
    assert.equal(await page.locator('#trace-samples').inputValue(), '128');
    assert.equal(await page.locator('#trace-resolution').inputValue(), 'canvas');
    assert.equal(await page.locator('#trace-controls').evaluate(p => p.open), false);
    assert.equal(await page.locator('#assets-pane').isVisible(), false);
  } finally { await htmlContext.close(); }
  for (const dpr of [1, 2]) {
    const context = await browser.newContext({ viewport: { width: 900, height: 650 }, deviceScaleFactor: dpr });
    await browserSession.prepareContext(context);
    const page = await context.newPage(); const errors = []; page.on('pageerror', e => errors.push(e.message));
    const defaults = async () => {
      await waitForState(page, 'Compiled');
      assert.equal(await page.locator('#trace-samples').inputValue(), '128');
      assert.equal(await page.locator('#trace-resolution').inputValue(), 'canvas');
      assert.equal(await page.locator('#trace-controls').evaluate(p => p.open), false);
      assert.equal(await page.locator('#trace-controls > summary').isVisible(), true);
      assert.equal(await page.locator('#trace-control-fields').isVisible(), false);
      assert.equal(await page.locator('#assets-pane').isVisible(), false);
      await waitForFullPreview(page, false);
    };
    try {
      await page.goto(`${baseURL}/?backend=pathtracer&sample=environments/02-daylight-diffuse.scene.json`);
      await defaults();
      await page.waitForFunction(() => document.querySelector('#trace-progress').dataset.complete === 'true');
      assert.match(await page.locator('#trace-progress').textContent(), /128 \/ 128 samples/);
      await page.screenshot({ path: `/tmp/ray-defaults-collapsed-dpr${dpr}.png` });
      const summary = page.locator('#trace-controls > summary');
      await summary.click();
      await page.selectOption('#trace-resolution', '128'); await page.selectOption('#trace-samples', '8'); await waitForState(page, 'Compiled');
      await summary.click();
      await page.selectOption('#backend', 'webgpu'); await waitForState(page, 'Compiled');
      assert.equal(await page.locator('#trace-controls').evaluate(p => p.open), false);
      assert.equal(await page.locator('#trace-controls > summary').textContent(), 'Environment controls');
      await page.selectOption('#backend', 'pathtracer'); await waitForState(page, 'Compiled');
      assert.equal(await page.locator('#trace-controls').evaluate(p => p.open), false);
      assert.equal(await page.locator('#trace-samples').inputValue(), '8');
      assert.equal(await page.locator('#trace-resolution').inputValue(), '128');
      await page.locator('#show-editor').click(); await page.locator('#show-gallery').click();
      assert.equal(await page.locator('#trace-controls').evaluate(p => p.open), false);
      await summary.click(); assert.equal(await page.locator('#trace-control-fields').isVisible(), true);
      await page.reload(); await defaults();
      assert.deepEqual(errors, []);
    } finally { await context.close(); }
  }
});


test('icon toolbar keeps accessible actions and responsive targets', async () => {
  const session = await openPage();
  const { page } = session;
  try {
    await page.waitForSelector('html.icons-ready');
    for (const [id, name] of [['show-editor', 'Editor'], ['show-gallery', 'Gallery'], ['compile', 'Compile'], ['stl', 'Export STL'], ['png', 'Export PNG'], ['reset-camera', 'Reset view'], ['play', 'Play']]) {
      assert.equal(await page.locator(`#${id}`).getAttribute('aria-label'), name);
      assert.ok(await page.locator(`#${id}`).getAttribute('title'));
      assert.equal(await page.locator(`#${id} .ui-icon`).getAttribute('aria-hidden'), 'true');
    }
    assert.equal(await page.locator('#file').getAttribute('aria-label'), 'Open .mdg');
    await openActions(page);
    assert.equal(await page.locator('#stl').innerText(), 'Export STL');
    assert.equal(await page.locator('#png').innerText(), 'Export PNG');
    await page.keyboard.press('Escape');
    await page.getByRole('button', { name: 'Gallery', exact: true }).click();
    assert.equal(await page.locator('#show-gallery').getAttribute('aria-pressed'), 'true');
    await page.getByRole('button', { name: 'Gallery', exact: true }).click();
    assert.equal(await page.locator('#show-gallery').getAttribute('aria-pressed'), 'false');
    assert.equal(await page.locator('#show-editor').getAttribute('aria-pressed'), 'false');
    await page.getByRole('button', { name: 'Editor', exact: true }).click();
    await openActions(page);
    await page.locator('#compile').focus();
    await page.keyboard.press('Enter');
    await waitForState(page, 'Compiled');
    assert.equal(await page.locator('#action-menu-button').evaluate(el => el === document.activeElement), true);
    for (const [width, height] of [[1440, 900], [390, 844], [667, 375]]) {
      await page.setViewportSize({ width, height });
      const min = width <= 820 ? 44 : 40;
      for (const selector of ['#github', '#show-editor', '#show-gallery', '#action-menu-button', '.file-button:has(#file)', '#reset-camera', '#play']) {
        const box = await page.locator(selector).boundingBox();
        assert.ok(box.width >= min && box.height >= min, `${selector} target at ${width}: ${JSON.stringify(box)}`);
      }
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
      await page.screenshot({path: `/tmp/icon-toolbar-${width}.png`});
    }
    assert.deepEqual(session.errors, []);
  } finally { await session.close(); }
});

test('icon toolbar playback updates symbols and preserves nodes', async () => {
  const session = await openPage();
  const { page } = session;
  try {
    await page.waitForSelector('html.icons-ready');
    await page.locator('#file').setInputFiles({name:'animation.mdg',mimeType:'text/plain',buffer:await readFile(new URL('./fixtures/public/samples/animation.mdg',import.meta.url))});
    await waitForState(page,'Compiled');
    await page.evaluate(() => { window.iconButton = document.querySelector('#play'); window.iconNode = document.querySelector('#play .ui-icon'); });
    const check = async (label, glyph) => {
      assert.equal(await page.locator('#play').getAttribute('aria-label'), label);
      assert.equal(await page.locator('#play').getAttribute('title'), label);
      assert.equal(await page.locator('#play').textContent(), label);
      assert.equal(await page.locator(`#play .codicon-${glyph}`).count(), 1);
      assert.equal(await page.evaluate(() => window.iconButton === document.querySelector('#play') && window.iconNode === document.querySelector('#play .ui-icon')), true);
    };
    await check('Play', 'play');
    await page.getByRole('button', {name:'Play',exact:true}).click();
    await check('Pause', 'debug-pause');
    await page.getByRole('button', {name:'Pause',exact:true}).click();
    await check('Play', 'play');
    await page.locator('#play').focus();
    await page.keyboard.press('Space');
    await check('Pause', 'debug-pause');
    await page.locator('#timeline').evaluate(el => {el.value=el.max;el.dispatchEvent(new Event('input',{bubbles:true}));});
    await page.waitForFunction(() => document.querySelector('#play').getAttribute('aria-label') === 'Play');
    await check('Play', 'play');
    await page.locator('#timeline').evaluate(el => {el.value=String(Number(el.max)-0.1);el.dispatchEvent(new Event('input',{bubbles:true}));});
    await check('Play', 'play');
    await page.click('#play');
    await page.waitForFunction(() => document.querySelector('#play').getAttribute('aria-label') === 'Play');
    await check('Play', 'play');
    await clickAction(page, '#compile');
    await waitForState(page,'Compiled');
    await check('Play', 'play');
    await selectSample(page, 'ring.mdg');
    await check('Play', 'play');
    assert.equal(await page.locator('#play').isDisabled(),true);
    assert.deepEqual(session.errors, []);
  } finally { await session.close(); }
});

for (const mode of ['blocked', 'missing-api', 'empty-result']) {
  test(`icon toolbar retains usable text with ${mode} font`, async () => {
    const session = await openPage({}, async page => {
      if (mode === 'blocked') await page.route('**/icons/codicon.ttf', route => route.abort());
      else await page.addInitScript(mode => {
        Object.defineProperty(document.fonts, 'load', {value: mode === 'missing-api' ? undefined : () => Promise.resolve([])});
      }, mode);
    });
    const {page} = session;
    try {
      await page.evaluate(() => document.fonts.ready);
      assert.equal(await page.locator('html').evaluate(el => el.classList.contains('icons-ready')),false);
      assert.equal(await page.locator('#compile').innerText(),'Compile');
      assert.equal(await page.locator('#play').innerText(),'Play');
      assert.equal(await page.locator('#github').innerText(),'GitHub');
      assert.equal(await page.locator('#github .ui-icon').isVisible(),false);
      assert.equal(await page.locator('#compile .ui-icon').isVisible(),false);
      await page.click('#show-gallery');
      assert.equal(await page.locator('#show-gallery').getAttribute('aria-pressed'),'true');
      await clickAction(page, '#compile');
      await waitForState(page,'Compiled');
      assert.equal(await page.locator('#stl').isEnabled(),true);
      assert.deepEqual(session.errors, []);
    } finally { await session.close(); }
  });
}

test('icon toolbar delayed readiness preserves edited scene, focus and GPU buffers', async () => {
  const context = await browser.newContext({viewport:{width:1440,height:900}});
  const page = await context.newPage();
  let releaseFont;
  const fontGate = new Promise(resolve => {releaseFont=resolve;});
  const requests = [];
  page.on('request', request => requests.push(request.url()));
  await page.route('**/icons/codicon.ttf', async route => {await fontGate;await route.continue();});
  try {
    await page.goto(baseURL+'/?backend=webgl2',{waitUntil:'domcontentloaded'});
    await waitForState(page,'Compiled');
    assert.equal(await page.locator('#show-gallery').getAttribute('aria-pressed'),'true');
    assert.equal(await page.locator('#compile').innerText(),'Compile');
    await page.click('#show-editor');
    const source=await page.locator('#editor').evaluate(el=>el.value);
    await page.locator('#editor .cm-content').fill(source+'\n// retain while icons load');
    await waitForState(page,'Edited');
    await openActions(page);
    await page.locator('#compile').focus();
    await page.evaluate(() => {
      window.iconScene = {canvas:document.querySelector('#canvas'),editor:document.querySelector('#editor .cm-editor'),uploads:0};
      const original=WebGL2RenderingContext.prototype.bufferData;
      WebGL2RenderingContext.prototype.bufferData=function(...args){window.iconScene.uploads++;return original.apply(this,args);};
    });
    releaseFont();
    await page.waitForSelector('html.icons-ready');
    await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
    assert.equal(await page.locator('#source-state').textContent(),'Edited');
    assert.equal(await page.locator('#editor').evaluate(el=>el.value),source+'\n// retain while icons load');
    assert.equal(await page.locator('#stl').isDisabled(),true);
    assert.equal(await page.evaluate(()=>window.iconScene.uploads),0);
    assert.equal(await page.evaluate(()=>window.iconScene.canvas===document.querySelector('#canvas') && window.iconScene.editor===document.querySelector('#editor .cm-editor') && document.activeElement===document.querySelector('#compile')),true);
    assert.ok(requests.some(url=>url.endsWith('/icons/codicon.ttf')));
    assert.ok(requests.every(url=>url.startsWith(baseURL)||url.startsWith('data:')||url.startsWith('blob:')),'no external font or asset requests');
  } finally {releaseFont();await context.close();}
});

async function openActions(page) {
  if (!(await page.locator('#action-menu').isVisible())) await page.locator('#action-menu-button').click();
}
async function clickAction(page, selector) {
  await openActions(page);
  await page.locator(selector).click();
}
async function openParameters(page) {
  if (!(await page.locator('#parameter-panel').isVisible())) await page.locator('#scene-parameters-button').click();
}
async function keyboardExport(page, id) {
  const pending=page.waitForEvent('download');
  await page.locator('#action-menu-button').focus();
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('ArrowDown');
  if(id==='png')await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter');
  return readFile(await browserSession.downloadPath(await pending));
}
const overlayFixture = `startshape S
camerarule CAMERA
cameratarget TARGET
background 0.03 0.04 0.06 1
rule CAMERA { FRAME { x 0.4 y -1.6 z 1.2 rx 90 } }
rule TARGET { FRAME {} }
param int count = 2 [1, 8]
param float width = 0.2 [0.1, 0.8]
param float gain = 5
param bool enabled = true
param enum style = red { red, blue }
preset wide { count = 6, width = 0.6, gain = -4, enabled = false, style = blue }
preset huge { gain = 12 }
rule S { R 0.95 G 0.6 B 0.2 BALL { s 0.1 x -0.2 } BALL { s $width x 0.2 } }`;
async function loadOverlayFixture(page) {
  await page.locator('#file').setInputFiles({name:'overlay.mdg',mimeType:'text/plain',buffer:Buffer.from(overlayFixture)});
  await waitForState(page,'Compiled');
}

test('actions overlay menu has keyboard navigation and retained compile/export actions', async () => {
  const app = await openPage(); const {page} = app;
  try {
    assert.equal(await page.locator('#action-menu-button').count(),1);
    assert.equal(await page.locator('#action-menu').isVisible(),false);
    assert.equal(await page.evaluate(() => Array.from(document.querySelectorAll('.toolbar button')).filter(el=>el.getBoundingClientRect().width>0).at(-1).id),'action-menu-button');
    const trigger=page.getByRole('button',{name:'Actions',exact:true});
    await trigger.focus();await page.keyboard.press('ArrowDown');
    assert.equal(await trigger.getAttribute('aria-expanded'),'true');
    assert.deepEqual(await page.getByRole('menuitem').allTextContents(),['Compile','Export STL','Export PNG','Save scene','Documentation']);
    assert.equal(await page.locator('#compile').evaluate(el=>el===document.activeElement),true);
    await page.keyboard.press('End');assert.equal(await page.locator('#documentation').evaluate(el=>el===document.activeElement),true);
    await page.keyboard.press('ArrowDown');assert.equal(await page.locator('#compile').evaluate(el=>el===document.activeElement),true);
    await page.keyboard.press('ArrowUp');assert.equal(await page.locator('#documentation').evaluate(el=>el===document.activeElement),true);
    await page.keyboard.press('Home');assert.equal(await page.locator('#compile').evaluate(el=>el===document.activeElement),true);
    await page.keyboard.press('Escape');assert.equal(await trigger.getAttribute('aria-expanded'),'false');
    assert.equal(await trigger.evaluate(el=>el===document.activeElement),true);
    await trigger.press('Space');await page.keyboard.press('Tab');
    assert.equal(await page.locator('#action-menu').isVisible(),false);
    await openActions(page);await page.click('#show-gallery');
    assert.equal(await page.locator('#action-menu').isVisible(),false);
    assert.equal(await page.locator('#show-gallery').evaluate(el=>el===document.activeElement),true);
    await page.click('#show-editor');
    await page.locator('#editor .cm-content').fill('startshape S\nrule S { MISSING }');
    await openActions(page);
    assert.equal(await page.locator('#stl').isDisabled(),true);
    await page.keyboard.press('End');assert.equal(await page.locator('#documentation').evaluate(el=>el===document.activeElement),true,'disabled exports skipped while Documentation remains available');
    assert.equal(await page.locator('#save-scene').isEnabled(),true,'Save scene remains available with invalid source');
    await page.keyboard.press('ArrowUp');assert.equal(await page.locator('#save-scene').evaluate(el=>el===document.activeElement),true);
    await clickAction(page, '#compile');await waitForState(page,'Failed');
    assert.equal(await page.locator('#action-menu').isVisible(),false);
    await page.locator('#editor .cm-content').fill(overlayFixture);
    await page.keyboard.press('Control+Enter');await waitForState(page,'Compiled');
    for (const id of ['stl','png']) {
      const pending=page.waitForEvent('download');await clickAction(page,`#${id}`);
      const bytes=await readFile(await browserSession.downloadPath(await pending));
      assert.ok(bytes.length>84);
      assert.equal(await page.locator('#action-menu').isVisible(),false);
    }
    let release;
    const gate=new Promise(resolve=>{release=resolve;});
    await page.route('**/samples/sphere.mdg',async route=>{await gate;await route.abort();});
    try {
      await page.selectOption('#sample','sphere.mdg');
      await page.waitForFunction(()=>document.querySelector('#compile').disabled);
      await trigger.focus();await page.keyboard.press('ArrowDown');
      assert.equal(await page.locator('#documentation').evaluate(el=>el===document.activeElement),true,'Documentation remains available while model actions load');
      for (const id of ['compile','stl','png','save-scene']) assert.equal(await page.locator(`#${id}`).isDisabled(),true);
      await page.keyboard.press('Tab');assert.equal(await page.locator('#action-menu').isVisible(),false);
    } finally {release();}
    await waitForState(page,'Load failed');
    assert.deepEqual(app.errors,[]);
  } finally {await app.close();}
});

test('[RND-R153] actions overlay coalesces slider work and keeps independent overrides', async () => {
  const app = await openPage();
  const { page } = app;
  try {
    await loadOverlayFixture(page);
    await openParameters(page);
    const preset = page.getByLabel('Parameter preset');
    const values = () => page.locator('#params input, #params select').evaluateAll(controls =>
      Object.fromEntries(controls.map(el => [el.name, el.type === 'checkbox' ? el.checked : el.value])),
    );
    await page.evaluate(() => {
      const upload = WebGL2RenderingContext.prototype.bufferData;
      window.parameterUploads = 0;
      WebGL2RenderingContext.prototype.bufferData = function (...args) {
        window.parameterUploads++;
        return upload.apply(this, args);
      };
    });
    await preset.selectOption('wide');
    const uploadsPerCompile = await page.evaluate(() => window.parameterUploads);
    assert.ok(uploadsPerCompile > 0);
    const during = await page.evaluate(() => {
      window.parameterUploads = 0;
      const outputs = [];
      for (const [name, value] of [['count', '4'], ['width','0.3'], ['count','7']]) {
        const input = document.querySelector('#params input[name="' + name + '"]');
        input.value = value;
        input.dispatchEvent(new Event('input', { bubbles:true }));
        outputs.push(input.closest('label').querySelector('output').textContent);
      }
      return {
        uploads: window.parameterUploads, outputs,
        preset: document.querySelector('#presets select').value,
        disabled: ['#png','#stl'].every(id => document.querySelector(id).disabled),
        state: document.querySelector('#source-state').textContent,
      };
    });
    assert.deepEqual(during, { uploads: 0, outputs: ['4','0.3','7'], preset: '', disabled: true, state: 'Updating' });
    await waitForState(page, 'Compiled');
    assert.equal(await page.evaluate(() => window.parameterUploads), uploadsPerCompile);
    const edited = { count:'7', width:'0.3', gain:'-4', enabled:false, style:'blue' };
    assert.deepEqual(await values(), edited);
    assert.equal(await page.locator('#stl').isEnabled(), true);
    await page.getByRole('checkbox', {name:'enabled', exact:true}).check();
    await page.getByRole('combobox', {name:'style', exact:true}).selectOption('red');
    assert.deepEqual(await values(), {...edited, enabled:true, style:'red'});

    // Presets replace the override map and supersede any pending slider compile.
    await page.evaluate(() => {
      window.parameterUploads = 0;
      const count = document.querySelector('#params input[name=count]');
      count.value = '8';
      count.dispatchEvent(new Event('input', {bubbles:true}));
      const presets = document.querySelector('#presets select');
      presets.value = 'huge';
      presets.dispatchEvent(new Event('change', {bubbles:true}));
    });
    await page.waitForTimeout(200);
    assert.equal(await page.evaluate(() => window.parameterUploads), uploadsPerCompile);
    assert.deepEqual(await values(), {count:'2', width:'0.2', gain:'12', enabled:true, style:'red'});
    assert.equal(await preset.inputValue(), 'huge');
    assert.deepEqual(app.errors, []);
  } finally { await app.close(); }
});

test('[RND-R153] actions overlay keeps the Knots timeline through parameter edits', async () => {
  const app = await openPage();
  const { page } = app;
  try {
    await selectSample(page, 'legacy/knots.mdg');
    await openParameters(page);
    const timeline = page.locator('#timeline');
    const play = page.locator('#play');
    const seek = time => timeline.evaluate((el, t) => {
      el.value = String(t);
      el.dispatchEvent(new Event('input', { bubbles: true }));
    }, time);
    const slide = () => page.evaluate(() => {
      const timeline = document.querySelector('#timeline');
      const before = timeline.value;
      const x = document.querySelector('#params input[name=X]');
      for (const value of ['6', '7']) {
        x.value = value;
        x.dispatchEvent(new Event('input', { bubbles: true }));
      }
      return { before, held: timeline.value, disabled: timeline.disabled && document.querySelector('#play').disabled };
    });
    await seek(12.34);
    await page.getByLabel('Parameter preset').selectOption('p_5_16_18');
    assert.equal(await timeline.inputValue(), '12.34');
    assert.deepEqual(await slide(), { before:'12.34', held:'12.34', disabled:true });
    await waitForState(page, 'Compiled');
    assert.equal(await timeline.inputValue(), '12.34');
    assert.equal(await play.getAttribute('aria-label'), 'Play');
    await play.click();
    await page.waitForFunction(() => document.querySelector('#timeline').valueAsNumber > 12.34);
    const running = await slide();
    assert.equal(running.held, running.before);
    await waitForState(page, 'Compiled');
    assert.equal(await play.getAttribute('aria-label'), 'Pause');
    assert.ok(Number(await timeline.inputValue()) >= Number(running.before));
    await page.waitForFunction(t => document.querySelector('#timeline').valueAsNumber > t, Number(running.before));
    await seek(60);
    await slide();
    await waitForState(page, 'Compiled');
    assert.equal(await timeline.inputValue(), '60');
    assert.equal(await play.getAttribute('aria-label'), 'Play');
    await clickAction(page, '#compile');
    await waitForState(page, 'Compiled');
    assert.equal(await timeline.inputValue(), '0');
    assert.deepEqual(app.errors, []);
  } finally { await app.close(); }
});

test('[RND-R153] actions overlay cancels slider work if a replacement scene fails to load', async () => {
  const app = await openPage();
  const { page } = app;
  try {
    await loadOverlayFixture(page);
    await openParameters(page);
    await page.route('**/samples/ring.scene.json', route => route.abort());
    const disabled = await page.evaluate(() => {
      const width = document.querySelector('#params input[name=width]');
      width.value = '0.5';
      width.dispatchEvent(new Event('input', {bubbles:true}));
      const sample = document.querySelector('#sample');
      sample.value = 'ring.mdg';
      sample.dispatchEvent(new Event('change', {bubbles:true}));
      return width.disabled;
    });
    assert.equal(disabled, true);
    await waitForState(page, 'Load failed');
    await page.waitForTimeout(200);
    assert.equal(await page.textContent('#source-state'), 'Load failed');
    const width = page.locator('#params input[name=width]');
    assert.equal(await width.isEnabled(), true);
    const editor = page.locator('#editor .cm-content');
    await editor.fill(overlayFixture + '\n// edit');
    await editor.fill(overlayFixture);
    await waitForState(page, 'Edited');
    assert.equal(await page.isDisabled('#stl'), true);
    assert.equal(await page.isDisabled('#png'), true);
    await clickAction(page, '#compile');
    await waitForState(page, 'Compiled');
    assert.equal(await width.inputValue(), '0.5');
    assert.equal(await page.isEnabled('#stl'), true);
    assert.deepEqual(app.errors, []);
  } finally { await app.close(); }
});

test('actions overlay hover and stacked sliders preserve focus, drag and presets', async () => {
  const app=await openPage();const {page}=app;
  try {
    await loadOverlayFixture(page);
    await page.mouse.move(8,8);
    assert.equal(await page.locator('#parameter-panel').isVisible(),false);
    const baselinePNG=await keyboardExport(page,'png');
    const baselineSTL=await keyboardExport(page,'stl');
    const view=await page.locator('#view').boundingBox();
    await page.evaluate(()=>{
      window.overlayWitness={canvas:document.querySelector('#canvas'),source:document.querySelector('#editor').value,uploads:0};
      const original=WebGL2RenderingContext.prototype.bufferData;
      WebGL2RenderingContext.prototype.bufferData=function(...args){window.overlayWitness.uploads++;return original.apply(this,args);};
    });
    await page.locator('#view').hover({position:{x:10,y:10}});
    assert.equal(await page.locator('#parameter-panel').isVisible(),true);
    assert.equal(await page.locator('#scene-parameters-button').getAttribute('aria-expanded'),'true');
    await page.mouse.move(8,8);assert.equal(await page.locator('#parameter-panel').isVisible(),false);
    await page.locator('#scene-parameters-button').focus();await page.keyboard.press('Enter');
    assert.equal(await page.locator('#parameter-panel').isVisible(),true);
    assert.deepEqual(await page.locator('#view').boundingBox(),view);
    assert.equal(await page.evaluate(()=>window.overlayWitness.uploads),0);
    assert.equal(await page.evaluate(()=>window.overlayWitness.canvas===document.querySelector('#canvas') && window.overlayWitness.source===document.querySelector('#editor').value),true);
    assert.deepEqual(await keyboardExport(page,'png'),baselinePNG,'DOM overlay is absent from exported PNG');
    assert.deepEqual(await keyboardExport(page,'stl'),baselineSTL,'DOM overlay does not affect STL');
    assert.equal(await page.locator('#parameter-panel').isVisible(),true,'keyboard menu export leaves pinned overlay visible');
    const canvas=await page.locator('#canvas').boundingBox();
    await page.mouse.move(canvas.x+canvas.width*.1,canvas.y+canvas.height*.65);
    await page.mouse.down({button:'right'});await page.mouse.move(canvas.x+canvas.width*.2,canvas.y+canvas.height*.65+20,{steps:6});await page.mouse.up({button:'right'});
    assert.equal(await page.locator('#parameter-panel').isVisible(),false,'canvas gesture dismisses overlay until re-entry');
    assert.notDeepEqual(await keyboardExport(page,'png'),baselinePNG,'camera pan works outside overlay footprint');
    assert.deepEqual(await keyboardExport(page,'stl'),baselineSTL);
    await page.click('#reset-camera');
    assert.deepEqual(await keyboardExport(page,'png'),baselinePNG);
    await page.locator('#scene-parameters-button').focus();await page.keyboard.press('Enter');
    const preset=page.getByLabel('Parameter preset');
    const initialGain=page.getByRole('slider',{name:'gain',exact:true});assert.equal(await initialGain.inputValue(),'5');assert.ok(Number(await initialGain.getAttribute('max'))>=5);
    const count=page.getByRole('slider',{name:'count',exact:true});
    assert.equal(await count.getAttribute('min'),'1');assert.equal(await count.getAttribute('max'),'8');assert.equal(await count.getAttribute('step'),'1');
    assert.equal(await page.getByRole('slider',{name:'width',exact:true}).getAttribute('step'),'any');
    const rows=await page.locator('#params .param').evaluateAll(rows=>rows.map(el=>el.getBoundingClientRect().top));
    assert.ok(rows.every((y,i)=>i===0||y>rows[i-1]));
    assert.ok((await preset.boundingBox()).y<rows[0]);
    await count.focus();await page.evaluate(()=>{window.overlaySlider=document.activeElement;window.overlayInputEvents=0;window.overlaySlider.addEventListener('input',()=>window.overlayInputEvents++);});
    await page.keyboard.press('ArrowRight');await waitForState(page,'Compiled');
    assert.equal(await count.inputValue(),'3');
    assert.equal(await page.locator('#params .param').first().locator('output').textContent(),'3');
    assert.equal(await page.evaluate(()=>window.overlaySlider===document.activeElement && window.overlaySlider===document.querySelector('#params input')),true);
    const range=await count.boundingBox();
    await page.mouse.move(range.x+range.width*.28,range.y+range.height/2);await page.mouse.down();
    await page.mouse.move(range.x+range.width*.85,range.y+range.height/2,{steps:10});await page.mouse.up();
    assert.ok(Number(await count.inputValue())>=6);
    assert.ok(await page.evaluate(()=>window.overlayInputEvents>=3),'continuous input survives recompiles');
    assert.equal(await page.evaluate(()=>window.overlaySlider===document.activeElement),true);
    await preset.selectOption('wide');await waitForState(page,'Compiled');
    assert.equal(await count.inputValue(),'6');assert.equal(await page.getByRole('slider',{name:'width',exact:true}).inputValue(),'0.6');
    assert.equal(await page.getByRole('checkbox',{name:'enabled',exact:true}).isChecked(),false);
    assert.equal(await page.getByRole('combobox',{name:'style',exact:true}).inputValue(),'blue');
    assert.equal(await preset.inputValue(),'wide');
    const gain=page.getByRole('slider',{name:'gain',exact:true});
    assert.equal(await gain.inputValue(),'-4');assert.ok(Number(await gain.getAttribute('min'))<=-4);
    await preset.selectOption('huge');assert.equal(await gain.inputValue(),'12');assert.ok(Number(await gain.getAttribute('max'))>=12);
    await preset.selectOption('wide');assert.ok(Number(await gain.getAttribute('max'))>=12,'soft bounds do not shrink');
    await page.locator('#action-menu-button').focus();await page.keyboard.press('ArrowDown');await page.keyboard.press('Enter');
    await waitForState(page,'Compiled');
    assert.equal(await preset.inputValue(),'wide','same-source Compile preserves preset');
    assert.ok(Number(await gain.getAttribute('max'))>=12,'same-source Compile preserves expanded bounds');
    assert.equal(await page.evaluate(()=>window.overlaySlider===document.querySelector('#params input')),true);
    assert.notDeepEqual(await keyboardExport(page,'stl'),baselineSTL,'preset changes actual geometry');
    assert.notDeepEqual(await keyboardExport(page,'png'),baselinePNG,'preset changes actual rendering');
    assert.equal(await page.evaluate(()=>window.overlaySlider===document.querySelector('#params input')),true);
    await count.focus();await page.keyboard.press('ArrowLeft');assert.equal(await preset.inputValue(),'');
    await page.keyboard.press('Escape');assert.equal(await page.locator('#parameter-panel').isVisible(),false);
    assert.equal(await page.locator('#scene-parameters-button').evaluate(el=>el===document.activeElement),true);
    await page.keyboard.press('Enter');assert.equal(await count.inputValue(),'5');
    await page.click('#show-gallery');assert.equal(await page.locator('#parameter-panel').isVisible(),false);
    await selectSample(page,'ring.mdg');assert.equal(await page.locator('#scene-parameter-controls').isVisible(),false);
    assert.deepEqual(app.errors,[]);
  }finally{await app.close();}
});

test('actions overlay stays contained and touch operable on narrow and short scenes', async () => {
  const app=await openPage({hasTouch:true,viewport:{width:390,height:844}});const {page}=app;
  try {
    await loadOverlayFixture(page);
    for(const [width,height] of [[390,844],[667,375],[1440,900]]){
      await page.setViewportSize({width,height});
      await page.locator('#scene-parameters-button').tap();
      assert.equal(await page.locator('#parameter-panel').isVisible(),true);
      const panel=await page.locator('#parameter-panel').boundingBox(), view=await page.locator('#view').boundingBox();
      assert.ok(panel.x>=view.x && panel.y>=view.y && panel.x+panel.width<=view.x+view.width+1 && panel.y+panel.height<=view.y+view.height+1);
      assert.ok(await page.locator('#parameter-panel').evaluate(el=>el.clientHeight>0 && getComputedStyle(el).overflowY==='auto'));
      assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
      await page.screenshot({path:`/tmp/actions-overlay-${width}.png`});
      await page.locator('#scene-parameters-button').tap();assert.equal(await page.locator('#parameter-panel').isVisible(),false);
      await openActions(page);
      const menu=await page.locator('#action-menu').boundingBox();
      assert.ok(menu.x>=0&&menu.x+menu.width<=width&&menu.y+menu.height<=height);
      await page.screenshot({path:`/tmp/actions-menu-${width}.png`});
      const target=await page.locator('#action-menu-button').boundingBox();assert.ok(target.width>=(width<=820?44:40));
      await page.keyboard.press('Escape');
    }
    assert.deepEqual(app.errors,[]);
  }finally{await app.close();}
});

test('actions overlay retains descriptive menu and parameter text when font fails', async () => {
  const app=await openPage({},page=>page.route('**/icons/codicon.ttf',route=>route.abort()));const {page}=app;
  try{
    await loadOverlayFixture(page);
    assert.equal(await page.locator('#action-menu-button').innerText(),'Menu');
    assert.equal(await page.locator('#scene-parameters-button').innerText(),'Parameters');
    await openActions(page);assert.equal(await page.locator('#compile').innerText(),'Compile');
    assert.equal(await page.locator('#stl').innerText(),'Export STL');
    await page.keyboard.press('Escape');await openParameters(page);
    assert.equal(await page.locator('#params input[type=range]').count(),3);
    assert.deepEqual(app.errors,[]);
  }finally{await app.close();}
});

async function previewLightingStats(page, bytes) {
  return page.evaluate(async data => {
    const bitmap=await createImageBitmap(new Blob([new Uint8Array(data)],{type:'image/png'}));
    const surface=new OffscreenCanvas(bitmap.width,bitmap.height);const ctx=surface.getContext('2d');ctx.drawImage(bitmap,0,0);
    const pixels=ctx.getImageData(0,0,bitmap.width,bitmap.height).data;
    let maxR=0,visible=0;const reds=new Set();
    for(let i=0;i<pixels.length;i+=4){maxR=Math.max(maxR,pixels[i]);if(pixels[i]>10){visible++;reds.add(pixels[i]);}}
    bitmap.close();return {maxR,visible,shades:reds.size};
  },[...bytes]);
}

test('shared preview lighting lights sphere and respects empty declarations across all backends', {timeout:180000}, async t => {
  const app=await openPage();const {page}=app;
  try{
    await selectSample(page,'sphere.mdg');
    const source=await page.locator('#editor').evaluate(el=>el.value);
    let stl;
    for(const backend of ['webgl2','webgpu','pathtracer']){
      await t.test(backend,async()=>{
        await page.selectOption('#backend',backend);await waitForState(page,'Compiled');
        if(backend==='pathtracer'){
          await selectTraceOption(page,'#trace-resolution','128');
          await selectTraceOption(page,'#trace-samples','8');
          await page.waitForFunction(()=>document.querySelector('#trace-progress').dataset.complete==='true');
        }
        const bytes=await keyboardExport(page,'png');
        const lit=await previewLightingStats(page,bytes);
        console.log('[shared preview lighting]',backend,'lit',JSON.stringify(lit));
        assert.ok(lit.visible>100 && lit.maxR>90 && lit.shades>20,`${backend} has directional preview shading: ${JSON.stringify(lit)}`);
        const currentSTL=await keyboardExport(page,'stl');
        if(stl)assert.equal(Buffer.compare(currentSTL,stl),0,'host lights do not change STL across backends');else stl=currentSTL;
        assert.equal(await page.locator('#editor').evaluate(el=>el.value),source,'host rig does not rewrite source');
        await page.locator('#canvas').screenshot({path:`/tmp/shared-preview-lighting-${backend}.png`});
        if(backend==='pathtracer'){
          const litSnapshot=await page.locator('#canvas').evaluate(canvas=>canvas.toDataURL('image/png'));
          assert.ok((await previewLightingStats(page,Buffer.from(litSnapshot.split(',')[1],'base64'))).maxR>90,'native canvas snapshot captures actual ray pixels');
          await selectTraceOption(page,'#trace-lighting','physical');
          await page.waitForFunction(()=>document.querySelector('#trace-progress').dataset.complete==='true');
          const physical=await previewLightingStats(page,await keyboardExport(page,'png'));
          assert.ok(physical.maxR>90,'Scene intensities does not remove a generated rig');
        }
        await page.locator('#file').setInputFiles({name:'empty-lights.mdg',mimeType:'text/plain',buffer:Buffer.from(source+'\nlightrule DARK\nrule DARK {}\n')});
        await waitForState(page,'Compiled');
        if(backend==='pathtracer')await page.waitForFunction(()=>document.querySelector('#trace-progress').dataset.complete==='true');
        const dark=await previewLightingStats(page,await keyboardExport(page,'png'));
        console.log('[shared preview lighting]',backend,'declared-empty',JSON.stringify(dark));
        assert.ok(dark.maxR<70,`${backend} preserves deliberately empty lighting: ${JSON.stringify(dark)}`);
        if(backend==='pathtracer'){
          await page.locator('#editor .cm-content').fill('startshape MISSING\nrule UNUSED {}');
          await clickAction(page,'#compile');await waitForState(page,'Failed');
          await selectTraceOption(page,'#trace-lighting','preview');
          await page.waitForFunction(()=>document.querySelector('#trace-progress').dataset.complete==='true');
          const snapshot=await page.locator('#canvas').evaluate(canvas=>canvas.toDataURL('image/png'));
          const retained=await previewLightingStats(page,Buffer.from(snapshot.split(',')[1],'base64'));
          console.log('[shared preview lighting] failed source canvas',JSON.stringify(retained));
          assert.ok(retained.maxR<70,'failed undeclared source retains last accepted empty-light policy on redraw');
        }
        await page.locator('#file').setInputFiles({name:'sphere.mdg',mimeType:'text/plain',buffer:Buffer.from(source)});
        await waitForState(page,'Compiled');
      });
    }
    assert.deepEqual(app.errors,[]);
  }finally{await app.close();}
});

test('scene asset manager edits named resources and saves portable scenes for reopening', {timeout:180000}, async()=>{
 const app=await openPage();const {page}=app;
 try{
  await page.click('#show-assets');assert.equal(await page.locator('#assets-pane').isVisible(),true);assert.equal(await page.locator('#source-pane').isVisible(),false);
  assert.equal(await page.locator('#source-pane #font-controls').count(),0);
  await selectSample(page,'extruded-text.mdg');
  await page.waitForFunction(()=>document.querySelector('#asset-inventory').textContent.includes('local-font'));
  const manifest=()=>page.locator('#asset-manifest').evaluate(el=>JSON.parse(el.value));
  const original=await manifest();assert.equal(original.resources['local-font'].kind,'font');
  await page.evaluate(()=>{window.metadataUploads=0;const upload=WebGL2RenderingContext.prototype.bufferData;WebGL2RenderingContext.prototype.bufferData=function(...args){window.metadataUploads++;return upload.apply(this,args);};});
  await page.locator('#asset-scene-details').evaluate(el=>el.open=true);await page.locator('#asset-title').fill('');await page.locator('#asset-description').fill('');
  assert.equal((await manifest()).title,'');assert.equal((await manifest()).description,'');
  await page.locator('#asset-title').fill('My café scene');await page.locator('#asset-description').fill('A scene description\nwith two lines.');
  assert.equal(await page.evaluate(()=>window.metadataUploads),0,'metadata edits do not upload geometry');
  assert.equal(Buffer.from(original.source.split(',')[1],'base64').toString(),await page.locator('#editor').evaluate(el=>el.value));
  await page.locator('#asset-font-name').fill('DisplayFont');await page.selectOption('#bundled-font','OpenSans-Italic.ttf');await page.click('#asset-font-commit');
  await page.waitForFunction(()=>JSON.parse(document.querySelector('#asset-manifest').value).resources.DisplayFont);
  const accepted=(await manifest()).resources.DisplayFont.uri;
  await selectAssetTarget(page,'font','DisplayFont');await page.locator('#font-file').setInputFiles({name:'bad.ttf',mimeType:'font/ttf',buffer:Buffer.from('bad')});await page.click('#asset-font-commit');
  await page.waitForFunction(()=>document.querySelector('#asset-status').textContent.includes('error'));
  assert.equal((await manifest()).resources.DisplayFont.uri,accepted);
  await page.click('#asset-font-cancel');await page.locator('#asset-font-name').fill('GalleryPreview');await page.selectOption('#bundled-font','OpenSans-Regular.ttf');
  assert.equal(await page.locator('#asset-font-commit').isDisabled(),true);assert.match(await page.locator('#asset-font-staged').textContent(),/already exists/);
  assert.equal((await manifest()).resources.GalleryPreview.kind,'image');
  await importAssetFile(page,'environment',fileURLToPath(new URL('./fixtures/public/samples/environments/studio.hdr',import.meta.url)));
  await page.waitForFunction(()=>JSON.parse(document.querySelector('#asset-manifest').value).render?.environment?.resource==='SceneEnvironment');
  await waitForState(page,'Compiled');
  await page.locator('#asset-intensity').fill('0.5');await page.locator('#asset-intensity').dispatchEvent('change');
  await page.waitForFunction(()=>JSON.parse(document.querySelector('#asset-manifest').value).render.environment.intensity===0.5);
  await page.click('#show-editor');const source=await page.locator('#editor').evaluate(el=>el.value);const edited=source+'\n// portable café';
  await page.locator('#editor .cm-content').fill(edited);
  const pending=page.waitForEvent('download');await clickAction(page,'#save-scene');const bytes=await readFile(await browserSession.downloadPath(await pending));const saved=JSON.parse(bytes.toString());
  assert.equal(saved.title,'My café scene');assert.equal(saved.description,'A scene description\nwith two lines.');assert.ok(saved.source.startsWith('data:'));assert.ok(Object.values(saved.resources).every(r=>r.uri.startsWith('data:')));
  await selectSample(page,'ring.mdg');await page.locator('#file').setInputFiles({name:'roundtrip.scene.json',mimeType:'application/json',buffer:bytes});await waitForState(page,'Compiled');
  assert.equal(await page.locator('#editor').evaluate(el=>el.value),edited);
  await page.click('#show-assets');assert.equal((await manifest()).render.environment.intensity,0.5);assert.ok((await manifest()).resources.DisplayFont);assert.equal(await page.locator('#asset-title').inputValue(),'My café scene');assert.equal(await page.locator('#asset-description').inputValue(),'A scene description\nwith two lines.');
  await page.locator('#asset-environment').selectOption('');await page.waitForFunction(()=>!JSON.parse(document.querySelector('#asset-manifest').value).render?.environment);
  assert.ok((await manifest()).resources.SceneEnvironment,'detaching preserves resource');
  const before=await page.locator('#editor').evaluate(el=>el.value);
  await page.locator('#file').setInputFiles({name:'bad.scene.json',mimeType:'application/json',buffer:Buffer.from('{bad')});await waitForState(page,'Load failed');
  assert.equal(await page.locator('#editor').evaluate(el=>el.value),before);assert.ok((await manifest()).resources.DisplayFont);
  for(const [width,height]of[[390,844],[667,375]]){await page.setViewportSize({width,height});assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));await page.screenshot({path:`/tmp/scene-assets-${width}.png`});}
  assert.deepEqual(app.errors,[]);
 }finally{await app.close();}
});

test('scene asset manager cancels stale edits and saves and retains editable invalid models', {timeout:180000}, async()=>{
 const app=await openPage();const {page}=app;
 try{
  await selectSample(page,'extruded-text.mdg');await page.click('#show-assets');
  let release;
  const gate=new Promise(resolve=>{release=resolve;});
  await page.route('**/fonts/open-sans/OpenSans-Italic.ttf',async route=>{await gate;await route.continue();});
  const request=page.waitForRequest('**/fonts/open-sans/OpenSans-Italic.ttf');
  await importBundledFont(page,'OpenSans-Italic.ttf','OtherFont');await request;
  await selectSample(page,'ring.mdg');release();
  await page.waitForResponse('**/fonts/open-sans/OpenSans-Italic.ttf');
  assert.equal(await page.locator('#asset-font-count').textContent(),'(0)');assert.equal(await page.locator('[data-resource="GalleryPreview"]').count(),1);
  await page.unroute('**/fonts/open-sans/OpenSans-Italic.ttf');
  await selectSample(page,'extruded-text.mdg');
  assert.equal(await page.getByRole('button',{name:'Remove local-font',exact:true}).isDisabled(),true);
  await page.click('#show-editor');await page.locator('#editor .cm-content').fill('startshape S\nrule S {}');await page.click('#show-assets');await page.getByRole('button',{name:'Remove local-font',exact:true}).click();await waitForState(page,'Compiled');
  assert.equal(await page.locator('#asset-inventory').textContent().then(s=>s.includes('local-font')),false,'unused font removal commits after source reference is removed');
  await selectSample(page,'extruded-text.mdg');
  const routes=[];let routeWait;
  await page.route('**/fonts/open-sans/OpenSans-Bold.ttf',route=>{routes.push(route);routeWait?.();});
  const untilRequest=()=>new Promise(resolve=>{routeWait=resolve;});
  let seen=untilRequest();await clickAction(page,'#save-scene');await seen;
  await page.click('#show-editor');const source=await page.locator('#editor').evaluate(el=>el.value);await page.locator('#editor .cm-content').fill(source+'\n// newer source');
  await routes.shift().continue();await page.waitForFunction(()=>document.querySelector('#status').textContent.includes('Save canceled'));
  seen=untilRequest();await clickAction(page,'#save-scene');await seen;
  await page.click('#show-assets');await page.locator('#asset-scene-details').evaluate(el=>el.open=true);await page.locator('#asset-title').fill('Updated while saving');
  await routes.shift().continue();await page.waitForFunction(()=>document.querySelector('#status').textContent.includes('Save canceled'));
  seen=untilRequest();await clickAction(page,'#save-scene');await seen;
  seen=untilRequest();await clickAction(page,'#save-scene');await seen;
  const first=routes.shift(),second=routes.shift();
  const download=page.waitForEvent('download');await second.continue();await download;
  const oldResponse=page.waitForResponse(response=>response.request()===first.request());await first.continue();await(await oldResponse).finished();
  await assert.rejects(page.waitForEvent('download',{timeout:1000}),'older Save must not produce another download');
  await page.unroute('**/fonts/open-sans/OpenSans-Bold.ttf');
  assert.deepEqual(app.errors,[]);
 }finally{await app.close();}
});

test('[RND-R195] textured metals compile and export on both studio previews', {timeout: 120000}, async t => {
  const app = await openPage();
  const { page } = app;
  try {
    await selectSample(page, 'textures/material-quads.scene.json');
    const original = await page.locator('#editor').evaluate(el => el.value);
    const metal = original.replace('reflectivity 0', 'metallicity 1 glossiness .8');
    assert.notEqual(metal, original);
    await page.locator('#editor .cm-content').fill(metal);
    await clickAction(page, '#compile');
    await waitForState(page, 'Compiled');
    for (const mode of ['webgl2','webgpu']) {
      if (mode === 'webgpu') {
        if (!(await requireWebGPU(page, t))) return;
        await page.selectOption('#backend',mode);
        await waitForState(page, 'Compiled');
      }
      assert.equal(await page.locator('#backend').inputValue(),mode);
      const downloaded = page.waitForEvent('download');
      await clickAction(page, '#png');
      const png = await readFile(await browserSession.downloadPath(await downloaded));
      assert.ok((await coloredBounds(page,png)).colored > 1000);
    }
    await page.selectOption('#backend','pathtracer');
    await waitForState(page,'Failed');
    assert.match(await page.textContent('#status'),/RND-E006.*texture|texture.*RND-E006/i);
    assert.deepEqual(app.errors, []);
  } finally { await app.close(); }
});

test('[RND-R164] [RND-R165] [RND-R166] [RND-R180] material textures render, export, roundtrip and reject unsupported backends', {timeout:180000}, async(t)=>{
 const app=await openPage();const {page}=app;
 try{
  if(!(await requireWebGPU(page,t)))return;
  await selectSample(page,'textures/material-quads.scene.json');
  assert.equal(await page.locator('#backend').inputValue(),'webgl2');
  for(const mode of ['webgl2','webgpu']){
  if(mode==='webgpu'){await page.selectOption('#backend',mode);await waitForState(page,'Compiled');}
  assert.equal(await page.locator('#backend').inputValue(),mode);
  await page.screenshot({path:'/tmp/material-texture-quads.png'});
  const pendingPNG=page.waitForEvent('download');await clickAction(page,'#png');
  const png=await readFile(await browserSession.downloadPath(await pendingPNG));
  const colorCounts=await page.evaluate(async bytes=>{
   const bitmap=await createImageBitmap(new Blob([new Uint8Array(bytes)]));
   const canvas=new OffscreenCanvas(bitmap.width,bitmap.height);const ctx=canvas.getContext('2d');ctx.drawImage(bitmap,0,0);bitmap.close();const pixels=ctx.getImageData(0,0,canvas.width,canvas.height).data;
   const counts=[0,0,0,0];for(let i=0;i<pixels.length;i+=4){const[r,g,b]=pixels.slice(i,i+3);if(r>g*1.6&&r>b*1.6&&r>40)counts[0]++;if(g>r*1.4&&g>b*1.4&&g>40)counts[1]++;if(b>r*1.4&&b>g*1.4&&b>40)counts[2]++;if(r>80&&g>80&&b<Math.min(r,g)*.65)counts[3]++;}return counts;
  },[...png]);assert.ok(colorCounts.every(n=>n>500),`quadrant colors: ${colorCounts}`);
  }
  const pending=page.waitForEvent('download');await clickAction(page,'#save-scene');const bytes=await readFile(await browserSession.downloadPath(await pending));const saved=JSON.parse(bytes.toString());
  assert.ok(saved.resources.Quadrants.uri.startsWith('data:application/octet-stream;base64,'));assert.deepEqual([...Buffer.from(saved.resources.Quadrants.uri.split(',')[1],'base64').subarray(0,8)],[137,80,78,71,13,10,26,10]);assert.deepEqual(Buffer.from(saved.resources.Tiles.uri.split(',')[1],'base64'),await readFile(new URL('./fixtures/public/samples/textures/tiles.png',import.meta.url)));
  await selectSample(page,'sphere.mdg');await page.locator('#file').setInputFiles({name:'texture-roundtrip.scene.json',mimeType:'application/json',buffer:bytes});await waitForState(page,'Compiled');
  await page.selectOption('#backend','webgl2');await waitForState(page,'Compiled');
  {
   await page.selectOption('#backend','pathtracer');await waitForState(page,'Failed');assert.match(await page.locator('#status').textContent(),/RND-E006.*texture|texture.*RND-E006/i);
   await page.selectOption('#backend','webgpu');await waitForState(page,'Compiled');
  }
  await selectSample(page,'textures/uv-ribbon.scene.json');await page.screenshot({path:'/tmp/material-texture-ribbon.png'});
  await page.click('#show-assets');await page.locator('#asset-image-name').fill('Quadrants');
  await importAssetFile(page,'image',{name:'bad.png',mimeType:'image/png',buffer:Buffer.from('bad')});
  await page.waitForFunction(()=>document.querySelector('#asset-status').textContent.includes('error'));
  await importAssetFile(page,'image',fileURLToPath(new URL('./fixtures/public/samples/textures/tiles.png',import.meta.url)));
  await page.waitForFunction(()=>document.querySelector('#asset-status').textContent.startsWith('Replaced Quadrants'));
  const replacedImage=await page.locator('#asset-manifest').evaluate(el=>JSON.parse(el.value).resources.Quadrants.uri);assert.deepEqual(Buffer.from(replacedImage.split(',')[1],'base64'),await readFile(new URL('./fixtures/public/samples/textures/tiles.png',import.meta.url)));
  await waitForState(page,'Compiled');
  // New plain source cannot reuse a previous manifest's decoded image.
  await page.locator('#file').setInputFiles({name:'missing.mdg',mimeType:'text/plain',buffer:Buffer.from('startshape S\nrule S { MATERIAL {texture "Quadrants"} VERTEX {} VERTEX {x 1} VERTEX {y 1} }')});
  await waitForState(page,'Failed');assert.match(await page.locator('#status').textContent(),/Quadrants|image|resource/i);
  assert.deepEqual(app.errors,[]);
 }finally{await app.close();}
});

for(const mode of ['webgl2','webgpu']) test(`[RND-R164] [RND-R180] [RND-R181] explicit UV orientation, transforms, wrap, filters, minification and spherical mapping on ${mode}`, {timeout:180000}, async(t)=>{
 const app=await openPage();const {page}=app;
 try{
  if(mode==='webgpu'){
   if(!(await requireWebGPU(page,t)))return;
   await page.selectOption('#backend',mode);await waitForState(page,'Compiled');
  }
  await selectSample(page,'textures/material-quads.scene.json');
  assert.equal(await page.locator('#backend').inputValue(),mode);
  const source=(settings,u=.25,v=.75,variable=false)=>`startshape S
camerarule C
cameratarget T
rule C {FRAME {z 4}}
rule T {FRAME {}}
rule S { MATERIAL {basecolor 1 1 1 reflectivity 0 texture "Quadrants" ${settings}}
VERTEX {x -1 y -1 u ${u} v ${v}} VERTEX {x 1 y -1 u ${variable?u+1:u} v ${v}} VERTEX {x 1 y 1 u ${variable?u+1:u} v ${variable?v+1:v}}
VERTEX {x -1 y -1 u ${u} v ${v}} VERTEX {x 1 y 1 u ${variable?u+1:u} v ${variable?v+1:v}} VERTEX {x -1 y 1 u ${u} v ${variable?v+1:v}} }`;
  async function sample(settings,u,v,variable){
   const text=source(settings,u,v,variable);
   await page.locator('#editor .cm-content').fill(variable==='sphere'?text.slice(0,text.indexOf('VERTEX'))+'BALL {} }':text);await clickAction(page,'#compile');await waitForState(page,'Compiled');
   const png=await page.locator('#canvas').screenshot();return page.evaluate(async bytes=>{const bitmap=await createImageBitmap(new Blob([new Uint8Array(bytes)]));const c=new OffscreenCanvas(bitmap.width,bitmap.height);const ctx=c.getContext('2d');ctx.drawImage(bitmap,0,0);bitmap.close();return [...ctx.getImageData(c.width>>1,c.height>>1,1,1).data].slice(0,3);},[...png]);
  }
  const red=await sample('filter "nearest"');assert.ok(red[0]>red[1]*2&&red[0]>red[2]*2,`V orientation ${red}`);
  const green=await sample('uvoffset .5 0 filter "nearest"');assert.ok(green[1]>green[0]*2,`offset ${green}`);
  const repeat=await sample('wrap "repeat" filter "nearest"',1.25,.75);assert.deepEqual(repeat,red);
  const clamp=await sample('wrap "clamp" filter "nearest"',1.25,.75);assert.deepEqual(clamp,green);
  const nearest=await sample('filter "nearest"',.499,.75);const linear=await sample('filter "linear"',.499,.75);assert.ok(linear[1]>nearest[1]+35,`filters ${nearest} / ${linear}`);
  const mip=await sample('uvscale 10000 10000 filter "linear"',0,0,true);assert.ok(Math.min(...mip)>60&&Math.max(...mip)-Math.min(...mip)<100,`mip ${mip}`);
  // A retained textured globe can share a draw with a dynamic construction.
  const mixed = source('filter "nearest"').split('VERTEX')[0] +
    'BALL {} MARKER {x 1.5 s .1} }\nrule MARKER dynamic { BALL {} }';
  await page.locator('#editor .cm-content').fill(mixed);
  await clickAction(page,'#compile');
  await waitForState(page,'Compiled');
  const globe=await sample('uvoffset -.25 .25 filter "nearest"',0,0,'sphere');
  assert.ok(globe[0]>globe[1]*2&&globe[0]>globe[2]*2,`sphere +Z meridian ${globe}`);
  const shifted=await sample('uvoffset .25 .25 filter "nearest"',0,0,'sphere');
  assert.ok(shifted[1]>shifted[0]*2,`sphere offset ${shifted}`);
  assert.deepEqual(app.errors,[]);
 }finally{await app.close();}
});

test('[RND-R166] image assets reject alpha, supersede stale decodes and compile newly bound JPEGs', {timeout:180000}, async(t)=>{
 const app=await openPage();const {page}=app;
 try{
  if(!(await requireWebGPU(page,t)))return;
  await selectSample(page,'textures/material-quads.scene.json');await page.click('#show-assets');await page.locator('#asset-image-name').fill('constructor');
  const generated=await page.evaluate(()=>{const c=document.createElement('canvas');c.width=c.height=8;const ctx=c.getContext('2d');const alpha=c.toDataURL();ctx.fillStyle='#22cc88';ctx.fillRect(0,0,8,8);return {alpha,jpeg:c.toDataURL('image/jpeg')};});
  await importAssetFile(page,'image',{name:'alpha.png',mimeType:'image/png',buffer:Buffer.from(generated.alpha.split(',')[1],'base64')});await page.waitForFunction(()=>document.querySelector('#asset-status').textContent.includes('opaque'));
  await page.evaluate(()=>{const original=window.createImageBitmap.bind(window);window.holdImageDecode=true;window.createImageBitmap=async(...args)=>{const bitmap=await original(...args);if(window.holdImageDecode){window.holdImageDecode=false;window.decodeWaiting=true;await new Promise(resolve=>window.releaseImageDecode=resolve);}return bitmap;};});
  await importAssetFile(page,'image',fileURLToPath(new URL('./fixtures/public/samples/textures/quadrants.png',import.meta.url)));await page.waitForFunction(()=>window.decodeWaiting);
  const jpeg=Buffer.from(generated.jpeg.split(',')[1],'base64');
  await importAssetFile(page,'image',{name:'replacement.jpg',mimeType:'image/jpeg',buffer:jpeg});
  await page.waitForFunction(()=>Object.hasOwn(JSON.parse(document.querySelector('#asset-manifest').value).resources,'constructor'));
  const accepted=await page.locator('#asset-manifest').evaluate(el=>JSON.parse(el.value).resources.constructor.uri);
  assert.deepEqual(Buffer.from(accepted.split(',')[1],'base64'),jpeg);
  await page.evaluate(()=>window.releaseImageDecode());
  await page.waitForFunction(()=>document.querySelector('#asset-image-file').value==='');
  assert.equal(await page.locator('#asset-manifest').evaluate(el=>JSON.parse(el.value).resources.constructor.uri),accepted);
  await page.click('#show-editor');const source=await page.locator('#editor').evaluate(el=>el.value);await page.locator('#editor .cm-content').fill(source.replaceAll('"Quadrants"','"constructor"'));await clickAction(page,'#compile');await waitForState(page,'Compiled');
  const image=await page.locator('#canvas').screenshot();const counts=await page.evaluate(async bytes=>{const bitmap=await createImageBitmap(new Blob([new Uint8Array(bytes)]));const c=new OffscreenCanvas(bitmap.width,bitmap.height);const ctx=c.getContext('2d');ctx.drawImage(bitmap,0,0);bitmap.close();const pixels=ctx.getImageData(0,0,c.width,c.height).data;let green=0,other=0;for(let i=0;i<pixels.length;i+=4){const[r,g,b]=pixels.slice(i,i+3);if(g>r*1.5&&g>b*1.2&&g>40)green++;if((r>g*1.5&&r>b*1.5&&r>40)||(b>r*1.5&&b>g*1.5&&b>40))other++;}return {green,other};},[...image]);assert.ok(counts.green>1000&&counts.other===0,`new JPEG pixels: ${JSON.stringify(counts)}`);
  const pending=page.waitForEvent('download');await clickAction(page,'#save-scene');const saved=JSON.parse(await readFile(await browserSession.downloadPath(await pending),'utf8'));assert.deepEqual(Buffer.from(saved.resources.constructor.uri.split(',')[1],'base64'),jpeg);
  assert.deepEqual(app.errors,[]);
 }finally{await app.close();}
});

test('[RND-R168] [RND-R169] [RND-R170] [RND-R171] scene asset usability supports explicit multi-resource editing and portable saves', {timeout:180000}, async(t)=>{
 const app=await openPage();const {page}=app;
 try{
  if(!(await requireWebGPU(page,t)))return;
  await page.click('#show-assets');
  const manifest=()=>page.locator('#asset-manifest').evaluate(el=>JSON.parse(el.value));
  for(const [name,font]of[['Heading','OpenSans-Bold.ttf'],['Body','OpenSans-Regular.ttf']]){
   await page.locator('#asset-font-name').fill(name);await page.selectOption('#bundled-font',font);
   assert.equal(Object.hasOwn((await manifest()).resources??{},name),false,'selection is staged');
   await page.locator('#asset-font-commit').focus();await page.keyboard.press('Enter');await page.waitForFunction(name=>Object.hasOwn(JSON.parse(document.querySelector('#asset-manifest').value).resources,name),name);
  }
  assert.equal(await page.locator('#asset-font-count').textContent(),'(2)');
  const accepted=(await manifest()).resources.Heading.uri;
  await page.getByRole('button',{name:'Replace Heading',exact:true}).click();assert.equal(await page.locator('#asset-font-name').getAttribute('readonly'),'');
  await page.selectOption('#bundled-font','OpenSans-Italic.ttf');assert.equal((await manifest()).resources.Heading.uri,accepted);
  await page.locator('#asset-font-cancel').focus();await page.keyboard.press('Space');assert.equal((await manifest()).resources.Heading.uri,accepted);
  await page.locator('#asset-font-name').fill('Heading');await page.selectOption('#bundled-font','OpenSans-Italic.ttf');assert.equal(await page.locator('#asset-font-commit').isDisabled(),true);assert.match(await page.locator('#asset-font-staged').textContent(),/already exists/);
  await page.getByRole('button',{name:'Replace Body',exact:true}).click();await page.selectOption('#bundled-font','OpenSans-Italic.ttf');const oldBody=(await manifest()).resources.Body.uri;await page.click('#asset-font-commit');await page.waitForFunction(old=>JSON.parse(document.querySelector('#asset-manifest').value).resources.Body.uri!==old,oldBody);assert.equal((await manifest()).resources.Heading.uri,accepted);
  const heading=page.locator('[data-resource="Heading"]');
  await heading.locator('summary').click();await heading.locator('[data-ready="true"]').waitFor();assert.equal(await heading.locator('.asset-specimen').textContent(),'Aa Bb Cc · 0123456789');
  const faces=await page.evaluate(()=>[...document.fonts].filter(f=>f.family.startsWith('SceneAssetPreview')).length);assert.equal(faces,1);await heading.locator('summary').click();await page.waitForFunction(()=>![...document.fonts].some(f=>f.family.startsWith('SceneAssetPreview')));
  await page.evaluate(()=>Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:async()=>{throw Error('denied');}}}));
  const source=await page.locator('#editor').evaluate(el=>el.value);await page.getByRole('button',{name:'Copy reference for Heading',exact:true}).click();await heading.getByText('Clipboard unavailable.',{exact:false}).waitFor();assert.equal(await heading.locator('textarea').inputValue(),'GLYPHS("Heading", "Text", .002)');assert.equal(await page.locator('#editor').evaluate(el=>el.value),source);
  assert.equal(await heading.locator('textarea').evaluate(el=>el.selectionEnd-el.selectionStart), 'GLYPHS("Heading", "Text", .002)'.length);
  await page.evaluate(()=>{const original=FontFace.prototype.load;FontFace.prototype.load=async function(){const font=await original.call(this);window.fontPreviewWaiting=true;await new Promise(resolve=>window.releaseFontPreview=()=>{window.fontPreviewReleased=true;resolve();});return font;};});
  await heading.locator('summary').click();await page.waitForFunction(()=>window.fontPreviewWaiting);
  await page.click('#show-editor');await page.locator('#editor .cm-content').fill(source+'\nrule UNUSED_FONT {GLYPHS("Heading", "Hi", .002)}');await page.click('#show-assets');assert.equal(await page.getByRole('button',{name:'Remove Heading',exact:true}).isDisabled(),true);assert.match(await heading.textContent(),/Model font/);await page.evaluate(()=>window.releaseFontPreview());await page.waitForFunction(()=>window.fontPreviewReleased);assert.equal(await page.evaluate(()=>[...document.fonts].filter(f=>f.family.startsWith('SceneAssetPreview')).length),0,'stale preview cannot install a font face');
  await page.locator('#asset-image-name').fill('Tiles');await page.locator('#asset-image-file').setInputFiles(fileURLToPath(new URL('./fixtures/public/samples/textures/tiles.png',import.meta.url)));assert.equal(Object.hasOwn((await manifest()).resources,'Tiles'),false);await page.click('#asset-image-commit');await page.waitForFunction(()=>JSON.parse(document.querySelector('#asset-manifest').value).resources.Tiles);
  const image=page.locator('[data-resource="Tiles"]');await image.locator('summary').click();await image.locator('[data-ready="true"]').waitFor();assert.match(await image.textContent(),/64 × 64 px/);assert.equal(await image.locator('canvas').count(),1);
  await page.locator('#asset-image-name').fill('DuplicateTiles');await page.locator('#asset-image-file').setInputFiles({name:'copy.png',mimeType:'image/png',buffer:await readFile(new URL('./fixtures/public/samples/textures/tiles.png',import.meta.url))});await page.click('#asset-image-commit');await page.waitForFunction(()=>JSON.parse(document.querySelector('#asset-manifest').value).resources.DuplicateTiles);
  assert.equal(await page.locator('[data-resource="Tiles"] .asset-origin').textContent(),'tiles.png');assert.equal(await page.locator('[data-resource="DuplicateTiles"] .asset-origin').textContent(),'copy.png');await page.getByRole('button',{name:'Remove DuplicateTiles',exact:true}).click();await page.waitForFunction(()=>!Object.hasOwn(JSON.parse(document.querySelector('#asset-manifest').value).resources,'DuplicateTiles'));
  for(const name of ['SkyA','SkyB']){
   await page.locator('#asset-environment-name').fill(name);await page.locator('#asset-environment-file').setInputFiles(fileURLToPath(new URL('./fixtures/public/samples/environments/studio.hdr',import.meta.url)));assert.equal(Object.hasOwn((await manifest()).resources,name),false);await page.click('#asset-environment-commit');await page.waitForFunction(name=>JSON.parse(document.querySelector('#asset-manifest').value).render?.environment?.resource===name,name);await waitForState(page,'Compiled');
  }
  await page.locator('#asset-intensity').fill('0.6');await page.locator('#asset-intensity').dispatchEvent('change');await page.waitForFunction(()=>JSON.parse(document.querySelector('#asset-manifest').value).render.environment.intensity===.6);
  await page.getByRole('button',{name:'Replace SkyB',exact:true}).click();await page.locator('#asset-environment-file').setInputFiles(fileURLToPath(new URL('./fixtures/public/samples/environments/daylight.hdr',import.meta.url)));await page.click('#asset-environment-commit');await page.waitForFunction(()=>document.querySelector('#asset-status').textContent.startsWith('Replaced SkyB'));assert.equal((await manifest()).render.environment.intensity,.6);
  await page.getByRole('button',{name:'Replace SkyA',exact:true}).click();await page.locator('#asset-environment-file').setInputFiles(fileURLToPath(new URL('./fixtures/public/samples/environments/daylight.hdr',import.meta.url)));await page.click('#asset-environment-commit');await page.waitForFunction(()=>document.querySelector('#asset-status').textContent.startsWith('Replaced SkyA'));assert.equal((await manifest()).render.environment.resource,'SkyB');
  await page.locator('[data-resource="SkyA"] summary').click();await page.locator('[data-resource="SkyA"] [data-ready="true"]').waitFor();assert.match(await page.locator('[data-resource="SkyA"]').textContent(),/HDR · .* px/);
  const pending=page.waitForEvent('download');await page.click('#asset-save-scene');const bytes=await readFile(await browserSession.downloadPath(await pending));const saved=JSON.parse(bytes.toString());for(const name of ['Heading','Body','Tiles','SkyA','SkyB'])assert.ok(saved.resources[name].uri.startsWith('data:'));
  await selectSample(page,'sphere.mdg');await page.locator('#file').setInputFiles({name:'multi-assets.scene.json',mimeType:'application/json',buffer:bytes});await waitForState(page,'Compiled');assert.equal(await page.locator('#asset-font-count').textContent(),'(2)');assert.equal(await page.locator('#asset-environment-count').textContent(),'(2)');
  assert.match(await page.locator('[data-resource="Heading"] .asset-origin').textContent(),/Embedded resource/,'old-document filename provenance is released');
  const presetManifest=await manifest();presetManifest.resources.PresetPreview=presetManifest.resources.Tiles;presetManifest.presets={PreviewOnly:{thumbnail:{resource:'PresetPreview'}}};
  await page.locator('#file').setInputFiles({name:'preset-assets.scene.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(presetManifest))});await waitForState(page,'Compiled');assert.equal(await page.getByRole('button',{name:'Remove PresetPreview',exact:true}).isDisabled(),true);assert.match(await page.locator('[data-resource="PresetPreview"]').textContent(),/Preset PreviewOnly thumbnail/);
  await page.screenshot({path:'/tmp/assets-usability-desktop.png'});
  for(const [width,height]of[[390,844],[667,375]]){await page.setViewportSize({width,height});await page.locator('#asset-font-heading').scrollIntoViewIfNeeded();assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));await page.screenshot({path:`/tmp/assets-usability-${width}.png`});}
  assert.deepEqual(app.errors,[]);
 }finally{await app.close();}
});

test('[CAM-R041] Reset view follows actual user offsets, not animation or no-op input', {timeout:120000}, async(t)=>{
 const app=await openPage();const {page}=app;
 try{
  const reset=page.locator('#reset-camera');
  for(const backend of ['webgl2','webgpu']){
   if(backend==='webgpu'&&!(await requireWebGPU(page,t)))return;
   await page.selectOption('#backend',backend);await waitForState(page,'Compiled');await selectSample(page,'primitives.mdg');
   assert.equal(await reset.isDisabled(),true,'fresh view is neutral');
   const canvas=page.locator('#canvas');
   await canvas.dispatchEvent('wheel',{deltaY:0});await canvas.click();assert.equal(await reset.isDisabled(),true,'zero wheel/click do not change camera');
   await page.locator('#timeline').evaluate(el=>{el.value='3';el.dispatchEvent(new Event('input',{bubbles:true}));});assert.equal(await reset.isDisabled(),true,'authored camera seek is not an offset');
   const time=await page.locator('#time').textContent();await page.locator('#play').click();await page.waitForFunction(time=>document.querySelector('#time').textContent!==time,time);await page.locator('#play').click();assert.equal(await reset.isDisabled(),true,'authored camera playback stays neutral');
   const rect=await canvas.boundingBox();const x=rect.x+rect.width*.5,y=rect.y+rect.height*.5;
   await page.mouse.move(x,y);await page.mouse.down();await page.mouse.move(x+50,y+25);await page.mouse.up();assert.equal(await reset.isEnabled(),true,'orbit enables reset');
   const source=await page.locator('#editor').evaluate(el=>el.value);await page.locator('#editor .cm-content').fill(source+'\n// retained offset');assert.equal(await reset.isEnabled(),true,'edited source retains reset availability');await clickAction(page,'#compile');await waitForState(page,'Compiled');assert.equal(await reset.isEnabled(),true,'compile retains actual offset');
   await reset.focus();await page.keyboard.press('Enter');assert.equal(await reset.isDisabled(),true,'reset restores neutral state');
   await canvas.dispatchEvent('wheel',{deltaY:100});assert.equal(await reset.isEnabled(),true);await canvas.dispatchEvent('wheel',{deltaY:-100});assert.equal(await reset.isDisabled(),true,'inverse zoom returns to neutral');
   await page.mouse.move(x,y);await page.mouse.down({button:'right'});await page.mouse.move(x+35,y+20);await page.mouse.up({button:'right'});assert.equal(await reset.isEnabled(),true,'pan enables reset');await reset.click();assert.equal(await reset.isDisabled(),true);
   if(backend==='webgl2'){
    await page.evaluate(()=>{const original=WebGL2RenderingContext.prototype.drawArrays;WebGL2RenderingContext.prototype.drawArrays=function(...args){if(window.failResetDraw){window.failResetDraw=false;throw Error('test draw failure');}return original.apply(this,args);};window.failResetDraw=true;});
    await canvas.dispatchEvent('wheel',{deltaY:100});assert.equal(await reset.isEnabled(),true,'failed draw still reflects accepted camera mutation');await reset.click();assert.equal(await reset.isDisabled(),true);
   }
  }
  assert.deepEqual(app.errors,['Frame submission failed: Error: test draw failure'],'only the deliberately injected draw error is reported');
 }finally{await app.close();}
});

test('[MSH-R006] imported OBJ/STL meshes render and export identically across backends', {timeout:180000}, async(t)=>{
 const app=await openPage();const {page}=app;
 try{
  const download=async(id)=>{const event=page.waitForEvent('download');await clickAction(page,id);return readFile(await browserSession.downloadPath(await event));};
  let expected;
  for(const backend of ['webgl2','webgpu','pathtracer']){
   if(backend!=='webgl2'&&!(await requireWebGPU(page,t)))return;
   if(backend==='pathtracer')await page.evaluate(()=>{document.querySelector('#trace-resolution').value='128';document.querySelector('#trace-samples').value='8';});
   await page.selectOption('#backend',backend);await waitForState(page,'Compiled');await selectSample(page,'meshes/imported-meshes.scene.json');
   if(backend==='pathtracer')await page.waitForFunction(()=>document.querySelector('#trace-progress').dataset.complete==='true');
   const stl=await download('#stl');assert.equal(stl.readUInt32LE(80),16);if(expected)assert.deepEqual(stl,expected);else expected=stl;
   const png=await download('#png');const bounds=await coloredBounds(page,png);assert.ok(bounds.colored>200,`${backend} mesh pixels: ${bounds.colored}`);
   await page.screenshot({path:`/tmp/mesh-assets-${backend}.png`});
  }
  assert.deepEqual(app.errors,[]);
 }finally{await app.close();}
});

test('[MSH-R007] Assets stage, preview, replace, guard races and portably reopen mesh resources', {timeout:180000}, async()=>{
 const app=await openPage();const {page}=app;
 try{
  await selectSample(page,'meshes/imported-meshes.scene.json');await page.click('#show-assets');
  const manifest=()=>page.locator('#asset-manifest').evaluate(el=>JSON.parse(el.value));
  const meshFile=(name)=>fileURLToPath(new URL(`./fixtures/public/samples/meshes/${name}`,import.meta.url));
  assert.equal(await page.locator('#asset-mesh-count').textContent(),'(2)');
  const pyramid=page.locator('[data-resource="Pyramid"]');await pyramid.locator('summary').click();await pyramid.locator('[data-ready="true"]').waitFor();assert.match(await pyramid.textContent(),/OBJ · 6 triangles.*UVs supplied/);assert.equal(await pyramid.locator('canvas').count(),1);assert.equal(await page.getByRole('button',{name:'Remove Pyramid',exact:true}).isDisabled(),true);
  const source=await page.locator('#editor').evaluate(el=>el.value);await page.getByRole('button',{name:'Copy reference for Pyramid',exact:true}).click();assert.equal(await pyramid.locator('textarea').inputValue(),'MESH("Pyramid") { R .8 G .8 B .8 }');assert.equal(await page.locator('#editor').evaluate(el=>el.value),source);
  await page.locator('#asset-mesh-name').fill('Extra');await page.locator('#asset-mesh-file').setInputFiles(meshFile('pyramid.obj'));assert.equal(Object.hasOwn((await manifest()).resources,'Extra'),false);await page.click('#asset-mesh-commit');await page.waitForFunction(()=>JSON.parse(document.querySelector('#asset-manifest').value).resources.Extra);assert.equal((await manifest()).resources.Extra.format,'obj');
  const before=(await manifest()).resources.Extra;await page.getByRole('button',{name:'Replace Extra',exact:true}).click();await page.locator('#asset-mesh-file').setInputFiles(meshFile('tetrahedron.stl'));assert.deepEqual((await manifest()).resources.Extra,before);await page.click('#asset-mesh-cancel');assert.deepEqual((await manifest()).resources.Extra,before);
  await page.getByRole('button',{name:'Replace Extra',exact:true}).click();await page.locator('#asset-mesh-file').setInputFiles({name:'invalid.obj',mimeType:'text/plain',buffer:Buffer.from('bad')});await page.click('#asset-mesh-commit');await page.waitForFunction(()=>document.querySelector('#asset-status').textContent.includes('MSH-E001'));assert.deepEqual((await manifest()).resources.Extra,before);
  await page.locator('#asset-mesh-file').setInputFiles(meshFile('tetrahedron.stl'));await page.click('#asset-mesh-commit');await page.waitForFunction(()=>JSON.parse(document.querySelector('#asset-manifest').value).resources.Extra.format==='stl');assert.equal((await manifest()).resources.Pyramid.format,'obj');
  await page.evaluate(()=>{const original=File.prototype.arrayBuffer;File.prototype.arrayBuffer=async function(){const bytes=await original.call(this);if(this.name==='slow.obj'){window.meshReadWaiting=true;await new Promise(resolve=>window.releaseMeshRead=()=>{window.meshReadReleased=true;resolve();});}return bytes;};});
  await page.getByRole('button',{name:'Replace Extra',exact:true}).click();await page.locator('#asset-mesh-file').setInputFiles({name:'slow.obj',mimeType:'text/plain',buffer:await readFile(meshFile('pyramid.obj'))});await page.click('#asset-mesh-commit');await page.waitForFunction(()=>window.meshReadWaiting);
  await page.locator('#asset-mesh-file').setInputFiles(meshFile('uv-panel.obj'));await page.click('#asset-mesh-commit');await page.waitForFunction(()=>document.querySelector('#asset-status').textContent.startsWith('Replaced Extra'));const latest=(await manifest()).resources.Extra;assert.equal(latest.format,'obj');await page.evaluate(()=>window.releaseMeshRead());await page.waitForFunction(()=>window.meshReadReleased);assert.deepEqual((await manifest()).resources.Extra,latest);
  const event=page.waitForEvent('download');await page.click('#asset-save-scene');const bytes=await readFile(await browserSession.downloadPath(await event));const saved=JSON.parse(bytes.toString());for(const[name,file,format]of[['Pyramid','pyramid.obj','obj'],['Facet','tetrahedron.stl','stl'],['Extra','uv-panel.obj','obj']]){assert.equal(saved.resources[name].format,format);assert.deepEqual(Buffer.from(saved.resources[name].uri.split(',')[1],'base64'),await readFile(meshFile(file)));}
  await selectSample(page,'sphere.mdg');assert.equal(await page.locator('#asset-mesh-count').textContent(),'(0)');await page.locator('#file').setInputFiles({name:'mesh-roundtrip.scene.json',mimeType:'application/json',buffer:bytes});await waitForState(page,'Compiled');assert.equal(await page.locator('#asset-mesh-count').textContent(),'(3)');
  await page.locator('[data-resource="Extra"] summary').click();await page.locator('[data-resource="Extra"] [data-ready="true"]').waitFor();await page.screenshot({path:'/tmp/mesh-assets-panel.png'});
  for(const[width,height]of[[390,844],[667,375]]){await page.setViewportSize({width,height});await page.locator('#asset-mesh-heading').scrollIntoViewIfNeeded();assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));await page.screenshot({path:`/tmp/mesh-assets-panel-${width}.png`});}
  await page.setViewportSize({width:1440,height:900});await selectSample(page,'sphere.mdg');await page.click('#show-editor');await page.locator('#editor .cm-content').fill(source);await clickAction(page,'#compile');await waitForState(page,'Failed');assert.match(await page.locator('#diagnostics').textContent(),/MSH-E003/);
  assert.deepEqual(app.errors,[]);
 }finally{await app.close();}
});

test('[MSH-R005] OBJ UVs feed material textures and STL without UVs gives a recoverable diagnostic', {timeout:120000}, async(t)=>{
 const app=await openPage();const {page}=app;
 try{
  if(!(await requireWebGPU(page,t)))return;
  await selectSample(page,'textures/material-quads.scene.json');await page.click('#show-assets');await page.locator('#asset-mesh-name').fill('Panel');await importAssetFile(page,'mesh',fileURLToPath(new URL('./fixtures/public/samples/meshes/uv-panel.obj',import.meta.url)));await page.waitForFunction(()=>JSON.parse(document.querySelector('#asset-manifest').value).resources.Panel);
  const source='startshape S\ncamerarule CAMERA\ncameratarget TARGET\nrule CAMERA {FRAME {z 4}}\nrule TARGET {FRAME {}}\nrule S {MATERIAL {basecolor 1 1 1 reflectivity 0 texture "Quadrants" wrap "clamp" filter "nearest"} MESH("Panel")}';
  await page.click('#show-editor');await page.locator('#editor .cm-content').fill(source);await clickAction(page,'#compile');await waitForState(page,'Compiled');
  const event=page.waitForEvent('download');await clickAction(page,'#png');const png=await readFile(await browserSession.downloadPath(await event));const counts=await page.evaluate(async bytes=>{const bitmap=await createImageBitmap(new Blob([new Uint8Array(bytes)]));const c=new OffscreenCanvas(bitmap.width,bitmap.height);const ctx=c.getContext('2d');ctx.drawImage(bitmap,0,0);bitmap.close();const p=ctx.getImageData(0,0,c.width,c.height).data;const n=[0,0,0,0];for(let i=0;i<p.length;i+=4){const[r,g,b]=p.slice(i,i+3);if(r>g*1.6&&r>b*1.6&&r>40)n[0]++;if(g>r*1.4&&g>b*1.4&&g>40)n[1]++;if(b>r*1.4&&b>g*1.4&&b>40)n[2]++;if(r>80&&g>80&&b<Math.min(r,g)*.65)n[3]++;}return n;},[...png]);assert.ok(counts.every(n=>n>500),`textured OBJ quadrants: ${counts}`);await page.screenshot({path:'/tmp/mesh-assets-textured-obj.png'});
  await page.click('#show-assets');await page.getByRole('button',{name:'Replace Panel',exact:true}).click();await page.locator('#asset-mesh-file').setInputFiles(fileURLToPath(new URL('./fixtures/public/samples/meshes/tetrahedron.stl',import.meta.url)));await page.click('#asset-mesh-commit');await waitForState(page,'Failed');assert.match(await page.locator('#diagnostics').textContent(),/MSH-E004/);
  await page.getByRole('button',{name:'Replace Panel',exact:true}).click();await page.locator('#asset-mesh-file').setInputFiles(fileURLToPath(new URL('./fixtures/public/samples/meshes/uv-panel.obj',import.meta.url)));await page.click('#asset-mesh-commit');await waitForState(page,'Compiled');assert.deepEqual(app.errors,[]);
 }finally{await app.close();}
});

test('[RND-R166] [MSH-R007] newly opened textured MDG reports missing images after Assets resets', {timeout:90000}, async(t)=>{
 const app=await openPage();const {page}=app;
 try{
  if(!(await requireWebGPU(page,t)))return;
  await selectSample(page,'meshes/imported-meshes.scene.json');await page.selectOption('#backend','webgpu');await waitForState(page,'Compiled');await page.click('#show-assets');
  await page.locator('#file').setInputFiles({name:'missing-texture.mdg',mimeType:'text/plain',buffer:Buffer.from('startshape S\nrule S { MATERIAL {texture "MissingImage"} VERTEX {} VERTEX {x 1} VERTEX {y 1} }')});
  await waitForState(page,'Failed');assert.match(await page.locator('#status').textContent(),/Missing image resource MissingImage/);assert.equal(await page.locator('#asset-mesh-count').textContent(),'(0)');assert.equal(await page.locator('#png').isDisabled(),true);assert.deepEqual(app.errors,[]);
 }finally{await app.close();}
});


test('[RND-R184] [RND-R185] scene shaders default on beside the backend selector and allow recovery after a compiler error', {timeout: 90000}, async () => {
  const app = await openPage();
  const { page } = app;
  try {
    await selectSample(page, 'sphere.mdg');
    await selectAssetTarget(page, 'shader', 'Broken');
    const invalid = '#version 300 es\n' + Array.from({length: 80}, (_, i) => '#error diagnostic_' + i).join('\n');
    await page.locator('#asset-shader-file').setInputFiles({
      name:'broken.glsl', mimeType:'text/plain', buffer:Buffer.from(invalid),
    });
    await page.click('#asset-shader-commit');
    await page.selectOption('#shader-vertex', 'Broken');
    await page.selectOption('#shader-fragment', 'Broken');
    await page.click('#assign-shaders');
    const toggle = page.getByRole('checkbox', {name:'Use scene shaders'});
    await toggle.waitFor();
    assert.equal(await toggle.isChecked(), true);
    await waitForState(page, 'Unavailable');
    assert.match(await page.textContent('#status'), /RND-E002/);
    assert.ok(await page.locator('#status').evaluate(el => el.offsetHeight <= innerHeight / 3));
    await toggle.uncheck();
    await waitForState(page, 'Compiled');
    for (const width of [1440,390,320]) {
      await page.setViewportSize({width,height:844});
      const box = await toggle.boundingBox();
      const selector = await page.locator('#backend').boundingBox();
      assert.ok(box && selector && box.x >= selector.x + selector.width && box.x < width);
      assert.ok(box.y >= selector.y && box.y + box.height <= selector.y + selector.height);
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth <= innerWidth));
    }
    await page.setViewportSize({width:1440,height:900});
    await page.click('#assign-shaders');
    await page.waitForFunction(()=>document.querySelector('#asset-status').textContent === 'Assets updated');
    assert.equal(await toggle.isChecked(), false);
    const saved = page.waitForEvent('download');
    await page.click('#asset-save-scene');
    const buffer = await readFile(await browserSession.downloadPath(await saved));
    assert.deepEqual(JSON.parse(buffer).render.shaders.webgl2,{vertex:'Broken',fragment:'Broken'});
    await toggle.check();
    await waitForState(page, 'Unavailable');
    await toggle.uncheck();
    await waitForState(page, 'Compiled');
    await page.locator('#file').setInputFiles({name:'shader.scene.json',mimeType:'application/json',buffer});
    await page.waitForFunction(()=>document.querySelector('#document-name').textContent==='shader.scene.json');
    await waitForState(page, 'Unavailable');
    assert.equal(await toggle.isChecked(),true);
    assert.match(await page.textContent('#status'), /RND-E002/);
    await page.getByRole('button',{name:'Detach and remove Broken'}).click();
    await page.locator('#shader-controls').waitFor({state:'hidden'});
    await waitForState(page, 'Compiled');
    assert.equal(await page.isChecked('#use-shaders'),false);
    assert.equal(JSON.parse(await page.inputValue('#asset-manifest')).render?.shaders,undefined);
    assert.deepEqual(app.errors, []);
  } finally { await app.close(); }
});

test('[RND-R187] [RND-R188] scene audio controls and portable assets', async () => {
  const app = await openPage();
  const { page } = app;
  try {
    await loadOverlayFixture(page);
    const sound = page.locator('#scene-sound');
    assert.equal(await sound.isVisible(), false);
    await page.locator('#file').setInputFiles({name:'sound.mdg',mimeType:'text/plain',
      buffer:Buffer.from('duration 30\n' + overlayFixture)});
    await waitForState(page, 'Compiled');
    await page.click('#show-assets');
    // A one-second silent PCM recording, decoded by the real browser.
    const wav = Buffer.alloc(16044);
    wav.write('RIFF'); wav.writeUInt32LE(wav.length-8,4); wav.write('WAVEfmt ',8);
    wav.writeUInt32LE(16,16); wav.writeUInt16LE(1,20); wav.writeUInt16LE(1,22);
    wav.writeUInt32LE(8000,24); wav.writeUInt32LE(16000,28); wav.writeUInt16LE(2,32);
    wav.writeUInt16LE(16,34); wav.write('data',36); wav.writeUInt32LE(16000,40);
    const upload = async buffer => {
      await page.locator('#asset-audio-file').setInputFiles({name:'sea.wav',mimeType:'audio/wav',buffer});
      await page.click('#asset-audio-commit');
    };
    await upload(wav);
    await page.waitForSelector('#asset-audio-list .asset-row');
    const tracks = page.locator('#audio-tracks');
    await tracks.getByLabel('Loop').check();
    await tracks.getByLabel('Volume').fill('0.4');
    await page.click('#apply-audio');
    await page.click('#add-audio-track');
    await tracks.getByLabel('Start (s)').last().fill('5');
    await page.click('#apply-audio');
    assert.equal(await sound.getAttribute('aria-pressed'),'false');
    await page.setViewportSize({width:320,height:820});
    assert.ok(await page.locator('.playback').evaluate(el=>el.scrollWidth <= el.clientWidth));
    await page.setViewportSize({width:1280,height:840});
    await page.getByRole('button',{name:'Replace Soundtrack',exact:true}).click();
    await upload(Buffer.from('not audio'));
    await page.waitForFunction(()=>document.querySelector('#asset-status').textContent.includes('Asset error'));
    await page.click('#asset-audio-cancel');
    const event=page.waitForEvent('download');
    await page.click('#asset-save-scene');
    const bytes=await readFile(await browserSession.downloadPath(await event));
    const saved=JSON.parse(bytes.toString());
    assert.deepEqual(Buffer.from(saved.resources.Soundtrack.uri.split(',')[1],'base64'),wav);
    assert.equal(saved.audio.tracks[0].volume,0.4);
    assert.equal(saved.audio.tracks[0].loop,true);
    assert.equal(saved.audio.tracks[1].start,5);
    await page.evaluate(()=>{
      window.audioEvents=[];
      for (const key of ['start','stop']) {
        const original=AudioBufferSourceNode.prototype[key];
        AudioBufferSourceNode.prototype[key]=function(...args){
          window.audioEvents.push([key,...args]);
          return original.apply(this,args);
        };
      }
    });
    await page.locator('#file').setInputFiles({name:'saved.scene.json',mimeType:'application/json',buffer:bytes});
    await page.waitForFunction(()=>document.querySelector('#document-name').textContent==='saved.scene.json');
    await waitForState(page,'Compiled');
    await page.click('#play');
    assert.deepEqual(await page.evaluate(()=>window.audioEvents),[]);
    await sound.click();
    await page.waitForFunction(()=>window.audioEvents.some(([name])=>name==='start'));
    await page.click('#play');
    assert.deepEqual(await page.evaluate(()=>window.audioEvents.at(-1)),['stop']);
    await page.locator('#timeline').evaluate(el=>{el.value='8.5'; el.dispatchEvent(new Event('input'));});
    await page.click('#play');
    assert.equal(await page.evaluate(()=>window.audioEvents.filter(([n])=>n==='start').at(-1)[2]),0.5);
    await page.locator('#params input[name=count]').evaluate(el=>{el.value='4';el.dispatchEvent(new Event('input'));});
    await waitForState(page,'Compiled');
    assert.equal(await sound.getAttribute('aria-pressed'),'true');
    assert.equal(await page.locator('#play').getAttribute('aria-label'),'Pause');
    await sound.click();
    assert.deepEqual(await page.evaluate(()=>window.audioEvents.at(-1)),['stop']);
    await page.getByRole('button',{name:'Detach and remove Soundtrack'}).click();
    await page.waitForFunction(()=>document.querySelector('#scene-sound').hidden);
    assert.equal(await tracks.locator('fieldset').count(),0);
    assert.deepEqual(app.errors,[]);
  } finally { await app.close(); }
});

async function compileStudioMaterial(page, backend) {
  await page.click('#show-editor');
  await page.locator('#editor .cm-content').fill(`startshape S
material METAL { metallicity 1 }
material GOLD : METAL { basecolor .95 .59 .18 glossiness .65 }
rule S { BALL { material GOLD } }`);
  await waitForState(page, 'Edited');
  await clickAction(page, '#compile');
  await waitForState(page, 'Compiled');
  assert.equal(await page.textContent('#backend-status'), backend);
  assert.equal(await page.locator('#png').isEnabled(), true);
}

test('[RND-R192] automatic WebGPU startup also supports mapped scenes', { timeout: 120000 }, async (t) => {
  const context = await browser.newContext();
  try {
    await browserSession.prepareContext(context);
    const page = await context.newPage();
    await page.goto(baseURL);
    if (!(await requireWebGPU(page, t))) return;
    await waitForState(page, 'Compiled');
    assert.equal(await page.locator('#backend').inputValue(), 'webgpu');
    assert.equal(await page.textContent('#backend-status'), 'WebGPU');
    await compileStudioMaterial(page, 'WebGPU');
    await page.goto(baseURL + '/?sample=environments/01-studio-metals.scene.json');
    await waitForState(page, 'Compiled');
    assert.equal(await page.textContent('#backend-status'), 'WebGPU');
    assert.equal(await page.textContent('#trace-environment-name'), 'Studio');
  } finally { await context.close(); }
});

test('[RND-R192] automatic startup falls back on missing and stalled adapters and honors explicit choices', { timeout: 120000 }, async () => {
  const context = await browser.newContext();
  try {
    await browserSession.prepareContext(context);
    const page = await context.newPage();
    await page.addInitScript(() => Object.defineProperty(navigator, 'gpu', { value: {
      requestAdapter: async () => location.search.includes('stall') ? new Promise(() => {}) : null,
    } }));
    for (const suffix of ['/?stall', '']) {
      await page.goto(baseURL + suffix);
      await waitForState(page, 'Compiled');
      assert.equal(await page.textContent('#backend-status'), 'WebGL2');
      assert.equal(await page.locator('#backend').inputValue(), 'webgl2');
      assert.equal(new URL(page.url()).searchParams.has('backend'), false);
    }
    await compileStudioMaterial(page, 'WebGL2');
    await page.selectOption('#backend', 'webgpu');
    await waitForState(page, 'Unavailable');
    assert.equal(new URL(page.url()).searchParams.get('backend'), 'webgpu');
    await page.goto(baseURL + '/?backend=webgpu');
    await waitForState(page, 'Unavailable');
    assert.equal(await page.locator('#backend').inputValue(), 'webgpu');
    await page.goto(baseURL + '/?backend=webgl2');
    await waitForState(page, 'Compiled');
    assert.equal(await page.locator('#backend').inputValue(), 'webgl2');
  } finally { await context.close(); }
});

test('[RND-R199] WebGL2 raster environment survives selection and automatic fallback', {timeout:180000}, async()=>{
  const app=await openPage(); const {page}=app;
  const capture=async()=>{
    const pending=page.waitForEvent('download'); await clickAction(page,'#png');
    return readFile(await browserSession.downloadPath(await pending));
  };
  const change=async(id,value)=>{
    await fillTraceField(page,id,value); await page.locator(id).dispatchEvent('change');
    await waitForState(page,'Compiled');
  };
  try {
    await selectSample(page,'environments/01-studio-metals.scene.json');
    assert.equal(await page.locator('#backend').inputValue(),'webgl2');
    await expandRayControls(page);
    assert.equal(await page.textContent('#trace-controls-summary'),'Environment controls');
    assert.equal(await page.locator('#trace-only-controls').isVisible(),false);
    await page.locator('#canvas').screenshot({path:'/tmp/webgl2-host-01-studio-metals.png'});
    const before=await capture();
    assert.ok((await coloredBounds(page,before)).colored>10000);
    assert.ok(before.equals(await capture()));
    await change('#trace-environment-rotation','90');
    assert.ok(!before.equals(await capture()));
    await change('#trace-environment-intensity','0');
    assert.equal((await coloredBounds(page,await capture())).colored,0);
    await page.addInitScript(()=>Object.defineProperty(navigator,'gpu',{value:undefined}));
    await page.goto(baseURL+'/?sample=environments/01-studio-metals.scene.json');
    await waitForState(page,'Compiled');
    assert.equal(await page.textContent('#backend-status'),'WebGL2');
    assert.equal(await page.textContent('#trace-environment-name'),'Studio');
    assert.ok((await coloredBounds(page,await capture())).colored>10000);
    assert.deepEqual(app.errors,[]);
  } finally {await app.close();}
});

test('[ANIM-R082] live joint input draws immediately without uploading meshes or suspending playback', async () => {
  const app = await openPage();
  const { page } = app;
  try {
    const source = `startshape S
duration 5
param live float Shoulder = 0 [-90,90]
param float Size = .2 [.1,.3]
rule S { rz $Shoulder BALL { x .3 s $Size } }`;
    await page.locator('#file').setInputFiles({name:'joint.mdg',mimeType:'text/plain',buffer:Buffer.from(source)});
    await waitForState(page, 'Compiled');
    await openParameters(page);
    const input = page.locator('#params input[name=Shoulder]');
    const during = await input.evaluate(el => {
      const timeline = document.querySelector('#timeline');
      timeline.value = '2';
      timeline.dispatchEvent(new Event('input',{bubbles:true}));
      window.liveInput = el;
      window.jointCalls = {bufferData:0,drawArrays:0};
      for (const key of Object.keys(window.jointCalls)) {
        const proto = WebGL2RenderingContext.prototype;
        const original = proto[key];
        proto[key] = function(...args) {
          window.jointCalls[key]++;
          return original.apply(this,args);
        };
      }
      for(const value of ['15','45']) {
        el.value = value;
        el.dispatchEvent(new Event('input',{bubbles:true}));
      }
      return { ...window.jointCalls, time:timeline.value, disabled:timeline.disabled,
        state:document.querySelector('#source-state').textContent, exportable:!document.querySelector('#stl').disabled };
    });
    assert.ok(during.drawArrays >= 2);
    assert.deepEqual({...during,drawArrays:0},{bufferData:0,drawArrays:0,time:'2',disabled:false,state:'Compiled',exportable:true});
    await page.waitForTimeout(180);
    assert.equal(await page.evaluate(()=>window.jointCalls.bufferData),0);
    await page.locator('#params input[name=Size]').evaluate(el => {
      el.value = '0.25';
      el.dispatchEvent(new Event('input',{bubbles:true}));
    });
    await waitForState(page,'Compiled');
    assert.equal(await input.evaluate(el=>el === window.liveInput && el.value === '45'),true);
    assert.ok(await page.evaluate(()=>window.jointCalls.bufferData > 0));
  } finally { await app.close(); }
});
