// BIOBUZZ (2026–27) — field, staging and scoring.
// Source: 2026–2027 FIRST Tech Challenge BIOBUZZ Competition Manual (HTML, Team Update 12 build),
// sections 9 (ARENA) and 10 (Game Details), including Figure 9-2 and Figure 10-2.
import * as THREE from 'three';
import { COLORS } from '../scene.js';
import { boxPoly } from '../physics.js';
import { piecesInReach, holdPiece, takeHeld, dropPiece, inZone, angleTo, dist, pieceTouchesZone } from '../scoring.js';

const H = 72;
const POLLEN = 2.8, NECTAR = 3.6;
const PIVOT_Y = 43.95;                 // pivot axis height (9.6.1)
const FRAME_W = 49.46, FRAME_D = 38.95; // HIVE frame (9.6.1)
const CELL_SPACING = 18.8;             // CELLS ~18.8 in apart (9.6.2)
const HIVE_X = { red: -12.5, blue: 12.5 };
const TIP_AT = 6;                      // SIMULATOR ASSUMPTION: elements in the upward CELL that make the HIVE tip
// FLOWER positions on the wall (measured from Figure 10-2; approximate)
const FLOWERS = [
  { id: 'rear', x: -24, z: -H + 3.5, face: 0 },
  { id: 'right', x: H - 3.5, z: -24, face: -Math.PI / 2 },
  { id: 'aud', x: 24, z: H - 3.5, face: Math.PI },
  { id: 'left', x: -H + 3.5, z: 24, face: Math.PI / 2 },
];

