// robot.js — a configurable FTC-style practice robot (mecanum or tank) with optional
// mechanisms: intake, outtake, arm, lift, claw and a custom attachment.
// The default is a generic 17.5 in practice robot. It is NOT a model of Orbitron or Cheetah.
import * as THREE from 'three';
import { boxPoly } from './physics.js';
import { DEFAULT_ROBOT, normalizeRobot } from './robot-config.js';

const WHEEL_W = 1.8;
const TURN_ACCEL = 14;       // rad/s^2

function rollerWheel(mecanum, side, front, R, accent) {
  const g = new THREE.Group();
  const hub = new THREE.Mesh(
    new THREE.CylinderGeometry(R * 0.55, R * 0.55, WHEEL_W, 16),
    new THREE.MeshStandardMaterial({ color: 0x8a8f96, metalness: 0.7, roughness: 0.35 }));
  hub.rotation.z = Math.PI / 2;
  g.add(hub);
  if (mecanum) {
    const rollerMat = new THREE.MeshStandardMaterial({ color: 0x1b1b1b, roughness: 0.8 });
    const rr = Math.max(0.3, R * 0.2);
    const rollerGeo = new THREE.CylinderGeometry(rr, rr, WHEEL_W * 1.15, 8);
    // roller angle: X pattern seen from above (front-left & back-right share direction)
    const sign = (side === 'L') === front ? 1 : -1;
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * Math.PI * 2;
      const r = new THREE.Mesh(rollerGeo, rollerMat);
      r.position.set(0, Math.cos(a) * (R - rr), Math.sin(a) * (R - rr));
      r.rotation.set(a, 0, Math.PI / 2 + sign * Math.PI / 4);
      g.add(r);
    }
  } else {
    const tire = new THREE.Mesh(new THREE.CylinderGeometry(R, R, WHEEL_W, 24),
      new THREE.MeshStandardMaterial({ color: 0x1c1c1c, roughness: 0.9 }));
    tire.rotation.z = Math.PI / 2;
    g.add(tire);
    const blockMat = new THREE.MeshStandardMaterial({ color: 0x3a3a3a, roughness: 0.9 });
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      const b = new THREE.Mesh(new THREE.BoxGeometry(WHEEL_W * 1.02, 0.35, 0.5), blockMat);
      b.position.set(0, Math.cos(a) * R, Math.sin(a) * R);
      b.rotation.x = a;
      g.add(b);
    }
  }
  // accent marker so wheel spin is easy to see
  const mark = new THREE.Mesh(new THREE.BoxGeometry(WHEEL_W * 1.05, 0.5, 0.5),
    new THREE.MeshStandardMaterial({ color: accent, emissive: 0x2a3300 }));
  mark.position.y = R * 0.55;
  g.add(mark);
  return g;
}

export class Robot {
  constructor(scene, { logoUrl, drivetrain, allianceColor = 0xd4ff1a, config } = {}) {
    this.scene = scene;
    this.x = 0; this.z = 0; this.h = 0;       // h = heading (rad). forward = (-sin h, -cos h)
    this.vx = 0; this.vz = 0; this.w = 0;
    this.cmd = { fwd: 0, strafe: 0, turn: 0, boost: false, brake: false };
    this.mech = { lift: 0, arm: 0 };          // -1..1 mechanism commands (held)
    this.speedScale = 1;
    this.held = [];
    this.lift = 0;          // whole-robot lift (season hanging/ascent animations)
    this.liftTarget = 0;
    this.groundY = 0;       // height of a custom ramp/platform under the robot
    this.liftExt = 0;       // lift mechanism extension (in)
    this.armAngle = 0;      // arm angle (rad, 0 = level/forward, up to ~1.7)
    this.clawClosed = false;
    this.attachmentOut = false;
    this.contacts = [];
    this.wheelAngles = [0, 0, 0, 0];
    this.logoUrl = logoUrl;
    this.allianceColor = allianceColor;
    this.group = new THREE.Group();
    scene.add(this.group);
    this.applyConfig(config || { ...DEFAULT_ROBOT, drivetrain: drivetrain || DEFAULT_ROBOT.drivetrain }, { rebuild: false });
    this.build();
  }

