// robot-config.js — virtual robot configurations: size, drivetrain, wheels, speed, turning,
// acceleration, weight and mechanisms. Several configurations can be saved (LocalStorage)
// and are shared by every season page. Season-specific limits are shown as warnings.
import { store } from './storage.js';
import { el, esc, modal, toast } from './ui.js';

export const DEFAULT_ROBOT = {
  id: 'default',
  name: 'Practice robot (default)',
  color: '#d4ff1a',
  width: 17.5, length: 17.5, height: 14.5,      // in
  drivetrain: 'mecanum',
  wheelDiameter: 4.1,                           // in (~104 mm)
  maxSpeed: 60,                                 // in/s
  turnSpeed: 206,                               // deg/s
  accel: 180,                                   // in/s²
  weight: 30,                                   // lb (used when pushing objects)
  intake: { on: true, capacity: 2 },            // custom objects the robot can hold
  outtake: true,
  arm: { on: false, length: 12 },
  lift: { on: false, maxHeight: 30, speed: 24 },
  claw: { on: false },
  attachment: { on: false, width: 12, length: 3, height: 3, reach: 6, color: '#ffffff' },
};

const num = (v, lo, hi, d) => { const n = Number(v); return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : d; };
const hex = (v, d) => (/^#[0-9a-f]{6}$/i.test(String(v)) ? String(v) : d);

// Clamp every value to a sensible range so a bad or imported config can never break the simulation.
export function normalizeRobot(c = {}) {
  const D = DEFAULT_ROBOT;
  const m = (k) => ({ ...D[k], ...(c[k] || {}) });
  const intake = m('intake'), arm = m('arm'), lift = m('lift'), att = m('attachment');
  return {
    id: String(c.id || D.id).slice(0, 40),
    name: String(c.name || D.name).slice(0, 48),
    color: hex(c.color, D.color),
    width: num(c.width, 8, 30, D.width),
    length: num(c.length, 8, 30, D.length),
    height: num(c.height, 6, 30, D.height),
    drivetrain: c.drivetrain === 'tank' ? 'tank' : 'mecanum',
    wheelDiameter: num(c.wheelDiameter, 2, 6, D.wheelDiameter),
    maxSpeed: num(c.maxSpeed, 10, 120, D.maxSpeed),
    turnSpeed: num(c.turnSpeed, 45, 540, D.turnSpeed),
    accel: num(c.accel, 40, 600, D.accel),
    weight: num(c.weight, 5, 60, D.weight),
    intake: { on: !!intake.on, capacity: Math.round(num(intake.capacity, 1, 6, 2)) },
    outtake: c.outtake !== false,
    arm: { on: !!arm.on, length: num(arm.length, 4, 30, 12) },
    lift: { on: !!lift.on, maxHeight: num(lift.maxHeight, 4, 50, 30), speed: num(lift.speed, 6, 60, 24) },
    claw: { on: !!(c.claw && c.claw.on) },
    attachment: { on: !!att.on, width: num(att.width, 2, 30, 12), length: num(att.length, 1, 12, 3), height: num(att.height, 1, 12, 3), reach: num(att.reach, 0, 18, 6), color: hex(att.color, '#ffffff') },
  };
}

/* ---------------- storage ---------------- */

export function loadRobots() {
  const list = store.get('robots', []).map(normalizeRobot);
  if (!list.some(r => r.id === 'default')) list.unshift(normalizeRobot(DEFAULT_ROBOT));
  return list;
}
export function saveRobots(list) { return store.set('robots', list.filter(r => r.id !== 'default')); }
export function activeRobotId() { return store.get('robotActive', 'default'); }
export function activeRobot() {
  const list = loadRobots();
  return list.find(r => r.id === activeRobotId()) || list[0];
}
export function setActiveRobot(id) {
  store.set('robotActive', id);
  window.dispatchEvent(new CustomEvent('sim-robot', { detail: activeRobot() }));
}

/* ---------------- season limits ---------------- */

// FTC robot rules in these manuals require the robot to fit an 18 × 18 × 18 in sizing box at the start.
// Possession limits come from each season file (`season.capacity`, from its manual).
export function seasonWarnings(cfg, season) {
  const c = normalizeRobot(cfg);
  const w = [];
  if (c.width > 18 || c.length > 18 || c.height > 18)
    w.push(`Starting size ${c.width} × ${c.length} × ${c.height} in is bigger than the 18 × 18 × 18 in FTC sizing limit. Fine for practice, not legal at an event.`);
  if (c.attachment.on && c.length + c.attachment.reach > 18)
    w.push('With the attachment deployed the robot is longer than 18 in. Check your season\'s expansion rules in the manual.');
  if (season && season.capacity != null && c.intake.on && c.intake.capacity > season.capacity)
    w.push(`${season.name}: the manual limits possession to ${season.capacity} game element${season.capacity === 1 ? '' : 's'}. Official ${season.name} pieces still use that limit; your capacity (${c.intake.capacity}) applies only to custom objects.`);
  if (c.lift.on && c.height + c.lift.maxHeight > 60)
    w.push('Very tall lift — check your season\'s height/expansion limits in the manual.');
  return w;
}

/* ---------------- editor ---------------- */

export function openRobotEditor({ season, onApply } = {}) {
  let list = loadRobots();
  let cur = JSON.parse(JSON.stringify(list.find(r => r.id === activeRobotId()) || list[0]));
  const body = el('<div class="robot-editor"></div>');
  const persist = () => { const i = list.findIndex(r => r.id === cur.id); if (i >= 0) list[i] = normalizeRobot(cur); else list.push(normalizeRobot(cur)); saveRobots(list); };

  const field = (label, path, attrs = '', unit = '') => {
    const v = path.split('.').reduce((o, k) => o[k], cur);
    return `<label>${label}${unit ? ` <small>(${unit})</small>` : ''}<input type="number" step="any" data-p="${path}" value="${v}" ${attrs}></label>`;
  };
  const chk = (label, path) => {
    const v = path.split('.').reduce((o, k) => o[k], cur);
    return `<label class="chk"><input type="checkbox" data-p="${path}" ${v ? 'checked' : ''}> ${label}</label>`;
  };

  const render = () => {
    const isDefault = cur.id === 'default';
    const warns = seasonWarnings(cur, season);
    body.innerHTML = `
      <div class="row wrap">
        <select data-x="list" aria-label="Saved robots">${list.map(r => `<option value="${esc(r.id)}" ${r.id === cur.id ? 'selected' : ''}>${esc(r.name)}${r.id === activeRobotId() ? ' (in use)' : ''}</option>`).join('')}</select>
        <button data-x="new">New</button><button data-x="dup">Duplicate</button><button data-x="del" class="danger" ${isDefault ? 'disabled' : ''}>Delete</button>
      </div>
      ${isDefault ? '<p class="hint">The default robot cannot be changed. Press <b>Duplicate</b> to make your own copy to edit.</p>' : ''}
      <fieldset ${isDefault ? 'disabled' : ''}>
      <label>Name <input data-p="name" value="${esc(cur.name)}" maxlength="48"></label>
      <div class="grid3">
        ${field('Width', 'width', 'min="8" max="30"', 'in')}${field('Length', 'length', 'min="8" max="30"', 'in')}${field('Height', 'height', 'min="6" max="30"', 'in')}
      </div>
      <p class="small">Width × length is also the collision footprint.</p>
      <div class="grid3">
        <label>Drivetrain <select data-p="drivetrain"><option value="mecanum" ${cur.drivetrain === 'mecanum' ? 'selected' : ''}>Mecanum</option><option value="tank" ${cur.drivetrain === 'tank' ? 'selected' : ''}>Tank</option></select></label>
        ${field('Wheel diameter', 'wheelDiameter', 'min="2" max="6"', 'in')}
        <label>Accent colour <input type="color" data-p="color" value="${cur.color}"></label>
      </div>
      <div class="grid3">
        ${field('Top speed', 'maxSpeed', 'min="10" max="120"', 'in/s')}${field('Turn speed', 'turnSpeed', 'min="45" max="540"', '°/s')}${field('Acceleration', 'accel', 'min="40" max="600"', 'in/s²')}
      </div>
      ${field('Weight', 'weight', 'min="5" max="60"', 'lb — heavier robots push objects more easily')}
      <h3>Mechanisms</h3>
      <div class="mech-grid">
        <div>${chk('Intake (picks up objects)', 'intake.on')}${field('Capacity', 'intake.capacity', 'min="1" max="6" step="1"', 'objects')}</div>
        <div>${chk('Outtake (scores / releases)', 'outtake')}</div>
        <div>${chk('Arm', 'arm.on')}${field('Arm length', 'arm.length', 'min="4" max="30"', 'in')}</div>
        <div>${chk('Lift', 'lift.on')}${field('Max extension', 'lift.maxHeight', 'min="4" max="50"', 'in')}${field('Lift speed', 'lift.speed', 'min="6" max="60"', 'in/s')}</div>
        <div>${chk('Claw (grab / release one object)', 'claw.on')}</div>
        <div>${chk('Custom attachment (deployable pusher)', 'attachment.on')}
          <div class="grid3">${field('W', 'attachment.width', 'min="2" max="30"', 'in')}${field('L', 'attachment.length', 'min="1" max="12"', 'in')}${field('H', 'attachment.height', 'min="1" max="12"', 'in')}</div>
          ${field('Deploy reach', 'attachment.reach', 'min="0" max="18"', 'in')}<label>Colour <input type="color" data-p="attachment.color" value="${cur.attachment.color}"></label></div>
      </div>
      </fieldset>
      <p class="small">The arm and lift set how high the robot can reach. Custom goals placed higher than that need them.</p>
      ${warns.length ? `<div class="warnbox">${warns.map(w => `<div>⚠ ${esc(w)}</div>`).join('')}</div>` : `<div class="okbox">✓ Fits the 18 in FTC starting size${season ? ` · no ${esc(season.name)} limit warnings` : ''}.</div>`}
      <div class="row wrap"><button class="primary" data-x="use">Use this robot</button><button data-x="export">Export JSON</button><button data-x="import">Import JSON</button></div>`;

    body.querySelectorAll('[data-p]').forEach(inp => {
      inp.addEventListener(inp.type === 'checkbox' || inp.tagName === 'SELECT' || inp.type === 'color' ? 'change' : 'change', () => {
        const path = inp.dataset.p.split('.');
        let o = cur; for (let i = 0; i < path.length - 1; i++) o = o[path[i]];
        const k = path[path.length - 1];
        o[k] = inp.type === 'checkbox' ? inp.checked : inp.type === 'number' ? Number(inp.value) : inp.value;
        cur = normalizeRobot(cur); persist(); render();
      });
    });
    const q = s => body.querySelector(`[data-x="${s}"]`);
    q('list').onchange = () => { cur = JSON.parse(JSON.stringify(list.find(r => r.id === q('list').value))); render(); };
    q('new').onclick = () => { cur = normalizeRobot({ ...DEFAULT_ROBOT, id: 'r' + Date.now().toString(36), name: `My robot ${list.length}` }); list.push(cur); saveRobots(list); render(); };
    q('dup').onclick = () => { cur = normalizeRobot({ ...JSON.parse(JSON.stringify(cur)), id: 'r' + Date.now().toString(36), name: (cur.name.replace(' (default)', '') + ' copy').slice(0, 48) }); list.push(cur); saveRobots(list); render(); toast('Robot duplicated — you can edit this copy.'); };
    q('del').onclick = () => {
      if (cur.id === 'default' || !confirm(`Delete the robot "${cur.name}"? This cannot be undone.`)) return;
      list = list.filter(r => r.id !== cur.id); saveRobots(list);
      if (activeRobotId() === cur.id) setActiveRobot('default');
      cur = list[0]; render();
    };
    q('use').onclick = () => { persist(); setActiveRobot(cur.id); onApply && onApply(normalizeRobot(cur)); toast(`Now driving: ${cur.name}`, 'ok'); render(); };
    q('export').onclick = () => downloadJSON({ format: 'gforce-sim-robot', version: 1, robot: normalizeRobot(cur) }, `robot-${cur.name}.json`);
    q('import').onclick = () => pickJSON(data => {
      const r = data && data.format === 'gforce-sim-robot' ? data.robot : null;
      if (!r) { toast('That file is not a G-Force simulator robot export.', 'bad'); return; }
      cur = normalizeRobot({ ...r, id: 'r' + Date.now().toString(36) }); list.push(cur); saveRobots(list); render(); toast('Robot imported.', 'ok');
    });
  };
  render();
  return modal('Robot configuration', body, { wide: true });
}

/* ---------------- small JSON file helpers (shared) ---------------- */

export function downloadJSON(obj, name) {
  const blob = new Blob([JSON.stringify(obj, null, 2)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name.replace(/[^a-z0-9._-]+/gi, '-').toLowerCase();
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}

export function pickJSON(cb) {
  const inp = document.createElement('input');
  inp.type = 'file'; inp.accept = 'application/json,.json';
  inp.onchange = async () => {
    const f = inp.files[0]; if (!f) return;
    if (f.size > 2e6) { toast('That file is too big (over 2 MB).', 'bad'); return; }
    try { cb(JSON.parse(await f.text())); } catch { toast('Could not read that file as JSON.', 'bad'); }
  };
  inp.click();
}
