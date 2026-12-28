/* chest-scan.js — reads what is in a chest from the game's own messages, the moment
   it is opened. Used by bridge.js; pure, so the tests can run it.

   How the game says it (checked against the Statistics Analysis Tool's source,
   2026-12-20): every item arrives as a "new item" message with a runtime id, and the
   opened container then arrives as a list of those ids. A bank or guild vault also
   sends the ids and names of its chests. The message numbers move when the game is
   patched, so containers and vaults are known by their SHAPE. Item messages sit in
   30-36, between two numbers this bridge already relies on (29 and 62).

   TAKING OUT. Our own moves are requests from our client. Seen live 2026-12-20:
     30 one item: { 0: from slot (0 is left out), 1: from, 3: to slot, 4: to }
     37 everything: { 0: to, 2: from }, answered by 28 for both containers
     26 an item landed: { 0: item, 1: slot, 2: container }
     28 all that is in a container now: { 0: item per slot, 2: container }
   What others take can only be seen as an item disappearing from a chest we have open
   (27 { 0: item }, seen live), or as missing when we open it again; neither says who.
   Closing a chest (100) does not send 27 for what is in it. 39 (several items) is not
   yet confirmed against the live game. */
'use strict';
const MAX_ITEMS = 20000;

function guid(v) {
  const b = v && v.data ? v.data : v;
  if (!b || typeof b === 'string' || b.length !== 16) return '';
  const h = Array.from(b, x => (x & 255).toString(16).padStart(2, '0')).join('');
  return /^0+$/.test(h) ? '' : h;
}
function guids(v) {
  if (!v || typeof v === 'string') return [];
  if (typeof v[0] === 'number') { const o = []; for (let i = 0; i + 16 <= v.length; i += 16) o.push(guid(Array.from(v).slice(i, i + 16))); return o; }
  return Array.from(v, guid);
}

const is16 = v => { const b = v && v.data ? v.data : v; return !!b && typeof b !== 'string' && b.length === 16; };
const isBox = p => is16(p[1]) && (p[2] === undefined || p[2] === null || is16(p[2])) && !Object.values(p).some(v => typeof v === 'string');

class ChestReader {
  constructor() { this.items = new Map(); this.names = new Map(); this.kept = new Set(); this.open = new Map(); this.alias = new Map(); this.all = null; this.puts = []; this.splits = []; this.cuts = []; this.grew = []; this.vals = new Map(); this.now = () => Date.now(); }
  /* the game's last value of one of this kind of item (index), 0 when it never said */
  valueOf(index) { return this.vals.get(Number(index)) || 0; }
  /* another zone: no chest is open, and the ids in the old lists are given to other items */
  zone() { this.open.clear(); this.puts = []; this.splits = []; this.cuts = []; this.grew = []; this.all = null; }

