// custom/model.js — the custom field object model, the object library and validation
// (every value is clamped so saved or imported fields can never break the simulation).
// No 3D code here, so the main menu can use it. Units: inches, degrees for rotation.

export const SHAPES = {
  box: 'Box', cylinder: 'Cylinder', cone: 'Cone', sphere: 'Sphere', ramp: 'Ramp',
  goal: 'Floor goal (open box)', basket: 'Basket (raised)', zone: 'Flat zone', pole: 'Pole',
  gate: 'Gate (mechanism)', spinner: 'Spinner (mechanism)', conveyor: 'Conveyor (mechanism)',
};
export const MATERIALS = { plastic: 'Plastic', metal: 'Metal', wood: 'Wood', foam: 'Foam', glass: 'Clear (glass)', glow: 'Glowing' };
export const BODIES = {
  static: 'Static — never moves',
  movable: 'Movable — light, slides when hit',
  pushable: 'Pushable — heavy, moves only while pushed',
};
export const TRIGGER_ACTIONS = {
  points: 'Give points', toggle: 'Toggle another object (open/close, show/hide)',
  checkpoint: 'Course checkpoint', finish: 'Finish line (ends a scenario)', message: 'Show a message',
};
export const ZONE_ROLES = { score: 'Scoring zone (objects inside)', park: 'Parking zone (robot inside)', start: 'Starting zone (robot starts here)', plain: 'Plain marking' };

// Base object with every property. Library presets override parts of it.
export const BASE = {
  id: '', name: 'Object', kind: 'custom', shape: 'box',
  x: 0, y: 0, z: 0, rot: 0, w: 6, d: 6, h: 6,
  color: '#8a8f96', material: 'plastic', visible: true,
  body: 'static', collide: true, mass: 5,
  pickup: false, scoring: false, points: 0, tag: 'element',
  trigger: false, triggerAction: 'points', triggerPoints: 5, triggerOnce: true, triggerTarget: '', triggerOrder: 1, message: '',
  goal: { enabled: true, accepts: 'any', required: 3, mode: 'each', points: 5, needReach: true },
  zone: { role: 'score', accepts: 'any', points: 3, alliance: 'any' },
  mech: { speed: 90, open: false },
};

