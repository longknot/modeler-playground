import { expect, it, vi } from 'vitest';
import { AudioTransport } from '../../../src/scene-audio';
import {
  portableManifest,
  prepareDocument,
  removeResource,
  sourceURI,
} from '../../../src/scene-document';
import { resourceUsage } from '../../../src/asset-panel-model';

function clock() {
  const sources: {
    start: ReturnType<typeof vi.fn>;
    stop: ReturnType<typeof vi.fn>;
    loop: boolean;
  }[] = [];
  const gain = { setValueAtTime: vi.fn(), linearRampToValueAtTime: vi.fn() };
  const ctx = {
    currentTime: 10,
    createGain: () => ({ gain, connect: vi.fn() }),
    createBufferSource: () => {
      const node = {
        start: vi.fn(),
        stop: vi.fn(),
        disconnect: vi.fn(),
        connect: vi.fn(),
        loop: false,
      };
      sources.push(node);
      return node;
    },
  };
  return { ctx, sources, gain, context: ctx as unknown as AudioContext };
}
const buffer = { duration: 4 } as AudioBuffer;

it('[RND-R186] schedules offsets, loops and fades', async () => {
  const { ctx, context, sources, gain } = clock();
  const load = vi.fn(async () => buffer);
  const transport = new AudioTransport(context, [
    { resource: 'sea', start: 2, offset: 1, fadeIn: 2, fadeOut: 2, volume: 0.8 },
    { resource: 'sea', offset: 1, loop: true },
    { resource: 'sea', offset: 4 },
  ]);
  await transport.prepare(load, () => {
    throw Error('unexpected load failure');
  });
  expect(load).toHaveBeenCalledTimes(1);
  transport.sync(1, 10);
  expect(sources).toHaveLength(2);
  expect(sources[0]?.start).toHaveBeenCalledWith(11, 1);
  expect(sources[0]?.stop).toHaveBeenCalledWith(14);
  expect(gain.setValueAtTime).toHaveBeenCalledWith(0, 11);
  expect(gain.linearRampToValueAtTime.mock.calls[0]?.[0]).toBeCloseTo(0.6);
  expect(gain.linearRampToValueAtTime.mock.calls[0]?.[1]).toBe(12.5);
  expect(gain.linearRampToValueAtTime).toHaveBeenCalledWith(0, 14);
  expect(sources[1]?.loop).toBe(true);
  expect(sources[1]?.stop).toHaveBeenCalledWith(19);
  ctx.currentTime += 0.1;
  transport.sync(1.1, 10);
  expect(sources).toHaveLength(2);
  transport.sync(4.5, 10);
  expect(sources[2]?.start).toHaveBeenCalledWith(10.1, 3.5);
  expect(gain.setValueAtTime).toHaveBeenCalledWith(0.2, 10.1);
  expect(sources[3]?.start).toHaveBeenCalledWith(10.1, 1.5);
  transport.sync(7, 10);
  expect(sources).toHaveLength(5);
  expect(sources[4]?.start).toHaveBeenCalledWith(10.1, 0);
  transport.stop();
  expect(sources[4]?.stop).toHaveBeenLastCalledWith();
});

it('[RND-R187] isolates stale playback and failures', async () => {
  const { context, sources } = clock();
  const tracks = [{ resource: 'bad' }, { resource: 'good' }];
  const transport = new AudioTransport(context, tracks);
  const error = vi.fn();
  transport.sync(1, 10);
  const load = async (name: string) => {
    if (name === 'bad') throw Error('decode failed');
    return buffer;
  };
  await transport.prepare(load, error);
  expect(error).toHaveBeenCalledTimes(1);
  expect(sources).toHaveLength(1);
  transport.dispose();
  const stale = new AudioTransport(context, tracks);
  stale.sync(1, 10);
  const pending = stale.prepare(load, error);
  stale.dispose();
  await pending;
  expect(sources).toHaveLength(1);
  expect(error).toHaveBeenCalledTimes(1);
});

it('[RND-R188] saves tracks and detaches only the removed recording', async () => {
  const source = 'duration 4\nstartshape S\nrule S { BALL {} }';
  const manifest = {
    version: 1,
    source: sourceURI(source),
    resources: {
      a: { kind: 'audio', uri: 'a.mp3' },
      b: { kind: 'audio', uri: 'data:audio/wav;base64,AQ==' },
    },
    audio: {
      tracks: [
        { resource: 'a', start: 2 },
        { resource: 'b', loop: true },
        { resource: 'a', volume: 0.1 },
      ],
    },
  } as const;
  expect(resourceUsage(manifest, source).byName.a).toHaveLength(2);
  const saved = await portableManifest(
    manifest,
    source,
    'https://example.test/',
    async () => new Uint8Array([5]),
  );
  expect(saved.resources?.a?.uri.endsWith('BQ==')).toBe(true);
  expect((await prepareDocument(saved)).manifest.audio).toEqual(manifest.audio);
  const next = removeResource(saved, 'a');
  expect(next.audio?.tracks).toEqual([manifest.audio.tracks[1]]);
  expect(removeResource(next, 'b').audio).toBeUndefined();
  expect(manifest.audio.tracks).toHaveLength(3);
  await expect(
    portableManifest(manifest, source, 'https://example.test/', async () => {
      throw Error('missing');
    }),
  ).rejects.toThrow();
});

it('[RND-R187] keeps playing other tracks after a scheduling error on resume', async () => {
  const { context, sources } = clock();
  const transport = new AudioTransport(context, [{ resource: 'one' }, { resource: 'two' }]);
  const error = vi.fn();
  await transport.prepare(async () => buffer, error);
  const create = context.createBufferSource;
  context.createBufferSource = vi
    .fn()
    .mockImplementationOnce(() => {
      throw Error('node failed');
    })
    .mockImplementation(create);
  transport.sync(2, 10);
  expect(error).toHaveBeenCalledWith('one');
  expect(sources[0]?.start).toHaveBeenCalledWith(10, 2);
});
