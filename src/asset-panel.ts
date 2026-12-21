import { bundledURL } from './bundled-url';
import { parseMesh } from '../../modeler-v2/src/meshes/index.js';
import { decodeShaderSource } from '../../modeler-v2/src/scene/shader-source.js';
import { meshPreview } from './mesh-preview';
import { loadFont } from '../../modeler-v2/src/fonts/index.js';
import {
  fetchSceneResource,
  loadSceneEnvironment,
  loadSceneResource,
  type SceneManifest,
  type SceneResource,
} from '../../modeler-v2/src/scene/index.js';
import {
  assetOperationError,
  assetReference,
  resourceUsage,
  type AssetKind,
} from './asset-panel-model';
import { dataURI } from './scene-document';
import { decodeTextureImage } from './texture-assets';
interface Snapshot {
  manifest: SceneManifest;
  source: string;
  baseURL: string;
  document: number;
}
interface Host {
  snapshot(): Snapshot;
  invalidate(): () => boolean;
  commit(name: string, resource: SceneResource, replace?: string): Promise<boolean>;
  remove(name: string): Promise<boolean>;
  error(error: unknown): void;
}
const node = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
function decodeRecording(bytes: Uint8Array) {
  // Validate without opening an output device or playing a sound.
  return new OfflineAudioContext(1, 1, 44100).decodeAudioData(bytes.slice().buffer);
}
const plural = (kind: AssetKind) => kind === 'mesh' ? 'meshes' : kind === 'audio' ? 'recordings' : kind + 's';
const bytesText = (n: number) =>
  n < 1024 ? `${n} B` : `${(n / 1024).toFixed(n < 10240 ? 1 : 0)} KiB`;
