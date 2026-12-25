import { rasterShadows, shadowControls, withShadows } from './studio';
import { bundledURL } from './bundled-url';
import type {MeshResources} from '../../modeler-v2/src/meshes/index.js';
import { cameraNeedsReset } from './reset-view';
import { audioTracks } from './audio-tracks';
import { sceneSound } from './scene-audio';
import { createAssetPanel } from './asset-panel';
import { assetOperationError } from './asset-panel-model';
import {loadMaterialImages, materialTextureNames} from './texture-assets';
import type {TextureImages} from '../../modeler-v2/src/render/texture-images.js';
import { previewSize } from './preview-resolution';
import {
  type CompileResult,
  type FontResource,
  type ModelerView,
  type ParamMetadata,
  type ParamValue,
  type Params,
  attachOrbitControls,
  createModeler,
} from '@modeler';
import { parse } from '@modeler/language';
import {
  RenderError,
  type WebGPUBackendOptions,
  type RenderBackend,
  type EnvironmentMap,
  type RenderFrame,
  type WebGPUPathTracerBackend,
  createWebGL2Backend,
  createWebGPUBackend,
  createWebGPUPathTracerBackend,
} from '@modeler/render';
import { createSourceEditor } from './source-editor';
import { ENVIRONMENT_DEMOS } from './scene-samples';
import { assignShaders, sceneShadersEnabled, selectShader } from './scene-shaders';
import type { SceneManifest, SceneResource, SceneShaders } from '../../modeler-v2/src/scene/index.js';
import { SCENE_LIMIT, serializeScene, checkedManifest, sourceURI, prepareDocument, portableManifest, withTracks, removeResource } from './scene-document';
import { SAMPLES, sampleSourcePath } from './sample-library';
import { createGallery } from './gallery';
import { tracerPreviewFrame, tracerSceneLighting } from './tracer-adapter';
import { createPreviewLighting } from './preview-lighting';

import './style.css';
import './ui-icons.css';
import './scene-ui.css';
import { createActionMenu, createParameterOverlay } from './scene-ui';
import { enableUIIcons } from './ui-icons';

void enableUIIcons();

function el<T extends HTMLElement>(id: string): T {
  const element = document.getElementById(id);
  if (element === null) throw new Error(`missing #${id}`);
  return element as T;
}

const editor = createSourceEditor(el<HTMLDivElement>('editor'));
const workspaceEl = el<HTMLElement>('workspace');
const sourcePaneEl = el<HTMLElement>('source-pane');
const galleryPaneEl = el<HTMLElement>('gallery-pane');
const showEditorEl = el<HTMLButtonElement>('show-editor');
const showGalleryEl = el<HTMLButtonElement>('show-gallery');
let workspacePane: 'editor' | 'gallery' | 'assets' | null = 'gallery';
let acceptedSample = '';
const shadows = shadowControls((value) => {
  if (sourceLoading || initializing) {
    shadows.load(workingManifest.render?.shadows);
    return;
  }
  workingManifest = withShadows(workingManifest, value);
  fontLoadVersion++;
  refreshAssets();
  restartRenderer(parameterPlayback());
});
const gallery = createGallery((sample) => { sampleEl.value = sample; void loadSample(sample); });
function showWorkspacePane(pane: 'editor' | 'gallery' | 'assets' | null): void {
  workspacePane = pane;
  sourcePaneEl.hidden = pane !== 'editor';
  galleryPaneEl.hidden = pane !== 'gallery';
  el('assets-pane').hidden = pane !== 'assets';
  el('show-assets').setAttribute('aria-pressed',String(pane==='assets'));
  if(pane==='assets')refreshAssets();
  workspaceEl.classList.toggle('editor-hidden', pane === null);
  showEditorEl.setAttribute('aria-pressed', String(pane === 'editor'));
  showGalleryEl.setAttribute('aria-pressed', String(pane === 'gallery'));
  if (pane === 'gallery') gallery.show();
}
showEditorEl.addEventListener('click', () => showWorkspacePane(workspacePane === 'editor' ? null : 'editor'));
showGalleryEl.addEventListener('click', () => showWorkspacePane(workspacePane === 'gallery' ? null : 'gallery'));
el('show-assets').addEventListener('click',()=>showWorkspacePane(workspacePane==='assets'?null:'assets'));
let canvas = el<HTMLCanvasElement>('canvas');
const backendEl = el<HTMLSelectElement>('backend');
const backendStatusEl = el<HTMLSpanElement>('backend-status');
const query = new URL(location.href).searchParams;
const requestedBackend = query.get('backend');
let automaticRaster = !['webgpu', 'webgl2', 'pathtracer'].includes(requestedBackend ?? '');
backendEl.value = automaticRaster ? 'webgpu' : requestedBackend!;
const traceControls = el<HTMLDetailsElement>('trace-controls');
const traceResolution = el<HTMLSelectElement>('trace-resolution');
const traceSamples = el<HTMLSelectElement>('trace-samples');
const traceReflections = el<HTMLSelectElement>('trace-reflections');
const tracePhotons = el<HTMLSelectElement>('trace-photons');
const tracePhotonRadius = el<HTMLSelectElement>('trace-photon-radius');
const tracePhotonDepth = el<HTMLSelectElement>('trace-photon-depth');
const traceCandidates = el<HTMLSelectElement>('trace-mirror-candidates');
const traceInteractions = el<HTMLSelectElement>('trace-interactions');
const traceSuppressFresnel = el<HTMLInputElement>('trace-suppress-fresnel');
const traceSuppressUntargeted = el<HTMLInputElement>('trace-suppress-untargeted');
const traceSuppressChains = el<HTMLInputElement>('trace-suppress-chains');
const traceIndirect = el<HTMLSelectElement>('trace-indirect');
const traceNormalGrid = el<HTMLSelectElement>('trace-normal-grid');
const traceIsolate = el<HTMLInputElement>('trace-isolate');
const traceCache = el<HTMLSpanElement>('trace-cache');
const traceLighting = el<HTMLSelectElement>('trace-lighting');
const environmentNameEl = el<HTMLSpanElement>('trace-environment-name');
const environmentIntensityEl = el<HTMLInputElement>('trace-environment-intensity');
const environmentRotationEl = el<HTMLInputElement>('trace-environment-rotation');
let sceneEnvironment: EnvironmentMap | undefined;
let sceneEnvironmentName = 'None';
let sceneLighting = {
  legacy: true,
  center: [0, 0, 0] as readonly [number, number, number],
};
const previewLighting = createPreviewLighting();
let lastSourceFrame: RenderFrame | null = null;
const traceProgress = el<HTMLSpanElement>('trace-progress');
let traceTimer: ReturnType<typeof setTimeout> | null = null;
const diagnosticsEl = el<HTMLDivElement>('diagnostics');
const statusEl = el<HTMLDivElement>('status');
const paramsEl = el<HTMLDivElement>('params');
const presetsEl = el<HTMLDivElement>('presets');
createActionMenu(el<HTMLButtonElement>('action-menu-button'), el('action-menu'), el('action-menu-container'));
const parameterOverlay = createParameterOverlay(el('view'), el('scene-parameter-controls'), el<HTMLButtonElement>('scene-parameters-button'), el('parameter-panel'));
const sampleEl = el<HTMLSelectElement>('sample');
const fileEl = el<HTMLInputElement>('file');
const viewportEl = el<HTMLDivElement>('view');
const previewNoteEl = el<HTMLParagraphElement>('preview-note');
const documentNameEl = el<HTMLSpanElement>('document-name');
const sourceStateEl = el<HTMLSpanElement>('source-state');
const compileEl = el<HTMLButtonElement>('compile');
const stlEl = el<HTMLButtonElement>('stl');
const pngEl = el<HTMLButtonElement>('png');
const resetCameraEl = el<HTMLButtonElement>('reset-camera');
const playEl = el<HTMLButtonElement>('play');
const sound = sceneSound(el<HTMLButtonElement>('scene-sound'), el('audio-status'));
const showTracks = audioTracks(el<HTMLFormElement>('audio-bindings'), tracks => {
  applyAudio(withTracks(workingManifest, tracks));
});
const timelineEl = el<HTMLInputElement>('timeline');
const timeEl = el<HTMLSpanElement>('time');



