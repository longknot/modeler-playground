import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { expect, it } from 'vitest';

it.skipIf(process.env.MODELER_EDITOR_BROWSER !== '1')(
  '[RND-R079] [RND-R080] [RND-R081] CodeMirror tools preserve source workflow in the browser',
  async () => {
    const result = await promisify(execFile)(
      process.execPath,
      ['--test', '--test-name-pattern=CodeMirror tools', 'test/browser.test.mjs'],
      { cwd: new URL('../../../', import.meta.url), timeout: 120000 },
    );
    expect(result.stdout).toContain('# fail 0');
  },
  130000,
);

it.skipIf(process.env.MODELER_EDITOR_BROWSER !== '1')(
  '[RND-R128] editor visibility preserves workflow and expands preview across layouts',
  async () => {
    const result = await promisify(execFile)(
      process.execPath,
      ['--test', '--test-name-pattern=editor visibility', 'test/browser.test.mjs'],
      { cwd: new URL('../../../', import.meta.url), timeout: 120000 },
    );
    expect(result.stdout).toContain('# fail 0');
  },
  130000,
);
