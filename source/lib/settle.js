/* Settling up: who pays whom. Same rules as on the stream it came from. */
'use strict';
const window = { lootCore: require('./loot-core') };
(function () {
  var SMALL = 1000;   // prices are estimates: less than this is not worth a trade

  /* → { rest, ask, loose, unpriced, rows: [{ key, name, due, got, diff }], pay: [{ id, from, to, n, done }] } */
  function settle(run) {
    var L = window.lootCore, s = run && run.split; if (!s || !run.taking) return null;
    var price = run.prices || {}, rows = {}, o = { rest: 0, loose: 0, unpriced: 0, pay: [] }, taken = 0, out = 0, m = run.members || {};
    function row(k, name) { return rows[k] || (rows[k] = { key: k, name: name, due: 0, got: 0 }); }
    Object.keys(s.people || {}).forEach(function (k) { row(k, s.people[k].name); });
    Object.keys(run.takes || {}).forEach(function (x) {
      var t = run.takes[x]; if (!t) return; var n = Number(t.n) || 1, v = (Number(price[t.id]) || 0) * n; taken += v; if (!v) o.unpriced += n;
      if (!t.by) { if (run.lost || t.lost) out += v; else o.loose += v; return; }   // lost: nobody knows who took it, so nobody shares it
      var k = L.key(t.by); row(k, (m[k] && m[k].name) || t.by).got += v;   // also somebody without a share, or who has left
    });
    o.rest = Math.max(0, s.total - taken); if (o.rest < SMALL) o.rest = 0;
    var keeper = o.rest && run.rest && run.rest !== '-' && (rows[run.rest] || (m[run.rest] && m[run.rest].status === 'in')) ? run.rest : '';
    o.ask = !!o.rest && !keeper && run.rest !== '-'; o.keeper = keeper || (o.rest && run.rest === '-' ? '-' : '');
    if (keeper) row(keeper, (m[keeper] || {}).name || keeper).got += o.rest;
    var ks = Object.keys(s.people || {}), sum = L.split(s.total - out - (o.keeper === '-' ? o.rest : 0), ks, s.pct);
    ks.forEach(function (k) { rows[k].due += sum.share; });
    if (sum.fee && run.host && run.host.name) row(L.key(run.host.name), run.host.name).due += sum.fee;
    o.share = sum.share; o.rows = Object.keys(rows).map(function (k) { var r = rows[k]; r.diff = r.got - r.due; return r; }).sort(function (a, b) { return b.diff - a.diff || (a.name < b.name ? -1 : 1); });
    /* WHAT WAS PAID IS PAID. After a correction only the difference is left, also when it goes the other way. Until version 29
       the whole new amount was asked for once more */
    var paid = run.settled || {}; Object.keys(paid).forEach(function (id) {
      var i = id.indexOf('>'), a = id.slice(0, i), b = id.slice(i + 1), n = Number(paid[id]) || 0, who = function (k) { return row(k, (m[k] && m[k].name) || k); }; if (i < 1 || n <= 0) return;
      who(a); who(b); o.pay.push({ id: id, from: rows[a].name, fromKey: a, to: rows[b].name, n: n, done: true }); rows[a].diff = (rows[a].diff || 0) - n; rows[b].diff = (rows[b].diff || 0) + n;
    });
    if (o.pay.length) o.rows = Object.keys(rows).map(function (k) { return rows[k]; }).sort(function (a, b) { return b.diff - a.diff || (a.name < b.name ? -1 : 1); });
    if (o.ask || o.loose) return o;   // not before everything belongs to somebody
    var from = o.rows.filter(function (r) { return r.diff > 0; }).map(function (r) { return { r: r, n: r.diff }; }), to = o.rows.filter(function (r) { return r.diff < 0; }).reverse().map(function (r) { return { r: r, n: -r.diff }; });
    /* the one who owes most pays the one who is owed most: few trades */
    while (from.length && to.length) {
      var a = from[0], b = to[0], n = Math.min(a.n, b.n), id = a.r.key + '>' + b.r.key + (paid[a.r.key + '>' + b.r.key] ? '+' : '');
      if (n >= SMALL) o.pay.push({ id: id, from: a.r.name, fromKey: a.r.key, to: b.r.name, n: n, done: false });
      a.n -= n; b.n -= n; if (!a.n) from.shift(); if (!b.n) to.shift();
      from.sort(function (x, y) { return y.n - x.n; }); to.sort(function (x, y) { return y.n - x.n; });
    }
    return o;
  }
  /* one line for party chat: exact silver, since that is what people trade */
  function line(o) { return o.pay.length ? 'Loot split: ' + o.pay.map(function (p) { return p.from + ' pays ' + p.to + ' ' + p.n.toLocaleString('en-US'); }).join(', ') : 'Loot split: nobody owes anything'; }
  window.lootSettle = { settle: settle, line: line };
})();

module.exports = window.lootSettle;