  applyConfig(cfg, { rebuild = true } = {}) {
    const c = normalizeRobot(cfg);
    this.config = c;
    this.width = c.width; this.length = c.length; this.height = c.height;
    this.size = c.length;                       // used for "front of robot" reach checks
    this.wheelR = c.wheelDiameter / 2;
    this.drivetrain = c.drivetrain;
    this.baseSpeed = c.maxSpeed;
    this.baseTurn = c.turnSpeed * Math.PI / 180;
    this.accel = c.accel;
    this.mass = c.weight;
    this.liftExt = Math.min(this.liftExt, c.lift.on ? c.lift.maxHeight : 0);
    if (!c.arm.on) this.armAngle = 0;
    if (!c.attachment.on) this.attachmentOut = false;
    if (rebuild) {
      const held = this.held.slice();
      this.build();
      held.forEach(p => this.holdAnchor.add(p.mesh));
    }
  }

  has(m) {
    const c = this.config;
    if (m === 'intake') return c.intake.on;
    if (m === 'outtake') return c.outtake;
    return !!(c[m] && c[m].on);
  }

  // Mechanisms the robot actually has (used for controller mechanism selection).
  mechanisms() {
    return ['outtake', 'intake', 'arm', 'lift', 'claw', 'attachment'].filter(m => this.has(m));
  }

