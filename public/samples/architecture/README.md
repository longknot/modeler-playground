# Creative architecture

Open a scene from the gallery or use `/?sample=architecture/01-spiral-terrace-tower.mdg`
with any filename below. The first ten scenes use standalone MDG. The Cathedral
of Light includes custom shaders and a stereo soundtrack.

| File | Architectural idea and useful edits |
| --- | --- |
| 01-spiral-terrace-tower.mdg | Nine rotating residential terraces, round guard rings and planted balconies. Edit FLOORS rotation/rise, FLOOR_MODULE and PLANTED_BOX. |
| 02-desert-courtyard-riad.mdg | Four arcades around an open tiled court, cypress beds and fountain. Edit ARCADE bay count/spacing, the U-shaped ARCH_FRAME profile and courtyard layout. |
| 03-cliffside-dwellings.mdg | Six cantilever pods across rock ledges beside an ascending stair. Edit POD_ROW, DWELLING, CLIFF tiers and stair rise. |
| 04-lotus-pavilion.mdg | Eight folded roof petals over branching supports, a tie ring and oculus. Edit PETAL_ROOF rotation/count, SAIL facets and COLUMN_MODULE. |
| 05-suspension-footbridge.mdg | Twin portal pylons, circular main cables, vertical hangers and timber deck. Edit MAIN_CABLE sampling/arc, HANGERS and deck boards together. |
| 06-brutalist-library.mdg | Three cantilever book stacks, deep sun fins, ground-level columns and civic stair. Edit BOOK_STACK poses, FINS spacing and STAIRS. |
| 07-bamboo-canopy-market.mdg | Twelve branching timber bays with alternating four-facet sail roofs and produce stalls. Edit MARKET_ROW, TREE_STRUCTURE, CANOPY and MARKET_STALL. |
| 08-tidal-observatory.mdg | A copper dome, finned observation drum, lookout balcony and stilted pier. Edit DRUM, dome BALL, telescope and PIER bay count. |
| 09-cascading-hanging-gardens.mdg | Five diminishing planted terraces above a reflecting pool, with corner water ribbons. Edit TIERS scale/rise, TREE_TRIO and CASCADE. |
| 10-hyperboloid-atrium.mdg | Crossed straight generators around six open ring floors and a roof oculus. Edit the two DIAGRID families, strut endpoints and floor radii together. |
| 11-cathedral-of-light.scene.json | A 24-second camera path through a candlelit nave. Toggle Candles, Dust, Choir and Rays in Parameters. |

For **The Cathedral of Light**, press **Play** and enable the speaker beside
the timeline to hear *Lux Aeterna*. Seek to 16 seconds for a close view of
the rose window. Leave **Use scene shaders** enabled on WebGL2 or WebGPU
to see moving shafts of coloured light. **Save scene** embeds the MDG,
both shader variants and the recording in one portable file.

## Construction

Reusable geometric units have named profiles and assemblies. A rectangle profile
extrudes along local Z; `rx -90` turns a cylinder or ring upright along world Y.
Sibling rule calls isolate local turtle changes. Cartesian/radial repeats build
facades and bays; helper rules isolate separate arrays where their frames differ.
The garden tier repeat includes the ground tier and multiplies scale by .82 for
each of four further tiers, giving exactly five explicit levels.

Arches have genuine open-bottom openings in a single concave profile. Annular
profiles use oppositely wound contours to preserve ring holes. Roof sails are
small flat-shaded triangle sets repeated radially or across a grid. The bridge
has two 24-segment circular cable paths and nine differently sized hangers per
side; changing the span calls for updating the hanger lengths. The hyperboloid
uses two sets of 24 straight rods between circles twisted by opposite 110-degree
angles. Its tapered glazing shells are open at their ends beneath the oculus.

Native RGB distinguishes stone/concrete, timber/copper, foliage, water and dark
blue glazing panels. Panels are opaque colored geometric suggestions of glass;
no ray tracing or custom materials are required. These are finite sculptural
concepts in illustrative units, with static landscaping and water. Overlapping
parts form decorative assemblies, without a structural-analysis or boolean-union
claim. Existing engine diagnostics still apply after arbitrary edits.

## Verification

Conformance checks cover finite geometry/budgets, exact seek/recompile,
all-five-buffer equality when the evaluation guard doubles, distinct outputs,
component counts and unique placements, plus complete square/widescreen camera
bounds. Browser verification covers all ten existing selector/direct-URL paths,
visible native WebGL2 rendering, export availability and preview inspection.
