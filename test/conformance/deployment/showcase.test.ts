import { existsSync, readFileSync } from 'node:fs';
import { afterEach, expect, it, vi } from 'vitest';
import config from '../../../vite.config.js';
import { experiences, launchURL, editorURL, selectView } from '../../../showcase/entries.js';
import { loadShowcaseScene, readPose } from '../../../showcase/shared/scene.js';
import { walkDeck } from '../../../showcase/halcyon/movement.js';

const root = new URL('../../../', import.meta.url);
const fixture = {
  slug: 'test-flight',
  title: 'Flight',
  description: 'Look around.',
  sample: 'test/flight.scene.json',
  views: [
    { preset: 'Home', image: 'home.webp' },
    { preset: 'High orbit', image: 'orbit.webp' },
  ],
} as const;
afterEach(() => vi.unstubAllGlobals());

it('[GOV-R013] builds real index documents for nested mounts and resolves relative links', () => {
  const inputs = Object.values(config.build?.rollupOptions?.input ?? {});
  const paths = [
    'index.html',
    'showcase/index.html',
    ...experiences.map((e) => 'showcase/' + e.slug + '/index.html'),
  ];
  expect(config.base).toBe('./');
  for (const path of paths) {
    expect(inputs).toContain(new URL(path, root).pathname);
    expect(existsSync(new URL(path, root))).toBe(true);
  }
  for (const mount of ['/', '/modeler-playground/']) {
    const base = new URL(mount, 'https://example.test');
    const page = new URL('showcase/', base);
    const app = new URL(launchURL(fixture, fixture.views[1]), page);
    expect(app.pathname).toBe(mount + 'showcase/test-flight/');
    expect(app.searchParams.get('view')).toBe('High orbit');
    for (const [doc, path] of [
      [page, editorURL(fixture)],
      [app, editorURL(fixture, true)],
    ] as const) {
      const editor = new URL(path, doc);
      expect(editor.pathname).toBe(mount);
      expect(editor.searchParams.get('sample')).toBe(fixture.sample);
    }
  }
});

it('[RND-R214] registers unique entries, exposes gallery links and selects a safe launch viewpoint', () => {
  const html = readFileSync(new URL('index.html', root), 'utf8');
  expect(html).toContain('href="./showcase/"');
  expect(html).toContain('id="launch-experience"');
  expect(new Set(experiences.map((e) => e.slug)).size).toBe(experiences.length);
  for (const entry of experiences) {
    expect(entry.slug).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/);
    expect(entry.views.length).toBeGreaterThan(0);
    expect(new Set(entry.views.map((v) => v.preset)).size).toBe(entry.views.length);
    expect(entry.description.trim()).toBeTruthy();
    expect(entry.title.trim()).toBeTruthy();
  }
  expect(selectView(fixture, 'High orbit')).toEqual(fixture.views[1]);
  for (const key of ['../other', null, 'toString'])
    expect(selectView(fixture, key)).toEqual(fixture.views[0]);
});

it('[RND-R215] resolves the shared manifest and its source under the app mount and propagates errors', async () => {
  const source = 'startshape S\nrule S { BALL {} }';
  const base = 'https://example.test/site/samples/test/';
  const mock = vi.fn(async (url: URL | string | Request) => {
    if (String(url) === base + 'flight.scene.json') {
      const response = new Response(JSON.stringify({ version: 1, source: './deck.mdg' }));
      Object.defineProperty(response, 'url', { value: base + 'flight.scene.json' });
      return response;
    }
    if (String(url) === base + 'deck.mdg') return new Response(source);
    return new Response('missing', { status: 404 });
  });
  vi.stubGlobal('fetch', mock);
  const doc = 'https://example.test/site/showcase/test-flight/?view=unknown';
  expect(await loadShowcaseScene(fixture, doc)).toMatchObject({ source, images: {} });
  await expect(loadShowcaseScene({ ...fixture, sample: 'missing.scene.json' }, doc)).rejects.toThrow(
    '404',
  );
});

