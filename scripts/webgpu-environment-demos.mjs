import { readFile } from 'node:fs/promises';
import { checkEnvironments } from '../../modeler-v2/scripts/webgpu-environment-browser.mjs';

const root = new URL('../test/fixtures/public/samples/environments/', import.meta.url);
const demos = await Promise.all(
  ['01-studio-metals', '02-daylight-diffuse', '03-glass-gallery'].map(async (name) => ({
    name,
    source: await readFile(new URL(`${name}.mdg`, root), 'utf8'),
    hdr: Array.from(
      await readFile(new URL(name === '02-daylight-diffuse' ? 'daylight.hdr' : 'studio.hdr', root)),
    ),
  })),
);
await checkEnvironments(demos);
