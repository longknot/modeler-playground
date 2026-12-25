import { experiences, editorURL, launchURL, type Experience, type Viewpoint } from './entries';

const template = document.querySelector<HTMLTemplateElement>('#experience')!;
const main = document.querySelector('main')!;

function feature(entry: Experience) {
  const panel = template.content.cloneNode(true) as DocumentFragment;
  panel.querySelector('article')!.id = entry.slug;
  panel.querySelector('.eyebrow')!.textContent = entry.subtitle ?? 'Interactive walkthrough';
  const hero = panel.querySelector<HTMLImageElement>('.hero')!;
  const launch = panel.querySelector<HTMLAnchorElement>('.launch')!;
  const views = panel.querySelector('.views')!;
  panel.querySelector('h2')!.textContent = entry.title;
  panel.querySelector('p')!.textContent = entry.description;
  panel.querySelector<HTMLAnchorElement>('.edit')!.href = editorURL(entry);
  const show = (view: Viewpoint) => {
    hero.src = view.image;
    hero.alt = entry.title + ' · ' + view.preset;
    launch.href = launchURL(entry, view);
  };
  for (const view of entry.views) {
    const label = document.createElement('label');
    const input = document.createElement('input');
    input.type = 'radio';
    input.name = entry.slug;
    input.value = view.preset;
    input.checked = view === entry.views[0];
    input.addEventListener('change', () => show(view));
    const thumbnail = document.createElement('img');
    thumbnail.src = view.image;
    thumbnail.alt = '';
    label.append(input, thumbnail, view.preset);
    views.append(label);
  }
  show(entry.views[0]);
  return panel;
}
const collection = document.querySelector('#collection')!;
for (const entry of experiences) {
  const link = document.createElement('a');
  link.href = '#' + entry.slug;
  link.textContent = entry.title;
  collection.append(link);
  main.append(feature(entry));
}
const observer = new IntersectionObserver(
  (changes) => {
    for (const change of changes) {
      if (change.isIntersecting) {
        for (const link of collection.querySelectorAll('a')) {
          if (link.hash === '#' + change.target.id) link.setAttribute('aria-current', 'location');
          else link.removeAttribute('aria-current');
        }
      }
    }
  },
  { rootMargin: '-40% 0px -40% 0px' },
);
for (const panel of main.querySelectorAll('article')) observer.observe(panel);
