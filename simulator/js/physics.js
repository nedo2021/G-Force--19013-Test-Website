// physics.js — 2D collision on the field floor (x/z plane, units = inches).
// Robots are oriented boxes; field structures are convex polygons or circles;
// game pieces are circles that robots can push around.

export const FIELD_HALF = 72; // 144 in field, origin at centre

export function boxPoly(x, z, w, d, rot = 0) {
  const c = Math.cos(rot), s = Math.sin(rot);
  const hw = w / 2, hd = d / 2;
  // local x -> world (c, -s), local z -> world (s, c)  (matches THREE rotation.y)
  return [[-hw, -hd], [hw, -hd], [hw, hd], [-hw, hd]].map(([lx, lz]) => [x + lx * c + lz * s, z - lx * s + lz * c]);
}

function axesOf(poly) {
  const axes = [];
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i], b = poly[(i + 1) % poly.length];
    let nx = -(b[1] - a[1]), nz = b[0] - a[0];
    const len = Math.hypot(nx, nz) || 1;
    axes.push([nx / len, nz / len]);
  }
  return axes;
}

function project(poly, ax) {
  let min = Infinity, max = -Infinity;
  for (const p of poly) { const v = p[0] * ax[0] + p[1] * ax[1]; if (v < min) min = v; if (v > max) max = v; }
  return [min, max];
}

function centroid(poly) {
  let x = 0, z = 0;
  for (const p of poly) { x += p[0]; z += p[1]; }
  return [x / poly.length, z / poly.length];
}

// Returns {depth, nx, nz} — move A by n*depth to separate from B. Null if no overlap.
export function polyPoly(A, B) {
  let best = null;
  for (const ax of [...axesOf(A), ...axesOf(B)]) {
    const [a0, a1] = project(A, ax), [b0, b1] = project(B, ax);
    const o = Math.min(a1, b1) - Math.max(a0, b0);
    if (o <= 0) return null;
    if (!best || o < best.depth) best = { depth: o, nx: ax[0], nz: ax[1] };
  }
  const ca = centroid(A), cb = centroid(B);
  if ((ca[0] - cb[0]) * best.nx + (ca[1] - cb[1]) * best.nz < 0) { best.nx = -best.nx; best.nz = -best.nz; }
  return best;
}

// Circle vs convex polygon. Returns {depth, nx, nz} pushing the CIRCLE out of the polygon.
export function circlePoly(cx, cz, r, P) {
  let best = null;
  const axes = axesOf(P);
  // closest vertex axis
  let cv = null, cd = Infinity;
  for (const p of P) { const d = Math.hypot(p[0] - cx, p[1] - cz); if (d < cd) { cd = d; cv = p; } }
  if (cv && cd > 1e-6) axes.push([(cx - cv[0]) / cd, (cz - cv[1]) / cd]);
  for (const ax of axes) {
    const [p0, p1] = project(P, ax);
    const c = cx * ax[0] + cz * ax[1];
    const o = Math.min(p1, c + r) - Math.max(p0, c - r);
    if (o <= 0) return null;
    if (!best || o < best.depth) best = { depth: o, nx: ax[0], nz: ax[1] };
  }
  const cp = centroid(P);
  if ((cx - cp[0]) * best.nx + (cz - cp[1]) * best.nz < 0) { best.nx = -best.nx; best.nz = -best.nz; }
  return best;
}

export function pointInPoly(x, z, P) {
  let inside = false;
  for (let i = 0, j = P.length - 1; i < P.length; j = i++) {
    const [xi, zi] = P[i], [xj, zj] = P[j];
    if ((zi > z) !== (zj > z) && x < ((xj - xi) * (z - zi)) / (zj - zi + 1e-12) + xi) inside = !inside;
  }
  return inside;
}

// Area fraction of polygon A inside polygon B, estimated by sampling (used for "fully/partly in zone").
export function fractionInside(A, B, n = 7) {
  const xs = A.map(p => p[0]), zs = A.map(p => p[1]);
  const x0 = Math.min(...xs), x1 = Math.max(...xs), z0 = Math.min(...zs), z1 = Math.max(...zs);
  let tot = 0, ins = 0;
  for (let i = 0; i <= n; i++) for (let j = 0; j <= n; j++) {
    const x = x0 + (x1 - x0) * i / n, z = z0 + (z1 - z0) * j / n;
    if (!pointInPoly(x, z, A)) continue;
    tot++; if (pointInPoly(x, z, B)) ins++;
  }
  return tot ? ins / tot : 0;
}

export function polysOverlap(A, B) { return !!polyPoly(A, B); }

export function segIntersectsPoly(ax, az, bx, bz, P) {
  if (pointInPoly(ax, az, P) || pointInPoly(bx, bz, P)) return true;
  for (let i = 0; i < P.length; i++) {
    const c = P[i], d = P[(i + 1) % P.length];
    if (segSeg(ax, az, bx, bz, c[0], c[1], d[0], d[1])) return true;
  }
  return false;
}

function segSeg(ax, az, bx, bz, cx, cz, dx, dz) {
  const d1 = (dx - cx) * (az - cz) - (dz - cz) * (ax - cx);
  const d2 = (dx - cx) * (bz - cz) - (dz - cz) * (bx - cx);
  const d3 = (bx - ax) * (cz - az) - (bz - az) * (cx - ax);
  const d4 = (bx - ax) * (dz - az) - (bz - az) * (dx - ax);
  return d1 * d2 < 0 && d3 * d4 < 0;
}

