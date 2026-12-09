import { expect, it } from 'vitest';
import {
  assetOperationError,
  assetReference,
  resourceUsage,
} from '../../../src/asset-panel-model.js';

const manifest = {
  version: 1 as const,
  source: 'x',
  resources: {
    Heading: { kind: 'font' as const, uri: 'x' },
    Albedo: { kind: 'image' as const, uri: 'x' },
    Sky: { kind: 'environment' as const, uri: 'x' },
  },
  render: { environment: { resource: 'Sky' } },
  presets: {
    Night: {
      render: { environment: { resource: 'OtherSky' } },
      thumbnail: { resource: 'PresetPreview' },
    },
  },
  thumbnail: { resource: 'Albedo' },
};

it('[RND-R168] requires distinct Add identity and explicit same-kind Replace', () => {
  expect(assetOperationError(manifest, 'Body', 'font')).toBeNull();
  expect(assetOperationError(manifest, 'Heading', 'font')).toMatch(/exists/);
  expect(assetOperationError(manifest, 'Heading', 'font', 'Heading')).toBeNull();
  expect(assetOperationError(manifest, 'Other', 'font', 'Heading')).toMatch(/identity/);
  expect(assetOperationError(manifest, 'Albedo', 'font', 'Albedo')).toMatch(/kind/);
  expect(assetOperationError(manifest, 'constructor', 'font')).toBeNull();
  expect(assetOperationError(manifest, '', 'font')).toBeTruthy();
});

it('[RND-R169] tracks literal DSL, thumbnail and preset/environment usage conservatively', () => {
  const source =
    'startshape S\nrule S { GLYPHS("Heading", "Hi", .002) MATERIAL {texture "Albedo"} MATERIAL {texture ""} }\nrule UNUSED { GLYPHS("Body", "", .002) }';
  const usage = resourceUsage(manifest, source);
  expect(usage.parsed).toBe(true);
  expect(usage.byName.Heading).toContain('Model font');
  expect(usage.byName.Body).toContain('Model font');
  expect(usage.byName.Albedo).toEqual(['Model texture', 'Gallery thumbnail']);
  expect(usage.byName.Sky).toContain('Active environment');
  expect(usage.byName.OtherSky).toContain('Preset Night');
  expect(usage.byName.PresetPreview).toContain('Preset Night thumbnail');
  const invalid = resourceUsage(manifest, 'invalid');
  expect(invalid.parsed).toBe(false);
  expect(invalid.byName.Heading).toBeUndefined();
  expect(invalid.byName.Sky).toContain('Active environment');
});

it('[RND-R170] roundtrips DSL quoted names and JSON references without markup interpretation', async () => {
  const { parse } = await import('../../../../modeler-v2/src/language/index.js');
  for (const name of ['A"B', 'A\\B', 'A\nB', 'A\tB', 'café🌐', '<b>']) {
    const image = assetReference(name, 'image');
    const parsed = parse(`startshape S\nrule S {${image}}`);
    expect(parsed.ok).toBe(true);
    expect(
      resourceUsage({ version: 1, source: 'x' }, `startshape S\nrule S {${image}}`).byName[name],
    ).toContain('Model texture');
    expect(
      resourceUsage(
        { version: 1, source: 'x' },
        `startshape S\nrule S {${assetReference(name, 'font')}}`,
      ).byName[name],
    ).toContain('Model font');
    expect(JSON.parse(assetReference(name, 'environment')).resource).toBe(name);
  }
});

it('[RND-R171] preserves multiple named fonts and environments through portable export', async () => {
  const { readFile } = await import('node:fs/promises');
  const { dataURI, portableManifest, prepareDocument, sourceURI } = await import(
    '../../../src/scene-document.js'
  );
  const font = new Uint8Array(
    await readFile(
      new URL('../../../public/fonts/open-sans/OpenSans-Regular.ttf', import.meta.url),
    ),
  );
  const hdr = new Uint8Array(
    await readFile(new URL('../../../public/samples/environments/studio.hdr', import.meta.url)),
  );
  const saved = await portableManifest(
    {
      version: 1,
      source: sourceURI('startshape S\nrule S {}'),
      resources: {
        Heading: { kind: 'font', uri: dataURI(font) },
        Body: { kind: 'font', uri: dataURI(font) },
        ...Object.fromEntries(
          ['__proto__', 'constructor'].map((name) => [
            name,
            { kind: 'font' as const, uri: dataURI(font) },
          ]),
        ),
        Sky: { kind: 'environment', uri: dataURI(hdr) },
        OtherSky: { kind: 'environment', uri: dataURI(hdr) },
      },
      render: { environment: { resource: 'Sky' } },
    },
    'startshape S\nrule S {}',
    'https://example.test/',
  );
  const reopened = await prepareDocument(saved);
  expect(Object.keys(reopened.fonts)).toEqual(['Heading', 'Body', '__proto__', 'constructor']);
  expect(reopened.manifest.resources?.OtherSky?.kind).toBe('environment');
  expect(reopened.manifest.render?.environment?.resource).toBe('Sky');
});

it.skipIf(process.env.MODELER_ASSETS_USABILITY_BROWSER !== '1')(
  '[RND-R168] [RND-R169] [RND-R170] [RND-R171] runs native asset usability and portable scene regressions',
  async () => {
    const { execFile } = await import('node:child_process');
    const { promisify } = await import('node:util');
    const result = await promisify(execFile)(
      process.execPath,
      [
        '--test',
        '--test-name-pattern=scene asset usability|scene asset manager',
        'test/browser.test.mjs',
      ],
      { cwd: new URL('../../../', import.meta.url), timeout: 540000 },
    );
    expect(result.stdout).toContain('# fail 0');
    expect(result.stdout).toContain('# pass 3');
  },
  550000,
);
