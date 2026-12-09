# G-Force #19013 FTC Simulator

A browser-based 3D practice simulator for FTC games, made by team G-Force #19013.
It is plain HTML, CSS and JavaScript (ES modules). There is no build step and no backend, and it runs on GitHub Pages as-is.

It is an **unofficial practice tool**, not a *FIRST* product. Scores are practice estimates for one robot, with no opponents and no fouls.

## Pages

| Page | What it is |
|---|---|
| `index.html` | Intro and main menu: Play, Season select, Drive robot, Draw a path, Challenges, Build a field, Robot setup, Leaderboard, Settings |
| `seasons/biobuzz.html` | BIOBUZZ (2026–27) |
| `seasons/decode.html` | DECODE (2025–26) |
| `seasons/into-the-deep.html` | INTO THE DEEP (2024–25) |
| `seasons/centerstage.html` | CENTERSTAGE (2023–24) |

Each season page takes these URL options:
- `?mode=drive|path|match|challenge|build`
- `&alliance=red|blue`
- `&challenge=sprint|blitz|auto|park`
- `&field=official` (default), `&field=<saved field id>`, `&field=new-official` (new editable copy) or `&field=new-blank` (new blank field)

## Features

- **3D field per season**, built with Three.js 0.170 (loaded from the jsDelivr CDN) from the official game manuals. Each season page loads only its own field and rules file.
- **Drivable, configurable robot** (Robot setup, on every season page and in the main menu):
  - width, length, height (also the collision footprint), mecanum or tank, wheel diameter, top speed, turn speed, acceleration and weight;
  - mechanisms: intake (with a capacity), outtake, arm, lift, claw and a deployable custom attachment, each drawn on the 3D robot and usable from the keyboard, controller and touch;
  - several saved robots, shared by every season, with export/import as JSON. The default robot is read-only (duplicate it to edit);
  - season limits are shown as warnings: the 18 × 18 × 18 in starting size and each season's possession limit from its manual (official pieces keep that limit; the intake capacity applies to custom objects).
- **Five cameras**: top-down, third-person, follow, free (drag to orbit, right-drag to pan, wheel to zoom) and cinematic.
- **Keyboard controls**: WASD/arrows to drive, Q/E to rotate, Shift to boost, Space to stop, R to reset, F intake, G score, H alternate score, C camera, Esc pause, X interact, M activate the selected mechanism, N next mechanism (previous mechanism has no key until you set one), U/J lift, I/K arm, V claw, T attachment, B emergency stop. All keys can be remapped in Settings.
- **Controllers** (Xbox, DualShock, DualSense, generic USB / Bluetooth pads) through the browser's Gamepad API:
  - default mapping: left stick move, right stick rotate, RT accelerate, LT reverse/brake (analog), A interact/confirm, B back, X activate mechanism, Y camera, LB previous mechanism, RB boost, D-pad up/down move the selected mechanism (D-pad navigates menus), View/Share emergency stop, Start pause;
  - every action can be remapped (one button per action), axes remapped, stick and trigger dead zones and sensitivity, inversion, stick calibration (drift correction);
  - a controller test screen with the controller name and type, raw axes/buttons, processed output and the mapped actions being pressed;
  - safety: connect/disconnect detection and hot-plugging; the robot stops at once on disconnect (and a match pauses); after connecting, reconnecting or closing a menu the controller is ignored until every stick, trigger and button is released, so nothing moves unexpectedly; while a dialog is open the controller navigates it and never drives; an emergency stop that latches until pressed again;
  - keyboard, touch and controller work at the same time; their inputs are added and clamped, so using two at once never exceeds full speed.
- **Touch controls**: two on-screen sticks plus Intake/Score/Alt/Stop buttons. They show automatically on touch screens; you can switch them on or off in Settings.
- **Path drawing** in the top-down view:
  - add, insert, drag and delete waypoints;
  - straight or spline curves, a heading at each waypoint, undo/redo;
  - a collision pre-check that marks blocked parts of the path in red.
  - Paths are saved per season in this browser. You can rename, duplicate and delete them.
  - **Play** drives the 3D robot along the path (pure-pursuit follower), with pause/resume/stop/restart, speed control, progress and collision warnings. A saved path can also run the AUTO period of a match.
- **Matches**: a countdown, then 30 s AUTO, an 8 s transition and 2:00 TELEOP. Each season has its own scoring and end-game cues. The results screen shows a points breakdown and a practice ranking-point check.
- **Challenges** on every season:
  - checkpoint sprint;
  - 60 s scoring blitz;
  - 30 s autonomous;
  - precision park (uses a custom parking zone if the field has one).
