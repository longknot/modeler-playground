import { createModeler, attachOrbitControls, type ModelerView } from '@modeler';
import { editorURL, selectView, vingslag, type Experience } from '../entries';
import { loadShowcaseScene } from './scene';
import {
  elapsed,
  flightChapters,
  studioChapters,
  frameTime,
  readSequence,
  paints,
  lights,
} from './sequence';
import { defaults, displayBackend } from './display';

const get = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const clock = (time: number) =>
  Math.floor(time / 60) +
  ':' +
  String(Math.floor(time % 60)).padStart(2, '0') +
  '.' +
  String(Math.floor(time * 10) % 10);

function controls(entry: Experience) {
  const film = entry === vingslag;
  const chapters = film ? flightChapters : studioChapters;
  document.title = entry.title + ' · Showcase';
  document.body.className = film ? 'flight' : 'studio';
  get<HTMLAnchorElement>('editor-link').href = editorURL(entry, true);
  get('links').querySelector('a')!.href = '../#' + entry.slug;
  get('screen').setAttribute('aria-label', entry.title + ' animation');
  document.body.insertAdjacentHTML(
    'beforeend',
    `
    <button id="hide" title="Toggle controls (H)" aria-label="Hide controls">
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><path d="M2 12Q12 -3 22 12Q12 27 2 12Z"/><circle cx="12" cy="12" r="3"/><path id="slash" d="M3 3L21 21"/></svg>
    </button>
    <div id="hud">
      <div id="cameras" role="group" aria-label="Camera">
        ${entry.views.map((v) => `<button data-preset="${v.preset}">${v.preset}</button>`).join('')}
      </div>
      <footer>
        <div class="info">
          <div class="title"><span>${entry.subtitle}</span><h1>${entry.title}</h1></div>
          <div id="settings">
            ${
              film
                ? ['Mist', 'Defocus', 'Sunlight']
                    .map(
                      (name, i) => `<label>${name}
                <input type="range" id="${['mist', 'blur', 'sun'][i]}" min="0" max="${i === 1 ? 16 : 2}" step="${i === 1 ? 0.5 : 0.05}">
              </label>`,
                    )
                    .join('')
                : `<div id="paints" role="group" aria-label="Paint">${paints.map((p) => `<button style="--paint:${p.swatch}" title="${p.name}" aria-label="${p.name}"></button>`).join('')}</div>
              <select id="lighting" aria-label="Lighting">${lights.map((l) => `<option>${l.name}</option>`).join('')}</select>`
            }
          </div>
        </div>
        <div id="chapters" role="group" aria-label="Chapters">${chapters.map((c, i) => `<button><small>0${i + 1}</small>${c.name}</button>`).join('')}</div>
        <div id="transport">
          <button id="play">Play</button>
          <output id="time"></output>
          <input type="range" id="timeline" min="0" step="any" aria-label="Timeline in seconds">
          <select id="speed" aria-label="Playback speed"><option value=".25">¼×</option><option value=".5">½×</option><option selected value="1">1×</option></select>
          <button id="reset">Reset</button>
        </div>
      </footer>
    </div>`,
  );
}