  /* → { guid, name, known, slots: [{ index, n }], unread } when a container was opened, else null */
  event(code, p) {
    if (!p) return null;
    if (code >= 30 && code <= 36 && Number.isFinite(p[0]) && Number.isFinite(p[1]) && p[1] > 0) {
      const old = this.items.get(p[0]), n = Math.max(1, Number(p[2]) || 1);
      /* a stack in an open chest got smaller: a split, if the rest lands in the same chest next */
      if (old && old.index === p[1] && n < old.n) for (const [key, slots] of this.open) if (slots.includes(p[0])) { this.cuts.push({ key, index: p[1], n: old.n - n, ts: this.now() }); break; }
      /* a stack in an open chest got bigger: something was put onto it, which makes no new stack
         (2026-12-22: unseen, the count was off, a split did not match, and a take was cut as put back) */
      if (old && old.index === p[1] && n > old.n) for (const [key, slots] of this.open) if (slots.includes(p[0])) { this.grew.push({ key, index: p[1], n: n - old.n, ts: this.now() }); break; }
      /* 4 is the game's own estimated market value of one, in 1/10000 silver: what the
         inventory shows (checked against tonight's prices 2026-12-21). Gear has its quality in it */
      const v = Number.isSafeInteger(p[4]) && p[4] > 0 ? Math.round(p[4] / 1e4) : 0;   // no whole number, or one too large to be read exactly: no value, and that is said
      if (v) { this.vals.delete(p[1]); this.vals.set(p[1], v); if (this.vals.size > 5000) this.vals.delete(this.vals.keys().next().value); }
      this.items.delete(p[0]);   // ids are reused after a zone change: the newest one wins
      this.items.set(p[0], v ? { index: p[1], n, v } : { index: p[1], n });
      if (this.items.size > MAX_ITEMS) this.items.delete(this.items.keys().next().value);
      return null;
    }
    /* a vault: "…@place", chest ids, and a name for each */
    if (typeof p[1] === 'string' && p[1].includes('@') && Array.isArray(p[3]) && p[3].length && typeof p[3][0] === 'string') {
      const ids = guids(p[2]);
      if (ids.length === p[3].length && ids.every(Boolean)) ids.forEach((g, i) => this.names.set(g, /^@BUILDINGS_.*BANK$/.test(p[3][i]) ? 'Bank' : p[3][i] || 'Chest ' + (i + 1)));
      return null;
    }
    if (code === 28) return this.whole(p);
    /* a container is { 0: number, 1: 16 bytes, 2: 16 bytes or left out, 3: item ids, 5: how many }. An island's sign
       (225: a place, its owner, the owner's guild, a name) and a house for sale (191) were read as chests too until
       24 December 2026: the bytes of a guild's id stood for items */
    if (!isBox(p)) return null;
    const a = guid(p[1]), b = guid(p[2]);
    if (!(a || b) || !p[3] || typeof p[3] === 'string' || typeof p[3].length !== 'number') return null;
    const slots = Array.from(p[3]);
    if (!slots.every(Number.isFinite)) return null;
    const full = slots.filter(x => x !== 0), found = full.filter(x => this.items.has(x));
    const g = [b, a].find(x => this.names.has(x)), known = !!g, same = [b, a].find(x => x && this.kept.has(x));
    /* an empty list, or one with nothing we know in it, is only believed for a named chest, or one
       we have seen before. Without that a chest a friend had emptied was ignored (2026-12-20 20:06) */
    if (!known && !same && !found.length) return null;
    const key = same || g || b || a;   // the same chest keeps its key, also when its name comes later
    this.kept.add(key); if (known && key !== g) this.names.set(key, this.names.get(g));
    this.open.delete(key); this.open.set(key, slots.slice()); if (this.open.size > 60) this.open.delete(this.open.keys().next().value);
    if (a) this.alias.set(a, key); if (b) this.alias.set(b, key);
    return { guid: key, name: known ? this.names.get(g) : '', known, slots: found.map(x => this.items.get(x)), unread: full.length - found.length };
  }

  /* calls back with what is in a chest that is open, as event() gives it */
  content(key, use) {
    const slots = this.open.get(key); if (!slots) return;
    const full = slots.filter(x => x), found = full.filter(x => this.items.has(x));
    use({ guid: key, name: this.names.get(key) || '', known: this.names.has(key), slots: found.map(x => ({ ...this.items.get(x) })), unread: full.length - found.length });
  }
  /* everything that is in a chest we know, after a move of many items. `mine` is what left it
     because we moved everything out ourselves: a move as request() gives it */
  whole(p) {
    const key = this.alias.get(guid(p[2])); if (!key || !p[0] || typeof p[0] === 'string') return null;
    const slots = Array.from(p[0]); if (!slots.every(Number.isFinite)) return null;
    const old = this.open.get(key), all = this.all, full = slots.filter(x => x !== 0), found = full.filter(x => this.items.has(x));
    this.open.set(key, slots.slice());
    const c = { guid: key, name: this.names.get(key) || '', known: this.names.has(key), slots: found.map(x => this.items.get(x)), unread: full.length - found.length };
    if (old && all && Date.now() - all.ts < 10000 && all.keys.includes(key)) {
      const list = old.filter(x => x && !slots.includes(x) && this.items.has(x)).map(x => ({ ...this.items.get(x) }));
      if (list.length) c.mine = { from: key, to: all.keys.find(k => k && k !== key) || '', list };
    }
    return c;
  }