// The object library shown by "+ ADD CUSTOM ELEMENT".
export const LIBRARY = [
  { group: 'Blocks & shapes', items: [
    { kind: 'block', label: 'Custom block', p: { name: 'Block', shape: 'box', w: 8, d: 8, h: 4, color: '#8a8f96' } },
    { kind: 'cube', label: 'Cube', p: { name: 'Cube', shape: 'box', w: 5, d: 5, h: 5, color: '#d4ff1a', body: 'movable', mass: 1, pickup: true, scoring: true, points: 2, tag: 'cube' } },
    { kind: 'rect', label: 'Rectangle', p: { name: 'Rectangle', shape: 'box', w: 24, d: 6, h: 4, color: '#9aa0a8' } },
    { kind: 'cylinder', label: 'Cylinder', p: { name: 'Cylinder', shape: 'cylinder', w: 8, d: 8, h: 8, color: '#5aa0ff', body: 'pushable', mass: 10 } },
    { kind: 'cone', label: 'Cone', p: { name: 'Cone', shape: 'cone', w: 6, d: 6, h: 8, color: '#ff8a1a', body: 'movable', mass: 1, pickup: true, scoring: true, points: 3, tag: 'cone' } },
    { kind: 'sphere', label: 'Sphere', p: { name: 'Sphere', shape: 'sphere', w: 5, d: 5, h: 5, color: '#ffffff', body: 'movable', mass: 0.5, pickup: true, scoring: true, points: 3, tag: 'ball' } },
  ] },
  { group: 'Structures', items: [
    { kind: 'ramp', label: 'Ramp', p: { name: 'Ramp', shape: 'ramp', w: 18, d: 24, h: 4, color: '#6b6f74', collide: false } },
    { kind: 'platform', label: 'Platform', p: { name: 'Platform', shape: 'box', w: 24, d: 24, h: 3, color: '#4b4f54', collide: false } },
    { kind: 'wall', label: 'Wall', p: { name: 'Wall', shape: 'box', w: 48, d: 1.5, h: 12, color: '#cfe6ff', material: 'glass' } },
    { kind: 'barrier', label: 'Barrier', p: { name: 'Barrier', shape: 'box', w: 24, d: 3, h: 3, color: '#ffd21a' } },
    { kind: 'pole', label: 'Pole', p: { name: 'Pole', shape: 'pole', w: 1.5, d: 1.5, h: 36, color: '#b9bec4', material: 'metal' } },
    { kind: 'obstacle', label: 'Obstacle', p: { name: 'Obstacle', shape: 'box', w: 10, d: 10, h: 10, color: '#e02424' } },
  ] },
  { group: 'Scoring', items: [
    { kind: 'goal', label: 'Goal', p: { name: 'Goal', shape: 'goal', w: 18, d: 18, h: 6, color: '#d4ff1a', goal: { enabled: true, accepts: 'any', required: 3, mode: 'each', points: 5, needReach: false } } },
    { kind: 'basket', label: 'Basket', p: { name: 'Basket', shape: 'basket', w: 12, d: 12, h: 6, y: 24, color: '#d4ff1a', material: 'metal', goal: { enabled: true, accepts: 'any', required: 3, mode: 'each', points: 8, needReach: true } } },
    { kind: 'scorezone', label: 'Scoring zone', p: { name: 'Scoring zone', shape: 'zone', w: 24, d: 24, h: 0.2, color: '#d4ff1a', collide: false, zone: { role: 'score', accepts: 'any', points: 3, alliance: 'any' } } },
    { kind: 'scoreobj', label: 'Custom scoring object', p: { name: 'Scoring object', shape: 'box', w: 4, d: 4, h: 4, color: '#a96bff', body: 'movable', mass: 1, pickup: true, scoring: true, points: 5, tag: 'element' } },
    { kind: 'element', label: 'Custom game element', p: { name: 'Game element', shape: 'sphere', w: 4, d: 4, h: 4, color: '#ffd21a', body: 'movable', mass: 0.5, pickup: true, scoring: true, points: 2, tag: 'element' } },
  ] },
  { group: 'Zones & triggers', items: [
    { kind: 'startzone', label: 'Starting zone', p: { name: 'Start', shape: 'zone', w: 18, d: 18, h: 0.2, color: '#34d17a', collide: false, zone: { role: 'start', accepts: 'any', points: 0, alliance: 'any' } } },
    { kind: 'parkzone', label: 'Parking zone', p: { name: 'Parking zone', shape: 'zone', w: 24, d: 24, h: 0.2, color: '#1f5fe0', collide: false, zone: { role: 'park', accepts: 'any', points: 10, alliance: 'any' } } },
    { kind: 'trigger', label: 'Trigger zone / button', p: { name: 'Trigger', shape: 'zone', w: 12, d: 12, h: 0.4, color: '#ff4dc4', collide: false, trigger: true, triggerAction: 'points', triggerPoints: 5, zone: { role: 'plain', accepts: 'any', points: 0, alliance: 'any' } } },
    { kind: 'checkpoint', label: 'Course checkpoint', p: { name: 'Checkpoint', shape: 'zone', w: 14, d: 14, h: 0.4, color: '#ffffff', collide: false, trigger: true, triggerAction: 'checkpoint', zone: { role: 'plain', accepts: 'any', points: 0, alliance: 'any' } } },
  ] },
  { group: 'Mechanisms', items: [
    { kind: 'gate', label: 'Gate (opens with Interact or a trigger)', p: { name: 'Gate', shape: 'gate', w: 24, d: 2, h: 10, color: '#ff7a1a' } },
    { kind: 'spinner', label: 'Spinner (rotating bar)', p: { name: 'Spinner', shape: 'spinner', w: 30, d: 2, h: 5, color: '#ff4d4d', mech: { speed: 90, open: false } } },
    { kind: 'conveyor', label: 'Conveyor (moves things along)', p: { name: 'Conveyor', shape: 'conveyor', w: 12, d: 36, h: 0.6, color: '#3a3a3a', collide: false, mech: { speed: 20, open: false } } },
  ] },
  { group: 'Make your own', items: [
    { kind: 'custom', label: 'Blank custom object', p: { name: 'Custom object', shape: 'box', w: 6, d: 6, h: 6, color: '#f4f4ee' } },
  ] },
];

