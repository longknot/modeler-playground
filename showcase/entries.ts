export interface Viewpoint {
  readonly preset: string;
  readonly image: string;
  readonly time?: number;
}
export interface Experience {
  readonly kind?: 'animation' | 'walkthrough';
  readonly subtitle?: string;
  readonly slug: string;
  readonly title: string;
  readonly description: string;
  readonly sample: string;
  readonly views: readonly [Viewpoint, ...Viewpoint[]];
}

export const halcyon: Experience = {
  slug: 'halcyon',
  title: 'Halcyon',
  description: 'Explore the observation deck of an orbital station drifting above a ringed planet.',
  sample: 'sci-fi/halcyon.scene.json',
  views: [
    { preset: 'Promenade', image: './previews/promenade.webp' },
    { preset: 'Observatory', image: './previews/observatory.webp' },
    { preset: 'Transit', image: './previews/transit.webp' },
  ],
};
export const vingslag: Experience = {
  slug: 'vingslag',
  title: 'Vingslag',
  kind: 'animation',
  subtitle: 'Flight by the Field Oak',
  description:
    'Follow a clockwork dragonfly from a swaying daisy across the lily pond. Slow the flight to see the wings at work.',
  sample: 'mechanical/vingslag-flight.scene.json',
  views: [
    { preset: 'Cinematic', image: './previews/vingslag-cinematic.webp', time: 0 },
    { preset: 'Chase', image: './previews/vingslag-chase.webp', time: 5.5 },
    { preset: 'Macro', image: './previews/vingslag-macro.webp', time: 9 },
  ],
};
export const vesper: Experience = {
  slug: 'vesper',
  title: 'Vesper IX',
  kind: 'animation',
  subtitle: 'Transformation studio',
  description:
    'Turn a supercar into a robot, one joint at a time. Choose a finish or strip away the bodywork to inspect the linkages.',
  sample: 'mechanical/vesper-soft.scene.json',
  views: [
    { preset: 'Hero', image: './previews/vesper-hero.webp', time: 0 },
    { preset: 'Profile', image: './previews/vesper-profile.webp', time: 7 },
    { preset: 'Rig', image: './previews/vesper-rig.webp', time: 10 },
  ],
};
export const experiences: readonly Experience[] = [halcyon, vingslag, vesper];

export function selectView(entry: Experience, preset: string | null): Viewpoint {
  return entry.views.find((v) => v.preset === preset) ?? entry.views[0];
}
export function launchURL(entry: Experience, view: Viewpoint): string {
  return './' + entry.slug + '/?view=' + encodeURIComponent(view.preset);
}
export function editorURL(entry: Experience, fromExperience = false): string {
  return (fromExperience ? '../../' : '../') + '?sample=' + entry.sample;
}