- **Custom field builder** on every season (Build field tab):
  - field modes: **Official** (read-only, always as built from the manual), **Custom** (an editable copy: the official field plus your objects) and **Blank** (tiles, walls and alliance areas only, no season pieces or scoring). Customising the official field always creates a separate copy;
  - "+ ADD CUSTOM ELEMENT" library: block, cube, rectangle, cylinder, cone, sphere, ramp, platform, wall, barrier, pole, obstacle, goal, basket, scoring zone, custom scoring object, custom game element, starting zone, parking zone, trigger zone, course checkpoint, gate, spinner, conveyor and a blank custom object; "Save to my objects" keeps your own objects for every field and season;
  - editing in the real 3D view (top-down or 3D orbit): click to select (outline and footprint highlight), drag to move with a 1/3/6/12 in grid or free placement (Alt), rotation ring, resize handles that keep the opposite edge fixed, a height handle, arrow-key nudge, Q/E rotate, Ctrl+Z / Ctrl+Y undo/redo, Ctrl+D duplicate, Del delete, zoom buttons or the mouse wheel;
  - a collision preview turns the selection red and lists what it overlaps (other objects, official structures, the robot, the walls);
  - a property panel for the selected object: name, type, width/depth/height, colour, material, position X/Y/Z, rotation, visibility, collision, body (static, movable, pushable), mass, pick-up, scoring object, points, tag, and goal / zone / trigger / mechanism settings;
  - goals: enabled/disabled, accepted tag, points per object or a bonus when a required number is reached, and an optional rim-height check against the robot's reach (lift/arm);
  - scenarios: type (free play, timed, target score, checkpoint course), time limit, target, robot start position and notes; "Play this scenario" runs it as a challenge with a local leaderboard entry;
  - fields are saved per season in this browser and can be renamed, duplicated, deleted and exported/imported as JSON (imports are validated and every value is clamped). A clear SAVE button (and Ctrl+S) saves; unsaved changes are kept as a local draft and offered for recovery the next time the field opens.
- **Custom interactions** (custom objects run in the same simulation as the season):
  - static objects block the robot and the season's pieces; raised objects (Y at or above the robot's height) can be driven under;
  - movable objects slide when hit; pushable objects only move while pushed, and slow the robot by the weight ratio (robot weight ÷ robot + object weight);
  - pick-up with the intake (up to its capacity) or the claw (one object); release into a goal in front of the robot scores; elsewhere the object is put down;
  - loose scoring objects pushed into a floor goal count automatically;
  - scoring zones count objects inside, and parking zones give points when at least half the robot is inside, at the end of each period (and at the end of a scenario);
  - trigger zones fire when the robot drives in: give points, open/close a gate or show/hide another object, course checkpoints in order, finish line, or a message;
  - gates open and close with Interact (within 16 in) or a trigger; spinners rotate and push the robot; conveyors carry the robot and loose objects; ramps and platforms raise the robot (and its reach).
- **Local leaderboard and progress**, saved in `localStorage` (prefix `gforce-sim:`). Nothing is uploaded.
- **Exports**:
  - high-resolution PNG of the top-down view or the current 3D view, with team branding;
  - WebM video recording (MediaRecorder) with branding and the season title. If the browser can't record, it says so.
- **Settings**: graphics quality, shadows, performance mode, sensitivity, top speed, default camera, sound (synthesized with WebAudio, not official sounds), fullscreen, keyboard and controller mapping. Drivetrain and robot size are in Robot setup.
- **Workspace**: the field, builder, robot setup, controller test, path drawing, free drive, matches, challenges and scenarios are tabs and dialogs of one season page, so switching between them keeps your work. Switching to another field saves the current one first.

## Sources

