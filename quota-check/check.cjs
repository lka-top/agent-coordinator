'use strict';
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const crypto = require('node:crypto');
const YAML = require('yaml');

function requireValid(ok, code) {
  if (!ok) throw new Error(code);
}
const record = x => !!x && typeof x === 'object' && !Array.isArray(x);
const text = x => typeof x === 'string' && x.trim().length > 0;
const real = x => text(x) && !x.includes('REPLACE_WITH_');
const list = x => Array.isArray(x) && x.length > 0 && x.every(text);
const key = x => text(x) && /^[a-zA-Z0-9_-]{1,48}$/.test(x);
const stamp = x => text(x) && /(Z|[+-]\d\d:\d\d)$/.test(x) ? Date.parse(x) : NaN;

// Read YAML as data only. Never echo parser errors, file contents or paths.
function read(file) {
  try {
    if (!fs.statSync(file).isFile() || fs.statSync(file).size > 1024 * 1024) throw Error();
    const raw = fs.readFileSync(file, 'utf8');
    const value = YAML.parse(raw, { maxAliasCount: 0, logLevel: 'error' });
    if (!record(value)) throw Error();
    return { value, raw };
  } catch { throw new Error('INVALID_FILE'); }
}

function inspect(a, m) {
  requireValid(a?.version === 1 && m?.version === 1 && Array.isArray(a.slots) &&
    Number.isSafeInteger(a.max_parallel) && a.max_parallel > 0 &&
    record(m.models) && record(m.routes), 'CONFIG');
  const ids = new Set(), homes = new Set(), enabled = [], referenced = new Set();
  for (const [name, model] of Object.entries(m.models)) {
    requireValid(key(name) && key(model?.channel) && text(model.model_id) &&
      list(model.efforts) && list(model.capabilities) &&
      !/flash/i.test(model.model_id) && !model.efforts.some(x => /^low$/i.test(x.trim())), 'MODEL');
  }
  for (const level of ['L1','L2','L3','L4']) {
    const routes = m.routes[level];
    requireValid(Array.isArray(routes) && routes.length, 'ROUTE');
    for (const r of routes) {
      requireValid(key(r?.model) && Object.hasOwn(m.models, r.model) &&
        m.models[r.model].efforts.includes(r.effort), 'ROUTE');
      referenced.add(r.model);
    }
  }
  for (const slot of a.slots) {
    requireValid(key(slot?.id) && !ids.has(slot.id) && typeof slot.enabled === 'boolean' &&
      key(slot.channel) && list(slot.models), 'SLOT');
    ids.add(slot.id);
    for (const name of slot.models)
      requireValid(Object.hasOwn(m.models, name) && m.models[name].channel === slot.channel, 'CHANNEL');
    if (!slot.enabled) continue;
    const codex = slot.channel === 'codex';
    const profile = codex ? slot.codex_home : slot.profile;
    requireValid(real(profile), 'PROFILE');
    const loc = codex && profile.startsWith('~/') ? path.join(os.homedir(), profile.slice(2)) : profile;
    requireValid(!codex || path.isAbsolute(loc), 'PROFILE');
    const identity = slot.channel + '/' + (codex ? path.normalize(loc).replace(/[\\/]+$/, '') : loc).toLowerCase();
    requireValid(!homes.has(identity), 'DUPLICATE_PROFILE');
    homes.add(identity);
    enabled.push(slot);
  }
  // Reject only affected model combinations. Unused template entries may remain disabled.
  const excluded = enabled.map(s => s.models.flatMap((n,i) =>
    !referenced.has(n) || !real(m.models[n].model_id) ? [i+1] : []));
  return { enabled, excluded };
}

// All windows must be usable. An elapsed reset is not evidence of a refill.
function summarize(row, now, maxAge) {
  const observed = stamp(row?.observed_at);
  if (!(observed <= now && now - observed < maxAge * 1000) ||
      !Array.isArray(row.windows) || !row.windows.length) return {status:'unknown'};
  let min = 100;
  for (const w of row.windows) {
    if (!Number.isFinite(w?.remaining_pct) || w.remaining_pct < 0 ||
        w.remaining_pct > 100 || !(stamp(w.reset_at) > now)) return {status:'unknown'};
    min = Math.min(min, w.remaining_pct);
  }
  return {status: min === 0 ? 'exhausted' : 'observed', min_remaining_pct:min};
}

function main(args) {
  const example = args.length === 1 && args[0] === '--examples';
  requireValid(example || (args[0] === '--config' && text(args[1]) &&
    (args.length === 2 || (args.length === 6 && args[2] === '--snapshot' && args[4] === '--max-age-sec'))), 'ARGS');
  const dir = example ? path.resolve(__dirname,'../examples') : args[1];
  const a = read(path.join(dir,'accounts.yaml')), m = read(path.join(dir,'models.yaml'));
  const {enabled, excluded} = inspect(a.value, m.value);
  let snapshot = {}, maxAge = 0;
  if (args.length === 6) {
    maxAge = Number(args[5]);
    const snap = read(args[3]).value;
    requireValid(Number.isSafeInteger(maxAge) && maxAge > 0 &&
      snap.version === 1 && record(snap.slots), 'SNAPSHOT');
    snapshot = snap.slots;
  }
  const now = Date.now();
  const slots = enabled.map((s,i) => ({slot_index:a.value.slots.indexOf(s)+1,
    excluded_model_indices:excluded[i], ...summarize(Object.hasOwn(snapshot,s.id) ? snapshot[s.id] : null,now,maxAge)}));
  const fingerprint = crypto.createHash('sha256').update(a.raw).update('\0').update(m.raw).digest('hex').slice(0,16);
  return {source:example?'example':'config',fingerprint,total:a.value.slots.length,
    max_parallel:a.value.max_parallel, enabled:enabled.length, slots};
}

module.exports = {inspect, summarize, main, read};
if (require.main === module) {
  try { console.log(JSON.stringify(main(process.argv.slice(2)))); }
  catch (err) {
    const code = /^[A-Z_]{3,24}$/.test(err.message) ? err.message : 'CHECK_FAILED';
    console.error(JSON.stringify({error:code}));
    process.exitCode = 2;
  }
}
