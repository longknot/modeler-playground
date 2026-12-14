import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { expect, it } from 'vitest';

it.skipIf(process.env.MODELER_ACTIONS_OVERLAY_BROWSER !== '1')(
  '[RND-R151] [RND-R152] [RND-R153] [RND-R154] [RND-R155] native actions overlay controls, sliders and isolation',
  async () => {
    const result = await promisify(execFile)(
      process.execPath,
      ['scripts/test-browser.mjs', '--test-name-pattern=actions overlay'],
      { cwd: new URL('../../../', import.meta.url), timeout: 240000 },
    );
    expect(result.stdout).toContain('# fail 0');
    expect(result.stdout).toContain('# skipped 0');
  },
  250000,
);
