// Picks the Codex model and effort for a job from Codex's own model cache, always the newest version of a family.
// usage: node pick-model.js [model] [effort]   -> prints "<slug> <effort>" (exit 2 with a message on error)
//        node pick-model.js --list             -> prints families, newest version and efforts
// model: a family ("sol", "astra", "luna", "terra") or an exact slug ("gpt-6.2-sol"). Default: newest sol, medium.
// Why families: when gpt-6.3-sol ships, "sol" must pick it with no edit here. The cache is ~/.codex/models_cache.json,
// refreshed by the codex CLI; CODEX_MODELS_CACHE overrides the path (tests).
const fs = require('fs');
const os = require('os');
const path = require('path');

const DEFAULT_FAMILY = 'sol';
const DEFAULT_EFFORT = 'medium';
const FAMILY_SLUG = /^gpt-(\d+(?:\.\d+)*)-([a-z][a-z0-9-]*)$/;

const ver = (s) => s.split('.').map(Number);
function cmp(a, b) {
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    const d = (a[i] || 0) - (b[i] || 0);
    if (d) return d;
  }
  return 0;
}
const effortsOf = (m) => (m.supported_reasoning_levels || []).map((l) => l.effort).filter(Boolean);

/** Listed models grouped by family, newest first. Hidden models are internal or retired, so they are not offered. */
function families(cache) {
  const fams = new Map();
  for (const m of cache.models || []) {
    const hit = FAMILY_SLUG.exec((m && m.slug) || '');
    if (!hit || m.visibility === 'hide') continue;
    if (!fams.has(hit[2])) fams.set(hit[2], []);
    fams.get(hit[2]).push({ slug: m.slug, v: ver(hit[1]), efforts: effortsOf(m) });
  }
  for (const list of fams.values()) list.sort((a, b) => cmp(b.v, a.v));
  return fams;
}

function withEffort(entry, effort) {
  const eff = (effort || DEFAULT_EFFORT).toLowerCase();
  if (entry.efforts.length && !entry.efforts.includes(eff))
    return { error: `${entry.slug} has no ${eff} effort (it has: ${entry.efforts.join(', ')})` };
  return { model: entry.slug, effort: eff };
}

function pickModel(model, effort, cache) {
  const query = (model || '').toLowerCase();
  const all = cache.models || [];
  const exact = all.find((m) => m && m.slug === query);
  if (exact) return withEffort({ slug: exact.slug, efforts: effortsOf(exact) }, effort);
  if (query.startsWith('gpt-') || query.includes('codex')) // a slug the cache doesn't know: let codex judge it
    return { model: query, effort: (effort || DEFAULT_EFFORT).toLowerCase() };
  const fams = families(cache);
  const family = query || DEFAULT_FAMILY;
  if (!fams.has(family)) {
    if (!query) return { error: 'no gpt-*-sol in ~/.codex/models_cache.json; run `codex` once to refresh it, or pass a model' };
    return { error: `no model matches "${model}". Families: ${[...fams.keys()].join(', ')}` };
  }
  return withEffort(fams.get(family)[0], effort);
}

function listModels(cache) {
  const lines = [];
  for (const [name, [top, ...older]] of families(cache)) {
    const tail = older.length ? `  (older: ${older.map((o) => o.slug).join(', ')})` : '';
    lines.push(`${name.padEnd(6)} ${top.slug}  [${top.efforts.join(', ') || 'default effort only'}]${tail}`);
  }
  return lines;
}

module.exports = { pickModel, listModels };

if (require.main === module) {
  const file = process.env.CODEX_MODELS_CACHE || path.join(os.homedir(), '.codex', 'models_cache.json');
  let cache = { models: [] };
  try { cache = JSON.parse(fs.readFileSync(file, 'utf8')); } catch { /* no cache yet */ }
  const args = process.argv.slice(2);
  if (args[0] === '--list') {
    const lines = listModels(cache);
    if (!lines.length) { console.error(`no models in ${file}; run \`codex\` once to refresh it`); process.exit(2); }
    console.log(lines.join('\n'));
    return;
  }
  const r = pickModel(args[0] || '', args[1] || '', cache);
  if (r.error) { console.error(r.error); process.exit(2); }
  console.log(`${r.model} ${r.effort}`);
}
