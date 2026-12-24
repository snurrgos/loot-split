/* WHO IS IN THE PARTY, from the game's own messages. Used by Loot Split and by the stream's bridge;
   pure, so the tests can run it.

   Every shape below was checked against real messages kept from 12 September to 14 December 2026.
   The numbers move when the game is patched (the list was 231, and 230 from 12 October), so the
   first two are known by their SHAPE and the others are counted from them:
     +0  the whole list   { 0: party, 4: leader, 8: 16 bytes for each person, 9: their names }
     +12 who of the party is in this zone, at every zone change and when one of them comes in
                          { 0: 16 bytes each, 1: a number each, 2: six marks }. You are always in it
     +1  it is over       { 1: party }
     +2  one joined       { 0: party, 1: id, 2: name }
     +3  a new order      { 0: party, 1: 16 bytes each }
     +4  one left         { 0: party, 1: id }
     +5  another leader   { 0: party, 1: id }
     +11 the marks        { 0: party, 1: six marks }
     +15 a ready check    { 2: 16 bytes each }
     +71 who got loot     { 10: a name for each thing }. Only members are in it, but never everybody for sure
   Whoever was in the party before we listened is in none of the messages about one person. They are found
   without a zone change by what carries the party's number (in the kept messages it was a member every time):
     a mount in sight     { 3: place, 5: its owner, 8: the owner's party }        82 of 82
     something claimed    { 3: who, 4: their party, 8: place }                    66 of 66
     +3 and +15 held everybody, 34 of 34 and 74 of 74 times
   A name for an id also comes from who walks into view (29 { 1: name, 7: id }) and from what is
   said aloud (74 { 0: name, 5: id }).

   Lists that look nearly the same and are NOT the party: friends, the guild, an invitation, chests,
   and who got which loot in the party (301). That last one was taken for the party until 24 December
   2026, and the real list was then never looked at. So a number alone is never believed: the shape is
   looked at every time, and a number whose messages do not fit is forgotten. */
'use strict';
const FIRST = 230, HERE = 12, MARKS = 11, READY = 15, LOOT = 71, WRONG = 3, KEEP = 3000;
const NAME = /^[A-Za-z][A-Za-z0-9_]{2,19}$/, CONSTANT = /^[A-Z0-9]+(?:_[A-Z0-9]*)+$/;
const isName = s => typeof s === 'string' && NAME.test(s) && !CONSTANT.test(s);
const bytes = v => { const b = v && v.data ? v.data : v; return b && typeof b !== 'string' && typeof b.length === 'number' && (!b.length || typeof b[0] === 'number') ? Array.from(b) : null; };
/* 16 bytes for each person: in one block, or as a list of blocks. [] when it is anything else */
function idsIn(v) {
  const one = bytes(v), all = one ? (one.length % 16 ? [] : Array.from({ length: one.length / 16 }, (_, i) => one.slice(i * 16, i * 16 + 16))) : Array.isArray(v) ? v.map(x => bytes(x) || []) : [];
  if (!all.length || all.some(b => b.length !== 16 || b.some(x => !Number.isInteger(x) || x < -128 || x > 255))) return [];
  const l = all.map(b => b.map(x => (x & 255).toString(16).padStart(2, '0')).join('')); return new Set(l).size === l.length && !l.some(x => /^0+$/.test(x)) ? l : [];
}
const oneId = v => { const l = idsIn(v); return l.length === 1 ? l[0] : ''; };
const fields = p => Object.keys(p).filter(k => k !== '252');

/* the whole list → { party, lead, ids, names }, or null */
function listIn(p) {
  if (!p || typeof p[0] !== 'number') return null;
  for (const k of fields(p).map(Number)) {
    const names = p[k]; if (!Array.isArray(names) || !names.length || names.length > 20 || !names.every(isName)) continue;
    if (new Set(names.map(n => n.toLowerCase())).size !== names.length) continue;   // the same person twice: that is loot, not a party
    const ids = idsIn(p[k - 1]); if (ids.length !== names.length) continue;
    const lead = fields(p).map(Number).filter(x => x < k - 1).map(x => oneId(p[x])).find(x => ids.includes(x)); if (!lead) continue;   // the leader stands before the list, and is in it
    return { party: p[0], lead, ids, names };
  }
  return null;
}
const six = v => Array.isArray(v) && v.length === 6 && v.every(x => typeof x === 'string');
/* who of the party is in this zone → ids, or null */
function hereIn(p) {
  if (!p || fields(p).join() !== '0,1,2' || !six(p[2])) return null; const ids = idsIn(p[0]), n = bytes(p[1]);
  return ids.length && ids.length <= 20 && n && n.length === ids.length ? ids : null;
}

