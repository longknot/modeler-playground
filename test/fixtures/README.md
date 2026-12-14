# Webapp feature fixtures

SPEC-0830 separates regression witnesses from the editable public gallery.
`sample-library.ts` and `public/samples/` are a frozen, curated feature catalog
captured on 2026-12-14. They exercise cameras/animation, fonts, parameters,
materials, environments, textures, meshes, gallery loading and failure recovery.
They are never refreshed from live content during builds or tests. Change them
only intentionally with the relevant feature assertions reviewed. The browser
fixture build shares the actual shipped UI fonts/icons (including their licenses),
but uses these sources/manifests/dependencies and a separate `test-dist/` output.

Library-only geometry, dynamic and retained-pose regressions live under
modeler-v2/test/fixtures/regression-public, with migrated tagged tests. The live
webapp gallery is audited separately by scene/gallery.test.ts (metadata, hashes,
rendered PNGs) and scene/sample-compilation.test.ts (resources and compilation).
No artwork name, exact category count or anatomy is a permanent gallery contract.