/* ---------------- World ---------------- */

export class World {
  constructor() {
    this.obstacles = []; // {kind:'poly', pts, name} | {kind:'circle', x, z, r, name}
    this.pieces = [];    // game pieces with {x,z,r,vx,vz,held,removed,mesh}
    const H = FIELD_HALF, T = 6;
    // perimeter walls (thick boxes just outside the 144 in field)
    this.walls = [
      boxPoly(0, -H - T / 2, 2 * H + 2 * T, T), boxPoly(0, H + T / 2, 2 * H + 2 * T, T),
      boxPoly(-H - T / 2, 0, T, 2 * H + 2 * T), boxPoly(H + T / 2, 0, T, 2 * H + 2 * T),
    ];
  }

  addPoly(pts, name = 'structure') { this.obstacles.push({ kind: 'poly', pts, name }); }
  addCircle(x, z, r, name = 'structure') { this.obstacles.push({ kind: 'circle', x, z, r, name }); }

  // Resolve a robot polygon against walls + obstacles. Returns {dx, dz, hits:[names]}.
  resolveRobot(getPoly, apply) {
    const hits = [];
    for (let iter = 0; iter < 4; iter++) {
      let moved = false;
      const poly = getPoly();
      for (const w of this.walls) {
        const m = polyPoly(poly, w);
        if (m) { apply(m.nx * m.depth, m.nz * m.depth, m.nx, m.nz); hits.push('wall'); moved = true; }
      }
      for (const o of this.obstacles) {
        const p = getPoly();
        let m = null;
        if (o.kind === 'poly') m = polyPoly(p, o.pts);
        else { const c = circlePoly(o.x, o.z, o.r, p); if (c) m = { depth: c.depth, nx: -c.nx, nz: -c.nz }; }
        if (m) { apply(m.nx * m.depth, m.nz * m.depth, m.nx, m.nz); hits.push(o.name); moved = true; }
      }
      if (!moved) break;
    }
    return hits;
  }

  // Does a robot footprint at this pose overlap any structure? (used for path pre-checks)
  poseBlocked(poly) {
    for (const w of this.walls) if (polyPoly(poly, w)) return 'wall';
    for (const o of this.obstacles) {
      if (o.kind === 'poly' ? polyPoly(poly, o.pts) : circlePoly(o.x, o.z, o.r, poly)) return o.name;
    }
    return null;
  }

  stepPieces(dt, robots) {
    const H = FIELD_HALF;
    const live = this.pieces.filter(p => !p.held && !p.removed && !p.locked);
    for (const p of live) {
      // robot pushes
      for (const r of robots) {
        const c = circlePoly(p.x, p.z, p.r, r.poly());
        if (c) {
          p.x += c.nx * c.depth; p.z += c.nz * c.depth;
          const rv = r.vx * c.nx + r.vz * c.nz;
          if (rv > 0) { p.vx += c.nx * rv * 1.1; p.vz += c.nz * rv * 1.1; }
        }
      }
      p.x += p.vx * dt; p.z += p.vz * dt;
      const fr = Math.exp(-dt * (p.friction ?? 4));
      p.vx *= fr; p.vz *= fr;
      if (Math.hypot(p.vx, p.vz) < 0.3) { p.vx = 0; p.vz = 0; }
      // walls
      if (p.x < -H + p.r) { p.x = -H + p.r; p.vx = Math.abs(p.vx) * 0.3; }
      if (p.x > H - p.r) { p.x = H - p.r; p.vx = -Math.abs(p.vx) * 0.3; }
      if (p.z < -H + p.r) { p.z = -H + p.r; p.vz = Math.abs(p.vz) * 0.3; }
      if (p.z > H - p.r) { p.z = H - p.r; p.vz = -Math.abs(p.vz) * 0.3; }
      // structures
      for (const o of this.obstacles) {
        if (p.ignoreObstacles && p.ignoreObstacles.includes(o.name)) continue;
        if (o.kind === 'poly') {
          const c = circlePoly(p.x, p.z, p.r, o.pts);
          if (c) { p.x += c.nx * c.depth; p.z += c.nz * c.depth; }
        } else {
          const dx = p.x - o.x, dz = p.z - o.z, d = Math.hypot(dx, dz), m = p.r + o.r;
          if (d < m && d > 1e-6) { p.x += dx / d * (m - d); p.z += dz / d * (m - d); }
        }
      }
    }
    // piece vs piece (cheap, O(n^2) on live pieces near each other)
    for (let i = 0; i < live.length; i++) for (let j = i + 1; j < live.length; j++) {
      const a = live[i], b = live[j];
      const dx = b.x - a.x, dz = b.z - a.z, m = a.r + b.r;
      if (Math.abs(dx) > m || Math.abs(dz) > m) continue;
      const d = Math.hypot(dx, dz);
      if (d < m && d > 1e-6) {
        const push = (m - d) / 2, nx = dx / d, nz = dz / d;
        a.x -= nx * push; a.z -= nz * push; b.x += nx * push; b.z += nz * push;
      }
    }
  }
}
