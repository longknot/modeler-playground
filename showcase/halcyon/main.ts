import { attachFirstPersonControls, createModeler, type ModelerView } from '@modeler';
import { editorURL, halcyon, selectView } from '../entries';
import { loadShowcaseScene, readPose } from '../shared/scene';
import footprints from './collision.json';
import { createHud } from './hud';
import { type Obstacle, walkDeck } from './movement';
import { deckMask, postShader, surfaceShader } from './shaders';

const canvas = document.querySelector<HTMLCanvasElement>('#screen')!;
const status = document.querySelector<HTMLElement>('#status')!;
const hud = document.querySelector<HTMLElement>('#hud')!;
const buttons = Array.from(document.querySelectorAll<HTMLButtonElement>('[data-key]'));
const start = selectView(halcyon, new URL(location.href).searchParams.get('view'));
document.querySelector<HTMLAnchorElement>('#editor-link')!.href = editorURL(halcyon, true);

const obstacles: Obstacle[] = footprints.map((rect) => {
  if (rect.length !== 4 || !rect.every(Number.isFinite)) throw Error('Invalid station floor plan');
  return [rect[0]!, rect[1]!, rect[2]!, rect[3]!];
});
const movement = walkDeck(obstacles);
const lifecycle = new AbortController();
const { signal } = lifecycle;
let renderer: ModelerView | undefined;
let detach: (() => void) | undefined;

function dispose() {
  lifecycle.abort();
  detach?.();
  renderer?.dispose();
}
function highlight(code: string, on: boolean) {
  for (const button of buttons) if (button.dataset.key === code) button.classList.toggle('on', on);
}
function clearKeys() {
  for (const button of buttons) button.classList.remove('on');
}
async function run() {
  const { source, images } = await loadShowcaseScene(halcyon, location.href);
  if (signal.aborted) return;
  const view = createModeler({
    element: canvas,
    images,
    surfaceShader,
    postShader,
    planarReflection: { plane: [0, 1, 0, 0], resolutionScale: 0.5, roughness: 0.25, strength: 1 },
    auxiliaryImages: { deck: deckMask(obstacles) },
  });
  renderer = view;
  function resize() {
    const dpr = Math.min(devicePixelRatio, 1.6, Math.sqrt(2350000 / (innerWidth * innerHeight)));
    view.resize(innerWidth, innerHeight, dpr);
    view.setFov(innerWidth < innerHeight ? 84 : 70);
  }
  const result = view.compile(source);
  if (!result.ok) throw Error(result.diagnostics.map((d) => d.message).join(' / '));
  const home = readPose(view.getPresets(), start.preset);
  const sync = createHud(obstacles);
  function listen() {
    sync(view.getLiveParams());
    detach = attachFirstPersonControls(view, canvas, {
      keyboardTarget: window,
      mouseLook: true,
      speed: 2.5,
      turnSpeed: 94,
      resolveMove: movement,
      onMove: sync,
    });
  }
  function reset() {
    detach?.();
    clearKeys();
    view.setLiveParams(home);
    listen();
  }
  document.querySelector<HTMLButtonElement>('#reset')!.addEventListener('click', reset, { signal });
  reset();
  resize();
  window.addEventListener(
    'keydown',
    (e) => {
      if (e.altKey || e.ctrlKey || e.metaKey) return;
      if (e.code === 'KeyR' && !e.repeat) reset();
      if (e.code === 'KeyH' && !e.repeat) hud.hidden = !hud.hidden;
      highlight(e.code, true);
    },
    { signal },
  );
  window.addEventListener('keyup', (e) => highlight(e.code, false), { signal });
  window.addEventListener('blur', clearKeys, { signal });
  window.addEventListener('resize', resize, { signal });
  window.addEventListener(
    'pageshow',
    (e) => {
      if (e.persisted) {
        if (!detach) listen();
        resize();
      }
    },
    { signal },
  );
  canvas.addEventListener('webglcontextrestored', resize, { signal });
  for (const button of buttons) {
    const send = (kind: string) =>
      window.dispatchEvent(new KeyboardEvent(kind, { code: button.dataset.key! }));
    button.addEventListener(
      'pointerdown',
      (e) => {
        e.preventDefault();
        button.setPointerCapture(e.pointerId);
        send('keydown');
      },
      { signal },
    );
    button.addEventListener('lostpointercapture', () => send('keyup'), { signal });
    button.addEventListener(
      'keydown',
      (e) => {
        if (e.key === ' ' || e.key === 'Enter') {
          e.preventDefault();
          send('keydown');
        }
      },
      { signal },
    );
    button.addEventListener(
      'keyup',
      (e) => {
        if (e.key === ' ' || e.key === 'Enter') send('keyup');
      },
      { signal },
    );
    button.addEventListener('blur', () => send('keyup'), { signal });
  }
  status.hidden = true;
}
window.addEventListener(
  'pagehide',
  (event) => {
    if (!event.persisted) dispose();
    else {
      detach?.();
      detach = undefined;
      clearKeys();
    }
  },
  { signal },
);
run().catch((error) => {
  dispose();
  status.textContent =
    'Unable to open Halcyon. ' + (error instanceof Error ? error.message : String(error));
  status.classList.add('error');
});