Field layouts and scoring come from the official manuals. Each season page links to its manual under **Field info**, which also lists every approximation.
- BIOBUZZ: 2026–2027 BIOBUZZ Competition Manual (https://ftc-resources.firstinspires.org/ftc/game/cm-html)
- DECODE: 2025–2026 DECODE Competition Manual (https://ftc-resources.firstinspires.org/ftc/archive/2026/game/cm-html)
- INTO THE DEEP: 2024–2025 INTO THE DEEP Competition Manual (https://ftc-resources.firstinspires.org/ftc/archive/2025/game/cm-html)
- CENTERSTAGE: 2023–2024 Game Manual Part 2 – Traditional Events, Rev 1.2 (https://firstinspires.blob.core.windows.net/ftc/2023-24/game-manual-part-2-traditional.pdf)

## What is approximated or not simulated

General:
- Positions the manuals only give as drawings were measured off those drawings. Expect a few inches of difference from a real field.
- The default robot is a generic 17.5 in square practice robot, not a model of any real G-Force robot. Physics is 2D, on the floor plane: there is no climbing physics or real ball flight, and robot height limits under official structures are not enforced. Launches, scoring and climbs are animations triggered by position and facing rules.
- Custom objects use the same 2D floor physics: they slide, are pushed and block, but they do not tip over, roll, bounce or stack physically. Objects keep their rotation when pushed. Heights are used for goal reach checks, ramps/platforms and driving under raised objects. Custom objects do not push the season's own game pieces.
- In a Custom (copy) field, the official structures cannot be moved or deleted individually; your objects are added on top of them. Use a Blank field for a fully custom layout.
- Physical controllers were not available while this was built. Controller support was tested with simulated Gamepad API devices (Xbox, DualSense, DualShock and generic IDs) in Chromium, not with real hardware. Real pads can report different axis or button numbers; use the test screen and remapping to fix that.
- Scoring covers one robot. Fouls, opponents and the alliance partner are not simulated.
- Start positions are practice positions chosen for the simulator.
- Precision park: where the park zone is narrower than the robot (BIOBUZZ loading zone, INTO THE DEEP observation zone), the challenge needs at least half the robot inside.

Per season (also shown in-app under Field info):
- **BIOBUZZ**:
  - The number of elements that tips a HIVE is a simulator assumption (6), because the manual describes a physical tip.
  - The manual defines no launch zone. The simulator allows launches within 80 in of your HIVE while facing it.
  - HIVE geometry is simplified.
- **DECODE**:
  - The GOAL, RAMP, GATE, BASE and SPIKE MARK positions were measured from the reference drawing.
  - The GOAL is a corner prism.
  - Any launch from a LAUNCH ZONE while facing your GOAL counts as entering it.
- **INTO THE DEEP**:
  - Basket mounting, observation zone outline and outriggers were placed from drawings.
  - Submersible samples are randomly scattered.
  - ASCENT is an animation.
  - Clipping a specimen is done by a "human player" in the observation zone.
- **CENTERSTAGE**:
  - Measured from Appendix B/C drawings ("for reference only").
  - Backdrop slots are simple rows of 6 and 7.
  - The drone always flies 100 in straight ahead.
  - Mosaics and the Team Prop are not detected.

## Browser support

Developed and tested in a Chromium browser (the Claude desktop app's built-in browser, which is Chromium-based). Chrome and Edge are the targets. WebGL is required.

WebM recording needs MediaRecorder and `canvas.captureStream`. Where they are missing, for example in some Safari versions, the app shows a message instead of recording.

## Adding a future season

1. Create `js/seasons/<id>.js`, following the existing season files: metadata, `build(kit)`, `fieldInfo`, and `createRules(ctx)` returning setup/preload/intake/score/periodEnd/hud.
2. Copy one of the `seasons/*.html` pages and change the import and titles.
3. Add the season to the `SEASONS` list in `js/menu.js`, and add a 360×360 top-down preview image at `assets/previews/<id>.jpg`.

## Files

```
index.html                 main menu
seasons/*.html             one page per season
css/sim.css                all styles (the main site's dark theme with lime accents)
assets/gforce-logo.png     the team logo (copied from the main site's image)
assets/previews/*.jpg      top-down renders of each field, for the menu
js/app.js                  season page app (modes, HUD, match, challenges, exports)
js/menu.js                 main menu
js/scene.js, camera.js     renderer, field-building kit, cameras
js/physics.js, robot.js    2D collisions, configurable robot model, drive and mechanisms
js/robot-config.js         robot configurations, season warnings, Robot setup dialog
js/keyboard.js, gamepad.js, touch.js   input
js/path-planner.js, path-simulator.js   path editor and follower
js/scoring.js, challenges.js           pieces, match clock, challenges
js/screenshot.js, recording.js         PNG and WebM export
js/sound.js, storage.js, ui.js         sound, localStorage, dialogs/settings
js/seasons/*.js            one file per season (field + rules)
js/custom/model.js         custom object model, library and validation (no 3D code)
js/custom/objects.js       custom object meshes and footprints
js/custom/layer.js         custom objects in the simulation (physics, pick-up, goals, zones, triggers, mechanisms)
js/custom/builder.js       the 3D field editor and its panel
js/custom/fields.js        saved fields, scenarios, drafts, templates, JSON import/export
```
