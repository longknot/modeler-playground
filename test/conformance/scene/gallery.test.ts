import { existsSync } from 'node:fs';
import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { promisify } from 'node:util';
import { expect, it } from 'vitest';
import { loadSceneResource, parseSceneManifest } from '../../../../modeler-v2/src/scene/index.js';

it('[RND-R139] ships one validated manifest and rendered PNG with source provenance per selectable sample', async () => {
  const { SAMPLES, sampleSourcePath } = await import('../../../src/sample-library.js');
  const root = new URL('../../../public/samples/', import.meta.url);
  const catalog = JSON.parse(await readFile(new URL('gallery.json', root), 'utf8'));
  const provenance = JSON.parse(await readFile(new URL('gallery-provenance.json', root), 'utf8'));
  expect(catalog.entries.map((entry: { sample: string }) => entry.sample)).toEqual(SAMPLES);
  expect(new Set(SAMPLES).size).toBe(SAMPLES.length);
  for (const entry of catalog.entries as { sample: string; manifest: string }[]) {
    const url = new URL(entry.manifest, new URL('gallery.json', root));
    const parsed = parseSceneManifest(await readFile(url, 'utf8'));
    if (!parsed.ok) throw Error(`${entry.sample}: invalid manifest`);
    expect(parsed.value.title?.length).toBeGreaterThan(0);
    expect(parsed.value.description?.length).toBeGreaterThan(0);
    expect(parsed.value.tags?.length).toBeGreaterThan(0);
    expect(new URL(parsed.value.source, url).href).toBe(
      new URL(sampleSourcePath(entry.sample).replace(/\.scene\.json$/, '.mdg'), root).href,
    );
    const source = await readFile(new URL(parsed.value.source, url));
    expect(provenance.entries[entry.sample].sourceSHA256).toBe(
      createHash('sha256').update(source).digest('hex'),
    );
    expect(provenance.entries[entry.sample]).toMatchObject({ time: 0, width: 192, height: 192 });
    for (const [path, hash] of Object.entries(
      provenance.entries[entry.sample].dependencies ?? {},
    )) {
      expect(
        createHash('sha256')
          .update(await readFile(new URL(path, root)))
          .digest('hex'),
      ).toBe(hash);
    }
    const image = await loadSceneResource(parsed.value, parsed.value.thumbnail?.resource ?? '');
    if (!image.ok) throw Error(`${entry.sample}: missing thumbnail`);
    expect(Array.from(image.value.slice(0, 8))).toEqual([137, 80, 78, 71, 13, 10, 26, 10]);
    const data = new DataView(image.value.buffer, image.value.byteOffset);
    expect(data.getUint32(16)).toBe(192);
    expect(data.getUint32(20)).toBe(192);
    expect(image.value.byteLength).toBeGreaterThan(200);
  }
});

it('[RND-R139] omits the owner-retired Human Dancer from shipped gallery artifacts', async () => {
  const { SAMPLES } = await import('../../../src/sample-library.js');
  const root = new URL('../../../', import.meta.url);
  expect(SAMPLES).not.toContain('human-dancer.mdg');
  const catalog = JSON.parse(await readFile(new URL('public/samples/gallery.json', root), 'utf8'));
  expect(catalog.entries.some((entry: { sample: string }) => entry.sample === 'human-dancer.mdg')).toBe(false);
  const provenance = JSON.parse(await readFile(new URL('public/samples/gallery-provenance.json', root), 'utf8'));
  expect(Object.hasOwn(provenance.entries, 'human-dancer.mdg')).toBe(false);
  for (const file of ['public/samples/human-dancer.mdg', 'public/samples/human-dancer.scene.json', 'scripts/generate-human-dancer.py']) {
    expect(existsSync(new URL(file, root)), file).toBe(false);
  }
});

it('[RND-R140] [RND-R143] catalog validation isolates bad entries and filtering combines case-insensitive tokens/categories stably', async () => {
  const { parseGalleryCatalog, filterGallery, sampleCategory, thumbnailURL } = await import(
    '../../../src/gallery-data.js'
  );
  const catalog = parseGalleryCatalog(
    JSON.stringify({
      version: 1,
      entries: [
        { sample: 'sphere.mdg', manifest: './sphere.scene.json' },
        { sample: 'sphere.mdg', manifest: './duplicate.json' },
        { sample: 'no-such.mdg', manifest: './x.json' },
        { sample: 'ring.mdg', manifest: 2 },
        { sample: 'ring.mdg', manifest: './ring.scene.json' },
      ],
    }),
  );
  expect(catalog.entries.map((entry) => entry.sample)).toEqual(['sphere.mdg', 'ring.mdg']);
  expect(catalog.errors).toHaveLength(3);
  expect(() => parseGalleryCatalog('{')).toThrow();
  expect(() => parseGalleryCatalog('{"version":2,"entries":[]}')).toThrow();
  const entries = [
    {
      sample: 'sphere.mdg',
      title: 'Polished Sphere',
      description: 'Round test',
      tags: ['metal'],
      category: 'Basics',
    },
    {
      sample: 'ring.mdg',
      title: 'Ring',
      description: 'Polished loop',
      tags: ['metal'],
      category: 'Basics',
    },
    {
      sample: 'biology/01-dna-double-helix.mdg',
      title: 'DNA',
      description: 'Paired strands',
      tags: ['helix'],
      category: 'Biology',
    },
  ];
  expect(filterGallery(entries, '  POLISHED metal ', 'All categories')).toEqual(
    entries.slice(0, 2),
  );
  expect(filterGallery(entries, 'helix biology', 'Biology')).toEqual(entries.slice(2));
  expect(filterGallery(entries, '', 'Basics')).toEqual(entries.slice(0, 2));
  expect(filterGallery(entries, 'metal', 'Biology')).toEqual([]);
  expect(sampleCategory('trace-glass.mdg')).toBe('Path tracing');
  expect(thumbnailURL('file:///etc/passwd', 'https://example.test/a.json')).toBeNull();
  expect(thumbnailURL('data:image/svg+xml,<svg/>', 'https://example.test/a.json')).toBeNull();
  expect(thumbnailURL('./thumb.png', 'https://example.test/f/a.json')).toBe(
    'https://example.test/f/thumb.png',
  );
  expect(thumbnailURL('javascript:alert(1)', 'https://example.test/a.json')).toBeNull();
});

it.skipIf(process.env.MODELER_GALLERY_BROWSER !== '1')(
  '[RND-R139] [RND-R140] [RND-R141] [RND-R142] [RND-R143] gallery browsing, visibility, activation and recovery work in the native host',
  async () => {
    const result = await promisify(execFile)(
      process.execPath,
      [
        '--test',
        '--test-name-pattern=scene gallery|workspace pane toggles',
        'test/browser.test.mjs',
      ],
      { cwd: new URL('../../../', import.meta.url), timeout: 240000 },
    );
    expect(result.stdout).toContain('# fail 0');
  },
  250000,
);
