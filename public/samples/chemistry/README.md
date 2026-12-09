# Chemistry models

Ten editable structural illustrations using native BALL atoms, capped line profiles,
R/G/B colors and LIGHT rules. Open the sample selector, or use
`/?sample=chemistry/09-silicon-carbide.mdg` (substitute any filename below).
All files stand alone: no fonts, textures, imports or external runtime assets.

| File | Structure and editing ideas |
| --- | --- |
| 01-water-hydrogen-bonds.mdg | Three H2O units, bent 104.5° geometry, two dashed hydrogen-bond guides. Edit WATER and the guide endpoints. |
| 02-methane-tetrahedron.mdg | CH4 with four regular tetrahedral directions. Edit atom radii or equal bond lengths. |
| 03-benzene-ring.mdg | Planar C6H6 ring; three extra rails give a schematic Kekule depiction. Edit CARBON_SITES/HYDROGEN_SITES radii or the shared bond sector. |
| 04-ethanol.mdg | Idealized staggered C2H6O, tetrahedral carbons and bent hydroxyl group. Edit the explicit local atom positions. |
| 05-buckminsterfullerene.mdg | C60 truncated-icosahedral cage: 60 atoms, 90 edges, 12 pentagons and 20 hexagons. Edit carbon size or stick width. |
| 06-diamond-cubic.mdg | 64 carbon atoms, two-by-two-by-two conventional eight-site cells. Edit CELL and continuation placement. |
| 07-graphene-sheet.mdg | 32 carbons in four-by-four two-site honeycomb cells. Edit CELL, ROW and continued row offsets together. |
| 08-sodium-chloride.mdg | Alternating 32 Na / 32 Cl sites, 144 ionic-neighbor links; sixfold interior coordination. Edit PAIR, ROW and LAYER assemblies. |
| 09-silicon-carbide.mdg | Cubic 3C/zincblende SiC, 32 Si / 32 C sites and tetrahedral nearest links. Edit CELL or element sizes. |
| 10-hexaamminecobalt.mdg | Idealized isolated [Co(NH3)6]3+ cation, octahedral N donors and tetrahedral N environments. Edit AMMINE and its six poses. |

Colors distinguish hydrogen (near white), carbon (slate), nitrogen (blue), oxygen
(red), silicon (teal), sodium (violet), chlorine (green), and cobalt (rose).
The palette is illustrative, rather than a universal coloring standard. Atom
radii and bond lengths use normalized model units: they are not measured radii,
optimized conformers or a quantitative simulation. Changing atom positions also
requires matching changes to their connector rules; benzene and the graphene/NaCl
arrays now generate repeated links through sectors or finite grids. See
[the compaction report](../COMPACTION.md). BOND_PROFILE controls primary stick thickness; water and benzene have
separate HBOND_PROFILE and DOUBLE_PROFILE decorations.

Water's dashed guides illustrate intermolecular association, not a bulk-water
prediction. Benzene's rails are one schematic Kekule representation of a
resonance-delocalized molecule. C60 uses an ideal uniform-edge cage rather than
its two experimental bond lengths. Lattice boundaries are finite and
unpassivated, so surface atoms have missing neighbors. NaCl sticks mark nearest
ionic neighbors, not localized covalent bonds. The cobalt scene omits counterions
and uses idealized donor/ligand geometry.

## Continuation

In the current DSL, a prefix `\ CELL {}` adopts the exit frame of the previous
subtree. CELL ends with FRAME at the next cell's position. Continued ROW/LAYER
calls reset completed axes and advance the next one; isolated atom and bond calls
do not move the assembly cursor. The default fragments end explicitly; maxiter
is only a guard, and doubling it produces identical geometry. Add cells/rows only
with matching resets and regenerated nearest-neighbor bond endpoints.

The legacy `modeler/models/sic.mdg` was inspected read-only for this assembly idea.
Its ABCB stacking is the hexagonal 4H polytype. The new scene deliberately uses
the different cubic 3C zincblende basis (ABC stacking); it is not a migration of
the legacy grammar.

## Structural references

- [NIST CCCBDB water geometry](https://cccbdb.nist.gov/exp2x.asp?casno=7732185&charge=0): the water angle is rounded to 104.5° here.
- [Max Planck Institute fullerene introduction](https://www2.fkf.mpg.de/andersen/fullerene/intro.html): C60 cage topology and pentagonal/hexagonal faces.
- [DOE silicon-carbide report](https://www.osti.gov/servlets/purl/1406133): cubic 3C zincblende versus 4H ABCB stacking.
- [University of Sheffield Chemdex](https://www.winter.group.shef.ac.uk/chemdex/node/16349): hexaamminecobalt(III), six N donors and octahedral coordination.
- [PubChem hexaamminecobalt(3+)](https://pubchem.ncbi.nlm.nih.gov/compound/Hexaamminecobalt_3): cation composition.

Conformance checks inspect emitted atoms/connectors for formula, connectivity,
angles, cage faces and nearest-neighbor geometry, as well as deterministic native
compilation, guard independence and camera bounds. Browser checks cover all ten
selector entries, direct URLs and native WebGL2 previews.

Diamond and 3C-SiC now generate their finite nearest-neighbor bonds from sixteen
seeds and Cartesian cell-track products; the continued atom assembly remains.
See the [second compaction report](../COMPACTION-SECOND.md) for counts and details.
