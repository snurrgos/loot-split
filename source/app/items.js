/* Item names, by the number the game uses. Kept in data/, fetched again after a week. */
'use strict';
const fs = require('fs'), path = require('path'), { textOf } = require('../lib/http');
const URL_ = 'https://raw.githubusercontent.com/ao-data/ao-bin-dumps/master/formatted/items.json';
async function loadItems(dir) {
  const f = path.join(dir, 'items.json'); let list = null;
  const age = fs.existsSync(f) ? Date.now() - fs.statSync(f).mtimeMs : Infinity;
  const built = textOf(path.join(__dirname, '..', 'data'), 'items.json');   // the one-file program brings a list along: start with it, refresh behind the scenes
  if (age === Infinity && built) { try { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, built); } catch (e) {} return makeItems(JSON.parse(built)); }
  if (age > 7 * 864e5) try {
    const r = await fetch(URL_, { signal: AbortSignal.timeout(60e3) }); if (!r.ok) throw new Error('answer ' + r.status);
    list = (await r.json()).filter(x => x.UniqueName).map(x => [Number(x.Index), x.UniqueName, (x.LocalizedNames && x.LocalizedNames['EN-US']) || x.UniqueName]);
    if (list.length < 1000) throw new Error('too short'); fs.writeFileSync(f, JSON.stringify(list));
  } catch (e) { list = null; console.warn('Item names not refreshed:', e.message); }
  if (!list && fs.existsSync(f)) list = JSON.parse(fs.readFileSync(f, 'utf8'));
  return makeItems(list || []);
}
function makeItems(list) {
  const by = new Map(list.map(x => [x[0], { id: x[1], name: x[2] }])), names = new Map(list.map(x => [x[1], x[2]])), index = new Map(list.map(x => [x[1], x[0]]));
  return { get: i => by.get(Number(i)), name: id => names.get(id), index: id => index.get(id), size: by.size };
}
module.exports = { loadItems, makeItems };
