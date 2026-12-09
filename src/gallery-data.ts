import { SAMPLES } from './sample-library';

export interface GalleryCatalogEntry {
  sample: string;
  manifest: string;
}
export interface GalleryMetadata {
  sample: string;
  title: string;
  description: string;
  tags: readonly string[];
  category: string;
}
export function parseGalleryCatalog(json: string): {
  entries: GalleryCatalogEntry[];
  errors: string[];
} {
  const catalog: unknown = JSON.parse(json);
  if (
    !catalog ||
    typeof catalog !== 'object' ||
    !('version' in catalog) ||
    catalog.version !== 1 ||
    !('entries' in catalog) ||
    !Array.isArray(catalog.entries)
  )
    throw Error('Invalid gallery catalog');
  const entries: GalleryCatalogEntry[] = [];
  const errors: string[] = [];
  const seen = new Set<string>();
  for (const item of catalog.entries) {
    if (
      !item ||
      typeof item !== 'object' ||
      typeof item.sample !== 'string' ||
      !SAMPLES.includes(item.sample) ||
      typeof item.manifest !== 'string' ||
      !item.manifest.trim() ||
      seen.has(item.sample)
    ) {
      errors.push('Invalid, unknown or duplicate gallery entry');
      continue;
    }
    seen.add(item.sample);
    entries.push({ sample: item.sample, manifest: item.manifest });
  }
  return { entries, errors };
}
export function humanizeSample(sample: string): string {
  return (sample.split('/').at(-1) ?? sample)
    .replace(/\.scene\.json$|\.mdg$/g, '')
    .replace(/^\d+-/, '')
    .replace(/-/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase());
}
export function sampleCategory(sample: string): string {
  if (sample.startsWith('trace-') || sample.startsWith('pathtracer/')) return 'Path tracing';
  if (sample.startsWith('environments/')) return 'Environment';
  return sample.includes('/') ? humanizeSample(sample.split('/')[0] ?? '') : 'Basics';
}
export function filterGallery<T extends GalleryMetadata>(
  entries: readonly T[],
  query: string,
  category: string,
): T[] {
  const tokens = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  return entries.filter(
    (entry) =>
      (category === 'All categories' || entry.category === category) &&
      tokens.every((token) =>
        `${entry.title} ${entry.description} ${entry.tags.join(' ')} ${entry.category} ${entry.sample}`
          .toLowerCase()
          .includes(token),
      ),
  );
}
export function thumbnailURL(uri: string, base: string): string | null {
  try {
    const url = new URL(uri, base);
    if (['https:', 'http:', 'blob:'].includes(url.protocol)) return url.href;
    if (/^data:image\/(png|jpeg|webp|gif)(?:;|,)/i.test(url.href)) return url.href;
  } catch {
    /* Invalid metadata is represented by an unavailable preview. */
  }
  return null;
}
export function thumbnailMediaType(bytes: Uint8Array): string | null {
  if ([137, 80, 78, 71, 13, 10, 26, 10].every((v, i) => bytes[i] === v)) return 'image/png';
  if (bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255) return 'image/jpeg';
  const head = new TextDecoder().decode(bytes.slice(0, 12));
  if (head.startsWith('GIF87a') || head.startsWith('GIF89a')) return 'image/gif';
  if (head.startsWith('RIFF') && head.slice(8) === 'WEBP') return 'image/webp';
  return null;
}
