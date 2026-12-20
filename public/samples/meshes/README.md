# Original mesh fixtures

These small meshes were authored for modeler.js and are distributed under the
project license. They have no third-party dependencies or imported materials.

- `pyramid.obj`: six triangles after triangulation; complete UVs, generated normals.
- `tetrahedron.stl`: four ASCII STL facets; normals are derived from vertex winding.
- `uv-panel.obj`: one OBJ quad with UVs and an explicit normal, for texture checks.
- `imported-meshes.scene.json`: gallery demo with two named mesh resources and
  repeated pyramid placement. Appearance and transforms come from the MDG source.

Source units, axes and origin are preserved. In Assets, choose a name and OBJ/STL
file, then click **Add mesh**. Copy its reference into a rule, for example:

```mdg
MESH("Pyramid") { x -1 s .5 R .2 G .65 B .95 }
```

OBJ supports positions, normals, 2D UVs and simple planar polygon faces, including
negative indices. Missing normals are generated. MTL files, imported material
assignments and vertex colors are not imported. Use the existing MATERIAL syntax;
textured OBJ needs complete UVs and a raster backend. STL has no UVs.

ASCII and binary STL are supported. Each file is limited to 16 MiB and 100,000
triangles; a scene accepts at most 16 meshes and 200,000 source triangles, with
200,000 expanded mesh triangles per build. Malformed or unsupported geometry
produces a diagnostic. **Save scene** embeds the original bytes and format.
