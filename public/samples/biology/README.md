# Biology scenes

Ten standalone, stylized biology studies made with existing nested and recursive
rules. Choose a `biology/...` entry in the sample selector or open the webapp with
`?sample=biology/01-dna-double-helix.mdg` (substitute any filename below).
Orbit, pan and zoom to inspect the structures. Edit the source and click Compile;
Reset camera restores the authored view. No fonts, textures or downloads required.

| Scene | Construction and things to edit |
| --- | --- |
| [01-dna-double-helix.mdg](01-dna-double-helix.mdg) | Two twisting backbones and colored base-pair rungs. Change helix step/turn counts together to keep rungs aligned. |
| [02-pyramidal-neuron.mdg](02-pyramidal-neuron.mdg) | Soma, recursive dendrites, a sheathed axon and terminal forks. Explore dendrite angles and child scale factors. |
| [03-fern-frond.mdg](03-fern-frond.mdg) | Recursive rachis and pinnae carrying paired filled pinnules. Change the `.90`/`.78` scale ratios and pinna angles. |
| [04-branching-coral.mdg](04-branching-coral.mdg) | Three recursive sea fans on a seabed. Change fan fork angles, colony placement and branch colors. |
| [05-mushroom-colony.mdg](05-mushroom-colony.mdg) | Five fruiting bodies with revolved caps, stems and radial gills. Edit radius/height points in CAP_MERIDIAN. |
| [06-sunflower-phyllotaxis.mdg](06-sunflower-phyllotaxis.mdg) | 233 seeds placed at the golden angle within two petal rings. Seed positions use `r=.075*sqrt(k)` and `angle=k*137.507764°`; literal placements supplement the reusable SEED rule. |
| [07-diatom-shell.mdg](07-diatom-shell.mdg) | A shell with 49 open compound-profile pores and rim ribs. Change pore radii or repeat counts while keeping contours separated. |
| [08-virus-capsid.mdg](08-virus-capsid.mdg) | Faceted capsomeres and radial three-lobed spikes. Fixed spiral-latitude orientations keep placements standalone; edit capsomere/spike shapes and colors. |
| [09-mycelium-network.mdg](09-mycelium-network.mdg) | Two colonies of recursively forked hyphae on a culture bed. Change branching angles, child scales or colony offsets. |
| [10-jellyfish-medusa.mdg](10-jellyfish-medusa.mdg) | A hollow revolved bell, radial canals, curled tentacles and oral ribbons. Edit BELL_MERIDIAN, tentacle turns or ribbon twist. |

These are visual interpretations, not anatomical reference models. Scenes are
static: the timeline does not imply biological growth. Recursive models stop
through shrinking scales and positive `minsize`; `maxiter` is only a guard.
Other scenes use finite repeats. Smaller minsize or larger repeats increase cost.
