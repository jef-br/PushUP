#!/usr/bin/env node
'use strict';
// BL117: wall time of every test/*.test.js file, each run alone in its own `node --test` process, one at a time,
// printed in the format of the table in docs/PERF.md "Test suite time" (slowest first, with shares and a Total row).
// Usage: node scripts/test-times.js [--only <substring of the file name>]
// Exit 1 on bad use or when a file fails. PUSHUP_CONFIG is removed from the children's
// environment so a settings file in the caller's shell cannot change what the tests expect.
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

// Both suites: the contract tests of the package (repo root test/) and the tooling tests (internal/test/).
const TEST_DIRS = [path.join(__dirname, '..', '..', 'test'), path.join(__dirname, '..', 'test')];

function parseArgs(argv) {
  let only = null;
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--only') {
      if (i + 1 >= argv.length || argv[i + 1].startsWith('--') || argv[i + 1] === '') return { error: '--only needs a value (part of a test file name)' };
      only = argv[++i];
    } else {
      return { error: `unknown argument: ${argv[i]}` };
    }
  }
  return { only };
}

function pickFiles(files, only) {
  return only === null ? files : files.filter((f) => f.includes(only));
}

// "# tests 10" style counters of the TAP summary.
function counts(output) {
  const n = (name) => {
    const m = new RegExp(`^# ${name} (\\d+)`, 'm').exec(output);
    return m ? Number(m[1]) : 0;
  };
  return { tests: n('tests'), skipped: n('skipped'), failed: n('fail') };
}

function formatTable(rows) {
  const sorted = [...rows].sort((a, b) => b.seconds - a.seconds);
  const total = sorted.reduce((a, r) => a + r.seconds, 0);
  const lines = ['| Test file | Seconds | Share |', '| --- | ---: | ---: |'];
  for (const r of sorted) lines.push(`| \`${r.file}\` | ${r.seconds.toFixed(1)} | ${total > 0 ? ((r.seconds / total) * 100).toFixed(1) : '0.0'}% |`);
  lines.push(`| **Total** | **${total.toFixed(1)}** | |`);
  return lines.join('\n');
}

function main(argv) {
  const parsed = parseArgs(argv);
  if (parsed.error) {
    console.error(parsed.error);
    console.error('Usage: node scripts/test-times.js [--only <substring of the file name>]');
    return 1;
  }
  const dirOf = new Map();
  for (const dir of TEST_DIRS) for (const f of fs.readdirSync(dir)) if (f.endsWith('.test.js')) dirOf.set(f, dir);
  const all = [...dirOf.keys()].sort();
  const files = pickFiles(all, parsed.only);
  if (files.length === 0) {
    console.error(`no test file name contains "${parsed.only}"`);
    return 1;
  }
  const env = { ...process.env };
  delete env.PUSHUP_CONFIG;
  const rows = [];
  let failed = false;
  for (const file of files) {
    const t0 = process.hrtime.bigint();
    const r = spawnSync(process.execPath, ['--test', path.join(dirOf.get(file), file)], { encoding: 'utf8', env, maxBuffer: 1 << 28 });
    const seconds = Number(process.hrtime.bigint() - t0) / 1e9;
    const c = counts(r.stdout || '');
    rows.push({ file, seconds, ...c });
    if (r.status !== 0 || c.failed > 0) {
      failed = true;
      console.error(`FAILED: ${file} (exit ${r.status})`);
    }
    console.error(`${file}: ${seconds.toFixed(1)} s, ${c.tests} tests, ${c.skipped} skipped`);
  }
  console.log(formatTable(rows));
  console.log(`\n${rows.reduce((a, r) => a + r.tests, 0)} tests, ${rows.reduce((a, r) => a + r.skipped, 0)} skipped, ${files.length} files`);
  return failed ? 1 : 0;
}

if (require.main === module) process.exitCode = main(process.argv.slice(2));
module.exports = { parseArgs, pickFiles, counts, formatTable };
