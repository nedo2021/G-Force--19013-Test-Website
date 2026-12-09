// custom/objects.js — 3D meshes and collision footprints for custom field objects.
// The data model and library live in model.js (re-exported here). Units: inches, degrees.
import * as THREE from 'three';
import { boxPoly } from '../physics.js';
export * from './model.js';

/* ---------------- footprint ---------------- */

const rad = deg => deg * Math.PI / 180;

// Convex polygon of the object's footprint on the floor.
export function footprint(o, x = o.x, z = o.z, rotDeg = o.rot) {
  const r = rad(rotDeg);
  if (['cylinder', 'cone', 'sphere', 'pole'].includes(o.shape)) {
    const pts = [], n = 12;
    const c = Math.cos(r), s = Math.sin(r);
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      const lx = Math.cos(a) * o.w / 2, lz = Math.sin(a) * o.d / 2;
      pts.push([x + lx * c + lz * s, z - lx * s + lz * c]);
    }
    return pts;
  }
  return boxPoly(x, z, o.w, o.d, r);
}

// Height of a ramp/platform surface under a world point (or null if not on it).
export function surfaceHeight(o, px, pz) {
  const r = rad(o.rot), c = Math.cos(r), s = Math.sin(r);
  const dx = px - o.x, dz = pz - o.z;
  const lx = dx * c - dz * s, lz = dx * s + dz * c;
  if (Math.abs(lx) > o.w / 2 || Math.abs(lz) > o.d / 2) return null;
  if (o.shape === 'ramp') return o.y + o.h * (0.5 - lz / o.d); // high end at local -z
  return o.y + o.h;
}

/* ---------------- meshes ---------------- */

function material(o, opts = {}) {
  const color = new THREE.Color(o.color);
  const base = { color, ...opts };
  switch (o.material) {
    case 'metal': return new THREE.MeshStandardMaterial({ ...base, metalness: 0.75, roughness: 0.3 });
    case 'wood': return new THREE.MeshStandardMaterial({ ...base, metalness: 0, roughness: 0.85 });
    case 'foam': return new THREE.MeshStandardMaterial({ ...base, metalness: 0, roughness: 1 });
    case 'glass': return new THREE.MeshPhysicalMaterial({ ...base, transparent: true, opacity: 0.32, roughness: 0.05, metalness: 0, depthWrite: false });
    case 'glow': return new THREE.MeshStandardMaterial({ ...base, emissive: color, emissiveIntensity: 0.7, roughness: 0.4 });
    default: return new THREE.MeshStandardMaterial({ ...base, metalness: 0.05, roughness: 0.55 });
  }
}

function rampGeometry(w, d, h) {
  // triangle profile in the y/z plane, extruded along x; high end at local -z
  const s = new THREE.Shape();
  s.moveTo(d / 2, 0); s.lineTo(-d / 2, 0); s.lineTo(-d / 2, h); s.closePath();
  const g = new THREE.ExtrudeGeometry(s, { depth: w, bevelEnabled: false });
  // shape x -> world z, extrude z -> world x
  g.rotateY(Math.PI / 2);
  g.translate(-w / 2, 0, 0);
  return g;
}

