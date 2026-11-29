'use strict';
// BL97: the README "Usage" paragraph that starts "They do **not** leave the Node.js event loop free" quotes figures from
// docs/PERF.md EL1 (event loop), EL2 (worker) and EL3 (`high` mode). This test finds the paragraph by its text, looks each
// figure up in the PERF.md section its link names (table rows by their cells, not by line number) and compares by number.
// Rounding rule per figure (README value = rule applied to the table values):
//   EL1 "about 0.4 s" / "1.8 s": mean of the two runs' call ms of the `upscale()` row, in s, one decimal.
//   EL3 "about 12 s": mean of the two runs' call ms, whole s. "up to 3.8 s": the larger longest gap, in s, one decimal.
//   EL2 "longest gap 6-7 ms": smallest and largest longest-gap cell of the worker rows.
//       "30-50 ms (2-3%)": worker minus direct median call at 800x600, each run: ms to the nearest 10, % to the nearest 1.
//       "no measurable change at 400x300": both runs' difference is under 10 ms in absolute value.
//       "tens of ms up to about 200 ms more on the first call": first-call difference at 400x300 under 100 ms in both runs,
//       the largest at 800x600 to the nearest 100 is 200. "about 40 MB more": RSS difference at 800x600, nearest 10, both runs.
//       "not resolved at 400x300": the two runs' RSS differences there differ by 40 MB or more.
// A re-measurement of PERF.md that changes a figure without the README (or the reverse) fails here, naming the README
// paragraph and the PERF.md section.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const readme = fs.readFileSync(path.join(root, 'README.md'), 'utf8');
const perf = fs.readFileSync(path.join(root, 'docs', 'PERF.md'), 'utf8');

const MARK = 'They do **not** leave the Node.js event loop free';
const NAME = `README "Usage" event-loop paragraph`;
const EL1 = 'Event loop (EL1, 2026-11-15)', EL2 = 'Worker (EL2, 2026-11-15)', EL3 = '`high` mode (EL3, 2026-11-15)';
const norm = (s) => s.replace(/\s+/g, ' ');

