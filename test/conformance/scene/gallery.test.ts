import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { readFileSync } from 'node:fs';
import { promisify } from 'node:util';
import { expect, it } from 'vitest';
import { loadSceneResource, parseSceneManifest } from '../../../../modeler-v2/src/scene/index.js';

it('[RND-R139] ships one validated manifest and rendered PNG with source provenance per selectable sample', async () => {
  const { SAMPLES, sampleSourcePath } = await import('../../../src/sample-library.js');
  const root = new URL('../../../public/samples/', import.meta.url);
  const catalog = JSON.parse(await readFile(new URL('gallery.json', root), 'utf8'));
  const provenance = JSON.parse(await readFile(new URL('gallery-provenance.json', root), 'utf8'));
  expect(catalog.indexed).toBe(true);
  expect(catalog.entries.map((entry: { sample: string }) => entry.sample)).toEqual(SAMPLES);
  expect(new Set(SAMPLES).size).toBe(SAMPLES.length);
  expect(Object.keys(provenance.entries).sort()).toEqual([...SAMPLES].sort());
  for (const entry of catalog.entries as { sample: string; manifest: string; thumbnail: string }[]) {
    if (entry.sample.startsWith('text/')) {
      expect(sampleSourcePath(entry.sample.slice('text/'.length))).toBe(entry.sample);
    }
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
    expect(entry).toMatchObject({
      title: parsed.value.title, description: parsed.value.description, tags: parsed.value.tags,
      alt: parsed.value.thumbnail?.alt,
    });
    expect(entry.thumbnail).toMatch(/^\.\/thumbnails\/[a-f0-9]{64}\.webp$/);
    const webp = await readFile(new URL(entry.thumbnail, root));
    expect(webp.toString('ascii', 0, 4)).toBe('RIFF');
    expect(webp.toString('ascii', 8, 12)).toBe('WEBP');
    expect(entry.thumbnail).toBe('./thumbnails/' + createHash('sha256').update(webp).digest('hex') + '.webp');
    expect(provenance.entries[entry.sample].thumbnail).toEqual({
      pngSHA256: createHash('sha256').update(image.value).digest('hex'), webp: entry.thumbnail,
    });
    expect(image.value.byteLength).toBeGreaterThan(200);
  }
});

it.skipIf(process.env.MODELER_GALLERY_BROWSER !== '1')(
  '[RND-R139] [RND-R140] [RND-R141] [RND-R142] [RND-R143] gallery browsing, visibility, activation and recovery work in the native host',
  async () => {
    const result = await promisify(execFile)(
      process.execPath,
      [
        'scripts/test-browser.mjs',
        '--test-name-pattern=scene gallery|workspace pane toggles',
      ],
      { cwd: new URL('../../../', import.meta.url), timeout: 240000 },
    );
    expect(result.stdout).toContain('# fail 0');
  },
  250000,
);

const read = (file: string) => readFileSync(new URL(`../../../${file}`, import.meta.url), 'utf8');
it('[RND-R174] keeps every shipped manifest dependency inside the hosting prefix', () => {
  const catalog = JSON.parse(read('public/samples/gallery.json'));
  for (const base of ['/', '/modeler-playground/']) {
    const catalogURL = new URL(`${base}samples/gallery.json`, 'https://example.test/');
    for (const entry of catalog.entries) {
      const manifestURL = new URL(entry.manifest, catalogURL);
      const manifest = JSON.parse(read(`public/samples/${entry.manifest}`));
      const uris: string[] = [manifest.source, ...Object.values(manifest.resources ?? {}).map(resource => (resource as { uri: string }).uri)];
      for (const uri of uris) {
        if (uri.startsWith('data:')) continue;
        const resolved = new URL(uri, manifestURL);
        expect(resolved.origin).toBe(catalogURL.origin);
        expect(resolved.pathname.startsWith(base), `${entry.sample}: ${uri}`).toBe(true);
      }
    }
  }
});
