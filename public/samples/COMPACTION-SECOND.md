# Compact model representations — second batch

Five additional models, disjoint from the [first batch](COMPACTION.md).
Physical counts include comments and blank lines, with a final newline.

| Model | Before | After | Saved | Reduction |
| --- | ---: | ---: | ---: | ---: |
| `chemistry/06-diamond-cubic.mdg` | 138 | 94 | 44 | 31.9% |
| `chemistry/09-silicon-carbide.mdg` | 141 | 97 | 44 | 31.2% |
| `sacred-geometry/04-metatrons-cube.mdg` | 135 | 94 | 41 | 30.4% |
| `sci-fi/10-holographic-star-map.mdg` | 130 | 82 | 48 | 36.9% |
| `sacred-geometry/10-yantra-inspired-relief.mdg` | 158 | 142 | 16 | 10.1% |
| **Total** | **702** | **509** | **193** | **27.5%** |

Nonblank noncomment counts strip each // tail and count nonempty trimmed lines.
These sources contain no block comments.

| Model | Before | After | Saved |
| --- | ---: | ---: | ---: |
| `chemistry/06-diamond-cubic.mdg` | 131 | 85 | 46 |
| `chemistry/09-silicon-carbide.mdg` | 132 | 86 | 46 |
| `sacred-geometry/04-metatrons-cube.mdg` | 131 | 88 | 43 |
| `sci-fi/10-holographic-star-map.mdg` | 127 | 78 | 49 |
| `sacred-geometry/10-yantra-inspired-relief.mdg` | 154 | 137 | 17 |
| **Total** | **675** | **474** | **201** |

## Construction changes

- **Diamond and silicon carbide:** replace 86 explicit link placements with 16
  bond seeds distributed by Cartesian products of two-frame cell tracks. Different
  products handle complete cells and boundary planes/rows separately. Existing
  continuation atom assemblies, orientations and all finite neighbors remain.
- **Metatron's Cube:** repeated connector sectors generate the complete graph.
  Rotations preserve the actual six-sided tube cross-sections as well as endpoints.
  Links whose phase prevents a sixfold orbit remain in smaller or individual
  groups. All 78 links, 13 node rings, widths and caps remain.
- **Holographic star map:** five eight-vertex circular profile tables become
  translated/scaled uses of one unit OCTAGON rule. Its zero-angle first sample
  preserves the old profile phase. Curve paths and recursive constellation remain.
- **Yantra-inspired relief:** one PETAL_HALF rule replaces two identical lists of
  twenty relative line steps. `2*{} \ PETAL_HALF {}` passes the previous half's
  exit frame into the next half. All forty segments and the shared path remain.

The reductions come from reusable geometry and native transformations, without
resolution reductions or packing coordinate lists onto long lines. No engine,
API or legacy implementation changes are needed. Models keep the same cameras,
lights, palette, profile sample counts and triangle counts.

## Verification

Original source hashes, line counts, emitted primitives/profiles/paths, triangle
counts and bounds were captured before edits in
modeler-v2/test/fixtures/compact-samples-second. Tests preserve multiplicity,
endpoint attributes, posed tube cross-sections/normals, triangle grouping,
contour samples/caps and unchanged views, plus deterministic seek/recompile and
exact five-buffer equality with doubled maxiter. Reversing a round link is
allowed only when its posed geometry and endpoint attributes agree.

Actual WebGL2 selector/direct-URL before/after captures check the five existing
entries. Open any through the selector or `/?sample=<path above>`.