function paragraph(text) {
  const paras = text.split(/\n\s*\n/);
  const p = paras.find((x) => norm(x).includes(MARK));
  if (!p) throw new Error(`README has no paragraph containing "${MARK}"`);
  return norm(p);
}
// Text under a heading (any level) up to the next heading of any level.
function section(text, heading) {
  const lines = text.split(/\r?\n/);
  const start = lines.findIndex((l) => /^#{1,6} /.test(l) && l.replace(/^#+\s*/, '').trim() === heading);
  if (start < 0) throw new Error(`no heading "${heading}"`);
  let end = start + 1;
  while (end < lines.length && !/^#{1,6} /.test(lines[end])) end++;
  return lines.slice(start + 1, end).join('\n');
}
function row(sectionText, lead) {
  for (const l of sectionText.split(/\r?\n/)) {
    if (!l.startsWith('|')) continue;
    const c = l.split('|').slice(1, -1).map((x) => x.trim());
    if (lead.every((v, i) => c[i] === v)) return c;
  }
  throw new Error(`no table row starting with ${lead.join(' | ')}`);
}
const pair = (cell) => cell.split('/').map((x) => Number(x.trim())); // "394 / 413" -> [394, 413]
const mean = (a) => a.reduce((x, y) => x + y, 0) / a.length;
const round = (v, step) => Math.round(v / step) * step;
const dec = (v, n) => Number(v.toFixed(n));

// Each check returns { want: string of what the table gives, ok: boolean } for the README text it is given.
function checks(p, perfText) {
  const out = [];
  const add = (name, where, fn) => {
    try { const r = fn(section(perfText, where)); out.push({ name, where, ...r }); } catch (e) { out.push({ name, where, ok: false, want: `no value (${e.message})` }); }
  };
  const get = (re, name) => { const m = re.exec(p); if (!m) throw new Error(`README figure "${name}" not found (pattern ${re})`); return m; };
  const up = (s, size, col) => pair(row(s, ['`upscale()`', size, 'default (4)'])[col]);
  add('`fast` call 400×300 (s)', EL1, (s) => { const w = dec(mean(up(s, '400×300', 3)) / 1000, 1); return { want: `${w} s`, ok: Number(get(/about ([\d.]+) s for a 400×300 image/, 'EL1 400').slice(1)) === w }; });
  add('`fast` call 800×600 (s)', EL1, (s) => { const w = dec(mean(up(s, '800×600', 3)) / 1000, 1); return { want: `${w} s`, ok: Number(get(/and ([\d.]+) s for 800×600/, 'EL1 800').slice(1)) === w }; });
  add('`high` call 400×300 (s)', EL3, (s) => { const w = Math.round(mean(pair(row(s, ['`upscale()`, `high`', '400×300'])[2])) / 1000); return { want: `${w} s`, ok: Number(get(/takes about (\d+) s on this machine/, 'EL3 call').slice(1)) === w }; });
  add('`high` longest gap (s)', EL3, (s) => { const w = dec(Math.max(...pair(row(s, ['`upscale()`, `high`', '400×300'])[4])) / 1000, 1); return { want: `${w} s`, ok: Number(get(/delayed up to\s*([\d.]+) s at a time/, 'EL3 gap').slice(1)) === w }; });
  const worker = (s, size) => row(s, ['worker', size]), direct = (s, size) => row(s, ['direct', size]);
  const diff = (s, size, col) => { const a = pair(worker(s, size)[col]), b = pair(direct(s, size)[col]); return a.map((x, i) => x - b[i]); };
  add('worker longest gap (ms)', EL2, (s) => {
    const gaps = [...pair(worker(s, '400×300')[5]), ...pair(worker(s, '800×600')[5])];
    const m = get(/longest gap\s*(\d+)–(\d+) ms/, 'EL2 gap');
    return { want: `${Math.min(...gaps)}–${Math.max(...gaps)} ms`, ok: Number(m[1]) === Math.min(...gaps) && Number(m[2]) === Math.max(...gaps) };
  });
  add('worker extra call time at 800×600 (ms, %)', EL2, (s) => {
    const d = diff(s, '800×600', 3), base = pair(direct(s, '800×600')[3]);
    const ms = d.map((x) => round(x, 10)), pc = d.map((x, i) => Math.round((x / base[i]) * 100));
    const m = get(/about (\d+)–(\d+) ms \((\d)–(\d)%\) more at 800×600/, 'EL2 800 call');
    return { want: `${Math.min(...ms)}–${Math.max(...ms)} ms (${Math.min(...pc)}–${Math.max(...pc)}%)`, ok: [Math.min(...ms), Math.max(...ms), Math.min(...pc), Math.max(...pc)].every((v, i) => v === Number(m[i + 1])) };
  });
  add('worker call time at 400×300 not measurably different (ms)', EL2, (s) => { const d = diff(s, '400×300', 3); get(/no measurable change in call time at 400×300/, 'EL2 400 call'); return { want: `differences ${d.join(', ')} ms (each under 10)`, ok: d.every((x) => Math.abs(x) < 10) }; });
  add('worker first call (ms)', EL2, (s) => {
    const d4 = diff(s, '400×300', 2), d8 = diff(s, '800×600', 2);
    get(/tens of ms up to\s*about 200 ms more on the first call/, 'EL2 first call');
    return { want: `400×300: ${d4.join(', ')}; 800×600: ${d8.join(', ')} ms`, ok: d4.every((x) => x > 0 && x < 100) && round(Math.max(...d8), 100) === 200 };
  });
  add('worker extra memory at 800×600 (MB)', EL2, (s) => { const d = diff(s, '800×600', 6); const m = get(/about (\d+) MB more memory at 800×600/, 'EL2 RSS'); return { want: `${d.join(', ')} MB`, ok: d.every((x) => round(x, 10) === Number(m[1])) }; });
  add('worker memory at 400×300 not resolved (MB)', EL2, (s) => { const d = diff(s, '400×300', 6); get(/not resolved at 400×300/, 'EL2 RSS 400'); return { want: `differences ${d.join(', ')} MB (spread at least 40)`, ok: Math.max(...d) - Math.min(...d) >= 40 }; });
  return out;
}

function problemsFor(readmeText, perfText) {
  let p;
  try { p = paragraph(readmeText); } catch (e) { return [e.message]; }
  const problems = [];
  let results;
  try { results = checks(p, perfText); } catch (e) { return [`${NAME}: ${e.message}`]; }
  for (const r of results) if (!r.ok) problems.push(`${NAME}: "${r.name}" disagrees with docs/PERF.md "${r.where}", which gives ${r.want}`);
  return problems;
}

test('every figure of the README "Usage" event-loop paragraph agrees with docs/PERF.md EL1, EL2 and EL3', () => {
  assert.deepStrictEqual(problemsFor(readme, perf), []);
});

// GitHub's anchor for a heading: lower case, punctuation other than hyphens removed, spaces to hyphens.
const slug = (h) => h.toLowerCase().replace(/[^\w\s-]/g, '').trim().replace(/\s+/g, '-');
test('the PERF.md anchors the paragraph links to exist as headings', () => {
  const p = paragraph(readme);
  const anchors = [...p.matchAll(/docs\/PERF\.md#([\w-]+)/g)].map((m) => m[1]);
  for (const h of [EL1, EL2, EL3]) assert.ok(anchors.includes(slug(h)), `${NAME} no longer links docs/PERF.md#${slug(h)}`);
  const slugs = perf.split(/\r?\n/).filter((l) => /^#{1,6} /.test(l)).map((l) => slug(l.replace(/^#+\s*/, '')));
  for (const a of anchors) assert.ok(slugs.includes(a), `${NAME} links docs/PERF.md#${a}, which is not a heading there`);
});

test('the check reports a changed figure, a missing figure and a missing section, naming the paragraph and the PERF.md section', () => {
  const md = `${MARK}: about 0.4 s for a 400×300 image and 1.8 s for 800×600.\n`;
  const doc = (ms) => `## ${EL1}\n\n| Case | Input | Threads | Call ms |\n|---|---|---|---|\n| \`upscale()\` | 400×300 | default (4) | 394 / 413 |\n| \`upscale()\` | 800×600 | default (4) | ${ms} |\n`;
  const only = (text, perfText) => problemsFor(text, perfText).filter((x) => /EL1|`fast` call/.test(x));
  assert.deepStrictEqual(only(md, doc('1814 / 1719')), []);
  assert.match(only(md, doc('2500 / 2400')).join('\n'), /README "Usage" event-loop paragraph: "`fast` call 800×600 \(s\)" disagrees with docs\/PERF\.md "Event loop \(EL1, 2026-11-15\)", which gives 2\.5 s/);
  assert.match(problemsFor(md.replace('1.8 s for 800×600', 'much'), doc('1814 / 1719')).join('\n'), /README "Usage" event-loop paragraph: "`fast` call 800×600 \(s\)" disagrees with docs\/PERF\.md "Event loop \(EL1, 2026-11-15\)", which gives no value \(README figure "EL1 800" not found/);
  assert.match(problemsFor(md, doc('1814 / 1719').replace(EL1, 'Other')).join('\n'), /README "Usage" event-loop paragraph: "`fast` call 400×300 \(s\)" disagrees with docs\/PERF\.md "Event loop \(EL1, 2026-11-15\)", which gives no value \(no heading "Event loop \(EL1, 2026-11-15\)"\)/);
  assert.match(problemsFor('nothing here', doc('1814 / 1719')).join('\n'), /no paragraph containing/);
});
