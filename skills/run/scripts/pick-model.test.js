// Run: node skills/run/scripts/pick-model.test.js
const assert = require('assert');
const { pickModel, listModels } = require('./pick-model');

const lv = (...e) => e.map((effort) => ({ effort, description: '' }));
const cache = { models: [
  { slug: 'gpt-6.3-astra', display_name: 'GPT-6.3-Astra', visibility: 'list', supported_reasoning_levels: lv('low', 'medium', 'high') },
  { slug: 'gpt-6.2-sol', display_name: 'GPT-6.2-Sol', visibility: 'list', supported_reasoning_levels: lv('low', 'medium', 'high', 'xhigh') },
  { slug: 'gpt-6.1-sol', visibility: 'list', supported_reasoning_levels: lv('low', 'medium') },
  { slug: 'gpt-6.10-luna', visibility: 'list', supported_reasoning_levels: lv('low', 'medium') },
  { slug: 'gpt-6.9-luna', visibility: 'list', supported_reasoning_levels: lv('low', 'medium') },
  { slug: 'gpt-6.1-terra', visibility: 'list', supported_reasoning_levels: lv('medium') },
  { slug: 'gpt-7-sol', visibility: 'hide', supported_reasoning_levels: lv('medium') },
  { slug: 'gpt-reserve', visibility: 'hide', supported_reasoning_levels: lv('medium') },
  { slug: 'codex-auto-review', visibility: 'hide', supported_reasoning_levels: lv('medium') },
] };

// Default: newest LISTED sol at medium (a hidden gpt-7-sol is not offered).
assert.deepStrictEqual(pickModel('', '', cache), { model: 'gpt-6.2-sol', effort: 'medium' });
// Family names pick the newest version; numbers compare as numbers (6.10 > 6.9).
assert.deepStrictEqual(pickModel('luna', 'low', cache), { model: 'gpt-6.10-luna', effort: 'low' });
assert.deepStrictEqual(pickModel('Astra', 'high', cache), { model: 'gpt-6.3-astra', effort: 'high' });
// An exact slug pins it, even a hidden one.
assert.deepStrictEqual(pickModel('gpt-6.1-sol', '', cache), { model: 'gpt-6.1-sol', effort: 'medium' });
assert.deepStrictEqual(pickModel('gpt-7-sol', '', cache), { model: 'gpt-7-sol', effort: 'medium' });
// Effort the model lacks: error naming what it has.
assert.match(pickModel('terra', 'high', cache).error, /gpt-6\.1-terra has no high effort \(it has: medium\)/);
// Unknown family: error listing families.
assert.match(pickModel('nova', '', cache).error, /no model matches "nova".*sol/s);
// No cache: default and families still produce an answer the CLI can reject.
assert.deepStrictEqual(pickModel('', '', { models: [] }), { error: 'no gpt-*-sol in ~/.codex/models_cache.json; run `codex` once to refresh it, or pass a model' });
assert.deepStrictEqual(pickModel('gpt-6.2-sol', 'high', { models: [] }), { model: 'gpt-6.2-sol', effort: 'high' });

const lines = listModels(cache);
assert.ok(lines.includes('sol    gpt-6.2-sol  [low, medium, high, xhigh]  (older: gpt-6.1-sol)'), lines.join('\n'));
assert.ok(lines.includes('luna   gpt-6.10-luna  [low, medium]  (older: gpt-6.9-luna)'), lines.join('\n'));
assert.ok(!lines.some((l) => /reserve|auto-review|gpt-7/.test(l)), lines.join('\n'));
console.log('pick-model: all passed');