it('[RND-R215] checks camera presets and slides along solid obstacles', () => {
  const pose = { Heading: 0, Pitch: 0, X: 0, Y: 1.6, Z: 0 };
  expect(readPose({ Home: pose }, 'Home')).toEqual(pose);
  expect(() => readPose({}, 'Unknown')).toThrow('Unknown');
  expect(() => readPose({ Home: { ...pose, X: false } }, 'Home')).toThrow('Home');
  const move = walkDeck([[1, -1, 2, 1]]);
  expect(move([0.74, 1.6, 0], [0.8, 1.6, 0.1])).toEqual([0.74, 1.6, 0.1]);
  expect(move([0, 1.6, 0], [0.1, 1.6, 0.1])).toEqual([0.1, 1.6, 0.1]);
});

import {
  elapsed,
  frameTime,
  readSequence,
  focusDistance,
  flightChapters,
  studioChapters,
  paints,
  lights,
} from '../../../showcase/shared/sequence.js';

it('[RND-R216] clamps anchored playback and resolves the selected camera from the shared scene', () => {
  expect(elapsed(5, 1000, 3000, 0.25, 12)).toBe(5.5);
  expect(elapsed(10, 1000, 9000, 1, 12)).toBe(12);
  expect(elapsed(NaN, 1000, 3000, 1, 12)).toBe(0);
  expect(elapsed(-4, 1000, 1000, 1, 12)).toBe(0);
  const scene = readSequence(
    'startshape S\nduration 12\nparam int Cam = 0 [0,1]\npreset Test { Cam=1 }\nrule S { BALL {} }',
  );
  expect(scene.preset('Test')).toEqual({ Cam: 1 });
  expect(() => scene.preset('Unknown')).toThrow('Unknown');
  expect(scene.duration).toBe(12);
  for (const entry of experiences.filter((e) => e.kind === 'animation')) {
    for (const view of entry.views) {
      expect(view.time).toBeGreaterThanOrEqual(0);
      expect(
        selectView(
          entry,
          new URL(launchURL(entry, view), 'https://example.test/showcase/').searchParams.get('view'),
        ),
      ).toEqual(view);
    }
  }
});
it('[RND-R217] keeps the four cuts sharp at fractional play speeds and tracks the subject', () => {
  expect(flightChapters.map((c) => c.time * 24)).toEqual([0, 192, 300, 503]);
  expect(frameTime(191.8 / 24, true)).toBe(191 / 24);
  expect(frameTime(192 / 24, true)).toBe(8);
  expect(frameTime(191.8 / 24, false)).toBe(191.8 / 24);
  expect(frameTime(40.5 / 24, true)).toBe(40.5 / 24);
  const scene = readSequence(
    'startshape S\nduration 1\nrule S { BALL {} }\nrule LOOK fps 24 { K {x 1 y 2 z 3} K {x 1 y 2 z 5} }',
    'LOOK',
  );
  expect(focusDistance(scene.subject, 0.5 / 24, [1, 2, 1])).toBeCloseTo(3);
  expect(focusDistance(scene.subject, 1, [1, 2, 1])).toBeCloseTo(4);
});
it('[RND-R218] offers distinct inspection stages, paint and lighting choices', () => {
  expect(studioChapters[0]?.time).toBe(0);
  expect(studioChapters.every((v, i) => !i || v.time > studioChapters[i - 1]!.time)).toBe(true);
  expect(new Set(paints.map((p) => p.color.join())).size).toBeGreaterThanOrEqual(3);
  expect(lights.map((l) => l.name)).toEqual(['Hangar', 'Showroom', 'Night']);
  expect(lights[2]!.intensity).toBeLessThan(lights[0]!.intensity);
});
it('[RND-R218] leaves unrelated LOOK rotations to the transformation model', () => {
  const rig = readSequence(
    'startshape S\nduration 1\nrule S { BALL {} }\nrule LOOK spline { FRAME(0) {rz 25} FRAME(1) {ry 12} }',
  );
  expect(rig.subject).toEqual([]);
});