let familyID = 0;
export function createAssetPanel(host: Host) {
  const kinds: AssetKind[] = ['font', 'image', 'mesh', 'environment', 'shader', 'audio'];
  const defaults = {
    font: 'local-font',
    image: 'Albedo',
    mesh: 'Mesh',
    shader: 'Shader',
    audio: 'Soundtrack',
    environment: 'SceneEnvironment',
  };
  const provenance = new Map<string, { uri: string; filename: string }>();
  let documentID = -1,
    listKey = '',
    listVersion = 0,
    disposed = false;
  const cleanup = new Set<() => void>();
  const forms = kinds.map((kind) => {
    const name = node<HTMLInputElement>(`asset-${kind}-name`);
    const file = node<HTMLInputElement>(kind === 'font' ? 'font-file' : `asset-${kind}-file`);
    const commit = node<HTMLButtonElement>(`asset-${kind}-commit`);
    const cancel = node<HTMLButtonElement>(`asset-${kind}-cancel`);
    const mode = node<HTMLElement>(`asset-${kind}-mode`);
    mode.setAttribute('aria-live', 'polite');
    const hint = node<HTMLElement>(`asset-${kind}-staged`);
    hint.setAttribute('role', 'status');
    const bundled = kind === 'font' ? node<HTMLSelectElement>('bundled-font') : null;
    const state = {
      kind,
      name,
      file,
      commit,
      cancel,
      mode,
      hint,
      bundled,
      replace: undefined as string | undefined,
      selected: undefined as File | undefined,
      style: '',
      version: 0,
      busy: false,
    };
    function update() {
      const target = state.replace ?? name.value.trim();
      const error = assetOperationError(host.snapshot().manifest, target, kind, state.replace);
      const selected = state.selected?.name || state.style;
      mode.textContent =
        state.replace === undefined ? `Add ${kind}` : `Replace “${state.replace}”`;
      name.readOnly = state.replace !== undefined;
      commit.textContent =
        state.replace === undefined ? `Add ${kind}` : `Replace ${kind}`;
      commit.disabled = state.busy || !selected || Boolean(error);
      cancel.hidden = state.replace === undefined && !selected;
      cancel.textContent = state.replace === undefined ? 'Clear selection' : 'Cancel replacement';
      hint.textContent =
        error ??
        (state.busy
          ? `Importing ${selected}…`
          : selected
            ? `${selected}${state.selected ? ` · ${bytesText(state.selected.size)}` : ''} · Selected; click ${commit.textContent} to apply.`
            : kind === 'font'
              ? 'Choose a bundled font or a TTF/OTF file.'
              : kind === 'image'
                ? 'Choose an opaque PNG/JPEG. Both raster backends use u/v. BALL generates spherical coordinates automatically.'
                : kind === 'mesh'
                  ? 'Choose OBJ or STL. Source units/origin are preserved; use DSL transforms to position/scale. OBJ normals/UVs preserved; MTL is not imported.'
                  : kind === 'audio' ? 'Choose a browser-decodable recording such as MP3 or WAV. Adding audio creates a track.'
                  : kind === 'shader' ? 'Choose a GLSL vertex or fragment shader, or a complete WGSL module.'
                  : 'Choose an HDR file. Adding it also makes it active.');
    }
    function invalidate() {
      if (kind === 'font' && state.busy)
        node('font-status').textContent = 'Font import canceled: selection changed';
      state.version++;
      state.busy = false;
      host.invalidate();
    }
    function reset(replace?: string) {
      invalidate();
      state.replace = replace;
      state.selected = undefined;
      state.style = '';
      file.value = '';
      if (bundled) bundled.value = '';
      const resources = host.snapshot().manifest.resources ?? {};
      let candidate = defaults[kind],
        index = 2;
      while (Object.hasOwn(resources, candidate)) candidate = `${defaults[kind]}-${index++}`;
      name.value = replace ?? candidate;
      update();
    }
    name.addEventListener('input', () => {
      invalidate();
      update();
    });
    file.addEventListener('change', () => {
      invalidate();
      state.selected = file.files?.[0];
      state.style = '';
      if (bundled) bundled.value = '';
      update();
    });
    bundled?.addEventListener('change', () => {
      invalidate();
      state.style = bundled.value;
      state.selected = undefined;
      file.value = '';
      update();
    });
    cancel.addEventListener('click', () => {
      reset();
      name.focus();
    });
    commit.addEventListener('click', () => {
      void (async () => {
        const target = state.replace ?? name.value.trim();
        const error = assetOperationError(host.snapshot().manifest, target, kind, state.replace);
        if (error) {
          host.error(error);
          return;
        }
        const selected = state.selected,
          style = state.style,
          replace = state.replace;
        if (!selected && !style) return;
        const token = ++state.version;
        const current = host.invalidate();
        state.busy = true;
        update();
        if (kind === 'font')
          node('font-status').textContent = `Loading ${selected?.name ?? style}…`;
        try {
          let bytes: Uint8Array;
          if (selected) {
            if (selected.size > 16 * 1024 * 1024) throw Error('Resource limit 16MiB');
            bytes = new Uint8Array(await selected.arrayBuffer());
          } else {
            const response = await fetch(bundledURL(`fonts/open-sans/${encodeURIComponent(style)}`));
            if (!response.ok) throw Error(`HTTP ${response.status}`);
            const length = Number(response.headers.get('content-length'));
            if (length > 16 * 1024 * 1024) throw Error('Font limit 16MiB');
            bytes = new Uint8Array(await response.arrayBuffer());
          }
          if (!current() || token !== state.version) return;
          if (bytes.length > 16 * 1024 * 1024) throw Error('Resource limit 16MiB');
          let resource: SceneResource = { kind, uri: dataURI(bytes) };
          if (kind === 'font') {
            const font = loadFont(bytes.buffer as ArrayBuffer);
            if (!font.ok) throw Error(font.diagnostics[0]?.message ?? 'Invalid font');
          } else if (kind === 'mesh') {
            const extension = selected?.name.split('.').at(-1)?.toLowerCase();
            if (extension !== 'obj' && extension !== 'stl')
              throw Error('Choose an OBJ or STL file');
            const decoded = parseMesh(bytes, extension);
            if (!decoded.ok)
              throw Error(`${decoded.diagnostics[0].code}: ${decoded.diagnostics[0].message}`);
            resource = { ...resource, format: extension };
          } else if (kind === 'image') await decodeTextureImage(bytes);
          else if (kind === 'audio') await decodeRecording(bytes);
          else if (kind === 'shader') decodeShaderSource(bytes);
          else {
            const env = await loadSceneEnvironment({
              version: 1,
              source: 'x',
              resources: Object.fromEntries([[target, resource]]),
              render: { environment: { resource: target } },
            });
            if (!env.ok) throw Error(env.diagnostics[0]?.message);
          }
          if (!current() || token !== state.version) return;
          const accepted = await host.commit(target, resource, replace);
          if (!accepted || token !== state.version || disposed) return;
          provenance.set(target, { uri: resource.uri, filename: selected?.name ?? style });
          reset();
          listKey = '';
          refresh();
          const message = `${replace === undefined ? 'Added' : 'Replaced'} ${target} · ${selected?.name ?? style}`;
          node('asset-status').textContent = message;
          if (kind === 'font')
            node('font-status').textContent = `Loaded ${selected?.name ?? style} as ${target}`;
        } catch (error) {
          if (current() && token === state.version) {
            const message = `${selected?.name ?? style}: ${error instanceof Error ? error.message : String(error)}`;
            host.error(message);
            if (kind === 'font') node('font-status').textContent = message;
          }
        } finally {
          if (token === state.version) {
            if (
              kind === 'font' &&
              !current() &&
              node('font-status').textContent === `Loading ${selected?.name ?? style}…`
            )
              node('font-status').textContent = 'Font import canceled by a newer scene change';
            state.busy = false;
            update();
          }
        }
      })();
    });
    return { ...state, state, update, reset };
  });
  function refresh() {
    if (disposed) return;
    const snapshot = host.snapshot();
    for (const [name, entry] of provenance)
      if (
        !Object.hasOwn(snapshot.manifest.resources ?? {}, name) ||
        snapshot.manifest.resources?.[name]?.uri !== entry.uri
      )
        provenance.delete(name);
    if (documentID !== snapshot.document) {
      provenance.clear();
      documentID = snapshot.document;
      for (const form of forms) form.reset();
      listKey = '';
    }
    for (const form of forms) form.update();
    const usage = resourceUsage(snapshot.manifest, snapshot.source);
    const key = JSON.stringify([snapshot.manifest.resources, usage, snapshot.baseURL]);
    if (key === listKey) return;
    listKey = key;
    const generation = ++listVersion;
    for (const release of cleanup) release();
    cleanup.clear();
    for (const kind of kinds) {
      const list = node<HTMLUListElement>(`asset-${kind}-list`);
      list.replaceChildren();
      const resources = Object.entries(snapshot.manifest.resources ?? {}).filter(
        ([, r]) => r.kind === kind,
      );
      node(`asset-${kind}-count`).textContent = `(${resources.length})`;
      if (!resources.length) {
        const empty = document.createElement('li');
        empty.className = 'asset-empty';
        empty.textContent = `No ${plural(kind)} added.`;
        list.append(empty);
      }
      for (const [name, resource] of resources) {
        const row = document.createElement('li');
        row.className = 'asset-row';
        row.dataset.resource = name;
        const title = document.createElement('strong');
        title.textContent = name;
        const source = document.createElement('span');
        source.className = 'asset-origin';
        let origin = provenance.get(name)?.filename ?? 'Embedded resource';
        if (!resource.uri.startsWith('data:')) {
          try {
            origin = decodeURIComponent(
              new URL(resource.uri, snapshot.baseURL).pathname.split('/').at(-1) ??
                'External resource',
            );
          } catch {
            origin = 'External resource';
          }
        }
        source.textContent = origin;
        const reasons = usage.byName[name] ?? [];
        const detachable = kind === 'shader' || kind === 'audio';
        const used = document.createElement('p');
        used.className = 'asset-help';
        used.textContent = [
          ...(reasons.length
            ? [`Used by ${reasons.join(', ')}. ${detachable ? 'Removal clears the affected assignments.' : 'Edit or detach these references before removal.'}`]
            : []),
          ...(!usage.parsed
            ? ['Model usage unknown: source has errors. Remove only if you know it is not needed.']
            : reasons.length
              ? []
              : ['Not referenced in this file.']),
        ].join(' ');
        const actions = document.createElement('div');
        actions.className = 'asset-actions';
        const replace = document.createElement('button');
        replace.type = 'button';
        replace.textContent = 'Replace';
        replace.setAttribute('aria-label', `Replace ${name}`);
        replace.onclick = () => {
          const form = forms.find((form) => form.kind === kind);
          form?.reset(name);
          form?.state.file.focus();
          form?.state.mode.scrollIntoView({ block: 'nearest' });
        };
        const remove = document.createElement('button');
        remove.type = 'button';
        const detach = detachable && reasons.length > 0;
        remove.textContent = detach ? 'Detach and remove' : 'Remove';
        remove.setAttribute('aria-label', `${remove.textContent} ${name}`);
        remove.disabled = !detachable && reasons.length > 0;
        remove.title = detach ? `Remove ${kind} and clear its assignments` : reasons.length
          ? `In use: ${reasons.join(', ')}. Edit or detach these references first.`
          : usage.parsed
            ? 'Remove resource'
            : 'Model usage unknown; remove only if not needed.';
        remove.onclick = () => {
          void host.remove(name);
        };
        actions.append(replace, remove);
        const reference = document.createElement('textarea');
        reference.className = 'asset-reference';
        reference.readOnly = true;
        reference.rows = 2;
        reference.value = assetReference(name, kind);
        reference.setAttribute('aria-label', `Reference for ${name}`);
        reference.spellcheck = false;
        const copy = document.createElement('button');
        copy.type = 'button';
        copy.textContent = 'Copy reference';
        copy.setAttribute('aria-label', `Copy reference for ${name}`);
        const copyStatus = document.createElement('span');
        copyStatus.className = 'asset-help';
        copyStatus.setAttribute('role', 'status');
        const referenceBox = document.createElement('div');
        referenceBox.hidden = true;
        referenceBox.append(reference, copyStatus);
        actions.append(copy);
        copy.onclick = () => {
          referenceBox.hidden = false;
          void (async () => {
            try {
              await navigator.clipboard.writeText(reference.value);
              if (row.isConnected) copyStatus.textContent = 'Reference copied';
            } catch {
              if (row.isConnected) {
                reference.focus();
                reference.select();
                copyStatus.textContent =
                  'Clipboard unavailable. Select the reference and copy it manually.';
              }
            }
          })();
        };
        const details = document.createElement('details');
        const summary = document.createElement('summary');
        summary.textContent = 'Preview & file details';
        const preview = document.createElement('div');
        preview.className = 'asset-preview';
        details.append(summary, preview);
        let request = 0,
          face: FontFace | undefined;
        const release = () => {
          request++;
          if (face) {
            document.fonts.delete(face);
            face = undefined;
          }
          preview.replaceChildren();
          delete preview.dataset.ready;
        };
        cleanup.add(release);
        details.addEventListener('toggle', () => {
          if (!details.open) {
            release();
            return;
          }
          const token = ++request;
          const current = () =>
            !disposed && generation === listVersion && token === request && details.open;
          preview.textContent = 'Loading preview…';
          void (async () => {
            try {
              const loaded = await loadSceneResource(snapshot.manifest, name, {
                baseURL: snapshot.baseURL,
                load: fetchSceneResource,
              });
              if (!loaded.ok) throw Error(loaded.diagnostics[0]?.message);
              if (!current()) return;
              const bytes = loaded.value;
              if (kind === 'font') {
                const checked = loadFont(bytes.buffer as ArrayBuffer);
                if (!checked.ok) throw Error('Font cannot be previewed');
                const family = `SceneAssetPreview${++familyID}`;
                const font = new FontFace(family, Uint8Array.from(bytes).buffer);
                await font.load();
                if (!current()) return;
                face = font;
                document.fonts.add(font);
                const specimen = document.createElement('p');
                specimen.className = 'asset-specimen';
                specimen.style.fontFamily = `"${family}"`;
                specimen.textContent = 'Aa Bb Cc · 0123456789';
                preview.replaceChildren(specimen);
                const metadata = document.createElement('p');
                metadata.textContent = `Font · ${bytesText(bytes.length)}`;
                preview.append(metadata);
              } else if (kind === 'image') {
                const image = await decodeTextureImage(bytes);
                if (!current()) return;
                const original = document.createElement('canvas');
                original.width = image.width;
                original.height = image.height;
                try {
                  const ctx = original.getContext('2d');
                  if (!ctx) throw Error('Preview unavailable');
                  ctx.putImageData(
                    new ImageData(Uint8ClampedArray.from(image.data), image.width, image.height),
                    0,
                    0,
                  );
                  const canvas = document.createElement('canvas');
                  const scale = Math.min(1, 192 / image.width, 128 / image.height);
                  canvas.width = Math.max(1, Math.round(image.width * scale));
                  canvas.height = Math.max(1, Math.round(image.height * scale));
                  canvas.getContext('2d')?.drawImage(original, 0, 0, canvas.width, canvas.height);
                  canvas.setAttribute('role', 'img');
                  canvas.setAttribute('aria-label', `Preview of ${name}`);
                  const metadata = document.createElement('p');
                  metadata.textContent = `${image.width} × ${image.height} px · ${bytesText(bytes.length)}`;
                  preview.replaceChildren(canvas, metadata);
                } finally {
                  original.width = original.height = 0;
                }
              } else if (kind === 'audio') {
                const audio = await decodeRecording(bytes);
                if (!current()) return;
                preview.textContent = `${audio.duration.toFixed(2)} s · ${audio.numberOfChannels} channels · ${bytesText(bytes.length)}`;
              } else if (kind === 'shader') {
                const code = document.createElement('pre');
                const limit = 64 * 1024;
                code.textContent = new TextDecoder().decode(bytes.subarray(0, limit)) +
                  (bytes.length > limit ? '\n… Preview limited to 64 KiB.' : '');
                preview.replaceChildren(code);
              } else if (kind === 'mesh') {
                if (resource.format !== 'obj' && resource.format !== 'stl')
                  throw Error('Invalid mesh format');
                preview.replaceChildren(meshPreview(bytes, resource.format));
              } else {
                const env = await loadSceneEnvironment(
                  { ...snapshot.manifest, render: { environment: { resource: name } } },
                  { baseURL: snapshot.baseURL, load: fetchSceneResource },
                );
                if (!env.ok || !env.value) throw Error('HDR preview unavailable');
                if (!current()) return;
                preview.textContent = `HDR · ${env.value.width} × ${env.value.height} px · ${bytesText(bytes.length)}`;
              }
              if (current()) preview.dataset.ready = 'true';
            } catch (error) {
              if (current())
                preview.textContent = `Preview unavailable: ${error instanceof Error ? error.message : String(error)}`;
            }
          })();
        });
        row.append(title, source, used, actions, details, referenceBox);
        list.append(row);
      }
    }
  }
  return {
    refresh,
    dispose() {
      disposed = true;
      for (const release of cleanup) release();
      cleanup.clear();
      provenance.clear();
      for (const form of forms) form.state.version++;
    },
  };
}
