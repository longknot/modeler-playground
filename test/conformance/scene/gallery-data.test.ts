import { expect, it, vi } from 'vitest';
vi.mock('../../../src/sample-library', () => import('../../fixtures/sample-library.js'));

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

it('[RND-R143] isolates malformed index metadata and blocks off-site preview URLs', async () => {
  const { parseGalleryCatalog } = await import('../../../src/gallery-data.js');
  const item = { sample: 'sphere.mdg', manifest: './sphere.scene.json', title: 'Sphere',
    description: '', tags: [], alt: 'Sphere preview', thumbnail: 'https://other.invalid/image.webp' };
  const catalog = parseGalleryCatalog(JSON.stringify({version: 1, indexed: true,
    entries: [{...item, tags: [42]}, {...item, tags: ['  ']}, item]}));
  expect(catalog.errors).toHaveLength(3);
  expect(catalog.entries).toHaveLength(1);
  expect(catalog.entries[0]?.metadata?.tags).toEqual([]);
  expect(catalog.entries[0]?.metadata?.thumbnail).toBe('');
});
