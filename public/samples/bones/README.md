# Nested joint animations

Nine standalone rigs using rigid meshes and nested rotation/translation tracks.
Choose a sample, press Play, or scrub the timeline. Every animation closes its
8-second cycle exactly. No inverse kinematics or blended skinning is involved.

| File | Moving bindings | Hierarchy and edits |
| --- | ---: | --- |
| 01-mechanical-centipede.mdg | 86 | Twelve spine joints, 24 three-hinge legs, neck and jaw. Edit SWAY_A/B for spine motion, LIFT_A/B for alternating hips, FLEX for knees/toes. |
| 02-kinetic-canopy.mdg | 64 | Animated trunk and six binary crown tiers (63 branch joints). Edit BEND_A/B for opening/twisting, or the .76 tier scale and 32-degree forks for the silhouette. |
| 03-clockwork-aviary.mdg | 80 | Four bird roots, each with two eight-joint wings and a three-joint tail. Edit FLAP_A/B for wing curvature, HOVER_A/B for formation motion, and TAIL_FAN for rudder motion. |
| 04-aurora-humanoid.mdg | 80 | AURORA: three spine joints, armored shoulders, elbows and wrists; ten three-joint digits; hip/knee/ankle chains and six toes; scanning eyes, jaw and antennae. Edit WAVE_SHOULDER/WAVE_ELBOW for the greeting, CURL_A/B/MIDDLE/TIP for finger motion, TORSO_TURN and HEAD_TILT for expression. |

Counts exclude static identity bone zero. Each named level has its own attached
track instance; descendants inherit all ancestor motion. Meshes use small capped
struts, pins and panels. Fixed scales and attributes keep geometry eligible for
GPU retention while poses animate. All keys use isolated POSE_KEY calls so they
are absolute and the final pose returns to the first.

Open, for example, `/?sample=bones/01-mechanical-centipede.mdg`.

## Five further explorations

| File | Hierarchy | Motion to edit |
| --- | --- | --- |
| 05-orbital-orrery.mdg | Sun root → orbit → planet tilt → moon | TURN/SWING/MOON orbital rocking |
| 06-clockwork-manta.mdg | Hover → four spar joints per wing; two tail hinges | FLAP_A/B and RUDDER swimming |
| 07-mechanical-lotus.mdg | Bloom root → eight three-link petals | OPEN/CURL unfolding |
| 09-concertina.mdg | Root sway → eight translating folds | EXPAND spacing and SWAY |
| 10-pendulum-mobile.mdg | Top beam → two hangers → two tiers → four weights | ROCK/SWING balance |

These five rigs use retained rigid geometry and loop every eight seconds.
They reuse local profile, rod, ring, pin and panel rules. Each source contains
all the resources it needs.

Excluding the identity bone, the orrery uses 10 moving bindings, the manta 11,
the lotus 25, and the concertina and mobile 9 each. All five stay below the
20,000-triangle budget. Small gaps show how the concertina's rigid plates move.