const meshes:Record<string,MeshResources[string]>=Object.create(null);
function replaceMeshes(next:MeshResources):void{for(const name of Object.keys(meshes))delete meshes[name];Object.assign(meshes,next);}
const fonts: Record<string, FontResource> = Object.create(null);
let fontLoadVersion = 0;
let fontResourcesDisposed = false;
const bundledFontEl = el<HTMLSelectElement>('bundled-font');
let assetPanel:ReturnType<typeof createAssetPanel>|undefined;
let activeShadows: string | undefined;
let workingManifest: SceneManifest = {version:1,source:sourceURI('')};
let manifestBaseURL = location.href;
let saveGeneration = 0;
let assetDocumentVersion=0;
let textureImages:TextureImages={};
let textureRevision=0;
let activeTextureRevision=0;
let activeTextureNames:readonly string[]=[];
function acceptImages(images:TextureImages):void{textureImages=images;textureRevision++;}
async function prepareTextureSource():Promise<void>{
 const version=documentVersion,generation=loadVersion,assets=fontLoadVersion;
 try{setStatus('Loading material images…');const images=await loadMaterialImages(workingManifest,editor.value,manifestBaseURL);
  if(version!==documentVersion||generation!==loadVersion||assets!==fontLoadVersion)return;
  acceptImages(images);compile();
 }catch(error){if(version===documentVersion&&generation===loadVersion&&assets===fontLoadVersion){setSourceState('Failed','error');canExport=false;updateExports();assetError(error);}}
}
const useShaders = el<HTMLInputElement>('use-shaders');
const shaderStatus = el('shader-status');
const vertexSelect = el<HTMLSelectElement>('shader-vertex');
const fragmentSelect = el<HTMLSelectElement>('shader-fragment');
const moduleSelect = el<HTMLSelectElement>('shader-webgpu');
let sceneShaders: SceneShaders | null = null;

function refreshShaderBindings(): void {
  const names = Object.entries(workingManifest.resources ?? {}).filter(([, r]) => r.kind === 'shader');
  el('shader-bindings').hidden = !names.length;
  for (const select of [vertexSelect, fragmentSelect, moduleSelect]) {
    select.replaceChildren(new Option('None', ''));
    for (const [name] of names) select.add(new Option(name, name));
  }
  const bindings = workingManifest.render?.shaders;
  vertexSelect.value = bindings?.webgl2?.vertex ?? '';
  fragmentSelect.value = bindings?.webgl2?.fragment ?? '';
  moduleSelect.value = bindings?.webgpu ?? '';
}

function acceptShaders(group: SceneShaders | null, opening = false): boolean {
  const wasEnabled = useShaders.checked;
  const changed = opening || sceneShaders?.webgpu !== group?.webgpu ||
    sceneShaders?.webgl2?.vertex !== group?.webgl2?.vertex ||
    sceneShaders?.webgl2?.fragment !== group?.webgl2?.fragment;
  const preference = opening || !sceneShaders ? undefined : wasEnabled;
  useShaders.checked = sceneShadersEnabled(group, preference);
  sceneShaders = group;
  el('shader-controls').hidden = !group;
  if (!useShaders.checked) shaderStatus.textContent = '';
  return changed && (wasEnabled || useShaders.checked);
}

function refreshAssets(): void {
  refreshShaderBindings();
  el<HTMLInputElement>('asset-title').value=workingManifest.title??'';
  el<HTMLTextAreaElement>('asset-description').value=workingManifest.description??'';
  assetPanel?.refresh();
  showTracks(workingManifest, assetDocumentVersion);
  const select=el<HTMLSelectElement>('asset-environment');select.replaceChildren(new Option('None',''));
  for(const [name,resource] of Object.entries(workingManifest.resources??{}))if(resource.kind==='environment')select.add(new Option(name,name));
  select.value=workingManifest.render?.environment?.resource??'';
  el<HTMLInputElement>('asset-intensity').disabled=!workingManifest.render?.environment;
  el<HTMLInputElement>('asset-rotation').disabled=!workingManifest.render?.environment;
  el<HTMLInputElement>('asset-intensity').value=String(workingManifest.render?.environment?.intensity??1);
  el<HTMLInputElement>('asset-rotation').value=String((workingManifest.render?.environment?.rotation??0)*180/Math.PI);
  el<HTMLTextAreaElement>('asset-manifest').value=JSON.stringify({...workingManifest,source:sourceURI(editor.value)},null,2);
}
function assetError(error: unknown): void {const message=`Asset error: ${formatError(error)}`;el('asset-status').textContent=message;setStatus(message,'error');}
function replaceFonts(next: Record<string,FontResource>): void {for(const name of Object.keys(fonts))delete fonts[name];Object.assign(fonts,next);el('font-status').textContent=Object.keys(next).length?`Loaded fonts: ${Object.keys(next).join(', ')}`:'No font selected';bundledFontEl.value='';}
async function applyAssets(next: SceneManifest): Promise<boolean> {
  const token=++fontLoadVersion;const version=documentVersion;const document=loadVersion;
  try {
    const prepared=await prepareDocument({...next,source:sourceURI(editor.value)},manifestBaseURL);
    if(token!==fontLoadVersion||version!==documentVersion||document!==loadVersion||fontResourcesDisposed)return false;
    const oldEnv=workingManifest.render?.environment,newEnv=next.render?.environment;
    const changed=JSON.stringify([oldEnv,oldEnv?workingManifest.resources?.[oldEnv.resource]:null])!==JSON.stringify([newEnv,newEnv?next.resources?.[newEnv.resource]:null]);
    const restartShader = acceptShaders(prepared.shaders);
    workingManifest=prepared.manifest;replaceFonts(prepared.fonts);replaceMeshes(prepared.meshes??{});acceptImages(prepared.images);refreshAssets();
    el('asset-status').textContent='Assets updated';
    if(changed){sceneEnvironment=prepared.environment??undefined;sceneEnvironmentName=newEnv?.resource??'None';updateEnvironmentControls();switchBackend();}
    else if (restartShader) switchBackend();
    else compile();
    return true;
  }catch(error){if(token===fontLoadVersion)assetError(error);return false;}
}
// Audio edits do not change the renderer, timeline or compiled source.
function applyAudio(next: SceneManifest): boolean {
  if (sourceLoading) return false;
  try {
    workingManifest = checkedManifest(next);
    fontLoadVersion++;
    sound.reset(workingManifest, manifestBaseURL);
    refreshAssets();
    el('asset-status').textContent = 'Audio updated';
    return true;
  } catch (error) {
    assetError(error);
    return false;
  }
}
async function putResource(name: string, resource: SceneResource, replace?:string): Promise<boolean> {
  const error=assetOperationError(workingManifest,name,resource.kind,replace);if(error)throw Error(error);
  const next={...workingManifest,resources:{...workingManifest.resources,[name]:resource}};
  if (resource.kind === 'audio') {
    return applyAudio(replace === undefined
      ? withTracks(next, [...(next.audio?.tracks ?? []), {resource: name}])
      : next);
  }
  return applyAssets(resource.kind==='environment'&&replace===undefined?{...next,render:{...next.render,environment:{resource:name,intensity:1,rotation:0}}}:next);
}
let view: ModelerView | null = null;
let renderer: RenderBackend | null = null;
let authoredLights = false;
let currentParams: Params = {};
type PlaybackSnapshot = { time: number; playing: boolean };
let pendingParameters: { timer: ReturnType<typeof setTimeout>; playback: PlaybackSnapshot } | null = null;
let compiledSource: string | null = null;
let hasPreview = false;
let canExport = false;
let exporting = false;
let documentVersion = 0;
let loadVersion = 0;
let resizeFrame = 0;
let resizeTimer: ReturnType<typeof setTimeout> | null = null;
let playing = false;
let playbackTime = 0;
let playbackDuration = 0;
let rendererGeneration = 0;
let initializing = false;
let sourceLoading = false;
let progressUnsub: (() => void) | null = null;
let detachOrbit: (() => void) | null = null;

