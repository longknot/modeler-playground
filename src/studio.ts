import type { ShadowOptions } from '@modeler/render';
import type { SceneManifest } from '@modeler/scene';

export function rasterShadows(manifest: SceneManifest, technology: string, override: boolean) {
  if (technology === 'pathtracer' || override) return undefined;
  return manifest.render?.shadows || undefined;
}
export function withShadows(
  manifest: SceneManifest,
  shadows: false | ShadowOptions,
): SceneManifest {
  return { ...manifest, render: { ...manifest.render, shadows } };
}

export function shadowControls(commit: (value: ShadowOptions | false) => void) {
  const field = <T extends HTMLElement>(id: string) => document.getElementById('shadow-' + id) as T;
  const panel = field<HTMLDivElement>('controls');
  const mode = field<HTMLSelectElement>('mode');
  const strength = field<HTMLInputElement>('strength');
  const softness = field<HTMLInputElement>('softness');
  const resolution = field<HTMLSelectElement>('resolution');
  const ground = field<HTMLInputElement>('ground');
  const casters = field<HTMLSelectElement>('casters');
  const toggle = field<HTMLButtonElement>('summary');
  const label = field<HTMLElement>('label');
  const help = field<HTMLElement>('help');
  const fields = field<HTMLFieldSetElement>('fields');
  const explanation = field<HTMLElement>('override');
  let profile: ShadowOptions = {};
  function show(open: boolean) {
    toggle.setAttribute('aria-expanded', String(open));
    panel.hidden = !open;
  }
  toggle.addEventListener('click', () => show(panel.hidden));
  panel.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') {
      show(false);
      toggle.focus();
    }
  });
  function update() {
    const off = mode.value === 'off';
    const contact = mode.value === 'contact';
    label.textContent = 'Shadows · ' + mode.selectedOptions[0]?.textContent;
    toggle.title = label.textContent;
    toggle.setAttribute('aria-label', label.textContent);
    for (const input of [strength, softness, resolution]) input.disabled = off;
    for (const input of [ground, casters]) input.disabled = !contact;
    help.textContent = off
      ? 'Choose Contact for a horizontal floor or PCSS for shadows between objects.'
      : contact
        ? 'Set Ground Y to the height of an existing floor. Choose Moving parts to exclude geometry on bone zero.'
        : 'PCSS uses each light’s position and radius. Larger maps need more GPU memory.';
  }
  function load(value: ShadowOptions | false | undefined) {
    profile = value || {};
    mode.value = value ? (value.mode ?? 'contact') : 'off';
    strength.value = String(profile.strength ?? 0.8);
    softness.value = String(profile.softness ?? 0.6);
    ground.value = String(profile.ground ?? 0);
    resolution.value = String(profile.resolution ?? 512);
    casters.value = profile.casters ?? 'all';
    update();
  }
  panel.addEventListener('change', () => {
    for (const input of [strength, softness, ground]) {
      if (!input.checkValidity() || !Number.isFinite(Math.fround(input.valueAsNumber))) {
        input.reportValidity();
        input.value = String(
          input === ground
            ? (profile.ground ?? 0)
            : input === strength
              ? (profile.strength ?? 0.8)
              : (profile.softness ?? 0.6),
        );
        return;
      }
    }
    update();
    if (mode.value === 'off') {
      commit(false);
      return;
    }
    profile = {
      ...profile,
      mode: mode.value === 'contact' ? 'contact' : 'pcss',
      strength: strength.valueAsNumber,
      softness: softness.valueAsNumber,
      ground: ground.valueAsNumber,
      casters: casters.value === 'moving' ? 'moving' : 'all',
      resolution: Number(resolution.value) as NonNullable<ShadowOptions['resolution']>,
    };
    commit(profile);
  });
  return {
    load,
    setBusy(busy: boolean) {
      fields.disabled = busy || !explanation.hidden;
    },
    display(technology: string, override: boolean) {
      toggle.hidden = technology === 'pathtracer';
      if (toggle.hidden) show(false);
      explanation.hidden = !override;
      fields.disabled = override;
    },
  };
}
