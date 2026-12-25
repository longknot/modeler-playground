## A webapp that demonstrates the usage of modeler.js on a web page.

Lightweight Vite + vanilla TypeScript sample. It uses the public
`createModeler` API from `spec/0100-public-api.md` and includes a source editor,
compile diagnostics, parameter/preset controls when declared, and STL/PNG export.

### Run

Use Node.js 24 (the version selected by `.nvmrc` and CI). Keep the two repositories as siblings with these
checkout names; the playground uses the library source and verification tooling.

```sh
git clone https://github.com/longknot/modeler.git modeler-v2
git clone https://github.com/longknot/modeler-playground.git modeler-playground
cd modeler-v2
npm ci
cd ../modeler-playground
npm ci
npm run dev
```

Open the printed URL (default `http://localhost:5174`).

The **Gallery** opens by default with thumbnail cards for the bundled models,
while keeping the live preview visible. Search names, descriptions and tags,
or select a category chip. Swipe, use the mouse wheel or press the chevrons
to browse categories. With a chip focused, use the arrow keys to select a
category. **All** keeps your search text and **Clear search** keeps the category. Open a card
to load it, then choose **Editor** to edit the source. Browsing and switching panes
preserve the current source, undo history, playback and rendering controls.
Click the selected **Editor** or **Gallery** button again to hide its pane and
give Preview the whole workspace. Both buttons are unselected in this state;
click either to show its pane. Every reload returns to Gallery, including direct
sample links.

**Shadows** in the Preview pane applies to WebGPU and WebGL2 raster rendering.
Choose **Contact** for an existing horizontal floor and set **Ground Y** in
world coordinates. **PCSS** uses the position and radius of direct lights
for shadows between surfaces, including self-shadowing. Larger map sizes
improve fine detail at the cost of GPU memory and rendering time. Scene
shader overrides and ray tracing use their own lighting.

**Vesper IX — Soft Shadows** uses Contact with moving parts and fixed map
bounds. Changes to the controls are saved with the scene and survive editing
and PNG export. A standalone MDG carries geometry and animation only.

The gallery reads titles, descriptions, tags and preview URLs from
`public/samples/gallery.json`. All cards are searchable immediately. The grid
loads 192×192 WebP previews within 200 pixels of its visible area. The startup
preview and opening a card load their own scene manifests. Each portable
manifest still includes its original rendered PNG. Missing previews keep the
card usable and **Retry library** reloads the catalog.

Run `npm run gallery:index` to rebuild the index and WebPs from existing PNGs
without rendering models or changing scene files. The generator checks PNG
and WebP hashes, reuses unchanged derivatives, and removes obsolete hashed files
from `public/samples/thumbnails/`. Ship this directory with the catalog and
provenance. A changed image gets a new URL. After editing a model, regenerate
its rendered preview first.

Regenerate thumbnails explicitly with `npm run gallery:generate` (Node.js 24 and
the native browser harness described below). It builds first, renders every sample
at time zero and builds the updated assets. Ray-traced previews use 128 pixels,
8 samples and 3 interactions. `gallery-provenance.json` records source/dependency
hashes and settings; webapp conformance checks flag stale or missing assets. A gallery-only UI
change does not require regeneration.

The Editor/Gallery toggle buttons also work with Enter and Space on narrow and
short screens. Hiding panes preserves the source, selection, undo history,
diagnostics, current model and playback.

Click **Assets** to manage named fonts, images, OBJ/STL meshes, HDR environment maps, audio and raster shaders.
The Assets, Editor and Gallery buttons select one workspace pane; clicking the
selected button hides it. Assets includes a resource inventory and read-only manifest
preview. Imports use the resource name consumed by the model (usually local-font
for fonts); select a source, then explicitly Add or Replace it.

**Save scene** in the Assets header or top-right menu downloads one portable .scene.json containing
current MDG source and embedded resources. Open that JSON through the document picker
to restore fonts and environment settings. This downloads a local file; it does not
write to the bundled repository. Existing metadata, presets and thumbnail are retained.

**Scene audio** starts muted. Try **The Lost City of Atlantis**, press **Play**
and select the speaker beside the timeline. Enabling audio loads the recordings
and starts them at the current scene time. Pausing, seeking and editing
parameters keep sound aligned with the animation. Hiding the tab silences it.

In **Assets → Audio**, choose a browser-supported file such as MP3 or WAV,
then click **Add audio**. Each recording gets a track. **Add track** lets you
reuse a recording. **Start** sets when it plays in the scene and **Offset**
skips into the recording. Set volume from 0 to 1 and fade times in seconds.
Looping repeats until the scene ends. Click **Apply tracks** before saving.
Audio edits mute playback until you enable it again. A scene needs a positive
MDG `duration` for playback. **Save scene** embeds the audio along with the
other resources, subject to the 16 MiB per-resource and 64 MiB JSON limits.

Ray-tracing controls remain a native disclosure, collapsed on reload.
Ray tracing defaults to **128 samples** at **Canvas · 1×** resolution. Expand the
disclosure to adjust them. The ray-tracing panel appears only while
Ray tracing is selected. With an environment map, either raster renderer reuses the same
disclosure as **Environment controls** and hides tracer-only quality fields.

Environment mapping demos are available at the end of the sample selector:
**Environment · Studio metals**, **Environment · Daylight diffuse**, and
**Environment · Glass gallery**. They load bundled HDR panoramas through scene
manifests. They retain the selected renderer. Automatic startup prefers WebGPU
and falls back to WebGL2 with the same panorama.
Use **Intensity** and **Rotation °** in the
environment controls to explore the lighting. Intensity 0 removes all illumination
in these examples. For glass, 6–8 Interactions and 128+ Samples give cleaner paths.
Existing quality settings are retained. See [demo details and asset origin](public/samples/environments/README.md).

Direct links use, for example,
`?sample=environments/01-studio-metals.scene.json`. Opening a plain `.mdg` sample
or file clears the map; source edits, quality changes and renderer switching retain
the active map. Choose **WebGPU** or **WebGL2** for raster lighting or **Ray tracing**
for traced visibility. Direct raster links add `backend=webgpu`, for example
`?backend=webgpu&sample=environments/01-studio-metals.scene.json`.
Raster uses approximate diffuse illumination, rough environment reflections
and single-interface glass. Enable **Shadows** for contact or direct-light
shadows. Reflections of other objects require ray tracing. Use `backend=webgl2`
to open a scene directly in WebGL2.