function setStatus(message: string, kind: 'muted' | 'ok' | 'warn' | 'error' = 'muted'): void {
  statusEl.textContent = message;
  statusEl.dataset.kind = kind;
}

function formatError(error: unknown): string {
  return error instanceof Error ? `${'code' in error && typeof error.code === 'string' ? `${error.code}: ` : ''}${error.message}` : String(error);
}

function readDuration(source: string): number {
  const match = /^\s*duration\s+([0-9]*\.?[0-9]+)/m.exec(source);
  const value = match?.[1];
  const parsed = value === undefined ? 0 : Number(value);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
}

function setPlayLabel(): void {
  const label = playing ? 'Pause' : 'Play';
  el('play-label').textContent = label;
  el('play-icon').className = `ui-icon codicon-${playing ? 'debug-pause' : 'play'}`;
  playEl.setAttribute('aria-label', label);
  playEl.title = label;
  sound.update(playbackTime, playbackDuration, playing);
}

function formatPlaybackTime(value: number): string {
  return `${value.toFixed(2)} / ${playbackDuration.toFixed(2)}s`;
}

function updatePlayback(current: number, total: number): void {
  const duration = total > 0 ? total : playbackDuration;
  if (duration > 0) {
    playbackDuration = duration;
    timelineEl.max = String(duration);
  }
  // Keep the sampled time at full precision. The range input rounds to 0.01 s.
  playbackTime = Math.min(playbackDuration, Math.max(0, current));
  timelineEl.value = String(playbackTime);
  timeEl.textContent = formatPlaybackTime(playbackTime);
  sound.update(playbackTime, playbackDuration, playing);
  if (playing && playbackDuration > 0 && playbackTime >= playbackDuration - 1e-6) {
    playing = false;
    setPlayLabel();
  }
}

function pausePlayback(): void {
  if (!playing) return;
  try {
    view?.pause();
  } catch {
    return;
  } finally {
    playing = false;
    setPlayLabel();
  }
}

function configurePlayback(active: ModelerView, source: string, restore?: PlaybackSnapshot): void {
  pausePlayback();
  playbackDuration = readDuration(source);
  timelineEl.min = '0';
  timelineEl.max = String(playbackDuration > 0 ? playbackDuration : 1);
  timelineEl.disabled = playbackDuration <= 0;
  playEl.disabled = playbackDuration <= 0;
  updatePlayback(restore?.time ?? 0, playbackDuration);
  if (playbackTime > 0) active.seek(playbackTime);
  if (restore?.playing && playbackTime < playbackDuration) {
    active.play();
    playing = true;
  }
  setPlayLabel();
}

function disablePlayback(): void {
  pausePlayback();
  playbackTime = 0;
  playbackDuration = 0;
  playing = false;
  timelineEl.value = '0';
  timelineEl.disabled = true;
  playEl.disabled = true;
  timeEl.textContent = formatPlaybackTime(0);
  setPlayLabel();
}

function togglePlayback(): void {
  const active = view;
  if (active === null || playbackDuration <= 0) return;
  try {
    if (playing) {
      active.pause();
      playing = false;
    } else {
      active.play();
      playing = true;
    }
    setPlayLabel();
  } catch (error) {
    playing = false;
    setPlayLabel();
    setStatus(`playback failed: ${formatError(error)}`, 'error');
  }
}

function sizeCanvas(): void {
  if (renderer === null) return;
  const rect = viewportEl.getBoundingClientRect();
  const mode = backendEl.value === 'pathtracer' ? traceResolution.value : 'native';
  const size = previewSize(mode, rect.width, rect.height, window.devicePixelRatio || 1);
  const changed = canvas.width !== size.width || canvas.height !== size.height;
  try {
    // Let the backend validate the buffer before committing the new camera aspect.
    if (changed) renderer.resize(size.width, size.height, 1);
    canvas.style.width = `${size.cssWidth}px`;
    canvas.style.height = `${size.cssHeight}px`;
    if (changed) view?.resize(canvas.width, canvas.height);
  } finally {
    el<HTMLSpanElement>('trace-dimensions').textContent = `${canvas.width} × ${canvas.height} px`;
  }
}

function updateResetCamera(): void {
  resetCameraEl.disabled = compiledSource === null || initializing || view === null || !cameraNeedsReset(view.getCamera());
}

function updateExports(): void {
  stlEl.disabled = !canExport || exporting;
  pngEl.disabled = !canExport || exporting;
  updateResetCamera();
}

function setSourceState(label: string, kind: 'ok' | 'warn' | 'error'): void {
  sourceStateEl.textContent = label;
  sourceStateEl.dataset.kind = kind;
}

function previewNote(message: string): void {
  previewNoteEl.textContent = message;
  previewNoteEl.hidden = message.length === 0;
}

function backendLabel(): string {
  return backendEl.value === 'pathtracer'
    ? 'WebGPU · ray tracing'
    : backendEl.value === 'webgpu'
      ? 'WebGPU'
      : 'WebGL2';
}

function stopTraceProgress(): void {
  if (traceTimer !== null) clearTimeout(traceTimer);
  traceTimer = null;
}
function watchTraceProgress(backend: WebGPUPathTracerBackend, generation: number): void {
  stopTraceProgress();
  let reportedRevision = '';
  traceCache.textContent = '';
  const update = () => {
    if (generation !== rendererGeneration) return;
    if (!backend.isAvailable()) {
      traceProgress.textContent = 'Ray tracing unavailable';
      traceProgress.dataset.complete = 'false';
      backendStatusEl.textContent = 'WebGPU · ray tracing unavailable';
      setStatus('Ray tracing device unavailable. Select a renderer to restart.', 'error');
      return;
    }
    const progress = backend.getProgress();
    const photonStats = backend.getPhotonMappingStats();
    const complete = !photonStats.preparing && progress.samples >= progress.targetSamples;
    const label = photonStats.preparing
      ? 'Preparing photons…'
      : `${complete ? 'Ready' : 'Rendering'} · ${progress.samples} / ${progress.targetSamples} samples`;
    if (traceProgress.textContent !== label) traceProgress.textContent = label;
    const revision = String(progress.revision);
    if (complete && reportedRevision !== revision) {
      const stats = backend.getIndirectLightingStats();
      traceCache.textContent =
        stats.mode === 'bvh-normal-maps'
          ? `Cache ${(stats.cacheBytes / 1048576).toFixed(2)} MiB · preparation ${stats.preparationMs.toFixed(0)} ms · ${stats.clusters} clusters`
          : '';
      if (traceReflections.value === 'targeted-replacement')
        traceCache.textContent += `${traceCache.textContent ? ' · ' : ''}Mirror targets ${stats.reflectionTargets} · ${(stats.reflectionCacheBytes / 1048576).toFixed(2)} MiB · preparation ${stats.reflectionPreparationMs.toFixed(0)} ms`;
      if (traceReflections.value === 'photon-mapping')
        traceCache.textContent += `${traceCache.textContent ? ' · ' : ''}Photons ${photonStats.deposits} deposits / ${photonStats.launches} launches · ${photonStats.targets} targets · ${(photonStats.cacheBytes / 1048576).toFixed(2)} MiB · preparation ${photonStats.preparationMs.toFixed(0)} ms`;
      reportedRevision = revision;
    }
    if (traceProgress.dataset.revision !== revision) traceProgress.dataset.revision = revision;
    if (traceProgress.dataset.complete !== String(complete))
      traceProgress.dataset.complete = String(complete);
    traceTimer = setTimeout(update, 250);
  };
  update();
}

