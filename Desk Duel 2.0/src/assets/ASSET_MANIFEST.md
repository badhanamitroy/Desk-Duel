# Asset manifest

All entries are copies. Original source files remain under D:\Desk Duel\PenFightBrowser.

| 2.0 path | Source | Current or planned use |
|---|---|---|
| backgrounds/English Classroom.png | src/assets/backgrounds/English Classroom.png | Level 1 classroom |
| backgrounds/Geography Classroom.png | src/assets/backgrounds/Geography Classroom.png | Level 2 classroom |
| backgrounds/Art Class.png | src/assets/backgrounds/Art Class.png | Level 3 classroom |
| backgrounds/Maths Classroom.png | src/assets/backgrounds/Maths Classroom.png | Level 4 classroom |
| backgrounds/Biology Labroom.png | src/assets/backgrounds/Biology Labroom.png | Level 5 classroom |
| backgrounds/Physics Labroom.png | src/assets/backgrounds/Physics Labroom.png | Level 6 classroom |
| backgrounds/Table.png | src/assets/backgrounds/Table.png | Canvas table surface and polygon boundary reference |
| Refferences/* | matching files under src/assets/Refferences/ | Interface and blockade references for later phases |
| 3D pens/*.glb | matching files under src/assets/3D pens/ | Source geometry for the seven configured pen models in src/pen-config.json |
| Logo and icon/* | matching files under src/assets/Logo and icon/ | Branding and browser icons |
| Badhan Roy.png | src/assets/Badhan Roy.png | Developer portrait |
| src/sprites/*.png | matching files under parent src/sprites/ | Canvas pen rendering, selected through src/pen-config.json |
| src/assets/legacy/wood.png | DeskDuel.html, embedded DESK_ASSETS.wood | Preserved baseline desk texture |
| src/assets/legacy/art.jpg | DeskDuel.html, embedded DESK_ASSETS.rooms.art | Preserved baseline campaign artwork |
| src/assets/legacy/physics.jpg | DeskDuel.html, embedded DESK_ASSETS.rooms.physics | Preserved baseline campaign artwork |
| src/assets/Audios/* | Already present in the 2.0 directory before this phase | Round, crowd, strike and applause audio for later use |

The source directory is spelled Refferences. No source assets were renamed or optimized. The six classroom backgrounds and Table.png are served as static assets by the Render Node service. Phase 2 leaves the original source files unchanged.
| src/blockade-config.json | Fixed Level 1–6 layouts measured from supplied reference images | Shared config for visual and collision geometry |

| src/pen-config.json | Seven model bounds, sprite mappings, neutral attributes, and campaign unlocks | Shared build, profile, online, and physics config |