export const libraryItem = kind => LIBRARY.flatMap(g => g.items).find(i => i.kind === kind);

const num = (v, lo, hi, d) => { const n = Number(v); return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : d; };
const pick = (v, obj, d) => (Object.prototype.hasOwnProperty.call(obj, v) ? v : d);
const hex = (v, d) => (/^#[0-9a-f]{6}$/i.test(String(v)) ? String(v).toLowerCase() : d);
const str = (v, n, d) => (v == null ? d : String(v).slice(0, n));

export function newId() { return 'o' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6); }

// Merge with defaults and clamp everything.
export function normalizeObject(o = {}) {
  const B = BASE;
  const g = { ...B.goal, ...(o.goal || {}) }, z = { ...B.zone, ...(o.zone || {}) }, m = { ...B.mech, ...(o.mech || {}) };
  const shape = pick(o.shape, SHAPES, 'box');
  const out = {
    id: str(o.id, 40, '') || newId(),
    name: str(o.name, 40, B.name) || 'Object',
    kind: str(o.kind, 20, 'custom'),
    shape,
    x: num(o.x, -96, 96, 0), y: num(o.y, 0, 60, 0), z: num(o.z, -96, 96, 0), rot: num(o.rot, -360, 360, 0),
    w: num(o.w, 0.5, 144, B.w), d: num(o.d, 0.5, 144, B.d), h: num(o.h, 0.1, 72, B.h),
    color: hex(o.color, B.color), material: pick(o.material, MATERIALS, 'plastic'), visible: o.visible !== false,
    body: pick(o.body, BODIES, 'static'), collide: o.collide !== false, mass: num(o.mass, 0.1, 100, B.mass),
    pickup: !!o.pickup, scoring: !!o.scoring, points: Math.round(num(o.points, -100, 500, 0)), tag: str(o.tag, 24, 'element') || 'element',
    trigger: !!o.trigger, triggerAction: pick(o.triggerAction, TRIGGER_ACTIONS, 'points'), triggerPoints: Math.round(num(o.triggerPoints, -100, 500, 5)),
    triggerOnce: o.triggerOnce !== false, triggerTarget: str(o.triggerTarget, 40, ''), triggerOrder: Math.round(num(o.triggerOrder, 1, 99, 1)), message: str(o.message, 120, ''),
    goal: { enabled: g.enabled !== false, accepts: str(g.accepts, 24, 'any') || 'any', required: Math.round(num(g.required, 1, 50, 3)), mode: g.mode === 'complete' ? 'complete' : 'each', points: Math.round(num(g.points, -100, 500, 5)), needReach: !!g.needReach },
    zone: { role: pick(z.role, ZONE_ROLES, 'score'), accepts: str(z.accepts, 24, 'any') || 'any', points: Math.round(num(z.points, -100, 500, 3)), alliance: ['red', 'blue'].includes(z.alliance) ? z.alliance : 'any' },
    mech: { speed: num(m.speed, -720, 720, 90), open: !!m.open },
  };
  // shape-specific rules
  if (shape === 'zone' || shape === 'conveyor') { out.collide = false; out.body = 'static'; out.h = Math.min(out.h, 2); }
  if (shape === 'goal' || shape === 'basket' || shape === 'gate' || shape === 'spinner') out.body = 'static';
  if (out.trigger) { out.collide = false; out.body = 'static'; }
  if (shape === 'ramp') out.body = 'static';
  if (out.body !== 'static' && out.y > 0) out.y = 0;
  return out;
}

export function fromLibrary(kind, at = {}) {
  const item = libraryItem(kind) || libraryItem('custom');
  return normalizeObject({ ...JSON.parse(JSON.stringify(BASE)), ...JSON.parse(JSON.stringify(item.p)), kind: item.kind, id: newId(), ...at });
}

// Objects the robot drives on top of (no collision, lifts the robot visually).
export const isSurface = o => !o.collide && o.body === 'static' && !o.trigger && (o.shape === 'ramp' || (o.shape === 'box' && o.h <= 8));