export default {
  id: 'biobuzz',
  name: 'BIOBUZZ',
  year: '2026–27',
  title: 'BIOBUZZ · 2026–27',
  manual: {
    label: '2026–2027 BIOBUZZ Competition Manual',
    url: 'https://ftc-resources.firstinspires.org/ftc/game/cm-html',
  },
  layout: { left: 'red', right: 'blue', allianceArea: { w: 97, d: 54 } },
  timing: { auto: 30, transition: 8, teleop: 120 },
  cues: [{ at: 60, label: 'FLOWER ownership unlocked — last 60 s' }, { at: 20, label: 'Final 20 seconds' }],
  capacity: 4,
  facts: [
    'Field ~144 × 144 in, tiles ~24 in; red ALLIANCE AREA on the left from the audience; columns A–C are red\'s side, D–F blue\'s (9.2, 9.5, G304).',
    'HIVE Structure in the field centre: frame 49.46 in wide × 38.95 in deep, pivot axis 43.95 in above the tiles; a red and a blue HIVE, each with 2 CELLS ~18.8 in apart; CELL opening ~20 × 14 × 12 in (9.6).',
    'Four FLOWERS on the perimeter wall: top opening ~4 in, ~21.5 in above the tiles; retrieval opening at the bottom (9.7).',
    'LOADING ZONE ~23 × 11 in against the wall next to each ALLIANCE AREA; GARDEN ~23 × 2 in in opposite corners (9.3).',
    'POLLEN: 40 yellow ~2.8 in balls (4 per FLOWER, 4 per GARDEN, 4 preloaded per robot). NECTAR: 8 red + 8 blue ~3.6 in balls (3 in each upward CELL, 5 per ALLIANCE AREA) (9.8, 10.3.1).',
    'Timing: AUTO 0:30, 8 s transition, TELEOP 2:00; FLOWER ownership unlocked at 1:00 (10.4, Table 9-1).',
    'Points: LEAVE 3 (AUTO); PARK in LOADING ZONE 5 / 5; HIVE TIP 20 / 20; element left in an upward CELL 2; FLOWER bottom-NECTAR bonus 5; element in an owned FLOWER 2; element in your GARDEN 1 (Table 10-2).',
    'RP: SWARM (LEAVE + PARK ≥ 16), POLLINATOR 1 (4 TIPS), POLLINATOR 2 (7 TIPS) for regional/other events (Table 10-3). Fouls: MINOR 5, MAJOR 20 (Table 10-4).',
    'NECTAR from the human player: one per HIVE TIP of that colour, or all remaining once 60 s or less are left (G426).',
  ],
  approximations: [
    'How many elements make a HIVE tip is NOT a number in the manual (it is a physical tip). The simulator tips a HIVE when its upward CELL holds 6 elements.',
    'FLOWER, LOADING ZONE and GARDEN positions were measured off the manual figures (Figure 9-2, 10-2), not from written coordinates.',
    'HIVE geometry (frame legs, cell shape, tilt angle) is simplified; the frame plane is treated as solid for driving.',
    'The manual defines no launch zone; the simulator lets you launch from within 80 in of your HIVE while facing its upward CELL.',
    'Start positions are practice positions that follow G304 (own side, touching the wall, outside the LOADING ZONE).',
  ],
  notSimulated: [
    'Fouls (e.g. NECTAR into a FLOWER before 1:00), opponent robots and your alliance partner.',
    'Real ball physics in the HIVE and FLOWERS; FLOWER contents stack in the order you score them.',
  ],
  controls: [
    'Intake (F): pick up POLLEN/NECTAR in front of the robot (max 4). Facing a FLOWER\'s bottom, take POLLEN out of the retrieval opening. In your LOADING ZONE the human player gives you NECTAR when it is unlocked.',
    'Score (G): within 80 in of your HIVE and facing its upward CELL → launch one element into the CELL. In the last 60 s, close to a FLOWER and facing it → drop an element in from the top.',
    'Alt (H): drop an element on the floor (e.g. into your GARDEN).',
  ],

  build(kit) {
    kit.base(this.layout);
    kit.zone('loadred', [[-H, -47], [-H + 11, -47], [-H + 11, -24], [-H, -24]], { color: COLORS.red, opacity: 0.2, label: 'LOADING ZONE' });
    kit.zone('loadblue', [[H - 11, 24], [H, 24], [H, 47], [H - 11, 47]], { color: COLORS.blue, opacity: 0.2, label: 'LOADING ZONE' });
    kit.zone('gardenred', [[-H, H - 2], [-H + 23, H - 2], [-H + 23, H], [-H, H]], { color: COLORS.red, opacity: 0.4, label: 'RED GARDEN' });
    kit.zone('gardenblue', [[H - 23, -H], [H, -H], [H, -H + 2], [H - 23, -H + 2]], { color: COLORS.blue, opacity: 0.4, label: 'BLUE GARDEN' });
    // HIVE frame: two triangular frames joined by a crossbar at the apex
    const hw = FRAME_W / 2, hd = FRAME_D / 2;
    for (const sx of [-1, 1]) {
      kit.pipe([sx * hw, 0, -hd], [sx * hw, PIVOT_Y + 2, 0], 0.9, 0x8a9099);
      kit.pipe([sx * hw, 0, hd], [sx * hw, PIVOT_Y + 2, 0], 0.9, 0x8a9099);
      kit.collidePoly(boxPoly(sx * hw, 0, 2, FRAME_D), 'HIVE frame');
    }
    kit.pipe([-hw, PIVOT_Y + 2, 0], [hw, PIVOT_Y + 2, 0], 0.8, 0xd4ff1a);
    kit.label('HIVE', 0, PIVOT_Y + 12, 0, { size: 4 });
    // FLOWERS
    for (const f of FLOWERS) {
      const g = new THREE.Group(); g.position.set(f.x, 0, f.z); g.rotation.y = f.face;
      const ringMat = kit.mat(0xb07cff);
      for (const y of [0.2, 12, 21.5]) {
        const r = new THREE.Mesh(new THREE.TorusGeometry(2.6, 0.35, 8, 24), ringMat);
        r.rotation.x = Math.PI / 2; r.position.y = y; g.add(r);
      }
      for (let i = 0; i < 4; i++) {
        const a = i * Math.PI / 2 + Math.PI / 4;
        const p = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.3, 21.5, 8), kit.mat(0xe6e6e6));
        p.position.set(Math.cos(a) * 2.6, 10.75, Math.sin(a) * 2.6); g.add(p);
      }
      const petals = new THREE.Mesh(new THREE.ConeGeometry(5, 3, 6, 1, true), new THREE.MeshStandardMaterial({ color: 0xff7ad9, side: THREE.DoubleSide }));
      petals.position.y = 23; petals.rotation.x = Math.PI; g.add(petals);
      kit.root.add(g);
      kit.world.addCircle(f.x, f.z, 3.4, 'FLOWER');
      kit.label('FLOWER', f.x, 28, f.z, { size: 2.6 });
    }
    return {
      startPoses: [
        { alliance: 'red', label: 'Red · left wall, centre', x: -H + 9, z: 6, h: -Math.PI / 2 },
        { alliance: 'red', label: 'Red · left wall, audience end', x: -H + 9, z: 50, h: -Math.PI / 2 },
        { alliance: 'blue', label: 'Blue · right wall, centre', x: H - 9, z: -6, h: Math.PI / 2 },
        { alliance: 'blue', label: 'Blue · right wall, rear end', x: H - 9, z: -50, h: Math.PI / 2 },
      ],
      checkpoints: [[-45, 45], [-45, -45], [0, -45], [45, -45], [45, 45], [0, 45]],
      parkZone: { red: 'loadred', blue: 'loadblue' },
    };
  },

  createRules(ctx) {
    const { kit, pieces, match } = ctx;
    const st = {};
    const own = () => ctx.alliance;
    const ball = (type, x, z, y) => pieces.add({
      kind: 'ball' + (type === 'pollen' ? POLLEN : NECTAR),
      color: type === 'pollen' ? 0xffd21a : COLORS[type.split('-')[1]],
      type, x, z, y, r: (type === 'pollen' ? POLLEN : NECTAR) / 2,
    });
    const hives = {};

    function buildHive(a) {
      if (hives[a]) kit.root.remove(hives[a].group);
      const g = new THREE.Group(); g.position.set(HIVE_X[a], PIVOT_Y, 0);
      const mat = new THREE.MeshStandardMaterial({ color: COLORS[a], transparent: true, opacity: 0.85, side: THREE.DoubleSide });
      const cells = [-1, 1].map(sz => {
        const c = new THREE.Group(); c.position.set(0, -6, sz * CELL_SPACING / 2);
        // open box: 20 wide × 14 tall × 12 deep, opening on top
        const parts = [[20, 0.6, 12, 0, -7, 0], [0.6, 14, 12, -10, 0, 0], [0.6, 14, 12, 10, 0, 0], [20, 14, 0.6, 0, 0, -6], [20, 14, 0.6, 0, 0, 6]];
        for (const [w, h, d, x, y, z] of parts) { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat); m.position.set(x, y, z); m.castShadow = true; c.add(m); }
        g.add(c); return c;
      });
      const beam = new THREE.Mesh(new THREE.BoxGeometry(3, 2, CELL_SPACING + 12), kit.mat(0x333333));
      beam.position.y = -1; g.add(beam);
      kit.root.add(g);
      hives[a] = { group: g, cells, up: a === 'red' ? 1 : 0, contents: [[], []], angle: 0 };
    }

    function cellMouth(a, idx) {
      const hv = hives[a]; const c = hv.cells[idx];
      const v = new THREE.Vector3(0, 4, 0); c.localToWorld(v); return [v.x, v.y, v.z];
    }

    function layoutCell(a, idx) {
      const hv = hives[a];
      hv.contents[idx].forEach((p, i) => {
        hv.cells[idx].add(p.mesh);
        p.mesh.position.set(-7 + (i % 5) * 3.5, -5 + Math.floor(i / 5) * 3.5, 3 - (a === 'red' ? 1 : -1) * 0);
      });
    }

    function tip(a) {
      const hv = hives[a];
      const spillIdx = hv.up;
      hv.up = 1 - hv.up;
      // contents of the cell that turns downward fall onto the field below it
      const spill = hv.contents[spillIdx].splice(0);
      const sz = spillIdx === 0 ? -1 : 1;
      for (const p of spill) {
        pieces.group.attach(p.mesh);
        p.locked = false; p.held = false;
        p.x = HIVE_X[a] + (Math.random() - 0.5) * 14; p.z = sz * (CELL_SPACING / 2 + 2 + Math.random() * 6); p.y = p.r;
        p.vx = (Math.random() - 0.5) * 20; p.vz = sz * (10 + Math.random() * 20);
      }
      st.tips[a]++;
      st.nectarUnlocked[a]++;
      ctx.pop(`HIVE TIP +20`);
      ctx.sfx.unlock();
    }

    return {
      setup() {
        buildHive('red'); buildHive('blue');
        st.tips = { red: 0, blue: 0 };
        st.nectarPool = { red: 5, blue: 5 };
        st.nectarUnlocked = { red: 0, blue: 0 };
        st.flowers = FLOWERS.map(() => []);
        // 4 POLLEN in each FLOWER
        FLOWERS.forEach((f, i) => { for (let k = 0; k < 4; k++) { const p = ball('pollen', f.x, f.z, 1.4 + k * 2.8); p.locked = true; st.flowers[i].push(p); } });
        // 4 POLLEN in each GARDEN, in a line from the corner nearest that ALLIANCE AREA
        for (let k = 0; k < 4; k++) { ball('pollen', -H + 1.6 + k * 2.9, H - 1.6); ball('pollen', H - 1.6 - k * 2.9, -H + 1.6); }
        // 3 NECTAR in each upward CELL of the matching colour
        for (const a of ['red', 'blue']) {
          const hv = hives[a];
          for (let k = 0; k < 3; k++) { const p = ball('nectar-' + a, 0, 0); p.locked = true; hv.contents[hv.up].push(p); }
          layoutCell(a, hv.up);
        }
      },

      preload(robot) { for (let k = 0; k < 4; k++) holdPiece(robot, ball('pollen', robot.x, robot.z)); st.start = { x: robot.x, z: robot.z }; },

      tick(dt) {
        for (const a of ['red', 'blue']) {
          const hv = hives[a]; if (!hv) continue;
          const target = hv.up === 1 ? -0.38 : 0.38; // up cell rises
          hv.angle += (target - hv.angle) * Math.min(1, dt * 4);
          hv.group.rotation.x = hv.angle;
        }
      },

      intake(robot) {
        if (robot.held.length >= 4) return 'The robot already holds 4 elements.';
        const p = piecesInReach(robot, pieces)[0];
        if (p) { holdPiece(robot, p); return null; }
        // retrieval opening at the bottom of a FLOWER
        const [fx, fz] = robot.frontPoint(robot.size / 2 + 4);
        const fi = FLOWERS.findIndex(f => Math.hypot(f.x - fx, f.z - fz) < 7);
        if (fi >= 0) {
          const list = st.flowers[fi];
          const idx = list.findIndex(q => q.type === 'pollen');
          if (idx < 0) return 'No POLLEN left in this FLOWER.';
          const [q] = list.splice(idx, 1); q.locked = false; holdPiece(robot, q);
          list.forEach((r, k) => { r.y = 1.4 + k * 2.8; pieces.sync(r); r.mesh.position.y = r.y; });
          return null;
        }
        const a = own();
        if (ctx.fractionIn(robot, kit.zones['load' + a]) > 0) {
          const late = match.kind !== 'match' || match.teleopLeft <= 60;
          if (st.nectarPool[a] <= 0) return 'No NECTAR left in your ALLIANCE AREA.';
          if (!late && st.nectarUnlocked[a] <= 0) return 'NECTAR comes in one per HIVE TIP, or all of it once 60 s or less remain (G426).';
          if (!late) st.nectarUnlocked[a]--;
          st.nectarPool[a]--;
          holdPiece(robot, ball('nectar-' + a, robot.x, robot.z));
          return `Human player passed NECTAR in (${st.nectarPool[a]} left).`;
        }
        return 'Nothing to pick up in front of the intake.';
      },

      score(robot, alt) {
        const a = own();
        if (!robot.held.length) return 'Not holding POLLEN or NECTAR.';
        if (alt) { const p = takeHeld(robot); dropPiece(robot, pieces, p); return null; }
        // FLOWER (last 60 s)
        const [fx, fz] = robot.frontPoint(robot.size / 2 + 5);
        const fi = FLOWERS.findIndex(f => Math.hypot(f.x - fx, f.z - fz) < 9);
        if (fi >= 0) {
          if (match.kind === 'match' && match.teleopLeft > 60) return 'FLOWER scoring starts when 1:00 remains.';
          const f = FLOWERS[fi];
          const p = robot.held.find(q => q.type.startsWith('nectar')) ? takeHeld(robot, q => q.type.startsWith('nectar')) : takeHeld(robot);
          pieces.flyTo(p, [f.x, 23, f.z], { dur: 0.3, arc: 3, done: () => {
            p.locked = true; st.flowers[fi].push(p);
            const n = st.flowers[fi].length; p.x = f.x; p.z = f.z; p.y = Math.min(21, 1.4 + (n - 1) * 2.8); p.mesh.position.set(p.x, p.y, p.z);
          } });
          return null;
        }
        const hv = hives[a];
        const [mx, , mz] = cellMouth(a, hv.up);
        if (dist(robot, mx, mz) > 80) return 'Get within 80 in of your HIVE to launch (simulator rule).';
        if (angleTo(robot, mx, mz) > 0.3) return `Face your ${a.toUpperCase()} HIVE's upward CELL to launch.`;
        const p = takeHeld(robot);
        const period = match.scorePeriod;
        const cellIdx = hv.up;
        pieces.flyTo(p, [mx, PIVOT_Y + 8, mz], { dur: 0.5 + dist(robot, mx, mz) / 250, arc: 22, done: () => {
          p.locked = true;
          hv.contents[cellIdx].push(p); layoutCell(a, cellIdx);
          if (hv.up === cellIdx && hv.contents[cellIdx].length >= TIP_AT) { tip(a); match.add('HIVE TIP', 20, period); }
        } });
        return null;
      },

      periodEnd(period, robot) {
        const a = own();
        const park = ctx.fractionIn(robot, kit.zones['load' + a]) > 0;
        if (period === 'AUTO') {
          const touchingWall = robot.poly().some(([x, z]) => Math.abs(x) > H - 0.6 || Math.abs(z) > H - 0.6);
          const moved = st.start && Math.hypot(robot.x - st.start.x, robot.z - st.start.z) > 3;
          if (!touchingWall && moved) match.add('LEAVE', 3, 'AUTO');
          if (park) match.add('PARK: LOADING ZONE', 5, 'AUTO');
        } else {
          if (park) match.add('PARK: LOADING ZONE', 5, 'TELEOP');
          const hv = hives[a];
          const inCell = hv.contents[hv.up].length;
          if (inCell) match.add(`Elements left in upward CELL (${inCell})`, inCell * 2, 'TELEOP');
          st.flowers.forEach((list, i) => {
            const nect = list.filter(p => p.type.startsWith('nectar'));
            if (!nect.length) return;
            const top = nect[nect.length - 1], bottom = nect[0];
            if (top.type === 'nectar-' + a) match.add(`FLOWER ${FLOWERS[i].id}: owned, ${list.length} elements`, list.length * 2, 'TELEOP');
            if (bottom.type === 'nectar-' + a) match.add(`FLOWER ${FLOWERS[i].id}: bottom NECTAR bonus`, 5, 'TELEOP');
          });
          const g = pieces.free().filter(p => pieceTouchesZone(p, kit.zones['garden' + a])).length;
          if (g) match.add(`GARDEN (${g})`, g, 'TELEOP');
        }
      },

      rankingPoints() {
        const swarm = match.log.filter(e => /LEAVE|PARK/.test(e.label)).reduce((s, e) => s + e.pts, 0);
        const t = st.tips[own()];
        return [
          { name: 'SWARM RP', got: swarm >= 16, detail: `LEAVE + PARK ${swarm} / 16` },
          { name: 'POLLINATOR 1 RP', got: t >= 4, detail: `HIVE TIPS ${t} / 4` },
          { name: 'POLLINATOR 2 RP', got: t >= 7, detail: `HIVE TIPS ${t} / 7` },
        ];
      },

      hud() {
        const a = own(), hv = hives[a];
        return [
          `HIVE: ${hv.contents[hv.up].length}/${TIP_AT} in upward CELL · TIPS ${st.tips[a]}`,
          `Held ${ctx.robot.held.length}/4 · NECTAR in ALLIANCE AREA ${st.nectarPool[a]}`,
        ];
      },
    };
  },
};
