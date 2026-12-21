# Fantasy scenes

Choose **Fantasy** in the gallery to explore these seven MDG scenes.

| Source | Composition | Reused construction |
| --- | --- | --- |
| 02-moonlit-portal.mdg | Moonweaver Gate: gold runes and stellar spirals around an open moon gate | Concentric annulus profiles, runes, obelisks, spiral beads |
| 03-crystal-sanctuary.mdg | Amethyst Reliquary: violet crystal crown and eight ceremonial shrines | One tapered hexagonal gem; cluster/shrine/shard rules |
| 04-fey-mushroom-grove.mdg | Lanterncap Hamlet: spotted mushroom houses and tiny lantern caps | One mushroom assembled from trunk/cap/window rules, scaled repeats |
| 05-arcane-observatory.mdg | Astral Cartographer: armillary sphere in a spired ritual pavilion | One ring at multiple orientations, pavilion bays and orbit beads |
| 06-jade-dragon.mdg | Jade Cloud Dragon: horned head, four clawed legs, mane and curling whiskers | Bounded curved tapered LINETO growth, repeated body steps and shared limb/claw rules |
| 07-highmere.mdg | Highmere, a castle on the water | Repeated towers with adjustable turrets and a working drawbridge |
| 08-atlantis.mdg | The Lost City of Atlantis, a 24-second dive past a manta ray and a submerged city | Seven radial districts, concentric terraces and spline camera tracks |

**The Lost City of Atlantis** opens with moving underwater light enabled. The scene pairs GLSL vertex and fragment shaders
for WebGL2 with a WGSL module for WebGPU. Press **Play** or seek to six seconds
for a view of the city from above. Enable the speaker beside the timeline
to hear the original stereo soundtrack. **Save scene** embeds the source,
shaders and recording in one portable file.

DRY is local to each portable scene: profile definitions and motifs are reused
through named rules, rotations and bounded repeats. No expanded per-instance
triangle data, downloaded assets, macros or engine changes. Unused kit rules are
removed. Small low-poly beads keep ornament inexpensive. RGB colors and authored
lights work with existing raster renderers; these scenes do not require textures.

The dragon borrows the **construction idea** of curved, tapering tube growth from
`../legacy/tendrils.mdg`. Its finite body layout and dragon anatomy are original;
the reference scene is unchanged. This dragon is static, with no stochastic branches.

Matching scene manifests carry titles, descriptions, tags and native rendered192px
thumbnails. Gallery provenance records source hashes; regenerate previews after
editing sources with `scripts/generate-gallery.mjs` (see webapp README).
