'use strict';
// OD6: tests set PushUP's settings (`quality`, `device`) through a temporary JSON config file, never through
// environment variables. `set` edits the file this process reads (via PUSHUP_CONFIG); `childEnv` gives a child
// process its own file. Values may be undefined to mean "not set" (the default).
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

let dir = null;
let counter = 0;
const settings = {};
let file = null;

function tmpDir() {
  if (!dir) {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pushup-test-cfg-'));
    process.on('exit', () => { try { fs.rmSync(dir, { recursive: true, force: true }); } catch (_) { /* best effort */ } });
  }
  return dir;
}

function writeFile(target, obj) {
  const clean = {};
  for (const [k, v] of Object.entries(obj)) if (v !== undefined && v !== null) clean[k] = v;
  fs.writeFileSync(target, JSON.stringify(clean));
  return target;
}

// Set one key in this process's config file (and point PUSHUP_CONFIG at it).
function set(key, value) {
  if (!file) file = path.join(tmpDir(), 'self.json');
  if (value === undefined || value === null) delete settings[key]; else settings[key] = value;
  writeFile(file, settings);
  process.env.PUSHUP_CONFIG = file;
}
function setAll(obj) { for (const k of ['quality', 'device']) set(k, obj ? obj[k] : undefined); }
function get() { return { ...settings }; }
// Remove every setting: the file stays but is empty, so the defaults apply.
function reset() { setAll(null); }

// Environment for a child process: the parent's environment plus a config file holding `obj`.
function childEnv(obj = {}, extra = {}) {
  const target = path.join(tmpDir(), `child-${process.pid}-${counter++}.json`);
  writeFile(target, obj);
  const env = { ...process.env, ...extra, PUSHUP_CONFIG: target };
  delete env.PUSHUP_QUALITY;
  delete env.PUSHUP_DEVICE;
  return env;
}

// Run fn with these settings in this process, then restore the previous ones.
async function withSettings(obj, fn) {
  const before = get();
  setAll(obj);
  try { return await fn(); } finally { setAll(before); }
}

// For tests written against the old variables: apply {PUSHUP_QUALITY, PUSHUP_DEVICE, other env...} as
// settings (the two names go to the config file, the rest stay environment variables); returns a restore function.
function applyEnv(vars) {
  const map = { PUSHUP_QUALITY: 'quality', PUSHUP_DEVICE: 'device' };
  const before = get();
  const savedEnv = {};
  for (const [k, v] of Object.entries(vars)) {
    if (map[k]) set(map[k], v === '' ? undefined : v);
    else { savedEnv[k] = process.env[k]; process.env[k] = v; }
  }
  return () => {
    setAll(before);
    for (const [k, v] of Object.entries(savedEnv)) { if (v === undefined) delete process.env[k]; else process.env[k] = v; }
  };
}

module.exports = { applyEnv, set, setAll, get, reset, childEnv, withSettings };
