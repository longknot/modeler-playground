import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { afterEach, expect, it, vi } from 'vitest';
import { parse } from 'yaml';

const read = (file: string) => readFileSync(new URL(`../../../${file}`, import.meta.url), 'utf8');
const workflow = () => parse(read('.github/workflows/pages.yml'));
afterEach(() => vi.unstubAllEnvs());

it.each(['/', '/modeler-playground/'])(
  '[RND-R174] resolves bundled resources and relative dependencies under %s',
  async (base) => {
    vi.stubEnv('BASE_URL', base);
    const { bundledURL } = await import('../../../src/bundled-url.js');
    const { loadSceneResource, parseSceneManifest } = await import('@modeler/scene');
    expect(bundledURL('samples/gallery.json')).toBe(`${base}samples/gallery.json`);
    expect(bundledURL('samples/meshes/imported-meshes.scene.json')).toBe(
      `${base}samples/meshes/imported-meshes.scene.json`,
    );
    expect(bundledURL('fonts/open-sans/OpenSans-Bold.ttf')).toBe(
      `${base}fonts/open-sans/OpenSans-Bold.ttf`,
    );
    const manifestURL = new URL(bundledURL('samples/meshes/imported-meshes.scene.json'), 'https://example.test/');
    const parsed = parseSceneManifest(read('public/samples/meshes/imported-meshes.scene.json'));
    if (!parsed.ok) throw Error('Invalid shipped manifest');
    expect(new URL(parsed.value.source, manifestURL).pathname).toBe(
      `${base}samples/meshes/imported-meshes.mdg`,
    );
    const requested: string[] = [];
    const result = await loadSceneResource(parsed.value, 'Pyramid', {
      baseURL: manifestURL.href,
      load: async (url) => { requested.push(url); return new Uint8Array([1]); },
    });
    expect(result.ok).toBe(true);
    expect(requested).toEqual([`https://example.test${base}samples/meshes/pyramid.obj`]);
  },
);

it.each(['/', '/modeler-playground/'])(
  '[RND-R174] resolves relative runtime assets from the document mount %s with query links',
  async (mount) => {
    vi.stubEnv('BASE_URL', './');
    const { bundledURL } = await import('../../../src/bundled-url.js');
    const documentURL = `https://example.test${mount}?sample=meshes/imported-meshes.scene.json`;
    for (const asset of ['samples/gallery.json', 'samples/meshes/imported-meshes.scene.json', 'fonts/open-sans/OpenSans-Bold.ttf', 'icons/codicon.ttf']) {
      const url = bundledURL(asset);
      expect(url).toBe(`./${asset}`);
      expect(new URL(url, documentURL).pathname).toBe(`${mount}${asset}`);
    }
  },
);

it('[RND-R174] builds portable relative URLs independently of deployment flags', async () => {
  vi.stubEnv('GITHUB_PAGES', 'true');
  const { default: config } = await import('../../../vite.config.js');
  expect(config.base).toBe('./');
});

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

it('[GOV-R005] validates sibling checkouts before building and smoke-testing the Pages artifact', () => {
  const config = workflow();
  expect(config.on.push.branches).toEqual(['main']);
  expect(config.on).toHaveProperty('pull_request');
  expect(config.on).toHaveProperty('workflow_dispatch');
  expect(config.jobs.build['runs-on']).toBe('ubuntu-24.04');
  expect(JSON.stringify(config.jobs.build)).not.toContain('PLAYWRIGHT_HOST_PLATFORM_OVERRIDE');
  const steps = config.jobs.build.steps;
  const checkouts = steps.filter((step: { uses?: string }) => step.uses?.startsWith('actions/checkout@'));
  expect(checkouts[0].with.path).toBe('webapp');
  expect(checkouts[1].with).toMatchObject({ repository: 'longknot/modeler', path: 'modeler-v2' });
  expect(steps.find((step: { uses?: string }) => step.uses?.startsWith('actions/setup-node@')).with['node-version']).toBe(24);
  const commands = steps.filter((step: { run?: string }) => step.run).map((step: { run: string; 'working-directory'?: string }) => [step.run, step['working-directory']]);
  expect(commands).toContainEqual(['npm ci', 'modeler-v2']);
  expect(commands).toContainEqual(['npm ci', 'webapp']);
  expect(commands).toContainEqual(['npm run check', 'modeler-v2']);
  expect(commands).toContainEqual(['npm run check', 'webapp']);
  expect(commands).toContainEqual(['npm run traceability:workspace', 'modeler-v2']);
  const pageBuild = steps.find((step: { run?: string }) => step.run === 'npm run build');
  expect(pageBuild).toMatchObject({ 'working-directory': 'webapp' });
  expect(JSON.stringify(config)).not.toContain('GITHUB_PAGES');
  const smoke = steps.find((step: { run?: string }) => step.run === 'npm run test:pages');
  expect(smoke).toMatchObject({ 'working-directory': 'webapp', env: { MODELER_BROWSER: 'swiftshader' } });
  expect(steps.indexOf(smoke)).toBeGreaterThan(steps.indexOf(pageBuild));
  const artifact = steps.find((step: { uses?: string }) => step.uses?.startsWith('actions/upload-pages-artifact@'));
  expect(artifact.with.path).toBe('webapp/dist');
  expect(steps.indexOf(artifact)).toBeGreaterThan(steps.indexOf(smoke));
});

