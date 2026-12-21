import {
  fetchSceneResource,
  loadSceneResource,
  type SceneAudioTrack,
  type SceneManifest,
} from '../../modeler-v2/src/scene/index.js';

// Schedule the remaining piece of a track from an arbitrary timeline sample.
// Fades apply to the entire span, even when the underlying recording repeats.
function schedule(
  context: AudioContext,
  track: SceneAudioTrack,
  buffer: AudioBuffer,
  time: number,
  duration: number,
  origin: number,
): AudioBufferSourceNode | undefined {
  const { start = 0, offset = 0, volume = 1, loop = false, fadeIn = 0, fadeOut = 0 } = track;
  const from = Math.max(start, time);
  const end = loop ? duration : Math.min(duration, start + (buffer.duration - offset));
  if (from >= end || !volume) return;
  const position = offset + (from - start);
  const gain = context.createGain();
  const level = (t: number) =>
    volume * Math.min(1, fadeIn ? (t - start) / fadeIn : 1, fadeOut ? (end - t) / fadeOut : 1);
  gain.gain.setValueAtTime(level(from), origin + from);
  // Overlapping fades meet below full volume instead of crossing ramps.
  if (fadeIn + fadeOut > end - start) {
    const peak = start + (end - start) * (fadeIn / (fadeIn + fadeOut));
    if (peak > from) gain.gain.linearRampToValueAtTime(level(peak), origin + peak);
  } else {
    if (start + fadeIn > from) gain.gain.linearRampToValueAtTime(volume, origin + start + fadeIn);
    if (fadeOut && end - fadeOut > from) gain.gain.setValueAtTime(volume, origin + end - fadeOut);
  }
  if (fadeOut) gain.gain.linearRampToValueAtTime(0, origin + end);
  const node = context.createBufferSource();
  node.buffer = buffer;
  node.loop = loop;
  node.connect(gain);
  gain.connect(context.destination);
  node.onended = () => {
    node.disconnect();
    gain.disconnect();
  };
  try {
    node.start(origin + from, loop ? position % buffer.duration : position);
    node.stop(origin + end);
  } catch (error) {
    node.disconnect();
    gain.disconnect();
    throw error;
  }
  return node;
}

export class AudioTransport {
  private buffers = new Map<string, AudioBuffer>();
  private nodes: AudioBufferSourceNode[] = [];
  private origin: number | undefined;
  private time = 0;
  private duration = 0;
  private disposed = false;
  private report?: (name: string) => void;

  constructor(
    private context: AudioContext,
    private tracks: readonly SceneAudioTrack[],
  ) {}

  async prepare(load: (name: string) => Promise<AudioBuffer>, error: (name: string) => void) {
    this.report = error;
    const names = new Set(this.tracks.map((track) => track.resource));
    await Promise.all(
      [...names].map(async (name) => {
        try {
          const buffer = await load(name);
          if (this.disposed) return;
          this.buffers.set(name, buffer);
          for (const track of this.tracks) if (track.resource === name) this.start(track);
        } catch {
          if (!this.disposed) error(name);
        }
      }),
    );
  }

  private start(track: SceneAudioTrack) {
    const buffer = this.buffers.get(track.resource);
    if (!buffer || this.origin === undefined) return;
    try {
      const node = schedule(this.context, track, buffer, this.time, this.duration, this.origin);
      if (node) this.nodes.push(node);
    } catch {
      this.report?.(track.resource);
    }
  }

  sync(time: number, duration: number) {
    if (this.disposed) return;
    if (time >= duration) return this.stop();
    this.time = time;
    const origin = this.context.currentTime - time;
    if (
      this.origin !== undefined &&
      Math.abs(origin - this.origin) <= 0.15 &&
      duration === this.duration
    )
      return;
    this.stop();
    this.duration = duration;
    this.origin = origin;
    for (const track of this.tracks) this.start(track);
  }

  stop() {
    this.origin = undefined;
    for (const node of this.nodes) {
      node.stop();
      node.disconnect();
    }
    this.nodes = [];
  }

  dispose() {
    this.disposed = true;
    this.stop();
    this.buffers.clear();
  }
}

export function sceneSound(button: HTMLButtonElement, status: HTMLElement) {
  let context: AudioContext | undefined;
  let transport: AudioTransport | undefined;
  let manifest: SceneManifest | undefined;
  let baseURL = '';
  let enabled = false;
  let time = 0,
    duration = 0,
    playing = false;

  function sync() {
    if (enabled && playing && !document.hidden) transport?.sync(time, duration);
    else transport?.stop();
  }

  function toggle(value: boolean) {
    enabled = value;
    button.setAttribute('aria-pressed', String(value));
    button.title = value ? 'Mute scene audio' : 'Enable scene audio';
    sync();
  }

  function reset(next?: SceneManifest, url = '') {
    transport?.dispose();
    transport = undefined;
    manifest = next;
    baseURL = url;
    status.textContent = '';
    button.hidden = !next?.audio;
    toggle(false);
  }

  async function enable() {
    const scene = manifest;
    if (!scene?.audio) return;
    toggle(true);
    try {
      const ctx = (context ??= new AudioContext());
      await ctx.resume();
      if (!enabled || scene !== manifest || transport) return;
      const player = new AudioTransport(ctx, scene.audio.tracks);
      transport = player;
      status.textContent = '';
      sync();
      await player.prepare(
        async (name) => {
          const result = await loadSceneResource(scene, name, {
            baseURL,
            load: fetchSceneResource,
          });
          if (!result.ok || transport !== player) throw Error('Audio unavailable');
          return ctx.decodeAudioData(result.value.buffer as ArrayBuffer);
        },
        (name) => {
          status.textContent = 'Could not play audio “' + name + '”.';
        },
      );
    } catch {
      if (scene === manifest) {
        toggle(false);
        status.textContent = 'Scene audio is unavailable.';
      }
    }
  }

  button.addEventListener('click', () => {
    if (!enabled) void enable();
    else {
      toggle(false);
      if (status.textContent) reset(manifest, baseURL);
    }
  });
  document.addEventListener('visibilitychange', sync);
  return {
    reset,
    update(current: number, total: number, running: boolean) {
      time = current;
      duration = total;
      playing = running;
      button.disabled = total <= 0;
      sync();
    },
    dispose() {
      reset();
      document.removeEventListener('visibilitychange', sync);
      void context?.close();
      context = undefined;
    },
  };
}
