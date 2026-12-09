# Futuristic and sci-fi scenes

Ten standalone scenes made from existing nested and recursive rules. Choose a
`sci-fi/...` entry in the sample selector, or open the app with
`?sample=sci-fi/01-orbital-ring-station.mdg` (substitute any filename below).
Orbit, pan and zoom to inspect, edit the source and click Compile, or use Reset
camera to restore the authored view. No fonts, textures or imports are required.

| Scene | Construction and editing ideas |
| --- | --- |
| [01-orbital-ring-station.mdg](01-orbital-ring-station.mdg) | Habitation wheel, radial spokes, docking spine and twelve pods. Change pod/spoke repeat counts or edit the wheel meridian. |
| [02-deep-space-explorer.mdg](02-deep-space-explorer.mdg) | Tapered hull, mirrored swept wings, three engines and a sensor mast. Edit WING_PROFILE, hull segment lengths and engine placements. |
| [03-warp-gate.mdg](03-warp-gate.mdg) | Sixteen armor segments surround an energy hoop and a shrinking spiral field. Change segment count, spiral step rotation or shrink ratio. |
| [04-neon-megacity.mdg](04-neon-megacity.mdg) | Six recursively terraced towers, bright streets, skybridges and a beacon. Change tower placements, `.84` floor shrink or `.37` floor rise. |
| [05-fusion-reactor.mdg](05-fusion-reactor.mdg) | A toroidal plasma chamber sits inside twelve containment coils and support hoops. Change coil counts, torus profiles or console placement. |
| [06-survey-mech.mdg](06-survey-mech.mdg) | Armored torso, visor, articulated limbs, grippers, coolant tanks and antenna. Edit limb offsets and arm rotations to pose it. |
| [07-lunar-outpost.mdg](07-lunar-outpost.mdg) | Domed habitats, connecting tunnels, a landing pad, solar banks and a dish antenna. Edit DOME_PROFILE, module layout and panel repeats. |
| [08-dyson-swarm.mdg](08-dyson-swarm.mdg) | Three inclined orbital swarms surround a golden star. Change collector counts/spacing together or tilt the orbital assemblies. |
| [09-quantum-computer.mdg](09-quantum-computer.mdg) | Exposed cryogenic plates, support rods, twenty-four bent cables and a processor. Change stage radii/heights, bundle counts or cable bends. |
| [10-holographic-star-map.mdg](10-holographic-star-map.mdg) | A projector table displays a wireframe planet, orbit markers and a recursive constellation. Change latitude/meridian density, orbit tilt or branching angles. |

These static scenes are creative interpretations. The timeline does not imply
simulation or moving mechanisms. Finite repeats and shrinking recursion bound
construction; `maxiter` is a guard. Lower `minsize` or more repeats increases cost.
The authored LIGHT rules and native R/G/B colors work in the default WebGL2
view. Bright accents suggest illuminated technology without requiring material
emission, bloom or another rendering backend.
Beveled block profiles require positive scale and one straight extrusion; keep
small components thicker than twice their bevel depth when changing dimensions.

The holographic star map reuses one offset/scaled unit octagon for five circular
profiles, retaining sample count and phase. See the
[second compaction report](../COMPACTION-SECOND.md).
