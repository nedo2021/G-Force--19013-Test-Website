// path-simulator.js — drives the real 3D robot along a planned path (pure pursuit).
// The follower only sets the robot's drive command; the robot's own physics,
// acceleration limits and collisions still apply, so blocked paths really get blocked.
import { wrapAngle } from './path-planner.js';

export class PathFollower {
  constructor(robot, samples, { speed = 0.7 } = {}) {
    this.robot = robot;
    this.samples = samples;
    this.total = samples[samples.length - 1].d;
    this.idx = 0;
    this.speed = speed;          // fraction of the robot's top speed
    this.state = 'running';      // running | paused | done | stopped
    this.elapsed = 0;
    this.collisions = 0;
    this.lastCollision = -10;
    this.stuckTime = 0;
    this.onCollision = null;
  }

  get progress() {
    if (this.state === 'done') return 1;
    return this.total ? Math.min(1, this.samples[this.idx].d / this.total) : 1;
  }

  pause() { if (this.state === 'running') { this.state = 'paused'; this.robot.cmd = { fwd: 0, strafe: 0, turn: 0, brake: true }; } }
  resume() { if (this.state === 'paused') this.state = 'running'; }
  stop() { this.state = 'stopped'; this.robot.cmd = { fwd: 0, strafe: 0, turn: 0, brake: true }; }

  update(dt) {
    if (this.state !== 'running') return;
    this.elapsed += dt;
    const r = this.robot, S = this.samples;
    // advance along the path to the closest sample ahead (never go backwards)
    let best = this.idx, bd = Infinity;
    for (let i = this.idx; i < Math.min(S.length, this.idx + 80); i++) {
      const d = Math.hypot(S[i].x - r.x, S[i].z - r.z);
      if (d < bd) { bd = d; best = i; }
    }
    this.idx = best;
    const end = S[S.length - 1];
    const remaining = this.total - S[this.idx].d + Math.hypot(end.x - r.x, end.z - r.z) * (this.idx > S.length - 4 ? 1 : 0);
    const L = 10; // lookahead (in)
    let t = this.idx;
    while (t < S.length - 1 && S[t].d - S[this.idx].d < L) t++;
    const tgt = S[t];
    const ex = tgt.x - r.x, ez = tgt.z - r.z;
    const [fx, fz] = r.forward(), [rx, rz] = r.right();
    const vmax = r.maxSpeed;
    // slow down near the end
    const distEnd = Math.hypot(end.x - r.x, end.z - r.z);
    const decel = Math.min(1, (this.idx > S.length - 30 ? distEnd : remaining) / 18 + 0.08);
    const sp = this.speed * decel;
    let fwd = 0, strafe = 0, turn = 0;
    const targetH = (this.idx >= S.length - 2 || distEnd < 3) ? end.h : S[Math.min(S.length - 1, this.idx + 4)].h;
    const herr = wrapAngle(targetH - r.h);
    if (r.drivetrain === 'mecanum') {
      const lf = ex * fx + ez * fz, ls = ex * rx + ez * rz, m = Math.hypot(lf, ls) || 1;
      const k = distEnd < 4 ? Math.min(1, distEnd / 4) : 1;
      fwd = (lf / m) * sp * k; strafe = (ls / m) * sp * k / 0.85;
      turn = Math.max(-1, Math.min(1, -herr * 2.2)) * Math.max(0.35, this.speed);
    } else {
      // tank: point at the lookahead target, drive forward; turn to the end heading at the end
      if (distEnd > 2.5) {
        const want = Math.atan2(-ex, -ez);
        const e = wrapAngle(want - r.h);
        turn = Math.max(-1, Math.min(1, -e * 2.4));
        fwd = Math.max(0, Math.cos(e)) * sp;
      } else {
        turn = Math.max(-1, Math.min(1, -herr * 2.2)) * 0.7;
      }
    }
    r.cmd = { fwd, strafe, turn, boost: false, brake: false };
    // finished?
    // a tank drive cannot strafe, so it finishes within its end-turn radius (2.5 in) instead
    const tol = r.drivetrain === 'mecanum' ? 1.6 : 3;
    if (distEnd < tol && Math.abs(herr) < 0.05 && this.idx >= S.length - 3) {
      this.state = 'done'; r.cmd = { fwd: 0, strafe: 0, turn: 0, brake: true };
    }
    // collision tracking
    const hits = (r.contacts || []).filter(h => h !== 'pieces');
    if (hits.length) {
      if (this.elapsed - this.lastCollision > 0.8) { this.collisions++; this.onCollision && this.onCollision(hits[0]); }
      this.lastCollision = this.elapsed;
    }
    // stuck detection (pushing against a structure without progress)
    if (Math.hypot(r.vx, r.vz) < 2 && Math.abs(r.w) < 0.05 && distEnd > 3) this.stuckTime += dt; else this.stuckTime = 0;
    if (this.stuckTime > 2.5) { this.state = 'stopped'; this.stuck = true; r.cmd = { fwd: 0, strafe: 0, turn: 0, brake: true }; }
  }
}