  build() {
    const g = this.group;
    while (g.children.length) g.remove(g.children[0]);
    const c = this.config, W = this.width, L = this.length, R = this.wheelR;
    const accent = parseInt((c.color || '#d4ff1a').slice(1), 16);
    const body = new THREE.Group();
    this.body = body;
    g.add(body);
    const metal = new THREE.MeshStandardMaterial({ color: 0x2b2d31, metalness: 0.6, roughness: 0.45 });
    const plate = new THREE.MeshStandardMaterial({ color: 0x17181a, metalness: 0.3, roughness: 0.6 });
    const acc = new THREE.MeshStandardMaterial({ color: accent, roughness: 0.5 });
    const deckY = Math.max(3.4, R * 2 + 0.6);
    // side rails and cross members
    for (const sx of [-1, 1]) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(1.2, 3.2, L - 1), metal);
      rail.position.set(sx * (W / 2 - 3.2), deckY - 1.7, 0);
      rail.castShadow = true; body.add(rail);
    }
    for (const sz of [-1, 1]) {
      const cm = new THREE.Mesh(new THREE.BoxGeometry(W - 1, 2.2, 1.2), metal);
      cm.position.set(0, deckY - 1.9, sz * (L / 2 - 1.2));
      cm.castShadow = true; body.add(cm);
    }
    const deck = new THREE.Mesh(new THREE.BoxGeometry(Math.max(4, W - 6.6), 0.25, L - 2), plate);
    deck.position.set(0, deckY, 0); deck.castShadow = true; deck.receiveShadow = true; body.add(deck);
    this.deckY = deckY;
    // towers up to the configured robot height
    const towerH = Math.max(2, c.height - deckY - 1);
    for (const sx of [-1, 1]) {
      const t = new THREE.Mesh(new THREE.BoxGeometry(1, towerH, 1), metal);
      t.position.set(sx * Math.min(5.5, W / 2 - 3), deckY + towerH / 2, L * 0.2); t.castShadow = true; body.add(t);
    }
    const bar = new THREE.Mesh(new THREE.BoxGeometry(Math.min(12, W - 5), 1, 1), acc);
    bar.position.set(0, deckY + towerH, L * 0.2); bar.castShadow = true; body.add(bar);
    // top plate with the real team logo (kept square so it is never distorted)
    const ls = Math.min(8, W - 8, L - 8);
    if (ls > 3) {
      const top = new THREE.Mesh(new THREE.BoxGeometry(ls + 1, 0.2, ls + 1), plate);
      top.position.set(0, deckY + 0.3, L * 0.14); body.add(top);
      if (this.logoUrl) {
        const tex = new THREE.TextureLoader().load(this.logoUrl);
        tex.colorSpace = THREE.SRGBColorSpace;
        const logo = new THREE.Mesh(new THREE.PlaneGeometry(ls, ls), new THREE.MeshBasicMaterial({ map: tex, transparent: true }));
        logo.rotation.x = -Math.PI / 2;
        logo.position.set(0, deckY + 0.45, L * 0.14);
        body.add(logo);
      }
    }
    // intake at the front (front = local -z)
    this.intakeRoller = null;
    if (c.intake.on) {
      const intake = new THREE.Mesh(new THREE.BoxGeometry(W - 4, 2.4, 2.2), plate);
      intake.position.set(0, 2.2, -L / 2 + 0.6); body.add(intake);
      const roller = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 0.9, W - 5, 12), acc);
      roller.rotation.z = Math.PI / 2; roller.position.set(0, 1.4, -L / 2 - 0.4);
      this.intakeRoller = roller; body.add(roller);
    }
    // front arrow so heading is obvious from the top view
    const arrowShape = new THREE.Shape();
    arrowShape.moveTo(0, -3); arrowShape.lineTo(2.4, 1); arrowShape.lineTo(-2.4, 1); arrowShape.closePath();
    const arrow = new THREE.Mesh(new THREE.ShapeGeometry(arrowShape), new THREE.MeshBasicMaterial({ color: accent }));
    arrow.rotation.x = -Math.PI / 2; arrow.position.set(0, deckY + 0.5, -L / 2 + 4.5); body.add(arrow);
    // alliance flags
    this.flagMat = new THREE.MeshStandardMaterial({ color: this.allianceColor, emissive: this.allianceColor, emissiveIntensity: 0.25 });
    for (const sx of [-1, 1]) {
      const f = new THREE.Mesh(new THREE.BoxGeometry(0.3, 2.2, Math.max(2, Math.min(6, L - 6))), this.flagMat);
      f.position.set(sx * (W / 2 - 2.4), deckY + 0.9, 0); body.add(f);
    }
    // wheels
    this.wheels = [];
    const mec = this.drivetrain === 'mecanum';
    const wx = W / 2 - 1.4, wz = L / 2 - Math.max(2.8, R + 0.6);
    const spots = [['L', true, -wx, -wz], ['R', true, wx, -wz], ['L', false, -wx, wz], ['R', false, wx, wz]];
    for (const [side, front, x, z] of spots) {
      const w = rollerWheel(mec, side, front, R, accent);
      w.position.set(x, R, z);
      w.traverse(o => { if (o.isMesh) o.castShadow = true; });
      body.add(w); this.wheels.push(w);
    }

    // ----- mechanisms -----
    // lift: two rails with a carriage that rises
    this.liftCarriage = null;
    if (c.lift.on) {
      const lh = Math.max(6, c.height - deckY);
      for (const sx of [-1, 1]) {
        const r = new THREE.Mesh(new THREE.BoxGeometry(0.8, lh, 0.8), metal);
        r.position.set(sx * Math.min(4.5, W / 2 - 3), deckY + lh / 2, -L / 2 + 3.5); body.add(r);
      }
      const car = new THREE.Group();
      car.add(new THREE.Mesh(new THREE.BoxGeometry(Math.min(10, W - 5), 1.2, 3), acc));
      car.position.set(0, deckY + 1, -L / 2 + 3.5);
      body.add(car); this.liftCarriage = car; this.liftBaseY = deckY + 1;
    }
    // arm: pivots at the front of the robot (on the lift carriage if there is one)
    this.armPivot = null; this.armTip = null; this.clawL = this.clawR = null;
    if (c.arm.on) {
      const pivot = new THREE.Group();
      const len = c.arm.length;
      const beam = new THREE.Mesh(new THREE.BoxGeometry(1.2, 1.2, len), metal);
      beam.position.z = -len / 2; beam.castShadow = true; pivot.add(beam);
      const tip = new THREE.Group(); tip.position.z = -len; pivot.add(tip);
      this.armTip = tip;
      if (this.liftCarriage) { pivot.position.set(0, 0.6, -1.5); this.liftCarriage.add(pivot); }
      else { pivot.position.set(0, deckY + 2, -L / 2 + 3); body.add(pivot); }
      this.armPivot = pivot;
    }
    // claw: two fingers at the arm tip (or at the front of the robot)
    if (c.claw.on) {
      let holder = this.armTip;
      if (!holder) { holder = new THREE.Group(); holder.position.set(0, deckY + 1, -L / 2 - 0.5); body.add(holder); }
      const fingerGeo = new THREE.BoxGeometry(0.6, 2.5, 3.2);
      this.clawL = new THREE.Mesh(fingerGeo, acc); this.clawR = new THREE.Mesh(fingerGeo, acc);
      this.clawL.position.set(-2.4, 0, -1.4); this.clawR.position.set(2.4, 0, -1.4);
      holder.add(this.clawL, this.clawR);
    }
    // custom attachment: a box that can be deployed forward (pusher / bar)
    this.attachMesh = null;
    if (c.attachment.on) {
      const a = c.attachment;
      const m = new THREE.Mesh(new THREE.BoxGeometry(a.width, a.height, a.length),
        new THREE.MeshStandardMaterial({ color: parseInt(a.color.slice(1), 16), roughness: 0.5 }));
      m.castShadow = true;
      m.position.set(0, a.height / 2 + 0.5, -L / 2 + a.length / 2);
      body.add(m); this.attachMesh = m;
    }
    // held-piece anchor
    this.holdAnchor = new THREE.Group();
    this.holdAnchor.position.set(0, deckY + 2.7, -1);
    body.add(this.holdAnchor);
    this.syncMesh();
  }

  setDrivetrain(type) { if (type !== this.drivetrain) this.applyConfig({ ...this.config, drivetrain: type }); }
  setAlliance(color) { this.allianceColor = color; this.flagMat.color.setHex(color); this.flagMat.emissive.setHex(color); }

  forward() { return [-Math.sin(this.h), -Math.cos(this.h)]; }
  right() { return [Math.cos(this.h), -Math.sin(this.h)]; }
  // Collision footprint. A deployed attachment extends it forward.
  poly(x = this.x, z = this.z, h = this.h) {
    let L = this.length, off = 0;
    if (this.attachmentOut && this.config.attachment.on) {
      const ext = this.config.attachment.reach;
      L += ext; off = ext / 2;
    }
    return boxPoly(x - Math.sin(h) * off, z - Math.cos(h) * off, this.width, L, h);
  }
  frontPoint(dist = this.length / 2) { const [fx, fz] = this.forward(); return [this.x + fx * dist, this.z + fz * dist]; }

  // Highest point (in, above the floor) where the robot can place something. Used by custom goals.
  reachHeight() {
    const c = this.config;
    let h = this.deckY + 3;
    if (c.lift.on) h = Math.max(h, this.liftBaseY + this.liftExt + 1);
    if (c.arm.on) h = Math.max(h, (c.lift.on ? this.liftBaseY + this.liftExt + 0.6 : this.deckY + 2) + Math.sin(this.armAngle) * c.arm.length);
    return h + this.groundY;
  }

  setPose(x, z, h) {
    this.x = x; this.z = z; this.h = h;
    this.vx = this.vz = this.w = 0;
    this.lift = this.liftTarget = 0;
    this.syncMesh();
  }

  get maxSpeed() { return this.baseSpeed * this.speedScale; }

  // dt seconds. cmd values -1..1 (robot-centric). Returns list of things hit.
  update(dt, world) {
    const c = this.cmd;
    const boost = c.boost ? 1.35 : 1;
    let fwd = c.fwd, str = this.drivetrain === 'mecanum' ? c.strafe : 0, turn = c.turn;
    if (this.frozen || this.estop) { fwd = str = turn = 0; }
    let fl = fwd + str + turn, fr = fwd - str - turn, bl = fwd - str + turn, br = fwd + str - turn;
    const m = Math.max(1, Math.abs(fl), Math.abs(fr), Math.abs(bl), Math.abs(br));
    fl /= m; fr /= m; bl /= m; br /= m;
    const vF = (fl + fr + bl + br) / 4, vS = (fl - fr - bl + br) / 4, vT = (fl - fr + bl - br) / 4;
    const vmax = this.maxSpeed * boost;
    const strafeEff = 0.85; // mecanum rollers lose some speed sideways
    const [fx, fz] = this.forward(), [rx, rz] = this.right();
    let tvx = (fx * vF + rx * vS * strafeEff) * vmax;
    let tvz = (fz * vF + rz * vS * strafeEff) * vmax;
    let tw = -vT * this.baseTurn * Math.min(1.4, this.speedScale) * (c.boost ? 1.15 : 1);
    const brake = c.brake || this.estop;
    if (brake) { tvx = tvz = tw = 0; }
    const acc = (brake ? this.accel * 2.5 : this.accel) * dt;
    const dvx = tvx - this.vx, dvz = tvz - this.vz, dl = Math.hypot(dvx, dvz);
    if (dl > acc) { this.vx += dvx / dl * acc; this.vz += dvz / dl * acc; } else { this.vx = tvx; this.vz = tvz; }
    const ta = (brake ? TURN_ACCEL * 2.5 : TURN_ACCEL) * dt;
    this.w += Math.max(-ta, Math.min(ta, tw - this.w));
    if (this.lift > 0.5) { this.vx = this.vz = this.w = 0; }

    // mechanisms (held commands)
    const cfg = this.config;
    if (!this.estop && !this.frozen) {
      if (cfg.lift.on) this.liftExt = Math.max(0, Math.min(cfg.lift.maxHeight, this.liftExt + this.mech.lift * cfg.lift.speed * dt));
      if (cfg.arm.on) this.armAngle = Math.max(-0.2, Math.min(1.7, this.armAngle + this.mech.arm * 1.6 * dt));
    }

    const prev = [this.x, this.z, this.h];
    this.x += this.vx * dt; this.z += this.vz * dt; this.h += this.w * dt;
    const hits = world.resolveRobot(() => this.poly(), (dx, dz, nx, nz) => {
      if (!Number.isFinite(dx) || !Number.isFinite(dz)) return;
      this.x += dx; this.z += dz;
      const vn = this.vx * nx + this.vz * nz;
      if (vn < 0) { this.vx -= vn * nx; this.vz -= vn * nz; }
    });
    if (!Number.isFinite(this.x) || !Number.isFinite(this.z) || !Number.isFinite(this.h)) {
      console.warn('Robot pose became invalid; restoring the last good pose.', { prev, vx: this.vx, vz: this.vz, w: this.w, cmd: this.cmd });
      [this.x, this.z, this.h] = prev; this.vx = this.vz = this.w = 0;
    }
    this.contacts = hits;

    // wheel spin from actual motion (so blocked wheels slow down visually)
    const lf = this.vx * fx + this.vz * fz, ls = (this.vx * rx + this.vz * rz) / strafeEff;
    const lt = -this.w * Math.max(this.width, this.length) * 0.7;
    const wl = [lf + ls + lt, lf - ls - lt, lf - ls + lt, lf + ls - lt]; // FL, FR, BL, BR
    for (let i = 0; i < 4; i++) this.wheelAngles[i] -= (wl[i] / this.wheelR) * dt;
    this.lift += (this.liftTarget - this.lift) * Math.min(1, dt * 3);
    this.syncMesh(dt);
    return hits;
  }

  syncMesh(dt = 0) {
    this.group.position.set(this.x, this.lift + this.groundY, this.z);
    this.group.rotation.y = this.h;
    if (this.wheels) this.wheels.forEach((w, i) => { w.rotation.x = this.wheelAngles[i]; });
    if (this.intakeRoller && this.intakeOn) this.intakeRoller.rotation.x += dt * 20;
    if (this.liftCarriage) this.liftCarriage.position.y = this.liftBaseY + this.liftExt;
    if (this.armPivot) this.armPivot.rotation.x = this.armAngle;
    if (this.clawL) { const o = this.clawClosed ? 1.0 : 2.6; this.clawL.position.x = -o; this.clawR.position.x = o; }
    if (this.attachMesh) {
      const a = this.config.attachment;
      this.attachMesh.position.z = -this.length / 2 + a.length / 2 - (this.attachmentOut ? a.reach : 0);
    }
  }

  dispose() { this.scene.remove(this.group); }
}
