import type { SceneAudioTrack, SceneManifest } from '../../modeler-v2/src/scene/index.js';

const fields = [
  ['volume', 'Volume', 1],
  ['start', 'Start (s)', 0],
  ['offset', 'Offset (s)', 0],
  ['fadeIn', 'Fade in (s)', 0],
  ['fadeOut', 'Fade out (s)', 0],
] as const;

export function audioTracks(form: HTMLFormElement, apply: (tracks: SceneAudioTrack[]) => void) {
  const list = form.querySelector<HTMLElement>('#audio-tracks')!;
  const addButton = form.querySelector<HTMLButtonElement>('#add-audio-track')!;
  let names: string[] = [];
  let previous = '';

  function add(track: SceneAudioTrack) {
    const row = document.createElement('fieldset');
    const legend = document.createElement('legend');
    row.append(legend);
    function field(name: string, text: string, control: HTMLSelectElement | HTMLInputElement) {
      const label = document.createElement('label');
      control.name = name;
      label.append(text, control);
      row.append(label);
    }
    const select = document.createElement('select');
    for (const name of names) select.add(new Option(name, name));
    select.value = track.resource;
    field('resource', 'Recording', select);
    for (const [name, text, initial] of fields) {
      const input = document.createElement('input');
      input.type = 'number';
      input.step = 'any';
      input.required = true;
      input.min = '0';
      if (name === 'volume') input.max = '1';
      input.value = String(track[name] ?? initial);
      field(name, text, input);
    }
    const loop = document.createElement('input');
    loop.type = 'checkbox';
    loop.checked = track.loop ?? false;
    field('loop', 'Loop', loop);
    const detach = document.createElement('button');
    detach.type = 'button';
    detach.textContent = 'Detach track';
    detach.onclick = () => {
      row.remove();
      renumber();
    };
    row.append(detach);
    list.append(row);
    legend.textContent = 'Track ' + list.childElementCount;
    return select;
  }

  function renumber() {
    list.querySelectorAll('legend').forEach((el, i) => {
      el.textContent = 'Track ' + (i + 1);
    });
  }

  addButton.onclick = () => {
    if (names[0]) add({ resource: names[0] }).focus();
  };
  form.onsubmit = (event) => {
    event.preventDefault();
    apply(
      Array.from(list.querySelectorAll('fieldset'), (row) => {
        const resource = row.querySelector('select')!.value;
        const loop = row.querySelector<HTMLInputElement>('[name=loop]')!.checked;
        const values: Partial<Record<(typeof fields)[number][0], number>> = {};
        for (const [name, , initial] of fields) {
          const value = row.querySelector<HTMLInputElement>('[name=' + name + ']')!.valueAsNumber;
          if (value !== initial) values[name] = value;
        }
        return { resource, ...values, ...(loop ? { loop } : {}) };
      }),
    );
  };

  return (manifest: SceneManifest, documentID: number) => {
    names = Object.keys(manifest.resources ?? {}).filter(
      (name) => manifest.resources?.[name]?.kind === 'audio',
    );
    const key = JSON.stringify([documentID, names, manifest.audio]);
    if (key === previous) return;
    previous = key;
    form.hidden = names.length === 0;
    list.replaceChildren();
    manifest.audio?.tracks.forEach(add);
  };
}
