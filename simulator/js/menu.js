// menu.js — the simulator's main menu (index.html). It loads no 3D code:
// season previews are small pre-rendered top-down images of each real field.
import { store, loadBoard, clearBoard, loadProgress, loadPaths } from './storage.js';
import { CHALLENGES } from './challenges.js';
import { openSettings, toast, esc, modal, el } from './ui.js';
import { Keyboard } from './keyboard.js';
import { GamepadManager } from './gamepad.js';
import { loadSettings } from './storage.js';
import { loadFields } from './custom/fields.js';
import { openRobotEditor, activeRobot } from './robot-config.js';

import { SEASONS } from './season-list.js';
const seasonById = id => SEASONS.find(s => s.id === id);
let current = seasonById(store.get('season', 'biobuzz')) ? store.get('season', 'biobuzz') : 'biobuzz';

const pane = document.getElementById('pane');
const list = document.getElementById('menuList');
const href = (id, mode, extra = '') => `seasons/${id}.html?mode=${mode}${extra}`;

function setSeason(id) {
  current = id; store.set('season', id);
  const s = seasonById(id);
  document.getElementById('curSeason').textContent = `SEASON: ${s.name} · ${s.year}`;
}

function seasonPicker(label = 'Season') {
  return `<label class="row" style="gap:10px;align-items:center;margin:10px 0">${label}
    <select data-season>${SEASONS.map(s => `<option value="${s.id}"${s.id === current ? ' selected' : ''}>${s.name} · ${s.year}</option>`).join('')}</select></label>`;
}
function bindPicker(after) {
  const sel = pane.querySelector('[data-season]');
  if (sel) sel.onchange = () => { setSeason(sel.value); after && after(); };
}

