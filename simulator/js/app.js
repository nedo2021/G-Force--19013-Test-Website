// app.js — runs one season page: builds the field, robot and UI, and drives the main loop.
import * as THREE from 'three';
import { createRenderer, FieldKit, COLORS } from './scene.js';
import { Robot } from './robot.js';
import { fractionInside, boxPoly } from './physics.js';
import { CameraRig, CAMERA_MODES } from './camera.js';
import { Keyboard } from './keyboard.js';
import { GamepadManager } from './gamepad.js';
import { TouchControls, isTouchDevice } from './touch.js';
import { PathEditor, newPath, samplePath } from './path-planner.js';
import { PathFollower } from './path-simulator.js';
import { PieceSet, Match, fmtTime, takeHeld, dropPiece } from './scoring.js';
import { takeScreenshot, loadLogo } from './screenshot.js';
import { Recorder, recordingSupport } from './recording.js';
import { sfx, setSound } from './sound.js';
import { loadSettings, saveSettings, loadPaths, savePaths, addBoardEntry, markProgress, loadBoard, loadProgress } from './storage.js';
import { $, el, esc, toast, modal, openSettings, openPadTest, toggleFullscreen } from './ui.js';
import { CHALLENGES, challengeById } from './challenges.js';
import { SEASONS } from './season-list.js';
import { store } from './storage.js';
import { activeRobot, openRobotEditor, downloadJSON, pickJSON } from './robot-config.js';
import { CustomLayer } from './custom/layer.js';
import { FieldBuilder } from './custom/builder.js';
import { footprint } from './custom/objects.js';
import { newField, getField, putField, deleteField, loadFields, loadDraft, saveDraft, clearDraft, parseImport, normalizeScenario, normalizeField, fieldId, SCENARIO_TYPES } from './custom/fields.js';

const LOGO = '../assets/gforce-logo.png';

