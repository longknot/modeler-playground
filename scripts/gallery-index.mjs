import { createHash } from 'node:crypto';
import { mkdir, readFile, readdir, unlink, writeFile } from 'node:fs/promises';

const hash = data => createHash('sha256').update(data).digest('hex');

async function encode(page, uri) {
  const encoded = await page.evaluate(async source => {
    const image = new Image();
    image.src = source;
    await image.decode();
    if (image.naturalWidth !== 192 || image.naturalHeight !== 192)
      throw Error('Expected a 192px square preview');
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 192;
    canvas.getContext('2d').drawImage(image, 0, 0);
    return canvas.toDataURL('image/webp', 0.85);
  }, uri);
  if (!encoded.startsWith('data:image/webp;base64,')) throw Error('WebP encoder unavailable');
  return Buffer.from(encoded.split(',')[1], 'base64');
}

export async function writeGalleryIndex(page, root, items, provenance) {
  const directory = new URL('thumbnails/', root);
  await mkdir(directory, { recursive: true });
  const entries = [];
  const used = new Set();
  for (const item of items) {
    const scene = JSON.parse(await readFile(new URL(item.manifest, root), 'utf8'));
    const record = provenance.entries[item.sample];
    const uri = scene.resources?.[scene.thumbnail?.resource]?.uri;
    if (!record || !uri?.startsWith('data:image/png;base64,'))
      throw Error('Generate the rendered scene preview first for ' + item.sample);
    const pngSHA256 = hash(Buffer.from(uri.split(',')[1], 'base64'));
    let webp = record.thumbnail?.webp;
    const valid = /^\.\/thumbnails\/[a-f0-9]{64}\.webp$/.test(webp);
    const cached = valid && record.thumbnail.pngSHA256 === pngSHA256
      ? await readFile(new URL(webp, root)).catch(() => null) : null;
    if (!cached || webp !== './thumbnails/' + hash(cached) + '.webp') {
      const bytes = await encode(page, uri);
      webp = './thumbnails/' + hash(bytes) + '.webp';
      await writeFile(new URL(webp, root), bytes);
    }
    record.thumbnail = { pngSHA256, webp };
    used.add(webp);
    const { title, description, tags } = scene;
    entries.push({ ...item, title, description, tags, alt: scene.thumbnail.alt ?? title, thumbnail: webp });
  }
  await writeFile(new URL('gallery-provenance.json', root), JSON.stringify(provenance, null, 2) + '\n');
  await writeFile(new URL('gallery.json', root), JSON.stringify({ version: 1, indexed: true, entries }, null, 2) + '\n');
  for (const file of await readdir(directory)) {
    if (/^[a-f0-9]{64}\.webp$/.test(file) && !used.has('./thumbnails/' + file))
      await unlink(new URL(file, directory));
  }
}