it('[GOV-R005] selects Node24 action runtimes and local development types in both repositories', () => {
  const pages = workflow();
  const library = parse(read('../modeler-v2/.github/workflows/ci.yml'));
  const expected: Record<string, string> = {
    'actions/checkout': 'v6',
    'actions/setup-node': 'v6',
    'actions/configure-pages': 'v6',
    'actions/upload-pages-artifact': 'v5',
    'actions/deploy-pages': 'v5',
  };
  for (const config of [pages, library]) {
    for (const job of Object.values(config.jobs) as { steps: { uses?: string; with?: Record<string, unknown> }[] }[]) {
      for (const step of job.steps) {
        if (!step.uses) continue;
        const [action, version] = step.uses.split('@');
        if (!action || !version) throw Error(`Unversioned action: ${step.uses}`);
        expect(version, action).toBe(expected[action]);
        if (action === 'actions/setup-node') expect(step.with?.['node-version']).toBe(24);
      }
    }
    expect(JSON.stringify(config)).not.toMatch(/FORCE_JAVASCRIPT_ACTIONS_TO_NODE24|ACTIONS_ALLOW_USE_UNSECURE_NODE_VERSION/);
  }
  for (const root of ['', '../modeler-v2/']) {
    expect(read(`${root}.nvmrc`).trim()).toBe('24');
    expect(JSON.parse(read(`${root}package.json`)).devDependencies['@types/node']).toMatch(/^\^24\./);
  }
});

it('[GOV-R006] deploys successful main builds only and scopes Pages credentials to deployment', () => {
  const config = workflow();
  expect(config.permissions).toEqual({ contents: 'read' });
  expect(config.jobs.build.permissions).toBeUndefined();
  const deploy = config.jobs.deploy;
  expect(deploy.needs).toBe('build');
  expect(deploy.environment.name).toBe('github-pages');
  expect(deploy.permissions).toEqual({ pages: 'write', 'id-token': 'write' });
  for (const ref of ['refs/heads/main', 'refs/heads/topic', 'refs/pull/1/merge']) {
    for (const event_name of ['push', 'pull_request', 'workflow_dispatch']) {
      expect(runInNewContext(deploy.if, { github: { ref, event_name } })).toBe(
        ref === 'refs/heads/main' && ['push', 'workflow_dispatch'].includes(event_name),
      );
    }
  }
  expect(deploy.steps.some((step: { uses?: string }) => step.uses?.startsWith('actions/deploy-pages@'))).toBe(true);
});

it('[GOV-R007] allows a pinned library revision while defaulting to main', () => {
  const library = workflow().jobs.build.steps.find((step: { with?: { repository?: string } }) => step.with?.repository === 'longknot/modeler');
  expect(library.with.ref).toBe("${{ vars.MODELER_REF || 'main' }}");
});

it('[GOV-R008] documents a reproducible checkout, local Pages preview and owner activation', () => {
  const readme = read('README.md').replace(/\s+/g, ' ');
  for (const text of [
    'git clone https://github.com/longknot/modeler.git modeler-v2',
    'git clone https://github.com/longknot/modeler-playground.git webapp',
    'npm ci', 'npm run check', 'npm run traceability:workspace',
    'MODELER_REF', 'Settings', 'GitHub Actions', 'npm run build', 'custom domain', 'same build',
    '/modeler-playground/', 'npm run test:pages', 'npm run preview',
    'library changes first',
  ]) expect(readme).toContain(text);
});


it('[GOV-R009] includes the checked standalone UMD bundle and its map before Pages verification and upload', () => {
  const steps = workflow().jobs.build.steps;
  const copy = steps.find((step: { name?: string }) => step.name === 'Include standalone Modeler library');
  expect(copy).toBeDefined();
  expect(copy['working-directory']).toBe('webapp');
  expect(copy.run.trim().split('\n').map((line: string) => line.trim())).toEqual([
    'mkdir -p dist/lib',
    'cp ../modeler-v2/dist/modeler.umd.cjs dist/lib/modeler.umd.js',
    'cp ../modeler-v2/dist/modeler.umd.cjs.map dist/lib/modeler.umd.cjs.map',
  ]);
  const index = steps.indexOf(copy);
  expect(index).toBeGreaterThan(steps.findIndex((step: { run?: string }) => step.run === 'npm run build'));
  expect(index).toBeLessThan(steps.findIndex((step: { run?: string }) => step.run === 'npm run test:pages'));
  expect(index).toBeLessThan(steps.findIndex((step: { uses?: string }) => step.uses?.startsWith('actions/upload-pages-artifact@')));
});

it('[GOV-R009] documents standalone classic-script loading and reproducible local publication', () => {
  const readme = read('README.md');
  for (const text of [
    'https://modeler.longknot.com/lib/modeler.umd.js',
    '<script src=', 'Modeler.createModeler', 'MODELER_REF',
    'cp ../modeler-v2/dist/modeler.umd.cjs dist/lib/modeler.umd.js',
    'cp ../modeler-v2/dist/modeler.umd.cjs.map dist/lib/modeler.umd.cjs.map',
    'mutable',
  ]) expect(readme).toContain(text);
});
