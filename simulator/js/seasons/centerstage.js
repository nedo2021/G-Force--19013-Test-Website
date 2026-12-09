// CENTERSTAGE (2023–24) — field, staging and scoring.
// Source: 2023–2024 FIRST Tech Challenge Game Manual Part 2 – Traditional Events, Revision 1.2 (10/11/2023),
// sections 4.2–4.4 and Appendices B–C.
import * as THREE from 'three';
import { COLORS } from '../scene.js';
import { boxPoly } from '../physics.js';
import { piecesInReach, holdPiece, takeHeld, dropPiece, inZone, angleTo, pieceTouchesZone } from '../scoring.js';

const H = 72;
const TRUSS_Z = 12;                                     // centre of tile row 3 (Appendix B-1)
const POSTS = [-67.1, -45.6, -23.1, 23.1, 45.6, 67.1];  // spacing 21.5 / 22.5 / 46.25 / 22.5 / 21.5 (C-5)
const BD_W = 25.625;
const BACKDROP_X = { blue: -H + 22.5 + BD_W / 2, red: H - 22.5 - BD_W / 2 }; // 22.5 in from the side wall (C-1)
const PIX = { white: 0xf4f4f4, yellow: 0xffd21a, green: 0x2fd35a, purple: 0x9b4dff };
const SET_LINES = [12.375, 19, 25.75];                  // set line heights above the tiles (C-3)
const ROW0 = 7.25, ROW_STEP = 2.25;                     // lowest / highest pixel rows at ~7.25 / ~29.75 in (C-2)
// Spike-mark tiles: B2, B4 (blue) and E2, E4 (red). Columns A–F left→right; rows 1–6 audience→rear.
const SPIKE_TILES = { blue: [[-36, 36], [-36, -12]], red: [[36, 36], [36, -12]] };