  /* our own move → { from, to, list: [{ index, n }] }; `to` is '' for a container we do not know */
  request(op, p) {
    /* we split a stack in a chest: { 0: slot, 1: container, 3: how many }. The new stack lands
       in the same chest (26); it is not something put back (2026-12-20 21:55, 5 Dawnfeathers) */
    if (p && op === 33) { const k = this.alias.get(guid(p[1])); if (k && this.open.has(k)) { this.splits = this.splits.filter(y => Date.now() - y.ts < 3000); this.splits.push({ to: k, ts: Date.now() }); } return null; }
    if (p && op === 37) this.all = { ts: Date.now(), keys: [p[0], p[2]].map(g => this.alias.get(guid(g)) || '') };
    if (!p || (op !== 30 && op !== 39)) return null;
    const one = op === 30, from = this.alias.get(guid(p[one ? 1 : 0])), to = this.alias.get(guid(p[one ? 4 : 2])) || '', slots = this.open.get(from);
    // we put something into a chest: 26 says it landed, and this says it was us
    if (one && to && from !== to) { this.puts = this.puts.filter(x => Date.now() - x.ts < 3000); this.puts.push({ to, slot: Number(p[3]) || 0, ts: Date.now() }); }
    if (!slots) return null;
    if (from === to) {   // rearranged: into an empty slot we can follow, else not until it is opened again
      const x = Number(p[0]) || 0, y = Number(p[3]) || 0;
      if (one && slots[x] && slots[y] === 0) { slots[y] = slots[x]; slots[x] = 0; } else this.open.delete(from);
      return null;
    }
    const ids = one ? [slots[Number(p[0]) || 0]] : Array.from(p[4] || []), list = [];
    ids.forEach((id, i) => {
      const at = slots.indexOf(id), x = id ? this.items.get(id) : null; if (at < 0 || !x) return;
      const n = Math.min(x.n, (!one && p[5] && Number(p[5][i])) || x.n);
      list.push(x.v ? { index: x.index, n, v: x.v } : { index: x.index, n });
      if (n < x.n) this.items.set(id, { ...x, n: x.n - n }); else slots[at] = 0;
    });
    return list.length ? { from, to, list } : null;
  }
  /* stacks that changed size in an open chest without a stack coming or going → [{ gone | into: key, item, mine }].
     Bigger: something was put onto it. Smaller: a split, when the rest lands in the same chest within
     3 s; if not, that many were taken (2026-12-22: a stack of 10, 5 taken, the rest by somebody else) */
  settle(now = this.now()) {
    const out = [];
    for (const g of this.grew.splice(0)) { const own = this.puts.findIndex(y => y.to === g.key && now - y.ts < 3000); if (own >= 0) this.puts.splice(own, 1); out.push({ into: g.key, item: { index: g.index, n: g.n }, mine: own >= 0 }); }
    this.cuts = this.cuts.filter(y => { if (now - y.ts < 3000) return true; if (this.open.has(y.key)) out.push({ gone: y.key, item: { index: y.index, n: y.n } }); return false; });
    return out;
  }
  /* something happened in a chest that is open → { gone | into | closed: key, item } */
  change(code, p) {
    if (!p) return null;
    if (code === 27 && p[0]) for (const [key, slots] of this.open) { const i = slots.indexOf(p[0]); if (i >= 0) { slots[i] = 0; return { gone: key, item: this.items.get(p[0]) }; } }
    if (code === 26) { const key = this.alias.get(guid(p[2])), slots = this.open.get(key), x = this.items.get(p[0]); if (slots && x && !slots.includes(p[0])) { const at = Number(p[1]) || 0, own = this.puts.filter(y => y.to === key && y.slot === at && Date.now() - y.ts < 3000); slots[at] = p[0];
      if (!own.length) {   // a stack split inside the chest, by us or by somebody else: nothing came in
        const s = this.splits.findIndex(y => y.to === key && Date.now() - y.ts < 3000), cut = this.cuts.findIndex(y => y.key === key && y.index === x.index && this.now() - y.ts < 3000);
        if (cut >= 0) this.cuts.splice(cut, 1);   // the stack it came from got smaller: same item, same chest
        if (s >= 0) { this.splits.splice(s, 1); return null; } if (cut >= 0) return null;
        return { into: key, item: x };
      } this.puts = this.puts.filter(y => !own.includes(y)); return { into: key, item: x, mine: true }; } }
    if (code === 100) { const key = this.alias.get(guid(p[0])); if (key) { this.open.delete(key); return { closed: key }; } }
    return null;
  }
}

/* What was in the chests, what is in them now, and what has been written down as taken.
   `mine` is what we saw ourselves take since last time, `who` the same for others: { name: { item: n } }. → what to add and what to cut:
   something put back is cut again, first from what nobody has been named for, then from
   whoever's `turn` it is. `back` is what `me` was seen putting back: that is cut from `me`,
   also during somebody else's turn. */