export function boot(season) {
  let settings = loadSettings();
  setSound(settings.sound, settings.volume);
  const params = new URLSearchParams(location.search);
  document.title = `${season.name} · G-Force 19013 FTC Simulator`;

  /* ---------- field mode: OFFICIAL (read-only), CUSTOM (copy of official) or BLANK ---------- */
  let doc = null;
  const fp = params.get('field');
  if (fp === 'new-official' || fp === 'new-blank') {
    const base = fp === 'new-blank' ? 'blank' : 'official';
    const n = loadFields(season.id).filter(f => f.base === base).length + 1;
    doc = putField(season.id, newField(season.id, base, base === 'blank' ? `Blank field ${n}` : `${season.name} copy ${n}`));
    if (!doc) setTimeout(() => toast('Could not save a new field (LocalStorage is full or blocked).', 'bad', 5000));
  } else if (fp && fp !== 'official') {
    doc = getField(season.id, fp);
    if (!doc) setTimeout(() => toast('That saved field was not found in this browser. Showing the official field.', 'warn', 5000));
  }

  /* ---------- DOM ---------- */
  const app = $('#app');
  app.innerHTML = `
    <header class="topbar">
      <a class="brand" href="../index.html" title="Back to the simulator menu"><img src="${LOGO}" alt="G-Force logo" width="34" height="34"><span><b>G-FORCE 19013</b><small>FTC SIMULATOR</small></span></a>
      <div class="season-name"><b>${esc(season.name)}</b><small>${esc(season.year)}</small></div>
      <nav class="modes" aria-label="Mode">
        <button data-mode="drive">Drive</button><button data-mode="path">Draw a path</button>
        <button data-mode="match">Match</button><button data-mode="challenge">Challenges</button>
        <button data-mode="build">Build field</button>
      </nav>
      <div class="top-actions">
        <select data-field aria-label="Field" title="Official field (read-only), your custom copies, or blank fields"></select>
        <button data-act="save" class="primary" title="Save this custom field (Ctrl+S)" hidden>SAVE</button>
        <button data-act="robot" title="Robot setup: size, drivetrain, speed, mechanisms">Robot</button>
        <button data-act="info" title="Sources and what is approximated">Field info</button>
        <button data-act="settings" title="Settings">Settings</button>
        <button data-act="pause" title="Pause menu (Esc)">❚❚</button>
      </div>
    </header>
    <main class="stage">
      <div class="view"></div>
      <div class="hud">
        <div class="hud-top"><div class="period"></div><div class="clock"></div><div class="score"></div></div>
        <div class="hud-left"></div>
        <div class="pops"></div>
        <div class="hud-banner" hidden></div>
      </div>
      <aside class="panel"></aside>
      <div class="toolbar">
        <div class="cams" role="group" aria-label="Camera">${CAMERA_MODES.map(c => `<button data-cam="${c.id}">${c.label}</button>`).join('')}</div>
        <div class="tools">
          <button data-act="shot-top" title="Save a high-resolution PNG of the top-down view">PNG top</button>
          <button data-act="shot-3d" title="Save a high-resolution PNG of the current 3D view">PNG 3D</button>
          <button data-act="record" title="Record a WebM video of the simulation">● Record</button>
          <button data-act="labels" title="Show or hide field labels">Labels</button>
          <button data-act="reset" title="Reset the robot (R)">Reset</button>
        </div>
      </div>
    </main>`;
  const view = $('.view', app), panel = $('.panel', app), hudLeft = $('.hud-left', app);

  /* ---------- 3D ---------- */
  const { renderer, scene, applySettings, resize } = createRenderer(view, settings);
  const kit = new FieldKit(scene);
  const blank = !!(doc && doc.base === 'blank');
  const L = season.layout || {};
  // a BLANK field has only the tiles, walls and alliance areas; season structures and rules are not loaded
  const fieldInfo = blank ? (kit.base(season.layout), {
    startPoses: [
      { alliance: L.left || 'red', label: `${(L.left || 'red').toUpperCase()} · left wall`, x: -63, z: 0, h: -Math.PI / 2 },
      { alliance: L.right || 'blue', label: `${(L.right || 'blue').toUpperCase()} · right wall`, x: 63, z: 0, h: Math.PI / 2 },
    ],
    checkpoints: [[-40, 40], [0, 0], [40, 40], [40, -40], [-40, -40]],
    parkZone: null,
  }) : season.build(kit);
  const world = kit.world;
  const rig = new CameraRig(renderer.domElement);
  const robot = new Robot(scene, { logoUrl: LOGO, config: activeRobot() });
  robot.speedScale = settings.speed;
  const pieces = new PieceSet(scene, world);
  const match = new Match(season.timing);
  loadLogo(LOGO);

  const state = {
    mode: 'drive', alliance: params.get('alliance') === 'blue' ? 'blue' : params.get('alliance') === 'red' ? 'red' : (fieldInfo.startPoses[0].alliance),
    startIdx: 0, paused: false, follower: null, timeScale: 1, recorder: null, labels: true, challenge: null, padLost: false,
  };

  const ctx = {
    THREE, kit, world, pieces, match, robot,
    get alliance() { return state.alliance; },
    toast, sfx,
    pop: text => popText(text),
    fractionIn: (r, poly) => fractionInside(r.poly(), poly),
    updateObelisk: null,
  };
  const genericRules = {
    setup() {}, periodEnd() {},
    intake() { return 'Nothing to pick up in front of the robot.'; },
    score() { return 'Nothing to score.'; },
    hud() { return ['Blank field: only custom objects and zones score.']; },
  };
  const rules = blank ? genericRules : season.createRules(ctx);
  const layer = new CustomLayer({
    scene, world, robot, match, getAlliance: () => state.alliance, toast, sfx, pop: t => popText(t),
    onEvent: (type) => onLayerEvent(type),
  });
  layer.load(doc ? doc.objects : []);
  ctx.layer = layer;

  function startPoses() {
    const list = [];
    if (doc && doc.scenario.start) list.push({ alliance: state.alliance, label: 'Scenario start (set in the builder)', ...doc.scenario.start });
    for (const p of layer.startPoses()) if (p.alliance === 'any' || p.alliance === state.alliance) list.push({ ...p, alliance: state.alliance });
    list.push(...fieldInfo.startPoses.filter(p => p.alliance === state.alliance));
    return list;
  }
  function startPose() { const s = startPoses(); return s[Math.min(state.startIdx, s.length - 1)]; }

  function resetField({ preload = true } = {}) {
    for (const p of robot.held.splice(0)) p.mesh.removeFromParent();
    pieces.clear();
    layer.reset();
    rules.setup();
    const s = startPose();
    robot.setPose(s.x, s.z, s.h);
    robot.setAlliance(COLORS[state.alliance]);
    robot.frozen = false;
    robot.estop = false;
    robot.attachmentOut = false; robot.liftExt = 0; robot.armAngle = 0; robot.clawClosed = false;
    state.mechAuto = null;
    if (preload && rules.preload) rules.preload(robot);
  }

  function resetRobotOnly() {
    if (match.kind === 'match' && match.period !== 'END') { toast('Reset is off during a match. Use Restart in the pause menu.', 'warn'); return; }
    const s = startPose();
    for (const p of robot.held.splice(0)) { p.mesh.removeFromParent(); p.removed = true; }
    for (const r of [...layer.held, layer.clawHeld].filter(Boolean)) layer.release(r);
    robot.setPose(s.x, s.z, s.h);
    if (rules.preload) rules.preload(robot);
    toast('Robot reset to the start position.');
  }

  /* ---------- input ---------- */
  const keyboard = new Keyboard(() => settings.keys);
  const gamepads = new GamepadManager(() => settings.pad);
  gamepads.loopOwned = true;
  const touch = new TouchControls($('.stage', app), act => action(act));
  const applyTouch = () => touch.setVisible(settings.touch === 'on' || (settings.touch === 'auto' && isTouchDevice()));
  applyTouch();

  const report = (m, okSound) => { if (m) toast(m, /^Released/.test(m) || /opened|closed/.test(m) ? 'info' : 'warn', 2000); else if (okSound) okSound(); };
  const menuOpen = () => !!document.querySelector('.modal-back');

  function doIntake() {
    if (!robot.has('intake')) {
      if (robot.has('claw')) return doClaw();
      return toast('This robot has no intake. Turn one on in Robot setup.', 'warn');
    }
    let m = layer.intake();
    if (m === undefined) m = rules.intake(robot);
    report(m, () => sfx.pick());
    robot.intakeOn = true; setTimeout(() => { robot.intakeOn = false; }, 400);
  }
  function doScore(alt) {
    let m = layer.score();
    if (m === undefined) {
      if (!robot.has('outtake') && !robot.has('claw')) return toast('This robot has no outtake. Turn it on in Robot setup.', 'warn');
      m = rules.score(robot, alt);
    }
    report(m, () => sfx.score());
  }
  function doClaw() {
    if (!robot.has('claw')) return toast('This robot has no claw. Turn one on in Robot setup.', 'warn');
    let m = layer.claw();
    if (m === undefined) {
      // no custom object: the claw works on the season's game pieces too
      robot.clawClosed = !robot.held.length;
      m = robot.held.length ? rules.score(robot, false) : rules.intake(robot);
      if (!robot.held.length) setTimeout(() => { robot.clawClosed = false; }, 300);
    }
    report(m, () => sfx.pick());
  }
  function doAttachment() {
    if (!robot.has('attachment')) return toast('This robot has no custom attachment. Add one in Robot setup.', 'warn');
    robot.attachmentOut = !robot.attachmentOut;
    toast(robot.attachmentOut ? 'Attachment deployed.' : 'Attachment retracted.', 'info', 1000);
  }
  // A / X key: does the most useful thing for where the robot is
  function doInteract() {
    const g = layer.interact();
    if (g !== undefined) return report(g);
    const holdingCustom = layer.held.length || layer.clawHeld;
    if (holdingCustom && layer.goalInFront()) return doScore(false);
    if (layer.hasCustomTarget()) return robot.has('intake') ? doIntake() : doClaw();
    if (holdingCustom) return doScore(false);
    if (robot.has('intake') || robot.has('claw')) {
      const before = robot.held.length;
      const m = robot.has('intake') ? rules.intake(robot) : null;
      if (robot.held.length > before) { sfx.pick(); return; }
      if (robot.held.length) return doScore(false);
      return report(m);
    }
    toast('Nothing to interact with here.', 'info', 1200);
  }
  function mechName(m) { return { outtake: 'Outtake', intake: 'Intake', arm: 'Arm', lift: 'Lift', claw: 'Claw', attachment: 'Attachment' }[m] || m; }
  function selectedMech() { const l = robot.mechanisms(); return l.length ? l[(((state.mechIdx || 0) % l.length) + l.length) % l.length] : null; }
  function cycleMech(d) {
    const l = robot.mechanisms(); if (!l.length) return toast('This robot has no mechanisms. Add them in Robot setup.', 'warn');
    state.mechIdx = (state.mechIdx || 0) + d;
    toast(`Mechanism: ${mechName(selectedMech())}`, 'info', 900);
  }
  function activateMech() {
    const m = selectedMech();
    if (!m) return toast('This robot has no mechanisms. Add them in Robot setup.', 'warn');
    if (m === 'outtake') return doScore(false);
    if (m === 'intake') return doIntake();
    if (m === 'claw') return doClaw();
    if (m === 'attachment') return doAttachment();
    if (m === 'lift') { const max = robot.config.lift.maxHeight; state.mechAuto = { lift: robot.liftExt > max / 2 ? 0 : max }; return; }
    if (m === 'arm') { state.mechAuto = { arm: robot.armAngle > 0.6 ? 0 : 1.2 }; }
  }
  function toggleEstop(force) {
    robot.estop = force ?? !robot.estop;
    robot.cmd = { fwd: 0, strafe: 0, turn: 0, brake: true };
    if (robot.estop) { robot.vx = robot.vz = robot.w = 0; robot.mech = { lift: 0, arm: 0 }; state.mechAuto = null; stopFollower(); sfx.warn(); }
    else gamepads.disarm(); // nothing moves until the sticks are released
    const b = $('.hud-banner', app);
    b.textContent = 'EMERGENCY STOP — press it again (B key / View button) to release'; b.hidden = !robot.estop; b.classList.toggle('estop', robot.estop);
  }

  function action(a) {
    if (a === 'pause') return togglePause();
    if (a === 'back') { const x = [...document.querySelectorAll('.modal-back')].pop()?.querySelector('.x'); if (x) x.click(); return; }
    if (menuOpen()) return; // no accidental robot actions while a menu or dialog is open
    if (a === 'estop') return toggleEstop();
    if (state.paused) return;
    if (a === 'camera') { const i = CAMERA_MODES.findIndex(c => c.id === rig.mode); setCamera(CAMERA_MODES[(i + 1) % CAMERA_MODES.length].id); return; }
    if (state.mode === 'build') return;
    if (a === 'reset') return resetRobotOnly();
    if (a === 'prevMech' || a === 'nextMech') return cycleMech(a === 'prevMech' ? -1 : 1);
    if (state.mode === 'path' && !state.follower) return;
    if (!match.canDrive && match.kind !== 'free') return;
    if (match.kind === 'match' && match.period === 'AUTO' && state.autoByPath) return;
    if (robot.estop) { toast('Emergency stop is on. Press it again to release.', 'warn'); return; }
    if (robot.frozen) return;
    if (a === 'intake') doIntake();
    else if (a === 'score' || a === 'scoreAlt') doScore(a === 'scoreAlt');
    else if (a === 'interact') doInteract();
    else if (a === 'mechanism') activateMech();
    else if (a === 'claw') doClaw();
    else if (a === 'attachment') doAttachment();
  }
  ['reset', 'intake', 'score', 'scoreAlt', 'camera', 'pause', 'interact', 'mechanism', 'nextMech', 'prevMech', 'claw', 'attachment', 'estop'].forEach(a => keyboard.on(a, () => action(a)));
  gamepads.on('button', a => action(a));
  gamepads.on('connect', p => toast(`Controller connected: ${p.id.slice(0, 60)} — release the sticks to arm it.`, 'ok', 3500));
  gamepads.on('disconnect', () => {
    // safe stop: zero every command immediately and pause if a match is running
    robot.cmd = { fwd: 0, strafe: 0, turn: 0, brake: true };
    robot.vx = robot.vz = robot.w = 0;
    robot.mech = { lift: 0, arm: 0 }; state.mechAuto = null;
    state.padLost = true;
    toast('Controller disconnected — robot stopped safely.', 'bad', 4000);
    sfx.warn();
    if (match.kind !== 'free' && !state.paused) togglePause();
  });
  gamepads.on('armed', () => { state.padLost = false; });

  /* ---------- camera + view ---------- */
  function setCamera(m) {
    if (state.mode === 'path' && !state.follower && m !== 'top') { toast('Path drawing uses the top-down view. Press Play to watch in 3D.', 'warn'); m = 'top'; }
    rig.setMode(m);
    app.querySelectorAll('[data-cam]').forEach(b => b.classList.toggle('on', b.dataset.cam === m));
  }
  app.querySelectorAll('[data-cam]').forEach(b => b.onclick = () => setCamera(b.dataset.cam));
  const onResize = () => { const [w, h] = resize(); rig.resize(w, h); };
  window.addEventListener('resize', onResize);
  new ResizeObserver(onResize).observe(view);

  // a different robot configuration was chosen (here or in another tab)
  window.addEventListener('sim-robot', e => applyRobot(e.detail));
  function applyRobot(cfg) {
    robot.applyConfig(cfg);
    robot.speedScale = settings.speed;
    layer.layoutHeld();
    layer.rebuildColliders();
    editor.robotSize = Math.max(robot.width, robot.length);
    if (state.mode === 'build') builder.updateSelection();
  }

  window.addEventListener('sim-settings', e => {
    settings = e.detail;
    applySettings(settings);
    robot.speedScale = settings.speed;
    setSound(settings.sound, settings.volume);
    applyTouch(); onResize();
  });

  /* ---------- toolbar ---------- */
  const fileBase = `gforce19013-${season.id}`;
  app.querySelector('[data-act="shot-top"]').onclick = () => shot('top');
  app.querySelector('[data-act="shot-3d"]').onclick = () => shot('3d');
  async function shot(v) {
    if (v === '3d' && rig.mode === 'top') { toast('Switch to a 3D camera first (Third-person, Follow, Free or Cinematic).', 'warn'); return; }
    try {
      const r = await takeScreenshot({ renderer, scene, camera: rig.camera, rig, seasonTitle: season.title, fileBase, view: v });
      toast(`Saved PNG (${r.width} × ${r.height}).`, 'ok');
    } catch (e) { toast('Screenshot failed: ' + e.message, 'bad'); }
  }
  const recBtn = app.querySelector('[data-act="record"]');
  recBtn.onclick = async () => {
    if (state.recorder && state.recorder.active) {
      recBtn.textContent = '● Record'; recBtn.classList.remove('rec');
      const blob = await state.recorder.stop();
      toast(`Saved WebM video (${(blob.size / 1e6).toFixed(1)} MB).`, 'ok');
      return;
    }
    const sup = recordingSupport();
    if (!sup.ok) { modal('Video recording not available', el(`<p>${esc(sup.why)}</p>`)); return; }
    try {
      state.recorder = new Recorder({ source: renderer.domElement, seasonTitle: season.title, fileBase });
      state.recorder.start();
      recBtn.textContent = '■ Stop recording'; recBtn.classList.add('rec');
      toast('Recording… press Stop recording to save the WebM file.', 'ok');
    } catch (e) { toast('Could not start recording: ' + e.message, 'bad'); }
  };
  app.querySelector('[data-act="labels"]').onclick = () => { state.labels = !state.labels; kit.setLabelsVisible(state.labels); };
  app.querySelector('[data-act="reset"]').onclick = () => resetRobotOnly();
  app.querySelector('[data-act="settings"]').onclick = () => openSettingsModal();
  app.querySelector('[data-act="pause"]').onclick = () => togglePause();
  app.querySelector('[data-act="info"]').onclick = () => openInfo();
  app.querySelector('[data-act="robot"]').onclick = () => {
    keyboard.enabled = false;
    openRobotEditor({ season, onApply: () => {} });
    const obs = new MutationObserver(() => { if (!document.querySelector('.robot-editor')) { keyboard.enabled = true; obs.disconnect(); } });
    obs.observe(document.body, { childList: true });
  };

  function openSettingsModal() {
    keyboard.enabled = false;
    const m = openSettings({ keyboard, gamepads });
    const old = m.root.querySelector('.x').onclick;
    m.root.querySelector('.x').onclick = () => { keyboard.enabled = true; old(); };
    const obs = new MutationObserver(() => { if (!document.body.contains(m.root)) { keyboard.enabled = true; obs.disconnect(); } });
    obs.observe(document.body, { childList: true });
  }

  function openInfo() {
    const b = el(`<div class="info">
      <p>Built from the <a href="${season.manual.url}" target="_blank" rel="noopener">${esc(season.manual.label)}</a>. The manual always wins over this simulator.</p>
      <h3>Taken from the official manual</h3><ul>${season.facts.map(f => `<li>${esc(f)}</li>`).join('')}</ul>
      <h3>Approximated in this simulator</h3><ul>${season.approximations.map(f => `<li>${esc(f)}</li>`).join('')}</ul>
      <h3>Not simulated</h3><ul>${season.notSimulated.map(f => `<li>${esc(f)}</li>`).join('')}</ul>
      <h3>Robot</h3><ul><li>${esc(robot.config.name)}: ${robot.width} × ${robot.length} × ${robot.height} in, ${robot.drivetrain}, top speed ${robot.baseSpeed} in/s${robot.mechanisms().length ? ', ' + robot.mechanisms().map(mechName).join(', ') : ''}. A virtual practice robot, not a model of any real G-Force robot. Robot height limits under official structures are not enforced.</li></ul>
      <h3>Field</h3><ul><li>${doc ? `Custom field "${esc(doc.name)}" (${doc.base === 'blank' ? 'blank field — no official structures, pieces or scoring' : 'official field plus your custom objects'}), ${doc.objects.length} custom object${doc.objects.length === 1 ? '' : 's'}.` : 'Official field (read-only). Use Build field to make an editable copy.'}</li>
      <li>Custom objects use the simulator's 2D floor physics: they slide, get pushed and block, but do not tip, stack physically or bounce. Heights are used for reach checks, ramps and driving under raised objects.</li></ul>
      <h3>Season controls</h3><ul>${season.controls.map(f => `<li>${esc(f)}</li>`).join('')}</ul></div>`);
    modal(`${season.name} · field info & sources`, b, { wide: true });
  }

  /* ---------- pause ---------- */
  function togglePause(force) {
    const want = force ?? !state.paused;
    if (want === state.paused) return;
    state.paused = want;
    if (want) {
      robot.cmd = { fwd: 0, strafe: 0, turn: 0, brake: true };
      const b = el(`<div class="pause-menu">
        <button data-p="resume" class="primary">Resume</button>
        <div class="pause-season"><label for="pause-season-sel">Season</label> <select id="pause-season-sel" data-p="season">${SEASONS.map(x => `<option value="${x.id}" ${x.id === season.id ? 'selected' : ''}>${esc(x.name)} · ${esc(x.year)}</option>`).join('')}</select>
          <button data-p="go-season" disabled>Switch</button></div>
        <button data-p="restart">Restart ${match.kind === 'match' ? 'match' : state.challenge ? 'challenge' : 'field'}</button>
        <button data-p="settings">Settings</button>
        <button data-p="pad">Controller test</button>
        <button data-p="controls">Controls</button>
        <button data-p="robot">Robot setup</button>
        <button data-p="full">Fullscreen</button>
        <a href="../index.html" class="btn">Exit to main menu</a></div>`);
      const m = modal('Paused', b, { onClose: () => { if (state.paused) togglePause(false); } });
      state.pauseModal = m;
      b.querySelector('[data-p="resume"]').onclick = () => m.close();
      b.querySelector('[data-p="restart"]').onclick = () => { m.close(); restart(); };
      b.querySelector('[data-p="settings"]').onclick = () => openSettingsModal();
      b.querySelector('[data-p="pad"]').onclick = () => openPadTest(gamepads);
      b.querySelector('[data-p="controls"]').onclick = () => openControls();
      b.querySelector('[data-p="robot"]').onclick = () => openRobotEditor({ season, onApply: () => {} });
      b.querySelector('[data-p="full"]').onclick = () => toggleFullscreen();
      // choosing a season and switching are separate steps, so arrow keys / D-pad can browse the list
      const seasonSel = b.querySelector('[data-p="season"]'), goSeason = b.querySelector('[data-p="go-season"]');
      seasonSel.onchange = () => { goSeason.disabled = seasonSel.value === season.id; };
      goSeason.onclick = () => switchSeason(seasonSel.value);
      if (state.follower) state.follower.pause();
    } else {
      gamepads.disarm(); // after a menu, the pad only drives again once every control is released
      if (state.pauseModal) { const m = state.pauseModal; state.pauseModal = null; if (document.body.contains(m.root)) m.close(); }
      if (state.follower && state.follower.state === 'paused' && !state.userPausedPath) state.follower.resume();
    }
  }

  // Open another season in the same mode. Custom fields belong to one season, so the new
  // season opens its official field; the current field is saved first.
  function switchSeason(id) {
    if (id === season.id || !SEASONS.some(x => x.id === id)) return;
    if (doc && state.dirty) saveField();
    store.set('season', id); // the main menu shows the same season
    location.href = `${id}.html?mode=${encodeURIComponent(state.mode)}&alliance=${encodeURIComponent(state.alliance)}`;
  }

  function openControls() {
    const k = settings.keys;
    const kn = a => (k[a] || []).map(c => c.replace('Key', '').replace('Arrow', '')).join(' / ') || 'not set';
    modal('Controls', el(`<div class="info"><table class="map">
      <tr><th>Drive</th><td>${kn('forward')} · ${kn('back')}</td></tr><tr><th>Strafe</th><td>${kn('left')} · ${kn('right')}</td></tr>
      <tr><th>Rotate</th><td>${kn('rotL')} · ${kn('rotR')}</td></tr><tr><th>Stop</th><td>${kn('stop')}</td></tr><tr><th>Boost</th><td>${kn('boost')} (hold)</td></tr>
      <tr><th>Intake</th><td>${kn('intake')}</td></tr><tr><th>Score</th><td>${kn('score')}</td></tr><tr><th>Score (alternate)</th><td>${kn('scoreAlt')}</td></tr>
      <tr><th>Reset</th><td>${kn('reset')}</td></tr><tr><th>Camera</th><td>${kn('camera')}</td></tr><tr><th>Pause</th><td>${kn('pause')}</td></tr>
      <tr><th>Interact</th><td>${kn('interact')}</td></tr><tr><th>Mechanism</th><td>${kn('mechanism')} activate · ${kn('nextMech')} next · ${kn('prevMech')} previous</td></tr>
      <tr><th>Lift</th><td>${kn('liftUp')} / ${kn('liftDown')}</td></tr><tr><th>Arm</th><td>${kn('armUp')} / ${kn('armDown')}</td></tr>
      <tr><th>Claw</th><td>${kn('claw')}</td></tr><tr><th>Attachment</th><td>${kn('attachment')}</td></tr><tr><th>Emergency stop</th><td>${kn('estop')}</td></tr></table>
      <p>Controller: left stick move · right stick rotate · RT accelerate · LT reverse/brake · A interact · B back · X activate mechanism · Y camera · LB previous mechanism · RB boost · D-pad up/down move the selected mechanism · View emergency stop · Start pause. Remap everything in Settings.</p>
      <h3>${esc(season.name)}</h3><ul>${season.controls.map(c => `<li>${esc(c)}</li>`).join('')}</ul></div>`));
  }

  /* ---------- modes ---------- */
  app.querySelectorAll('[data-mode]').forEach(b => b.onclick = () => setMode(b.dataset.mode));

  function stopFollower() { if (state.follower) { state.follower.stop(); state.follower = null; } state.autoByPath = false; }

  function setMode(mode, opts = {}) {
    stopFollower();
    state.challenge = null;
    if (state.mode === 'build' && mode !== 'build') builder.setActive(false);
    state.mode = mode;
    app.querySelectorAll('[data-mode]').forEach(b => b.classList.toggle('on', b.dataset.mode === mode));
    editor.setActive(mode === 'path');
    challengeGroup.visible = false;
    match.reset('free');
    $('.hud-banner', app).hidden = true;
    history.replaceState(null, '', `?mode=${mode}&alliance=${state.alliance}${doc ? '&field=' + encodeURIComponent(doc.id) : ''}`);
    if (mode === 'drive') { resetField(); renderDrivePanel(); setCamera(settings.camera === 'top' ? 'top' : settings.camera); }
    if (mode === 'path') { resetField({ preload: false }); renderPathPanel(); setCamera('top'); }
    if (mode === 'match') { resetField(); match.reset('ready'); match.period = 'READY'; match.running = false; renderMatchPanel(); setCamera(settings.camera); }
    if (mode === 'challenge') { resetField(); renderChallengePanel(opts.challenge); setCamera(settings.camera); }
    if (mode === 'build') { resetField({ preload: false }); robot.frozen = true; renderBuildPanel(); setCamera('top'); }
  }

  function restart() {
    if (state.mode === 'match') { setMode('match'); }
    else if (state.challenge && state.challenge.def.id === 'custom') { setMode('challenge'); startScenario(); }
    else if (state.challenge) { const id = state.challenge.def.id; setMode('challenge', { challenge: id }); startChallenge(id); }
    else setMode(state.mode);
  }

  function allianceSelect() {
    return `<div class="seg" role="group" aria-label="Alliance">
      <button data-all="red" class="${state.alliance === 'red' ? 'on red' : ''}">Red</button>
      <button data-all="blue" class="${state.alliance === 'blue' ? 'on blue' : ''}">Blue</button></div>
      <label>Start position <select data-start>${startPoses().map((p, i) => `<option value="${i}" ${i === state.startIdx ? 'selected' : ''}>${esc(p.label)}</option>`).join('')}</select></label>`;
  }
  function bindAlliance(root, after) {
    root.querySelectorAll('[data-all]').forEach(b => b.onclick = () => { state.alliance = b.dataset.all; state.startIdx = 0; after(); });
    const sel = root.querySelector('[data-start]'); if (sel) sel.onchange = () => { state.startIdx = +sel.value; after(); };
  }

  function renderDrivePanel() {
    panel.innerHTML = `<h2>Free drive</h2>
      <p class="hint">Practice driving and scoring with no clock. Points here are practice points only.</p>
      ${allianceSelect()}
      <div class="row"><button data-x="refield">Reset field</button></div>
      <h3>Your controls</h3><ul class="small">${season.controls.map(c => `<li>${esc(c)}</li>`).join('')}</ul>
      <p class="hint">Keyboard: WASD / arrows drive, Q/E rotate, Space stops, Shift boosts, R resets, C changes camera. X interacts, M / N use and pick mechanisms, U/J lift, I/K arm, V claw, T attachment, B emergency stop.</p>
      ${doc ? `<p class="small">Custom field: <b>${esc(doc.name)}</b> · ${doc.objects.length} object${doc.objects.length === 1 ? '' : 's'}. Edit it in <b>Build field</b>.</p>` : ''}`;
    bindAlliance(panel, () => { resetField(); renderDrivePanel(); });
    panel.querySelector('[data-x="refield"]').onclick = () => { resetField(); match.reset('free'); toast('Field reset.'); };
  }

  /* ---------- path mode ---------- */
  const editor = new PathEditor({ scene, rig, dom: renderer.domElement, world, robotSize: robot.size, onChange: () => { persistPath(); renderPathDetails(); } });
  let paths = loadPaths(season.id);
  let current = null;

  function persistPath() {
    if (!current) return;
    const i = paths.findIndex(p => p.id === current.id);
    if (i >= 0) paths[i] = current; else paths.push(current);
    if (!savePaths(season.id, paths)) toast('Could not save to LocalStorage (it may be full or blocked).', 'bad');
  }

  function renderPathPanel() {
    if (!current) {
      current = paths[0] ? JSON.parse(JSON.stringify(paths[0])) : null;
      if (!current) { const s = startPose(); current = newPath(season.id, 'Path 1', s); persistPath(); }
    }
    editor.setPath(current);
    panel.innerHTML = `<h2>Draw a path</h2>
      <p class="hint">Top-down view. <b>Click</b> to add a waypoint (Alt+click inserts after the selected one). <b>Drag</b> to move. <b>Right-click</b> or <b>Delete</b> removes. Drag the lime knob (or <b>[ ]</b>) to set heading. <b>Ctrl+Z / Ctrl+Y</b> undo/redo.</p>
      <div class="pathbar">
        <select data-pp="list" aria-label="Saved paths"></select>
        <div class="row wrap">
          <button data-pp="new">New</button><button data-pp="rename">Rename</button><button data-pp="dup">Duplicate</button><button data-pp="del" class="ghost">Delete</button>
        </div>
      </div>
      <div class="row wrap">
        <button data-pp="undo">↶ Undo</button><button data-pp="redo">↷ Redo</button>
        <button data-pp="rotl">⟲ 15°</button><button data-pp="rotr">⟳ 15°</button>
        <button data-pp="delwp">Delete point</button><button data-pp="clearh">Free heading</button>
      </div>
      <label class="chk"><input type="checkbox" data-pp="curved"> Curved (spline) segments</label>
      <label>Alliance / start <span class="inline">${allianceSelect()}</span></label>
      <button data-pp="snap">Set START to this start position</button>
      <div class="path-details"></div>
      <h3>Play on the 3D robot</h3>
      <div class="row wrap"><button data-pp="play" class="primary">▶ Play</button><button data-pp="pause">❚❚ Pause</button><button data-pp="stop">■ Stop</button><button data-pp="restart">↻ Restart</button></div>
      <label>Robot speed <input type="range" min="0.2" max="1" step="0.05" value="0.7" data-pp="speed"><output>70%</output></label>
      <label>Playback rate <select data-pp="rate"><option value="0.25">0.25×</option><option value="0.5">0.5×</option><option value="1" selected>1×</option><option value="1.5">1.5×</option><option value="2">2×</option></select></label>
      <div class="progress"><div></div></div><div class="play-status small"></div>`;
    const list = panel.querySelector('[data-pp="list"]');
    const fillList = () => { list.innerHTML = paths.map(p => `<option value="${p.id}" ${current && p.id === current.id ? 'selected' : ''}>${esc(p.name)}</option>`).join(''); };
    fillList();
    list.onchange = () => { stopFollower(); current = JSON.parse(JSON.stringify(paths.find(p => p.id === list.value))); editor.setPath(current); renderPathDetails(); setCamera('top'); };
    const q = s => panel.querySelector(`[data-pp="${s}"]`);
    q('new').onclick = () => { const name = prompt('Name for the new path:', `Path ${paths.length + 1}`); if (!name) return; current = newPath(season.id, name.slice(0, 40), startPose()); persistPath(); fillList(); editor.setPath(current); renderPathDetails(); };
    q('rename').onclick = () => { const name = prompt('Rename path:', current.name); if (!name) return; current.name = name.slice(0, 40); persistPath(); fillList(); };
    q('dup').onclick = () => { const c = JSON.parse(JSON.stringify(current)); c.id = newPath(season.id, '').id; c.name = (current.name + ' copy').slice(0, 40); current = c; persistPath(); fillList(); editor.setPath(current); toast('Path duplicated.'); };
    q('del').onclick = () => {
      if (!confirm(`Delete the path "${current.name}"? This cannot be undone.`)) return;
      paths = paths.filter(p => p.id !== current.id); savePaths(season.id, paths);
      current = paths[0] ? JSON.parse(JSON.stringify(paths[0])) : newPath(season.id, 'Path 1', startPose());
      if (!paths.length) persistPath();
      fillList(); editor.setPath(current); renderPathDetails();
    };
    q('undo').onclick = () => editor.undo(); q('redo').onclick = () => editor.redo();
    q('rotl').onclick = () => editor.rotateSelected(15); q('rotr').onclick = () => editor.rotateSelected(-15);
    q('delwp').onclick = () => editor.deleteSelected(); q('clearh').onclick = () => editor.clearHeading();
    q('curved').checked = current.curved;
    q('curved').onchange = () => { editor.snapshot(); current.curved = q('curved').checked; editor.changed(); };
    q('snap').onclick = () => {
      const s = startPose(); editor.snapshot();
      if (!current.waypoints.length) current.waypoints.push({ x: s.x, z: s.z, h: s.h });
      else Object.assign(current.waypoints[0], { x: s.x, z: s.z, h: s.h });
      editor.changed();
    };
    bindAlliance(panel, () => { resetField({ preload: false }); renderPathPanel(); });
    const speed = q('speed');
    speed.oninput = () => { speed.nextElementSibling.textContent = Math.round(speed.value * 100) + '%'; if (state.follower) state.follower.speed = +speed.value; };
    q('rate').onchange = () => { state.timeScale = +q('rate').value; };
    q('play').onclick = () => playPath(+speed.value);
    q('pause').onclick = () => {
      const f = state.follower; if (!f) return;
      if (f.state === 'running') { f.pause(); state.userPausedPath = true; q('pause').textContent = '▶ Resume'; }
      else if (f.state === 'paused') { f.resume(); state.userPausedPath = false; q('pause').textContent = '❚❚ Pause'; }
    };
    q('stop').onclick = () => { if (state.follower) { state.follower.stop(); toast('Path stopped.'); } };
    q('restart').onclick = () => playPath(+speed.value);
    renderPathDetails();
  }

  function renderPathDetails() {
    const box = panel.querySelector('.path-details');
    if (!box || !current) return;
    const W = current.waypoints;
    const issues = editor.issues || [];
    box.innerHTML = `<p class="small">${W.length} waypoint${W.length === 1 ? '' : 's'} · length ${editor.length().toFixed(0)} in (${(editor.length() * 0.0254).toFixed(2)} m)</p>
      ${issues.length ? `<div class="warnbox">⚠ The robot footprint would hit: ${[...new Set(issues.map(i => esc(i.what)))].join(', ')} (red parts of the path).</div>` : W.length > 1 ? '<div class="okbox">✓ No collisions predicted along this path.</div>' : ''}
      <ol class="wps">${W.map((w, i) => `<li class="${i === editor.sel ? 'sel' : ''}" data-i="${i}">${i === 0 ? 'START' : i === W.length - 1 ? 'END' : 'Point ' + i}: x ${w.x.toFixed(1)}, z ${w.z.toFixed(1)}${w.h != null ? `, ${Math.round(w.h * 180 / Math.PI)}°` : ''}</li>`).join('')}</ol>`;
    box.querySelectorAll('.wps li').forEach(li => li.onclick = () => { editor.sel = +li.dataset.i; editor.redraw(); renderPathDetails(); });
  }

  function playPath(speed) {
    if (!editor.samples || current.waypoints.length < 2) { toast('Add at least two waypoints first.', 'warn'); return; }
    stopFollower();
    resetField({ preload: false });
    const w0 = current.waypoints[0];
    robot.setPose(w0.x, w0.z, w0.h ?? 0);
    if (rules.preload) rules.preload(robot);
    state.follower = new PathFollower(robot, editor.samples, { speed });
    state.follower.onCollision = what => { toast(`Collision warning: robot hit ${what}.`, 'bad', 1800); sfx.bump(); };
    state.userPausedPath = false;
    editor.active = false; // keep drawing visible but stop editing while playing
    editor.group.visible = true;
    if (rig.mode === 'top') setCamera(settings.camera === 'top' ? 'third' : settings.camera);
    const pb = panel.querySelector('[data-pp="pause"]'); if (pb) pb.textContent = '❚❚ Pause';
  }

  /* ---------- match mode ---------- */
  function renderMatchPanel() {
    const own = paths;
    panel.innerHTML = `<h2>Match</h2>
      <p class="hint">AUTO ${season.timing.auto} s → ${season.timing.transition} s transition → TELEOP ${fmtTime(season.timing.teleop)}, with ${esc(season.name)} scoring for one robot on your alliance.</p>
      ${allianceSelect()}
      <label>AUTO period <select data-auto>
        <option value="">Drive it myself (practice — real AUTO has no driver control)</option>
        ${own.map(p => `<option value="${p.id}">Run saved path: ${esc(p.name)}</option>`).join('')}
      </select></label>
      ${own.length ? '' : '<p class="small">Tip: draw a path in "Draw a path" mode to run a real autonomous routine here.</p>'}
      <button class="primary big" data-go>START MATCH</button>
      <div class="breakdown"></div>`;
    bindAlliance(panel, () => { resetField(); renderMatchPanel(); });
    panel.querySelector('[data-go]').onclick = () => startMatch(panel.querySelector('[data-auto]').value);
  }

  function startMatch(pathId) {
    resetField();
    match.reset('match');
    state.matchPath = pathId ? paths.find(p => p.id === pathId) : null;
    match.period = 'COUNTDOWN'; match.countdown = 3; match.running = true;
    panel.querySelector('[data-go]').disabled = true;
    robot.frozen = true;
  }

  function beginAuto() {
    match.period = 'AUTO'; match.t = 0; robot.frozen = false; sfx.start();
    state.autoByPath = false;
    if (state.matchPath) {
      const samples = state.matchPath.waypoints.length >= 2 ? samplePath(state.matchPath) : null;
      if (samples) {
        const w0 = state.matchPath.waypoints[0];
        const held = robot.held.slice();
        robot.setPose(w0.x, w0.z, w0.h ?? 0);
        robot.held = held;
        state.follower = new PathFollower(robot, samples, { speed: 0.8 });
        state.follower.onCollision = what => toast(`Collision: robot hit ${what}.`, 'bad', 1500);
        state.autoByPath = true;
      }
    }
  }

  function endMatch() {
    match.period = 'END'; match.running = false; robot.frozen = true; sfx.end();
    const go = panel.querySelector('[data-go]'); if (go) go.disabled = false;
    showResults();
  }

  function breakdownHTML() {
    const rows = match.log.map(e => `<tr><td>${esc(e.period)}</td><td>${esc(e.label)}</td><td class="n">${e.pts}</td></tr>`).join('');
    return `<table class="bd"><tr><th>Period</th><th>Scored</th><th>Pts</th></tr>${rows || '<tr><td colspan="3">No points yet.</td></tr>'}
      <tr class="tot"><td></td><td>AUTO</td><td class="n">${match.byPeriod('AUTO')}</td></tr>
      <tr class="tot"><td></td><td>TELEOP</td><td class="n">${match.byPeriod('TELEOP')}</td></tr>
      <tr class="tot"><td></td><td><b>TOTAL</b></td><td class="n"><b>${match.total}</b></td></tr></table>`;
  }

  function showResults() {
    const rp = rules.rankingPoints ? rules.rankingPoints() : [];
    const body = el(`<div class="results">
      <div class="big-score">${match.total}<small>points · ${state.alliance.toUpperCase()} alliance (one robot)</small></div>
      ${breakdownHTML()}
      ${rp.length ? `<h3>Ranking-point thresholds (one robot only, for practice)</h3><ul>${rp.map(r => `<li>${r.got ? '✓' : '✗'} ${esc(r.name)} — ${esc(r.detail)}</li>`).join('')}</ul>` : ''}
      <p class="small">This is a practice estimate for a single robot with no opponents or fouls. Official scores come from the referees and the official scoring system.</p>
      <label>Name for the local leaderboard <input maxlength="24" value="${esc(settings.playerName)}" data-name></label>
      <div class="row"><button class="primary" data-save>Save to leaderboard</button><button data-again>Play again</button></div></div>`);
    const m = modal('Match complete', body, { wide: true });
    body.querySelector('[data-save]').onclick = () => {
      const name = body.querySelector('[data-name]').value.trim() || 'Driver';
      settings.playerName = name; saveSettings(settings);
      addBoardEntry({ season: season.id, kind: 'match', label: 'Full match', name, score: match.total, alliance: state.alliance });
      markProgress(`${season.id}:match`, { done: true, best: match.total });
      toast('Saved to this browser\'s leaderboard.', 'ok'); m.close();
    };
    body.querySelector('[data-again]').onclick = () => { m.close(); setMode('match'); };
    const bd = panel.querySelector('.breakdown'); if (bd) bd.innerHTML = breakdownHTML();
  }

  /* ---------- challenges ---------- */
  const challengeGroup = new THREE.Group(); scene.add(challengeGroup);

  function renderChallengePanel(selected) {
    const prog = JSON.parse(localStorage.getItem('gforce-sim:progress') || '{}');
    panel.innerHTML = `<h2>Challenges</h2>${allianceSelect()}
      <div class="chal-list">${CHALLENGES.map(c => {
        const p = prog[`${season.id}:${c.id}`];
        const best = p && p.best != null ? (c.metric === 'time' ? `best ${(-p.best).toFixed(2)} s` : `best ${p.best} pts`) : 'not completed yet';
        return `<div class="chal ${selected === c.id ? 'sel' : ''}"><h3>${esc(c.name)}</h3><p class="small">${esc(c.desc)}</p>
          ${c.id === 'auto' ? `<select data-cpath><option value="">Drive it myself (practice)</option>${paths.map(p => `<option value="${p.id}">Path: ${esc(p.name)}</option>`).join('')}</select>` : ''}
          <div class="row"><button class="primary" data-ch="${c.id}">Start</button><span class="small">${p && p.done ? '✓ ' : ''}${best}</span></div></div>`;
      }).join('')}
      ${doc ? (() => { const p = prog[`${season.id}:custom:${doc.id}`]; return `<div class="chal"><h3>Your scenario: ${esc(doc.name)}</h3><p class="small">${esc(SCENARIO_TYPES[doc.scenario.type])}${doc.scenario.type !== 'free' ? ` · limit ${doc.scenario.timeLimit} s` : ''}${doc.scenario.type === 'target' ? ` · target ${doc.scenario.target} pts` : ''}${doc.scenario.notes ? ' · ' + esc(doc.scenario.notes) : ''}</p>
        <div class="row"><button class="primary" data-scn>Start</button><span class="small">${p && p.best != null ? (p.metric === 'time' ? `best ${(-p.best).toFixed(2)} s` : `best ${p.best} pts`) : 'not completed yet'}</span></div></div>`; })() : ''}</div>`;
    bindAlliance(panel, () => { resetField(); renderChallengePanel(selected); });
    panel.querySelectorAll('[data-ch]').forEach(b => b.onclick = () => startChallenge(b.dataset.ch, panel.querySelector('[data-cpath]')?.value));
    const scn = panel.querySelector('[data-scn]'); if (scn) scn.onclick = () => startScenario();
  }

  function startChallenge(id, pathId) {
    stopFollower();
    resetField();
    const def = challengeById(id);
    const c = state.challenge = { def, t: 0, done: false, penalties: 0, idx: 0, lastHit: -9 };
    while (challengeGroup.children.length) challengeGroup.remove(challengeGroup.children[0]);
    challengeGroup.visible = true;
    match.reset('free');
    if (id === 'sprint') {
      c.points = fieldInfo.checkpoints;
      c.rings = c.points.map(([x, z], i) => {
        const r = new THREE.Mesh(new THREE.TorusGeometry(10, 0.9, 10, 40), new THREE.MeshBasicMaterial({ color: i === 0 ? 0xd4ff1a : 0x666666 }));
        r.rotation.x = Math.PI / 2; r.position.set(x, 0.8, z); challengeGroup.add(r); return r;
      });
    }
    if (id === 'blitz') { match.reset('match'); match.period = 'TELEOP'; match.t = season.timing.teleop - 60; match.running = true; match.blitz = true; }
    if (id === 'auto') {
      match.reset('match'); match.period = 'AUTO'; match.t = 0; match.running = true; match.autoOnly = true;
      state.matchPath = pathId ? paths.find(p => p.id === pathId) : null;
      beginAuto();
    }
    if (id === 'park') {
      // a custom parking zone on this field wins; otherwise the season's own zone
      const pz = [...layer.rt.values()].find(r => r.o.shape === 'zone' && r.o.zone.role === 'park' && r.visible && (r.o.zone.alliance === 'any' || r.o.zone.alliance === state.alliance));
      c.zone = pz ? footprint(pz.o) : fieldInfo.parkZone ? kit.zones[fieldInfo.parkZone[state.alliance]] : null;
      if (!c.zone) { state.challenge = null; toast('This blank field has no parking zone. Add a Parking zone in Build field first.', 'warn', 4000); return; }
      const shape = new THREE.Shape(c.zone.map(([x, z]) => new THREE.Vector2(x, -z)));
      const m = new THREE.Mesh(new THREE.ShapeGeometry(shape), new THREE.MeshBasicMaterial({ color: 0xd4ff1a, transparent: true, opacity: 0.45, depthWrite: false }));
      m.rotation.x = -Math.PI / 2; m.position.y = 0.1; challengeGroup.add(m);
      // Some park zones are narrower than the robot (e.g. 11 in, 13.1 in): there, at least half the robot must be inside.
      const xs = c.zone.map(p => p[0]), zs = c.zone.map(p => p[1]);
      c.need = Math.min(Math.max(...xs) - Math.min(...xs), Math.max(...zs) - Math.min(...zs)) < robot.size ? 0.5 : 0.98;
    }
    sfx.start();
    toast(def.id === 'park' && c.need < 0.9 ? `${def.name}: this zone is narrower than the robot, so get at least half of it inside and stop.` : `${def.name}: go!`, 'ok', 3500);
  }

  function finishChallenge(result) {
    const c = state.challenge; if (!c || c.done) return;
    c.done = true; robot.frozen = true; match.running = false;
    const def = c.def;
    const success = result.success !== false;
    const scoreVal = def.metric === 'time' ? -result.time : result.points;
    const progKey = def.id === 'custom' ? `${season.id}:custom:${doc.id}` : `${season.id}:${def.id}`;
    if (success) markProgress(progKey, { done: true, best: scoreVal, metric: def.metric });
    if (success) {
      const p = loadProgress()[progKey];
      const tag = document.querySelector(`.chal [data-ch="${def.id}"]`)?.nextElementSibling;
      if (tag && p && p.best != null) tag.textContent = def.metric === 'time' ? `best ${(-p.best).toFixed(2)} s` : `best ${p.best} pts`;
    }
    const body = el(`<div class="results">
      <div class="big-score">${success ? (def.metric === 'time' ? result.time.toFixed(2) + ' s' : result.points + ' pts') : 'Not completed'}<small>${esc(def.name)}</small></div>
      ${result.note ? `<p>${esc(result.note)}</p>` : ''}
      ${match.log.length ? breakdownHTML() : ''}
      ${success ? `<label>Name for the local leaderboard <input maxlength="24" value="${esc(settings.playerName)}" data-name></label>` : ''}
      <div class="row">${success ? '<button class="primary" data-save>Save to leaderboard</button>' : ''}<button data-again>Try again</button></div></div>`);
    const m = modal('Challenge finished', body, { wide: true });
    body.querySelector('[data-save]')?.addEventListener('click', () => {
      const name = body.querySelector('[data-name]').value.trim() || 'Driver';
      settings.playerName = name; saveSettings(settings);
      addBoardEntry({ season: season.id, kind: def.id === 'custom' ? 'custom:' + doc.id : def.id, label: def.name, name, score: def.metric === 'time' ? Math.max(0, Math.round(1000 - result.time * 10)) : result.points, time: result.time, metric: def.metric, alliance: state.alliance });
      toast('Saved to this browser\'s leaderboard.', 'ok'); m.close();
    });
    body.querySelector('[data-again]').onclick = () => { m.close(); if (def.id === 'custom') startScenario(); else startChallenge(def.id); };
  }

  function stepChallenge(dt) {
    const c = state.challenge; if (!c || c.done) return;
    c.t += dt;
    if (c.def.id === 'custom') {
      const sc = c.scenario;
      if (sc.type === 'timed' && c.t >= sc.timeLimit) { layer.periodEnd('PRACTICE'); return finishChallenge({ points: match.total, time: c.t }); }
      if (sc.type === 'target') {
        const now = match.total + layer.zoneTotals().reduce((a, z) => a + z.pts, 0);
        if (now >= sc.target) { layer.periodEnd('PRACTICE'); return finishChallenge({ time: c.t, note: `Reached ${sc.target} points.` }); }
      }
      if ((sc.type === 'target' || sc.type === 'course') && c.t >= sc.timeLimit) return finishChallenge({ success: false, time: c.t, note: `Time ran out (${sc.timeLimit} s).` });
      return;
    }
    const hits = (robot.contacts || []).length;
    if (c.def.id === 'sprint') {
      if (hits && c.t - c.lastHit > 1) { c.penalties++; c.lastHit = c.t; sfx.bump(); }
      const [x, z] = c.points[c.idx];
      if (Math.hypot(robot.x - x, robot.z - z) < 10) {
        c.rings[c.idx].material.color.setHex(0x34d17a); sfx.score(); c.idx++;
        if (c.idx >= c.points.length) return finishChallenge({ time: c.t + c.penalties, note: `${c.penalties} structure touch penalt${c.penalties === 1 ? 'y' : 'ies'} (+1 s each).` });
        c.rings[c.idx].material.color.setHex(0xd4ff1a);
      }
    }
    if (c.def.id === 'park') {
      const inside = fractionInside(robot.poly(), c.zone) >= c.need;
      if (inside && Math.hypot(robot.vx, robot.vz) < 1 && Math.abs(robot.w) < 0.05) return finishChallenge({ time: c.t });
      if (c.t > 20) return finishChallenge({ success: false, time: c.t, note: 'Time ran out (20 s).' });
    }
  }

  /* ---------- HUD ---------- */
  const popBox = $('.pops', app);
  function popText(text) {
    const p = el(`<div class="pop">${esc(text)}</div>`);
    popBox.appendChild(p); setTimeout(() => p.remove(), 1300);
  }

  function updateHUD() {
    const per = $('.period', app), clock = $('.clock', app), sc = $('.score', app);
    const c = state.challenge;
    if (c && c.def.id === 'custom') {
      per.textContent = 'SCENARIO';
      clock.textContent = c.scenario.type === 'free' ? c.t.toFixed(1) + ' s' : c.scenario.type === 'timed' ? fmtTime(c.scenario.timeLimit - c.t) : `${c.t.toFixed(1)} s / ${c.scenario.timeLimit}`;
      sc.textContent = c.scenario.type === 'target' ? `${match.total}/${c.scenario.target} pts` : `${match.total} pts`;
    } else if (state.mode === 'build') {
      per.textContent = 'FIELD BUILDER'; clock.textContent = doc ? `${doc.objects.length} obj` : 'OFFICIAL'; sc.textContent = state.dirty ? 'unsaved' : doc ? 'saved' : '';
    } else if (c && !match.running) {
      per.textContent = c.def.name.toUpperCase();
      clock.textContent = c.def.id === 'park' ? fmtTime(20 - c.t) : c.t.toFixed(1) + ' s';
      sc.textContent = c.def.id === 'sprint' ? `${c.idx}/${c.points.length}` : '';
    } else if (match.kind === 'free') {
      per.textContent = state.mode === 'path' ? (state.follower ? `PATH ${state.follower.state.toUpperCase()}` : 'PATH EDITOR') : 'FREE DRIVE';
      clock.textContent = '—';
      sc.textContent = `${match.total} practice pts`;
    } else {
      per.textContent = match.period === 'COUNTDOWN' ? 'GET READY' : match.blitz ? 'BLITZ' : match.period;
      clock.textContent = match.period === 'COUNTDOWN' ? String(Math.ceil(match.countdown)) : match.period === 'READY' ? fmtTime(season.timing.auto) : match.blitz ? fmtTime(match.timing.teleop - match.t) : fmtTime(match.remaining);
      sc.textContent = `${match.total} pts`;
      per.dataset.p = match.period;
    }
    const lines = [];
    if (rules.hud && state.mode !== 'build') lines.push(...rules.hud());
    if (state.mode !== 'build') lines.push(...layer.hud());
    if (state.follower) {
      const f = state.follower;
      lines.push(`Path ${Math.round(f.progress * 100)}% · ${f.state}${f.stuck ? ' (stuck)' : ''} · collisions ${f.collisions}`);
      const pr = panel.querySelector('.progress div'); if (pr) pr.style.width = (f.progress * 100) + '%';
      const ps = panel.querySelector('.play-status'); if (ps) ps.textContent = `${f.state} · ${Math.round(f.progress * 100)}% · ${f.elapsed.toFixed(1)} s · collision warnings: ${f.collisions}${f.stuck ? ' · stopped: robot is stuck' : ''}`;
    }
    const pad = gamepads.lastState;
    lines.push(pad ? `🎮 ${pad.kind}${pad.menu ? ' · menu' : pad.armed ? '' : ' · release the sticks to arm'}` : state.padLost ? '🎮 disconnected — robot stopped' : '');
    if (robot.estop) lines.push('⛔ EMERGENCY STOP');
    const mech = selectedMech();
    lines.push(`${robot.config.name} · ${robot.drivetrain === 'mecanum' ? 'Mecanum' : 'Tank'} · ${(Math.hypot(robot.vx, robot.vz) * 0.0254).toFixed(2)} m/s`);
    if (mech) lines.push(`Mechanism: ${mechName(mech)}${robot.has('lift') ? ` · lift ${robot.liftExt.toFixed(0)} in` : ''}${robot.has('arm') ? ` · arm ${Math.round(robot.armAngle * 180 / Math.PI)}°` : ''} · reach ${robot.reachHeight().toFixed(0)} in`);
    if (state.recorder?.active) lines.push(`● REC ${fmtTime(state.recorder.seconds)}`);
    hudLeft.innerHTML = lines.filter(Boolean).map(l => `<div>${esc(l)}</div>`).join('');
  }

  /* ---------- simulation step ---------- */
  // Poll the controller. While a dialog is open the pad navigates it instead of driving
  // (the controller test screen reads the pad live but still never drives).
  function pollPad() {
    const top = [...document.querySelectorAll('.modal-back')].pop();
    return gamepads.poll({ menu: !!top && !top.classList.contains('padtest-back') });
  }

  function mergeInput() {
    const blocked = menuOpen();
    const k = blocked ? { fwd: 0, strafe: 0, turn: 0, boost: false, brake: false } : keyboard.axes(settings.sensitivity);
    const g0 = pollPad();
    const g = blocked || !g0 ? null : g0;
    const t = blocked ? { fwd: 0, strafe: 0, turn: 0, brake: false } : touch.state;
    const sum = (a, b, c) => Math.max(-1, Math.min(1, a + b + c));
    // mechanisms: keyboard keys + controller D-pad (moves the selected mechanism) + "activate" presets
    const km = blocked ? { lift: 0, arm: 0 } : keyboard.mech();
    const sel = selectedMech(), gm = g ? g.mech || 0 : 0;
    const mech = { lift: sum(km.lift, sel === 'lift' ? gm : 0, 0), arm: sum(km.arm, sel === 'arm' ? gm : 0, 0) };
    const auto = state.mechAuto;
    if (auto && !mech.lift && !mech.arm) {
      if (auto.lift != null) { const d = auto.lift - robot.liftExt; mech.lift = Math.abs(d) < 0.5 ? 0 : Math.sign(d); if (!mech.lift) state.mechAuto = null; }
      if (auto.arm != null) { const d = auto.arm - robot.armAngle; mech.arm = Math.abs(d) < 0.03 ? 0 : Math.sign(d); if (!mech.arm) state.mechAuto = null; }
    } else if (mech.lift || mech.arm) state.mechAuto = null;
    robot.mech = robot.estop || robot.frozen ? { lift: 0, arm: 0 } : mech;
    return {
      fwd: sum(k.fwd, g ? g.fwd : 0, t.fwd * settings.sensitivity),
      strafe: sum(k.strafe, g ? g.strafe : 0, t.strafe * settings.sensitivity),
      turn: sum(k.turn, g ? g.turn : 0, t.turn * settings.sensitivity),
      boost: k.boost || !!(g && g.boost),
      brake: k.brake || !!(g && g.brake) || t.brake,
    };
  }

  const cues = season.cues || [];
  function stepMatch(dt) {
    if (match.kind !== 'match' || !match.running) return;
    if (match.period === 'COUNTDOWN') {
      const before = Math.ceil(match.countdown);
      match.countdown -= dt;
      if (Math.ceil(match.countdown) !== before && match.countdown > 0) sfx.countdown();
      if (match.countdown <= 0) beginAuto();
      return;
    }
    match.t += dt;
    const T = season.timing;
    if (match.period === 'AUTO' && match.t >= T.auto) {
      stopFollower();
      rules.periodEnd('AUTO', robot);
      layer.periodEnd('AUTO');
      sfx.periodEnd();
      if (match.autoOnly) { robot.frozen = true; match.running = false; finishChallenge({ points: match.total }); return; }
      match.period = 'TRANSITION'; match.t = 0; robot.frozen = true;
    } else if (match.period === 'TRANSITION' && match.t >= T.transition) {
      match.period = 'TELEOP'; match.t = 0; robot.frozen = false; sfx.teleop();
      state.firedCues = new Set();
    } else if (match.period === 'TELEOP') {
      const left = T.teleop - match.t;
      state.firedCues ||= new Set();
      for (const cue of cues) if (left <= cue.at && !state.firedCues.has(cue.at)) {
        state.firedCues.add(cue.at); toast(cue.label, 'ok', 3000); sfx.unlock();
        const b = $('.hud-banner', app); b.textContent = cue.label; b.hidden = false; setTimeout(() => { b.hidden = true; }, 3000);
      }
      if (match.t >= T.teleop) {
        if (match.blitz) { match.running = false; robot.frozen = true; sfx.end(); finishChallenge({ points: match.total }); return; }
        rules.periodEnd('TELEOP', robot);
        layer.periodEnd('TELEOP');
        endMatch();
      }
    }
  }

  function step(dt) {
    if (state.follower && state.follower.state === 'running') state.follower.update(dt);
    else if (!state.follower || state.follower.state !== 'running') {
      const inp = mergeInput();
      const drivingAllowed = !robot.frozen && !(state.mode === 'path' && !state.follower) && !(state.challenge && state.challenge.done) && !(state.follower && state.follower.state === 'paused');
      robot.cmd = drivingAllowed ? inp : { fwd: 0, strafe: 0, turn: 0, brake: true };
      if (state.follower && state.follower.state === 'done' && match.kind === 'free') {
        toast(`Path finished in ${state.follower.elapsed.toFixed(1)} s with ${state.follower.collisions} collision warning${state.follower.collisions === 1 ? '' : 's'}.`, 'ok', 4000);
        state.follower.state = 'finished';
      }
    }
    if (robot.frozen) robot.cmd = { fwd: 0, strafe: 0, turn: 0, brake: true };
    const n = 2;
    if (robot.estop) robot.cmd = { fwd: 0, strafe: 0, turn: 0, brake: true };
    for (let i = 0; i < n; i++) {
      robot.update(dt / n, world);
      layer.step(dt / n);
      world.stepPieces(dt / n, [robot]);
    }
    if (layer.clawHeld && robot.armTip) layer.layoutHeld();
    pieces.update(dt);
    if (rules.tick) rules.tick(dt);
    stepMatch(dt);
    stepChallenge(dt);
  }

  /* ---------- loop ---------- */
  let last = performance.now(), acc = 0;
  function frame(now) {
    requestAnimationFrame(frame);
    let dt = Math.min(0.05, (now - last) / 1000);
    if (settings.performance) { acc += dt; if (acc < 1 / 31) return; dt = Math.min(0.05, acc); acc = 0; }
    last = now;
    if (!state.paused) step(dt * state.timeScale);
    else { pollPad(); robot.mech = { lift: 0, arm: 0 }; } // keep detecting the pause/start button
    rig.update(dt, robot);
    renderer.render(scene, rig.camera);
    if (state.recorder?.active) state.recorder.drawFrame(match.kind === 'match' ? `${match.period} ${fmtTime(match.remaining)} · ${match.total} pts` : '');
    updateHUD();
  }

  /* ---------- custom field: builder, save, drafts, scenarios ---------- */
  state.dirty = false;
  let draftTimer = 0;
  const saveBtn = app.querySelector('[data-act="save"]');
  function markDirty() {
    state.dirty = true;
    saveBtn.textContent = 'SAVE •'; saveBtn.title = 'Unsaved changes — save this field (Ctrl+S). A local draft is kept automatically.';
    clearTimeout(draftTimer);
    draftTimer = setTimeout(() => { if (doc && state.dirty) saveDraft(season.id, doc); }, 400);
    const st = panel.querySelector('.save-state'); if (st) st.textContent = 'Unsaved changes (draft kept in this browser)';
  }
  function saveField() {
    if (!doc) return false;
    const d = putField(season.id, doc);
    if (!d) { toast('Could not save — LocalStorage is full or blocked. Export the field as JSON to keep it.', 'bad', 5000); return false; }
    doc.updated = d.updated;
    clearTimeout(draftTimer); clearDraft(season.id, doc.id);
    state.dirty = false; saveBtn.textContent = 'SAVE'; saveBtn.title = 'Saved';
    const st = panel.querySelector('.save-state'); if (st) st.textContent = `Saved ${new Date().toLocaleTimeString()}`;
    fillFieldSelect();
    toast(`Saved "${doc.name}".`, 'ok', 1500);
    return true;
  }
  saveBtn.hidden = !doc;
  saveBtn.onclick = () => saveField();
  window.addEventListener('keydown', e => { if ((e.ctrlKey || e.metaKey) && e.code === 'KeyS' && doc) { e.preventDefault(); saveField(); } });
  window.addEventListener('beforeunload', e => { if (doc && state.dirty) { saveDraft(season.id, doc); e.preventDefault(); e.returnValue = ''; } });

  function gotoField(id, mode = state.mode) {
    if (doc && state.dirty) saveField();
    const u = new URL(location.href);
    u.search = `?mode=${mode === 'challenge' ? 'drive' : mode}&alliance=${state.alliance}&field=${encodeURIComponent(id)}`;
    location.href = u.toString();
  }
  const fieldSel = app.querySelector('[data-field]');
  function fillFieldSelect() {
    const list = loadFields(season.id);
    fieldSel.innerHTML = `<option value="official">Official field (read-only)</option>
      ${list.length ? `<optgroup label="Your fields">${list.map(f => `<option value="${esc(f.id)}">${f.base === 'blank' ? 'Blank' : 'Custom'} · ${esc(f.name)}</option>`).join('')}</optgroup>` : ''}
      <optgroup label="New"><option value="new-official">+ Editable copy of the official field</option><option value="new-blank">+ Blank field</option></optgroup>`;
    fieldSel.value = doc ? doc.id : 'official';
  }
  fillFieldSelect();
  fieldSel.onchange = () => gotoField(fieldSel.value, state.mode === 'build' || fieldSel.value.startsWith('new-') ? 'build' : state.mode);

  const builder = new FieldBuilder({
    scene, rig, dom: renderer.domElement, view, layer, world, robot, panel, toast,
    doc: () => doc,
    changed: () => markDirty(),
    setCamera: m => setCamera(m),
    playScenario: () => playScenario(),
    normalizeScenario,
    fieldTools: () => `<div class="fieldbar"><div><b>${esc(doc.name)}</b> <small>${doc.base === 'blank' ? 'Blank field' : `Copy of the official ${esc(season.name)} field`} · the official field itself is never changed</small></div>
      <div class="small save-state">${state.dirty ? 'Unsaved changes (draft kept in this browser)' : 'Saved'}</div>
      <div class="row wrap"><button class="primary" data-ft="save">SAVE</button><button data-ft="rename">Rename</button><button data-ft="dup">Duplicate</button><button data-ft="export">Export JSON</button><button data-ft="import">Import JSON</button><button data-ft="del" class="danger">Delete</button></div></div>`,
    bindFieldTools: root => {
      const q = s => root.querySelector(`[data-ft="${s}"]`);
      q('save').onclick = () => saveField();
      q('rename').onclick = () => { const n = prompt('Name for this field:', doc.name); if (!n) return; doc.name = n.trim().slice(0, 48) || doc.name; saveField(); builder.renderPanel(); };
      q('dup').onclick = () => {
        saveField();
        const c = normalizeField({ ...JSON.parse(JSON.stringify(doc)), id: fieldId(), name: (doc.name + ' copy').slice(0, 48), created: new Date().toISOString() }, season.id);
        if (putField(season.id, c)) gotoField(c.id, 'build');
      };
      q('export').onclick = () => downloadJSON(normalizeField(doc, season.id), `gforce19013-${season.id}-field-${doc.name}.json`);
      q('import').onclick = () => pickJSON(data => importField(data));
      q('del').onclick = () => {
        if (!confirm(`Delete the field "${doc.name}" from this browser? This cannot be undone (export it first to keep a copy).`)) return;
        deleteField(season.id, doc.id); state.dirty = false; doc = null;
        gotoField('official', 'build');
      };
    },
  });

  function importField(data) {
    try {
      const { doc: d, warnings } = parseImport(data, season.id);
      if (!putField(season.id, d)) { toast('Could not save the imported field (storage full or blocked).', 'bad'); return; }
      warnings.forEach(w => toast(w, 'warn', 6000));
      setTimeout(() => gotoField(d.id, 'build'), warnings.length ? 1500 : 0);
    } catch (e) { toast('Import failed: ' + e.message, 'bad', 5000); }
  }

  function renderBuildPanel() {
    if (doc) { builder.setActive(true); builder.renderPanel(); return; }
    const list = loadFields(season.id);
    panel.innerHTML = `<h2>Field builder</h2>
      <div class="warnbox">This is the <b>official ${esc(season.name)} field</b>. It is read-only so it always matches the manual.</div>
      <p class="hint">To build, make an editable copy (official field + your objects) or start from a blank field. Your fields are saved in this browser.</p>
      <div class="row wrap"><button class="primary" data-nb="new-official">Make an editable copy</button><button data-nb="new-blank">Start a blank field</button></div>
      ${list.length ? `<h3>Your ${esc(season.name)} fields</h3><ol class="objlist">${list.map(f => `<li data-open="${esc(f.id)}">${esc(f.name)} <small>${f.base === 'blank' ? 'Blank' : 'Official copy'} · ${f.objects.length} objects</small></li>`).join('')}</ol>` : ''}
      <button data-nb="import">Import a field (JSON)</button>`;
    panel.querySelectorAll('[data-nb^="new"]').forEach(b => b.onclick = () => gotoField(b.dataset.nb, 'build'));
    panel.querySelectorAll('[data-open]').forEach(li => li.onclick = () => gotoField(li.dataset.open, 'build'));
    panel.querySelector('[data-nb="import"]').onclick = () => pickJSON(data => importField(data));
  }

  function playScenario() {
    if (!doc) return;
    if (state.dirty) saveField();
    startScenario();
  }

  function startScenario() {
    if (!doc) return;
    stopFollower();
    if (state.mode !== 'challenge') setMode('challenge');
    resetField();
    while (challengeGroup.children.length) challengeGroup.remove(challengeGroup.children[0]);
    const sc = doc.scenario;
    const metric = sc.type === 'target' || sc.type === 'course' ? 'time' : 'points';
    state.challenge = { def: { id: 'custom', name: `Scenario: ${doc.name}`, metric }, t: 0, done: false, penalties: 0, idx: 0, lastHit: -9, scenario: sc };
    match.reset('free');
    if (sc.type === 'course' && !layer.course.list.length) toast('This course has no checkpoints yet. Add Course checkpoints in Build field.', 'warn', 4000);
    sfx.start();
    toast(`${SCENARIO_TYPES[sc.type]}${sc.type === 'free' ? '' : ` (${sc.timeLimit} s)`}. Go!`, 'ok', 3000);
    const box = panel.querySelector('.chal-list');
    if (box && sc.type === 'free' && !panel.querySelector('[data-endscn]')) {
      box.insertAdjacentHTML('afterbegin', '<button class="primary" data-endscn>End scenario and score it</button>');
      panel.querySelector('[data-endscn]').onclick = () => { if (state.challenge && state.challenge.def.id === 'custom' && !state.challenge.done) { layer.periodEnd('PRACTICE'); finishChallenge({ points: match.total, time: state.challenge.t }); } };
    }
  }

  function onLayerEvent(type) {
    const c = state.challenge;
    if (!c || c.def.id !== 'custom' || c.done) return;
    const hasFinish = [...layer.rt.values()].some(r => r.o.trigger && r.o.triggerAction === 'finish' && r.visible);
    if (c.scenario.type === 'course' && ((type === 'course' && !hasFinish) || type === 'finish')) finishChallenge({ time: c.t, note: `All ${layer.course.list.length} checkpoints.` });
    else if (type === 'finish' && c.scenario.type !== 'course') { layer.periodEnd('PRACTICE'); finishChallenge(c.def.metric === 'time' ? { time: c.t } : { points: match.total, time: c.t }); }
  }

  // automatic draft recovery
  if (doc) {
    const dr = loadDraft(season.id, doc.id);
    if (dr && dr.t > Date.parse(doc.updated) + 500) {
      const body = el(`<div><p>This field has unsaved changes from ${esc(new Date(dr.t).toLocaleString())} (${dr.doc.objects.length} objects; the saved version has ${doc.objects.length}).</p>
        <div class="row"><button class="primary" data-r>Recover changes</button><button data-d>Discard draft</button></div></div>`);
      setTimeout(() => {
        const m = modal('Recover unsaved changes?', body);
        body.querySelector('[data-r]').onclick = () => {
          doc.objects.splice(0, doc.objects.length, ...dr.doc.objects); doc.scenario = dr.doc.scenario; doc.name = dr.doc.name;
          layer.load(doc.objects); resetField({ preload: state.mode !== 'build' && state.mode !== 'path' }); markDirty(); m.close();
          if (state.mode === 'build') { robot.frozen = true; builder.setActive(true); builder.renderPanel(); }
          toast('Draft recovered. Press SAVE to keep it.', 'ok');
        };
        body.querySelector('[data-d]').onclick = () => { clearDraft(season.id, doc.id); m.close(); toast('Draft discarded.'); };
      }, 300);
    }
  }

  /* ---------- start ---------- */
  onResize();
  const startMode = ['drive', 'path', 'match', 'challenge', 'build'].includes(params.get('mode')) ? params.get('mode') : 'drive';

  setMode(startMode, { challenge: params.get('challenge') });
  if (startMode === 'challenge' && params.get('challenge') && challengeById(params.get('challenge'))) startChallenge(params.get('challenge'));
  requestAnimationFrame(frame);
  // expose for debugging in the console
  // step(dt) advances the simulation without rendering (used for automated testing).
  window.sim = { season, robot, match, pieces, world, kit, rig, state, rules, settings: () => settings, step, layer, builder, gamepads, keyboard, action, doc: () => doc, saveField, startScenario, setMode };
}