const num = v => typeof v === 'number', place = v => Array.isArray(v) && v.length === 2 && v.every(num);
/* something in sight that belongs to somebody, with the number of their party → { id, party }, or null */
function ownerIn(p) {
  if (!p || !num(p[0])) return null;
  if (num(p[1]) && num(p[2]) && place(p[3]) && num(p[4]) && num(p[8])) { const id = oneId(p[5]); return id ? { id, party: p[8] } : null; }
  if (num(p[4]) && num(p[9]) && place(p[8])) { const id = oneId(p[3]); return id ? { id, party: p[4] } : null; }
  return null;
}

class PartyList {
  constructor() { this.base = FIRST; this.sure = false; this.wrong = 0; this.names = new Map(); this.mine = ''; this.my = ''; this.last = []; this.knew = false; this.gap = false; this.clear(); }
  /* whole: the game gave the whole list. Without it, only those are known who were in the same zone */
  clear() { this.party = null; this.lead = ''; this.whole = false; this.ids = new Set(); }
  /* over a restart: the number, and who was in it, so that somebody who leaves after it is still known */
  keep() { return { base: this.base, sure: this.sure, party: this.party, lead: this.lead, whole: this.whole, mine: this.mine, my: this.my, ids: [...this.ids].map(i => [i, this.names.get(i) || '']) }; }
  back(k) { if (!k || !Number.isInteger(k.base)) return; this.gap = true; Object.assign(this, { base: k.base, sure: !!k.sure, party: k.party === undefined ? null : k.party, lead: k.lead || '', whole: !!k.whole, mine: k.mine || '', my: k.my || '', ids: new Set() }); (k.ids || []).forEach(([i, n]) => { this.ids.add(i); if (isName(n)) this.name(i, n); }); }
  /* our own id and name: from the answer when the game lets us into a zone. The name counts for more: the id is
     known from other people's notes, not from our own kept messages */
  me(id, name) { const i = oneId(id), was = this.my; if (isName(name)) this.my = name.toLowerCase(); if (was && this.my !== was) this.clear(); if (i) { this.mine = i; if (isName(name)) this.name(i, name); } }
  self(i) { const n = this.names.get(i); return this.my && n ? n.toLowerCase() === this.my : i === this.mine; }
  name(id, n) { const was = this.names.get(id); this.names.delete(id); this.names.set(id, n); if (this.names.size > KEEP) for (const k of this.names.keys()) if (!this.ids.has(k) && k !== this.mine) { this.names.delete(k); break; } return was !== n; }
  others() { return [...this.ids].filter(i => !this.self(i)); }
  people() { return this.others().map(i => this.names.get(i)).filter(Boolean); }
  unnamed() { return this.others().filter(i => !this.names.has(i)).length; }
  /* nobody can be missing: the game gave the whole list, a name for everybody, and we have listened ever since. After a
     restart somebody may have joined unheard, until the next whole list */
  complete() { return this.whole && !this.gap && !this.unnamed(); }
  leader() { return this.names.get(this.lead) || ''; }
  add(ids) { const now = ids.filter(i => !this.ids.has(i)); now.forEach(i => this.ids.add(i)); return now.length ? { what: 'here', names: now.filter(i => !this.self(i)).map(i => this.names.get(i)).filter(Boolean) } : null; }
  learn(base) { this.base = base; this.sure = true; this.wrong = 0; }

