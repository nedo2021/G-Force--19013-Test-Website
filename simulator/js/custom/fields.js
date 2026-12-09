// custom/fields.js — saved custom fields and scenarios (LocalStorage, per season), drafts for
// crash / tab-close recovery, user object templates, and JSON import/export validation.
// The OFFICIAL field is never stored or changed here: a custom field only records what is
// added on top of it (base "official") or on an empty field (base "blank").
import { store } from '../storage.js';
import { normalizeObject } from './model.js';

export const FIELD_FORMAT = 'gforce-sim-field';
export const MAX_OBJECTS = 300;
export const SCENARIO_TYPES = {
  free: 'Free play — no clock, practice points',
  timed: 'Timed — score as many points as you can',
  target: 'Target — reach the target score as fast as you can',
  course: 'Course — drive through every checkpoint in order',
};

const num = (v, lo, hi, d) => { const n = Number(v); return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : d; };

export function fieldId() { return 'f' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5); }

export function normalizeScenario(s = {}) {
  const st = s.start && Number.isFinite(+s.start.x) && Number.isFinite(+s.start.z)
    ? { x: num(s.start.x, -72, 72, 0), z: num(s.start.z, -72, 72, 0), h: num(s.start.h, -10, 10, 0) } : null;
  return {
    type: Object.prototype.hasOwnProperty.call(SCENARIO_TYPES, s.type) ? s.type : 'free',
    timeLimit: Math.round(num(s.timeLimit, 10, 600, 120)),
    target: Math.round(num(s.target, 1, 5000, 50)),
    start: st,
    notes: String(s.notes || '').slice(0, 400),
  };
}

export function normalizeField(d = {}, season) {
  const objs = Array.isArray(d.objects) ? d.objects.slice(0, MAX_OBJECTS).map(normalizeObject) : [];
  // ids must be unique
  const seen = new Set();
  for (const o of objs) { while (seen.has(o.id)) o.id = o.id + 'x'; seen.add(o.id); }
  return {
    format: FIELD_FORMAT, version: 1,
    id: String(d.id || fieldId()).slice(0, 40),
    name: String(d.name || 'My field').slice(0, 48) || 'My field',
    season: String(d.season || season || ''),
    base: d.base === 'blank' ? 'blank' : 'official',
    created: d.created || new Date().toISOString(),
    updated: d.updated || new Date().toISOString(),
    objects: objs,
    scenario: normalizeScenario(d.scenario),
  };
}

export function newField(season, base, name) {
  return normalizeField({ id: fieldId(), season, base, name: name || (base === 'blank' ? 'Blank field' : 'Official field copy'), objects: [] }, season);
}

export function loadFields(season) { return store.get('fields:' + season, []).map(d => normalizeField(d, season)); }
export function saveFields(season, list) { return store.set('fields:' + season, list); }

export function getField(season, id) { return loadFields(season).find(f => f.id === id) || null; }

export function putField(season, doc) {
  const list = loadFields(season);
  const d = normalizeField({ ...doc, updated: new Date().toISOString() }, season);
  const i = list.findIndex(f => f.id === d.id);
  if (i >= 0) list[i] = d; else list.push(d);
  return saveFields(season, list) ? d : null;
}

export function deleteField(season, id) {
  saveFields(season, loadFields(season).filter(f => f.id !== id));
  clearDraft(season, id);
}

/* ---------------- drafts (automatic recovery) ---------------- */

export function saveDraft(season, doc) { return store.set(`fielddraft:${season}:${doc.id}`, { t: Date.now(), doc }); }
export function loadDraft(season, id) {
  const d = store.get(`fielddraft:${season}:${id}`, null);
  return d && d.doc ? { t: d.t, doc: normalizeField(d.doc, season) } : null;
}
export function clearDraft(season, id) { store.remove(`fielddraft:${season}:${id}`); }

/* ---------------- user object templates ("my objects") ---------------- */

export function loadTemplates() { return store.get('objtemplates', []).map(normalizeObject).slice(0, 60); }
export function saveTemplate(o) {
  const list = loadTemplates();
  const t = normalizeObject({ ...o, id: 't' + Date.now().toString(36), x: 0, z: 0 });
  list.push(t);
  return store.set('objtemplates', list.slice(-60)) ? t : null;
}
export function deleteTemplate(id) { store.set('objtemplates', loadTemplates().filter(t => t.id !== id)); }

/* ---------------- import ---------------- */

// Validates an imported JSON file. Returns {doc, warnings} or throws an Error with a readable message.
export function parseImport(data, season) {
  if (!data || typeof data !== 'object') throw new Error('The file is empty or not a JSON object.');
  if (data.format !== FIELD_FORMAT) throw new Error('This file is not a G-Force simulator field export.');
  if (!Array.isArray(data.objects)) throw new Error('The field has no object list.');
  const warnings = [];
  if (data.objects.length > MAX_OBJECTS) warnings.push(`Only the first ${MAX_OBJECTS} objects were imported.`);
  if (data.season && data.season !== season) warnings.push(`This field was made for another season (${data.season}). Its custom objects were imported; the base field is this season's.`);
  const doc = normalizeField({ ...data, id: fieldId(), season, name: String(data.name || 'Imported field').slice(0, 40) + ' (imported)' }, season);
  return { doc, warnings };
}
