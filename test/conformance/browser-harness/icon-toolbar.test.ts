import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { promisify } from 'node:util';
import { expect, it } from 'vitest';
import { loadFont } from '../../../../modeler-v2/src/fonts/index.js';

it('[RND-R147] bundles pinned Codicons, notices and all toolbar glyphs locally', async () => {
  const root = new URL('../../../public/icons/', import.meta.url);
  const bytes = await readFile(new URL('codicon.ttf', root));
  expect(createHash('sha256').update(bytes).digest('hex')).toBe(
    '3819e4ae4b87350e7c37a5d8f24e71ada2f1f2ee58f7ce5ebc1f88e3c8c38c80',
  );
  expect(await readFile(new URL('LICENSE.txt', root), 'utf8')).toContain('Attribution');
  expect(await readFile(new URL('LICENSE-CODE.txt', root), 'utf8')).toContain('MIT');
  expect(await readFile(new URL('README.md', root), 'utf8')).toContain('0.0.46-24');
  const result = loadFont(Uint8Array.from(bytes).buffer);
  expect(result.ok).toBe(true);
  if (!result.ok) throw Error('Invalid icon font');
  for (const cp of [
    0xea84, 0xeac4, 0xeb9c, 0xeaf7, 0xeb6d, 0xead2, 0xeb2c, 0xead1, 0xebac, 0xeb94, 0xeb52, 0xeb29,
  ]) {
    expect(result.font.outline(String.fromCodePoint(cp), 0.002).length).toBeGreaterThan(0);
  }
});

it.skipIf(process.env.MODELER_ICON_TOOLBAR_BROWSER !== '1')(
  '[RND-R147] [RND-R148] [RND-R149] [RND-R150] native icon toolbar actions, fallbacks and layout',
  async () => {
    const result = await promisify(execFile)(
      process.execPath,
      ['--test', '--test-name-pattern=icon toolbar', 'test/browser.test.mjs'],
      { cwd: new URL('../../../', import.meta.url), timeout: 300000 },
    );
    expect(result.stdout).toContain('# fail 0');
  },
  310000,
);
