# Sacred geometry scenes

Ten standalone geometric art studies. Choose a `sacred-geometry/...` entry in the
sample selector, or open the app with
`?sample=sacred-geometry/01-seed-of-life.mdg` (substitute any filename below).
Orbit, pan and zoom to inspect the relief/solid forms. Edit the source and click
Compile; Reset camera restores the authored view. No fonts, textures or imports.

| Scene | Construction and editing ideas |
| --- | --- |
| [01-seed-of-life.mdg](01-seed-of-life.mdg) | Seven unit circles: a central circle and six centers one radius away. Change the shared circle radius and hexagonal center spacing together. |
| [02-flower-of-life.mdg](02-flower-of-life.mdg) | Nineteen unit circles with centers `(q+r/2, sqrt(3)*r/2)` for `max(abs(q),abs(r),abs(q+r))<=2`, enclosed by two hoops. Edit the explicit lattice placements or tube widths. |
| [03-vesica-piscis.mdg](03-vesica-piscis.mdg) | Unit circles centered at `(+/-.5,0)` and their shared lens. The lens uses two 120-degree arcs sampled with 32 chords each; intersections are `(0,+/-sqrt(3)/2)`. |
| [04-metatrons-cube.mdg](04-metatrons-cube.mdg) | The origin and two six-center rings at radii 1 and 2, all 78 pairwise connectors, and thirteen node rings. Change wire/node thickness or colors; design centers are documented in source. |
| [05-merkaba-star-tetrahedron.mdg](05-merkaba-star-tetrahedron.mdg) | Two opposite congruent regular tetrahedra, inset faces, twelve cage edges and eight vertex beads. Edit the two groups' colors, face inset or whole-scene orientation. |
| [06-platonic-solids.mdg](06-platonic-solids.mdg) | All five regular convex solids, with unit-circumradius coordinates before display scaling. Rear row: tetrahedron, cube, octahedron; front row: dodecahedron, icosahedron. Change display placements, face colors or cage thickness. |
| [07-golden-spiral.mdg](07-golden-spiral.mdg) | `r(theta)=.16*phi^(2*theta/pi)`, `phi=(1+sqrt(5))/2`, over two full turns. Radius multiplies by phi per quarter turn; the separate enclosing rectangle also has aspect phi. This is a logarithmic spiral, not a chain of Fibonacci quarter-circle arcs. |
| [08-toroidal-weave.mdg](08-toroidal-weave.mdg) | Twenty-four rotated closed 1:1 torus curves. One line samples `((1.05+.42*cos(t))*cos(t), .42*sin(t), (1.05+.42*cos(t))*sin(t))`; two twelvefold assemblies alternate colors. |
| [09-sierpinski-tetrahedron.mdg](09-sierpinski-tetrahedron.mdg) | Three explicit four-way half-scale subdivision levels yield 64 tetrahedral leaves. Only leaf solids are filled; the outer cage shows the parent shape. Edit the finite LEVEL rules or palette. |
| [10-yantra-inspired-relief.mdg](10-yantra-inspired-relief.mdg) | Four upward and five downward isosceles triangles inside 8+16 lotus petals, circles and a four-gated enclosure. This is an inspired composition, not a claim of canonical proportions or exactly 43 subdivisions. |

All scenes are static and use native R/G/B colors and LIGHT rules on WebGL2.
Geometry illustrates patterns; it does not assert spiritual or physical effects.
`maxiter` is a guard: finite construction counts determine the defaults. Increasing
repeat/subdivision counts or tube resolution increases cost. Analytic circle,
lens and spiral coordinates are rounded to about 12 significant digits; curves
are polygonal samples. Tests compare emitted design coordinates within `1e-6`
and analytic lens area within `.005` square units. No watertight-export claim.

Metatron's Cube connector sectors preserve the six-sided tube phase; smaller
orbits retain exceptional links. Yantra petals now reuse a twenty-step half via
continuation. See the [second compaction report](../COMPACTION-SECOND.md).
