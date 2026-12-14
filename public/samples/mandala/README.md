# Astral filigree — radial DSL studies

Original geometry inspired by the angular/radial organization of the owner's
mandala.webp, not a reproduction or imported mesh. Jade, plum and warm gold;
8-fold,12-fold,24-fold and48-fold systems overlap at half-sector offsets.

## Open in the webapp

The sample selector includes the four raster studies and the final material
edition. Recommended starting point: **mandala/04-astral-relief.mdg**. Orbit it to
see the raised leaves, shallow backing, inlay-style panels and rim scales.

- `01-angular-seed.mdg`: spare8/12-fold angular seed.
- `02-counterpoint.mdg`:12 long jade petals,24 opposed plum blades,48 rim teeth.
- `03-astral-filigree.mdg`: denser front-facing study; intentionally retained as
  an intermediate with brighter palette mixing and an over-busy rim.
- `04-astral-relief.mdg`: refined raster edition, scoped colors and tilted petals.
- `trace-04-astral-relief*.mdg`: material/light study. The large fill emitter enters
  the frame; retained as an experiment, not the recommended final lighting.
- `trace-05-astral-relief.mdg`: corrected material edition, angled view.
- `trace-05-astral-relief-front.mdg`: the same geometry viewed directly from above.

`trace-` editions use explicit materials and need **Ray tracing**; selecting the
listed nested sample switches automatically. Source files are complete programs.
PNGs capture only the scene. Individual capped solids overlap; this is decorative
assembly geometry, not a claim of a boolean-unioned print-ready solid.

## Construction / useful edits

The rule product is written in a rule header:

```text
rule PETALS * TWELVE { PETAL {ry -6} }
rule TWELVE { 11/11*[rz 330 H .055] FRAME {} }
```

The track supplies12 independent frames,0° through330° at30° spacing. This avoids
carrying motif-local changes into the next sector. PETAL then nests GOLD/JADE
solids and a smaller PLUM insert. The contours are six-point angular leaves,
extruded with LINETO and CAP, not flattened triangles or baked vertex arrays.

- `rz 10` main petals versus `rz -14` background blades establishes counter-rotation.
- The halo's `rz 7.5` is half a24-sector step, opening gaps between layered blades.
- `ry -6` lifts each main petal into a shallow bowl.
- The heart uses8 sectors rather than12, deliberately creating a second rhythm.
- Rim diamonds at±42° suggest crossed scales.96 small spheres punctuate the rim.
- RGB is scoped within palette rules/calls. H supplies a subtle hue progression
  in the native-color studies; explicit material colors in ray tracing are fixed.

## Capture and validation

`node modeler-playground/public/samples/mandala/render.mjs NAME...` from the workspace root
uses the actual engine source through the native Chrome/NVIDIA harness. Names
omit `.mdg`. No new engine feature or dependency is needed. The utility compiles,
compares STL bytes after seek(0), and exports a scene PNG. Raster captures1024²;
the current material preview preset512²/32samples,5interactions,seed0, shadows,
ordinary stochastic transport, no photon/targeted/normal-map approximation.
Lights and camera are authored in each DSL file. Original material study04 was
captured at1024²/128samples without shadow testing; its visible softbox motivated05.

See renders.json for source/PNG hashes and actual geometry sizes. No source image
or third-party artwork assets are redistributed.

## Second series: curved studies

- **06-silken-orbits.mdg**: slender gold oval loops, jade insets and a plum
  halo. Twelve paired loops counter-rotate by ±18 degrees; an eightfold center
  contrasts with the 24-fold border.
- **07-moonwater-lotus.mdg**: overlapping curved lens petals, double scallops,
  fine oval embroidery and a raised eightfold heart. Recommended curved study.
  Main petals rotate 9 degrees; the rear layer rotates -12 degrees within a
  half-sector offset. Petals tilt upward 5 degrees.

