'use strict';
/* ONE DOOR TO THE PRICE SERVICE (2026-12-22).
   albion-online-data.com answers this home address ONE question per 5 minutes, for
   prices, price history and gold together (measured: ratelimit-limit 1, the reset on
   the clock's 5-minute marks). The bottom bar, the ticker, the side panels, the control
   page and the bridge each asked on their own, so nearly every answer was "too often",
   and a loot split could wait for minutes. Now only the bridge asks, through here:
     ask(url)   the answer, or it throws an error with `until` = when to try again
     cached(url) the same, but an answer is kept for half an hour
   The service sends no limit on a good answer, so after one the door is closed until
   the next 5-minute mark. */
const WINDOW = 300e3, KEEP = 30 * 60e3;
const ALLOWED = /^https:\/\/(europe|west|east)\.albion-online-data\.com\/api\/v2\/stats\/(prices|history|gold)[/.?]/;
function createGate({ request, now = Date.now }) {
  let closed = 0, last = Promise.resolve(); const kept = new Map();
  const wait = until => Object.assign(new Error('price service: asked already, free again ' + new Date(until).toISOString().slice(11, 19) + ' UTC'), { until });
  async function once(url) {
    if (now() < closed) throw wait(closed);
    const r = await request(url, { timeout: 10000 }), h = r.headers || {}, t = now(), reset = 1000 * Number(h['ratelimit-reset']) || 0;
    const mark = reset > t ? reset : Math.ceil((t + 1) / WINDOW) * WINDOW;
    if (r.status === 429) { closed = mark + 1500; throw wait(closed); }
    if (!(Number(h['ratelimit-remaining']) > 0)) closed = mark + 1500;
    if (r.status !== 200) throw new Error('price service answered ' + r.status);
    return r.body;
  }
  // one at a time, so two questions in the same second do not both go out
  function ask(url) { const p = last.then(() => once(url)); last = p.catch(() => {}); return p; }
  async function cached(url) {
    if (!ALLOWED.test(url)) throw new Error('not a price address');
    const c = kept.get(url); if (c && now() - c.at < KEEP) return c.body;
    const body = await ask(url);
    kept.set(url, { at: now(), body }); if (kept.size > 100) kept.delete(kept.keys().next().value);
    return body;
  }
  return { ask, cached, until: () => (now() < closed ? closed : 0) };
}
/* the ticker's list: { 'T4_BAG_Caerleon': 1234 }, only what somebody sells */
function marketUrl(items) {
  const u = k => [...new Set(items.map(i => i[k]))].map(encodeURIComponent).join(',');
  return 'https://europe.albion-online-data.com/api/v2/stats/prices/' + u('id') + '.json?locations=' + u('city') + '&qualities=1';
}
function marketPrices(rows, before) {
  const out = { ...(before || {}) };
  for (const r of Array.isArray(rows) ? rows : []) if (r && r.item_id && r.sell_price_min > 0) out[r.item_id + '_' + r.city] = r.sell_price_min;
  return out;
}
module.exports = { createGate, marketUrl, marketPrices, ALLOWED };
