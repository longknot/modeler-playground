import { execFile } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { promisify } from 'node:util';
import { expect, it } from 'vitest';
import {
  dataURI,
  portableManifest,
  prepareDocument,
  removeResource,
} from '../../../src/scene-document.js';

it('[RND-R161] [RND-R163] embeds relative assets and edited UTF8 source with isolated named fonts', async () => {
  const font = new Uint8Array(
    await readFile(new URL('../../../public/fonts/open-sans/OpenSans-Bold.ttf', import.meta.url)),
  );
  const manifest = {
    version: 1 as const,
    source: './old.mdg',
    title: 'Scene',
    resources: { face: { kind: 'font' as const, uri: './font.ttf' } },
  };
  const source = '// café\nstartshape S\nrule S {}';
  const saved = await portableManifest(
    manifest,
    source,
    'https://example.test/scene.json',
    async (uri) => {
      expect(uri).toBe('https://example.test/font.ttf');
      return font;
    },
  );
  const loaded = await prepareDocument(saved);
  expect(loaded.source).toBe(source);
  expect(loaded.fonts.face).toBeDefined();
  expect(loaded.manifest.title).toBe('Scene');
  expect((await prepareDocument({ version: 1, source: dataURI(new Uint8Array()) })).fonts).toEqual(
    {},
  );
  expect(manifest.resources.face.uri).toBe('./font.ttf');
});

it('[RND-R162] rejects malformed resources and removes direct references safely', async () => {
  await expect(
    prepareDocument({
      version: 1,
      source: dataURI(new Uint8Array()),
      resources: { bad: { kind: 'font', uri: dataURI(new Uint8Array([1, 2])) } },
    }),
  ).rejects.toThrow();
  expect(
    removeResource(
      {
        version: 1,
        source: 'x',
        resources: { env: { kind: 'environment', uri: 'x' } },
        render: { environment: { resource: 'env' } },
      },
      'env',
    ).render?.environment,
  ).toBeUndefined();
});

it.skipIf(process.env.MODELER_SCENE_ASSETS_BROWSER !== '1')(
  '[RND-R160] [RND-R161] [RND-R162] [RND-R163] native Assets pane and portable save/reopen',
  async () => {
    const result = await promisify(execFile)(
      process.execPath,
      ['--test', '--test-name-pattern=scene asset manager', 'test/browser.test.mjs'],
      { cwd: new URL('../../../', import.meta.url), timeout: 240000 },
    );
    expect(result.stdout).toContain('# fail 0');
  },
  250000,
);

it('[RND-R162] rejects dangling preset references and invalid HDR without partial acceptance', async () => {
  expect(() =>
    removeResource(
      {
        version: 1,
        source: 'x',
        resources: { env: { kind: 'environment', uri: 'x' } },
        presets: { p: { render: { environment: { resource: 'env' } } } },
      },
      'env',
    ),
  ).toThrow();
  await expect(
    prepareDocument({
      version: 1,
      source: dataURI(new Uint8Array()),
      resources: { env: { kind: 'environment', uri: dataURI(new Uint8Array([0])) } },
      render: { environment: { resource: 'env' } },
    }),
  ).rejects.toThrow();
});

it('[RND-R163] rejects changed external font bytes and oversized source before portable download', async () => {
  await expect(
    portableManifest(
      { version: 1, source: 'x', resources: { f: { kind: 'font', uri: './font' } } },
      '',
      'https://example.test/x',
      async () => new Uint8Array([0]),
    ),
  ).rejects.toThrow();
  await expect(
    portableManifest(
      { version: 1, source: 'x' },
      'x'.repeat(16 * 1024 * 1024 + 1),
      'https://example.test/x',
    ),
  ).rejects.toThrow('16MiB');
});

it('[RND-R163] measures exact UTF8 download bytes at the serialization boundary', async () => {
  const { serializeScene } = await import('../../../src/scene-document.js');
  const manifest = { version: 1 as const, source: 'x', title: 'café 😀' };
  const size = new TextEncoder().encode(JSON.stringify(manifest)).length;
  expect(serializeScene(manifest, size)).toBe(JSON.stringify(manifest));
  expect(() => serializeScene(manifest, size - 1)).toThrow();
});
