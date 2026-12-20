# Material texture demos

Open a scene in the gallery with WebGL2 or WebGPU raster. Both use the shared
preview lights. Save scene embeds all images for sharing.

- [Earth and Moon](../nature/earth-moon.scene.json) wraps two maps around two `BALL`s.
  The Moon inherits the orbit’s rotation, keeping the center of its map facing
  Earth. Seek to 18 seconds to see the Moon pass in front of Earth. Clamp
  keeps the north and south poles separate.
- [Material texture quads](material-quads.scene.json) compares nearest filtering
  and clamped quadrants with linear filtering and repeated tiles.
- [UV ribbon](uv-ribbon.scene.json) declares U at each profile endpoint and
  accumulates V along 24 segments. Its material repeats the tile twice across
  the ribbon and four times along its length.

U grows left to right and V grows bottom to top. All images are opaque sRGB.
The 1024×512 Earth map uses the land outlines in `nature/from-atom-to-galaxy.mdg`,
sampled from [Natural Earth 1:110m land](https://www.naturalearthdata.com/downloads/110m-physical-vectors/110m-land/).
Terrain colors, clouds, and the 512×256 lunar crater map are procedural
illustrations. Sizes and distances are illustrative. The two 64×64 test images
`quadrants.png` and `tiles.png` are original procedural patterns.
