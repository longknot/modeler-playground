# Compact model representations

Before and after counts include every physical line, including blank lines and
comments, with a final newline. This is a rule/geometry refactor: profile sample
counts, atoms, links, cameras, lighting and triangle counts are retained.

| Model | Before | After | Saved | Reduction |
| --- | ---: | ---: | ---: | ---: |
| `mandala/06-silken-orbits.mdg` | 1177 | 135 | 1042 | 88.5% |
| `mandala/07-moonwater-lotus.mdg` | 1372 | 192 | 1180 | 86.0% |
| `chemistry/03-benzene-ring.mdg` | 60 | 45 | 15 | 25.0% |
| `chemistry/07-graphene-sheet.mdg` | 74 | 50 | 24 | 32.4% |
| `chemistry/08-sodium-chloride.mdg` | 192 | 59 | 133 | 69.3% |
| **Total** | **2875** | **481** | **2394** | **83.3%** |

Nonblank, noncomment lines use the same sources, strip each `//` tail and count
remaining nonempty trimmed lines. These files contain no block comments.

| Model | Before | After | Saved |
| --- | ---: | ---: | ---: |
| `mandala/06-silken-orbits.mdg` | 1166 | 120 | 1046 |
| `mandala/07-moonwater-lotus.mdg` | 1356 | 165 | 1191 |
| `chemistry/03-benzene-ring.mdg` | 55 | 39 | 16 |
| `chemistry/07-graphene-sheet.mdg` | 69 | 43 | 26 |
| `chemistry/08-sodium-chloride.mdg` | 186 | 51 | 135 |
| **Total** | **2832** | **418** | **2414** |

## What changed

- **Silken Orbits:** repeated oval point tables become reusable paired rotation
  tracks. For ellipse semiaxes A/B, a=(A+B)/2 and b=(A-B)/2; rotate a by theta,
  attach a -2*theta frame, then offset b. The result is exactly
  x=A*cos(theta), y=B*sin(theta). All 96 samples per contour remain, including
  clockwise inner contours that preserve the open rings.
- **Moonwater Lotus:** the same oval construction serves embroidery/scallops;
  each lens uses two 32-sample elliptical arcs from 30 to 150 degrees. The
  original tables were independently scaled in x/y, so elliptical arcs describe
  their actual shape. This corrects the former circular-arc wording without
  changing the geometry. All layered motifs retain their original placements.
- **Benzene:** two six-site atom orbits use counterrotation to preserve sphere
  orientation; a 60-degree bond sector emits two primary sticks; one 120-degree orbit emits the three inner Kekule rails.
- **Graphene:** three bond arrays generate 16 vertical, 12 rising and 9 falling
  links. The atom continuation assembly remains; finite row/column counts avoid
  extra links across the boundary.
- **Sodium chloride:** one independently capped bond is repeated into three-link rows
  and then a 4x4 grid;
  two rotated copies generate the other axes, giving all 144 nearest ionic
  links. Translation offsets keep every array inside the original finite cube.

Ellipse iterate/attach clauses share one rule header so attachment uses the
current sample index. They do not sample playback time. Coordinate tables are
replaced by reusable construction, without reducing tessellation or packing
lists onto long lines. Numerical differences from the old seven-decimal curve
coordinates stay within 1e-6 model units. Atom counterrotation also preserves native sphere tessellation.
Six-sided round-profile roll changes only by its 60-degree symmetry.

## Verification

Original source SHA256, counts, emitted primitives/profiles and geometry bounds
were captured before editing in modeler-v2/test/fixtures/compact-samples. Tests
preserve primitive multiplicity, endpoint/color/scale data, noncircular extrusion
orientation, contour samples/winding/caps and triangle counts, plus deterministic
seek/recompile and exact five-buffer equality with doubled maxiter. Existing
chemistry/biology/sacred conformance assertions remain in place. Actual native
WebGL2 before/after previews are compared under the same camera and lights.

Open each through the existing selector or `/?sample=<path above>`.

Five further rewrites are documented separately in the
[second batch report](COMPACTION-SECOND.md); the counts above remain unchanged.