function updateCompileButton(): void {
  compileEl.disabled = sourceLoading || initializing;
  shadows.setBusy(compileEl.disabled);
  for (const control of document.querySelectorAll<HTMLInputElement | HTMLSelectElement>(
    '#params input, #params select, #presets select',
  )) control.disabled = compileEl.disabled || view === null;
  el<HTMLButtonElement>('save-scene').disabled=sourceLoading;
  el<HTMLButtonElement>('asset-save-scene').disabled=sourceLoading;
}

function ensureView(): ModelerView | null {
  if (view !== null) return view;
  if (!initializing) void initializeRenderer();
  return null;
}

function adaptPreviewLighting(frame: RenderFrame, technology: string, hasEnvironment: boolean): RenderFrame {
  const shared = previewLighting.frame(frame, { authoredLights, hasEnvironment, rayTraced: technology === 'pathtracer' });
  if (shared !== frame || technology !== 'pathtracer') return shared;
  return tracerPreviewFrame(frame, authoredLights, {
    ...sceneLighting,
    physical: hasEnvironment || traceLighting.value === 'physical',
  });
}

async function startWebGPU(surface: HTMLCanvasElement, options: WebGPUBackendOptions) {
  const pending = createWebGPUBackend(surface, options);
  if (!automaticRaster) return pending;
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const ready = await Promise.race([
      pending,
      new Promise<null>((resolve) => {
        timer = setTimeout(() => resolve(null), 10000);
      }),
    ]);
    if (ready) return ready;
    // The fallback owns a fresh canvas. Ignore any late result on the old one.
    void pending.then((late) => late.dispose(), () => {});
    throw new RenderError('RND-E007', 'WebGPU startup timed out');
  } finally {
    clearTimeout(timer);
  }
}

async function initializeRenderer(playback?: PlaybackSnapshot): Promise<void> {
  const generation = ++rendererGeneration;
  const surface = canvas;
  const technology = backendEl.value;
  const environment = sceneEnvironment;
  const names=materialTextureNames(editor.value)??[];
  activeTextureNames=names;activeTextureRevision=textureRevision;
  const imageOptions=names.length?{images:Object.fromEntries(names.filter(name=>Object.hasOwn(textureImages,name)).map(name=>[name,textureImages[name]!]))}:{};
  const variant = selectShader(sceneShaders, useShaders.checked, technology, names.length > 0 || !!environment);
  const customShader = variant.shaders || variant.shader;
  shadows.display(technology, !!customShader);
  activeShadows = JSON.stringify(workingManifest.render?.shadows);
  const profile = rasterShadows(workingManifest, technology, !!customShader);
  const shadowOptions = profile ? { shadows: profile } : {};
  shaderStatus.textContent = customShader ? '' : variant.message;
  useShaders.title = customShader ? variant.message : 'Use the shaders assigned to this scene';
  const label = backendLabel();
  initializing = true;
  const mappedRaster = technology !== 'pathtracer' && environment !== undefined;
  traceControls.hidden = technology !== 'pathtracer' && !mappedRaster;
  el<HTMLElement>('trace-controls-summary').textContent = technology === 'pathtracer' ? 'Ray-tracing controls' : 'Environment controls';
  el<HTMLDivElement>('trace-only-controls').hidden = technology !== 'pathtracer';
  el<HTMLParagraphElement>('raster-environment-note').hidden = !mappedRaster;
  updateReflectionControls();
  stopTraceProgress();
  traceProgress.textContent = 'Starting…';
  traceProgress.dataset.complete = 'false';
  updateCompileButton();
  backendStatusEl.textContent = `Starting ${label}…`;
  setStatus(`Starting ${label} preview…`);
  let backend: RenderBackend | null = null;
  try {
    backend =
      technology === 'pathtracer'
        ? await createWebGPUPathTracerBackend(surface, {
            ...(environment ? { environmentMap: environment } : {}),
            features: ['shadows', 'progressive'],
            previewSamples: Number(traceSamples.value),
            captureSamples: Number(traceSamples.value),
            maxSurfaceInteractions: Number(traceInteractions.value),
            suppressFresnel: traceSuppressFresnel.checked,
            photonMapping:
              traceReflections.value === 'photon-mapping'
                ? {
                    mode: 'caustics',
                    photons: Number(tracePhotons.value),
                    radius: Number(tracePhotonRadius.value),
                    maxReflections: Number(tracePhotonDepth.value),
                  }
                : { mode: 'off' },
            reflectionSampling:
              traceReflections.value === 'targeted-replacement'
                ? {
                    mode: 'targeted-replacement',
                    candidates: Number(traceCandidates.value) as 0 | 1 | 2 | 4 | 8,
                    suppressUntargeted: traceSuppressUntargeted.checked,
                    suppressChains: traceSuppressChains.checked,
                  }
                : { mode: 'ordinary' },
            indirectLighting:
              traceIndirect.value === 'bvh-normal-maps'
                ? {
                    mode: 'bvh-normal-maps',
                    resolution: Number(traceNormalGrid.value) as 4 | 8,
                    isolate: traceIsolate.checked,
                  }
                : { mode: 'stochastic', isolate: traceIsolate.checked },
          })
        : technology === 'webgpu'
          ? await startWebGPU(surface, {
              materialPreview: !variant.shader && !environment,
              ...imageOptions,
              ...shadowOptions,
              ...(variant.shader ? { shader: variant.shader } : {}),
              ...(environment ? { environmentMap: environment } : {}),
            })
          : createWebGL2Backend(surface, {
              materialPreview: !variant.shaders && !environment,
              ...imageOptions,
              ...shadowOptions,
              ...(environment ? { environmentMap: environment } : {}),
              ...(variant.shaders ? { shaders: variant.shaders } : {}),
            });
    if (generation !== rendererGeneration) {
      backend.dispose();
      return;
    }
    const ready = backend;
    renderer = ready;
    sizeCanvas();
    const capabilities = ready.getCapabilities?.bind(ready);
    const uploadParts = ready.uploadParts?.bind(ready);
    view = createModeler({
      meshes,
      fonts,
      params: currentParams,
      backend: {
        ...(capabilities === undefined ? {} : { getCapabilities: capabilities }),
        ...(uploadParts ? {
          uploadParts(parts: Parameters<typeof uploadParts>[0]) {
            uploadParts(parts);
            previewLighting.uploadParts(parts);
          },
        } : {}),
        // sizeCanvas already resized the surface before notifying the view.
        resize() {},
        upload: (buffers) => {
          ready.upload(buffers);
          previewLighting.upload(buffers);
          if (technology === 'pathtracer') sceneLighting = tracerSceneLighting(buffers);
        },
        render: (frame) => {
          try {
            const previewFrame = adaptPreviewLighting(frame, technology, environment !== undefined);
            ready.render(previewFrame);
            lastSourceFrame = frame;
            if (technology === 'pathtracer') traceProgress.dataset.complete = 'false';
          } finally {
            updateResetCamera();
          }
        },
        isAvailable: () => ready.isAvailable(),
        capturePixels: (width, height) => ready.capturePixels(width, height),
        dispose: () => ready.dispose(),
      },
    });
    view.resize(surface.width, surface.height);
    detachOrbit = attachOrbitControls(view, surface, { invertY: true });
    progressUnsub = view.onProgress((current, total) => updatePlayback(current, total));
    backendStatusEl.textContent = label;
    if (technology === 'pathtracer')
      watchTraceProgress(ready as WebGPUPathTracerBackend, generation);
  } catch (error) {
    backend?.dispose();
    if (generation !== rendererGeneration) return;
    if (!backend && automaticRaster && technology === 'webgpu' &&
        error instanceof RenderError &&
        (error.code === 'RND-E007' || (!customShader && error.code === 'RND-E002'))) {
      backendEl.value = 'webgl2';
      restartRenderer(playback);
      return;
    }
    renderer = null;
    backendStatusEl.textContent = `${label} unavailable`;
    const log = error instanceof Error && 'log' in error && typeof error.log === 'string' && !error.message.includes(error.log) ? error.log : '';
    setStatus(`Preview unavailable: ${formatError(error)} ${log}`.trim(), 'error');
    if (customShader) shaderStatus.textContent = 'Shader failed. Disable scene shaders to recover.';
    setSourceState('Unavailable', 'error');
    previewNote(
      customShader ? 'Shader failed. Disable scene shaders or replace the shader file in Assets.' :
      `Could not start the preview. ${label} is required. Choose another rendering backend to retry.`,
    );
  } finally {
    if (generation === rendererGeneration) {
      initializing = false;
      updateCompileButton();
      if (view !== null && !sourceLoading) compile('source', playback);
    }
  }
}

