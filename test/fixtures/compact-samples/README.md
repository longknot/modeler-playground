# Original sample witnesses

Captured once, before SPEC0520 rewrites, from the five original webapp sources.
Each JSON records source SHA256, physical/noncomment line counts, camera/light
source declarations, emitted primitives/profiles, native triangle count and
bounds. These are geometry witnesses, not duplicate application programs.

Do not regenerate these fixtures from the compacted models. Tests compare
coordinates/attributes within1e-6 while preserving primitive multiplicity and
profile sample order, contour topology and triangle counts. Native atom frames
are preserved in the implementation; hexagonal profile roll is equivalent only
by integer60-degree rotations. The report lives in webapp/public/samples/COMPACTION.md.