// Builds a THREE.Group for one object. The group origin is at the footprint centre on the floor.
// Parts that move (gate panel, spinner bar) are exposed as group.userData.moving.
export function buildMesh(o) {
  const g = new THREE.Group();
  const mat = material(o);
  const add = (geo, y, m = mat) => { const mesh = new THREE.Mesh(geo, m); mesh.position.y = y; mesh.castShadow = o.material !== 'glass'; mesh.receiveShadow = true; g.add(mesh); return mesh; };
  const { w, d, h } = o;
  switch (o.shape) {
    case 'box': add(new THREE.BoxGeometry(w, h, d), o.y + h / 2); break;
    case 'cylinder': { const m = add(new THREE.CylinderGeometry(w / 2, w / 2, h, 24), o.y + h / 2); m.scale.z = d / w; break; }
    case 'pole': { const m = add(new THREE.CylinderGeometry(w / 2, w / 2, h, 14), o.y + h / 2); m.scale.z = d / w; break; }
    case 'cone': { const m = add(new THREE.ConeGeometry(w / 2, h, 24), o.y + h / 2); m.scale.z = d / w; break; }
    case 'sphere': { const m = add(new THREE.SphereGeometry(0.5, 24, 16), o.y + h / 2); m.scale.set(w, h, d); break; }
    case 'ramp': { const m = add(rampGeometry(w, d, h), o.y); m.position.y = o.y; break; }
    case 'goal': {
      const t = Math.min(1, w / 8, d / 8);
      add(new THREE.BoxGeometry(w, 0.3, d), o.y + 0.15);
      for (const [x, z, ww, dd] of [[0, -d / 2 + t / 2, w, t], [0, d / 2 - t / 2, w, t], [-w / 2 + t / 2, 0, t, d], [w / 2 - t / 2, 0, t, d]])
        { const m = add(new THREE.BoxGeometry(ww, h, dd), o.y + h / 2); m.position.x = x; m.position.z = z; }
      break;
    }
    case 'basket': {
      const t = Math.min(0.8, w / 8, d / 8);
      const metal = new THREE.MeshStandardMaterial({ color: 0x9aa0a8, metalness: 0.7, roughness: 0.35 });
      if (o.y > 0.5) add(new THREE.CylinderGeometry(0.8, 0.8, o.y, 10), o.y / 2, metal);
      add(new THREE.BoxGeometry(w, 0.3, d), o.y + 0.15);
      for (const [x, z, ww, dd] of [[0, -d / 2 + t / 2, w, t], [0, d / 2 - t / 2, w, t], [-w / 2 + t / 2, 0, t, d], [w / 2 - t / 2, 0, t, d]])
        { const m = add(new THREE.BoxGeometry(ww, h, dd), o.y + h / 2); m.position.x = x; m.position.z = z; }
      break;
    }
    case 'zone': case 'conveyor': {
      const fill = new THREE.Mesh(new THREE.BoxGeometry(w, Math.max(0.05, h), d),
        o.shape === 'conveyor' ? material(o) : new THREE.MeshBasicMaterial({ color: o.color, transparent: true, opacity: o.trigger ? 0.45 : 0.28, depthWrite: false }));
      fill.position.y = Math.max(0.05, h) / 2 + 0.02; g.add(fill);
      // tape border
      const edge = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(w, 0.05, d)), new THREE.LineBasicMaterial({ color: o.color }));
      edge.position.y = 0.08; g.add(edge);
      if (o.shape === 'conveyor') {
        // arrows show the direction (local -z)
        const arrowMat = new THREE.MeshBasicMaterial({ color: 0xd4ff1a });
        const arrows = new THREE.Group();
        for (let i = -2; i <= 2; i++) {
          const s = new THREE.Shape(); s.moveTo(0, 2); s.lineTo(1.8, -1); s.lineTo(-1.8, -1); s.closePath();
          const a = new THREE.Mesh(new THREE.ShapeGeometry(s), arrowMat);
          a.rotation.x = -Math.PI / 2; a.position.set(0, h + 0.1, i * d / 6);
          arrows.add(a);
        }
        g.add(arrows); g.userData.arrows = arrows;
      }
      break;
    }
    case 'gate': {
      const posts = new THREE.MeshStandardMaterial({ color: 0x9aa0a8, metalness: 0.7, roughness: 0.35 });
      for (const sx of [-1, 1]) { const p = add(new THREE.BoxGeometry(1, h + 2, Math.max(1, d)), (h + 2) / 2, posts); p.position.x = sx * (w / 2 + 0.5); }
      const panel = add(new THREE.BoxGeometry(w, h, d), h / 2);
      g.userData.moving = panel;
      break;
    }
    case 'spinner': {
      const hub = new THREE.MeshStandardMaterial({ color: 0x9aa0a8, metalness: 0.7, roughness: 0.35 });
      add(new THREE.CylinderGeometry(1.6, 1.6, h + 1, 16), (h + 1) / 2, hub);
      const bar = add(new THREE.BoxGeometry(w, h * 0.6, d), h * 0.6);
      g.userData.moving = bar;
      break;
    }
  }
  if (o.trigger || o.kind === 'checkpoint') {
    // small post with a disc so triggers are easy to find
    const disc = new THREE.Mesh(new THREE.CylinderGeometry(Math.min(w, d) * 0.18, Math.min(w, d) * 0.18, 0.4, 20), new THREE.MeshBasicMaterial({ color: o.color }));
    disc.position.y = 0.5; g.add(disc);
  }
  g.position.set(o.x, 0, o.z);
  g.rotation.y = rad(o.rot);
  g.visible = o.visible;
  g.userData.objId = o.id;
  g.traverse(m => { m.userData.objId = o.id; });
  return g;
}