function switchBackend(): void {
  restartRenderer();
}
function restartRenderer(playback?: PlaybackSnapshot): void {
  cancelParameterUpdate();
  cancelPendingResize();
  stopTraceProgress();
  if (view !== null) currentParams = currentValues(view);
  disablePlayback();
  progressUnsub?.();
  progressUnsub = null;
  detachOrbit?.();
  detachOrbit = null;
  rendererGeneration++;
  if (view !== null) view.dispose();
  else renderer?.dispose();
  view = null;
  renderer = null;
  lastSourceFrame = null;
  initializing = false;
  hasPreview = false;
  canExport = false;
  compiledSource = null;
  documentVersion++;
  updateExports();
  // A canvas cannot change context technology after a context is created.
  const replacement = canvas.cloneNode(false) as HTMLCanvasElement;
  canvas.replaceWith(replacement);
  canvas = replacement;
  const url = new URL(location.href);
  if (automaticRaster && backendEl.value !== 'pathtracer') url.searchParams.delete('backend');
  else url.searchParams.set('backend', backendEl.value);
  history.replaceState(null, '', url);
  setSourceState('Starting', 'warn');
  previewNote(`Starting ${backendLabel()} preview…`);
  void initializeRenderer(playback);
}

function showDiagnostics(result: CompileResult): void {
  diagnosticsEl.innerHTML = '';
  diagnosticsEl.hidden = result.ok;
  if (result.ok) {
    compiledSource = editor.value;
    hasPreview = true;
    canExport = true;
    setSourceState('Compiled', 'ok');
    previewNote('');
    setStatus('Compiled. Preview and exports are up to date.', 'ok');
    return;
  }
  compiledSource = null;
  canExport = false;
  setSourceState('Failed', 'error');
  previewNote(
    hasPreview
      ? 'Last successful render · Compilation failed.'
      : 'Compilation failed. Check the source diagnostics.',
  );
  const count = result.diagnostics.length;
  setStatus(
    `Compilation failed. ${count} ${count === 1 ? 'diagnostic' : 'diagnostics'} below Source.`,
    'error',
  );
  for (const diagnostic of result.diagnostics) {
    const item = document.createElement('div');
    item.className = 'diagnostic';
    item.textContent = `${diagnostic.code}: ${diagnostic.message}`;
    diagnosticsEl.appendChild(item);
  }
}

function compile(reason: 'source' | 'parameters' = 'source', playback?: PlaybackSnapshot): void {
  if (compileEl.disabled) return;
  const preserveParameterControls = compiledSource === editor.value;
  const restore = reason === 'parameters' && preserveParameterControls
    ? parameterPlayback()
    : undefined;
  cancelParameterUpdate();
  const names=materialTextureNames(editor.value);
  if(backendEl.value!=='pathtracer'&&names){
    if(names.some(name=>!Object.hasOwn(textureImages,name)||workingManifest.resources?.[name]?.kind!=='image')){void prepareTextureSource();return;}
    if(JSON.stringify(names)!==JSON.stringify(activeTextureNames)||(names.length>0&&textureRevision!==activeTextureRevision)){switchBackend();return;}
  }
  documentVersion += 1;
  canExport = false;
  updateExports();
  diagnosticsEl.replaceChildren();
  diagnosticsEl.hidden = true;
  const active = ensureView();
  if (active === null) return;
  const acceptedLighting = { authoredLights, sceneLighting, lastSourceFrame, rig: previewLighting.checkpoint() };
  let lightingCommitted = false;
  try {
    const parsed = parse(editor.value);
    authoredLights =
      parsed.ok &&
      parsed.ast.statements.some((item) => item.kind === 'directive' && item.name === 'lightrule');
    previewLighting.beginCompile();
    const result = active.compile(editor.value);
    lightingCommitted = result.ok;
    showDiagnostics(result);
    if (result.ok) configurePlayback(active, editor.value, playback ?? restore);
    else disablePlayback();
    if (preserveParameterControls && result.ok) syncParamControls(active);
    else {
      renderParams(active);
      renderPresets(active);
    }
  } catch (error) {
    compiledSource = null;
    canExport = false;
    disablePlayback();
    setSourceState('Failed', 'error');
    previewNote(
      hasPreview
        ? 'Last successful render · Compilation failed.'
        : 'Preview unavailable. Check the compile status.',
    );
    setStatus(`compile failed: ${formatError(error)}`, 'error');
  } finally {
    if (!lightingCommitted) {
      ({ authoredLights, sceneLighting, lastSourceFrame } = acceptedLighting);
      previewLighting.restore(acceptedLighting.rig);
    }
  }
  parameterOverlay.refresh();
  updateExports();
}

function parameterPlayback(): PlaybackSnapshot {
  return pendingParameters?.playback ?? { time: playbackTime, playing };
}

function cancelParameterUpdate(): void {
  if (pendingParameters === null) return;
  clearTimeout(pendingParameters.timer);
  pendingParameters = null;
}

function invalidatePendingParameters(): void {
  // Undo must not re-enable exports for values that never reached the renderer.
  if (pendingParameters !== null) {
    compiledSource = null;
    disablePlayback();
  }
  cancelParameterUpdate();
}

function scheduleParameterUpdate(): void {
  const playback = parameterPlayback();
  if (pendingParameters === null) {
    pausePlayback();
    timelineEl.disabled = true;
    playEl.disabled = true;
    documentVersion++;
    canExport = false;
    updateExports();
    setSourceState('Updating', 'warn');
    setStatus('Updating preview…');
  } else {
    clearTimeout(pendingParameters.timer);
  }
  // Paint slider values immediately and rebuild once after the last edit in the panel.
  pendingParameters = { playback, timer: setTimeout(() => compile('parameters'), 100) };
}

function setParams(next: Params, { presetName = '', slider = false } = {}): void {
  const active = ensureView();
  if (active === null || sourceLoading) return;
  try {
    // Modeler replaces the entire override map. Only presets are replacements in the UI.
    const overrides = presetName ? next : { ...currentParams, ...next };
    active.setParams(overrides);
    currentParams = overrides;
    if (slider) scheduleParameterUpdate();
    else compile('parameters');
    const preset = presetsEl.querySelector('select');
    if (preset) preset.value = presetName;
  } catch (error) {
    setStatus(`setParams failed: ${formatError(error)}`, 'error');
  }
}

function currentValues(active: ModelerView): Params {
  try {
    return active.getParamValues();
  } catch {
    return currentParams;
  }
}