export default {
  id: 'centerstage',
  name: 'CENTERSTAGE',
  year: '2023–24',
  title: 'CENTERSTAGE · 2023–24',
  manual: {
    label: '2023–2024 Game Manual Part 2 – Traditional Events (Rev 1.2)',
    url: 'https://firstinspires.blob.core.windows.net/ftc/2023-24/game-manual-part-2-traditional.pdf',
  },
  layout: { left: 'blue', right: 'red', allianceArea: { w: 96, d: 54 } },
  timing: { auto: 30, transition: 8, teleop: 120 },
  cues: [{ at: 30, label: 'END GAME — last 30 s: drones, suspend, park' }],
  capacity: 2,
  facts: [
    '12 × 12 ft field; from the audience the red Alliance Station is on the right (4.3 Playing Field).',
    'Backstage ~72 × 23 in under each Backdrop; Backdrop ~25⅝ in wide, 30° lean, top ~35 in; set lines at ~12⅜, ~19 and ~25¾ in (definitions, C-1, C-2, C-3).',
    'Trusses + Stage Door across tile row 3; post spacing 21½ / 22½ / 46¼ / 22½ / 21½ in; Rigging ~23½ in to the top, lowest pipe ~14 in (C-5, C-6).',
    'Spike Marks: 1 × 12 in, three each in tiles B2, B4, E2, E4 (left, center, right from the Alliance Station) (definitions).',
    'Wings: corner triangles ~23 × 23 in on the audience side (C-8). Landing Zones 1–3: 144 × 24 in each, outside the audience wall (definitions).',
    'Pixels: hexagons 3 in across, 0.5 in thick. Six stacks of five white Pixels on the field, ~11 in apart (4.4.1, C-11).',
    'Starting: blue in tile A2 or A4, red in F2 or F4, touching the wall by the Alliance Station; preload one yellow and/or one purple Pixel (4.4.1).',
    'Timing: 30 s Autonomous, 8 s transition, 2:00 Driver-Controlled; End Game = last 30 s (4.3).',
    'Auto: park Backstage 5; Backdrop Pixel 5; Backstage Pixel 3; purple Pixel on the randomized Spike Mark 10 (20 with Team Prop); yellow Pixel in the matching Backdrop spot 10 (20 with Team Prop) (4.4.2).',
    'Driver-Controlled: Backdrop 3, Backstage 1, Mosaic 10, Set Bonus 10 per line (max 30). End Game: Suspended 20 or park Backstage 5; Drone in Landing Zone 1/2/3 = 30/20/10 (4.4.3, 4.4.4). Penalties: minor 10, major 30.',
  ],
  approximations: [
    'Positions were measured off the manual\'s Appendix B/C drawings, which the manual itself calls "for reference only"; expect a few inches of difference from a real field.',
    'Backdrop Pixel slots use simple alternating rows of 6 and 7; the real hexagonal grid and pixel physics are not modelled.',
    'Drone flight is a simulator assumption: it always flies 100 in straight ahead of the robot. It must cross the Truss line to count.',
    'Alliance Station size is not given in Part 2; the drawn area is illustrative.',
  ],
  notSimulated: [
    'Mosaics (Artist Bonus) are not detected.',
    'Team Prop (only the white-Pixel randomization: 10-point values are used).',
    'Height limits under the Trusses/Stage Door, fouls and other robots.',
  ],
  controls: [
    'Intake (F): pick up a Pixel in front of the robot or the top Pixel of a white stack (max 2). In your Wing, the human player hands you a Pixel from Pixel Storage.',
    'Score (G): in your Backstage facing the Backdrop → place a Pixel on the Backdrop. With no Pixel in End Game → launch the Drone (must be on the Backdrop side of the Truss, facing the audience).',
    'Alt (H): drop a Pixel on the floor (e.g. purple on the Spike Mark, or into Backstage). Under your Rigging in End Game with no Pixel → Suspend.',
  ],

  build(kit) {
    kit.base(this.layout);
    for (const a of ['blue', 'red']) {
      const s = a === 'blue' ? -1 : 1, col = COLORS[a];
      // Backstage tape (C-1): line 23 1/8 in from the rear wall out to 58 3/8 in, then diagonal to the wall
      const pts = [[s * H, -H], [s * H, -H + 23.125], [s * (H - 58.375), -H + 23.125], [s * (H - 70.25), -H]];
      kit.zone('backstage' + a, pts, { color: col, opacity: 0.14, label: 'BACKSTAGE' });
      // Backdrop: board leaning back 30°, bottom ~20 in from the wall, top ~35 in high
      const bx = BACKDROP_X[a];
      const board = new THREE.Mesh(new THREE.BoxGeometry(BD_W, 37, 0.8), kit.mat(0x2a2c30));
      board.position.set(bx, 3 + 16, -H + 20.1 - 8.5); board.rotation.x = -Math.PI / 6; board.castShadow = true; kit.root.add(board);
      const frame = new THREE.Mesh(new THREE.BoxGeometry(BD_W + 1.5, 38, 0.5), kit.mat(col));
      frame.position.copy(board.position).add(new THREE.Vector3(0, 0, -0.5)); frame.rotation.x = board.rotation.x; kit.root.add(frame);
      for (const y of SET_LINES) {
        const ln = new THREE.Mesh(new THREE.BoxGeometry(BD_W - 1, 0.35, 0.2), new THREE.MeshBasicMaterial({ color: 0xffffff }));
        ln.position.set(bx, y, backdropZ(y) + 0.5); ln.rotation.x = -Math.PI / 6; kit.root.add(ln);
      }
      for (const sx of [-1, 1]) kit.pipe([bx + sx * 11, 0, -H + 2], [bx + sx * 11, 33, -H + 4], 0.5, 0x9aa0a6);
      kit.collidePoly(boxPoly(bx, -H + 10.6, BD_W + 1, 21.2), `${a} Backdrop`);
      for (let i = -1; i <= 1; i++) kit.tagPanel('', bx + i * 7, 4.5, backdropZ(4.5) + 0.7, 0, 2.5).rotation.x = -Math.PI / 6;
      kit.label(`${a.toUpperCase()} BACKDROP`, bx, 42, -H + 6, { size: 3.2 });
      // Spike Marks (left / center / right from the Alliance Station)
      for (const [tx, tz] of SPIKE_TILES[a]) {
        const inner = tx - s * 11.5; // far edge from the station (toward the field centre)
        kit.tape([[inner, tz - 6], [inner, tz + 6]], col, 1);
        kit.tape([[inner, tz - 11.5], [inner + s * 12, tz - 11.5]], col, 1);
        kit.tape([[inner, tz + 11.5], [inner + s * 12, tz + 11.5]], col, 1);
      }
    }
    // Wings (C-8): red Wing in the audience-left corner, blue Wing in the audience-right corner (B-1)
    kit.zone('wingred', [[-H, H], [-H, H - 23], [-H + 23, H]], { color: COLORS.red, opacity: 0.16, label: 'RED WING' });
    kit.zone('wingblue', [[H, H], [H, H - 23], [H - 23, H]], { color: COLORS.blue, opacity: 0.16, label: 'BLUE WING' });
    // Trusses + Stage Door
    for (let i = 0; i < POSTS.length; i++) {
      const x = POSTS[i];
      for (const dz of [-10, 10]) {
        kit.pipe([x, 0, TRUSS_Z + dz], [x, 24, TRUSS_Z], 0.65, 0x9aa0a6);
        kit.world.addCircle(x, TRUSS_Z + dz, 1.6, 'Truss leg');
      }
    }
    const blueTruss = [POSTS[0], POSTS[2]], redTruss = [POSTS[3], POSTS[5]];
    kit.pipe([blueTruss[0], 23.5, TRUSS_Z], [blueTruss[1], 23.5, TRUSS_Z], 0.66, COLORS.blue);
    kit.pipe([redTruss[0], 23.5, TRUSS_Z], [redTruss[1], 23.5, TRUSS_Z], 0.66, COLORS.red);
    kit.pipe([POSTS[0], 14.5, TRUSS_Z + 4], [POSTS[2], 14.5, TRUSS_Z + 4], 0.5, COLORS.yellow);
    kit.pipe([POSTS[3], 14.5, TRUSS_Z + 4], [POSTS[5], 14.5, TRUSS_Z + 4], 0.5, COLORS.yellow);
    kit.pipe([POSTS[2], 23.5, TRUSS_Z], [POSTS[3], 23.5, TRUSS_Z], 0.66, COLORS.yellow);
    kit.pipe([POSTS[2], 14.5, TRUSS_Z + 3], [POSTS[3], 14.5, TRUSS_Z + 3], 0.5, COLORS.yellow);
    kit.label('STAGE DOOR', 0, 30, TRUSS_Z, { size: 3 });
    kit.label('BLUE TRUSS', -45, 30, TRUSS_Z, { size: 3 });
    kit.label('RED TRUSS', 45, 30, TRUSS_Z, { size: 3 });
    // white Pixel stack tape (6 in) at the audience wall, stacks ~11 in apart (C-11)
    for (const c of [-24, 24]) for (const d of [-11, 0, 11]) kit.tape([[c + d, H - 6], [c + d, H]], COLORS.white, 1);
    // Landing Zones outside the audience wall (144 × 24 in each)
    for (let i = 0; i < 3; i++) {
      kit.tape([[-H, H + 24 * (i + 1)], [H, H + 24 * (i + 1)]], COLORS.white, 1, -0.55);
      kit.label(`LANDING ZONE ${i + 1}`, 0, 2, H + 12 + 24 * i, { size: 2.6 });
    }
    return {
      startPoses: [
        { alliance: 'blue', label: 'Blue · tile A4 (Backdrop side)', x: -63, z: -12, h: -Math.PI / 2 },
        { alliance: 'blue', label: 'Blue · tile A2 (Wing side)', x: -63, z: 36, h: -Math.PI / 2 },
        { alliance: 'red', label: 'Red · tile F4 (Backdrop side)', x: 63, z: -12, h: Math.PI / 2 },
        { alliance: 'red', label: 'Red · tile F2 (Wing side)', x: 63, z: 36, h: Math.PI / 2 },
      ],
      checkpoints: [[-36, 36], [0, 30], [0, -6], [36, -36], [36, 36], [-36, -36]],
      parkZone: { red: 'backstagered', blue: 'backstageblue' },
    };
  },

  createRules(ctx) {
    const { kit, pieces, match } = ctx;
    const st = {};
    const own = () => ctx.alliance;
    const pixel = (c, x, z, y) => pieces.add({ kind: 'hex', color: PIX[c], type: c, x, z, y, r: 1.6, meta: {} });

    return {
      setup() {
        st.board = { red: [], blue: [] };
        st.stacks = [];
        for (const c of [-24, 24]) for (const d of [-11, 0, 11]) {
          const stack = [];
          for (let i = 0; i < 5; i++) { const p = pixel('white', c + d, H - 3, 0.25 + i * 0.5); p.locked = true; stack.push(p); }
          st.stacks.push(stack);
        }
        st.storage = { red: ['white', 'white', 'green', 'purple', 'yellow', 'white', 'green', 'purple', 'white', 'yellow'], blue: ['white', 'white', 'green', 'purple', 'yellow', 'white', 'green', 'purple', 'white', 'yellow'] };
        // randomization: one Spike Mark (left/center/right) per side, marked by a white Pixel (Team Prop not simulated)
        st.rand = ['left', 'center', 'right'][Math.floor(Math.random() * 3)];
        st.spikeTarget = {};
        for (const a of ['red', 'blue']) {
          const s = a === 'blue' ? -1 : 1;
          st.spikeTarget[a] = SPIKE_TILES[a].map(([tx, tz]) => {
            const inner = tx - s * 11.5;
            // from the station: blue faces +x (left = −z), red faces −x (left = +z)
            const leftZ = a === 'blue' ? tz - 11.5 : tz + 11.5, rightZ = a === 'blue' ? tz + 11.5 : tz - 11.5;
            const spot = st.rand === 'center' ? [inner, tz] : [inner + s * 6, st.rand === 'left' ? leftZ : rightZ];
            const m = pixel('white', spot[0], spot[1]); m.locked = true; m.meta.marker = true;
            return spot;
          });
        }
        st.drone = null; st.suspended = false; st.purpleSpike = false; st.yellowOk = false;
      },

      preload(robot) {
        holdPiece(robot, pixel('purple', robot.x, robot.z));
        holdPiece(robot, pixel('yellow', robot.x, robot.z));
      },

      intake(robot) {
        if (robot.held.length >= 2) return 'The robot already holds 2 Pixels.';
        const p = piecesInReach(robot, pieces, 9, q => !q.meta.marker)[0];
        if (p) { holdPiece(robot, p); return null; }
        // top Pixel of a stack in reach
        const [fx, fz] = robot.frontPoint(robot.size / 2 + 4);
        for (const stack of st.stacks) {
          const top = stack[stack.length - 1];
          if (top && Math.hypot(top.x - fx, top.z - fz) < 7) { stack.pop(); top.locked = false; holdPiece(robot, top); return null; }
        }
        const a = own();
        if (inZone(robot.x, robot.z, kit.zones['wing' + a]) || ctx.fractionIn(robot, kit.zones['wing' + a]) > 0.3) {
          const c = st.storage[a].shift();
          if (!c) return 'Pixel Storage is empty.';
          holdPiece(robot, pixel(c, robot.x, robot.z));
          return `Human player passed a ${c} Pixel through the Wing.`;
        }
        return 'No Pixel in front of the intake.';
      },

      score(robot, alt) {
        const a = own();
        const endgame = match.kind !== 'match' || match.teleopLeft <= 30;
        if (alt) {
          if (!robot.held.length) {
            const bays = a === 'blue' ? [(POSTS[0] + POSTS[1]) / 2, (POSTS[1] + POSTS[2]) / 2] : [(POSTS[3] + POSTS[4]) / 2, (POSTS[4] + POSTS[5]) / 2];
            if (bays.some(x => Math.abs(robot.x - x) < 9) && Math.abs(robot.z - TRUSS_Z) < 8) {
              if (!endgame) return 'Suspending only counts in End Game (last 30 s).';
              st.suspended = true; robot.liftTarget = 8; ctx.pop('SUSPENDED');
              return null;
            }
            return 'Not holding a Pixel.';
          }
          const p = takeHeld(robot); dropPiece(robot, pieces, p); p.vx = p.vz = 0;
          return null;
        }
        if (!robot.held.length) {
          // Drone launch
          if (st.drone) return 'The Drone was already launched.';
          if (!endgame) return 'Drones launched before End Game score 0 — wait for the last 30 s.';
          const [fx, fz] = robot.forward();
          if (fz < 0.5) return 'Face the audience to launch the Drone over the Truss.';
          if (robot.z > TRUSS_Z - 8) return 'Launch from the Backdrop side of the Truss so the Drone passes over it.';
          const lz = robot.z + fz * 100, lx = robot.x + fx * 100;
          const zone = lz >= H && lz < H + 24 ? 1 : lz >= H + 24 && lz < H + 48 ? 2 : lz >= H + 48 && lz < H + 72 ? 3 : 0;
          const drone = new THREE.Mesh(new THREE.ConeGeometry(1.5, 6, 4), new THREE.MeshStandardMaterial({ color: 0xd4ff1a }));
          drone.rotation.x = Math.PI / 2; kit.root.add(drone);
          const t0 = performance.now(), from = [robot.x, 16, robot.z];
          const anim = () => {
            const k = Math.min(1, (performance.now() - t0) / 1400);
            drone.position.set(from[0] + (lx - from[0]) * k, 16 + Math.sin(Math.PI * k) * 40 - k * 15, from[2] + (lz - from[2]) * k);
            if (k < 1) requestAnimationFrame(anim);
          };
          anim();
          st.drone = { zone, period: match.scorePeriod };
          ctx.pop(zone ? `Drone → Landing Zone ${zone}` : 'Drone missed the Landing Zones');
          return null;
        }
        // Backdrop placement
        const bx = BACKDROP_X[a];
        if (ctx.fractionIn(robot, kit.zones['backstage' + a]) <= 0 || Math.abs(robot.x - bx) > 16 || angleTo(robot, robot.x, -H) > 0.6)
          return 'Drive into your Backstage, line up with your Backdrop and face it to place a Pixel.';
        const p = takeHeld(robot);
        const board = st.board[a];
        // fill rows of 6 / 7, choosing the slot nearest the robot's lateral position
        let row = 0, count = board.length, slots = 6;
        while (count >= slots) { count -= slots; row++; slots = row % 2 ? 7 : 6; }
        const used = board.filter(q => q.meta.row === row).map(q => q.meta.col);
        const colsX = i => bx - (slots - 1) * 1.75 + i * 3.5;
        let col = 0, bd = 1e9;
        for (let i = 0; i < slots; i++) if (!used.includes(i) && Math.abs(colsX(i) - robot.x) < bd) { bd = Math.abs(colsX(i) - robot.x); col = i; }
        const y = ROW0 + row * ROW_STEP;
        p.meta.row = row; p.meta.col = col; p.meta.period = match.scorePeriod;
        board.push(p);
        // yellow Pixel in the spot matching the randomized Spike Mark (left/center/right third of the Backdrop)
        if (p.type === 'yellow' && match.period === 'AUTO' && !st.yellowOk) {
          const third = (colsX(col) - bx) / BD_W; // −0.5..0.5 from the audience view
          const slot = third < -1 / 6 ? 'left' : third > 1 / 6 ? 'right' : 'center';
          if (slot === st.rand) { st.yellowOk = true; }
        }
        pieces.flyTo(p, [colsX(col), y, backdropZ(y) + 1], { dur: 0.35, arc: 4, done: () => { p.locked = true; p.mesh.rotation.set(Math.PI / 2 - Math.PI / 6, 0, 0); } });
        return null;
      },

      periodEnd(period, robot) {
        const a = own();
        const board = st.board[a].length;
        const back = pieces.free().filter(p => !p.meta.marker && pieceTouchesZone(p, kit.zones['backstage' + a])).length;
        const inBack = ctx.fractionIn(robot, kit.zones['backstage' + a]) > 0.98;
        if (period === 'AUTO') {
          if (inBack) match.add('Navigating: parked Backstage', 5, 'AUTO');
          if (board) match.add(`Backdrop Pixels (${board})`, board * 5, 'AUTO');
          if (back) match.add(`Backstage Pixels (${back})`, back * 3, 'AUTO');
          const purple = pieces.free().some(p => p.type === 'purple' && st.spikeTarget[a].some(([x, z]) => Math.hypot(p.x - x, p.z - z) < 4));
          if (purple) match.add('Purple Pixel on the randomized Spike Mark', 10, 'AUTO');
          if (st.yellowOk) match.add('Yellow Pixel on the matching Backdrop spot', 10, 'AUTO');
        } else {
          if (board) match.add(`Backdrop Pixels (${board})`, board * 3, 'TELEOP');
          if (back) match.add(`Backstage Pixels (${back})`, back, 'TELEOP');
          const top = Math.max(-1, ...st.board[a].map(p => p.meta.row));
          const lines = SET_LINES.filter(h => ROW0 + top * ROW_STEP + 1.5 >= h).length;
          if (lines) match.add(`Set Bonus (${lines} line${lines > 1 ? 's' : ''})`, lines * 10, 'TELEOP');
          if (st.suspended) match.add('Suspended from the Rigging', 20, 'TELEOP');
          else if (inBack) match.add('Parked Backstage', 5, 'TELEOP');
          if (st.drone && st.drone.zone) match.add(`Drone in Landing Zone ${st.drone.zone}`, [0, 30, 20, 10][st.drone.zone], 'TELEOP');
        }
      },

      hud() {
        const a = own();
        return [
          `Randomization: ${st.rand.toUpperCase()} Spike Mark`,
          `Backdrop ${st.board[a].length} · held ${ctx.robot.held.map(p => p.type).join(', ') || 'none'}${st.drone ? ' · Drone used' : ''}${st.suspended ? ' · Suspended' : ''}`,
        ];
      },
    };
  },
};

// z of the leaning Backdrop surface at height y (30° from vertical, bottom ~20 in from the wall)
function backdropZ(y) { return -H + 23 - Math.tan(Math.PI / 6) * y; }
