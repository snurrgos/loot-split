/* loot-core.js — the rules for a loot run, shared by the page (84-lootsplit.js),
   bridge.js and the tests. Pure: no database, no DOM. The network is only touched
   through the fetch function handed to prices().

   A RUN lives at stream/party/run (stream/party is already public, so the overlay
   can read it without new database rules):
     state    { id, active, startedAt, endedAt, show }
     members  { key: { name, status: 'in'|'ask'|'out', share: bool, ready: time or absent } }
     picks    { key: { by, id, name, n, ts } }   written by bridge.js
     prices   { itemId: silver each }            written by bridge.js
     taking   scan id, while people take their loot out of the scanned chests
     takes    { key: { by, id, name, n, ts } }   then shown instead of picks; by '' = not known yet
     host     { name, guest: bool, pct }   guest: the host splits for a group they are not in; pct: the cut when the group uses somebody's island
     turn     { key, name, at } whose turn it is to take loot, { done: true } when everyone has had theirs, absent = all at once
     noTurns  true when the host chose all at once
     split    { total, share, rest, people: { key: { name, paid } }, at, and with a cut: fee, pct }
   Nothing about chests goes there. Which chests hold party loot, and what was in
   them when the run began, is at stream/bankRegister (private). */
(function (root, make) {
  if (typeof module === 'object' && module.exports) module.exports = make(); else root.lootCore = make();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  var RUN = 'stream/party/run', PAGE = 'stream/party/lootPage/active', CHEERS = 'stream/party/cheers', PRIVATE = 'stream/bankRegister';
  var MARKETS = 'Lymhurst,Bridgewatch,Martlock,Thetford,Fort Sterling,Caerleon,Brecilien';

  function key(name) { return String(name).trim().toLowerCase().replace(/[.$#[\]\/\x00-\x1f\x7f]/g, '_'); }
  function isTrash(id) { return /(^|_)TRASH(_|$)/.test(String(id)); }

  /* Who has received what. Only people confirmed as party count: the game can also
     show pickups by strangers nearby, and those must not reach the stream. */
  function tally(run) {
    run = run || {}; var m = run.members || {}, price = run.prices || {}, rows = {}, o = { rows: [], items: 0, value: 0, unpriced: 0, latest: [], loose: [] };
    Object.keys(m).forEach(function (k) { if (m[k] && m[k].status === 'in') rows[k] = { key: k, name: m[k].name || k, share: m[k].share !== false, items: 0, value: 0, unpriced: 0 }; });
    /* whoever gets the island cut is shown too, also without being in the party */
    var h = run.host, hk = h && h.name && h.pct > 0 && key(h.name);
    if (hk) { rows[hk] = rows[hk] || { key: hk, name: h.name, share: false, items: 0, value: 0, unpriced: 0 }; rows[hk].host = true; }
    var got = (run.taking ? run.takes : run.picks) || {};
    Object.keys(got).forEach(function (pk) {
      var p = got[pk], r = p && rows[key(p.by)];
      if (p && !p.by && run.taking) o.loose.push({ key: pk, by: '', name: p.name, id: p.id, n: Number(p.n) || 1, value: (Number(price[p.id]) || 0) * (Number(p.n) || 1), ts: Number(p.ts) || 0 });   // gone from a chest, nobody named yet
      if (!r) return;
      var n = Number(p.n) || 1, v = Number(price[p.id]) || 0;
      r.items += n; r.value += v * n; if (!v) r.unpriced += n;
      o.latest.push({ key: pk, by: r.name, name: p.name, id: p.id, n: n, value: v * n, ts: Number(p.ts) || 0 });
    });
    o.rows = Object.keys(rows).map(function (k) { return rows[k]; }).sort(function (a, b) { return b.value - a.value || b.items - a.items || (a.name < b.name ? -1 : 1); });
    o.rows.forEach(function (r) { o.items += r.items; o.value += r.value; o.unpriced += r.unpriced; });
    [o.latest, o.loose].forEach(function (l) { l.sort(function (a, b) { return b.ts - a.ts || (a.key < b.key ? 1 : -1); }); });
    return o;
  }

  /* { itemId: amount } over several chests */
  function contents(chests, keys) {
    var o = {}; keys.forEach(function (k) { ((chests[k] && chests[k].items) || []).forEach(function (x) { if (x) o[x.id] = (o[x.id] || 0) + (Number(x.n) || 0); }); }); return o;
  }
  /* What has been added since the run began. Moving things between two party chests
     adds nothing, and taking old things out never makes the pot negative. */
  function added(base, now) {
    var o = []; Object.keys(now).forEach(function (id) { var n = now[id] - ((base && base[id]) || 0); if (n > 0) o.push({ id: id, n: n }); }); return o;
  }
  function worth(list, price) {
    var o = { items: 0, value: 0, unpriced: 0 };
    list.forEach(function (x) { var v = Number(price[x.id]) || 0; o.items += x.n; o.value += v * x.n; if (!v) o.unpriced += x.n; }); return o;
  }
  /* Picked up by the party but not (yet) in a party chest, with who had picked it up. */
  function missing(latest, inChest) {
    var got = {}; latest.forEach(function (p) { var g = got[p.id] || (got[p.id] = { id: p.id, name: p.name, n: 0, by: [] }); g.n += p.n; if (g.by.indexOf(p.by) < 0) g.by.push(p.by); });
    inChest.forEach(function (x) { if (got[x.id]) got[x.id].n -= x.n; });
    return Object.keys(got).map(function (id) { return got[id]; }).filter(function (g) { return g.n > 0; });
  }
  /* pct comes off the top, the rest is shared equally */
  function split(total, people, pct) {
    var t = Math.max(0, Math.floor(Number(total) || 0)), fee = Math.floor(t * Math.min(100, Math.max(0, Number(pct) || 0)) / 100), pot = t - fee, n = people.length, share = n ? Math.floor(pot / n) : 0, o = { total: t, share: share, rest: n ? pot - share * n : pot };
    if (fee) { o.fee = fee; o.pct = Number(pct); } return o;
  }
  /* the split as it is saved; people are rows from tally() */
  function record(total, people, pct, at) {
    var s = split(total, people, pct), ps = {}; people.forEach(function (x) { ps[x.key] = { name: x.name, paid: false }; });
    return { fee: s.fee || null, pct: s.pct || null, total: s.total, share: s.share, rest: s.rest, people: ps, at: at };
  }
  /* Taking turns: those who share, by name. Next is the first one after `after` who is
     not done, round the table, so somebody who skips comes back when the others have had theirs */
  function turns(run) { return tally(run).rows.filter(function (r) { var m = (run.members || {})[r.key]; return r.share && m && m.status === 'in'; }).sort(function (a, b) { return a.key < b.key ? -1 : 1; }); }
  function nextTurn(run, after) {
    var l = turns(run), i = l.map(function (r) { return r.key; }).indexOf(after), n = l.slice(i + 1).concat(l.slice(0, i + 1)).filter(function (r) { return r.key !== after && !run.members[r.key].ready; })[0];
    return n ? { key: n.key, name: n.name } : { done: true };
  }
  function short(n) {
    n = Number(n) || 0;
    return n >= 999500 ? (n / 1e6).toFixed(n >= 99.95e6 ? 0 : 1).replace(/\.0$/, '') + 'M' : n >= 1000 ? Math.round(n / 1000) + 'k' : String(Math.round(n));
  }

  /* The finished split as text: one line for Twitch chat, one to paste into the
     game. Exact silver in the game line, since that is what people trade. */
  function messages(run) {
    var s = run && run.split; if (!s || !s.people) return null;
    var n = Object.keys(s.people).length, full = function (v) { return Number(v || 0).toLocaleString('en-US'); }, party = tally(run).rows.map(function (r) { return r.name + (r.share ? '' : r.host ? ' (island)' : ' (no share)'); }), cut = s.fee ? 'island cut ' + s.pct + '% ' + full(s.fee) : '';
    var names = party.join(', '); if (names.length > 300) names = party.length + ' people';
    return {
      chat: '💰 Loot split: ' + full(s.share) + ' silver per person (' + n + (n === 1 ? ' share' : ' shares') + ') · Total loot ' + full(s.total) + (cut ? ' · ' + cut[0].toUpperCase() + cut.slice(1) : '') + ' · Party: ' + names,
      game: 'Loot split: total ' + full(s.total) + ' silver, ' + (cut ? cut + ', ' : '') + n + (n === 1 ? ' share' : ' shares') + ', ' + full(s.share) + ' each'
    };
  }

  /* PARTY CHAT. The game's chat takes one short line and cuts off the rest: 195 characters still came through (2026-12-22).
     So every message stays under CHAT, and a list that does not fit goes on in the next message, never in the middle of a name. */
  var CHAT = 180;
  function chatList(first, next, items) {
    var out = [], now = first, any = false;
    items.forEach(function (x) { if (any && (now + ', ' + x + '.').length > CHAT) { out.push(now + '.'); now = next; any = false; } now += (any ? ', ' : '') + x; any = true; });
    if (any) out.push(now + '.'); return out;
  }
  /* o: led (a name or ''), total, share, some (only these take turns), names in the order of the turns → [message, …] */
  function turnsChat(o) {
    var full = function (v) { return Number(v || 0).toLocaleString('en-US'); }, head = 'Loot split' + (o.led ? ', led by ' + o.led : '') + ': ' + (o.total ? 'total ' + full(o.total) + ' silver, ' + full(o.share) + ' each. ' : ''), rule = 'Take only on your turn, then type "done".', label = o.some ? 'These take turns: ' : 'We take turns: ';
    var list = o.names.map(function (n, i) { return (i + 1) + '. ' + n; }), one = head + label + list.join(', ') + '. ' + rule;
    return one.length <= CHAT ? [one] : [head + rule].concat(chatList(label, 'Then: ', list));
  }
  function payChat(pay) { return pay.length ? chatList('Loot split: ', 'Also: ', pay.map(function (p) { return p.from + ' pays ' + p.to + ' ' + Number(p.n).toLocaleString('en-US'); })) : ['Loot split: nobody owes anything.']; }

  /* Average market price over the last week it was sold, weighted by how many were
     sold, from the Albion Online Data Project (Europe). Only item ids are sent.
     → { id: silver }; an id nobody has reported sales for is 0. Throws when the
     service is down or says we ask too often, so the caller can try later. */
  function prices(ids, fetcher, region) {
    if (!ids.length) return Promise.resolve({});
    return fetcher('https://' + ({ west: 1, east: 1, europe: 1 }[region] ? region : 'europe') + '.albion-online-data.com/api/v2/stats/history/' + ids.map(encodeURIComponent).join(',') + '?time-scale=24&locations=' + encodeURIComponent(MARKETS)).then(function (rows) {
      if (!Array.isArray(rows)) throw new Error('no prices in the answer');
      return average(ids, rows);
    });
  }
  function average(ids, rows) {
    var o = {}; ids.forEach(function (id) {
      var days = []; rows.forEach(function (r) { if (r.item_id === id) (r.data || []).forEach(function (d) { if (d.item_count > 0 && d.avg_price > 0) days.push({ t: Date.parse(d.timestamp + 'Z'), n: d.item_count, p: d.avg_price }); }); });
      var last = days.reduce(function (a, d) { return Math.max(a, d.t); }, 0), n = 0, sum = 0;
      days.forEach(function (d) { if (d.t > last - 7 * 864e5) { n += d.n; sum += d.n * d.p; } });
      o[id] = n ? Math.round(sum / n) : 0;
    }); return o;
  }
  return { RUN: RUN, PAGE: PAGE, CHEERS: CHEERS, PRIVATE: PRIVATE, key: key, isTrash: isTrash, tally: tally, contents: contents, added: added, worth: worth, missing: missing, split: split, record: record, turns: turns, nextTurn: nextTurn, short: short, messages: messages, CHAT: CHAT, turnsChat: turnsChat, payChat: payChat, prices: prices, average: average };
});