function paramValue(values: Params, param: ParamMetadata): ParamValue {
  const value = values[param.name];
  return value ?? param.defaultValue;
}

function paramControl(param: ParamMetadata, values: Params): HTMLElement {
  const row = document.createElement('label');
  row.className = 'param';
  const name = document.createElement('span');
  name.textContent = param.name;
  row.appendChild(name);
  const value = paramValue(values, param);

  if (param.type === 'bool') {
    const input = document.createElement('input');
    input.type = 'checkbox';
    input.name = param.name;
    input.setAttribute('aria-label', param.name);
    input.checked = Boolean(value);
    input.addEventListener('change', () => setParams({ [param.name]: input.checked }));
    row.appendChild(input);
    return row;
  }

  if (param.type === 'enum') {
    const select = document.createElement('select');
    select.name = param.name;
    select.setAttribute('aria-label', param.name);
    for (const item of param.items ?? []) {
      const option = document.createElement('option');
      option.value = item;
      option.textContent = item;
      select.appendChild(option);
    }
    select.value = String(value);
    select.addEventListener('change', () => setParams({ [param.name]: select.value }));
    row.appendChild(select);
    return row;
  }

  const range = document.createElement('input');
  range.type = 'range';
  range.name = param.name;
  range.setAttribute('aria-label', param.name);
  setNumericBounds(range, param, Number(value));
  range.step = param.type === 'int' ? '1' : 'any';
  range.value = String(value);
  const output = document.createElement('output');
  output.setAttribute('aria-hidden', 'true');
  output.textContent = String(value);
  range.addEventListener('input', () => {
    output.textContent = range.value;
    const patch = { [param.name]: range.valueAsNumber };
    // A pending ordinary edit already has a compile scheduled. Keep its full
    // override map together, including any joint changes made in the meantime.
    if (!param.live || !canExport || pendingParameters !== null || !view || sourceLoading) {
      setParams(patch, { slider: true });
      return;
    }
    try {
      view.setLiveParams(patch);
      currentParams = { ...currentParams, ...patch };
      documentVersion++;
      const preset = presetsEl.querySelector('select');
      if (preset) preset.value = '';
    } catch (error) {
      syncParamControls(view);
      setStatus(`Pose update failed: ${formatError(error)}`, 'error');
    }
  });
  row.append(output, range);
  return row;
}

function setNumericBounds(range: HTMLInputElement, param: ParamMetadata, value: number): void {
  range.min = String(param.min ?? Math.min(Number(range.min || 0), 0, Number(param.defaultValue), value));
  range.max = String(param.max ?? Math.max(Number(range.max || 0), param.type === 'int' ? 100 : 1, Number(param.defaultValue), value));
}

function syncParamControls(active: ModelerView): void {
  const values = currentValues(active);
  const controls = new Map(Array.from(paramsEl.querySelectorAll<HTMLInputElement | HTMLSelectElement>('input, select')).map(control => [control.name, control]));
  for (const param of active.getParams()) {
    const control = controls.get(param.name);
    if (!control) continue;
    const value = paramValue(values, param);
    if (control instanceof HTMLInputElement && control.type === 'checkbox') control.checked = Boolean(value);
    else {
      if (control instanceof HTMLInputElement && control.type === 'range') setNumericBounds(control, param, Number(value));
      control.value = String(value);
    }
    const output = control.closest('label')?.querySelector('output');
    if (output) output.textContent = String(value);
  }
}

function renderParams(active: ModelerView): void {
  paramsEl.innerHTML = '';
  let metadata: readonly ParamMetadata[] = [];
  try {
    metadata = active.getParams();
  } catch (error) {
    setStatus(`getParams failed: ${formatError(error)}`, 'warn');
    return;
  }
  if (metadata.length === 0) {
    return;
  }
  const values = currentValues(active);
  for (const param of metadata) {
    paramsEl.appendChild(paramControl(param, values));
  }
}

function renderPresets(active: ModelerView): void {
  presetsEl.innerHTML = '';
  let presets: Readonly<Record<string, Params>> = {};
  try {
    presets = active.getPresets();
  } catch (error) {
    setStatus(`getPresets failed: ${formatError(error)}`, 'warn');
    return;
  }
  const names = Object.keys(presets);
  if (names.length === 0) return;
  const select = document.createElement('select');
  select.setAttribute('aria-label', 'Parameter preset');
  const placeholder = document.createElement('option');
  placeholder.value = '';
  placeholder.textContent = 'Preset…';
  select.appendChild(placeholder);
  for (const name of names) {
    const option = document.createElement('option');
    option.value = name;
    option.textContent = name;
    select.appendChild(option);
  }
  select.addEventListener('change', () => {
    const preset = presets[select.value];
    if (preset !== undefined) setParams(preset, { presetName: select.value });
  });
  presetsEl.appendChild(select);
}