export function startPlayer(entry: Experience) {
  controls(entry);
  const lifecycle = new AbortController();
  const { signal } = lifecycle;
  const canvas = get<HTMLCanvasElement>('screen'),
    status = get('status');
  const film = entry === vingslag;
  const chapters = film ? flightChapters : studioChapters;
  const launch = selectView(entry, new URL(location.href).searchParams.get('view'));
  const timeline = get<HTMLInputElement>('timeline'),
    speed = get<HTMLSelectElement>('speed');
  const cameraButtons = Array.from(document.querySelectorAll<HTMLButtonElement>('[data-preset]'));
  const chapterButtons = Array.from(document.querySelectorAll<HTMLButtonElement>('#chapters button'));
  const paintButtons = Array.from(document.querySelectorAll<HTMLButtonElement>('#paints button'));
  const look = { ...defaults };
  let view: ModelerView | undefined;
  let detach: (() => void) | undefined;
  let request = 0;
  let position = 0,
    anchor = 0,
    start = 0;
  let current = '';
  function pause() {
    cancelAnimationFrame(request);
    request = 0;
    get('play').textContent = 'Play';
  }
  function dispose() {
    pause();
    lifecycle.abort();
    detach?.();
    view?.dispose();
  }
  function fail(error: unknown) {
    dispose();
    document.body.classList.remove('clean');
    status.hidden = false;
    status.classList.add('error');
    status.textContent =
      'Unable to open ' + entry.title + '. ' + (error instanceof Error ? error.message : String(error));
  }
  async function run() {
    const { source, ...options } = await loadShowcaseScene(entry, location.href);
    if (signal.aborted) return;
    const { duration, preset, subject } = readSequence(source, film ? 'LOOK' : undefined);
    if (film && !subject.length) throw Error('Missing focus track');
    const backend = displayBackend(canvas, options, look, film ? subject : null);
    // Compile, camera reset and resize may each submit a frame. Present only
    // the final pose at the selected time and viewport.
    let configuring = false;
    const renderer = createModeler({
      backend: {
        ...backend,
        render(frame) {
          if (!configuring) backend.render(frame);
        },
      },
    });
    view = renderer;
    timeline.max = String(duration);
    function redraw() {
      renderer.setFov(
        Math.min(
          109,
          (2 *
            Math.atan(
              Math.tan(Math.PI / 9) * Math.max(1, (1.3 * canvas.clientHeight) / canvas.clientWidth),
            ) *
            180) /
            Math.PI,
        ),
      );
    }
    function resize() {
      const w = canvas.clientWidth,
        h = canvas.clientHeight;
      if (!w || !h) return;
      const scale = Math.min(devicePixelRatio, 2, Math.sqrt(2350000 / (w * h)));
      configuring = true;
      try {
        renderer.resize(w, h, scale);
      } finally {
        configuring = false;
      }
      redraw();
    }
    function seek(seconds: number) {
      position = elapsed(seconds, 0, 0, 1, duration);
      renderer.seek(frameTime(position, film && current === 'Cinematic'));
      timeline.value = String(position);
      timeline.style.setProperty('--progress', (100 * position) / duration + '%');
      get('time').textContent = clock(position) + ' / ' + clock(duration);
      chapterButtons.forEach((b, i) =>
        b.setAttribute(
          'aria-pressed',
          String(position >= chapters[i]!.time && position < (chapters[i + 1]?.time ?? Infinity)),
        ),
      );
    }
    function tick(now: number) {
      try {
        seek(elapsed(start, anchor, Math.max(anchor, now), Number(speed.value), duration));
        if (position >= duration) pause();
        else request = requestAnimationFrame(tick);
      } catch (error) {
        fail(error);
      }
    }
    function toggle() {
      if (request) {
        pause();
        return;
      }
      if (position >= duration) seek(0);
      start = position;
      anchor = performance.now();
      get('play').textContent = 'Pause';
      request = requestAnimationFrame(tick);
    }
    function camera(name: string, time: number) {
      pause();
      try {
        configuring = true;
        if (current !== name) {
          renderer.setParams(preset(name));
          const result = renderer.compile(source);
          if (!result.ok) throw Error(result.diagnostics.map((d) => d.message).join(' / '));
          current = name;
          cameraButtons.forEach((b) =>
            b.setAttribute('aria-pressed', String(b.dataset.preset === name)),
          );
        }
        renderer.resetCamera();
        seek(time);
        resize();
      } catch (error) {
        fail(error);
      }
    }
    function sync() {
      if (film) {
        for (const key of ['mist', 'blur', 'sun'] as const)
          get<HTMLInputElement>(key).value = String(look[key]);
      } else {
        paintButtons.forEach((b, i) => b.setAttribute('aria-pressed', String(i === look.paint)));
        get<HTMLSelectElement>('lighting').selectedIndex = look.light;
      }
    }
    function reset() {
      Object.assign(look, defaults);
      sync();
      speed.value = '1';
      camera(launch.preset, launch.time ?? 0);
    }
    function hide() {
      const clean = document.body.classList.toggle('clean');
      if (!film) resize();
      get('hide').setAttribute('aria-label', clean ? 'Show controls' : 'Hide controls');
    }
    if (!film) detach = attachOrbitControls(renderer, canvas, { invertY: true });
    get('hide').onclick = hide;
    get('reset').onclick = reset;
    get('play').onclick = toggle;
    speed.onchange = () => {
      start = position;
      anchor = performance.now();
    };
    timeline.oninput = () => {
      pause();
      seek(timeline.valueAsNumber);
    };
    cameraButtons.forEach((b) => (b.onclick = () => camera(b.dataset.preset!, position)));
    chapterButtons.forEach(
      (b, i) =>
        (b.onclick = () => {
          pause();
          seek(chapters[i]!.time);
        }),
    );
    if (film) {
      for (const key of ['mist', 'blur', 'sun'] as const) {
        const slider = get<HTMLInputElement>(key);
        slider.oninput = () => {
          look[key] = slider.valueAsNumber;
          redraw();
        };
      }
    } else {
      paintButtons.forEach(
        (b, i) =>
          (b.onclick = () => {
            look.paint = i;
            sync();
            redraw();
          }),
      );
      const light = get<HTMLSelectElement>('lighting');
      light.onchange = () => {
        look.light = light.selectedIndex;
        redraw();
      };
    }
    window.addEventListener(
      'keydown',
      (e) => {
        if (e.altKey || e.ctrlKey || e.metaKey) return;
        if (e.code === 'KeyH' && !e.repeat) hide();
        if (e.code === 'KeyR' && !e.repeat) reset();
        if ((e.target as HTMLElement)?.closest?.('button,input,select,a')) return;
        if (e.code === 'Space') {
          e.preventDefault();
          if (!e.repeat) toggle();
        }
        if (e.code === 'ArrowLeft' || e.code === 'ArrowRight') {
          e.preventDefault();
          pause();
          seek((Math.round(position * 24) + (e.code === 'ArrowLeft' ? -1 : 1)) / 24);
        }
      },
      { signal },
    );
    window.addEventListener('resize', resize, { signal });
    window.addEventListener(
      'pageshow',
      (e) => {
        if (e.persisted) resize();
      },
      { signal },
    );
    document.addEventListener(
      'visibilitychange',
      () => {
        if (document.hidden) pause();
      },
      { signal },
    );
    canvas.addEventListener(
      'webglcontextlost',
      () => fail(Error('WebGL context lost. Reload to try again.')),
      { signal },
    );
    reset();
    if (!signal.aborted) status.hidden = true;
  }
  window.addEventListener(
    'pagehide',
    (e) => {
      if (e.persisted) pause();
      else dispose();
    },
    { signal },
  );
  run().catch(fail);
}
