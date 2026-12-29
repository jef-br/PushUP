#!/usr/bin/env bash
# Check the client deliverable: copy the repo root without the private parts (internal/, .claude/,
# CLAUDE.md, .github/) to a temp folder, fail on any reference to them, then install, test and
# dry-run `npm pack` there. Proof of the rule "the deliverable refers to nothing internal".
#
# Usage: bash scripts/handover-check.sh [--keep]   (from internal/)
#   --keep  leave the copy in place and print its path (to hand it over)
# Env:   PUSHUP_SMOKE_NPM_ARGS  extra arguments for `npm ci`, e.g. --onnxruntime-node-install-cuda=skip
set -euo pipefail

repo="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
keep=0
[ "${1:-}" = "--keep" ] && keep=1
tmp="$(mktemp -d "${TMPDIR:-/tmp}/pushup-handover.XXXXXX")"
[ "$keep" = 1 ] || trap 'rm -rf "$tmp"' EXIT

cd "$repo"
# Every tracked file of the deliverable (git decides: no node_modules, no bench/out, no untracked scratch).
git ls-files -z | grep -z -v -E '^(internal/|\.claude/|CLAUDE\.md$|\.github/)' | while IFS= read -r -d '' f; do
  mkdir -p "$tmp/$(dirname "$f")"
  cp "$f" "$tmp/$f"
done

cd "$tmp"
echo "deliverable: $(find . -type f | wc -l) files in $tmp"

# 1. No reference to anything private. docs/CONTRACT_TESTS.md is the one doc that ships.
pattern='internal/|bench/|tools/|scripts/|TASKS\.md|PROGRESS\.md|CLAUDE\.md|OVERNIGHT_RUN|docs/(PERF|COLOR|EDGES|JPEG|BANDING|SEAMS|PAD|TEXTURE|SAAS|DECISIONS|OWNER_|LICENSE_REVIEW|TASKS_DONE)'
if hits="$(grep -r -n -E "$pattern" --include='*.js' --include='*.md' --include='*.json' --include='.npmrc' --include='.gitignore' . | grep -v -E '^\./(docs/CONTRACT_TESTS\.md:.*`test/)')"; then
  echo "handover-check FAIL: the deliverable refers to private files:"
  echo "$hits"
  exit 1
fi
echo "no reference to internal files"

# 2. It installs, its tests pass, and the tarball holds the same files as from the repo.
# shellcheck disable=SC2086
npm ci --no-audit --no-fund ${PUSHUP_SMOKE_NPM_ARGS:-}
npm test
npm pack --dry-run --ignore-scripts
echo "handover-check OK"
[ "$keep" = 1 ] && echo "copy kept at $tmp"