function download(filename: string, data: BlobPart | Uint8Array): void {
  let blob: Blob;
  if (data instanceof Blob) {
    blob = data;
  } else if (data instanceof Uint8Array) {
    const copy = new Uint8Array(data.byteLength);
    copy.set(data);
    blob = new Blob([copy], { type: 'application/octet-stream' });
  } else {
    blob = new Blob([data], { type: 'application/octet-stream' });
  }
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

function exportSTL(): void {
  if (!canExport || view === null) return;
  try {
    download('model.stl', view.exportSTL());
    setStatus('Exported model.stl.', 'ok');
  } catch (error) {
    setStatus(`STL export failed: ${formatError(error)}`, 'error');
  }
}

async function exportPNG(): Promise<void> {
  if (!canExport || view === null || exporting) return;
  const version = documentVersion;
  exporting = true;
  updateExports();
  setStatus('Preparing PNG…');
  try {
    const tracing = backendEl.value === 'pathtracer';
    const width = tracing ? canvas.width : 1024;
    const height = tracing ? canvas.height : 1024;
    download('model.png', await view.exportPNG(width, height));
    if (version === documentVersion) setStatus(`Exported model.png (${width} × ${height}).`, 'ok');
  } catch (error) {
    if (version === documentVersion) setStatus(`PNG export failed: ${formatError(error)}`, 'error');
  } finally {
    exporting = false;
    updateExports();
  }
}

function populateSamples(): void {
  const custom = document.createElement('option');
  custom.value = '';
  custom.textContent = 'Custom source';
  custom.disabled = true;
  sampleEl.appendChild(custom);
  for (const name of SAMPLES) {
    const option = document.createElement('option');
    option.value = name;
    option.textContent = ENVIRONMENT_DEMOS[name] ?? (name.split('/').at(-1)?.startsWith('trace-') ? `${name} · ray tracing` : name);
    sampleEl.appendChild(option);
  }
}

async function loadSample(name: string): Promise<void> {
  const version = beginLoad();
  const fontVersion = fontLoadVersion;
  try {
    const path=name.endsWith('.scene.json')?sampleSourcePath(name):sampleSourcePath(name).replace(/\.mdg$/,'.scene.json');
    const response=await fetch(bundledURL(`samples/${path}`));if(!response.ok)throw Error(`Scene HTTP ${response.status}`);
    const json=await response.text();if(new TextEncoder().encode(json).length>SCENE_LIMIT)throw Error('Scene JSON exceeds 64MiB');
    const prepared=await prepareDocument(JSON.parse(json),response.url);
    if(version!==loadVersion)return;
    if(fontVersion!==fontLoadVersion){loadFailed(Error('Scene load canceled by newer asset change'));return;}
    workingManifest=prepared.manifest;manifestBaseURL=response.url;replaceFonts(prepared.fonts);replaceMeshes(prepared.meshes??{});acceptImages(prepared.images);refreshAssets();
    openSource(prepared.source,name,true,prepared.environment??undefined,prepared.manifest.render?.environment?.resource??'None',prepared.shaders);
  } catch (error) {
    if (version === loadVersion) loadFailed(error);
  }
}

function beginLoad(): number {
  invalidatePendingParameters();
  fontLoadVersion++;
  const fontStatus = el<HTMLSpanElement>('font-status');
  if (fontStatus.textContent?.startsWith('Loading '))
    fontStatus.textContent = 'Font load canceled · previous binding retained';
  pausePlayback();
  sound.reset();
  documentVersion += 1;
  loadVersion += 1;
  canExport = false;
  updateExports();
  sourceLoading = true;
  updateCompileButton();
  editor.disabled = true;
  setSourceState('Loading', 'warn');
  previewNote(hasPreview ? 'Last successful render · Loading source…' : 'Loading source…');
  setStatus('Loading source…');
  return loadVersion;
}

function openSource(source: string, name: string, bundledSample = false, environment?: EnvironmentMap, environmentName = 'None', shaders: SceneShaders | null = null): void {
  const resetShader = acceptShaders(shaders, true);
  assetDocumentVersion++;
  sound.reset(workingManifest, manifestBaseURL);
  const environmentChanged = sceneEnvironment !== environment;
  sceneEnvironment = environment;
  sceneEnvironmentName = environmentName;
  updateEnvironmentControls();
  editor.value = source;
  editor.disabled = false;
  sourceLoading = false;
  updateCompileButton();
  const url = new URL(location.href);
  if (bundledSample) url.searchParams.set('sample', name);
  else url.searchParams.delete('sample');
  history.replaceState(null, '', url);
  acceptedSample = bundledSample ? name : '';
  shadows.load(workingManifest.render?.shadows);
  sampleEl.value = acceptedSample;
  gallery.select(acceptedSample);
  documentNameEl.textContent = name;
  documentNameEl.title = name;
  currentParams = {};
  view?.setParams({});
  compiledSource = null;
  const textureScene=(materialTextureNames(source)?.length??0)>0;
  const textureSwitch = textureScene && backendEl.value === 'pathtracer';
  if (textureSwitch) backendEl.value = 'webgpu';
  const selectTracer = !textureScene && bundledSample && name.split('/').at(-1)?.startsWith('trace-') && backendEl.value !== 'pathtracer';
  if (selectTracer) {
    backendEl.value = 'pathtracer';
  }
  refreshAssets();
  if (activeShadows !== JSON.stringify(workingManifest.render?.shadows) || resetShader || selectTracer || environmentChanged || textureSwitch) {
    switchBackend();
  } else compile();
}

function loadFailed(error: unknown): void {
  sound.reset(workingManifest, manifestBaseURL);
  editor.disabled = false;
  sourceLoading = false;
  updateCompileButton();
  sampleEl.value = acceptedSample;
  setSourceState('Load failed', 'error');
  previewNote(
    hasPreview
      ? 'Last successful render · Could not load source.'
      : 'Could not load source. Choose a sample or open an .mdg file.',
  );
  setStatus(`Could not load source: ${formatError(error)}`, 'error');
}

backendEl.addEventListener('change', () => {
  automaticRaster = false;
  switchBackend();
});
useShaders.addEventListener('change', switchBackend);
el('assign-shaders').addEventListener('click', () => {
  try {
    void applyAssets(assignShaders(workingManifest, vertexSelect.value, fragmentSelect.value, moduleSelect.value));
  } catch (error) {
    assetError(error);
  }
});
function updateEnvironmentControls(): void {
  environmentNameEl.textContent = sceneEnvironmentName;
  environmentIntensityEl.disabled = sceneEnvironment === undefined;
  environmentRotationEl.disabled = sceneEnvironment === undefined;
  environmentIntensityEl.value = String(sceneEnvironment?.intensity ?? 1);
  environmentRotationEl.value = String(Number(((sceneEnvironment?.rotation ?? 0) * 180 / Math.PI).toFixed(6)));
}
for (const [input, property, max] of [
  [environmentIntensityEl, 'intensity', 10],
  [environmentRotationEl, 'rotation', 360],
] as const) {
  input.addEventListener('change', () => {
    const value = input.valueAsNumber;
    if (!sceneEnvironment || !Number.isFinite(value) || value < 0 || value > max) {
      updateEnvironmentControls();
      return;
    }
    const accepted = property === 'rotation' ? value * Math.PI / 180 : value;
    if (accepted === (sceneEnvironment[property] ?? (property === 'intensity' ? 1 : 0))) return;
    sceneEnvironment = { ...sceneEnvironment, [property]: accepted };
    fontLoadVersion++; documentVersion++;
    if(workingManifest.render?.environment)workingManifest={...workingManifest,render:{...workingManifest.render,environment:{...workingManifest.render.environment,[property]:accepted}}};
    refreshAssets();
    switchBackend();
  });
}
traceResolution.addEventListener('change', () => {
  cancelPendingResize();
  applyCanvasSize();
});
traceSamples.addEventListener('change', switchBackend);
function updateReflectionControls(): void {
  const targeted = traceReflections.value === 'targeted-replacement';
  traceCandidates.disabled = !targeted;
  traceSuppressUntargeted.disabled = !targeted;
  traceSuppressChains.disabled = !targeted;
  const photons = traceReflections.value === 'photon-mapping';
  tracePhotons.disabled = !photons;
  tracePhotonRadius.disabled = !photons;
  tracePhotonDepth.disabled = !photons;
}
traceReflections.addEventListener('change', () => {
  updateReflectionControls();
  switchBackend();
});
for (const control of [tracePhotons, tracePhotonRadius, tracePhotonDepth])
  control.addEventListener('change', switchBackend);
traceCandidates.addEventListener('change', switchBackend);
traceInteractions.addEventListener('change', switchBackend);
traceSuppressFresnel.addEventListener('change', switchBackend);
traceSuppressUntargeted.addEventListener('change', switchBackend);
traceSuppressChains.addEventListener('change', switchBackend);
traceIndirect.addEventListener('change', () => {
  traceNormalGrid.disabled = traceIndirect.value !== 'bvh-normal-maps';
  switchBackend();
});
traceNormalGrid.addEventListener('change', switchBackend);
traceIsolate.addEventListener('change', switchBackend);
traceLighting.addEventListener('change', () => {
  if (renderer && lastSourceFrame) {
    renderer.render(adaptPreviewLighting(lastSourceFrame, backendEl.value, sceneEnvironment !== undefined));
    traceProgress.dataset.complete = 'false';
  }
});
resetCameraEl.addEventListener('click', () => {
  try {
    view?.resetCamera();
  } catch (error) {
    setStatus(`View reset failed: ${formatError(error)}`, 'error');
  } finally { updateResetCamera(); }
});
playEl.addEventListener('click', togglePlayback);
timelineEl.addEventListener('input', () => {
  const active = view;
  if (active === null || playbackDuration <= 0) return;
  pausePlayback();
  const value = Number(timelineEl.value);
  if (!Number.isFinite(value)) return;
  try {
    active.seek(value);
    updatePlayback(value, playbackDuration);
  } catch (error) {
    setStatus(`seek failed: ${formatError(error)}`, 'error');
  }
});
compileEl.addEventListener('click', () => compile());

stlEl.addEventListener('click', exportSTL);
pngEl.addEventListener('click', () => {
  void exportPNG();
});

editor.onChange(() => {
  invalidatePendingParameters();
  refreshAssets();
  acceptedSample = '';
  gallery.select('');
  pausePlayback();
  documentVersion += 1;
  diagnosticsEl.replaceChildren();
  diagnosticsEl.hidden = true;
  sampleEl.value = '';
  canExport = compiledSource !== null && editor.value === compiledSource;
  setSourceState(canExport ? 'Compiled' : 'Edited', canExport ? 'ok' : 'warn');
  previewNote(
    canExport
      ? ''
      : hasPreview
        ? 'Last successful render · Compile to update.'
        : 'Compile the source to see a preview.',
  );
  setStatus(
    canExport
      ? 'Preview and exports are up to date.'
      : 'Source edited. Compile to update the preview and exports.',
    canExport ? 'ok' : 'warn',
  );
  updateExports();
});

document.addEventListener(
  'keydown',
  (event) => {
    if ((event.ctrlKey || event.metaKey) && event.key === 'Enter') {
      event.preventDefault();
      event.stopPropagation();
      compile();
    }
  },
  true,
);

sampleEl.addEventListener('change', () => {
  void loadSample(sampleEl.value);
});

fileEl.addEventListener('change', async () => {
  const file = fileEl.files?.[0];
  if (file === undefined) return;
  const version = beginLoad();
  const assetVersion=fontLoadVersion;
  sampleEl.value = '';
  try {
    if(file.size>SCENE_LIMIT)throw Error('Scene exceeds 64MiB');
    const source=await file.text();
    if(version!==loadVersion)return;
    if(assetVersion!==fontLoadVersion){loadFailed(Error('Scene load canceled by newer asset change'));return;}
    if(file.name.endsWith('.json')){
      const prepared=await prepareDocument(JSON.parse(source));if(version!==loadVersion)return;
      if(assetVersion!==fontLoadVersion){loadFailed(Error('Scene load canceled by newer asset change'));return;}
      workingManifest=prepared.manifest;manifestBaseURL=location.href;replaceFonts(prepared.fonts);replaceMeshes(prepared.meshes??{});acceptImages(prepared.images);refreshAssets();
      openSource(prepared.source,file.name,false,prepared.environment??undefined,prepared.manifest.render?.environment?.resource??'None',prepared.shaders);
    }else if(version===loadVersion){workingManifest={version:1,source:sourceURI(source)};manifestBaseURL=location.href;replaceFonts({});replaceMeshes({});acceptImages({});refreshAssets();openSource(source,file.name);}
  } catch (error) {
    if (version === loadVersion) loadFailed(error);
  } finally {
    fileEl.value = '';
  }
});

function cancelPendingResize(): void {
  cancelAnimationFrame(resizeFrame);
  if (resizeTimer !== null) clearTimeout(resizeTimer);
  resizeTimer = null;
}
function applyCanvasSize(): void {
  try { sizeCanvas(); }
  catch (error) { setStatus(`Preview resize failed: ${formatError(error)}`, 'error'); }
}
function queueResize(): void {
  cancelPendingResize();
  if (backendEl.value === 'pathtracer') {
    resizeTimer = setTimeout(() => { resizeTimer = null; applyCanvasSize(); }, 200);
  } else resizeFrame = requestAnimationFrame(applyCanvasSize);
}
// Re-arm after every DPR transition: the previous query no longer matches.
let dprQuery: MediaQueryList | null = null;
let observedDpr = window.devicePixelRatio || 1;
function watchDpr(): void {
  dprQuery?.removeEventListener('change', dprChanged);
  dprQuery = matchMedia(`(resolution: ${window.devicePixelRatio || 1}dppx)`);
  dprQuery.addEventListener('change', dprChanged);
}
function dprChanged(): void {
  observedDpr = window.devicePixelRatio || 1;
  watchDpr();
  queueResize();
}
watchDpr();
// Some Chrome display/emulation transitions change DPR without a query event.
const dprTimer = setInterval(() => {
  if ((window.devicePixelRatio || 1) !== observedDpr) dprChanged();
}, 250);

const resizeObserver = new ResizeObserver(queueResize);
resizeObserver.observe(viewportEl);
window.addEventListener('resize', queueResize);

window.addEventListener('beforeunload', () => {
  cancelParameterUpdate();
  gallery.dispose();
  stopTraceProgress();
  rendererGeneration++;
  resizeObserver.disconnect();
  cancelPendingResize();
  dprQuery?.removeEventListener('change', dprChanged);
  clearInterval(dprTimer);
  window.removeEventListener('resize', queueResize);
  progressUnsub?.();
  progressUnsub = null;
  detachOrbit?.();
  detachOrbit = null;
  pausePlayback();
  sound.dispose();
  view?.dispose();
  view = null;
});

assetPanel=createAssetPanel({
 snapshot:()=>({manifest:workingManifest,source:editor.value,baseURL:manifestBaseURL,document:assetDocumentVersion}),
 invalidate:()=>{const token=++fontLoadVersion,version=documentVersion,document=loadVersion;return ()=>token===fontLoadVersion&&version===documentVersion&&document===loadVersion&&!fontResourcesDisposed;},
 commit:putResource,
 remove:async name=>workingManifest.resources?.[name]?.kind === 'audio'
   ? applyAudio(removeResource(workingManifest,name))
   : applyAssets(removeResource(workingManifest,name)),
 error:assetError,
});
el('asset-save-scene').addEventListener('click',()=>el<HTMLButtonElement>('save-scene').click());
showWorkspacePane('gallery');
populateSamples();
const requestedSample = sampleSourcePath(query.get('sample') ?? '');
const initialSample =
  SAMPLES.find((name) => name === requestedSample) ??
  (backendEl.value === 'pathtracer' ? 'pathtracer/trace-shadows.mdg' : SAMPLES[0]);
if (initialSample !== undefined) {
  sampleEl.value = initialSample;
  void loadSample(initialSample);
} else {
  compile();
}

window.addEventListener('pagehide', (event) => {
  if (!event.persisted) {
    cancelParameterUpdate();
    gallery.dispose();
    sound.dispose();
    assetPanel?.dispose();
    fontResourcesDisposed = true;
    fontLoadVersion++;
    editor.destroy();
  }
});

el<HTMLSelectElement>('asset-environment').addEventListener('change',event=>{
  const resource=(event.currentTarget as HTMLSelectElement).value;
  const next=structuredClone(workingManifest);const render={...next.render};delete render.environment;
  void applyAssets({...next,render:resource?{...render,environment:{resource,intensity:1,rotation:0}}:render});
});
for(const [id,property,max] of [['asset-intensity','intensity',10],['asset-rotation','rotation',360]] as const){
  el<HTMLInputElement>(id).addEventListener('change',()=>{
    const value=el<HTMLInputElement>(id).valueAsNumber;
    if(!Number.isFinite(value)||value<0||value>max){assetError('Value outside supported range');refreshAssets();return;}
    const environment=workingManifest.render?.environment;if(!environment)return;
    void applyAssets({...workingManifest,render:{...workingManifest.render,environment:{...environment,[property]:property==='rotation'?value*Math.PI/180:value}}});
  });
}
el('save-scene').addEventListener('click',async()=>{
  setStatus('Preparing portable scene…');
  const generation=++saveGeneration,version=documentVersion,assets=fontLoadVersion,document=loadVersion;
  try{const saved=await portableManifest(workingManifest,editor.value,manifestBaseURL);
    if(generation!==saveGeneration||version!==documentVersion||assets!==fontLoadVersion||document!==loadVersion)throw Error('Save canceled because scene changed');
    download('model.scene.json',serializeScene(checkedManifest(saved)));setStatus('Saved portable scene','ok');
  }catch(error){if(generation===saveGeneration)setStatus(`Save scene failed: ${formatError(error)}`,'error');}
});


for(const [id,key] of [['asset-title','title'],['asset-description','description']] as const){
  el<HTMLInputElement|HTMLTextAreaElement>(id).addEventListener('input',()=>{
    fontLoadVersion++;
    workingManifest={...workingManifest,[key]:el<HTMLInputElement|HTMLTextAreaElement>(id).value};
    el<HTMLTextAreaElement>('asset-manifest').value=JSON.stringify({...workingManifest,source:sourceURI(editor.value)},null,2);
  });
}


