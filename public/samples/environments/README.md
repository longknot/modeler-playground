# Environment mapping demos

Choose these entries in the sample selector, or use `?sample=` with a manifest
path below. Each manifest loads its relative DSL source and HDR panorama, then
defaults to Ray tracing, preserving WebGPU if it is already selected. The editor
displays the DSL for normal editing/compilation. Add `backend=webgpu` to a direct
link to start in WebGPU raster mode.

| Demo | Manifest path | What to look for |
| --- | --- | --- |
| Studio metals | `environments/01-studio-metals.scene.json` | Warm/cool softboxes reflected sharply in chrome, more broadly in glossy gold and rough silver |
| Daylight diffuse | `environments/02-daylight-diffuse.scene.json` | Matte coloured spheres lit by warm sunlight and cool sky, with soft contact shadows |
| Glass gallery | `environments/03-glass-gallery.scene.json` | Clear and tinted glass bend the studio panorama; the opaque copper sphere gives a comparison |

Environment **Intensity** and **Rotation °** live in the ray-tracing controls.
Rotation moves the panorama, illumination and reflections together. Intensity 0
makes these scenes black: they contain no LIGHTs or emissive materials, and the
wrapper does not inject preview lights when an environment map is active.

Existing quality settings are retained. For glass, choose 6–8 Interactions; for a
cleaner image use 128–256 Samples. Click the selected Editor or Gallery button again for more preview space. PNG
exports use the current environment controls: tracing uses the accepted preview
resolution, while raster keeps its existing 1024×1024 PNG export.
Opening a regular `.mdg` sample/file clears the environment; switching renderer
or editing/compiling this source retains it. The **WebGPU** renderer supports
approximate environment backgrounds, diffuse lighting, rough reflections and glass.
It has no scene shadows, object-to-object reflections or physically thick glass.
**Ray tracing** retains traced visibility. Both modes share Intensity/Rotation;
the disclosure reads Environment controls in raster mode and hides tracer-only
settings. WebGL2 still reports unsupported materials for these scenes. Switching
modes retains the map/settings.

## Asset origin and reproduction

`studio.hdr` and `daylight.hdr` are original synthetic 128×64 equirectangular
Radiance RGBE panoramas authored for these demos. Studio combines broad warm/cool
softboxes, ceiling light and coloured backdrop panels. Daylight combines sky,
ground, horizon and a broad warm sun. They use deterministic analytic functions,
no random inputs, photographs, downloaded assets or external dependencies.

Regenerate both byte-for-byte from `modeler-v2/`:

```sh
node --import tsx scripts/generate-environment-demos.ts
```

The panoramas deliberately use broad features: the current path tracer samples
surface scattering rather than importance-sampling the environment. Fine bright
features would need more samples. Scene geometry consists of three analytic BALLs
and two ground triangles per demo, with fixed cameras and surface-v1 materials.
