/* own.js: what THIS player takes out of chests and puts back, from their own game.
   A player's own game knows it for certain: every move is a request it sends (seen live on
   seen on a real PC, 20 Dec 2026). That is why a party where everybody runs the program needs no guessing.

   Everything stays on this PC. report() gives only the moves in chests the host counts, which
   it knows by a tag: somebody's own bank never leaves their computer. */
'use strict';
const crypto = require('crypto');
const { ChestReader } = require('./chest-scan');
const tagOf = (room, guid) => crypto.createHash('sha256').update(room + ':' + guid).digest('hex').slice(0, 20);
const KEEP = 3 * 3600e3;

class Own {
  constructor({ items, now = Date.now }) { this.items = items; this.now = now; this.reader = new ChestReader(); this.reader.now = now; this.log = []; this.opened = new Map(); this.since = now(); this.seq = 0; this.session = crypto.randomBytes(6).toString('hex'); this.putAll = null; }
  zone() { this.reader.zone(); this.putAll = null; }
  /* the game was not heard for a while: from now on it is known again, and the host is told since when */
  missed() { this.zone(); this.since = this.now(); }
  /* over a restart: what was taken before it is still known */
  keep() { return { log: this.log, seq: this.seq, session: this.session, opened: [...this.opened] }; }
  back(k) { if (!k) return; const old = this.now() - KEEP; this.log = (k.log || []).filter(x => x.ts > old); this.seq = k.seq || 0; this.session = k.session || this.session; this.opened = new Map(k.opened || []); }
  add(c, index, n) {
    const id = (this.items.get(index) || {}).id || 'UNKNOWN_' + index; if (!c || !n) return;
    this.log.push({ i: this.session + this.seq++, c, id, n, ts: this.now() }); while (this.log.length && this.now() - this.log[0].ts > KEEP) this.log.shift();
  }
  count(key) { const o = {}; this.reader.content(key, x => x.slots.forEach(s => { o[s.index] = (o[s.index] || 0) + s.n; })); return o; }
  request(op, p) {
    if (op === 37 && p) { const to = this.reader.alias.get(require('./chest-scan').guid(p[0])); this.putAll = to && this.reader.open.has(to) ? { to, had: this.count(to), ts: this.now() } : null; }
    const m = this.reader.request(op, p); if (m) m.list.forEach(x => this.add(m.from, x.index, x.n));
  }
  event(code, p) {
    this.settle();
    const d = this.reader.change(code, p), c = this.reader.event(code, p);
    if (d && d.into && d.mine && d.item) this.add(d.into, d.item.index, -d.item.n);
    if (!c) return; this.opened.set(c.guid, this.now());
    if (c.mine) c.mine.list.forEach(x => this.add(c.mine.from, x.index, x.n));
    const all = this.putAll;   // everything put back in one press: what the chest has more of now
    if (all && all.to === c.guid && this.now() - all.ts < 10000) { this.putAll = null; const has = this.count(c.guid); for (const i in has) { const n = has[i] - (all.had[i] || 0); if (n > 0) this.add(c.guid, Number(i), -n); } }
  }
  settle() { for (const d of this.reader.settle()) if (d.into && d.mine) this.add(d.into, d.item.index, -d.item.n); }
  /* ages instead of times: clocks on two PCs are never quite the same */
  report(room, tags) {
    this.settle(); const ok = new Set(tags || []), t = this.now(), tag = new Map(), of = g => { if (!tag.has(g)) tag.set(g, tagOf(room, g)); return tag.get(g); };
    return { log: this.log.map(x => ({ i: x.i, c: of(x.c), id: x.id, n: x.n, age: t - x.ts })).filter(x => ok.has(x.c)).slice(-1500), age: t - this.since, opened: [...this.opened.keys()].map(of).filter(x => ok.has(x)) };
  }
}
module.exports = { Own, tagOf };
