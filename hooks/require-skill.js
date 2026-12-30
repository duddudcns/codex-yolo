// A Codex job may only start after the skills that hold its rules were loaded in this session: the plugin's
// `codex-yolo:run` skill always, plus a project `codex-yolo` skill when the project has one (it carries the lane and
// safety rules the prompt must paste, since --yolo has no sandbox).
const fs = require('fs');
const path = require('path');
const { isCodexJob } = require('./job');

const RUN_SKILL = 'codex-yolo:run';
const PROJECT_SKILL = 'codex-yolo';

function readAt(fd, position, length) {
  const buf = Buffer.alloc(length);
  for (let done = 0, n; done < length; done += n) {
    n = fs.readSync(fd, buf, done, length - done, position + done);
    if (n <= 0) throw new Error('transcript shrank while being read');
  }
  return buf;
}

// Lines from the last to the first, as Buffers. A long session's transcript passes Node's string limit (~512 MB),
// and everything before the last compaction is irrelevant, so it is read in pieces from the end.
function* linesBackward(file, chunkBytes) {
  const fd = fs.openSync(file, 'r');
  try {
    let tail = []; // pieces of the line whose start is not read yet
    for (let pos = fs.fstatSync(fd).size; pos > 0;) {
      const length = Math.min(chunkBytes, pos);
      pos -= length;
      const buf = readAt(fd, pos, length);
      let end = length;
      for (let nl; end > 0 && (nl = buf.lastIndexOf(10, end - 1)) >= 0; end = nl) {
        yield Buffer.concat([buf.subarray(nl + 1, end), ...tail]);
        tail = [];
      }
      if (end > 0) tail.unshift(buf.subarray(0, end));
    }
    if (tail.length) yield Buffer.concat(tail);
  } finally {
    fs.closeSync(fd);
  }
}

function contentParts(line) {
  try {
    const content = JSON.parse(line.toString('utf8')).message.content;
    return Array.isArray(content) ? content : [];
  } catch (e) {
    if (e instanceof SyntaxError || e instanceof TypeError) return [];
    throw e;
  }
}

// Skills loaded since the last compaction (which drops their text from context), or null when the transcript
// cannot be read. A call whose result is an error does not count; a call with no result yet does.
function loadedSkills(transcriptPath, chunkBytes = 8 * 1024 * 1024) {
  const found = [];
  const failed = new Set();
  try {
    for (const line of linesBackward(transcriptPath, chunkBytes)) {
      if (line.includes('"compact_boundary"')) break;
      if (!line.includes('"Skill"') && !line.includes('"is_error":true')) continue;
      // Newest first, so a result is always seen before its call.
      for (const part of contentParts(line).reverse()) {
        if (!part) continue;
        if (part.type === 'tool_result' && part.is_error === true) failed.add(part.tool_use_id);
        if (part.type === 'tool_use' && part.name === 'Skill' && part.input && part.input.skill && !failed.has(part.id))
          found.push(String(part.input.skill).replace(/^\//, ''));
      }
    }
  } catch {
    return null;
  }
  return new Set(found.reverse());
}

function projectHasSkill(cwd) {
  let dir = cwd;
  for (let i = 0; dir && i < 30; i++) {
    if (fs.existsSync(path.join(dir, '.claude', 'skills', PROJECT_SKILL, 'SKILL.md'))) return true;
    const up = path.dirname(dir);
    if (up === dir) break;
    dir = up;
  }
  return false;
}

function denyReason(input) {
  const loaded = loadedSkills(input.transcript_path || '');
  if (!loaded) {
    return `codex-yolo: could not read the session transcript (${input.transcript_path || 'no path given'}), `
      + 'so it cannot be checked that the skill was loaded. Loading the skill again will not help; report this to the user.';
  }
  const missing = [];
  if (!loaded.has(RUN_SKILL)) missing.push(RUN_SKILL);
  if (projectHasSkill(input.cwd || process.cwd()) && !loaded.has(PROJECT_SKILL)) missing.push(PROJECT_SKILL);
  if (!missing.length) return '';
  return `codex-yolo: load the skill(s) ${missing.join(', ')} with the Skill tool first, `
    + 'then rewrite the prompt with their rules (lane, safety, report language) before starting the job.';
}

module.exports = { isCodexJob, loadedSkills, projectHasSkill, denyReason };

if (require.main === module) {
  let raw = '';
  process.stdin.on('data', (c) => (raw += c));
  process.stdin.on('end', () => {
    let input;
    try { input = JSON.parse(raw); } catch { return; }
    if (!isCodexJob(String((input.tool_input || {}).command || ''))) return;
    const reason = denyReason(input);
    if (!reason) return;
    process.stdout.write(JSON.stringify({
      hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision: 'deny', permissionDecisionReason: reason },
    }));
  });
}
