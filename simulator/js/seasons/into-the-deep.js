// INTO THE DEEP (2024–25) — field, staging and scoring.
// Source: 2024–2025 FIRST Tech Challenge INTO THE DEEP Competition Manual (sections 9 & 10).
import * as THREE from 'three';
import { COLORS } from '../scene.js';
import { boxPoly } from '../physics.js';
import { piecesInReach, holdPiece, takeHeld, dropPiece, inZone, angleTo, dist, pieceTouchesZone } from '../scoring.js';

const H = 72, NZ = 22.75;
const SUB = { zx: 42.75, zz: 27.5, fx: 44.75 + 2, fz: 29.5 };  // SUBMERSIBLE ZONE + barrier frame
const YEL = 0xffd21a;
// NET ZONE corners: blue rear-left, red audience-right (Figure 9-2)
const NET = { blue: [-H, -H], red: [H, H] };
const sgn = a => (a === 'blue' ? 1 : -1); // direction from the corner into the field

export default {
  id: 'into-the-deep',
  name: 'INTO THE DEEP',
  year: '2024–25',
  title: 'INTO THE DEEP · 2024–25',
  manual: {
    label: '2024–2025 INTO THE DEEP Competition Manual',
    url: 'https://ftc-resources.firstinspires.org/ftc/archive/2025/game/cm-html',
  },
  layout: { left: 'blue', right: 'red', allianceArea: { w: 120, d: 42 } },
  timing: { auto: 30, transition: 8, teleop: 120 },
  cues: [{ at: 30, label: 'Last 30 s — ASCENT ZONES are alliance-specific' }],
  capacity: 1,
  facts: [
    'Field ~12 × 12 ft, 36 tiles of 24 in (9.1). ALLIANCE AREA 120 × 42 in (9.2).',
    'SUBMERSIBLE ZONE 27.5 × 42.75 in at the field centre; SUBMERSIBLE ~48.25 × 29.5 in with outriggers (9.2, Figure 9-6/9-7).',
    'CHAMBERS 26.5 in wide: LOW 13 in, HIGH 26 in to the top of the pipe; red CHAMBERS face the red ALLIANCE AREA, blue face blue (9.5, 9.5.1).',
    'RUNGS 44.5 in long on the sides perpendicular to the ALLIANCE AREAS: LOW 20 in, HIGH 36 in to the top (9.5.2).',
    'BASKETS: LOW lip 25.75 in, HIGH lip 43 in; 8.85 × 5.5 in opening (9.6).',
    'NET ZONE: corner triangle, tape 22.75 in from the corner; OBSERVATION ZONE 36.6 in × 13.1 in; ASCENT ZONE 5-sided (9.2).',
    'SAMPLES 3.5 × 1.5 × 1.5 in: 40 yellow, 20 red, 20 blue. 3 blue on B1, 3 red on E6, 3 neutral on B6 and E1; 15 red + 15 blue + 30 neutral in the SUBMERSIBLE (9.7.1, 10.3.1).',
    'SPIKE MARKS 3.5 in long, 10 in apart, measured from the inner TILE edge (9.2, Figure 10-3).',
    'Timing: AUTO 0:30, 8 s transition, TELEOP 2:00 (10.4).',
    'Points (AUTO = TELEOP): OBSERVATION ZONE park 3; NET ZONE 2; LOW BASKET 4; HIGH BASKET 8; LOW CHAMBER 6; HIGH CHAMBER 10; ASCENT level 1: 3, level 2: 15, level 3: 30 (Table 10-3).',
  ],
  approximations: [
    'BASKET mounting position in the NET ZONE corner, the OBSERVATION ZONE outline and the outrigger shape were placed from the manual drawings, not from written coordinates.',
    'SUBMERSIBLE SAMPLES are scattered randomly (the manual also places them randomly).',
    'ASCENT is an animation triggered near the RUNGS during the last 30 s; real climbing is not simulated.',
    'Start positions are practice positions chosen for the simulator.',
  ],
  notSimulated: [
    'Fouls, opponent robots and your alliance partner.',
    'CLIP handling: a human player turns your alliance SAMPLE into a SPECIMEN when you bring it into your OBSERVATION ZONE.',
    'Robot height under the SUBMERSIBLE structure.',
  ],
  controls: [
    'Intake (F): grab one SAMPLE or SPECIMEN in front of the robot (you can reach over the SUBMERSIBLE barrier). In your OBSERVATION ZONE, Intake on an alliance-colour SAMPLE you hold asks the human player to clip it into a SPECIMEN.',
    'Score (G): near your NET ZONE corner facing the BASKETS → HIGH BASKET; next to your CHAMBER side of the SUBMERSIBLE with a SPECIMEN → HIGH CHAMBER; at a RUNG in the last 30 s → ASCENT (level 2, then 3).',
    'Alt (H): LOW BASKET / LOW CHAMBER; elsewhere drop the SAMPLE (dropping in your NET ZONE scores 2).',
  ],

  build(kit) {
    kit.base(this.layout);
    for (const a of ['blue', 'red']) {
      const [cx, cz] = NET[a], s = sgn(a), col = COLORS[a];
      kit.zone('net' + a, [[cx, cz], [cx + s * NZ, cz], [cx, cz + s * NZ]], { color: col, opacity: 0.18, borderWidth: 1, label: 'NET ZONE' });
      // BASKET pole + 2 baskets (LOW and HIGH) in the corner
      kit.post(cx + s * 2.5, cz + s * 2.5, 0.8, 46, 0x9aa0a6, `${a} BASKETS`);
      for (const [y, lbl] of [[25.75, 'LOW'], [43, 'HIGH']]) {
        const b = new THREE.Mesh(new THREE.CylinderGeometry(5.2, 3.6, 6, 4, 1, true), new THREE.MeshStandardMaterial({ color: 0xdde3ea, transparent: true, opacity: 0.55, side: THREE.DoubleSide }));
        b.position.set(cx + s * 6.5, y - 3, cz + s * 6.5); b.rotation.y = Math.PI / 4; b.castShadow = true; kit.root.add(b);
        kit.label(`${lbl} BASKET`, cx + s * 6.5, y + 4, cz + s * 6.5, { size: 2.4 });
      }
    }
    // OBSERVATION ZONES: red rear-right, blue audience-left, against the side wall
    kit.zone('obsred', [[H, -H], [H - 13.1, -H], [H - 13.1, -H + 26], [H, -H + 36.6]], { color: COLORS.red, opacity: 0.18, label: 'OBSERVATION' });
    kit.zone('obsblue', [[-H, H], [-H + 13.1, H], [-H + 13.1, H - 26], [-H, H - 36.6]], { color: COLORS.blue, opacity: 0.18, label: 'OBSERVATION' });
    // SUBMERSIBLE
    const hx = SUB.zx / 2 + 1, hz = SUB.zz / 2 + 1;
    kit.zone('sub', [[-SUB.zx / 2, -SUB.zz / 2], [SUB.zx / 2, -SUB.zz / 2], [SUB.zx / 2, SUB.zz / 2], [-SUB.zx / 2, SUB.zz / 2]], { color: COLORS.yellow, opacity: 0.08, border: false, label: 'SUBMERSIBLE' });
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) kit.post(sx * hx, sz * hz, 0.75, 36, 0x9aa0a6, 'SUBMERSIBLE', false);
    // barrier (2 in tall) around the SUBMERSIBLE ZONE
    for (const sz of [-1, 1]) kit.box({ x: 0, z: sz * hz, w: 2 * hx, d: 1, h: 2, color: 0x6b7078 });
    for (const sx of [-1, 1]) kit.box({ x: sx * hx, z: 0, w: 1, d: 2 * hz, h: 2, color: 0x6b7078 });
    kit.collidePoly(boxPoly(0, 0, 2 * hx + 1, 2 * hz + 1), 'SUBMERSIBLE');
    // top frame
    for (const sz of [-1, 1]) kit.pipe([-hx, 36, sz * hz], [hx, 36, sz * hz], 0.5, 0x9aa0a6);
    for (const sx of [-1, 1]) kit.pipe([sx * hx, 36, -hz], [sx * hx, 36, hz], 0.5, 0x9aa0a6);
    // CHAMBERS (red on the right, blue on the left) 26.5 in wide
    for (const [a, sx] of [['blue', -1], ['red', 1]]) {
      for (const y of [13, 26]) kit.pipe([sx * (hx + 0.6), y - 0.5, -13.25], [sx * (hx + 0.6), y - 0.5, 13.25], 0.53, COLORS[a]);
      kit.label(`${a.toUpperCase()} CHAMBERS`, sx * (hx + 3), 30, 0, { size: 2.6 });
    }
    // RUNGS on the audience and rear sides; outriggers
    for (const sz of [-1, 1]) {
      kit.pipe([-22.25, 19.5, sz * (hz + 0.6)], [22.25, 19.5, sz * (hz + 0.6)], 0.5, 0xd0d4d8);
      kit.pipe([-22.25, 35.5, sz * (hz + 0.6)], [22.25, 35.5, sz * (hz + 0.6)], 0.5, 0xd0d4d8);
      for (const sx of [-1, 1]) {
        kit.pipe([sx * hx, 18, sz * hz], [sx * hx, 0.5, sz * (hz + 9.25)], 0.6, 0x9aa0a6);
        kit.collidePoly(boxPoly(sx * hx, sz * (hz + 4.6), 2, 9.25), 'SUBMERSIBLE outrigger');
      }
      // ASCENT ZONE (5 sides): outrigger 9.25, barrier 44.75, two 26 in sides to a point 20 in out
      kit.zone('ascent' + (sz < 0 ? 'rear' : 'aud'), [[-hx, sz * hz], [hx, sz * hz], [hx, sz * (hz + 9.25)], [0, sz * (hz + 20)], [-hx, sz * (hz + 9.25)]], { color: COLORS.white, opacity: 0.06, label: 'ASCENT ZONE' });
    }
    // SPIKE MARKS (3.5 in, 10 in apart from the inner tile edge)
    for (const [sx, sz, col] of [[-1, 1, COLORS.blue], [1, -1, COLORS.red], [-1, -1, COLORS.white], [1, 1, COLORS.white]]) {
      for (let i = 0; i < 3; i++) { const z = sz * (48.5 + i * 10); kit.tape([[sx * 24, z], [sx * 27.5, z]], col, 1); }
    }
    return {
      startPoses: [
        { alliance: 'blue', label: 'Blue · next to the NET ZONE side', x: -63, z: -24, h: -Math.PI / 2 },
        { alliance: 'blue', label: 'Blue · next to the OBSERVATION side', x: -63, z: 24, h: -Math.PI / 2 },
        { alliance: 'red', label: 'Red · next to the NET ZONE side', x: 63, z: 24, h: Math.PI / 2 },
        { alliance: 'red', label: 'Red · next to the OBSERVATION side', x: 63, z: -24, h: Math.PI / 2 },
      ],
      checkpoints: [[-40, -40], [0, -45], [40, -40], [45, 0], [40, 40], [0, 45], [-40, 40]],
      parkZone: { red: 'obsred', blue: 'obsblue' },
    };
  },

  createRules(ctx) {
    const { kit, pieces, match } = ctx;
    const st = {};
    const own = () => ctx.alliance;
    const colorOf = c => (c === 'yellow' ? YEL : COLORS[c]);
    const sample = (c, x, z, rotY = Math.PI / 2, y) => pieces.add({ kind: 'sample', color: colorOf(c), type: c, x, z, y, r: 1.6, rotY, meta: {} });
    const hz = SUB.zz / 2 + 1, hx = SUB.zx / 2 + 1;

    return {
      setup() {
        st.baskets = { LOW: 0, HIGH: 0 };
        st.chambers = { LOW: [], HIGH: [] };
        st.ascent = 0; st.climbing = null;
        st.hpSamples = 2; // 2 alliance-specific SAMPLES outside the wall for the human player (10.3.1 D)
        for (const [c, sx, sz] of [['blue', -1, 1], ['red', 1, -1], ['yellow', -1, -1], ['yellow', 1, 1]])
          for (let i = 0; i < 3; i++) sample(c, sx * 25.75, sz * (48.5 + i * 10), Math.PI / 2);
        // SUBMERSIBLE: 15 red, 15 blue, 30 neutral, random (10.3.1 F)
        const list = [...Array(15).fill('red'), ...Array(15).fill('blue'), ...Array(30).fill('yellow')];
        for (const c of list) {
          const p = sample(c, (Math.random() - 0.5) * (SUB.zx - 4), (Math.random() - 0.5) * (SUB.zz - 4), Math.random() * Math.PI);
          p.ignoreObstacles = ['SUBMERSIBLE']; p.meta.sub = true;
        }
      },

      preload(robot) { holdPiece(robot, sample(own(), robot.x, robot.z)); },

      intake(robot) {
        if (robot.held.length >= 1) {
          const h = robot.held[0];
          if (h.type === own() && !h.meta.specimen && inZone(robot.x, robot.z, kit.zones['obs' + own()])) {
            h.meta.specimen = true;
            const clip = new THREE.Mesh(new THREE.BoxGeometry(1.8, 2.5, 1), new THREE.MeshStandardMaterial({ color: 0x111111 }));
            clip.position.y = 1; h.mesh.add(clip);
            return 'Human player clipped your SAMPLE: it is now a SPECIMEN.';
          }
          return 'The robot can hold one SAMPLE at a time.';
        }
        const reach = piecesInReach(robot, { free: () => pieces.list.filter(p => !p.held && !p.removed && !p.locked) }, 12);
        if (reach[0]) { holdPiece(robot, reach[0]); reach[0].ignoreObstacles = null; return null; }
        if (inZone(robot.x, robot.z, kit.zones['obs' + own()]) && st.hpSamples > 0) {
          st.hpSamples--; holdPiece(robot, sample(own(), robot.x, robot.z));
          return `Human player passed an alliance SAMPLE in (${st.hpSamples} left).`;
        }
        return 'No SAMPLE in front of the intake.';
      },

      score(robot, alt) {
        const a = own(), s = sgn(a), [cx, cz] = NET[a];
        // ASCENT at a RUNG, last 30 s
        const nearRung = Math.abs(robot.x) < 22 && Math.abs(Math.abs(robot.z) - (hz + 9)) < 6;
        if (nearRung && !robot.held.length) {
          if (match.kind === 'match' && match.teleopLeft > 30) return 'ASCENT is for the last 30 seconds of the match.';
          if (st.ascent >= 3) return 'Already at level 3.';
          const next = st.ascent < 2 ? 2 : 3;
          st.ascent = next; robot.liftTarget = next === 2 ? 14 : 30;
          ctx.pop(`ASCENT level ${next}`);
          return null;
        }
        const p = robot.held[0];
        if (!p) return 'Not holding a SAMPLE.';
        // BASKETS: close to your NET ZONE corner, facing it
        const bx = cx + s * 6.5, bz = cz + s * 6.5;
        if (dist(robot, bx, bz) < 30 && angleTo(robot, bx, bz) < 0.6) {
          if (p.meta.specimen) return 'SPECIMENS score on CHAMBERS, not in BASKETS.';
          const which = alt ? 'LOW' : 'HIGH';
          takeHeld(robot);
          const period = match.scorePeriod;
          pieces.flyTo(p, [bx, which === 'HIGH' ? 42 : 24.5, bz], { dur: 0.5, arc: 6, done: () => {
            p.locked = true; st.baskets[which]++;
            match.add(`${which} BASKET`, which === 'HIGH' ? 8 : 4, period); ctx.pop(`+${which === 'HIGH' ? 8 : 4} ${which} BASKET`);
          } });
          return null;
        }
        // CHAMBERS: next to your side of the SUBMERSIBLE, facing it
        const chx = (a === 'blue' ? -1 : 1) * (hx + 0.6);
        if (Math.abs(robot.z) < 14 && Math.abs(robot.x - chx) < 18 && angleTo(robot, chx, robot.z) < 0.6) {
          if (!p.meta.specimen) return 'Only a SPECIMEN (alliance SAMPLE + CLIP) can hang on a CHAMBER. Bring it to your OBSERVATION ZONE first.';
          const which = alt ? 'LOW' : 'HIGH';
          takeHeld(robot);
          const period = match.scorePeriod;
          const z = Math.max(-12, Math.min(12, robot.z));
          pieces.flyTo(p, [chx, which === 'HIGH' ? 26.5 : 13.5, z], { dur: 0.35, arc: 3, done: () => {
            p.locked = true; st.chambers[which].push(p);
            match.add(`${which} CHAMBER SPECIMEN`, which === 'HIGH' ? 10 : 6, period); ctx.pop(`+${which === 'HIGH' ? 10 : 6} ${which} CHAMBER`);
          } });
          return null;
        }
        takeHeld(robot); dropPiece(robot, pieces, p);
        return null;
      },

      periodEnd(period, robot) {
        const a = own();
        // NET ZONE: SAMPLES (neutral or own colour) in your NET ZONE
        const net = pieces.free().filter(p => (p.type === 'yellow' || p.type === a) && !p.meta.specimen && pieceTouchesZone(p, kit.zones['net' + a])).length;
        if (net) match.add(`NET ZONE SAMPLES (${net})`, net * 2, period);
        const obs = ctx.fractionIn(robot, kit.zones['obs' + a]) > 0;
        if (period === 'AUTO') {
          if (obs) match.add('PARK: OBSERVATION ZONE', 3, 'AUTO');
          else if (nearLowRung(robot)) match.add('ASCENT level 1', 3, 'AUTO');
        } else {
          if (st.ascent === 3) match.add('ASCENT level 3', 30, 'TELEOP');
          else if (st.ascent === 2) match.add('ASCENT level 2', 15, 'TELEOP');
          else if (nearLowRung(robot)) match.add('ASCENT level 1', 3, 'TELEOP');
          else if (obs) match.add('PARK: OBSERVATION ZONE', 3, 'TELEOP');
        }
      },

      hud() {
        const h = ctx.robot.held[0];
        return [
          `Holding: ${h ? (h.meta.specimen ? 'SPECIMEN' : h.type + ' SAMPLE') : 'nothing'}`,
          `BASKETS H${st.baskets.HIGH} L${st.baskets.LOW} · CHAMBERS H${st.chambers.HIGH.length} L${st.chambers.LOW.length}${st.ascent ? ' · ASCENT L' + st.ascent : ''}`,
        ];
      },
    };

    // Level 1 ASCENT = robot touching the LOW RUNG; here: robot pushed up against a RUNG side.
    function nearLowRung(robot) {
      return robot.poly().some(([x, z]) => Math.abs(x) < 22.5 && Math.abs(Math.abs(z) - (hz + 0.6)) < 1.6);
    }
  },
};
