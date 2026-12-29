'use strict';
// BL181: every onnxruntime session PushUP creates turns thread spinning off (`session.intra_op.allow_spinning` = '0').
// With spinning on, a Windows process that ran one inference on a multi-thread pool can hang forever at exit when the
// CPU is busy (2026-12-29: 26 of 32 one-call children; 0 of 64 with spinning off; inference time unchanged). The flag
// rides on `_sessionOptions`, which every session (CPU, GPU, bench scripts) goes through, so one check covers them all.
const test = require('node:test');
const assert = require('node:assert');
const { _sessionOptions } = require('../src');

test('every session turns intra-op thread spinning off', () => {
  for (const providers of [['cpu'], ['dml'], ['dml', 'cpu']]) {
    const opts = _sessionOptions(providers);
    assert.deepStrictEqual(opts.executionProviders, providers);
    assert.strictEqual(opts.extra.session.intra_op.allow_spinning, '0', `allow_spinning is not '0' for ${providers}`);
  }
});

test('the other session options are unchanged', () => {
  const opts = _sessionOptions(['cpu']);
  assert.strictEqual(opts.graphOptimizationLevel, 'all');
  assert.strictEqual(opts.executionMode, 'sequential');
  assert.ok(Number.isInteger(opts.intraOpNumThreads) && opts.intraOpNumThreads >= 1);
  assert.deepStrictEqual(Object.keys(opts).sort(), ['executionMode', 'executionProviders', 'extra', 'graphOptimizationLevel', 'intraOpNumThreads']);
});