const PANES = {
  play() {
    const s = seasonById(current);
    pane.innerHTML = `<h2>PLAY A MATCH</h2>
      <p class="hint">A 2:30 practice match on the ${esc(s.name)} field: 30 s AUTO (run one of your saved paths or drive it yourself), an 8 s transition, then 2:00 TELEOP. Scoring follows that season's manual; the results screen shows a breakdown.</p>
      ${seasonPicker()}
      <div class="row" style="gap:10px;flex-wrap:wrap">
        <a class="btn primary" data-go="match" href="${href(current, 'match')}">START ${esc(s.name)} MATCH</a>
        <a class="btn" href="${href(current, 'match', '&alliance=red')}">Play as Red</a>
        <a class="btn" href="${href(current, 'match', '&alliance=blue')}">Play as Blue</a>
      </div>`;
    bindPicker(PANES.play);
  },

  seasons() {
    pane.innerHTML = `<h2>SEASON SELECT</h2>
      <p class="hint">Each season opens its own page with only its own field and scoring. Previews are top-down renders of the simulator's fields.</p>
      <div class="season-grid">${SEASONS.map(s => `
        <article class="season-card${s.id === current ? ' current' : ''}">
          <img src="assets/previews/${s.id}.jpg" alt="Top-down view of the ${esc(s.name)} field in the simulator" loading="lazy" width="360" height="360" style="width:100%;height:auto;aspect-ratio:1;display:block;background:#222">
          <div class="sc-body">
            <b>${esc(s.name)}</b>
            <span class="tag">${esc(s.year)}${s.tag ? ' · ' + esc(s.tag) : ''}</span>
            <div class="row" style="gap:6px">
              <button data-pick="${s.id}" class="${s.id === current ? 'on' : ''}">${s.id === current ? 'Selected' : 'Select'}</button>
              <a class="btn" href="${href(s.id, 'drive')}">Open</a>
            </div>
          </div>
        </article>`).join('')}
      </div>`;
    pane.querySelectorAll('[data-pick]').forEach(b => b.onclick = () => { setSeason(b.dataset.pick); PANES.seasons(); toast(`${seasonById(current).name} selected.`, 'ok'); });
  },

  drive() {
    const s = seasonById(current);
    pane.innerHTML = `<h2>DRIVE ROBOT</h2>
      <p class="hint">Free practice with no clock. Pick up and score game pieces with that season's rules.</p>
      ${seasonPicker()}
      <table class="bd" style="max-width:520px">
        <tr><th>Keyboard</th><td>WASD / arrows drive · Q/E rotate · Shift boost · Space stop · R reset · F intake · G score · H alternate score · C camera · Esc pause</td></tr>
        <tr><th>Mechanisms</th><td>X interact · M activate selected mechanism · N next mechanism · U/J lift · I/K arm · V claw · T attachment · B emergency stop</td></tr>
        <tr><th>Gamepad</th><td>Left stick move · right stick rotate · RT accelerate · LT reverse/brake · A interact · B back · X mechanism · Y camera · LB previous mechanism · RB boost · D-pad mechanism up/down · Start pause (all remappable in Settings)</td></tr>
        <tr><th>Touch</th><td>On-screen joysticks and buttons appear on touch screens</td></tr>
      </table>
      <p class="hint">Keys can be remapped in Settings.</p>
      <a class="btn primary" href="${href(current, 'drive')}">DRIVE ON ${esc(s.name)}</a>`;
    bindPicker(PANES.drive);
  },

  path() {
    const s = seasonById(current);
    const saved = loadPaths(current);
    pane.innerHTML = `<h2>DRAW A PATH</h2>
      <p class="hint">Draw an autonomous path in the top-down view: click to add waypoints, drag to move them, right-click to delete, use the lime knob to set the robot heading. Then press Play to watch the 3D robot drive it. Paths are saved in this browser per season, and can be run in the AUTO period of a match.</p>
      ${seasonPicker()}
      <p class="small">${saved.length ? `${saved.length} saved path${saved.length > 1 ? 's' : ''} for ${esc(s.name)}: ${saved.map(p => esc(p.name)).join(', ')}` : `No saved paths for ${esc(s.name)} yet.`}</p>
      <a class="btn primary" href="${href(current, 'path')}">DRAW ON ${esc(s.name)}</a>`;
    bindPicker(PANES.path);
  },

  challenges() {
    const prog = loadProgress();
    pane.innerHTML = `<h2>CHALLENGES</h2>
      <p class="hint">Every challenge uses the chosen season's own field and scoring.</p>
      ${seasonPicker()}
      ${CHALLENGES.map(c => {
        const p = prog[`${current}:${c.id}`];
        return `<div class="chal"><b>${esc(c.name)}</b>${p && p.done ? ' <span class="ok small">✓ completed</span>' : ''}
          <p class="small">${esc(c.desc)}</p>
          <a class="btn" href="${href(current, 'challenge', '&challenge=' + c.id)}">Start</a></div>`;
      }).join('')}`;
    bindPicker(PANES.challenges);
  },

  build() {
    const s = seasonById(current);
    const fields = loadFields(current);
    pane.innerHTML = `<h2>BUILD A FIELD</h2>
      <p class="hint">Add blocks, goals, obstacles, ramps, zones, triggers and mechanisms in the real 3D field, then drive on it or play it as a scenario. The official field is never changed: you build on an editable copy, or on a blank field. Fields are saved in this browser and can be exported / imported as JSON.</p>
      ${seasonPicker()}
      <div class="row wrap" style="gap:8px">
        <a class="btn primary" href="${href(current, 'build', '&field=new-official')}">COPY THE OFFICIAL ${esc(s.name)} FIELD</a>
        <a class="btn" href="${href(current, 'build', '&field=new-blank')}">START A BLANK FIELD</a>
      </div>
      <h3>Saved ${esc(s.name)} fields</h3>
      ${fields.length ? `<div class="chal-list">${fields.map(f => `<div class="chal"><b>${esc(f.name)}</b> <span class="small">${f.base === 'blank' ? 'Blank' : 'Official copy'} · ${f.objects.length} object${f.objects.length === 1 ? '' : 's'} · ${esc(f.updated.slice(0, 10))}</span>
        <div class="row" style="gap:6px"><a class="btn" href="${href(current, 'build', '&field=' + encodeURIComponent(f.id))}">Edit</a><a class="btn" href="${href(current, 'drive', '&field=' + encodeURIComponent(f.id))}">Drive</a></div></div>`).join('')}</div>`
        : '<p class="small">No saved fields for this season yet.</p>'}`;
    bindPicker(PANES.build);
  },

  robot() {
    const r = activeRobot();
    pane.innerHTML = `<h2>ROBOT SETUP</h2>
      <p class="hint">Size, drivetrain (mecanum or tank), wheels, speed, turning, acceleration, weight and mechanisms (intake, outtake, arm, lift, claw, custom attachment). Save several robots and use them in every season; season limits are shown as warnings.</p>
      ${seasonPicker('Check limits for')}
      <p>In use: <b>${esc(r.name)}</b> <span class="small">· ${r.width} × ${r.length} × ${r.height} in · ${r.drivetrain} · ${r.maxSpeed} in/s</span></p>
      <button class="primary" data-robot>OPEN ROBOT SETUP</button>`;
    bindPicker(PANES.robot);
    // only the name and the possession limit are needed for the warnings (no 3D code is loaded here)
    pane.querySelector('[data-robot]').onclick = () => openRobotEditor({ season: seasonById(current), onApply: () => PANES.robot() });
  },

  board() {
    const filter = store.get('boardFilter', 'all');
    const rows = loadBoard().filter(r => filter === 'all' || r.season === filter);
    const label = id => (seasonById(id) || { name: id }).name;
    pane.innerHTML = `<h2>LEADERBOARD</h2>
      <p class="hint">Scores saved in this browser only (nothing is uploaded). Time challenges are ranked by a time score: 1000 − 10 × seconds.</p>
      <label class="row" style="gap:10px;align-items:center;margin:10px 0">Show
        <select data-filter><option value="all">All seasons</option>${SEASONS.map(s => `<option value="${s.id}"${s.id === filter ? ' selected' : ''}>${s.name}</option>`).join('')}</select></label>
      ${rows.length ? `<div style="overflow-x:auto"><table class="lb-table">
        <tr><th>#</th><th>Name</th><th>Season</th><th>Event</th><th>Score</th><th>Time</th><th>Date</th></tr>
        ${rows.slice(0, 50).map((r, i) => `<tr><td>${i + 1}</td><td>${esc(r.name || '—')}</td><td>${esc(label(r.season))}</td><td>${esc(r.label || r.kind)}</td>
          <td class="n">${esc(r.score)}</td><td>${r.time != null ? esc(Number(r.time).toFixed(2)) + ' s' : '—'}</td><td>${esc((r.date || '').slice(0, 10))}</td></tr>`).join('')}
      </table></div>
      <div class="row" style="margin-top:14px"><button data-clear>Clear leaderboard…</button></div>`
      : '<p class="small">No scores yet. Finish a match or a challenge and choose “Save to leaderboard”.</p>'}`;
    pane.querySelector('[data-filter]').onchange = e => { store.set('boardFilter', e.target.value); PANES.board(); };
    const clr = pane.querySelector('[data-clear]');
    if (clr) clr.onclick = () => {
      const body = el('<div><p>This deletes every saved score in this browser. It cannot be undone.</p><div class="row" style="gap:8px"><button class="primary" data-yes>Delete all scores</button><button data-no>Cancel</button></div></div>');
      const m = modal('Clear leaderboard?', body);
      body.querySelector('[data-no]').onclick = () => m.close();
      body.querySelector('[data-yes]').onclick = () => { clearBoard(); m.close(); PANES.board(); toast('Leaderboard cleared.', 'ok'); };
    };
  },

  settings() {
    pane.innerHTML = `<h2>SETTINGS</h2>
      <p class="hint">Graphics, shadows, performance mode, speed, sensitivity, sound, drivetrain, keyboard remapping and gamepad setup. Saved in this browser and used on every season page.</p>
      <div class="row" style="gap:10px;flex-wrap:wrap"><button class="primary" data-open>Open settings</button></div>
      <p class="small" id="padStatus"></p>`;
    pane.querySelector('[data-open]').onclick = () => openSettings({ keyboard, gamepads });
    const st = pane.querySelector('#padStatus');
    const pads = gamepads.pads();
    st.textContent = pads.length ? `Gamepad connected: ${pads[0].id}` : 'No gamepad detected yet. Connect one and press a button to wake it up.';
  },
};

