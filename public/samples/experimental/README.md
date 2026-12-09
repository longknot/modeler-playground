# Recursive and nested rule experiments

Choose `experimental/…` in the webapp sample selector, or open a direct URL such
as `/?sample=experimental/01-branching-coral.mdg`. All files are standalone;
no fonts, imports, or network assets are needed.

These are static studies. Drag to orbit and scroll to zoom. Play does not grow
the forms. Edit the source and Compile to explore other angles, scales and
repeat counts. Smaller `minsize` values increase recursive detail and cost,
sometimes exponentially. Start with small changes.

| Model | Application of rules | Try changing |
| --- | --- | --- |
| [01-branching-coral.mdg](01-branching-coral.mdg) | Three-way recursive coral; each tip grows three smaller branches. | Branch count `3`, fork angle `38`, child scale `.56` |
| [02-recursive-fern.mdg](02-recursive-fern.mdg) | Two recursion systems: tapering stem and paired tapering leaflets. | Leaflet angle `64`, stem scale `.87`, blade shape |
| [03-romanesco-spires.mdg](03-romanesco-spires.mdg) | Fivefold recursive crowns of cones: a geometric romanesco study. | Fivefold count `5`, child tilt `24`, crown scale `.43` |
| [04-sierpinski-crystal.mdg](04-sierpinski-crystal.mdg) | Four tetrahedral recursive placements made visible as open edge cages. | Four child offsets, edge thickness `.045`, cutoff `.12` |
| [05-infinite-pagoda.mdg](05-infinite-pagoda.mdg) | Recursive tower floors carry four nested sweeping roof eaves. | Floor twist `12`, floor spacing `.95`, roof lip height |
| [06-chambered-nautilus.mdg](06-chambered-nautilus.mdg) | A shrinking spiral of chambers, each assembled from curved ribs. | Chamber turn `22`, shrink `.93`, rib count `12` |
| [07-orbital-relays.mdg](07-orbital-relays.mdg) | Nested orbital rings surround a recursive three-way satellite hierarchy. | Satellite count `3`, orbital tilts `65`, child scale `.38` |
| [08-woven-vortex.mdg](08-woven-vortex.mdg) | Nested strand/turn/step rules make a woven hyperboloid with counterwinding ribs. | Strand count `24`, turn angles `4`, vertical step `.1` |
| [09-terraced-city.mdg](09-terraced-city.mdg) | A recursive quadtree city; each district contains a nested tiered tower. | District offsets `1.4`, scale `.43`, building tier heights |
| [10-frost-dendrites.mdg](10-frost-dendrites.mdg) | Sixfold snowflake built from recursive arms and paired recursive side forks. | Arm count `6`, fork angle `55`, branch scales `.42`/`.62` |

Colors shift down the hierarchies. Scale applies to local movement as well as
geometry, making recursive motifs shrink together. Each source explains its
bound and has its own camera and lights. Some components overlap or remain
separate: these are visual experiments, not watertight printable solids or
physically simulated plants, shells, mechanisms, or buildings.

## Lathe vase on a disc

[lathe-vase.mdg](lathe-vase.mdg) revolves a closed line profile around world Y in
96 steps of 3.75 degrees. In MERIDIAN each comment gives radius/height; edit
`x = radius - 1` and `y = height`. The unit-radius circular frame path supplies
the missing radial offset. The symmetric half-turn/chord/half-turn construction
keeps the axis fixed and closes the seam. Outer wall, lip, inner wall and floor
form the profile; the mouth stays open. No angular CAP is needed.

The supporting disc is a separate capped circular extrusion, radius 1.2 and
thickness .12, with top at y=0 matching the vase bottom. Orbit above the rim to
inspect the hollow interior. This is a polygonal lathe study, not a welded
manufacturing mesh.

## Rule-built maple leaf

[maple-leaf.mdg](maple-leaf.mdg) approximates the supplied red maple reference
without a texture. Five nested lobe calls place a center lobe and paired side
lobes. Each edge calls smaller tooth rules, emitting vertices around the boundary
in order. The opposite edge reverses vertex order and x signs. CLOSE and CAP
fill this concave planar profile at both ends of a .018-thick extrusion.

Veins are separate raised tubes: five primary veins sprout shrinking recursive
side branches, stopped by minsize .05. A curved stem extends below the root.
Edit lobe angles/scales, tooth offsets and tip height to explore silhouettes.
Keep the outline ordered and noncrossing so caps can triangulate it. This first
study has a flat lamina; vein endpoints do not automatically define a polygon,
and the cap mesh is not constrained to follow the vein network.

## Flower scene

[flower.mdg](flower.mdg) grows a curved stem, adds two capped leaves, and attaches
a pink flower directly at the final stem frame. BLOOM calls two nested rings of
12 reusable petals; the inner ring is scaled .76 and staggered 15 degrees.
A golden center carries 20 small pollen details. Petals and leaves use closed
profiles with CAP and a short .018 extrusion, giving filled front/back faces.

Edit PETAL_PROFILE points to change the outline. Change each ring's repeat count
and turn angle together (count times angle = 360); edit the inner offset, scale
and rx tilt to change fullness and spread. These are tilted planar petals, not
curved surfaces. Direct stem LINETO repeats advance the turtle; leaf helpers
are isolated so they do not move the next stem segment. The bloom shares the
last stem endpoint. Static study, no growth animation or external assets.

## Profile bevel comparison

[beveled-disc.mdg](beveled-disc.mdg): left sharp, middle straight chamfer, right
rounded bevel. Add `BEVEL { width .14 depth .14 segments 8 }` to a closed capped
profile. Depth defaults to width; segments defaults to1 (chamfer), range1..32.
Width/depth are profile-local and scale with the object. Rounded bands sample
quarter ellipses; this is a true polygon inset rather than uniform profile scaling.

Bare profiles require strictly convex XY outlines; compound CONTOUR/GLYPHS
profiles now allow concave boundaries, holes and islands with topology validation.
All points require Z=0, one straight
positive-local-Z LINETO/ALINETO segment per path, unchanged positive scale,
orientation and attributes. Changing frames, collapsed
insets or thickness <= twice bevel depth return GEO-E005. Use separate MOVETO
paths to reuse a profile. Omit BEVEL for existing sharp-cap behavior.

The main `text-cutout-circle.mdg` sample uses
`BEVEL { width .02 depth .02 segments 4 edgecollapse true }`. Local edge
collapses close disappearing strips and rebuild the inset caps. The unchanged
M outline loses seven tiny edges. A profile that contracts to a point stays
empty after that event. This mode requires uniform point colors/weights per
contour and cannot combine with permissive true or miterlimit. Split/merge
contacts, inter-contour collisions, nonpoint termination and ambiguous Float32
meshes reject GEO-E005. Limits:512 points per contour,2048 total.

For the earlier strict result, omit edgecollapse and use width .001, depth .02
and4 bands. The M ledge collapses at larger widths, which strict mode rejects.

For deliberately faulty geometry, replace edgecollapse true with permissive true.
Collapsed/crossing cavity offsets render, and caps reuse original triangles
moved onto the inset. Expect overlapping/inverted surfaces and potentially
incorrect holes. Add miterlimit 1.1 in permissive mode to clip sharp joins at
1.1 times the inset distance along the corner bisector. Clipping alone does not
repair disappearing edges or faulty caps.
