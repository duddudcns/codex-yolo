// Run: node --test
const test = require('node:test');
const assert = require('assert');
const path = require('path');
const { execFileSync } = require('child_process');

function reason(command, background) {
  const out = execFileSync('node', [path.join(__dirname, 'require-background.js')], {
    input: JSON.stringify({ tool_input: { command, run_in_background: background } }),
  }).toString();
  return out ? JSON.parse(out).hookSpecificOutput.permissionDecisionReason : '';
}

test('a foreground job is denied', () => {
  assert.match(reason('A=1 codex exec hi', false), /must run in the background/);
});
test('a mention is not a job', () => {
  assert.strictEqual(reason('echo "codex exec"', false), '');
});
test('a background job must open with its job name', () => {
  assert.match(reason('bash "/p/codex-yolo/run.sh" p l', true), /job name/);
  assert.strictEqual(reason('codex_job="review x" bash "/p/codex-yolo/run.sh" p l', true), '');
});
