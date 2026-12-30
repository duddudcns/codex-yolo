// Run: node --test
const test = require('node:test');
const assert = require('assert');
const { isCodexJob } = require('./job');

const YES = [
  'codex_job="x-job" bash "/p/codex-yolo/0.4.2/skills/run/scripts/run.sh" p.md p.log',
  'codex exec --yolo hi',
  '"C:/bin/codex.exe" exec hi',
  '"/c/Users/John Doe/AppData/Roaming/npm/codex" exec --yolo "task"',
  'echo ok\ncodex exec hi',
  'echo ok; codex exec hi',
  'codex_job="my-job" codex exec --yolo "task"',
  'CODEX_HOME="C:/Users/John Doe/.codex" codex exec --yolo "task"',
  'codex --yolo exec "task"',
  'codex -m gpt-6.2-sol exec "task"',
  'codex -c model_reasoning_effort="high" exec hi',
  'bash "C:/My Plugins/codex-yolo/run.sh"',
  'codex_job="j" bash "C:/Users/John Doe/.claude/codex-yolo/skills/run/scripts/run.sh" p.md p.log',
  'out="$(codex exec hi)"',
  'bash -lc "cd x && codex exec hi"',
  'timeout 100 bash /p/codex-yolo/run.sh p l',
];
const NO = [
  'echo "codex exec"',
  "echo 'x; codex exec hi'",
  'echo "bash /p/codex-yolo/run.sh"',
  'grep run.sh notes.txt',
  'grep -rn "codex exec" .',
  'cat /p/codex-yolo/skills/run/scripts/run.sh',
  'bash -n /p/codex-yolo/skills/run/scripts/run.sh',
  'codex --version',
  'echo "$(date) codex exec"',
  'codex login',
  'echo hi # ; codex exec',
  "cat > p.md <<'EOF'\ncodex exec hi\nEOF\necho done",
];

const RUN = 'codex_job=x bash /p/codex-yolo/run.sh p l';
YES.push(
  `if ${RUN}; then echo ok; fi`,
  `if false; then :; elif ${RUN}; then :; fi`,
  `while ${RUN}; do break; done`,
  `until ${RUN}; do :; done`,
  `>out ${RUN}`,
  `> out ${RUN}`,
  `2>&1 ${RUN}`,
  `cat <<END-TEXT\nbody\nEND-TEXT\n${RUN}`,
  'cat <<EOF\n$(codex exec hi)\nEOF',
);
NO.push(
  'echo "\\$(codex exec hi)"',
  'cat <<EOF\n\\$(codex exec hi)\nEOF',
  "cat <<'EOF'\n$(codex exec hi)\nEOF",
);

test('job commands are detected', () => {
  for (const c of YES) assert.ok(isCodexJob(c), c);
});
test('mentions are not jobs', () => {
  for (const c of NO) assert.ok(!isCodexJob(c), c);
});
