// Run: node --test   (uses a stub `codex`; no real job is started)
const test = require('node:test');
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');

const GIT_BASH = 'C:/Program Files/Git/bin/bash.exe';
const BASH = process.platform === 'win32' && fs.existsSync(GIT_BASH) ? GIT_BASH : 'bash';
const fwd = (p) => p.replace(/\\/g, '/');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'cy-run-'));
test.after(() => fs.rmSync(tmp, { recursive: true, force: true }));

// Puts the stub first on PATH inside bash and refuses to go on unless it is the one found.
const WRAP = 'd="$(cygpath -u "$1" 2>/dev/null || echo "$1")"; PATH="$d:$PATH"; shift; '
  + '[ "$(command -v codex)" = "$d/codex" ] || exit 99; codex_job="test job" bash "$@"';

function run(exitCode) {
  const bin = fs.mkdtempSync(path.join(tmp, 'bin-'));
  fs.writeFileSync(path.join(bin, 'codex'), `#!/bin/bash\necho stub-output\nexit ${exitCode}\n`, { mode: 0o755 });
  const prompt = path.join(bin, 'p.md');
  fs.writeFileSync(prompt, 'hi');
  const cache = path.join(bin, 'models_cache.json');
  fs.writeFileSync(cache, JSON.stringify({ models: [{ slug: 'gpt-1-sol', supported_reasoning_levels: [{ effort: 'medium' }] }] }));
  return spawnSync(BASH, ['-c', WRAP, '_', fwd(bin), fwd(path.join(__dirname, 'run.sh')), fwd(prompt), fwd(path.join(bin, 'j.log'))],
    { encoding: 'utf8', env: { ...process.env, CODEX_MODELS_CACHE: cache } });
}

test('run.sh exits with the exit code of codex and still prints the log tail', () => {
  const r = run(7);
  assert.strictEqual(r.status, 7, r.stdout + r.stderr);
  assert.match(r.stdout, /exit=7/);
  assert.match(r.stdout, /stub-output/);
});
test('run.sh exits 0 when codex succeeds', () => {
  const r = run(0);
  assert.strictEqual(r.status, 0, r.stdout + r.stderr);
});
