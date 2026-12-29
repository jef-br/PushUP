'use strict';
// BL90: two README "Known limits" bullets state facts that are kept elsewhere:
//  - "Text on packaging": the numbers of usable OCR crops (7 found, 15 needed) and "waiting on a decision" come from the T1a block of TASKS.md.
//  - "Other vendors": the vendors compared (Claid.ai) are the vendor sections of docs/SAAS.md.
// This test is meant to FAIL ON PURPOSE when T1a is unblocked or finished, or when a second vendor section is added to docs/SAAS.md (or T3c lands),
// so that the README gets reviewed and its wording updated. Every failure names the README bullet and the source.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const read = (...p) => fs.readFileSync(path.join(root, ...p), 'utf8');
const readme = read('../README.md');
const tasks = read('TASKS.md');
const tasksDone = read('docs', 'TASKS_DONE.md');
const saas = read('docs', 'SAAS.md');

const norm = (s) => s.replace(/\s+/g, ' ');

function bullet(text, name) {
  const lines = text.split(/\r?\n/);
  const start = lines.findIndex((l) => l.startsWith(`- **${name}:**`) || l.startsWith(`- **${name}**`));
  if (start < 0) throw new Error(`README has no "- **${name}" bullet`);
  let end = start + 1;
  while (end < lines.length && !/^- \*\*/.test(lines[end]) && !/^#{1,6} /.test(lines[end])) end++;
  return norm(lines.slice(start, end).join('\n'));
}

// The block of a task (from its "### [status] ID — " heading to the next "### " or the end), with its status.
function taskBlock(text, id) {
  const re = new RegExp(`^### \\[([^\\]]+)\\] ${id}\\b`, 'm');
  const m = re.exec(text);
  if (!m) return null;
  const rest = text.slice(m.index + m[0].length);
  const next = rest.search(/^### /m);
  return { status: m[1], body: norm(next < 0 ? rest : rest.slice(0, next)) };
}

const TEXT = 'Text on packaging', VENDORS = 'Other vendors';

function textProblems(readmeText, tasksText, doneText) {
  const problems = [];
  let b;
  try { b = bullet(readmeText, TEXT); } catch (e) { return [e.message]; }
  const rm = /\((\d+) usable crops,\s*(\d+) needed\)/.exec(b);
  if (!rm) return [`README "${TEXT}" bullet: no "(N usable crops, M needed)" found`];
  const blk = taskBlock(tasksText, 'T1a');
  if (!blk) {
    const where = taskBlock(doneText, 'T1a') ? 'docs/TASKS_DONE.md' : 'nowhere';
    return [`README "${TEXT}" bullet still describes the T1a measurement as planned, but TASKS.md has no T1a block (it is in ${where}): update the README wording`];
  }
  const tm = /only (\d+) usable crops \(needs ≥ (\d+)\)/.exec(blk.body);
  if (!tm) problems.push(`TASKS.md T1a block has no "only N usable crops (needs ≥ M)" sentence to compare README "${TEXT}" bullet with`);
  else if (tm[1] !== rm[1] || tm[2] !== rm[2]) problems.push(`README "${TEXT}" bullet says ${rm[1]} usable crops, ${rm[2]} needed, but TASKS.md T1a block says ${tm[1]} and ${tm[2]}`);
  if (/waiting on/.test(b) && blk.status !== 'blocked') problems.push(`README "${TEXT}" bullet says it is waiting on a decision, but TASKS.md T1a block is [${blk.status}], not [blocked]: update the README wording`);
  if (!/waiting on/.test(b) && blk.status === 'blocked') problems.push(`README "${TEXT}" bullet no longer says it is waiting, but TASKS.md T1a block is [blocked]`);
  return problems;
}

// Vendor sections of docs/SAAS.md: "## " headings except "Other vendors"; the name is the text before " — " or " (".
function vendorSections(saasText) {
  return [...saasText.matchAll(/^## (.+)$/gm)].map((m) => m[1].trim()).filter((h) => h !== 'Other vendors').map((h) => h.split(/ — | \(/)[0].trim());
}

function vendorProblems(readmeText, saasText) {
  let b;
  try { b = bullet(readmeText, VENDORS); } catch (e) { return [e.message]; }
  const m = /only (.+?) ha(?:s|ve) been compared/.exec(b);
  if (!m) return [`README "${VENDORS}" bullet: no "only X has been compared" found`];
  const named = m[1].split(/,\s*|\s+and\s+/).map((s) => s.trim()).filter(Boolean).sort();
  const sections = vendorSections(saasText).sort();
  if (JSON.stringify(named) === JSON.stringify(sections)) return [];
  return [`README "${VENDORS}" bullet names ${named.join(', ')} but docs/SAAS.md has vendor sections ${sections.join(', ') || '(none)'}: update the README wording`];
}

test('README "Text on packaging" agrees with the T1a block of TASKS.md', () => {
  assert.deepStrictEqual(textProblems(readme, tasks, tasksDone), []);
});

test('README "Other vendors" names exactly the vendor sections of docs/SAAS.md', () => {
  assert.deepStrictEqual(vendorProblems(readme, saas), []);
  assert.deepStrictEqual(vendorSections(saas), ['Claid.ai']);
});

const mdText = '- **Text on packaging** (labels): not measured: the OCR test found too few lines (7 usable crops, 15 needed) and is waiting on a decision.\n- **Next:** x';
const t1a = (status, nums = 'only 7 usable crops (needs ≥ 15)') => `### [${status}] T1a — Measure\n- Blocked: the protocol finds ${nums}.\n\n### [ ] Z — other\n`;

test('the text check reports changed numbers, a status that moved on, a moved block and a missing bullet', () => {
  assert.deepStrictEqual(textProblems(mdText, t1a('blocked'), ''), []);
  assert.match(textProblems(mdText, t1a('blocked', 'only 9 usable crops (needs ≥ 15)'), '')[0], /README "Text on packaging" bullet says 7 usable crops, 15 needed, but TASKS\.md T1a block says 9 and 15/);
  assert.match(textProblems(mdText, t1a('~'), '').join('\n'), /waiting on a decision, but TASKS\.md T1a block is \[~\]/);
  assert.match(textProblems(mdText, '### [ ] Z — other\n', t1a('x'))[0], /TASKS\.md has no T1a block \(it is in docs\/TASKS_DONE\.md\)/);
  assert.match(textProblems(mdText, '### [ ] Z — other\n', '')[0], /\(it is in nowhere\)/);
  assert.match(textProblems('- **Other:** x', t1a('blocked'), '')[0], /no "- \*\*Text on packaging" bullet/);
  assert.match(textProblems(mdText.replace('is waiting on', 'was'), t1a('blocked'), '')[0], /no longer says it is waiting/);
});

test('the vendor check reports a second vendor section, a vendor missing from the docs and a missing bullet', () => {
  const md = '- **Other vendors:** only Claid.ai has been compared, using samples.\n- **x:** y';
  const doc = (...hs) => hs.map((h) => `## ${h}\n\ntext\n`).join('\n') + '\n## Other vendors\n\nNot yet.\n';
  assert.deepStrictEqual(vendorProblems(md, doc('Claid.ai — enhancement page sample (2026-11-09)')), []);
  assert.match(vendorProblems(md, doc('Claid.ai — enhancement page sample (2026-11-09)', 'Pixelcut — sample (2026-12-01)'))[0], /README "Other vendors" bullet names Claid\.ai but docs\/SAAS\.md has vendor sections Claid\.ai, Pixelcut/);
  assert.match(vendorProblems(md, doc('Pixelcut — sample'))[0], /names Claid\.ai but docs\/SAAS\.md has vendor sections Pixelcut/);
  assert.match(vendorProblems(md, '## Other vendors\n')[0], /\(none\)/);
  assert.match(vendorProblems('- **x:** y', doc('Claid.ai — a'))[0], /no "- \*\*Other vendors" bullet/);
});