let settings = loadSettings();
window.addEventListener('sim-settings', () => { settings = loadSettings(); });
const keyboard = new Keyboard(() => settings.keys);
const gamepads = new GamepadManager(() => settings.pad);
gamepads.on('connect', () => { if (store.get('menuPane') === 'settings') PANES.settings(); });
gamepads.on('disconnect', () => { if (store.get('menuPane') === 'settings') PANES.settings(); });
// The menu owns the polling loop so gamepad remapping and the test screen work here too.
gamepads.loopOwned = true;
(function pollLoop() { const top = [...document.querySelectorAll('.modal-back')].pop(); gamepads.poll({ menu: !(top && top.classList.contains('padtest-back')) }); requestAnimationFrame(pollLoop); })();

function show(name) {
  if (!PANES[name]) name = 'play';
  store.set('menuPane', name);
  list.querySelectorAll('button').forEach(b => b.classList.toggle('on', b.dataset.pane === name));
  PANES[name]();
}
list.querySelectorAll('button').forEach(b => b.onclick = () => show(b.dataset.pane));

setSeason(current);
show(new URLSearchParams(location.search).get('pane') || store.get('menuPane', 'play'));

// Intro: shown once per browser tab session.
const intro = document.getElementById('intro');
if (!sessionStorage.getItem('gforce-sim:intro')) {
  intro.hidden = false;
  const go = () => { sessionStorage.setItem('gforce-sim:intro', '1'); intro.classList.add('hide'); setTimeout(() => { intro.hidden = true; }, 650); window.removeEventListener('keydown', onKey); };
  const onKey = e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); go(); } };
  document.getElementById('introGo').onclick = go;
  window.addEventListener('keydown', onKey);
  document.getElementById('introGo').focus();
}