  /* → what changed: { what: 'list' | 'here' | 'joined' | 'left' | 'over' | 'leader', names }, or null */
  event(code, p) {
    if (!p) return null;
    if (code === 29 || code === 74) { const n = code === 29 ? p[1] : p[0], id = oneId(p[code === 29 ? 7 : 5]); return id && isName(n) && this.name(id, n) && this.ids.has(id) && !this.self(id) ? { what: 'here', names: [n] } : null; }
    const list = listIn(p);
    if (list) {
      const same = this.party === list.party; this.learn(code); this.clear(); this.gap = false; Object.assign(this, { party: list.party, lead: list.lead, whole: true, ids: new Set(list.ids) }); list.ids.forEach((id, i) => this.name(id, list.names[i]));
      return { what: 'list', names: list.names, same };   // same: the party we knew, told again
    }
    const here = hereIn(p); if (here) { if (!this.sure || code !== this.base + HERE) this.learn(code - HERE); this.last = here; this.knew = here.some(i => this.ids.has(i) && !this.self(i)); return this.add(here); }
    /* the number of the list, with something else in it: once can be anything, three times is a wrong number */
    if (this.sure && code === this.base && !list) { if (++this.wrong >= WRONG) { this.base = FIRST; this.sure = false; this.wrong = 0; } return null; }
    const own = ownerIn(p); if (own) {
      if (this.party === null && this.self(own.id)) this.party = own.party;   // our own: that is the number of our party
      if (this.party === null || own.party !== this.party || this.self(own.id)) return null; return this.add([own.id]);
    }
    return this.small(code - this.base, p);
  }
  /* everybody's ids, without names: those who are not in it are gone. A name that is not known yet is counted by unnamed() */
  all(ids) {
    const gone = this.others().filter(i => !ids.includes(i)).map(i => this.names.get(i)).filter(Boolean), was = this.complete(), now = this.add(ids);
    this.ids = new Set(ids); this.whole = true; this.gap = false; if (gone.length) return { what: 'list', names: this.people(), same: true, gone }; return now || (was === this.complete() ? null : { what: 'here', names: [] });
  }
  small(n, p) {
    if (n === LOOT) {   // names without ids: only somebody whose id we know from seeing them
      if (!this.sure || !this.ids.size || !Array.isArray(p[10]) || !p[10].length || !p[10].every(isName)) return null; const got = new Set(p[10].map(x => x.toLowerCase()));
      return this.add([...this.names].filter(([i, x]) => got.has(x.toLowerCase()) && !this.self(i)).map(([i]) => i));
    }
    if (n === READY) { const ids = this.sure && num(p[0]) && num(p[1]) ? idsIn(p[2]) : []; return ids.length > 1 && ids.some(i => this.ids.has(i) || i === this.mine) ? this.all(ids) : null; }
    if (n === 1) { if (fields(p).join() !== '1' || typeof p[1] !== 'number' || !this.ids.size || (this.party !== null && p[1] !== this.party)) return null; this.clear(); return { what: 'over', names: [] }; }
    if (n < 2 || (n > 5 && n !== MARKS) || typeof p[0] !== 'number') return null;
    if (n === MARKS) {   // comes right after "who is here": another party's number means the one we knew is over
      if (!six(p[1]) || p[0] === this.party) return null; const other = this.party !== null; if (other) { const now = this.ids; this.clear(); this.last.forEach(i => now.has(i) && this.ids.add(i)); } this.party = p[0];
      return other ? { what: 'other', names: this.people(), apart: !this.knew } : null;   // apart: nobody of the old one is in it
    }
    const ids = idsIn(p[1]); if (!ids.length || (n !== 3 && ids.length > 1)) return null; const id = ids[0];
    if (n === 2) { if (!isName(p[2])) return null; this.party = p[0]; this.name(id, p[2]); this.ids.add(id); return this.self(id) ? null : { what: 'joined', names: [p[2]] }; }
    if (this.party !== null && p[0] !== this.party) return null;   // about another party
    if (n === 3) return this.party !== null || this.sure && ids.some(i => this.ids.has(i)) ? (this.party = p[0], this.all(ids)) : null;
    if (n === 5 && this.party !== null && !this.ids.has(id)) { this.lead = id; return this.add([id]); }   // leads our party, so they are in it
    if (!this.ids.has(id)) return null;
    if (n === 4) { if (this.self(id)) { this.clear(); return { what: 'over', names: [] }; } this.ids.delete(id); if (this.lead === id) this.lead = ''; return { what: 'left', names: [this.names.get(id)].filter(Boolean) }; }
    if (this.lead === id) return null; this.lead = id; return { what: 'leader', names: [this.names.get(id)].filter(Boolean) };
  }
}
module.exports = { PartyList, listIn, hereIn, idsIn, isName };
