# Material texture demos

Open `material-quads.scene.json` or `uv-ribbon.scene.json` in the webapp.
Both scenes select WebGPU raster and use the shared preview lighting rig.

- The quads use separate material image bindings: nearest/clamped quadrants and
  linear/repeated tiles.
- The open swept ribbon declares U at each profile endpoint and accumulates V
  along its 24 segments. Its material repeats the image twice across and four
  times along the ribbon; the repeat sampler interpolates across image boundaries.

`quadrants.png` and `tiles.png` are original procedural 64×64 opaque sRGB RGBA
images authored for these examples, with no external image dependencies. U grows
left to right; V grows bottom to top. Save scene embeds all resources for sharing.
