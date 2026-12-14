export const ENVIRONMENT_DEMOS: Readonly<Record<string, string>> = {
  'environments/01-studio-metals.scene.json': 'Environment · Studio metals',
  'environments/02-daylight-diffuse.scene.json': 'Environment · Daylight diffuse',
  'environments/03-glass-gallery.scene.json': 'Environment · Glass gallery',
};

// Frozen feature-test registry. SPEC-0830; never generated during checks.
export const SAMPLES = [
  "primitives.mdg",
  "sphere.mdg",
  "ring.mdg",
  "breathing-ring.mdg",
  "solar-system.mdg",
  "rigid-motion.mdg",
  "bone-table-256.mdg",
  "extruded-text.mdg",
  "text-cutout-circle.mdg",
  "two-rail-text.mdg",
  "continuation-track.mdg",
  "color-tints.mdg",
  "legacy/tendrils.mdg",
  "legacy/knots.mdg",
  "experimental/flower.mdg",
  "biology/01-dna-double-helix.mdg",
  "architecture/01-spiral-terrace-tower.mdg",
  "pathtracer/trace-balls.mdg",
  "pathtracer/trace-emission.mdg",
  "pathtracer/trace-glass.mdg",
  "pathtracer/trace-glossiness.mdg",
  "pathtracer/trace-materials.mdg",
  "pathtracer/trace-metallic-tendrils.mdg",
  "pathtracer/trace-mirror-spheres-64.mdg",
  "pathtracer/trace-mirror-targets.mdg",
  "pathtracer/trace-normal-maps.mdg",
  "pathtracer/trace-shadows.mdg",
  "pathtracer/trace-tendrils-mirrors.mdg",
  "environments/01-studio-metals.scene.json",
  "environments/02-daylight-diffuse.scene.json",
  "environments/03-glass-gallery.scene.json",
  "textures/material-quads.scene.json",
  "textures/uv-ribbon.scene.json",
  "meshes/imported-meshes.scene.json"
] as const;

/** Historical flat trace IDs remain stable in selector/query URLs. */
export function sampleSourcePath(sample: string): string {
  return sample.startsWith('trace-') ? `pathtracer/${sample}` : sample;
}
