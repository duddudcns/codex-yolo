// Run: node --test
const test = require('node:test');
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');
const { loadedSkills } = require('./require-skill');

const HOOK = path.join(__dirname, 'require-skill.js');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'cy-tr-'));
test.after(() => fs.rmSync(tmp, { recursive: true, force: true }));

const compact = JSON.stringify({ type: 'system', subtype: 'compact_boundary' });
const call = (skill, id) => JSON.stringify({ type: 'assistant', message: { content: [{ type: 'tool_use', id, name: 'Skill', input: { skill } }] } });
const result = (id, isError) => JSON.stringify({ type: 'user', message: { content: [{ type: 'tool_result', tool_use_id: id, content: 'x', is_error: isError }] } });
const korean = JSON.stringify({ type: 'user', message: { content: '\uD55C\uAE00 \uB300\uD654' } });
function write(name, lines) {
  const file = path.join(tmp, name);
  fs.writeFileSync(file, lines.join('\n'));
  return file;
}

test('a Skill call that failed does not count', () => {
  const file = write('err.jsonl', [call('codex-yolo:run', 't1'), result('t1', true), '']);
  assert.deepStrictEqual([...loadedSkills(file)], []);
});
test('a Skill call that succeeded or has no result yet counts', () => {
  const file = write('ok.jsonl', [call('a', 't1'), result('t1', false), call('b', 't2'), '']);
  assert.deepStrictEqual([...loadedSkills(file)], ['a', 'b']);
});
test('reading in pieces gives the same answer wherever a piece ends', () => {
  const file = write('pieces.jsonl', [call('old:skill'), compact, korean, call('codex-yolo:run', 't1'), korean, call('\uD55C\uAE00', 't2')]);
  for (const size of [1, 2, 3, 7, 64, 1 << 20])
    assert.deepStrictEqual([...loadedSkills(file, size)], ['codex-yolo:run', '\uD55C\uAE00'], `piece size ${size}`);
});
test('an unreadable transcript is reported as unreadable', () => {
  assert.strictEqual(loadedSkills(path.join(tmp, 'missing.jsonl')), null);
  const out = execFileSync('node', [HOOK], {
    input: JSON.stringify({ transcript_path: path.join(tmp, 'missing.jsonl'), cwd: tmp, tool_input: { command: 'codex exec hi' } }),
  }).toString();
  assert.match(JSON.parse(out).hookSpecificOutput.permissionDecisionReason, /could not read the session transcript/);
});
test('a transcript over the Node string limit is still read', () => {
  const big = write('big.jsonl', [compact, call('codex-yolo:run', 't1'), '']);
  try {
    const fd = fs.openSync(big, 'r+');
    const start = fs.fstatSync(fd).size;
    const LINE = 200 * 1024 * 1024;
    for (const n of [1, 2, 3]) fs.writeSync(fd, '\n', start + n * LINE);
    fs.closeSync(fd);
    assert.ok(fs.statSync(big).size > 0x1fffffe8);
    assert.deepStrictEqual([...loadedSkills(big)], ['codex-yolo:run']);
  } finally {
    fs.rmSync(big);
  }
});