`npm run build` type-checks and produces a static build in `dist/`.


### Showcase

Run `npm run dev` and open [Showcase](http://localhost:5174/showcase/) or
follow **Showcase** in the gallery. The editor stays at the site root.
The showcase uses still images until you launch an experience. Each entry
has its own HTML document, so refresh and direct links work on static hosting.

[Halcyon](http://localhost:5174/showcase/halcyon/) shares its scene manifest,
MDG and textures with the Sci-Fi gallery sample. Select a starting view on the
showcase page, or link directly to `showcase/halcyon/?view=Observatory`.
Arrows or WASD walk and turn, Q/E strafe, Shift runs and dragging looks around.
On touch screens, hold an arrow and drag the scene. H toggles the HUD and R
or **Reset** returns to the selected view. The walkthrough provides WebGL2
reflections, lighting effects, collision handling and the map. **Open in
playground** opens the editable scene at its default camera.

The two silent animation players use the same HDR maps, models and textures as
the gallery. Both open paused at the selected preview frame. Use the timeline
or chapter buttons to inspect a pose, change cameras at that time, or choose
¼×, ½× or normal playback. Outside controls, Space plays or pauses and the
left and right arrows step one frame. H hides or restores the interface and R
resets the launch view.

- [Vingslag](http://localhost:5174/showcase/vingslag/) follows the dragonfly in
  Cinematic, Chase and Macro views. Adjust mist, defocus and sunlight. The lens
  uses the 24 fps LOOK track for focus and the four authored shot boundaries.
- [Vesper IX](http://localhost:5174/showcase/vesper/) offers Hero, Profile and
  Rig views. Drag to orbit. Choose a paint swatch and Hangar, Showroom or Night
  lighting. The display shader recolors the red range, including livery accents.
  The original materials and textures stay intact.

To add an experience, register its gallery sample, slug and preset previews in
`showcase/entries.ts`, place the previews in `public/showcase/previews/` and
create `showcase/<slug>/index.html` with its own entry script. Vite builds the
registered documents together. Use document-relative URLs throughout. The
Pages smoke test checks preview selection, launch, refresh, controls and editor
links under both supported mounts. The library revision used by Pages must
include live camera controls and WebGL2 effects (SPEC-1070 through SPEC-1090).

### GitHub CI and Pages

Publish the coordinated library changes first, including its specs, ownership
registry and verification tools. Commit the playground source, public assets,
lockfile and workflow to `longknot/modeler-playground`; leave `dist/` and
`node_modules/` ignored. The repository checkout names above are intentional.

The browser-bearing validation job pins `ubuntu-24.04`, which is supported by
the locked Playwright 1.60.0 version. Keep this explicit runner label when
updating the workflow: the moving `ubuntu-latest` alias can advance to an OS that
the locked browser installer does not support. Node.js remains version 24.

The workflow checks pull requests and main pushes by installing both lockfiles,
running `npm run check` in each repository, and running library
`npm run traceability:workspace`. It then builds the Pages site and runs
`npm run test:pages` using explicitly selected software rendering. The same build
is served at both `/` and `/modeler-playground/` by that smoke command. This smoke
checks deployed paths and loading, not native GPU conformance. Existing native
browser suites keep their separate opt-in gates.

The library defaults to its `main` branch. For repeatable builds, set the
playground's **Settings → Secrets and variables → Actions → Variables** repository
variable `MODELER_REF` to a matching library commit SHA or release tag. The default
workflow assumes the library repository is public.

After pushing, enable **Settings → Pages → Build and deployment → Source → GitHub
Actions**. Successful main pushes or manual workflow runs on main deploy to the
custom domain configured in Pages settings, or the default project URL:

https://longknot.github.io/modeler-playground/

The build uses relative JavaScript, CSS and bundled-resource URLs. The same build
works at a custom domain's `/` and at `/modeler-playground/`; no hostname or
repository prefix is baked into the output. `GITHUB_PAGES` no longer switches the
base path, and no per-domain build variable or CNAME file is needed for this Actions
workflow. Configure the custom domain and DNS in GitHub/DNS settings.

The Pages workflow also copies the checked library's UMD bundle and source map
into `dist/lib/` after the site build and before smoke verification/upload.
On the custom domain, the standalone endpoint is
`https://modeler.longknot.com/lib/modeler.umd.js`; project hosting uses
`/modeler-playground/lib/modeler.umd.js`. Load it as a classic script:

```html
<script src="https://modeler.longknot.com/lib/modeler.umd.js"></script>
<script>
  const view = Modeler.createModeler({ element: document.querySelector('canvas') });
  // Use view.compile(source); call view.dispose() when finished.
</script>
```

Supply a canvas element before this example. The endpoint is mutable: each
playground deployment includes the library revision selected by `MODELER_REF`
(or library main). The `.cjs.map` filename is preserved for the bundle's existing
source-map reference. The smoke checks the bundle/map over HTTP and uses an
isolated page to compile/render a minimal model through WebGL2 at both mounts.
This software test does not establish cross-origin/CSP compatibility in other
hosts; test the deployed URL in the intended consuming application separately.

After changing the workflow, push it to main and start a new run on main. Re-running
an older failed run retains that run's original commit and workflow definition.

Pull requests and manual runs on other branches validate without deploying.
Only the deployment job receives Pages write permissions. A library-only push
does not trigger the playground workflow; run it manually or push a playground
change after updating the library revision.

To build, validate both production mounts and preview locally, from `modeler-playground`:

```sh
(cd ../modeler-v2 && npm run build)
npm run build
mkdir -p dist/lib
cp ../modeler-v2/dist/modeler.umd.cjs dist/lib/modeler.umd.js
cp ../modeler-v2/dist/modeler.umd.cjs.map dist/lib/modeler.umd.cjs.map
MODELER_BROWSER=swiftshader npm run test:pages
npm run preview
```

Open the printed preview URL at `/`. For a query-selected model, try
`/?sample=meshes/imported-meshes.scene.json`. To restrict smoke validation to one
mount, use `npm run test:pages -- /` or
`npm run test:pages -- /modeler-playground/`. Both mounts use the same dist files.
The smoke command needs a Playwright Chromium installation; install it with
`npx playwright install chromium` (Linux CI uses `--with-deps`). Native testing
can instead use the existing default browser harness. `npm run dev` and ordinary
`npm run build` keep root hosting at `/`.

### Status

The app imports the library and its public renderer entry through `@modeler`
and `@modeler/render` Vite aliases. TypeScript checks against the actual library
types. The raster preview fills the available pane at the device pixel ratio.
Resizing updates the camera projection without recompiling the scene.
Raster PNG exports and gallery thumbnails retain their square framing at
1024 × 1024 and 192 × 192 respectively.

The playground tries **WebGPU** raster first. For raster scenes with or without HDR, it switches
to **WebGL2** on a fresh canvas if startup fails or takes over ten seconds.
The Preview selector and status show the renderer that started. Use the
selector or open `?backend=webgpu` or `?backend=webgl2` to require one.
An explicit choice, custom shader error, invalid map or later device loss
does not trigger automatic fallback. Switching keeps source and parameters,
pauses playback and recompiles at time zero. Compilation and exports remain
disabled until initialization finishes.

Both built-in raster previews show textured and untextured materials with approximate
studio lighting or HDR lighting. Use Ray tracing for reflections
of objects in the scene.

Scenes with assigned shaders use them automatically when opened from the
gallery or a local file. Open files from sources you trust. To switch to built-in
shading, clear **Use scene shaders** beside the Preview renderer selector.
The checkbox appears only for scenes with shader assignments. Your choice
persists across edits and backend switches until you reopen the scene or
remove the last assignment.

To add custom lighting or animated effects, open **Assets → Shaders** and
add named UTF-8 files. Assign a GLSL ES 300 vertex and fragment pair for
WebGL2, a complete WGSL module for WebGPU, or both. Click **Apply assignments**
to preview the first assigned group. **Save scene** embeds the files and assignments.

The preview uses the root `render.shaders` assignments. Switching backend
selects the matching variant and restarts playback. Unassigned backends,
ray tracing, material images and environment maps use built-in shading.
Clear the checkbox to recover from a shader compiler error.

For animation use `uniform float uTime;` in GLSL or `state.time` in Modeler's
default WGSL layout. Both follow playback in seconds. See the [library shader
example](https://github.com/longknot/modeler/blob/main/README.md#animated-scene-shaders) for the manifest format.

Compile with the toolbar button or Ctrl/⌘ + Enter. Editing source marks the
preview as the last successful render and disables exports until compilation
succeeds. Failed compilation retains that labelled preview and shows coded
diagnostics. Status stays visible in the workspace footer. Source and Preview
stack on small screens; short landscape screens scroll with a sticky status.

The Preview pane includes a deterministic timeline: Play/Pause, a seek slider,
and a time readout. The `animation.mdg` sample demonstrates repeat expressions,
iterator clauses (`:` attach and `*` iterate), per-track constant `fps`, and
nested keyframe tracks.

### CPU conformance and traceability

Install dependencies in both this checkout and sibling `../modeler-v2`.
`npm run check` builds the wrapper, typechecks its conformance tests, validates
owned requirements and runs tracer-adapter and CPU tests of controls, portable documents, gallery,
bundled assets and actual shipped samples. Engine behavior remains covered by
isolated library fixtures; sample acceptance belongs here. Under SPEC-0830,
artwork names, rule structure and category counts are editable content. Live
checks enumerate `src/sample-library.ts`, validate source/dependency provenance,
rendered thumbnails and resources, and compile every current entry. After editing
samples, regenerate their gallery assets with `npm run gallery:generate`. For
selected entries, run `npm run build`, then `node scripts/generate-gallery.mjs <sample>`,
then `npm run build` again. Removing entries also requires updating the registry, catalog and
provenance; unused files are not treated as selectable samples.

Feature tests use frozen inputs in `test/fixtures/`; library regressions live in
`../modeler-v2/test/fixtures/`. Do not refresh fixtures just because gallery art
changes. `npm run test:browser -- --test-name-pattern=...` builds production
application code with the fixture catalog/assets into `test-dist/`, then runs
native feature checks. Production `npm run build`, gallery generation and Pages
checks still use the live gallery and `dist/`.

`npm run traceability` validates `.test.ts` and `.test.mjs` evidence against the
shared library specification registry and writes `test/TRACEABILITY.md`.
`../modeler-v2/spec/test-ownership.json` explicitly assigns wrapper requirement
IDs; unknown tags and missing owned Implemented/Verified evidence fail. Shared
IDs can have supplemental tests here without substituting for library evidence.
From the library, `npm run traceability:workspace` audits both owners and writes
a distinct combined report. Both projects must be present for that audit.

Native conformance tests retain their existing environment flags. Default CPU
checks report those cases as skipped, not as browser verification. Run
`npm test` for CPU conformance plus the existing native browser regression suite.

### Browser regression checks

```sh
npm test
# Optional software profile: npx playwright install chromium
# MODELER_BROWSER=swiftshader npm test
```

`npm test` first runs `npm run check`, then starts a local preview and runs browser regression tests
covering viewport sizes, DPR 1/2, resize, edited/failed/recovered states,
playback/timeline seeking, exported STL/PNG contents, sample/file loading,
keyboard focus, ring-surface opacity in the canvas and PNG, the primitives camera
orbit, and WebGL2 unavailability. Added WebGPU checks render sphere/ring/
primitives, verify filled opaque surfaces and PNG/STL export, play and seek,
preserve source on switching, and handle unavailable/delayed initialization.
`REQUIRE_WEBGPU=1 npm test` requires a real adapter (otherwise the rendering
case explicitly skips if unavailable). The tendrils case runs both backends,
checks seeded STL equality, PNG opacity/framing, and camera playback/seek.
The breathing-ring case verifies changing vertex data with stable triangle
count, a deterministic full-cycle return, and visible playback on both backends.
The tests default to Windows Chrome with verified native NVIDIA hardware.
See Automated browser rendering below for prerequisites and explicit software mode.

### View controls

Drag the preview to rotate in the current camera’s local axes. Both axes allow
unlimited turns, including through the poles. Scroll to zoom, and choose
**Reset view** to return
to the authored camera at the current playback time. Vertical dragging follows
the scene with the shared controls' `invertY` preference enabled. A scene's
`cameratarget` is the pivot; without one, rotation uses the origin. Manual view
offsets stay active during playback and seeking. PNG reflects the current view;
STL geometry stays unchanged. Controls work with all three rendering backends.

### Notes

- This app is intentionally outside the `modeler-v2` package and is not covered
  by its specification-driven flow.
- `public/samples/solar-system.mdg` demonstrates retained hierarchical bones:
  two planets orbit the sun, each spins independently and carries an orbiting,
  spinning moon. The ellipsoids make axial spin visible. Play runs twelve
  seconds; orbital/spin tracks have independent rates and share cached geometry
  on both renderers. Satellite branches sit outside each planet's spin scope.
- `public/samples/breathing-ring.mdg` demonstrates current shape-driven
  animation: a `: BREATH` track scales the line-profile radius from 0.1 to 0.3
  and back, while the ring centerline stays fixed. Vertex positions change;
  topology remains at 1,728 triangles. This currently uses CPU geometry updates,
  rather than automatic bone animation. Play runs a four-second cycle.
- `public/samples/ring.mdg` extrudes a circular `linerule` profile around a
  closed circular path to make a ring.
- `public/samples/primitives.mdg` places a pyramid, cylinder, sphere, cube, and
  ring on a silver disc. The disc and cylinder use capped `LINETO` extrusions;
  flat `VERTEX` faces form the polyhedra, while isosurfaces form the sphere and
  ring. Scene-defined camera and light rules frame and illuminate the display.
  Play runs a 12-second camera orbit; the timeline seeks around the full circle.
- `public/samples/tendrils.mdg` restores the legacy model's seven arm poses,
  recursive weighted branching, tightening spiral growth, radius-one profile,
  and red color accumulation. Local movement shrinks with scale; `minsize 0.02`
  stops recursion. The 16-second camera orbit replaces the implicit spinning
  track, and a camera-following light/custom shaders replace legacy uniforms.
  This faithful recursive version is heavier (about 455,000 triangles).
  `H 1` selects the wrapper's direct-RGB Phong material. The original model
  remains untouched; branches are deterministic for the current engine's seed,
  with no promise of the legacy RNG's exact branch placement.
- `public/samples/shapes.mdg` is a small static line scene.
- `public/samples/animation.mdg` demonstrates repeat expressions, iterator
  clauses, per-track `fps`, and playback.

### Known limitations (current library state)

- The camera keeps its vertical field of view as the pane changes shape.
  Narrow panes show less of the scene horizontally. Zoom out to fit more.
- Built-in shaders use additive alpha. Geometry is opaque by default and `A` offsets that opacity.
- `modeler-v2` includes `npm run test:browser` (after `npm run build`) for a
  headless real-WebGL2 non-black smoke check.

### Ray tracing

Choose **Ray tracing** (WebGPU), or open
`http://localhost:5174/?backend=pathtracer&sample=trace-shadows.mdg`.
The new bundled scenes select this backend automatically:

| Scene | Demonstrates |
| --- | --- |
| `trace-shadows.mdg` | Colored objects, analytic BALL, direct shadows and diffuse bounce light |
| `trace-emission.mdg` | Colored room lit by an emissive ceiling panel, with no point lights |
| `trace-balls.mdg` | Six colored analytic spheres resting on a floor |
| `trace-materials.mdg` | Four balls comparing low reflectivity, partial reflection, mirror and colored metal |
| `trace-metallic-tendrils.mdg` | Silver metallic tendrils above a mirror floor, with a rear mirror and diffuse studio cards |

**Resolution** controls both the preview buffer and PNG size. **Canvas · 1×**
fills the pane at one pixel per CSS pixel. **Canvas · native** fills it at
the display's pixel ratio. Numeric presets keep a centered square preview.
**Samples** trades rendering time for lower noise. Changing it restarts the
view. The progress readout shows completed samples, updating at most four times
per second and only changing DOM text when values change. Orbit, zoom and resize
restart refinement. Scene materials use base color and emission in this initial
profile, plus ideal reflection with Fresnel and metallicity. Glossiness and
transmission shading remain postponed: all reflections are sharp. Resolved
IOR-derived reflectivity is used, but rays do not refract. Spherical lights use `LIGHT`’s absolute accumulated scale as radius, producing
progressively smooth shadows and visible camera/mirror emitters. `LIGHT {s 0}`
remains a point light; no bundled scene sources were changed. RGB controls total
light power independently of radius. Tiny radii at or below 1e-4 world units use
the point approximation. Raster backends keep their point-light appearance.
The comparison balls are ordered left to right: low-reflectivity dielectric,
partial mirror, mirror, gold-colored metal. Low-reflectivity dielectric still
reflects at grazing angles. All surface hits, including mirrors, count toward
the current three-interaction webapp budget. Small bright reflected emitters can
still produce indirect noise; no biased suppression or denoising is enabled.
The scenes author inverse-square light powers appropriate for the tracer.

Switching to raster gives a direct-light preview of untextured MATERIAL
scenes. Tracer startup and device failures remain visible. Backend switching
uses a fresh canvas and cancels obsolete initialization/progress polling.

Focused browser checks build their isolated fixture app automatically:

```sh
REQUIRE_WEBGPU=1 npm run test:browser -- --test-name-pattern='ray tracing'
```

Tests cover material admission, each scene's rendered image, completed-sample
progress, quality/resolution changes, mouse orbit, PNG/STL export, URL startup,
unavailable WebGPU and explicit raster recovery. Native exports use an owned
Windows directory with WSL path resolution. For explicit software mode, prefer
Playwright's installed Chromium; Snap Chromium can isolate download files.

Native color tinting is shared by WebGL2, WebGPU raster and the path tracer.
`H` rotates hue in turns (`H 1` is a full turn); `L` adjusts HSL lightness toward
black/white (`L -1` black, `L 0` unchanged, `L 1` white). Zero H/L preserves RGB;
`u/v` no longer tint color. Color and H/L are interpolated before tint evaluation,
including ray hits. Explicit material base colors/emission remain unchanged.
Try `color-tints.mdg`, which supplies its own lights.

The webapp now uses native raster shaders. Its former `H > 0.5` direct-RGB/lighting
switch and per-vertex CPU hue adapter are removed. The old shader modules remain
deprecated forwarding exports for compatibility. Appearance of old u-tinted scenes
changes intentionally; custom host shader APIs remain available. Native raster
lighting/ambient replaces the webapp's extra studio/Phong branch. Studio/global
lighting and any DSL lighting extension are separate work.

**Lighting → Preview compatible** is the default. For legacy-only geometry,
authored point-light powers are scaled by π times their squared distance from
the model bounds center. This approximates the raster renderer’s
distance-independent diffuse brightness at that reference point; each light’s
RGB power is capped at the tracer limit while preserving its color. It makes
distant unit-intensity lights, such as tendrils’ camera-following light, usable
with inverse-square tracing. Scenes containing explicit materials keep their
authored light powers. When no `lightrule` is authored, tracing receives studio
point lights with inverse-square powers chosen for preview. An authored light
rule, including an empty one for emission-only scenes, suppresses that fallback.
**Lighting → Scene intensities** disables both intensity adaptation and fallback
lights, retaining raw physical scene lighting. Changing lighting restarts
refinement without resetting the camera. Illumination,
specular highlights and tone mapping still differ between raster and tracing.
`npm run test:tracer-adapter` checks these host conventions without a GPU and is
included in `npm test`.

### Optional BVH normal-map indirect lighting

Choose **Indirect → BVH normal maps** and a **Normal grid** of4 or8 (two opposite
hemispheres). **Indirect only** isolates paths after diffuse scattering in either
mode. `trace-normal-maps.mdg` supplies explicitly zero-reflectivity boxes/floor;
`tendrils.mdg` uses eligible legacy triangle surfaces. Geometry is still hit exactly.
Eligible secondary hits return cluster-averaged, direct-lit outgoing light and end
that path. Primary lighting/shadows stay exact; mirror and analytic BALL hits
continue stochastic transport. This approximation can change brightness, blur
spatial detail and omit later bounces/environment at summarized sources. It is
not a mirror-firefly suppression technique.

Only legacy triangles or explicit zero-reflectivity/metallicity/transmission,
non-emissive triangles are summarized. Default explicit material reflectivity is
about0.04, so ordinary material scenes may mostly fall back. Preparation uses
geometry/material only; camera and light edits reuse the cache. Bone/material/
geometry edits rebuild. The completed-render readout reports cache MiB, last CPU
preparation milliseconds and clusters, with no per-sample measurement DOM writes.
Persistent cache capacity is80bytes per packed primitive, capped at64MiB; captures
own separate buffers and transient CPU/driver allocations are additional.

Compare both modes with identical resolution/samples and isolation settings.
Stochastic remains default. This mode has no promise of lower noise or faster
rendering; preparation and whole-view performance should be measured separately.

### Targeted reflection replacement

Choose **Mirror light → Targeted replacement**, starting with
`trace-mirror-targets.mdg` (two planar panels and an analytic metal BALL). The
feature works independently of **Indirect** mode, including BVH normal maps.
**Candidates** sets0/1/2/4/8 attempts per diffuse receiver, across all registered
mirrors and finite spherical LIGHTs.0 disables both targeting and suppression.
**Interactions** defaults to3; raise it for camera-mirror prefixes/longer paths.

The estimator connects a diffuse receiver through one registered plane or analytic
sphere to a sampled LIGHT, validates both legs against original geometry, and
replaces ordinary one-mirror LIGHT hits for supported registered pairs. It uses
current Fresnel/color weights. The registry retains the64 highest area/reflection
score targets; legacy RGB alone does not create mirrors. The completed readout
shows target count, cache memory and CPU preparation time. Camera/light edits
reuse it; geometry/material/pose changes rebuild it.

**Suppress untargeted** additionally removes ordinary one-mirror LIGHT hits not
covered by a supported target. **Suppress chains** removes LIGHT hits after two
or more mirrors since the latest diffuse continuation. Both default on when this
experimental mode is selected. They can remove energy without replacement and
therefore darken the result. Camera-visible mirror reflections are preserved.
Only finite spherical LIGHTs are targeted: point lights, emissive mesh caustics
and general curved-mesh connections are not replaced. This is a biased experiment,
not an unbiased MIS estimator or a guarantee of eliminating bright outliers.

### 64 mirror spheres: bright-tail comparison

Load `trace-mirror-spheres-64.mdg` from the sample selector (it selects Ray tracing).
Use **Indirect → BVH normal maps**, **Normal grid → 8**, **Interactions → 8**,
**Mirror light → Targeted replacement**, **Candidates → 8**, and enable both
suppression switches. Quality controls retain their normal defaults when loading
samples; set these explicitly. Toggle **Indirect only** to separate bounced
illumination from camera-visible light reflections.

This ports the spike's `balls-64` layout: 8×8 analytic spheres of radius0.22,
spacing0.57, with the same camera, floor and back wall. Mirrors use explicit
materials and the LIGHT has radius0.5. The flat room is tiled without changing
its shape or colors: the original four triangles shared mixed BVH leaves with
BALLs and produced zero eligible normal-map clusters. The tiled scene produces
58 clusters and registers all64 spheres as reflection targets.

Run the reproducible diagnostic from `modeler-playground/`:

```sh
node test/mirror-spheres-assessment.mjs
```

It uses the shared native NVIDIA default and writes PNGs, per-pixel linear luminance
and `results.json` to `/tmp/mirror-spheres-assessment` (override `SPHERE_OUTPUT`).
It compares ordinary transport, targeted replacement with both broad suppression
flags false, and replacement with both true. Targeted arms use1 candidate (the production default);
all arms use maps8,8 interactions,128×128 pixels and64 samples. Indirect-only
renders use seeds0/1; full-view renders use seed0. Metrics use unclipped linear
luminance (`0.2126R + 0.7152G + 0.0722B`) before exposure/tone mapping, over all
pixels. Report mean,p99,p99.9,max and counts above1/10/100; these are exploratory
brightness tails, not a validated firefly detector or an unbiased reference.
The diagnostic reads private renderer buffers with diagnostic COPY_SRC usage;
it adds no public API and changes no shader calculations. Software timings are
not hardware performance evidence.

Measured indirect-only results (2026-11-29, SwiftShader):

| Mode | Mean luminance¹ | p99.9¹ | Worst pixel | Pixels >1, seeds0/1 |
| --- | ---: | ---: | ---: | ---: |
| Ordinary | 0.03406 | 0.901 | 1.109 | 1 / 1 |
| Targeted replacement | 0.03404 | 0.589 | 1.054 | 2 / 0 |
| Replacement + both suppression flags | 0.02954 | 0.268 | 0.491 | 0 / 0 |

¹ Average of the two seeds' respective statistics; the quantiles are not pooled.
No tested indirect pixel exceeded10 or100 in any mode. Replacement reduced
p99.9 by about35% while the two-seed mean stayed nearly unchanged; it did not
reduce the total count above1. Adding broad suppression reduced p99.9 by about70%
and eliminated pixels above1 in these two images, while mean indirect brightness
fell11.5–15.0% versus ordinary (13.3% across seed means). This is an observed
outlier/energy tradeoff, not evidence of unbiased accuracy or a guarantee of
firefly-free images. All64 mirrors are registered here, so this does not assess
registry truncation in scenes with more than64 targets.

All three full-view seed0 renders retain28 pixels above10 and the same peak
23.4383 (p99.9=13.8226): visible LIGHT reflections remain. Full-view means are
0.21789 /0.21816 /0.21403 for ordinary/replacement/suppression. Subtracting each
mode's indirect-only luminance from its full view gives matching primary/pure-
mirror contributions within2.73e-7 per pixel across modes. Thus the remaining
bright reflected LIGHT images should not be counted as indirect fireflies.

Validation: full library `npm run check` passes786 tests (8 optional browser
skips); the standalone sphere-sample WebGPU UI case passes with128×128/8 samples,
maps8,eight interactions,eight candidates and both suppression flags, checking
64 targets and positive normal-map clusters. Wrapper build and six adapter tests
pass. The eight-candidate UI smoke establishes operation, not the quality of the
one-candidate measurement table.


### Photon mapping

Set **Mirror light → Photon mapping**. This replaces first-diffuse light paths
through one to four supported ideal mirrors with a smoothed photon estimate;
ordinary direct light and camera-visible mirror reflections remain. It works with
**BVH normal maps**, **Indirect only**, and **Interactions → 8**. Start with
`trace-mirror-spheres-64.mdg`,16384 photons and radius0.2; raise the photon budget
for a denser estimate. Smaller radii preserve detail but can be noisy; larger radii
blur caustics and may leak between nearby surfaces. **Mirror depth** limits the
LIGHT-side chain. Partly metallic/partly reflective/transmissive mirrors remain
ordinary; ideal metallicity1 or reflectivity1/metallicity0 mirrors qualify.

Photon mapping is an alternative to Targeted replacement, with its own covered-
path replacement. Targeted candidate/broad suppression controls are disabled in
photon mode. A zero photon estimate stays zero for covered paths; other paths
remain traced. This avoids adding both estimators to the same light paths.

The progress indicator shows **Preparing photons…** before refinement. Camera
and resolution edits reuse the world cache; lighting, source and pose edits
rebuild it. Completed views report targets, launches/deposits, GPU cache memory
and preparation time. Preparation includes GPU tracing, readback and CPU indexing.
The finite cache/radius approximation can change brightness and has no universal
speed or firefly-free guarantee.


Photon validation (2026-11-29): all six production tracer GPU suites pass, as do
793 library tests (9 optional browser skips), builds and six wrapper adapter tests.
The final64-sphere wrapper smoke uses128×128/8samples/maps8/eight interactions,
16384launches/radius0.2/depth4, reporting64targets and2171deposits, about0.39MiB
photon cache and58normal clusters. Final software-GPU preparation was about1.98s;
that is diagnostic, not hardware performance evidence. The test also returns to
ordinary mode. Independent energy probes agree within0.1% (point/rectangle) and
0.4% (finite emitter/numerical integral); radius smoothing and residual noise remain.


### Metallic tendrils and planar mirrors

Choose **trace-metallic-tendrils.mdg** in the sample selector. It selects Ray
tracing and frames a static studio with silver metallic tendrils, a mirror floor,
a rear mirror, diffuse side cards and two finite spherical lights. The original
`tendrils.mdg` remains the animated green sample. This new source uses preview
mesh density (scale0.25/minsize0.075) and the same growth/profile rules, producing
about18,000 metal triangles; the two plane mirrors add four triangles.

For the photon comparison use **Interactions → 8**, **Indirect → BVH normal
maps**, **Mirror light → Photon mapping**, **Photons → 16384**, **Gather radius →
0.2**, **Mirror depth → 4**. Switch Mirror light to **Ordinary** for a reference.
Loading this sample retains your quality/mode settings. Metallic triangles and
planes all qualify for photon targeting; the tiled diffuse cards retain normal-
map clusters. Finite photon budgets/radii can smooth or leak light, and visible
light reflections/noise can remain. This is a current-DSL scene inspired by the
spike, without a claim of exact spike image parity.

## Automated browser rendering

Browser tests and rendering assessments default to isolated Windows Chrome with
native NVIDIA hardware, controlled from WSL through Playwright/CDP. The launcher
uses `--force-high-performance-gpu`, verifies the default WebGPU adapter is NVIDIA
and nonfallback, and logs the browser version and adapter. Missing prerequisites
fail with an actionable error; hardware tests never silently switch to software.

Windows Chrome and WSL PowerShell interop are required. Override the Windows
executable with `WINDOWS_CHROME_PATH` and the WSL PowerShell executable with
`MODELER_POWERSHELL_PATH` if needed. Test profiles, processes and Windows download
files are isolated and removed on teardown; personal Chrome profiles are unused.

Use `MODELER_BROWSER=swiftshader` explicitly for the previous Linux software
profile. `CHROME_PATH` only overrides that profile's browser executable. The
wrapper suite, library browser CLI fixtures, production pathtracer GPU suites and
sphere assessment share this configuration. This changes automation defaults;
the application retains its renderer selection controls.

### Spike green tendrils and planar mirrors

Select `trace-tendrils-mirrors.mdg` for green/gold tendrils in the spike-inspired
studio with finite floor and rear mirror panels. The **metallicity** parameter
ranges from0 (default diffuse) to1 (fully metallic); branch colors remain intact.
Try BVH normal maps/grid8, eight interactions and photon mapping. At metallicity0,
only the four panel triangles are photon targets; fractional metals retain ordinary
transport, and at1 the branches also become photon targets. Loading preserves
selected quality settings. The scene uses preview mesh density and a static
camera/fixed placement; seeded mesh and camera images are not exact spike parity.

### Source editor

The source pane uses CodeMirror6 with DSL highlighting, line numbers, brace
matching, two-space indentation, undo/redo and search/replace. Ctrl/⌘+Enter compiles;
Ctrl/⌘+F searches; Ctrl/⌘+] and [ indent/outdent. Tab keeps normal focus navigation.
Sample/file loading resets undo history. Compilation remains explicit; editing
marks the last preview stale. Highlighting is lexical; the engine parser remains
authoritative. Inline diagnostic markers and DSL completion are deferred.

### Glossy reflections

Ray tracing honors `MATERIAL { glossiness ... }`:1 is a sharp ideal mirror;
lower values use isotropic GGX rough reflection. Material default0.5 now affects
appearance. `trace-glossiness.mdg` compares sharp/glossy/rough gold left-to-right.
The green tendrils mirror scene exposes glossiness(default1) and metallicity.
Only glossiness1 surfaces participate in ideal-mirror photon/targeted caches;
rough surfaces follow ordinary transport and bypass terminal normal maps.
Single-scattering GGX may darken at high roughness and needs more samples for
smooth results. Transmission and raster material shading remain unchanged.


Local font profiles: in **Assets**, choose a resource name (for example local-font),
choose a TTF/OTF file and click **Add font**. Reference the name in a profile with
`GLYPHS("local-font", "B", .002)`. File bytes stay local; Save scene embeds them for
reopening. Existing profile syntax remains supported. Initial layout is NFC scalar
mapping with pair kerning; complex shaping and WOFF/WOFF2 are not included.

In **Gallery → Text**, select `text/extruded-text.mdg` to load its **Open Sans Bold** resource
and render capped extruded text. To change it, click **Replace** on the local-font
row, choose Regular/Italic/Bold/Condensed Regular and click **Replace font**. To keep
several fonts, use **Add font** under different names. Selection alone stages an
import. Fonts load when a font scene is opened or an import is committed; ordinary
startup/gallery browsing loads no font. Failed imports retain valid bindings.
The four unmodified TTFs and original SIL OFL1.1 notice are in
`public/fonts/open-sans/`. These modeling resources do not change UI typography.

Ray-tracing resolution offers **Canvas · 1×** (one render pixel per displayed CSS
pixel) and **Canvas · native** (includes display pixel ratio), alongside fixed
sizes; the default remains384×384. The adjacent label shows accepted dimensions.
Automatic viewport/display-density changes wait200ms before resizing and restart
accumulation only when backing dimensions change. Explicit choices apply immediately.
Ray-traced PNG export uses the accepted preview dimensions, including after a
rejected resize. Native sizing can substantially increase rendering time and GPU
memory: doubling each dimension quadruples pixel/sample work at equal sample count.
DPR changes use a re-armed resolution media query plus a250ms value check for
Chrome transitions that omit the query event; that fallback adds up to250ms
before the normal debounce. Resize failures keep the last accepted render size.

Circle text cutout: select `text/text-cutout-circle.mdg` (or open
`?sample=text/text-cutout-circle.mdg`) to load Open Sans Bold and show “MODEL” cut
through a circular plaque. Orbit to inspect the walls and both caps. The centers
of O and D remain disconnected islands. This uses existing compound-profile
nonzero fill: the circle runs clockwise, opposite to the glyph outer contours.
Negative glyph scale plus a half-turn keeps the text readable and makes the
cut-wall normals face into the openings. Keep text strictly inside the circle
and contours disjoint; this sample does not add general Boolean subtraction.

Two-rail text: select `text/two-rail-text.mdg` to load Open Sans Bold and bend MODEL
between two sampled circular arcs. In a profile, `RAILWARP(LOWER,UPPER) { ... }`
collects two rule-defined open VERTEX guides. Their existing additive `u` values
must increase strictly from0 to1; matching u values establish correspondence.
`UVRECT(x0,y0,x1,y1)` must precede source geometry in the body and maps source XY
to normalized coordinates; it does not alter u/v attributes. GLYPHS or closed
contours follow; CAP belongs outside the warp. Rails/body evaluate locally;
enclosing transforms apply to the result. Guides must stay planar and unfolded;
source u must remain within0..1, while v can extend for descenders. Edges subdivide
at guide knots and u=k/128; source/output limits remain8192 points. Glyph holes
are preserved. Nested warps, intersecting contours and 3D guides are rejected.

Knots: select `knots.mdg` (or `?sample=knots.mdg`) for the adapted legacy
rotation-track study. Choose one of ten **Parameter preset** entries, or adjust
X/Y/Z (total axis revolutions), radius (tube thickness), step_size (forward
displacement), steps (integer sampling count), and color (H hue turns). Three
synchronized rotation tracks drive `ALINETO`; a five-sided radial profile makes
the tube. More steps increase geometry cost and also affect the sampled trajectory.
The full path is present at time0; playback does not progressively draw it.
Self-intersections and open ends are possible; this is not a watertight-knot
solver. Preset names use underscores; a smaller uniform scene scale, current camera, normals and lighting replace
legacy presentation. No font file is needed.

Use explicit continuation to join reusable track pieces into a single swept tube.
Prefix the next command or repeat with a backslash. For example, these three
calls share a continuous path.

```mdg
STRAIGHT {} \
LEFT {} \
UP {}
```

The marked item adopts the most recently executed turtle frame, including its
orientation, scale and attributes. Ordinary calls retain isolated local state.
A body containing a marked item executes its subtree synchronously in DFS order
even under BFS. Prefixes are supported in FRAME tracks too; camera/seek uses the
reference CPU path. Named-track and contour/warp collectors keep isolated state.
To chain repeated pieces, mark the target: `3*{} \ STRAIGHT {}`. Each iteration
then starts at the preceding iteration's exit before applying repeat transforms.
Marking the repeat itself adopts the preceding exit once; its unmarked targets
retain ordinary call isolation.

Select `rollercoaster.mdg` for Skyline Express. The rails, ties, supports and
three motion tracks follow one closed path. Press **Play** or scrub **Timeline**
to follow the cars through the 16-second loop.

The toolbar uses locally bundled [Codicons](public/icons/README.md). Hover for action
names; keyboard and screen-reader labels remain available. The Actions menu writes
out the export formats.
If the font cannot load, the toolbar keeps its text labels.

The top-right Actions menu contains Compile and STL/PNG exports. Hover over the
scene to reveal presets and vertically stacked parameters; use the Parameters
button to pin the overlay on touch or with a keyboard. Escape dismisses it.
Sliders update their readouts immediately. Declare a bounded joint with
`param live float Elbow = 0 [-120, 120]` and apply it with `rz $Elbow`.
Dragging the slider moves the joint and its descendants while playback and
exports stay active. This requires a fully rigid model.

For ordinary sliders the preview rebuilds after a 100 ms
pause in slider input, with exports disabled until the preview is current.
Ordinary parameter and preset edits hold the current frame during the update. Playback
resumes from that time if it was running, and paused scenes stay paused.
Editing one control keeps the other values. Choosing a preset applies its
assignments and restores defaults for parameters it omits.

Scenes without a `lightrule` or environment receive a shared three-light preview rig
on WebGL2, WebGPU and ray tracing. The rig fits the initial geometry pose and stays
fixed while orbiting; ray powers account for distance falloff. An explicitly empty
light rule or zero-intensity environment suppresses this fallback. Generated lights
stay outside model source and STL data. Previously captured gallery thumbnails are
historical previews and are not regenerated by this change.

Expand **Scene details** in Assets to edit the title and multiline description. These metadata
changes do not recompile the model and are included in Save scene downloads.

Material-bound textures work in **WebGL2** and **WebGPU raster**. In Assets,
name an opaque PNG or JPEG `Albedo`, click Add image, then compile this example.

```mdg
startshape GLOBE
rule GLOBE {
  MATERIAL { basecolor 1 1 1 texture "Albedo" glossiness .7 wrap "clamp" filter "linear" }
  BALL {}
}
```

A textured `BALL` generates spherical UVs automatically. Use a 2:1 map with
north at the top. The center faces +Z. On other geometry declare `u` and `v`
on vertices or profile and segment adjustments. V increases upward.
Use `uvscale 2 2 uvoffset 0 0 wrap "repeat"` to tile the image. Choose
`nearest` or `linear` filtering. Both use sRGB-correct mipmaps.
`texture ""` clears an inherited texture.

Both raster previews combine textures with metallicity, glossiness,
reflectivity, transmission and emission. Set `basecolor 1 1 1` to preserve
the texture colors. A black base color hides the image. Both raster backends support HDR environments with textures. Ray
tracing and transparent images are unsupported. Images are limited to 4096
pixels per axis, 16 names and 16,777,216 decoded pixels in total. Save scene
embeds the PNG or JPEG files for portable reopening.

Try **Earth and Moon**, **Material texture quads** and **UV ribbon** in the
gallery. After building, regenerate their previews with
`node --experimental-strip-types scripts/generate-gallery.mjs nature/earth-moon.scene.json textures/material-quads.scene.json textures/uv-ribbon.scene.json`.
Without sample arguments the generator rebuilds the complete gallery.

Scene assets now use explicit imports. In **Assets**, expand **Scene details** to
edit title/description. Fonts, texture images and environments each have their own
resource list, count and import controls:

1. Choose a unique **Resource name**, then choose a local file or bundled font.
2. Click **Add font**, **Add image** or **Add environment**. Selection alone does
   not modify the scene. Add more fonts under other names to use them together.
3. To change existing bytes, use that row's **Replace**, choose the new source and
   commit **Replace**. The resource name stays fixed; Cancel preserves its bytes.

Each row offers an on-demand preview/file details and **Copy reference**. Fonts
show a specimen; supported images show dimensions and a thumbnail; HDRs show file
size/dimensions. Copy reveals selectable reference text when clipboard access is
unavailable. Known model/thumbnail/preset references protect assets from removal;
usage covers this file and manifest, with module discovery outside this view.

HDR files have names too. Adding one makes it active; replacing an active map keeps
its intensity/rotation. Choose **None** to detach an environment without deleting
it. Changes live in memory until **Save scene** downloads a portable file. Save is
available in the Assets header and Actions menu; it does not overwrite your original.


**Reset view** enables when the host camera has an orbit, pan or zoom offset. It
disables at the reset pose, including a manual return within floating-point
tolerance. Authored camera playback/seek does not enable it. Edited source can
still reset a changed last compiled view; a new renderer starts neutral.

Imported geometry: in **Assets → Meshes**, choose a resource name and `.obj` or
`.stl` file, then click **Add mesh**. The row provides a wireframe preview, source
dimensions, triangle count, UV status, Copy reference, Replace and Remove. Place
the asset with `MESH("name") { x 1 s .5 R .8 G .8 B .8 }`. Source coordinates and
units are preserved; transforms and the current MATERIAL apply to each placement.
OBJ preserves normals/UVs and triangulates simple planar polygons. ASCII/binary
STL uses face normals. OBJ MTL files and imported material assignments are ignored.
Textured OBJ requires complete UVs and a raster backend. STL has no UVs. Save scene
embeds each original file and its format for reopening. Try **Imported meshes**
in the gallery, or see [the mesh fixtures](public/samples/meshes/README.md) for limits.

Fantasy collection: **Gallery → Fantasy** includes Highmere, Moonweaver
Gate, Amethyst Reliquary, Lanterncap Hamlet, Astral Cartographer and the Jade Cloud
Dragon. The [six standalone sources](public/samples/fantasy/README.md) reuse named
motifs and bounded repeats; the dragon adapts curved, tapering tube construction
from tendrils. Each scene includes authored lighting/camera, metadata and a native
rendered gallery preview.