The DSL supports uniform scale. Paired rotating-frame tracks now generate the
oval/lens profiles from two counter-rotating offsets, without vertex tables.
Ovals retain 96 samples; each lens retains two 32-sample elliptical arcs. The
previous coordinate tables had independent x/y proportions, so these arcs are
elliptical rather than the former circular-arc description. The tessellation,
ring holes and shallow capped relief remain unchanged. See
[the compaction report](../COMPACTION.md) for constructions and before/after counts.
Both are native raster scenes, with matching 1024-square scene-only previews.
Re-render with `node modeler-playground/public/samples/mandala/render.mjs 06-silken-orbits 07-moonwater-lotus`.
The bundled PNGs and renders.json retain their original capture/source hashes.
They document the pre-compaction sources; SPEC0520 records the new source parity
and before/after WebGL2 comparisons without relabeling those historical captures.

## Third series: growth from the center, without vertex tables

**09-branching-arabesque.mdg** is the recommended rule-generated study.
**08-rooted-spirals.mdg** retains the earlier, darker, same-handed scroll study.
Both have exactly one VERTEX statement, in a round tube cross-section. Repetition
and rotation generate that profile; repeated LINETO commands generate every
branch trajectory. No ellipse/lens coordinate lists or imported meshes are used.
The small center jewel uses the built-in BALL.

The hierarchy is root -> eight boughs -> left/right branches -> paired scrolls.
Rule products distribute roots at 45 degrees. In09 the inner seedlings sit halfway
between them (22.5 degrees); opposite signed 6-degree turns produce mirrored
scrolls. Multiplicative taper (s .98 per tip step) tightens the spirals. Small
opposite ry turns in the branch rules lift the branch network into shallow3D.
MOVETO starts each strand from its restored parent fork, avoiding connecting
unrelated branch ends. These are capped overlapping tubes, not boolean-unioned
watertight branching joints.

Useful edits: change EIGHT for radial count; BOUGH's -2-degree turn for overall
sweep; ±34-degree branch angles for spread; scroll ±6-degree turns for curl;
s .98 for taper; ROUND x .052 for strand thickness. The complete program is
65 lines. PNGs use the same scene-only1024-square native raster capture.

```sh
node modeler-playground/public/samples/mandala/render.mjs 08-rooted-spirals 09-branching-arabesque
```

## Fourth series: stochastic botanical growth

- **11-feral-rosette.mdg**: denser sixteen-root stochastic rosette; recommended.
- **10-wild-canopy.mdg**: more open ten-root variation, useful for inspecting forks.

Both still contain exactly one VERTEX instruction: a rotational rule generates
its round profile. Every trajectory is grown with LINETO steps, turns and taper.
Weighted alternatives independently choose long/short/lifted boughs, three twig
shapes, three terminal structures, and three curl geometries per handedness.
The macro layout stays radial while local branching becomes irregular. A smaller
inner seedling ring sits halfway between the primary roots. No coordinate tables,
imported meshes, new engine features or per-vertex random noise are involved.
Growth alternatives call their continuation (ROOT_FORK / BRANCH_FORK / FLOWER)
inside the same rule, so forks inherit the actual grown endpoint. Rule calls
restore the parent frame; moving growth into a helper and then forking outside
that helper would incorrectly place forks back at its origin.

The webapp currently evaluates scene geometry at seed 0. Reloading or seeking
reproduces this particular realization; there is no new seed UI. The evaluator
supports other seeds: check-stochastic.ts verifies exact repeated seed-0 command
geometry, and different geometry for seeds 1 and 7, for each of these scenes.

```sh
node modeler-playground/public/samples/mandala/render.mjs 10-wild-canopy 11-feral-rosette
node --import ./modeler-v2/node_modules/tsx/dist/loader.mjs modeler-playground/public/samples/mandala/check-stochastic.ts 11-feral-rosette
```

Edit alternative weights after GROW / BRANCH_GROW / SHOOT / FLOWER to adjust the
mix of forms. Edit the SIXTEEN track and its total rotation together to change
radial density. These are capped overlapping decorative tubes, not welded joints.
