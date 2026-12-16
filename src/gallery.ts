import { bundledURL } from './bundled-url';
import { fetchSceneResource, loadSceneResource, parseSceneManifest } from '@modeler/scene';
import type { SceneManifest } from '@modeler/scene';
import {
  filterGallery,
  humanizeSample,
  parseGalleryCatalog,
  sampleCategory,
  thumbnailMediaType,
  thumbnailURL,
} from './gallery-data';
import type { GalleryMetadata } from './gallery-data';

interface Entry extends GalleryMetadata {
  manifest: SceneManifest;
  baseURL: string;
  card: HTMLButtonElement;
}
const get = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

/** A metadata-only browser. The host retains all source and renderer ownership. */
export function createGallery(open: (sample: string) => void) {
  const pane = get<HTMLElement>('gallery-pane');
  const grid = get<HTMLElement>('gallery-grid');
  const search = get<HTMLInputElement>('gallery-search');
  const category = get<HTMLSelectElement>('gallery-category');
  const status = get<HTMLElement>('gallery-status');
  const retry = get<HTMLButtonElement>('gallery-retry');
  let entries: Entry[] = [];
  let current = '';
  let loading = false;
  let loaded = false;
  let disposed = false;
  let generation = 0;
  const imageURLs = new Set<string>();
  const pending = new WeakMap<Element, () => void>();
  const observer = new IntersectionObserver(records => {
    for (const record of records) {
      if (!record.isIntersecting) continue;
      observer.unobserve(record.target);
      pending.get(record.target)?.();
      pending.delete(record.target);
    }
  }, { root: grid, rootMargin: '200px 0px' });
  function revokeImages() {
    observer.disconnect();
    for (const url of imageURLs) URL.revokeObjectURL(url);
    imageURLs.clear();
  }
  function filter() {
    const visible = new Set(filterGallery(entries, search.value, category.value));
    for (const entry of entries) entry.card.hidden = !visible.has(entry);
    get('gallery-count').textContent = `${visible.size} / ${entries.length} models`;
    get('gallery-empty').hidden = loading || visible.size !== 0;
  }
  function select(sample: string) {
    current = sample;
    for (const entry of entries) {
      if (entry.sample === sample) entry.card.setAttribute('aria-current', 'true');
      else entry.card.removeAttribute('aria-current');
    }
  }
  async function thumbnail(entry: Entry, host: HTMLElement, version: number) {
    const ref = entry.manifest.thumbnail;
    const uri = ref && entry.manifest.resources?.[ref.resource]?.uri;
    if (!ref) return;
    if (!uri || !thumbnailURL(uri, entry.baseURL)) return 'Preview unavailable';
    try {
      const result = await loadSceneResource(entry.manifest, ref.resource, {
        baseURL: entry.baseURL,
        load: fetchSceneResource,
      });
      if (!result.ok) throw Error(result.diagnostics[0]?.message);
      const type = thumbnailMediaType(result.value);
      if (!type) throw Error('Unsupported thumbnail');
      if (disposed || version !== generation) return;
      const url = URL.createObjectURL(new Blob([new Uint8Array(result.value)], { type }));
      imageURLs.add(url);
      const img = document.createElement('img');
      img.alt = ref.alt ?? `${entry.title} preview`;
      img.width = 192;
      img.height = 192;
      img.loading = 'lazy';
      img.decoding = 'async';
      img.addEventListener(
        'error',
        () => {
          img.remove();
          host.textContent = 'Preview unavailable';
          imageURLs.delete(url);
          URL.revokeObjectURL(url);
          if (!disposed && version === generation) {
            status.textContent = `${entry.title}: Preview unavailable`;
            retry.hidden = false;
          }
        },
        { once: true },
      );
      img.src = url;
      host.replaceChildren(img);
    } catch {
      return 'Preview unavailable';
    }
  }
  async function load() {
    if (loading || disposed) return;
    loading = true;
    const version = ++generation;
    pane.dataset.loaded = 'false';
    retry.hidden = true;
    status.textContent = 'Loading model library…';
    get('gallery-empty').hidden = true;
    try {
      const response = await fetch(bundledURL('samples/gallery.json'));
      if (!response.ok) throw Error(`HTTP ${response.status}`);
      const catalog = parseGalleryCatalog(await response.text());
      const errors = [...catalog.errors];
      const results: (Entry | undefined)[] = new Array(catalog.entries.length);
      let next = 0;
      // Only legacy catalogs need the bounded manifest request pool.
      async function worker() {
        while (!disposed && version === generation) {
          const index = next++;
          const item = catalog.entries[index];
          if (!item) return;
          try {
            let manifest: SceneManifest;
            let baseURL = response.url;
            if (item.metadata) {
              // Reuse the scene resource loader's validation and byte limits.
              const { title, description, tags, alt, thumbnail } = item.metadata;
              manifest = {
                version: 1, source: item.sample, title, description, tags,
                thumbnail: { resource: 'preview', alt },
                resources: { preview: { kind: 'image', uri: thumbnail } },
              };
            } else {
              const reply = await fetch(new URL(item.manifest, response.url));
              if (!reply.ok) throw Error(`HTTP ${reply.status}`);
              baseURL = reply.url;
              const parsed = parseSceneManifest(await reply.text());
              if (!parsed.ok) throw Error(parsed.diagnostics[0]?.message);
              if (disposed || version !== generation) return;
              manifest = parsed.value;
            }
            const title = manifest.title?.trim() || humanizeSample(item.sample);
            const card = document.createElement('button');
            card.type = 'button';
            card.className = 'gallery-card';
            card.dataset.sample = item.sample;
            card.setAttribute('aria-label', `Open ${title}`);
            const image = document.createElement('span');
            image.className = 'gallery-thumbnail';
            image.textContent = 'Preview unavailable';
            const caption = document.createElement('span');
            caption.className = 'gallery-title';
            caption.textContent = title;
            const group = document.createElement('span');
            group.className = 'gallery-category';
            group.textContent = sampleCategory(item.sample);
            const description = document.createElement('span');
            description.className = 'gallery-description';
            description.textContent = manifest.description ?? '';
            card.append(image, group, caption, description);
            card.addEventListener('click', () => open(item.sample));
            const entry = {
              sample: item.sample,
              title,
              description: manifest.description ?? '',
              tags: manifest.tags ?? [],
              category: group.textContent,
              card,
              manifest,
              baseURL,
            };
            results[index] = entry;
            if (item.metadata) {
              if (!item.metadata.thumbnail) continue;
              image.textContent = 'Loading preview…';
              pending.set(image, async () => {
                if (disposed || version !== generation) return;
                const error = await thumbnail(entry, image, version);
                if (!error || disposed || version !== generation) return;
                image.textContent = error;
                status.textContent = `${entry.title}: ${error}`;
                retry.hidden = false;
              });
              observer.observe(image);
            } else {
              const imageError = await thumbnail(entry, image, version);
              if (imageError) errors.push(`${item.sample}: ${imageError}`);
            }
          } catch (error) {
            errors.push(
              `${item.sample}: ${error instanceof Error ? error.message : 'Could not load metadata'}`,
            );
          }
        }
      }
      // Remove old images before new ones can be created.
      revokeImages();
      await Promise.all(Array.from({ length: Math.min(6, catalog.entries.length) }, worker));
      if (disposed || version !== generation) return;
      entries = results.filter((entry): entry is Entry => entry !== undefined);
      grid.replaceChildren(...entries.map((entry) => entry.card));
      const selectedCategory = category.value;
      category.replaceChildren(
        ...['All categories', ...new Set(entries.map((entry) => entry.category))].map((name) => {
          const option = document.createElement('option');
          option.value = name;
          option.textContent = name;
          return option;
        }),
      );
      if (Array.from(category.options).some((option) => option.value === selectedCategory))
        category.value = selectedCategory;
      select(current);
      loaded = true;
      status.textContent = errors.length
        ? `${errors.length} library issues. ${errors[0]}`
        : 'Choose a model to open it in the preview.';
      retry.hidden = errors.length === 0;
    } catch (error) {
      if (disposed || version !== generation) return;
      status.textContent = `Could not load model library: ${error instanceof Error ? error.message : 'Unknown error'}`;
      retry.hidden = false;
    } finally {
      if (!disposed && version === generation) {
        loading = false;
        pane.dataset.loaded = 'true';
        filter();
      }
    }
  }
  search.addEventListener('input', filter);
  category.addEventListener('change', filter);
  get('gallery-clear').addEventListener('click', () => {
    search.value = '';
    filter();
    search.focus();
  });
  retry.addEventListener('click', () => {
    void load();
  });
  return {
    show() {
      if (!loaded && !loading) void load();
    },
    select,
    dispose() {
      disposed = true;
      generation++;
      revokeImages();
    },
  };
}
