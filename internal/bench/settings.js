'use strict';
// OD6: bench scripts choose PushUP's settings (`quality`, `device`) through a temporary JSON config file
// (the PUSHUP_CONFIG mechanism of src/index.js), not through environment variables.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

let file = null;
const settings = {};

function set(key, value) {
  if (!file) {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pushup-bench-cfg-'));
    file = path.join(dir, 'pushup.config.json');
    process.on('exit', () => { try { fs.rmSync(dir, { recursive: true, force: true }); } catch (_) { /* best effort */ } });
  }
  if (value === undefined || value === null) delete settings[key]; else settings[key] = value;
  fs.writeFileSync(file, JSON.stringify(settings));
  process.env.PUSHUP_CONFIG = file;
}

module.exports = { set };
