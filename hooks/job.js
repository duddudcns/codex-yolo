// Shared test: is this Bash command an actual Codex job (not an echo, grep or cat that only mentions it)?
// A job is the plugin's run.sh started with bash, or `codex [global flags] exec`.

function closingParen(src, open) {
  let depth = 0;
  for (let i = open; i < src.length; i++) {
    if (src[i] === '(') depth++;
    else if (src[i] === ')' && --depth === 0) return i;
  }
  return src.length;
}

// Collects the commands of each unescaped $(...) in text that the shell expands.
function substitutions(text, found) {
  for (let i = 0; i < text.length; i++) {
    if (text[i] === '\\') i++;
    else if (text[i] === '$' && text[i + 1] === '(') {
      const end = closingParen(text, i + 1);
      found.push(text.slice(i + 2, end));
      i = end;
    }
  }
}

// From the line end at `i`, the position after the here-document bodies. An unquoted delimiter lets the body expand.
function skipHeredocs(src, i, heredocs, nested) {
  for (const { end, expands } of heredocs) {
    const start = i + 1;
    let stop = src.length;
    for (let nl; i + 1 < src.length; i = nl) {
      nl = src.indexOf('\n', i + 1);
      if (nl < 0) nl = src.length;
      if (src.slice(i + 1, nl).trim() === end) { stop = i + 1; i = nl; break; }
    }
    if (expands) substitutions(src.slice(start, stop), nested);
  }
  return i;
}

// Words of each simple command. Quotes are honoured, comments and here-document bodies are skipped.
// Backslashes are kept (Windows paths); they only escape quotes, blanks, separators and line ends.
function commands(src) {
  const out = [[]];
  const heredocs = [];
  const nested = []; // $(...) inside double quotes still runs
  let word = null;
  let quote = '';
  const endWord = () => { if (word !== null) out[out.length - 1].push(word); word = null; };
  const endCommand = () => { endWord(); out.push([]); };
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (quote) {
      if (c === quote) quote = '';
      else if (quote === '"' && c === '$' && src[i + 1] === '(') {
        const end = closingParen(src, i + 1);
        nested.push(src.slice(i + 2, end));
        word += src.slice(i, end + 1);
        i = end;
      }
      else if (c === '\\' && quote === '"' && /["$\\`]/.test(src[i + 1] || '')) word += src[++i];
      else word += c;
    } else if (c === '"' || c === "'") {
      quote = c;
      word = word || '';
    } else if (c === '\\' && src[i + 1] === '\n') {
      i++;
    } else if (c === '\\' && /["' ;&|()]/.test(src[i + 1] || '')) {
      word = (word || '') + src[++i];
    } else if (c === '<' && src[i + 1] === '<' && src[i + 2] !== '<' && src[i - 1] !== '<') {
      // The whole delimiter word; a leading digit is left alone, it is a shift such as 1<<2.
      const m = /^<<-?[ \t]*(?:(["'])(.*?)\1|(\\?)([A-Za-z_][^\s;&|()<>'"]*))/.exec(src.slice(i, i + 200));
      if (!m) { word = (word || '') + c; continue; }
      endWord();
      heredocs.push({ end: m[2] || m[4], expands: !m[1] && !m[3] });
      i += m[0].length - 1;
    } else if (c === '#' && word === null) {
      while (i + 1 < src.length && src[i + 1] !== '\n') i++;
    } else if (c === '\n') {
      endCommand();
      i = skipHeredocs(src, i, heredocs.splice(0), nested);
    } else if (/[;&|()]/.test(c) && !(c === '&' && /[<>]/.test(src[i - 1] || ''))) {
      endCommand();
    } else if (/\s/.test(c)) {
      endWord();
    } else {
      word = (word || '') + c;
    }
  }
  endWord();
  return out.concat(...nested.map(commands));
}

const ASSIGNMENT = /^[A-Za-z_]\w*\+?=/;
const WRAPPERS = new Set(['timeout', 'nohup', 'time', 'env', 'command', 'exec', 'then', 'do', 'else', '{', '!',
  'if', 'elif', 'while', 'until']);
const REDIRECT = /^\d*(>>|>\||>&|<&|<>|>|<)(.*)$/;
const baseName = (w) => w.split(/[\\/]/).pop().toLowerCase().replace(/\.(exe|cmd)$/, '');

// Drops leading VAR=value assignments and wrapper words (with a wrapper's flags and duration).
function program(words) {
  let i = 0;
  let wrapped = false;
  for (; i < words.length; i++) {
    const w = words[i];
    if (ASSIGNMENT.test(w)) continue;
    const redirect = REDIRECT.exec(w);
    if (redirect) {
      if (!redirect[2]) i++; // the target is the next word
      continue;
    }
    if (WRAPPERS.has(baseName(w))) { wrapped = true; continue; }
    if (wrapped && (/^-/.test(w) || /^\d+(\.\d+)?[smhd]?$/.test(w))) continue;
    break;
  }
  return words.slice(i);
}

function runsScript(words, script) {
  if (!words.length || baseName(words[0]) !== 'bash') return false;
  let i = 1;
  for (; i < words.length && words[i].startsWith('-'); i++)
    if (/^-[a-z]*[nc]/.test(words[i])) return false; // syntax check, or an inline string
  return i < words.length && script.test(words[i]);
}

// Global flags of codex that take their value as the next word.
const VALUE_FLAGS = new Set(['-c', '--config', '-m', '--model', '-s', '--sandbox', '-C', '--cd', '-p', '--profile',
  '-a', '--ask-for-approval', '-i', '--image', '--enable', '--disable', '--add-dir', '--local-provider']);

function isCodexExec(words) {
  if (!words.length || baseName(words[0]) !== 'codex') return false;
  let i = 1;
  while (i < words.length && words[i].startsWith('-')) i += VALUE_FLAGS.has(words[i]) ? 2 : 1;
  return words[i] === 'exec';
}

// The command string of `bash -c "..."`, or ''.
function inlineScript(words) {
  if (!words.length || baseName(words[0]) !== 'bash') return '';
  const flag = words.findIndex((w) => /^-[a-z]*c$/.test(w));
  return flag > 0 ? words[flag + 1] || '' : '';
}

function isCodexJob(cmd) {
  if (!cmd) return false;
  return commands(String(cmd)).map(program)
    .some((w) => runsScript(w, /codex-yolo.*[\\/]run\.sh$/) || isCodexExec(w) || isCodexJob(inlineScript(w)));
}

module.exports = { isCodexJob };