function reconcile(base, now, takes, mine, who, turn, back, me) {
  const add = [], cut = [], rec = {}, keys = Object.keys(takes || {});
  keys.forEach(k => { const t = takes[k]; if (t) rec[t.id] = (rec[t.id] || 0) + t.n; });
  for (const id of new Set([...Object.keys(base), ...Object.keys(rec)])) {
    let left = Math.max(0, (base[id] || 0) - (now[id] || 0)) - (rec[id] || 0);
    const own = Math.min(Math.max(0, left), mine[id] || 0);
    if (own) { add.push({ id, n: own, me: true }); left -= own; }
    for (const by of Object.keys(who || {})) { const n = Math.min(Math.max(0, left), who[by][id] || 0); if (n) { add.push({ id, n, by }); left -= n; } }
    if (left > 0) add.push({ id, n: left });
    if (left < 0) {
      const l = keys.filter(k => takes[k] && takes[k].id === id).sort((a, b) => (takes[b].by === turn) - (takes[a].by === turn) || takes[b].ts - takes[a].ts)   /* put back in someone's turn: theirs first, newest first. Unnamed ones never go first: that once gave one player's things to another */, off = {};
      const from = (k, most) => { const n = Math.min(-left, most, takes[k].n - (off[k] || 0)); if (n > 0) { off[k] = (off[k] || 0) + n; left += n; } return Math.max(0, n); };
      let b = me ? Math.min(-left, (back || {})[id] || 0) : 0;
      l.filter(k => takes[k].by === me).forEach(k => { b -= from(k, b); });
      l.forEach(k => from(k, Infinity)); l.forEach(k => { if (off[k]) cut.push({ key: k, n: takes[k].n - off[k] }); });
    }
  }
  return { add, cut };
}
/* Who is in sight: 29 { 0: object id, 1: name } comes into view, 1 { 0 } goes out of it, and 74
   (said aloud) carries the same id. Only complete from the first zone change after a start. */
class Nearby {
  constructor() { this.seen = new Map(); this.sure = false; }
  zone() { this.seen.clear(); this.sure = true; }
  event(code, p) {
    if (!p) return;
    if (code === 29 && typeof p[1] === 'string') this.seen.set(p[0], p[1]);
    else if (code === 1) this.seen.delete(p[0]);
    else if (code === 74 && typeof p[0] === 'string' && Number.isFinite(p[4])) this.seen.set(p[4], p[0]);
  }
  sees(k, key) { return [...this.seen.values()].some(n => key(n) === k); }
  /* the only one of `names` (a Set of keys) in sight, or '' */
  only(names, key) { const l = this.sure ? [...new Set([...this.seen.values()].filter(n => names.has(key(n))))] : []; return l.length === 1 ? l[0] : ''; }
}
/* Everything that arrives within a second of a take: if the game tells who took
   something in any other way, it is in there. Lines are finished text already. */
class Around {
  constructor(write, ms = 1000) { this.write = write; this.ms = ms; this.held = []; this.until = -1; }
  add(line, now) { if (now <= this.until) { this.write(line); return; } this.held.push([now, line]); while (this.held[0][0] < now - this.ms) this.held.shift(); }
  take(now) { this.until = now + this.ms; this.held.forEach(([at, l]) => { if (at >= now - this.ms) this.write(l); }); this.held = []; }
}
/* A chest's log, as it may be written down: numbers, item ids, and whether a name is
   somebody in the party. Any other text is left out. */
function logShape(v, isParty) {
  if (typeof v === 'string') return isParty(v) ? 'party name' : /^T\d_[A-Z0-9_]+(@\d)?$/.test(v) ? v : 'text';
  if (typeof v === 'bigint') return String(v);
  if (v && v.length !== undefined) return Array.from(v).slice(0, 60).map(x => logShape(x, isParty)).concat(v.length > 60 ? ['…' + v.length] : []);
  return typeof v === 'number' || typeof v === 'boolean' ? v : typeof v;
}
/* One loot split as it is kept in the history: who was in it, and what each took, the same
   item counted together. null when nobody has taken anything: then there is nothing to keep. */
function historyEntry(run, at, key) {
  const { worthOf } = require('./loot-core'), takes = Object.values((run && run.takes) || {}).filter(Boolean), price = run.prices || {}, people = {}, s = run.split; if (!takes.length) return null;
  Object.keys(run.members || {}).forEach(k => { const m = run.members[k]; if (m.status === 'in' && m.share !== false) people[k] = { name: m.name || k, value: 0, items: [] }; });
  let to = 0;
  takes.sort((a, b) => a.ts - b.ts).forEach(t => {
    const k = t.by ? key(t.by) : '_', p = people[k] || (people[k] = { name: t.by || '', value: 0, items: [] }), n = Number(t.n) || 1, v = worthOf(t, price);
    let x = p.items.find(i => i.id === t.id); if (!x) p.items.push(x = { id: t.id, name: t.name || t.id, n: 0, value: 0 });
    x.n += n; x.value += v; p.value += v; to = Math.max(to, t.ts || 0);
  });
  return { at, to, total: (s && s.total) || 0, share: (s && s.share) || 0, people };
}
module.exports = { historyEntry, Around, logShape, ChestReader, Nearby, guid, reconcile };
