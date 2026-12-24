/* A made-up game: chests, players, and the messages each player's own game would get. The
   messages have the shapes seen in the real game (lib/chest-scan.js says which). Used by the
   tests and by `npm run demo`, so both go through the same code as a real evening. */
'use strict';
const G = n => { const b = Buffer.alloc(16); b.writeUInt32BE(n >>> 0, 0); b[15] = 7; return b; };
const W = name => require('crypto').createHash('md5').update(String(name).toLowerCase()).digest(), SIX = ['', '', '', '', '', ''];   // a person's id: always the same for the same name
let ids = 1000;
class World {
  constructor(items) { this.items = items; this.chests = {}; this.players = []; }
  chest(no, name, list) { this.chests[no] = { no, name, slots: list.map(([id, n, v]) => ({ index: this.items.index(id), n, v, id })).concat(Array(12).fill(null)) }; }
  player(name) { const p = new Player(this, name); this.players.push(p); return p; }
  seen(no, f) { this.players.forEach(p => { if (p.open.has(no)) f(p); }); }
}
class Player {
  constructor(world, name) { this.w = world; this.name = name; this.open = new Map(); this.bag = []; this.to = []; }
  event(code, p) { this.to.forEach(x => x.event(code, p)); }
  request(op, p) { this.to.forEach(x => x.request(op, p)); }
  zone() { this.open.clear(); this.to.forEach(x => x.zone()); }
  arrive() { this.zone(); const c = Object.values(this.w.chests).filter(x => x.name); this.event(413, { 0: 6, 1: 'x@3007', 2: c.map(x => G(x.no)), 3: c.map(x => x.name) }); }
  /* the party, in the shapes of the real game (lib/party-list.js): the first in the list leads */
  party(names, no = 9) { const n = names.length; this.event(230, { 0: no, 2: 1, 4: W(names[0]), 8: Buffer.concat(names.map(W)), 9: names, 10: Buffer.alloc(n), 11: Buffer.alloc(n), 12: Buffer.alloc(n), 13: Buffer.alloc(n), 14: names.map(() => -1), 15: names.map(() => true), 16: names.map(() => '') }); }
  here(names, no = 9) { this.event(242, { 0: Buffer.concat(names.map(W)), 1: names.length === 1 ? Buffer.from([6]) : names.map((x, i) => i ? 6 : -1), 2: SIX }); this.event(241, { 0: no, 1: SIX }); }
  joins(name, no = 9) { this.event(232, { 0: no, 1: W(name), 2: name, 3: 0, 4: 4, 5: 0, 6: 5, 8: true, 9: 6 }); }
  leaves(name, no = 9) { this.event(234, { 0: no, 1: W(name) }); }
  leads(name, no = 9) { this.event(235, { 0: no, 1: W(name) }); }
  over(no = 9) { this.event(231, { 1: no }); }
  comes(name) { this.event(29, { 0: 40000 + W(name)[0] * 256 + W(name)[1], 1: name, 7: W(name), 9: G(77) }); }
  sees(id, x) { this.event(32, { 0: id, 1: x.index, 2: x.n, 4: x.v * 1e4 }); }
  openChest(no) {
    const c = this.w.chests[no], map = c.slots.map(x => { if (!x) return 0; const id = ids++; this.sees(id, x); return id; });
    this.open.set(no, map); this.event(99, { 0: 78, 1: G(9000 + no), 2: G(no), 3: map.slice() });
  }
  closeChest(no) { if (this.open.delete(no)) this.event(100, { 0: G(9000 + no) }); }
  take(no, slot) {   // the whole stack, into the bag
    const c = this.w.chests[no], x = c.slots[slot]; if (!x) return null;
    this.request(30, { 0: slot, 1: G(9000 + no), 3: 0, 4: G(8000) }); c.slots[slot] = null; this.bag.push(x);
    this.w.seen(no, p => { const m = p.open.get(no), id = m[slot]; m[slot] = 0; p.event(27, { 0: id }); }); return x;
  }
  takeAll(no) {
    const c = this.w.chests[no]; this.request(37, { 0: G(8000), 1: 48, 2: G(9000 + no), 3: 48 });
    c.slots.forEach((x, i) => { if (!x) return; c.slots[i] = null; this.bag.push(x); this.w.seen(no, p => { const m = p.open.get(no), id = m[i]; m[i] = 0; if (p !== this) p.event(27, { 0: id }); }); });
    this.event(28, { 0: c.slots.map(() => 0), 2: G(9000 + no), 3: 48 });
  }
  putBack(no, id) {
    const at = this.bag.findIndex(x => x.id === id), x = this.bag[at], c = this.w.chests[no], slot = c.slots.indexOf(null); if (!x || slot < 0) return;
    this.bag.splice(at, 1); this.request(30, { 0: 0, 1: G(8000), 3: slot, 4: G(9000 + no) }); c.slots[slot] = x;
    this.w.seen(no, p => { const r = ids++; p.sees(r, x); p.open.get(no)[slot] = r; p.event(26, { 0: r, 1: slot, 2: G(9000 + no) }); });
  }
  say(text) { this.w.players.forEach(p => { if (p !== this) p.event(73, { 1: this.name, 2: text }); }); }   // the game does not send your own lines back
}
module.exports = { World, G, W };
