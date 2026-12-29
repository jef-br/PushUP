'use strict';
// BL96: every docs/*.md file is reachable by following relative Markdown links from README.md, PROGRESS.md or TASKS.md (through other docs).
// test/doc-links.test.js checks that links resolve, not that a doc is linked from anywhere, so a finished study could sit unlinked and never be found.
// An unreachable file is reported by name with the hint to link it from the README (inline, where it is relevant) or PROGRESS.md.
// Links in code blocks and `inline code` do not count (same rule as doc-links.test.js, through test/helpers/links.js); #anchors are stripped.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { inlineLinks } = require('./helpers/links');

const root = path.join(__dirname, '..');
const START = ['README.md', 'PROGRESS.md', 'TASKS.md'];

// Files that may be unreachable, each with the reason. Empty unless a doc is deliberately kept out of the link graph.
const ALLOW = {
  'docs/OVERNIGHT_RUN.md': 'the playbook of the scheduled runs: named in CLAUDE.md, TASKS.md and PROGRESS.md as `docs/OVERNIGHT_RUN.md` (in code spans, which are not links), not a document for README readers',
  'docs/TASKS_DONE.md': 'the archive of finished task blocks (about 450 KB): named in TASKS.md as `docs/TASKS_DONE.md` (a code span); linking it would make every link check read it as a doc',
};

// files: { 'rel/path.md': text }. Returns the set of reachable paths (repo-relative, forward slashes).
function reachable(files, start) {
  const seen = new Set();
  const queue = start.filter((f) => f in files);
  while (queue.length) {
    const rel = queue.shift();
    if (seen.has(rel)) continue;
    seen.add(rel);
    for (const { target } of inlineLinks(files[rel])) {
      if (/^(?:[a-z][a-z0-9+.-]*:|\/\/)/i.test(target)) continue;
      const file = target.split('#')[0];
      if (!file.endsWith('.md')) continue;
      const next = path.posix.normalize(path.posix.join(path.posix.dirname(rel), file));
      if (next in files && !seen.has(next)) queue.push(next);
    }
  }
  return seen;
}

function problemsFor(files, start, allow) {
  const seen = reachable(files, start);
  const p = [];
  for (const f of Object.keys(files).filter((x) => x.startsWith('docs/')).sort()) {
    if (seen.has(f) || allow[f]) continue;
    p.push(`${f} is not reachable by links from ${start.join(', ')}: link it from the README (inline, where it is relevant) or PROGRESS.md`);
  }
  for (const f of Object.keys(allow)) {
    if (!(f in files)) p.push(`ALLOW in test/doc-reachable.test.js names ${f}, which does not exist: remove the entry`);
    else if (seen.has(f)) p.push(`ALLOW in test/doc-reachable.test.js names ${f}, which is reachable now: remove the entry`);
  }
  return p;
}

const readAll = () => {
  const files = {};
  for (const f of START) files[f] = fs.readFileSync(path.join(root, f), 'utf8');
  for (const f of fs.readdirSync(path.join(root, 'docs'))) if (f.endsWith('.md')) files[`docs/${f}`] = fs.readFileSync(path.join(root, 'docs', f), 'utf8');
  return files;
};

test('every docs/*.md file is reachable from README.md, PROGRESS.md or TASKS.md', () => {
  const files = readAll();
  assert.ok(Object.keys(files).filter((f) => f.startsWith('docs/')).length >= 10);
  assert.deepStrictEqual(problemsFor(files, START, ALLOW), []);
});

test('an unlinked file, a chain of two links, an anchor, a code-span link and a stale allow entry are handled', () => {
  const files = {
    'README.md': 'See [a](docs/A.md#sec) and `[no](docs/N.md)`.\n\n```\n[x](docs/X.md)\n```\n',
    'PROGRESS.md': 'p\n', 'TASKS.md': 'See [done](docs/DONE.md).\n',
    'docs/A.md': 'next [b](B.md) and [ext](https://example.com/Z.md)\n',
    'docs/B.md': 'leaf\n', 'docs/DONE.md': 'x\n', 'docs/N.md': 'only in code\n', 'docs/X.md': 'only in a fence\n', 'docs/Lost.md': 'nobody links me\n',
  };
  const p = problemsFor(files, START, {});
  assert.deepStrictEqual(p.map((s) => s.split(' ')[0]), ['docs/Lost.md', 'docs/N.md', 'docs/X.md']);
  assert.match(p[0], /^docs\/Lost\.md is not reachable by links from README\.md, PROGRESS\.md, TASKS\.md: link it from the README/);
  assert.deepStrictEqual(problemsFor(files, START, { 'docs/Lost.md': 'r', 'docs/N.md': 'r', 'docs/X.md': 'r' }), []);
  assert.match(problemsFor(files, START, { 'docs/Lost.md': 'r', 'docs/N.md': 'r', 'docs/X.md': 'r', 'docs/A.md': 'r' })[0], /ALLOW .* names docs\/A\.md, which is reachable now/);
  assert.match(problemsFor(files, START, { 'docs/Gone.md': 'r' }).join('\n'), /names docs\/Gone\.md, which does not exist/);
  assert.ok(reachable(files, START).has('docs/B.md'));
});
