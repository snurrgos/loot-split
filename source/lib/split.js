/* split.js: one loot split, from the game's messages to who took what and who pays whom.
   No network, no files, no page: app/main.js feeds it messages and saves what it gives back.

   The rules come from a stream (20 to 22 Dec 2026), where they were tried in
   the real game. Reading chests is lib/chest-scan.js and dividing is lib/loot-core.js.

   STEPS   party → scan (open the chests) → take (locked in, people take their loot) → done
   PRIVATE what is in view(); chest names, and chests that are not counted, never leave it.
   SHARED  what is in shared(); this is all a party page or an overlay ever gets. */
'use strict';
const { ChestReader, Nearby, reconcile, historyEntry } = require('./chest-scan');
const L = require('./loot-core'), S = require('./settle'), { Own, tagOf } = require('./own');
const { runs } = require('./runs'), { PartyList, isName } = require('./party-list');
const SOON = 120e3;   // from the first look into a chest to the yes: what was taken in between counts too
const FRESH = 15e3;   // a closed chest that was looked into during the turn, and so lately, needs no other look
const QUICK = 20e3;   // how soon after a turn a closed chest is looked into, and what is gone is still for the one before
const LATE = 6000;   // how long a member's own report may be on its way

const DONE_LINE = /^\W*(?:i'?m\s+|im\s+|all\s+)*(?:done|ready|rdy|klar)\W*$/i;
const UNKNOWN = /^UNKNOWN_/, GAP = '?gap';

class Split {
  constructor({ items, me = '', now = Date.now, changed = () => {} }) {
    this.items = items; this.me = me; this.now = now; this.changed = changed;
    this.reader = new ChestReader(); this.reader.now = now; this.near = new Nearby(); this.own = new Own({ items, now });   // the host's own moves are as certain as a member's report
    this.list = new PartyList(); this.gameLead = ''; this.partyNow = []; this.partyOf = []; this.partyNo = 0; this.outFor = null; this.toldBy = new Set(); this.toldAll = null; this.live = false; this.ended = false; this.gone = new Set(); this.say = this.say || (() => {});   /* gone: who left the party in the game. say(words, key): for the log */   // partyOf: the party this list is for; partyNo counts the new ones
    this.gamePrice = {}; this.look = null;
    this.here = ''; this.seq = 0; this.never = {}; this.lastParty = []; this.before = null; this.shelf = [];   // shelf: splits stopped before that one. who never wants a share, the party before this one, and the split before this one
    this.fresh();
  }
  /* out: whom the party list may not put back. The game never says who leaves, so its list can be from yesterday */
  fresh(out = new Set()) {
    this.id = ''; this.step = 'party'; this.asking = ''; this.chests = {}; this.fixed = {}; this.look = null; this.out = new Set(out); this.run = { state: { id: '', active: true }, members: {}, noTurns: false, guest: false }; this.follow(); this.more = false;
    if (this.me) this.member(this.me, 'in'); this.partyNow.forEach(n => this.member(n, 'in', true));
  }
  follow() { Object.assign(this, { base: {}, left: {}, ops: [], mine: {}, theirs: {}, back: {}, readAt: {}, again: {}, late: [], looked: 0, unopened: [], hist: [], seen: {}, dirty: false, reports: {}, applied: new Set(), sure: {}, closing: 0, gap: {}, spoke: {}, since: {}, look: null }); }

  /* THE GAME WAS NOT HEARD FOR A WHILE (the listener stopped, or the program was started again).
     Every chest has to be read once more. What went in between is nobody's by itself, because the
     host's own takes were not heard either: a member's report can name it, else the page asks. */
  missed() {
    this.own.missed(); if (this.step !== 'take') return; this.flush(); this.zone();
    for (const k in this.left) if (Object.keys(this.left[k]).length) this.gap[k] = true;
    this.changed();
  }

  /* ── from the game ─────────────────────────────────────────────── */
  /* place: which one it is, when the game says so. '' = not known, and then nothing is left out for it */
  zone(place) { if (typeof place === 'string') this.here = place; this.reader.zone(); this.near.zone(); this.own.zone(); }
  /* calm: the program's own page, where a chest is asked about as soon as it is opened, before a split and in the middle of one.
     One yes is all it takes to begin */
  event(code, p) {
    this.own.event(code, p);
    this.near.event(code, p); this.party(code, p); this.saidDone(code, p);
    if (code === 29) this.noteSeen();
    const d = this.reader.change(code, p), c = this.reader.event(code, p);
    if (c && this.calm) this.looked_(c);
    if (this.step === 'scan' || this.calm && this.step === 'party' && this.me) { if (d && d.item) this.reader.content(d.gone || d.into, x => this.sawChest(x)); if (c && (this.step === 'scan' && !this.calm || this.chests[c.guid] || c.unread || c.slots.length)) this.sawChest(c); return; }
    if (this.calm && this.id && d && d.item && this.waits(d.gone || d.into)) this.reader.content(d.gone || d.into, x => this.sawChest(x));   // a chest without a yes yet: what goes out of it meanwhile is not forgotten
    if (this.step === 'done' && c && this.late.includes(c.guid)) return this.lastLook(c);
    if (this.step === 'done' && this.calm && c && !this.left[c.guid] && (c.unread || c.slots.length)) return this.sawChest(c);   // found when everything was ready: it asks then too
    if (this.step !== 'take') return;
    if (c && !this.left[c.guid]) { if (this.more && !this.calm || this.chests[c.guid] || this.calm && (c.unread || c.slots.length)) this.sawChest(c); this.goesIn(c.guid); }   // a forgotten one, until the host says it is in
    if (d) {
      const key = d.closed || d.gone || d.into; this.readAt[key] = this.now();
      if (d.item) this.ops.push({ t: d.gone ? 'gone' : 'into', key, item: { ...d.item }, by: d.gone ? this.taker() : '', own: !!d.mine });
    }
    if (c) {
      if (c.mine) this.ops.push({ t: 'mine', ...c.mine });
      this.ops.push({ t: 'open', key: c.guid, slots: c.slots, unread: c.unread, from: this.readAt[c.guid] || this.lockedAt, by: this.takerSince(this.readAt[c.guid] || 0), at: this.now() }); if (!c.unread) this.readAt[c.guid] = this.now();
    }
  }
  request(op, p) {
    this.own.request(op, p); const m = this.reader.request(op, p); if (!m) return;
    if (this.step === 'take') this.ops.push({ t: 'mine', ...m });
    if (this.step === 'scan' || this.calm && this.step === 'party') [m.from, m.to].forEach(k => this.reader.content(k, x => this.sawChest(x)));
  }
  /* Who is in the party, as the game says it (lib/party-list.js). Whoever leaves is out of "the party I am in now", and stays
     in the split until the host takes them out: people often leave the party before the loot is shared */
  party(code, p) {
    const r = this.list.event(code, p); if (!r) return; this.partyAt = this.now(); this.gameLead = this.list.leader();
    this.say('Party message ' + code + ': ' + r.what + ', ' + this.list.ids.size + ' in it, ' + (this.list.complete() ? 'the whole list' : 'perhaps not the whole list'));
    if (r.what === 'list' || r.what === 'other') this.gone.clear(); else if (r.what !== 'left' && r.what !== 'over') r.names.forEach(n => this.gone.delete(L.key(n)));
    if (r.names.length && r.what !== 'left') this.live = true;
    if (r.what === 'list') { this.ended = false; return this.setParty(r.names, true, r.same); }
    if (r.what === 'leader') return this.changed();
    if (r.what === 'left' || r.what === 'over') {
      const gone = new Set(r.names.map(L.key)); this.partyNow = r.what === 'over' ? [] : this.partyNow.filter(n => !gone.has(L.key(n))); if (r.what === 'over') { this.ended = true; for (const k in this.run.members) if (this.run.members[k].synced) gone.add(k); } gone.forEach(k => this.gone.add(k)); if (this.outFor !== null) this.outFor = 'over';   // the next list is a new party, also with the same people
      if (this.step === 'party' && gone.has(this.runner())) this.leadGone(this.leader().name);
      return this.changed();
    }
    if (r.what === 'other') { this.ended = false; this.partyNow = []; return this.setParty(r.names, r.names.length > 0 && r.apart); }
    const first = this.ended && r.names.length > 0; if (first) this.ended = false; this.setParty(r.names, first);   // the first one after it was over: a new party, whoever was in the old one goes
  }
  /* the party the stream's bridge knows, for a program that was opened after everybody had joined. What the game says here goes first */
  /* our own character, from the game: name, and the id the game knows it by */
  self(id, name) {
    const was = this.list.my; this.list.me(id, name); if (!was || this.list.my === was) return;
    this.swapped = true; this.partyNow = []; this.partyOf = []; this.gone.clear(); this.gameLead = ''; this.ended = false; this.changed();
  }
  /* once the split goes over to the other character: names that only came with the old one's party leave the list. They can be pressed under "Add somebody" */
  swap() {
    if (!this.swapped) return; this.swapped = false; const me = L.key(this.me), here = this.partyNow.map(L.key), old = Object.entries(this.run.members).filter(([k, x]) => k !== me && x.synced && !here.includes(k)), inn = old.filter(([, x]) => x.status === 'in');
    if (inn.length) this.lastParty = inn.map(([, x]) => x.name); old.forEach(([k]) => { delete this.run.members[k]; this.out.delete(k); }); this.leadGone();
  }
  told(list, whole) {
    const l = (Array.isArray(list) ? list : []).filter(isName).slice(0, 20), all = whole && l.length ? l.map(L.key) : null; if (String(all) !== String(this.toldAll)) { this.toldAll = all; this.changed(); }
    if (this.heardParty() || !l.length || this.run.guest || this.step !== 'party' || l.every(n => this.toldBy.has(L.key(n)))) return; l.forEach(n => { this.toldBy.add(L.key(n)); this.gone.delete(L.key(n)); }); this.partyAt = this.now(); this.live = true; this.setParty(l, false);
  }
  /* the game has told about a party, but perhaps not about everybody in it: only who was in the same zone. Nothing is said
     when the whole list is known, here or by the stream's bridge, and for a list that was typed in */
  maybeMore() { return this.step === 'party' && !this.run.guest && this.partyNow.length > 0 && !this.list.complete() && !(this.toldAll && this.partyNow.every(n => this.toldAll.includes(L.key(n))) && this.toldAll.every(k => this.run.members[k])); }
  /* on the list, and not in the party any more: they keep their share until the host takes them out, and it is said (24 December 2026:
     a party was over in the game, and nothing here said so) */
  leftParty() { const me = L.key(this.me), m = this.run.members; return this.step !== 'party' ? [] : Object.keys(m).filter(k => k !== me && m[k].status === 'in' && m[k].synced && (this.gone.has(k) || this.list.whole && !this.partyNow.some(n => L.key(n) === k))); }
  /* names in sight in the game who are not in the split, the newest first: to press, never added by themselves */
  around() { const l = [...new Set([...this.near.seen.values()].reverse().filter(isName))]; return l.filter(n => { const k = L.key(n), m = this.run.members[k]; return k !== L.key(this.me) && (!m || m.status !== 'in' && m.status !== 'out'); }).slice(0, 8); }
  heardParty() { return this.list.whole || this.list.ids.size > 1; }
  setParty(names, whole, same) {
    const me = L.key(this.me), ok = [...new Set(names)].filter(n => L.key(n) !== me), was = this.partyNow, one = l => l.map(L.key).sort().join();
    if (whole && this.outFor !== null && one(ok) !== this.outFor) { this.out.clear(); this.outFor = null; }   // the party has changed since "New party": whoever is in it now belongs to it
    if (!whole) ok.forEach(n => this.outFor !== null && this.out.delete(L.key(n)));
    /* nobody of the party before is in this one: it starts clean, with nothing left over */
    if (whole && this.step === 'party' && !this.run.guest && this.partyOf.length && ok.length && !this.meets(ok, this.partyOf)) {
      const last = Object.values(this.run.members).filter(x => x.status === 'in' && L.key(x.name) !== me).map(x => x.name); if (last.length) this.lastParty = last;
      this.partyNow = ok; this.partyOf = ok; this.fresh(); this.partyNo++; return this.changed();
    }
    if (ok.length) this.partyOf = whole ? ok : [...new Set(this.partyOf.concat(ok))];
    this.partyNow = whole ? ok : [...new Set(was.concat(ok))];
    if (whole && !same && this.step === 'party') for (const k of Object.keys(this.run.members)) { const x = this.run.members[k]; if (k !== me && (x.synced || x.status === 'out' && !this.run.guest) && !ok.some(n => L.key(n) === k)) { delete this.run.members[k]; if (x.status === 'out') this.out.delete(k); } }   // also who was removed and is no longer in the party: nothing left to undo
    this.leadGone(); if (this.run.guest) return this.changed();   // splitting for others: the host's own party stays out of it
    // once it is locked in, somebody new only gets a share when the host says so
    ok.forEach(n => this.member(n, this.step === 'take' || this.step === 'done' ? 'ask' : 'in', true)); this.changed();
  }
  /* A PARTY FROM ANOTHER DAY is over, also when the game never said so (2026-12-23: yesterday's came back by itself after
     starting over). Whoever wants it back finds it under "From last time" */
  forgetParty() {
    if (this.now() - (this.partyAt || 0) < 12 * 3600e3 || !this.partyNow.length && this.outFor === null) return; const me = L.key(this.me), old = this.partyNow;
    this.partyNow = []; this.partyOf = []; this.outFor = null; this.gameLead = ''; for (const n of old) this.out.delete(L.key(n));
    if (this.step === 'party') { const l = Object.entries(this.run.members).filter(([k, x]) => k !== me && x.synced && x.status === 'in'); if (l.length) this.lastParty = l.map(([, x]) => x.name); l.forEach(([k]) => delete this.run.members[k]); this.leadGone(); } this.changed();
  }
  meets(a, b) { const k = new Set(b.map(L.key)); return a.some(n => k.has(L.key(n))); }
  /* everybody in the list is in the party in the game now, and the game tells who leaves. Then emptying the list changes nothing, so it is not asked */
  allInGame() { const me = L.key(this.me), l = Object.entries(this.run.members).filter(([k, x]) => k !== me && x.status === 'in').map(([k]) => k), here = this.partyNow.map(L.key); return this.live && !this.run.guest && l.length > 0 && l.every(k => here.includes(k)); }
  /* "New party": the list is empty again, except for a party the game already told us about. The game does not say who
     leaves, so the old names are kept out until its list changes. */
  otherParty(keep, gone = []) {
    const me = L.key(this.me);
    /* The game has told who is in the party since we started, and it tells who leaves: they are all in it from the start,
       except who was removed by hand (24 December 2026: three stood in the list and the fourth only under "From last time") */
    if (this.live && !this.run.guest && this.partyNow.length) {
      const names = keep.map(x => x.name).filter(n => L.key(n) !== me), away = gone.filter(([k]) => this.partyNow.some(n => L.key(n) === k)); if (names.length) this.lastParty = names;
      for (const k in this.run.members) if (k !== me) delete this.run.members[k];
      this.outFor = null; this.run.leadFor = null; this.partyNo++; this.partyOf = this.partyNow; this.out = new Set(away.map(([k]) => k)); away.forEach(([k, x]) => { this.run.members[k] = { ...x, ready: null, old: true }; });
      return this.partyNow.forEach(n => this.member(n, 'in', true));
    }
    const last = keep.filter(x => L.key(x.name) !== me).map(x => x.name), moved = !this.run.guest && this.outFor === null && this.partyNow.length && last.length && !this.meets(this.partyNow, last); if (last.length) this.lastParty = last;
    for (const k in this.run.members) if (k !== me) delete this.run.members[k];
    this.out = new Set(); this.outFor = null; this.run.leadFor = null; this.partyNo++;
    if (moved) { this.partyOf = this.partyNow; return this.partyNow.forEach(n => this.member(n, 'in', true)); }
    this.partyOf = []; this.outFor = this.partyNow.map(L.key).sort().join(); last.concat(this.partyNow).forEach(n => this.out.add(L.key(n)));
  }
  member(name, status, synced) {
    const k = L.key(name), m = this.run.members[k]; if (!k || (synced && this.out.has(k))) return;   // taken out by the host: the party list does not put them back
    this.out.delete(k);
    if (!m) this.run.members[k] = { name: String(name), status, share: !this.never[k], synced: !!synced }; else if (!synced) Object.assign(m, { status, synced: false });
  }
  /* "done" in the game's chat ticks that person off. Nothing said is kept. */
  saidDone(code, p) {
    if (this.step !== 'take' || !p || code < 73 || code > 75) return;
    const name = code === 73 ? p[1] : p[0], text = code === 73 ? p[2] : code === 74 ? p[1] : p[3] || p[2];
    if (typeof name !== 'string' || typeof text !== 'string' || !DONE_LINE.test(text)) return;
    const ok = this.saysDone(name, /ready|rdy/i.test(text)), k = L.key(name); if (this.run.members[k]) this.say(ok ? 'Done by party chat:' : 'Done in party chat, not counted (not their turn, or done already):', k);
  }
  /* pressed on their own page: only while it is their turn */
  saysLater(key) { if (this.step !== 'take' || (this.run.turn || {}).key !== key || !this.after(key)) return false; this.later(key); this.changed(); return true; }
  /* pressed on their own page, “I take nothing, skip me” or “I'm done”: it counts also when it is not their turn, as when the
     leader marks them done. Before 25 December 2026 it showed nothing, and their turn still came */
  doneSelf(key) {
    const m = this.run.members[key], turn = (this.run.turn || {}).key; if (this.step !== 'take' || !turn || key === turn) return this.saysDone(key);
    if (!m || m.status !== 'in' || m.ready) return false; this.saysDone(key); m.ready = this.now(); this.changed(); return true;
  }
  saysDone(name, onlyReady) {
    const k = L.key(name), m = this.run.members[k], turn = (this.run.turn || {}).key;
    if (this.step === 'take' && m && m.status === 'in' && turn && k !== turn && !onlyReady) { this.spoke[k] = this.now(); this.changed(); }   // not their turn: maybe the wrong one was chosen
    if (this.step !== 'take' || !m || m.status !== 'in' || m.ready || (turn && (k !== turn || onlyReady))) return false;
    m.ready = this.now(); this.changed(); return true;
  }

  /* ── opening the chests ────────────────────────────────────────── */
  idOf(index) { return (this.items.get(index) || {}).id || 'UNKNOWN_' + index; }
  nameOf(id) { const ench = id.split('@')[1]; return (this.items.name(id) || id) + (ench ? ' .' + ench : ''); }
  /* price false: only looked into. What lies in a private chest never sets the price of the loot (found 25 December 2026) */
  bag(slots, price = true) {
    const o = {}, worth = {}, mix = this.lastMix = {};
    for (const x of slots) { const id = this.idOf(x.index); o[id] = (o[id] || 0) + x.n; if (x.v > 0) { const m = mix[id] || (mix[id] = {}); m[x.v] = (m[x.v] || 0) + x.n; const w = worth[id] || (worth[id] = [0, 0]); w[0] += x.v * x.n; w[1] += x.n; } }
    for (const id in worth) worth[id] = Math.round(worth[id][0] / worth[id][1]); if (price) Object.assign(this.gamePrice, worth); this.lastWorth = worth;
    return o;
  }
  /* SCANNING HAS A START AND AN END (asked for on 25 December 2026: “if I accidentally open my bank that might be added so the scanning of
     chests need to have an end”). Off: nothing gets in. On: every chest that is opened gets in by itself, also on an island,
     where many a party splits its loot; only a bank waits for a yes. Locked: what is in counts, and nothing new gets in. Whatever stays
     out is said, with a button to add it */
  scanning() { return this.step === 'scan' ? 'on' : this.step === 'party' ? 'off' : this.step === 'take' && this.more ? 'on' : 'locked'; }
  bank_(c) { return c.name === 'Bank'; }
  private_(c) { return this.bank_(c) || /@ISLAND@/.test(c.place || ''); }   // before scanning begins: only a question while it is open
  /* opened: an empty one has nothing to add, and that is said too. A no holds until the chests are locked, or until scanning starts again */
  looked_(c) { const on = this.scanning() === 'on', old = this.chests[c.guid]; this.bare = on && !old && !c.unread && !c.slots.length ? c.name || 'That chest' : ''; if ((on || !old || !old.firm) && old && !old.counts && !this.left[c.guid]) old.said = old.dropped = old.firm = false; if (this.bare) this.changed(); }
  goesIn(k) { const c = this.chests[k]; if (!this.calm || this.scanning() !== 'on' || this.step !== 'take' || !c || this.left[k] || c.unread || c.said || c.dropped || c.away || this.bank_(c)) return; this.act({ do: 'addChest', chest: k }); }
  waits(k) { return !!this.chests[k] && !this.left[k]; }
  sawChest(c) {
    const old = this.chests[c.guid], items = this.bag(c.slots, false), going = this.step === 'take' || this.step === 'done';
    /* the first look is kept until the yes: shortly before a split, and all through it */
    const keep = !!(old && old.first && (old.hold || this.calm && this.step === 'scan' && old.counts || (going ? old.firstAt >= this.lockedAt - SOON : this.now() - old.firstAt < SOON))), worth = keep ? { ...old.worth, ...this.lastWorth } : this.lastWorth;
    /* a named one in another place than the first (a chest looked into in town meanwhile) does not count by itself either */
    const place = old ? old.place : this.here, first = Object.values(this.chests).find(x => x.counts && x.place), away = !old && !!(place && first && first.place !== place);
    /* a chest somebody gave a name to counts by itself. The bank tab and nameless ones may be private: the host ticks them */
    this.chests[c.guid] = { name: c.name, items, unread: c.unread, place, away: old ? old.away : away, late: old ? old.late : this.step === 'take', counts: old ? old.counts : this.calm ? this.step === 'scan' && !away && !this.bank_(c) : !away && !!(c.known && c.name && c.name !== 'Bank'), no: old ? old.no : Object.keys(this.chests).length + 1, worth, mix: keep ? old.mix : this.lastMix, nowMix: this.lastMix, at: this.now(), said: !!(old ? old.said : this.step === 'take' && c.name === 'Bank' && this.run.noBank), first: keep ? old.first : items, firstAt: keep ? old.firstAt : this.now(), hold: keep && !!old.hold, kept: keep ? old.kept : undefined, ...(this.calm && old && old.dropped ? { dropped: true } : {}) }; if (this.chests[c.guid].counts) Object.assign(this.gamePrice, worth);
    /* the chest opened last, when it only counts once the host says so: its button is the next step (2026-12-23) */
    this.asking = this.chests[c.guid].counts || old && (old.said || old.dropped) ? '' : c.guid; if (old && (old.said || old.dropped)) this.chests[c.guid].said = true;
    this.changed();
  }
  /* the chests that wait for a yes or a no, the one to answer first. Every one of them keeps its question while scanning: on
     24 December 2026 a chest with a million in it lost its question when the next one was opened, and was left out without a word */
  unanswered() {
    /* on its own page: every chest looked into in the last ten minutes that has no answer yet, the last one first */
    if (this.calm && this.step !== 'scan') return Object.keys(this.chests).filter(k => { const c = this.chests[k]; return !this.left[k] && !c.said && !c.dropped && !c.counts && (this.now() - c.at < 600e3 && !(this.step === 'party' && this.private_(c)) || this.reader.open.has(k)) && (c.unread || Object.keys(c.items).length > 0); }).sort((a, b) => this.chests[b].at - this.chests[a].at);
    const last = this.chests[this.asking]; if (this.step !== 'scan') return last && !last.counts && !last.said && !(this.step === 'take' && last.unread) ? [this.asking] : [];
    const l = Object.keys(this.chests).filter(k => { const c = this.chests[k]; return !c.counts && !c.said && !c.dropped && (!c.away || k === this.asking) && (c.unread || Object.keys(c.items).length > 0); });
    return l.includes(this.asking) ? [this.asking, ...l.filter(k => k !== this.asking)] : l;
  }
  counted() { return Object.keys(this.chests).filter(k => this.chests[k].counts); }
  pot() {
    if (this.step === 'take' || this.step === 'done') return this.base;
    const o = {}; this.counted().forEach(k => { const c = this.chests[k].items; for (const id in c) o[id] = (o[id] || 0) + c[id]; }); return o;
  }

  /* ── MEMBERS WHO RUN THE PROGRAM TOO ───────────────────────────────
     Each one's own game says what they took, so that is certain, and it settles who took what.
     What this host sees in the chests is the double check, and the whole method for those
     without the program. A report is always the member's complete list: sending it twice, late,
     or after a lost connection changes nothing.
     rep: { on, log: [{ i, c: tag, id, n (minus = put back), ts }], since, opened: [tag] } */
  tags(room) { return this.step === 'scan' ? this.counted().map(k => tagOf(room, k)) : Object.keys(this.left).map(k => tagOf(room, k)); }
  report(room, key, rep) {
    if (this.step !== 'take' && this.step !== 'done' || !this.run.members[key] || key === L.key(this.me)) return;
    if (!Object.hasOwn(this.run.members, key)) return;   // what comes in here was typed by somebody else's program: only names and items that are really there
    const of = Object.create(null); Object.keys(this.left).forEach(k => { of[tagOf(room, k)] = k; });
    const log = (Array.isArray(rep.log) ? rep.log : []).slice(-1500).filter(x => x && of[x.c] && Object.hasOwn(this.base, x.id) && Number.isInteger(x.n) && x.n && Math.abs(x.n) < 1e6 && typeof x.id === 'string' && typeof x.i === 'string').map(x => ({ i: key + ':' + x.i, c: of[x.c], id: x.id, n: x.n, ts: x.ts })).filter(x => x.ts >= (this.since[x.c] || this.lockedAt));
    this.reports[key] = { on: !!rep.on, at: rep.at === undefined ? this.now() : rep.at, since: rep.since, log, opened: (Array.isArray(rep.opened) ? rep.opened : []).slice(0, 100).filter(t => of[t]).length }; this.dirty = true;
  }
  /* before the lock there is nothing to report yet: main.js says whose program is connected */
  /* PART OF THE PARTY HAS THE PROGRAM. What the chests lost and nobody reported was taken by
     somebody without it. Is that one person, it is theirs. Are they several, it can only be one of
     them: they take turns, or the page asks. Somebody whose connection is gone counts as without,
     and nothing is said before everybody with the program has been heard from after it was gone. */
  has(k) { return !!(this.programs || {})[k] || this.covered(k); }
  noNeedForTurns() { const o = this.others(), w = o.filter(x => !this.has(x.key)).length; return w < o.length && w < 2; }
  without() { return this.others().filter(o => !this.covered(o.key)); }
  /* listening all the time the thing can have gone in: from the last look into that chest until now */
  heardSince(x) { return this.others().every(o => { const r = this.reports[o.key]; return !this.covered(o.key) || r.at > x.ts + 1500 && (r.since || 0) <= (x.from || x.ts); }); }
  next(after) { const m = this.run.members, some = !this.calm && this.others().some(o => this.has(o.key)), me = L.key(this.me); const list = some ? Object.fromEntries(Object.entries(m).filter(([k, x]) => x.later || k !== me && !this.has(k)))  : m;
    const row = this.inRow(L.turns({ members: list })), go = l => { const i = l.map(r => r.key).indexOf(after), n = l.slice(i + 1).concat(l.slice(0, i + 1)).find(r => r.key !== after && !this.run.members[r.key].ready); return n ? { key: n.key, name: n.name } : { done: true }; };
    /* the host goes last if they want to: only when nobody else is left is it their turn */
    if (this.run.last && list[me]) { const t = go(row.filter(r => r.key !== me)); if (t.key) return t; } return go(row); }
  /* THE ORDER the host or the party leader put people in, by dragging or with the arrows. Whoever is not in it stands behind: as they came in the program, by name on the control page of before */
  inRow(l) { const o = this.run.order || [], me = L.key(this.me), come = this.calm ? Object.keys(this.run.members) : [], at = k => { const i = o.indexOf(k); return (i < 0 ? 1000 + come.indexOf(k) : i) + (this.run.last && k === me && (this.run.turn || {}).key !== me ? 5000 : 0); }; return [...l].sort((a, b) => at(a.key) - at(b.key) || (a.key < b.key ? -1 : 1)); }
  order(keys) { const m = this.run.members, all = this.inRow(Object.keys(m).filter(k => m[k].status === 'in' && (this.calm || m[k].share !== false)).map(key => ({ key }))).map(x => x.key), first = [...new Set(keys)].filter(k => all.includes(k)); this.run.order = first.concat(all.filter(k => !first.includes(k))); if (this.run.order.filter(k => m[k].share !== false).pop() !== L.key(this.me)) this.run.last = false; }
  /* THE ROW IS READ AS THE ORDER THEY TAKE IN: who is done, who takes now, who comes after that. Pressing a name in the
     middle left the others standing in front, as if they had taken already (2026-12-23) */
  line() {
    const m = this.run.members, me = L.key(this.me), k = (this.run.turn || {}).key, some = !this.calm && this.others().some(o => this.has(o.key)), row = this.inRow(this.sharers().map(key => ({ key }))).map(x => x.key), open = row.filter(x => x === k || !m[x].ready);
    const wait = open.filter(x => !some || x === k || m[x].later || x !== me && !this.has(x)), i = wait.indexOf(k), l = wait.slice(i).concat(wait.slice(0, i)); if (this.run.last && k !== me && l.includes(me)) l.push(...l.splice(l.indexOf(me), 1));
    return i < 0 ? row : [...row.filter(x => !open.includes(x)), ...l, ...open.filter(x => !wait.includes(x))];
  }
  /* who takes after somebody who lets others go first. Nobody, when they are the last one left */
  after(key) { const n = this.next(key); return n.key && n.key !== key && this.run.members[n.key] ? n : null; }
  later(key) {
    const n = this.after(key); if (!n) throw new Error('Nobody else is waiting for a turn.'); this.flush();
    if (!(this.run.last && key === L.key(this.me))) { const l = this.inRow(this.sharers().map(k => ({ key: k }))).map(x => x.key).filter(k => k !== key), last = this.run.last; l.splice(l.indexOf(n.key) + 1, 0, key); this.order(l); this.run.last = last; }
    this.run.members[key].later = true; this.setTurn({ ...n });   // promised to come again, also to somebody who would not need a turn
  }
  move(key, to) {
    const l = this.inRow(this.sharers().map(k => ({ key: k }))).map(x => x.key), i = l.indexOf(key), t = this.run.turn || {}; if (i < 0) return;
    if (to === 'up' || to === 'down') { const j = i + (to === 'up' ? -1 : 1); if (j < 0 || j >= l.length) return; l[i] = l[j]; l[j] = key; }
    else { l.splice(i, 1); l.splice(to === 'last' ? l.length : t.key && t.key !== key ? l.indexOf(t.key) + 1 : 0, 0, key); if (to === 'next' && this.run.members[key]) { if (t.key !== key) this.run.members[key].ready = null; } } this.order(l);
  }
  /* PUT IN AFTER IT WAS LOCKED: what is in the chests now and was not when the split began. It is
     not in anybody's share until the host says so (2026-12-23: 71 items worth 566,000 came late) */
  added() {
    const o = {}; if (this.step !== 'take') return o; const now = this.nowIn(), got = {}; Object.values(this.run.takes || {}).forEach(t => { got[t.id] = (got[t.id] || 0) + t.n; });
    for (const id in now) { const n = now[id] + (got[id] || 0) - (this.base[id] || 0) - ((this.run.notLoot || {})[id] || 0); if (n > 0 && now[id] > 0) o[id] = Math.min(n, now[id]); } return o;
  }
  /* one person has far more than a share while others have nothing: perhaps the turn stayed on them
     while the others took (2026-12-23: 2.1 million on one name, three people with 0) */
  much(s) {
    if (this.step !== 'take' && this.step !== 'done' || this.paid() || !(s.share > 0)) return null; const l = s.people.filter(p => p.share), none = l.filter(p => !p.value), ok = this.run.muchOk || {};
    const p = none.length && l.filter(p => !p.exact && p.value > s.share * 1.5 && p.value > (ok[p.key] || 0) * 1.1).sort((a, b) => b.value - a.value)[0];
    return p ? { key: p.key, name: p.name, value: p.value, none: none.filter(x => x.key !== p.key).map(x => x.name) } : null;
  }
  /* whose turn it is goes over the share: perhaps the next name was forgotten. Asked at once, with the last thing they got */
  still(s) {
    const t = this.step === 'take' && this.run.turn, p = t && t.key && s.people.find(x => x.key === t.key); if (!p || p.exact || !(s.share > 0) || p.value <= s.share * 1.1 || s.people.filter(x => x.share).length < 2) return null;
    const ok = (this.run.muchOk || {})[p.key] || 0; if (ok && p.value <= ok + s.share * 0.25) return null; const x = s.takes.find(x => x.by === p.key && !x.hand); return x && x.ts >= t.at ? { key: p.key, name: p.name, take: x.key } : null;
  }
  covered(k) { const r = this.reports[k]; return !!(r && r.on); }
  takeReports() {
    for (const k in this.reports) if (k !== L.key(this.me)) for (const x of this.reports[k].log) {
      if (this.applied.has(x.i)) continue; this.applied.add(x.i); const c = this.left[x.c]; if (!c || !Object.hasOwn(this.base, x.id)) continue;
      // a chest in view, or read since, already shows it; a closed one is only known through the report
      if (this.reader.open.has(x.c) || x.ts <= (this.readAt[x.c] || 0)) continue;
      c[x.id] = (c[x.id] || 0) - x.n; if (!c[x.id]) delete c[x.id];   // may be under zero for a moment: reports of two people can come in the wrong order
      if (x.n > 0) { const n = this.run.members[k].status === 'in' ? this.run.members[k].name : '?'; if (this.where) (this.where[x.id] || (this.where[x.id] = new Set())).add(x.c); this.note(this.theirs[n] || (this.theirs[n] = {}), x.id, x.n); }
    }
  }
  /* The names, put right by the reports. Guesses give way to them; what the host named by hand stays. */
  nameByReports() {
    const takes = this.run.takes || {}, me = L.key(this.me), t = this.now(); this.short = {}; this.own.settle();
    const had = (this.reports[me] || { log: [] }).log, known = new Set(had.map(x => x.i));
    if (this.hostOut()) delete this.reports[me]; else this.reports[me] = { on: true, since: 0, log: had.concat(this.own.log.filter(x => !known.has(x.i) && x.ts >= (this.since[x.c] || this.lockedAt) && this.left[x.c])) };
    const reporters = Object.keys(this.reports).filter(k => this.run.members[k] && (k === me || this.run.members[k].status === 'in'));
    const without = this.without(), rest = without.length === 1 ? without[0].name : '';
    const part = (k, n) => { const x = takes[k]; if (n >= x.n) return k; x.n -= n; const nk = x.ts + '_' + this.seq++; takes[nk] = { ...x, n }; return nk; };
    for (const id of new Set(Object.values(takes).map(x => x.id).concat(reporters.flatMap(k => this.reports[k].log.map(x => x.id))))) {
      const of = f => Object.keys(takes).filter(k => takes[k].id === id && f(takes[k])).sort((a, b) => takes[b].ts - takes[a].ts), need = {}, spare = [];
      of(() => true).forEach(k => { takes[k].sure = false; });
      for (const r of reporters) {
        let n = Math.max(0, this.reports[r].log.reduce((a, x) => a + (x.id === id ? x.n : 0), 0));
        of(x => L.key(x.by) === r).forEach(k => { if (n > 0) { const u = part(k, n); takes[u].sure = true; n -= takes[u].n; if (u !== k) spare.push([k, r]); } else spare.push([k, r]); });
        need[r] = n;
      }
      for (const r of reporters) for (const k of of(x => !x.by && !x.hand).concat(of(x => x.by && !x.sure && !x.hand && L.key(x.by) !== r))) {
        if (!need[r]) break; const u = part(k, need[r]); takes[u].by = this.run.members[r].name; takes[u].sure = true; need[r] -= takes[u].n;
      }
      for (const r of reporters) if (need[r]) this.short[r] = (this.short[r] || 0) + need[r];
      // their own program did not see them take it, and it was listening: then it was somebody else
      for (const [k, r] of spare) { const x = takes[k]; if (x && !x.sure && !x.hand && L.key(x.by) === r && this.reports[r].on && x.ts > this.reports[r].since && t - x.ts > LATE) x.by = rest && this.heardSince(x) ? rest : ''; }
    }
    if (rest) Object.values(takes).forEach(x => { if (!x.by && !x.hand && !x.gap && this.heardSince(x)) x.by = rest; });
  }

  /* gone, and no name for it: only after the reports had time to come in */
  unnamed() { const wait = this.others().some(o => this.covered(o.key)); return Object.keys(this.run.takes || {}).filter(k => { const x = this.run.takes[k]; return !x.by && !x.lost && (!wait || this.now() - x.ts > LATE); }); }

  /* ── who took it ───────────────────────────────────────────────── */
  sharers() { return Object.keys(this.run.members).filter(k => this.run.members[k].status === 'in' && this.run.members[k].share !== false); }
  others() { const me = L.key(this.me); return this.sharers().filter(k => k !== me).map(k => ({ key: k, name: this.run.members[k].name })); }
  /* The game names nobody. Whose turn it is wins; then the only other one in sight, or the only
     other one there is. Anything else stays without a name, and the page asks. */
  taker() {
    const t = this.run.turn, me = L.key(this.me), all = this.others(), here = this.near.sure ? all.filter(o => this.near.sees(o.key, L.key)) : [];
    if (t && t.key && t.key !== me) return this.covered(t.key) ? '' : t.name;   // their own program will say so in a moment
    if (all.some(o => this.covered(o.key))) return '';   // the reports first: see nameByReports
    return here.length === 1 ? here[0].name : all.length === 1 ? all[0].name : '';
  }
  noteTurn() { const t = this.run.turn, k = (t && t.key) || '', h = this.hist; if (!h.length || h[h.length - 1].key !== k) h.push({ key: k, name: (t && t.name) || '', at: this.now() }); if (h.length > 60) h.shift(); }
  /* Missing from a chest that was closed: from whoever's turn it was since it was last read. */
  takerSince(ts) {
    const me = L.key(this.me), h = this.hist; let i = h.length - 1; while (i > 0 && h[i].at > ts) i--;
    const names = [...new Set(h.slice(Math.max(0, i)).filter(x => x.key && x.key !== me).map(x => x.name))];
    if (names.length) return names.length === 1 && !this.covered(L.key(names[0])) ? names[0] : '?';
    return this.taker();
  }
  /* who can have taken what has no name: whoever had a turn since that chest was last read. For the page to offer first */
  among(t) { if (!t || !t.from || t.gap) return []; const h = this.hist, me = L.key(this.me); return [...new Set(h.filter((x, i) => x.key && x.key !== me && x.at <= t.ts && (i === h.length - 1 || h[i + 1].at > t.from)).map(x => x.key))]; }
  noteSeen() { this.others().forEach(o => { if (this.near.sees(o.key, L.key)) this.seen[o.key] = this.now(); }); }

  put(key, index, n, v) { const c = this.left[key], id = this.idOf(index), m = v && ((this.chests[key] || {}).nowMix || {}); if (!c) return false; if (m) { const o = m[id] || (m[id] = {}); o[v] = Math.max(0, (o[v] || 0) + n); if (!o[v]) delete o[v]; } c[id] = Math.max(0, (c[id] || 0) + n); if (!c[id]) delete c[id]; this.dirty = true; return true; }
  note(bag, id, n) { bag[id] = (bag[id] || 0) + n; }
  flush() {
    if (this.step !== 'take') return;
    for (const d of this.reader.settle()) { const key = d.gone || d.into; this.readAt[key] = this.now(); this.ops.push({ t: d.gone ? 'gone' : 'into', key, item: { ...d.item }, by: d.gone ? this.taker() : '', own: !!d.mine }); }
    const where = this.where = {}, out = (id, k) => { (where[id] || (where[id] = new Set())).add(k); };
    let from = this.now(); for (const o of this.ops.splice(0)) {
      const theirs_ = o.by && (this.theirs[o.by] || (this.theirs[o.by] = {}));
      if (o.t === 'open') {
        if (!this.left[o.key]) continue;
        if (!o.was && !!o.unread !== !!this.again[o.key]) { this.again[o.key] = !!o.unread; this.changed(); }
        if (o.unread) continue;
        const was = this.left[o.key], gap = this.gap[o.key], theirs = gap ? this.theirs[GAP] || (this.theirs[GAP] = {}) : theirs_; this.left[o.key] = this.bag(o.slots); if (this.chests[o.key]) this.chests[o.key].nowMix = this.lastMix; this.dirty = true; if (gap) { delete this.gap[o.key]; this.changed(); }
        const look = this.look && this.look.chests.includes(o.key) ? this.look : null; let to = theirs;
        if (look) { look.chests = look.chests.filter(k => k !== o.key); this.changed(); if (!look.chests.length) this.look = null;
          if (o.by === '?' && !gap && this.fits(look, was, this.left[o.key], o)) to = this.theirs[look.name] || (this.theirs[look.name] = {}); }
        if (to) for (const id in was) { const n = was[id] - (this.left[o.key][id] || 0); if (n > 0) this.note(to, id, n); }
        for (const id in was) if (was[id] > (this.left[o.key][id] || 0)) out(id, o.key);
        for (const id in was) if (was[id] > (this.left[o.key][id] || 0) && o.from < from) from = o.from;
      }
      else if (o.t === 'now') { const was = this.left[o.key]; if (!was) continue; this.left[o.key] = o.items; this.readAt[o.key] = this.now(); this.dirty = true; for (const id in was) { const n = was[id] - (o.items[id] || 0); if (n > 0) out(id, o.key); if (n > 0) this.note(this.theirs['?'] || (this.theirs['?'] = {}), id, n); } if (o.from < from) from = o.from; }
      else if (o.t === 'into') { if (this.put(o.key, o.item.index, o.item.n, o.item.v) && o.own) this.note(this.back, this.idOf(o.item.index), o.item.n); }
      else if (o.t === 'gone') { out(this.idOf(o.item.index), o.key); if (this.put(o.key, o.item.index, -o.item.n, o.item.v) && theirs_) this.note(theirs_, this.idOf(o.item.index), o.item.n); }
      else for (const x of o.list) if (out(this.idOf(x.index), o.from), this.put(o.from, x.index, -x.n, x.v) && !this.put(o.to, x.index, x.n, x.v)) this.note(this.mine, this.idOf(x.index), x.n);
    }
    this.takeReports(); const late = Object.keys(this.reports).length > 1 && this.now() - (this.lateAt || 0) > 2000;
    if (!this.dirty && !late) return; this.lateAt = this.now();
    this.dirty = false; const now = this.nowIn(), other = this.taker(), takes = this.run.takes || (this.run.takes = {});
    const r = reconcile(this.base, now, takes, this.mine, this.theirs, other, this.back, this.me);
    for (const a of r.add) takes[this.now() + '_' + this.seq++] = { ...(a.by === GAP ? { gap: true } : {}), ...(where[a.id] && where[a.id].size === 1 ? { c: [...where[a.id]][0] } : {}), by: a.me ? this.hostOut() ? '' : this.me : a.by === '?' || a.by === GAP ? '' : a.by || other, id: a.id, name: this.nameOf(a.id), n: a.n, ts: this.now(), from, sure: !!a.me };
    for (const c of r.cut) if (c.n) takes[c.key].n = c.n; else delete takes[c.key];
    this.mine = {}; this.theirs = {}; this.back = {}; this.nameByReports(); this.values_();
    const now2 = JSON.stringify([takes, this.short, this.unnamed().length]); if (now2 !== this.said) { this.said = now2; this.changed(); }
  }
  /* splitting for others without a cut: what the host takes out is for somebody else, so the page asks */
  hostOut() { return !!this.run.guest && !(this.run.host && this.run.host.pct > 0); }
  /* what is still in there of the loot: things somebody said no to do not count */
  lootIn() { const now = this.nowIn(), no = this.run.notLoot || {}; for (const id in no) if (now[id]) now[id] = Math.max(0, now[id] - no[id]); return now; }
  nowIn() { const now = {}; Object.values(this.left).forEach(c => { for (const id in c) now[id] = (now[id] || 0) + c[id]; }); return now; }
  /* TURNS: one press moves the turn on, always and at once. Until version 28 it first waited until every closed chest had been
     opened once more, and that looked like a dead button (25 December 2026). What somebody took out of a closed chest shows when
     it is opened again: it is theirs when nobody else had a turn since, and else the page asks. unopened: only said, never waited for */
  stepTurn() {
    const t = this.run.turn, key = t && t.key, m = key && this.run.members[key];
    if (key && (!m || m.ready || m.status !== 'in' || m.share === false)) { this.flush(); this.setTurn({ ...this.next(key) }); }
    const done = Math.max(0, ...this.without().map(o => this.run.members[o.key].ready || 0)), left = Object.keys(this.left).filter(k => !this.reader.open.has(k) && Object.keys(this.left[k]).length && (this.readAt[k] || 0) < done);
    if (left.join() !== this.unopened.join()) { this.unopened = left; this.changed(); }
  }
  /* THE LAST LOOK AFTER A TURN (27 December 2026: 16 things worth 584,393 went out of a chest that was closed on the host's screen while one had
     the turn and then the next, so they got no name). The turn moves on at once, as always. The page says which chest to open now, and what is
     gone from it is for the one who was done, as long as it is soon, and not more than somebody can have taken. Else the page asks. */
  shut() { return Object.keys(this.left).filter(k => !this.reader.open.has(k) && Object.keys(this.left[k]).length && !((this.readAt[k] || 0) > ((this.run.turn || {}).at || 0) && this.now() - this.readAt[k] <= FRESH) && !(this.gap || {})[k]); }
  /* said while somebody else has the turn: which chests to open once before it goes on, so everything gets the right name */
  before_() { const k = (this.run.turn || {}).key; return this.step === 'take' && k && k !== L.key(this.me) && !this.covered(k) && !this.look ? this.shut() : []; }
  toLook(t) {
    const old = this.hist.length && this.hist[this.hist.length - 1], me = L.key(this.me), m = old && this.run.members[old.key], from = old && old.at; if (this.step !== 'take' || old && t && old.key === t.key) return; const was = this.look; this.look = null;
    if (!old || !old.key || old.key === me || !m || m.status !== 'in' || this.covered(old.key)) { if (was && old && !old.key) this.look = was; return; }
    const l = this.shut();
    if (this.now() - from <= 2000) this.look = was; else if (l.length) this.look = { key: old.key, name: m.name, at: this.now(), chests: l };
  }
  /* soon after the turn, only those two had one, and with it they are not far over their share */
  fits(look, was, now, o) {
    const cur = (this.run.turn || {}).key || '', h = this.hist; if (!o.at || o.at - look.at > QUICK) return false;
    let i = h.length - 1; while (i > 0 && h[i].at > o.from) i--; if (h.slice(i).some(x => x.key && x.key !== look.key && x.key !== cur && x.key !== L.key(this.me))) return false;
    let v = 0; for (const t of Object.values(this.run.takes || {})) if (t.by && L.key(t.by) === look.key) v += this.price(t.id) * t.n; for (const id in was) v += Math.max(0, was[id] - (now[id] || 0)) * this.price(id);
    const s = this.result().run.split; return !s || !(s.share > 0) || v <= s.share * 1.1;
  }
  setTurn(t) { this.toLook(t); this.run.turn = t && (t.key || t.done) ? { ...t, at: this.now() } : null; if (t && this.run.members[t.key]) delete this.run.members[t.key].later; this.noteTurn(); this.changed(); }
  /* A closed chest tells nobody anything. Which ones were not looked at after those without the program were done: they are
     said on the last page, and nothing waits for them. Only names that are on their way are waited for, a few seconds */
  stale() {
    const gap = Object.keys(this.gap).filter(k => !this.reader.open.has(k)), w = this.without().map(o => this.run.members[o.key]); if (!w.length) return gap;
    const from = w.every(m => m.ready) ? Math.max(...w.map(m => m.ready)) : this.closing || this.now();
    return Object.keys(this.left).filter(k => gap.includes(k) || Object.keys(this.left[k]).length && !this.reader.open.has(k) && (this.readAt[k] || 0) < from);
  }
  waiting() { const u = this.unnamed(), takes = this.run.takes || {}; return Object.keys(takes).some(k => !takes[k].by && !takes[k].lost && !u.includes(k)); }
  close() { this.flush(); this.late = this.stale(); this.step = 'done'; if (this.calm) this.more = false; this.endedAt = this.now(); this.closing = 0; this.run.turn = null; this.changed(); }
  stepClose() { if (this.closing && !this.waiting()) this.close(); }
  /* the last look into a chest, after it was settled and before anybody has paid: the names and the payments are put right.
     Only the first look counts. What goes out later is somebody taking what is left, and that is not loot any more */
  lastLook(c) {
    if (this.paid()) return; if (c.unread) return; this.late = this.late.filter(k => k !== c.guid); this.reader.settle(); this.ops = [{ t: 'open', key: c.guid, slots: c.slots, unread: 0, from: this.readAt[c.guid] || this.lockedAt, by: this.takerSince(this.readAt[c.guid] || 0) }];
    this.readAt[c.guid] = this.now(); this.looked = this.now(); this.reckon();
  }
  /* the sums once more, on the last page: also some seconds after the look, as the others' programs are heard a little later */
  reckon() { this.step = 'take'; try { this.flush(); } finally { this.step = 'done'; } this.changed(); }
  tick() { const say = JSON.stringify(this.leadState()); if (say !== this.leadSaid) { this.leadSaid = say; this.changed(); } this.forgetParty(); if (this.step === 'done' && this.looked && !this.paid()) { if (this.now() - this.looked > LATE + 4000) this.looked = 0; this.reader.settle(); this.reckon(); } if (this.step !== 'take') return; this.noteSeen(); this.flush(); const sh = this.before_().join(); if (sh !== this.shutSaid) { this.shutSaid = sh; this.changed(); } this.stepTurn(); this.stepClose(); }

  /* ── what the host presses ─────────────────────────────────────── */
  /* pressed from another page, which says what it was looking at. Not when that has changed meanwhile */
  /* whose turn it is only matters for a press about the turn: a share, the order or who took what stays right when the turn moves meanwhile */
  same(see, what) { const t = this.run.turn || {}; return see.id === this.id && see.step === this.step && (/^(share|order|move|took|tookAll|given|paid|rest)$/.test(what || '') || (see.turn || '') === (t.key || (t.done ? '-' : ''))); }
  runner() { return (this.run.runner || {}).key || ''; }
  /* somebody always leads: the member it was given to, else the host. It never moves to another member by itself */
  leader() { const m = this.run.members[this.runner()]; return m ? { key: this.runner(), name: m.name, host: false } : { key: L.key(this.me), name: this.me, host: true }; }
  leadGone(name) { const k = this.runner(), m = k && this.run.members[k]; if (!k || !name && m && m.status === 'in') return; this.run.leadLeft = name || (m || {}).name || this.run.runner.name || ''; this.run.leftAt = this.now(); this.run.runner = null; this.run.leadNews = null; const a = this.run.leadAsk; if (a && a.by === L.key(this.me) && a.key === a.by) this.run.leadAsk = null; }
  leadLeft() { return this.run.leadLeft && this.now() - (this.run.leftAt || 0) < 120e3 ? this.run.leadLeft : ''; }   // news for two minutes, not for the rest of the evening
  /* THE LEAD IS ASKED FOR, never taken from somebody who is here (2026-12-22). The leader says yes or no, or passes it on
     themself. So that no split gets stuck, the host may go on without an answer when the leader is not connected, or has not
     answered for a minute, and everybody sees that it happened. leaderHere() is told by the program (app/main.js) */
  leaderHere() { return this.leader().host || !!(this.isHere && this.isHere(this.runner())); }
  leadLate() { const a = this.run.leadAsk; return !!a && this.now() - a.at >= 60e3; }
  isIn(k) { return k === L.key(this.me) || Object.hasOwn(this.run.members, k) && this.run.members[k].status === 'in'; }
  nameKey(k) { return k === L.key(this.me) ? this.me : (this.run.members[k] || {}).name || ''; }
  setLead(key, why) { const n = this.nameKey(key); this.run.runner = key === L.key(this.me) ? null : { key, name: n, at: this.now() }; this.run.leadAsk = this.run.leadNo = null; this.run.leadLeft = ''; this.run.leadFor = this.gameLead; this.run.leadNews = why ? { text: why, at: this.now() } : null; }
  askLead(by, key) {
    const now = this.leader(), me = L.key(this.me); if (!this.isIn(by) || !this.isIn(key)) throw new Error('They are not in this split.'); if (key === now.key) { if (by === now.key) this.run.leadFor = this.gameLead; return; }
    if (by === now.key) return this.setLead(key, by === me ? '' : now.name + ' passed the lead on to ' + this.nameKey(key) + '.');
    if (by === me && !this.leaderHere()) return this.setLead(key, key === me ? this.nameKey(key) + ' is the party leader again.' : now.name + ' is not on the party page, so ' + this.nameKey(key) + ' is the party leader now.');
    const a = this.run.leadAsk, no = this.run.leadNo; if (a && a.by !== by) throw new Error(this.nameKey(a.by) + ' has already asked. Wait for the answer.');
    if (no && no.by === by && this.now() - no.at < 60e3) throw new Error(now.name + ' has just said no. You can ask again in a minute.'); if (a && a.key === key) return; this.run.leadAsk = { key, by, at: this.now() };
  }
  /* the answer: by the leader, or by the host when the leader is not here or too late */
  answerLead(by, key, yes) {
    const a = this.run.leadAsk, now = this.leader(), free = by === L.key(this.me) && (!this.leaderHere() || this.leadLate()); if (!a || a.key !== key || !this.isIn(key)) throw new Error('That question is gone.'); if (by !== now.key && !free) throw new Error('Only ' + now.name + ' can say that.');
    if (yes) return this.setLead(key, by === now.key ? now.name + ' said yes: ' + this.nameKey(key) + ' is the party leader now.' : now.name + (this.leaderHere() ? ' did not answer for a minute' : ' is not on the party page') + ', so ' + this.nameKey(key) + ' is the party leader now.');
    this.run.leadAsk = null; this.run.leadNo = { by: a.by, at: this.now() }; this.run.leadNews = { text: now.name + ' said no and is still the party leader.', at: this.now() };
  }
  /* from the party page: anybody who is in may ask, for themself only */
  askBy(key, on) { try { if (on) this.askLead(key, key); else if ((this.run.leadAsk || {}).by === key) this.run.leadAsk = null; this.changed(); return true; } catch (e) { return false; } }
  /* what every page shows about it. Old news goes away by itself */
  leadState() {
    const a = this.run.leadAsk, n = this.run.leadNews, no = this.run.leadNo, left = this.leadLeft(); if (a && !(this.isIn(a.key) && this.isIn(a.by))) this.run.leadAsk = null;
    return { leadAsk: this.run.leadAsk ? { key: a.key, by: a.by, name: this.nameKey(a.key), late: this.leadLate(), free: !this.leaderHere() || this.leadLate() } : null, leadNo: no && this.now() - no.at < 60e3 ? no.by : '', leadNews: left ? left + ' is no longer here, so ' + this.me + ' is the party leader again.' : n && this.now() - n.at < 120e3 ? n.text : '' };
  }
  /* pressed by the leader. What is not theirs to press, or was about something else, does nothing */
  runBy(key, act) { const a = runs(act), in_ = k => Object.hasOwn(this.run.members, k) && this.run.members[k].status === 'in'; if (!a || !key || key !== this.runner() || a.do === 'back' && this.step === 'scan') return false;
    if (['control', 'leadYes', 'leadNo'].includes(a.do)) { try { if (a.do === 'control') this.askLead(key, a.key); else this.answerLead(key, a.key, a.do === 'leadYes'); this.changed(); return true; } catch (e) { return false; } }
    if (a.key !== undefined && !in_(a.key) && !(a.do === 'rest' && a.key === '-') || a.do === 'took' && !Object.hasOwn(this.run.takes || {}, a.take)) return false;
    if (a.do === 'paid') { const p = this.shared().pay.find(x => x.id === a.pay); if (!p) return false; a.n = p.n; }
    if (a.do === 'lock' && this.calm) a.all = !this.run.oneByOne;   // as the list says: everybody at once, or one at a time
    try { this.press(a); return true; } catch (e) { return false; }
  }
  paid() { return Object.keys(this.run.settled || {}).length > 0; }
  give(keys, m) { const t = this.run.takes || {}; (keys || []).forEach(k => { if (Object.hasOwn(t, k)) { t[k].by = m.name; t[k].hand = true; } }); }
  /* what was stopped can be gone on with. Only looking at the list of names again never replaces a split that was locked in */
  /* THE GAME SAYS WHO PLAYS HERE, with every login and zone. A split that is going on keeps its host, and so does a party
     page (`busy`): then it waits. The typed name gives way, because the game cannot mistype it. */
  heardMe(name, busy) {
    const n = String(name || '').trim(); if (!isName(n)) return false; const same = L.key(n) === L.key(this.me), open = this.step === 'party' || this.step === 'scan'; if (n === this.me || same && !open) { this.gameMe = ''; return false; }   // only other capitals: the same person
    if (this.me && !same && (busy || this.step !== 'party') || !open) { const was = this.gameMe; this.gameMe = n; return was !== n; }
    this.gameMe = ''; this.act({ do: 'me', name: n }); if (this.step === 'party') this.swap(); return true;
  }
  remember(back) { const scan = this.step === 'scan' && Object.keys(this.chests).length; if (scan ? !back || !this.before || this.before.step === 'scan' : Object.keys(this.left).length) this.put_away(), this.before = JSON.parse(JSON.stringify({ ...this.save(), before: null, shelf: undefined, open: this.calm && this.unsettled() })), this.shelf = this.shelf.filter(b => b.id !== this.id); }
  /* over, but not everybody has said or paid: that one can be gone on with too */
  unsettled() { if (this.step !== 'done') return false; const { settle } = this.result(); return !!settle && !!(settle.ask || settle.loose || (settle.pay || []).some(p => !p.done)); }
  /* a split that was stopped is not lost because the next one is stopped too (25 December 2026): the last five can be gone on with */
  put_away() { const b = this.before; this.before = null; if (b && (b.step === 'take' || b.open) && b.id !== this.id) this.shelf = [b, ...this.shelf.filter(x => x.id !== b.id)].slice(0, 5); }
  shelved() { return this.step === 'party' || this.step === 'scan' ? this.shelf.map(b => ({ id: b.id, at: b.lockedAt, people: Object.values(b.run.members).filter(m => m.status === 'in' && m.share !== false).length, chests: Object.keys(b.left).length, total: Object.keys(b.base).reduce((n, id) => n + b.base[id] * (b.fixed[id] || 0), 0) })) : []; }
  /* ── UNDO: it takes back what was PRESSED, never what happened in the game ──
     A press that decides something keeps how the decisions were before it. What people took meanwhile stays */
  decisions() { const t = this.run.takes || {}, { turn, noTurns, settled, rest, lost, order, last, host, oneByOne, guest } = this.run; return JSON.parse(JSON.stringify({ never: this.never, id: this.id, step: this.step, members: this.run.members, out: [...this.out], run: { turn, noTurns, settled, rest, lost, order, last, host, oneByOne, guest }, takes: Object.fromEntries(Object.entries(t).map(([k, x]) => [k, { by: x.by, hand: !!x.hand, was: x.was || '', went: x.went || '', lost: !!x.lost }])) })); }
  undoable() { const u = (this.undos || []).at(-1); return u && (u.id === this.id || u.act && u.act.do === 'resume' && this.step === 'party' && this.stopped(u.of)) ? u.label : ''; }
  stopped(id) { return !!id && (!!this.before && this.before.id === id || this.shelf.some(b => b.id === id)); }
  press(a) {
    if (a.do === 'undo') return this.undo(); const id = this.id, l = this.undos || (this.undos = []), prices = { gamePrice: { ...this.gamePrice }, fixed: { ...this.fixed } }, names = this.decisions().takes, page = this.step, { rest, noTurns } = this.run, m = (this.run.members[a.key] || {}).name || '', x = (this.run.takes || {})[a.take], going = this.step === 'take' || this.step === 'done' || (this.step === 'party' || this.calm && this.step === 'scan') && /^(add|remove|share|order|move|last|turns|cut|guest)$/.test(a.do) || a.do === 'new' && !this.id, c = this.chests[a.chest], was = this.left[a.chest], scan = this.calm && this.step === 'scan', inn = scan && c && c.counts, moreWas = this.more;
    const say = { turn: 'the turn', ready: 'the turn', last: 'who goes last', give: 'moved to ' + m, given: 'moved to ' + m, leave: x ? x.name : a.list && 'left out', left: m, turns: 'how you take', took: x && x.name, tookAll: 'the names', was: 'the names', remove: m || String(a.name || ''), add: String(a.name || ''), share: m, paid: 'a payment', finish: 'finished taking', back: '“We take more”', rest: 'the rest', lost: 'left out', order: 'the order', move: 'the order', cut: 'the percentage', guest: 'whether you share', new: !this.id && 'the names' }[a.do], u = going && say ? { label: say, kind: a.do, ...this.decisions() } : null;
    const nos = a.do === 'count' && !a.on && a.chest === '*' && this.calm ? this.view().chests.filter(x => x.asks).map(x => x.key) : null; if (nos) { nos.forEach(k => this.act({ do: 'count', chest: k, on: false })); if (nos.length) l.push({ id, label: 'the chests', act: { do: 'askAgain', chests: nos } }); return; }
    const lead = this.leader().key, asked = this.run.leadAsk, chests = a.do === 'new' && !id ? this.chests : null;
    const put = a.do === 'added' && this.step === 'take' ? JSON.parse(JSON.stringify({ base: this.base, notLoot: this.run.notLoot || null })) : null;   // “Loot was put in”: Undo asks again
    this.act(a); const q = this.run.leadAsk; if (put && JSON.stringify(put) !== JSON.stringify({ base: this.base, notLoot: this.run.notLoot || null })) l.push({ id, label: 'loot that was put in', put });
    /* who leads: Undo used to take back what was pressed before it (25 December 2026) */
    if (this.id === id && a.do !== 'undo' && /^(control|leadYes|leadTake)$/.test(a.do) && (this.leader().key !== lead || q && q !== asked)) l.push(this.leader().key !== lead ? { id, label: 'who leads', act: { do: 'control', key: lead } } : { id, label: 'the question about who leads', act: { do: 'leadStop' } });
    /* scanning: every press of it can be taken back too */
    const back = !this.calm ? null : a.do === 'scan' && this.step === 'scan' ? { id: this.id, label: 'the start of scanning', act: { do: 'back' } } : a.do === 'lock' && this.step === 'take' ? { id: this.id, label: 'locking the chests', act: { do: 'more', on: true } } : a.do === 'more' && this.more !== moreWas ? { id, label: this.more ? 'scanning again' : 'locking the chests', act: { do: 'more', on: !this.more } } : scan && a.do === 'count' && c && c.counts !== inn ? { id, label: c.name || 'the chest', act: { do: 'count', chest: a.chest, on: inn } } : scan && a.do === 'back' && this.stopped(id) ? { label: 'the end of scanning', of: id, act: { do: 'resume' } } : null; if (back) { l.push(back); if (l.length > 60) l.shift(); return; }

    if (u && chests) u.chests = chests; if (u) { const { label, kind, ...before } = u, bare = d => JSON.stringify({ ...d, run: { ...d.run, turn: d.run.turn && { ...d.run.turn, at: 0 } } }); if (bare(before) !== bare(this.decisions())) l.push(u); }   // a press that changed nothing is nothing to undo
    else if (a.do === 'new' && this.before && this.before.id === id) l.push({ label: a.keep ? 'Close split' : page === 'take' || page === 'scan' ? 'Cancel split' : 'the new split', of: id, act: { do: 'resume' } });
    else if (a.do === 'yes' && !going && this.step === 'take' && this.left[a.chest]) l.push({ id: this.id, label: c.name || 'the chest', act: { do: 'unyes', chest: a.chest } });
    else if ((a.do === 'addChest' || a.do === 'yes') && !was && this.left[a.chest]) l.push({ id, label: c.name || 'the chest', act: { do: 'dropChest', chest: a.chest }, ask: a.do === 'yes', prices, page, rest, noTurns, names });
    else if (a.do === 'count' && !a.on && this.calm && c && c.said) l.push({ id, label: c.name || 'the chest', act: { do: 'askAgain', chest: a.chest } });
    else if (a.do === 'dropChest' && was && this.step === 'party' && this.stopped(id)) l.push({ label: c.name || 'the chest', of: id, act: { do: 'resume' } });   // it was the last one: Undo goes on with the split as it was
    else if (a.do === 'dropChest' && was && !this.left[a.chest] && this.id === id) l.push({ id, label: c.name || 'the chest', act: { do: 'addChest', chest: a.chest }, prices, page, names });
    if (l.length > 60) l.shift();
  }
  /* another character plays here: an older list of names would bring the one before back as a stranger, and leave the host out (25 December 2026) */
  newMe() { this.undos = (this.undos || []).filter(u => !u.members); }
  undo() {
    if (!this.undoable()) throw new Error('There is nothing to undo.'); const u = this.undos.pop(); if (u.put) { this.base = u.put.base; this.run.notLoot = u.put.notLoot; this.dirty = true; return this.changed(); } if (u.act) { if (u.of && !(this.before && this.before.id === u.of)) this.act({ ...u.act, id: u.of }); else if (u.act.do === 'dropChest' && this.step === 'take' && Object.keys(this.left).length < 2 && !this.paid()) return this.act({ do: 'unyes', chest: u.act.chest }); else { const noTurns = u.noTurns; this.act(u.act); if (u.prices) { Object.assign(this, JSON.parse(JSON.stringify(u.prices))); this.fix(); this.dirty = true; if (this.step === 'take') this.flush(); const t = this.run.takes || {}; for (const k in t) if (u.names && u.names[k]) { const m = this.run.members[L.key(u.names[k].by)]; if (!u.names[k].by || m && m.status === 'in') Object.assign(t[k], u.names[k]); } } if (u.page === 'done' && this.step === 'take') { this.run.rest = u.rest; this.run.noTurns = noTurns; this.close(); } } if (u.ask) this.act({ do: 'askAgain', chest: u.act.chest }); return; } this.flush();
    if (u.step !== this.step) { if (u.step === 'take') { this.step = 'take'; this.late = []; this.looked = 0; this.again_(); } else if (u.step === 'done') this.close(); }
    if (u.chests) this.chests = u.chests; this.closing = 0; const now = this.run.members; for (const k in now) if (!u.members[k] && now[k].synced) u.members[k] = now[k]; this.run.members = u.members; this.out = new Set(u.out); if (u.never) this.never = u.never; for (const k of ['turn', 'noTurns', 'settled', 'rest', 'lost', 'order', 'last', 'host', 'oneByOne', 'guest']) if (k in u.run) this.run[k] = u.run[k]; else delete this.run[k];   // also what was not there before
    const t = this.run.takes || {}; for (const k in t) if (u.takes[k]) Object.assign(t[k], u.takes[k]); else if (t[k].by && !now[L.key(t[k].by)]) t[k].by = '';
    for (const k in t) if (t[k].by && (this.run.members[L.key(t[k].by)] || {}).status !== 'in') { t[k].by = ''; t[k].hand = false; }
    this.noteTurn(); this.dirty = true; if (this.step !== 'done') this.flush(); this.changed();   // on the last page only the decisions change: what was taken after it was settled is not loot any more
  }
  act(a) {
    if (a.see && !this.same(a.see, a.do)) throw Object.assign(new Error('That had just changed. Look again, then press.'), { status: 409 });
    const m = this.run.members[a.key], open = this.step === 'party' || this.step === 'scan', take = this.step === 'take';
    switch (a.do) {
      case 'me': { const n = String(a.name || '').trim(); if (!isName(n)) throw new Error('That does not look like a character name.'); if (!open) throw new Error('Finish this split first.'); delete this.run.members[L.key(this.me)]; this.me = n; this.partyNow = this.partyNow.filter(x => L.key(x) !== L.key(n)); this.member(n, this.run.guest ? 'out' : 'in'); this.newMe(); break; }
      /* my character off this computer. The next name the game says fills it in again, or one that is typed */
      case 'noMe': { if (this.step !== 'party') throw new Error('Finish this split first.'); delete this.run.members[L.key(this.me)]; this.me = this.gameMe = ''; this.newMe(); break; }
      case 'add': { const n = String(a.name || '').trim(); if (!isName(n)) throw new Error('That does not look like a character name.'); this.gone.delete(L.key(n)); this.member(n, 'in'); { const x = this.run.members[L.key(n)]; if (x) { x.share = true; delete x.left; } delete this.never[L.key(n)]; } Object.values(this.run.takes || {}).forEach(t => { if (t.was === L.key(n)) { if (t.by === (t.went || '')) t.by = this.run.members[t.was].name; delete t.was; delete t.went; delete t.lost; } }); break; }   // back after being removed: what they took is theirs again
      case 'remove': if (!m && isName(a.name) && L.key(a.name) !== L.key(this.me)) { this.member(a.name, 'out'); this.run.members[L.key(a.name)].status = 'out'; this.out.add(L.key(a.name)); break; }   /* a name that was only offered */
        if (m) { const me = L.key(this.me), all = this.run.takes || {}, theirs = Object.keys(all).filter(k => L.key(all[k].by) === a.key), to = this.run.members[a.to]; if (a.key === me) throw new Error('You are the host. Turn off your share instead.');
        /* what they took: put back (it waits without a name until the chest shows it again), or somebody else has it now */
        if (theirs.length && a.to !== '-' && a.to !== 'lost' && !(to && to.status === 'in' && a.to !== a.key) && !a.sure) throw new Error(m.name + ' has already taken something. Say what happens to it first.');
        if (theirs.length && a.to) theirs.forEach(k => { all[k].was = a.key; all[k].went = all[k].by = to ? to.name : ''; all[k].hand = true; if (a.to === 'lost') all[k].lost = true; });
        m.status = 'out'; m.ready = null; delete m.left; delete m.old; this.out.add(a.key); this.leadGone(); if (this.run.rest === a.key) this.run.rest = null; if (this.run.host && L.key(this.run.host.name) === a.key) this.run.host = null; } break;
case 'control': this.askLead(L.key(this.me), a.key || L.key(this.me)); break;
      case 'leadYes': case 'leadNo': this.answerLead(L.key(this.me), a.key, a.do === 'leadYes'); break;
      case 'leadTake': this.answerLead(L.key(this.me), (this.run.leadAsk || {}).key, true); break;
      case 'leadStop': if ((this.run.leadAsk || {}).by === L.key(this.me)) this.run.leadAsk = null; break;
      case 'leadKeep': this.run.leadFor = this.gameLead; break;
      case 'leadSeen': this.run.leadLeft = ''; break;
      case 'leadLeft': if (this.runner()) { this.leadGone(this.leader().name); } break;   // they left the party page, or were sent out
      case 'share': if (m) { m.share = !!a.on; if (a.on) delete this.never[a.key]; else this.never[a.key] = true; } break;
      case 'scan': { if (this.step === 'take' && !a.sure) throw new Error('A split is going on.'); const one = this.calm && this.step === 'party' && this.chests[a.chest]; this.remember(); this.more = false; this.id = 's' + this.now(); this.step = 'scan'; this.asking = ''; this.gamePrice = {};   /* a new split knows no old values: they could be from another server */ this.chests = {}; this.follow(); Object.assign(this.run, { state: { id: this.id, active: true }, taking: null, takes: null, turn: null, settled: null, rest: null, ackAt: null }); Object.values(this.run.members).forEach(x => { x.ready = null; }); if (one) Object.assign(this.gamePrice, one.worth), this.chests = { [a.chest]: { ...one, counts: true, said: true, dropped: false, away: false, no: 1 } };   // “Add it” by a chest that was opened before scanning began
        [...this.reader.open.keys()].forEach(k => this.reader.content(k, x => { if (!this.calm || x.unread || x.slots.length) this.sawChest(x); })); break; }
      case 'count': if (this.step === 'scan' && a.chest === '*' && !a.on) { this.unanswered().forEach(k => { this.chests[k].said = true; }); this.asking = ''; } else if (this.step === 'scan' && this.chests[a.chest]) { this.chests[a.chest].counts = !!a.on; if (a.on) Object.assign(this.gamePrice, this.chests[a.chest].worth); this.chests[a.chest].said = true; if (this.asking === a.chest) this.asking = ''; }
        else if ((take || this.step === 'party' || this.step === 'done') && !a.on && this.chests[a.chest] && !this.left[a.chest]) { const c = this.chests[a.chest]; c.said = c.firm = true; this.asking = ''; if (take && c.name === 'Bank') this.run.noBank = true; } break;   // one no for a bank tab is a no for the other tabs too
      case 'lock': if (this.calm && this.step === 'scan') { this.reader.settle(); const l = this.counted(); l.forEach(k => { if (this.reader.open.has(k)) this.reader.content(k, x => this.sawChest(x)); }); const bad = l.find(k => this.chests[k].unread); if (bad) throw new Error('Open ' + (this.chests[bad].name || 'the chest') + ' once more in the game first. Not everything in it was seen.'); this.begin(l, !a.all && (!!this.run.oneByOne || !this.run.noTurns)); break; }
        if (a.all) this.run.noTurns = true; this.lock(); this.asking = ''; break;
      /* a forgotten chest: opened now, then added. Who took what, and the turn, stay. Never mind: what was
         opened meanwhile goes from the list again (2026-12-22: it stayed there, so the button seemed dead) */
      case 'more': if (this.calm && a.on && this.step === 'done') { this.act({ do: 'back' }); this.act({ do: 'more', on: true }); break; } if (take) { this.more = !!a.on; this.asking = ''; if (this.more) [...this.reader.open.keys()].forEach(k => { if (!this.left[k]) this.reader.content(k, x => { if (!this.calm || x.unread || x.slots.length) { this.sawChest(x); this.goesIn(k); } }); }); else if (!this.calm) for (const k of Object.keys(this.chests)) if (this.chests[k].late && !this.left[k]) delete this.chests[k]; } break;
      case 'addChest': { const c = this.chests[a.chest]; if (!take && this.step !== 'done' || !c || this.left[a.chest]) break; if (c.unread) throw new Error('Open that chest once more first.');
        if (take) this.flush(); if (this.reader.open.has(a.chest)) this.reader.content(a.chest, x => this.sawChest(x)); const x = this.chests[a.chest], begun = this.begun(x); for (const id in begun) this.base[id] = (this.base[id] || 0) + begun[id];
        Object.assign(this.gamePrice, x.worth); this.enter(a.chest, begun); if (take && !this.calm) this.act({ do: 'more', on: false }); this.reader.kept.add(a.chest); if (this.paid()) for (const id in x.worth || {}) if (!this.fixed[id]) this.fixed[id] = x.worth[id]; this.fix(); break; }
      case 'dropChest': { const c = this.chests[a.chest]; if (!take && this.step !== 'done' || !c || !this.left[a.chest]) break;
        /* the only one: nothing is left to split, so it goes back to scanning. The old split can still be gone on with */
        if (Object.keys(this.left).length < 2 && this.calm) { if (this.paid()) throw new Error('Somebody is already paid, so the only chest can not be taken out. Untick who has paid first.'); if (this.step === 'done') this.act({ do: 'back' }); this.flush(); this.remember(); this.act({ do: 'unyes', chest: a.chest }); Object.assign(this.chests[a.chest], { said: true, dropped: true, firm: true }); this.asking = ''; break; }
        if (Object.keys(this.left).length < 2) { if (this.paid()) throw new Error('Somebody is already paid, so the only chest can not be taken out.'); if (!a.sure) throw new Error('That is the only chest. Without it you scan again.'); this.act({ do: 'scan', sure: true }); this.chests[a.chest] = { ...c, counts: false, dropped: true }; break; }
        if (take) this.flush(); this.pull(a.chest); c.dropped = c.firm = true; if (take) this.flush(); break; }
      case 'turns': if (a.on && this.calm && this.run.noTurns) Object.values(this.run.members).forEach(x => { x.ready = null; }); this.run.noTurns = !a.on; this.run.oneByOne = !!a.on; if (take) this.setTurn(a.on ? this.next() : null); break;   // the choice is kept for the next chest and the next split
      case 'turn': if (take && m) { this.flush(); const t = this.run.turn, old = t && t.key && t.key !== a.key && this.run.members[t.key]; if (old && old.status === 'in' && a.calm) old.ready = this.now(); m.ready = null; if (a.takes) this.give(a.takes, m); this.run.noTurns = false; this.setTurn({ key: a.key, name: m.name }); } break;
      case 'skip': if (take && this.run.turn && this.run.turn.key === a.key) { this.flush(); this.setTurn({ ...this.next(a.key) }); } break;
      case 'ready': if (take && m) { if (a.on) { m.ready = this.now(); this.run.ackAt = this.now(); this.stepTurn(); } else { m.ready = null; const t = this.run.turn; if (t && t.done) this.setTurn({ key: a.key, name: m.name }); } } break;
      /* LET THE NEXT ONE GO FIRST: whose turn it is waits, and comes again right after that person. Not done, and what they took stays theirs */
      case 'later': if (take && this.run.turn && this.run.turn.key === a.key) this.later(a.key); break;
      case 'order': this.order(String(a.list || '').split(',').slice(0, 60)); break;
      case 'move': if (m) this.move(a.key, a.to); break;
      case 'last': this.run.last = !!a.on; if (take && a.on && this.run.turn && this.run.turn.key === L.key(this.me) && !(this.run.members[L.key(this.me)] || {}).ready) { this.flush(); this.setTurn({ ...this.next(L.key(this.me)) }); if (this.run.turn && this.run.turn.done) this.setTurn(this.next()); } break;
      case 'added': { if (!take) break; this.flush(); const more = this.added();
        if (a.on) { for (const id in more) this.base[id] = (this.base[id] || 0) + more[id]; this.fix(); } else { const no = this.run.notLoot || (this.run.notLoot = {}); for (const id in more) no[id] = (no[id] || 0) + more[id]; } this.dirty = true; break; }
      /* some things to somebody else in one press: the last ones went to whoever had the turn before */
      case 'give': if (m) { this.flush(); this.give(a.takes, m); this.dirty = true; } break;
      case 'leave': for (const k of a.list ? String(a.list).split(',') : [a.take]) { const all = this.run.takes || {}, t = Object.hasOwn(all, k) && all[k]; if (t) { t.by = ''; t.lost = t.hand = true; } } break;   // nobody knows: left out of the split
      /* leaves, and still shares: nothing about the loot changes */
      case 'left': if (m) { m.left = a.on !== false; const t = this.run.turn; if (m.left && t && t.key === a.key) { this.flush(); this.setTurn(null); this.run.noTurns = true; } } break;
      case 'askAgain': for (const k of a.chests || [a.chest]) { const c = this.chests[k]; if (c) { c.said = c.dropped = c.firm = false; c.at = this.now(); if (c.name === 'Bank') this.run.noBank = false; } } break;
      /* the yes that began it is taken back: the question stands there again. Had anything been taken, that split is kept */
      case 'unyes': if (take && this.chests[a.chest]) { this.flush(); if (Object.keys(this.run.takes || {}).length) this.remember(), this.before && (this.before.undone = a.chest); const all = this.chests; Object.keys(this.left).forEach(k => this.pull(k)); this.id = ''; this.step = 'party'; this.follow(); Object.assign(this.run, { state: { id: '', active: true }, taking: null, takes: null, turn: null, settled: null, rest: null, noTurns: false }); this.chests = all; for (const k in all) all[k].counts = false; Object.assign(all[a.chest], { said: false, dropped: false, at: this.now() }); [...this.reader.open.keys()].forEach(k => this.reader.content(k, x => this.sawChest(x))); } break;
      /* ONE YES to a chest: it begins the split, or adds the chest to the one that is going on */
      case 'yes': { const c = this.chests[a.chest]; if (!c || this.left[a.chest]) break; if (c.unread) throw new Error('Open that chest once more in the game first.'); if (this.step === 'done') this.act({ do: 'back' }); if (this.step === 'take') { this.act({ do: 'addChest', chest: a.chest }); break; } if (!open) break; if (this.calm && this.step === 'scan') { this.act({ do: 'count', chest: a.chest, on: true }); break; }
        if (!this.sharers().length) throw new Error('Nobody has a share yet. Add somebody first.'); if (this.step === 'party') { this.reader.settle(); if (this.reader.open.has(a.chest)) this.reader.content(a.chest, x => this.sawChest(x)); }
        const all = this.chests, price = { ...this.gamePrice }, was = this.step === 'scan' ? this.counted() : []; if (this.step === 'party') { this.act({ do: 'scan' }); this.gamePrice = price; } this.chests = all;
        this.begin([a.chest, ...was.filter(k => k !== a.chest)], this.calm && !!this.run.oneByOne); this.shelf = this.shelf.filter(b => b.undone !== a.chest); if (this.before && this.before.undone === a.chest) this.before = null; break; }   /* the copy from an Undo of this same yes */
      case 'muchOk': if (m) { const p = this.shared().people.find(x => x.key === a.key); this.run.muchOk = { ...this.run.muchOk, [a.key]: p ? p.value : 0 }; } break;
      case 'took': { const t = (this.run.takes || {})[a.take]; if (t && (m || !a.key)) { t.by = m ? m.name : ''; t.hand = !!m; delete t.was; delete t.lost; } break; }

      case 'given': if (m) this.give(String(a.list || '').split(','), m); break;
      /* nobody took anything out of the chests that were closed: what is gone from them later belongs to a later turn */
      case 'looked': if (this.look) { this.look.chests.forEach(k => { if (!this.reader.open.has(k)) this.readAt[k] = this.now(); }); this.look = null; } break;
      case 'tookAll': if (m) Object.values(this.run.takes || {}).forEach(t => { if (!t.by) { t.by = m.name; t.hand = true; } }); break;
      /* "Is that right?" Yes, or the right name in one press: the items and the turn go to them */
      case 'ack': if (take) { this.run.ackAt = Number(a.at) || this.now(); this.spoke = {}; } break;   // yes, it was them: also the answer when somebody else wrote done
      case 'was': if (take && m) { this.flush(); this.give(a.takes, m); if (a.at) this.run.ackAt = Number(a.at); m.ready = null; if (a.turn && !this.run.noTurns) { const at = (this.run.turn || {}).at; this.setTurn({ key: a.key, name: m.name }); if (at) this.run.turn.at = at; } } break;
      case 'guest': { if (!open) throw new Error('Finish this split first.'); this.run.guest = !!a.on; const k = L.key(this.me), x = this.run.members[k];
        if (a.on) { if (x) x.status = 'out'; for (const n in this.run.members) if (this.run.members[n].synced) delete this.run.members[n]; } else { if (this.me) { this.member(this.me, 'in'); this.run.members[k].share = true; delete this.never[k]; } this.partyNow.forEach(n => this.member(n, 'in', true)); } this.leadGone(); break; }
      case 'load': if (a.which === 'last') this.lastParty.forEach(n => this.member(n, 'in')); else this.partyNow.forEach(n => { this.out.delete(L.key(n)); this.member(n, 'in', true); }); break;
      case 'resume': { const old = a.id && this.shelf.find(x => x.id === a.id); if (!open || !(a.id ? old : this.before)) throw new Error('There is no split to go on with.'); const b = old || this.before; if (old) { this.put_away(); this.shelf = this.shelf.filter(x => x !== old); } const here = this.partyNow, shelf = this.shelf; this.before = null; this.load({ ...b, at: this.now() }); this.shelf = shelf; this.run.runner = this.run.leadAsk = null; if (this.calm) here.forEach(n => { if (!this.run.members[L.key(n)]) this.member(n, 'ask', true); }); break; }
      case 'lost': if (this.step === 'done') this.run.lost = a.on !== false; break;   // nobody knows who took what has no name: it is left out, and the rest can be paid
      case 'rest': this.run.rest = a.key === '-' || m ? a.key : null; break;
      case 'cut': { const pct = Math.min(100, Math.max(0, Number(a.pct) || 0)); this.run.host = pct && m ? { name: m.name, pct } : null; break; }
      /* silver that changed hands is kept, whatever is put right afterwards. The same press twice counts once: it has to be a payment that is still open */
      case 'paid': { const id = String(a.pay).replace(/\+$/, ''), t = this.result().settle, open = t && t.pay.find(p => p.id === a.pay && !p.done); this.run.settled = this.run.settled || {}; if (!a.on) delete this.run.settled[id]; else if (open && open.n === Number(a.n)) { if (!this.paid()) this.paidFor = Object.keys(this.base); this.fix(); this.run.settled[id] = (this.run.settled[id] || 0) + open.n; } break; }
      case 'finish': if (take) { if (a.leave && !this.run.rest) this.run.rest = '-'; this.flush(); if (a.sure) this.close(); else { this.closing = this.closing || this.now(); this.stepClose(); } } break;
      case 'back': if (take) this.closing = 0; else if (this.step === 'done') { this.step = 'take'; this.run.lost = null; this.late = []; this.looked = 0; this.again_(); if (!this.run.noTurns && (this.calm || !this.noNeedForTurns()) && this.sharers().length > 1) this.setTurn({ ...this.next() }); }   // the turns go on where they were
        else if (this.step === 'scan') { this.remember(true); this.step = 'party'; this.chests = {}; if (this.calm) this.id = ''; } break;
      case 'new': { const me = L.key(this.me), guest = this.run.guest, keep = Object.values(this.run.members).filter(x => x.status === 'in' && !(x.left && L.key(x.name) !== me)), gone = Object.entries(this.run.members).filter(([k, x]) => x.status === 'out' && k !== me), { runner, leadFor, last, order, oneByOne } = this.run; this.remember(); if (a.keep && this.before) this.before.kept = true; this.fresh(this.out); this.forgetParty(); this.run.leadFor = leadFor; this.run.last = !!last; this.run.oneByOne = !!oneByOne; if (!a.empty) this.run.order = order;
        if (guest) this.act({ do: 'guest', on: true }); if (a.empty) { this.otherParty(keep, gone); this.run.emptied = true; } else keep.forEach(x => { this.member(x.name, 'in', x.synced); this.run.members[L.key(x.name)].share = x.share; });
        if (!a.empty) { gone.forEach(([k, x]) => { this.run.members[k] = { ...x, ready: null, old: true }; this.out.add(k); }); if (runner) { this.run.runner = runner; this.leadGone(); } } break; }   // the same party keeps its leader   // somebody removed stays removed for the next one too
      default: throw new Error('Unknown action.');
    }
    this.changed();
  }
  /* A CHEST COMES IN, OR GOES OUT AGAIN (25 December 2026). What was in it at the first look counts, also when somebody was quicker
     than the yes. Going out, it takes its own things along, with the names they had, and brings them back when it comes in again */
  begun(c) { const o = {}, f = c.first || {}; for (const id of new Set([...Object.keys(f), ...Object.keys(c.items)])) o[id] = Math.max(f[id] || 0, c.items[id] || 0); return o; }
  /* THE CHESTS ARE LOCKED: what they held at the first look is the loot. What went out of them since then is asked about, like everything else */
  begin(keys, turns) {
    if (!keys.length) throw new Error('Open a loot chest in the game first.'); if (!this.sharers().length) throw new Error('Nobody has a share yet. Add somebody first.');
    const all = this.chests, was = {}, now = {}; for (const k in all) { all[k].counts = keys.includes(k); delete all[k].firm; }
    keys.forEach(k => { was[k] = this.begun(all[k]); now[k] = all[k].items; all[k].items = was[k]; Object.assign(this.gamePrice, all[k].worth); }); this.run.noTurns = true; this.lock(); this.asking = '';
    keys.forEach(k => { all[k].items = now[k]; this.enter(k, was[k]); }); this.lockedAt = Math.min(this.lockedAt, ...keys.map(k => this.since[k]));
    if (turns && this.sharers().length > 1) { this.run.noTurns = false; this.setTurn(this.next()); }
  }
  enter(k, begun) {
    const c = this.chests[k], now = { ...c.items }, since = c.firstAt || this.now(), takes = this.run.takes || (this.run.takes = {}), left = { ...begun };
    for (const x of c.kept || []) { const n = Math.min(x.t.n, left[x.t.id] || 0); if (!(n > 0)) continue; left[x.t.id] -= n; if (!left[x.t.id]) delete left[x.t.id]; const m = this.run.members[L.key(x.t.by)], same = takes[x.k]; if (same && same.id === x.t.id && same.by === x.t.by) { same.n += n; continue; } takes[same ? this.now() + '_' + this.seq++ : x.k] = { ...x.t, n, by: m && m.status === 'in' ? m.name : '' }; }
    const was = c.dropped && !this.calm && !this.reader.open.has(k);
    Object.assign(c, { items: begun, counts: true, late: false, dropped: false, said: true, hold: false, kept: undefined, first: begun }); this.left[k] = left; this.since[k] = since; this.readAt[k] = c.at || this.now();
    if (was) { this.again[k] = true; this.readAt[k] = 0; }   // from the control page: what went out of it meanwhile is only known once it is opened again
    if (this.step === 'take' && [...new Set([...Object.keys(left), ...Object.keys(now)])].some(id => (left[id] || 0) !== (now[id] || 0))) this.ops.push({ t: 'now', key: k, items: now, from: since, was });
    this.dirty = true;
  }
  pull(k) {
    const c = this.chests[k], left = this.left[k], takes = this.run.takes || {}, kept = [], log = {}; for (const r in this.reports) for (const x of this.reports[r].log) if (x.c === k) { const o = log[x.id] || (log[x.id] = {}); o[r] = (o[r] || 0) + x.n; }
    for (const id in c.items) { this.base[id] -= c.items[id]; if (!(this.base[id] > 0)) delete this.base[id]; } for (const o of ['left', 'gap', 'again', 'readAt']) delete this[o][k];
    const now = this.nowIn(), cut = (key, n) => { const t = takes[key]; if (!t || !(n > 0)) return 0; const q = Math.min(n, t.n); kept.push({ k: key, t: { ...t, n: q } }); t.n -= q; if (!t.n) delete takes[key]; return q; };
    for (const id in c.items) {
      const of = f => Object.keys(takes).filter(x => takes[x].id === id && f(takes[x])).sort((a, b) => takes[b].ts - takes[a].ts); let n = of(() => true).reduce((a, x) => a + takes[x].n, 0) - Math.max(0, (this.base[id] || 0) - (now[id] || 0));
      for (const r in log[id] || {}) for (const x of of(t => L.key(t.by) === r)) { const q = cut(x, Math.min(n, log[id][r])); n -= q; log[id][r] -= q; }   // their own program knows which chest it was
      for (const f of [t => t.c === k, t => !t.c, () => true]) for (const x of of(f)) n -= cut(x, n);
    }
    for (const r in this.reports) this.reports[r].log = this.reports[r].log.filter(x => x.c !== k);
    Object.assign(c, { first: c.items, firstAt: this.since[k] || this.lockedAt, hold: true, kept, counts: false, items: Object.fromEntries(Object.entries(left).filter(x => x[1] > 0)) }); delete this.since[k];
    /* its prices go too: what lies in a chest that does not count says nothing about the loot */
    for (const id in c.worth || {}) { delete this.gamePrice[id]; if (!this.paid() || !this.base[id]) delete this.fixed[id]; } for (const x in this.left) for (const id in this.chests[x].worth || {}) if (id in (c.worth || {})) this.gamePrice[id] = this.chests[x].worth[id]; this.fix(); this.dirty = true;
  }
  /* back from the last page: what the open chests hold now is looked at again. The closed ones are asked for as always */
  again_() { this.reader.settle(); this.ops = []; for (const k in this.left) if (this.reader.open.has(k)) this.reader.content(k, x => { if (!x.unread) this.ops.push({ t: 'open', key: k, slots: x.slots, unread: 0, from: this.readAt[k] || this.lockedAt, by: this.takerSince(this.readAt[k] || 0) }); }); }
  lock() {
    if (this.step !== 'scan') return;
    const keys = this.counted(); if (!keys.length) throw new Error('Open a loot chest in the game first.');
    if (this.sharers().length < 1) throw new Error('Nobody has a share yet.');
    const base = this.pot(); this.follow(); this.lockedAt = this.now(); this.base = base; this.step = 'take'; this.fixed = {}; this.fix();
    keys.forEach(k => { this.left[k] = { ...this.chests[k].items }; this.readAt[k] = this.now(); });
    Object.assign(this.run, { taking: this.id, takes: {}, settled: {}, rest: null, notLoot: null, muchOk: null }); Object.values(this.run.members).forEach(m => { delete m.later; });
    this.setTurn(this.run.noTurns || this.noNeedForTurns() || this.sharers().length < 2 ? null : this.next());
  }

  /* ── what comes out ────────────────────────────────────────────── */
  /* the game's own value first, quality included. Once locked in a price stays, so shares do not move while people pay */
  /* ONLY WHAT THE INVENTORY SHOWS (decided on 27 December 2026: "the prices in inventory need to match loot split and vice versa").
     The game sends its own value with every thing, and that is the only one. What it gives none for counts as 0, and that is said.
     No market, no price service, not as a choice either. Once somebody has paid, a late value no longer changes what anybody owes */
  price(id) { if (this.paid()) return this.fixed[id] || 0; const k = this.kinds(id); return (k && Math.round(k.sum / k.n)) || this.fixed[id] || this.gamePrice[id] || 0; }
  /* THE SAME GEAR IN TWO QUALITIES has two values in the inventory (27 December 2026). Until version 38 the chest opened last decided
     for all of them. Now the pot is the sum of what each shows, and whoever takes one gets the value of that one: values_().
     → { sum, n, of: { value: how many } } when there are two or more values, else null */
  merged(keys, what) { const o = {}; for (const k of keys) { const m = (this.chests[k] || {})[what] || {}; for (const id in m) { const a = o[id] || (o[id] = {}); for (const v in m[id]) a[v] = (a[v] || 0) + m[id][v]; } } return o; }
  kinds(id) {
    const of = {}; let sum = 0, n = 0; for (const k of this.step === 'take' || this.step === 'done' ? Object.keys(this.left) : this.counted()) { const m = ((this.chests[k] || {}).mix || {})[id]; for (const v in m) { of[v] = (of[v] || 0) + m[v]; sum += v * m[v]; n += m[v]; } }
    return Object.keys(of).length > 1 ? { sum, n, of } : null;
  }
  /* which piece each take was: what the chests held at first, less what is in them now. When that is not certain (two people, two
     values, a closed chest) each counts as the average, as before. Not after somebody has paid */
  values_() {
    if (this.paid()) return; const takes = this.run.takes || {}, now = this.merged(Object.keys(this.left), 'nowMix');
    for (const id of new Set(Object.values(takes).map(t => t.id))) {
      const k = this.kinds(id), l = Object.keys(takes).filter(x => takes[x].id === id).sort((a, b) => takes[a].ts - takes[b].ts).map(x => takes[x]); if (!k) { l.forEach(t => { delete t.vs; }); continue; }
      const in_ = now[id] || {}; if (Object.keys(in_).some(v => !k.of[v])) continue;   // the game changed its estimate meanwhile: what is known stays
      const gone = {}; for (const v in k.of) gone[v] = Math.max(0, k.of[v] - (in_[v] || 0));
      const open = l.filter(t => { const need = {}; (t.vs || []).forEach(v => { need[v] = (need[v] || 0) + 1; }); if (t.vs && t.vs.length === t.n && Object.keys(need).every(v => gone[v] >= need[v])) { for (const v in need) gone[v] -= need[v]; return false; } delete t.vs; return true; });
      const pool = Object.keys(gone).flatMap(v => Array(gone[v]).fill(Number(v))), need = open.reduce((a, t) => a + t.n, 0);
      if (!open.length || need > 500 || pool.length < need || new Set(pool).size > 1 && (pool.length !== need || new Set(open.map(t => t.by)).size > 1)) continue;
      open.forEach(t => { t.vs = pool.splice(0, t.n); });
    }
  }
  /* what came into the split after somebody had paid gets its price then: the payments show only the difference */
  fix() { const paid = this.paid(); for (const id in this.base) { if (paid && (id in this.fixed)) continue; const v = paid ? this.isNew(id) && this.gamePrice[id] : this.price(id); if (v) this.fixed[id] = v; } }
  isNew(id) { return !(this.paidFor || []).includes(id); }
  unpriced() { return Object.keys(this.pot()).filter(id => !UNKNOWN.test(id) && !L.isTrash(id) && !this.gamePrice[id]); }
  result() {
    const pot = this.pot(), list = Object.keys(pot).map(id => ({ id, n: pot[id] })), prices = {}; list.forEach(x => { prices[x.id] = this.price(x.id); });
    const run = { ...this.run, prices, takes: this.run.takes || {} }, worth = L.worth(list, prices), t = L.tally(run), people = t.rows.filter(r => r.share);
    run.split = people.length ? L.record(worth.value, people, run.host && run.host.pct, 0) : null;
    /* what nobody shares (somebody left with it, or nobody knows who has it) is out of the share at once, not first when they pay */
    const out = Object.values(run.takes).reduce((a, x) => a + (x.lost && !x.by ? L.worthOf(x, prices) : 0), 0); if (out && run.split) { const x = L.split(run.split.total - out, people, run.split.pct); run.split.share = x.share; run.split.fee = x.fee || null; }
    return { run, worth, t, settle: run.taking ? S.settle(run) : null, list };
  }
  /* pasted in the game's party chat when turns start: a set order and the one word to type, no questions */
  turnLine(split) {
    const t = this.run.turn; if (this.step !== 'take' || this.run.noTurns || !t || !t.key) return [];
    const some = !this.calm && this.others().some(o => this.has(o.key)), l = this.inRow(L.turns(this.run)).filter(r => !this.run.members[r.key].ready && (!some || r.key === t.key || this.run.members[r.key].later || r.key !== L.key(this.me) && !this.has(r.key))), i = Math.max(0, l.findIndex(r => r.key === t.key)), order = l.slice(i).concat(l.slice(0, i)), me = L.key(this.me); if (this.run.last && t.key !== me) order.sort((a, b) => (a.key === me) - (b.key === me));   // the turn can be in the middle of the row
    return L.turnsChat({ led: this.runner() ? this.leader().name : '', total: split && split.total - Object.values(this.run.takes || {}).reduce((n, x) => n + (x.lost && !x.by ? L.worthOf(x, { [x.id]: this.price(x.id) }) : 0), 0), share: split && split.share, some, names: order.map(r => r.name) });
  }
  /* to share when it is over, for example in Discord. Only copied, never sent by itself */
  summary(split) {
    const n = Object.keys(split.people || {}).length, best = Object.keys(this.base).filter(id => !UNKNOWN.test(id)).sort((a, b) => this.price(b) - this.price(a))[0], f = v => Math.round(v).toLocaleString('en-US'), min = Math.max(1, Math.round(((this.endedAt || this.now()) - this.lockedAt) / 60e3));
    return '💰 Loot split: ' + f(split.total) + ' silver, ' + f(split.share) + ' each for ' + n + (n === 1 ? ' person' : ' people') + '.' + (best && this.price(best) ? ' Best find: ' + this.nameOf(best) + ' (' + f(this.price(best)) + ').' : '') + (this.endedAt ? ' Shared out in ' + min + (min === 1 ? ' minute.' : ' minutes.') : '');
  }
  /* what is kept of a split when it is over: who took what. Only on this PC */
  record() { if (!this.lockedAt || (this.step !== 'take' && this.step !== 'done')) return null; const { run, settle } = this.result(), e = historyEntry(run, this.lockedAt, L.key); if (!e) return null;
    /* over: the share is what everybody ended with, not what it would have been with everything in the chest taken */
    if (this.step === 'done' && settle && !settle.ask && !settle.loose) { e.share = settle.share; if (settle.rest && !(settle.keeper && settle.keeper !== '-')) e.total = Math.max(0, e.total - settle.rest); (settle.rows || []).forEach(r => { const p = e.people[r.key]; if (p && Math.abs(r.got - r.due) >= 1) p.pays = r.got - r.due; }); }
    return { id: this.id, ...e }; }
  /* what is in the chests now, each with its own value when that is known */
  lying(id, n, mix) { const m = mix && mix[id], v = m ? Object.keys(m) : []; return n > 0 && v.length && this.kinds(id) && v.reduce((a, x) => a + m[x], 0) === n ? v.reduce((a, x) => a + x * m[x], 0) : Math.max(0, n) * this.price(id); }
  rowsWorth(bag, mix) { return Object.keys(bag).reduce((a, id) => a + this.lying(id, bag[id], mix), 0); }
  rows(bag, mix) { return Object.keys(bag).filter(id => bag[id] > 0).map(id => ({ id, name: this.nameOf(id), n: bag[id], value: this.lying(id, bag[id], mix) })).sort((a, b) => b.value - a.value || (a.name < b.name ? -1 : 1)); }
  shared() {
    const { run, worth, t, settle } = this.result(), going = this.step === 'take' || this.step === 'done', split = run.split || {};
    return {
      id: this.id, step: this.step, total: worth.value, items: worth.items, unpriced: worth.unpriced, given: true, share: split.share || 0, cut: split.fee ? { name: run.host.name, pct: split.pct, n: split.fee } : null,
      turn: this.step === 'take' ? run.turn && { key: run.turn.key || '', name: run.turn.name || '', done: !!run.turn.done } : null, runner: this.runner() ? { key: this.runner(), name: (run.members[this.runner()] || {}).name || '' } : null, leader: this.leader(), ...this.leadState(), hostName: this.me, leadSwitch: true, oneByOne: !!run.oneByOne, noTurns: !!run.noTurns, closing: !!this.closing, canPass: this.step === 'take' && !this.closing && !!(run.turn && run.turn.key && !run.noTurns && this.after(run.turn.key)), canLock: this.step === 'scan' && this.counted().length > 0,
      ...(this.step === 'done' && settle ? { each: settle.share } : {}), rest: this.step === 'done' && settle && settle.rest ? { n: settle.rest, keeper: settle.keeper || '' } : null,
      lastDone: Object.keys(run.members).reduce((a, k) => (run.members[k].ready || 0) > (a ? run.members[a].ready : 0) ? k : a, ''),
      upNext: this.step === 'take' && run.turn && run.turn.key && !run.noTurns ? this.next(run.turn.key).key || '' : '', turnAt: (this.step === 'take' && run.turn && run.turn.at) || 0,
      people: this.inRow(t.rows).map(r => ({ key: r.key, name: r.name, share: r.share, items: r.items, value: r.value, ready: !!(run.members[r.key] || {}).ready, left: !!(run.members[r.key] || {}).left, exact: r.key === L.key(this.me) || this.covered(r.key) })),
      takes: t.latest.slice(0, 200).map(x => ({ key: x.key, by: L.key(x.by), id: x.id, name: x.name, n: x.n, value: x.value, ts: x.ts, sure: !!((run.takes || {})[x.key] || {}).sure, hand: !!((run.takes || {})[x.key] || {}).hand })), loose: t.loose.filter(x => this.unnamed().includes(x.key)).map(x => ({ key: x.key, id: x.id, name: x.name, n: x.n, value: x.value, gap: !!((run.takes || {})[x.key] || {}).gap, among: this.among((run.takes || {})[x.key]), was: (run.members[((run.takes || {})[x.key] || {}).was] || {}).name || '' })),
      left: going ? this.rows(this.nowIn(), this.merged(Object.keys(this.left), 'nowMix')).slice(0, 200) : [], pay: this.step === 'done' && settle ? settle.pay.map(p => ({ id: p.id, from: p.from, to: p.to, n: p.n, done: !!p.done })) : []
    };
  }
  view() {
    const ask = this.unanswered(), s = this.shared(), { run, settle } = this.result(), sum = o => Object.values(o).reduce((a, n) => a + n, 0), not = n => (run.members[L.key(n)] || {}).status !== 'in', kept = n => (run.members[L.key(n)] || {}).status !== 'out', msg = run.split && run.split.total ? L.messages(run).game : '', say = { summary: this.step === 'done' && run.split ? this.summary(run.split) : '', turns: this.turnLine(run.split), take: [], pay: settle && !settle.ask && !settle.loose ? L.payChat(settle.pay.some(p => !p.done) ? settle.pay.filter(p => !p.done) : settle.pay) : [] };
    /* PARTY CHAT while they take: the turns, or that everybody can take. There is always something to paste, also when everybody takes at once */
    if (this.step === 'take' && !this.closing) say.take = say.turns.length ? say.turns : msg && !(run.turn && run.turn.done) ? [msg + '. ' + (this.sharers().length > 1 ? 'Everybody can take now, up to that much.' : 'Take it now.')] : msg ? [msg + '.'] : [];
    /* a chest that is not in yet: what the game says now, not the price of an older split */
    const told = (c, k, x) => { const w = ((c.worth || {})[x.id] || 0) * x.n; return this.left[k] || this.paid() && this.fixed[x.id] ? x.value || w : w || x.value; };
    return {
      ...s, scan: this.scanning(), bare: this.bare || '', pot: this.step === 'scan' ? this.rows(this.pot()).slice(0, 200) : [], early: this.step === 'scan' && this.counted().some(k => { const c = this.chests[k], b = this.begun(c); return Object.keys(b).some(id => b[id] > (c.items[id] || 0)); }), undo: this.undoable(), away: Object.keys(this.run.takes || {}).filter(k => { const x = this.run.takes[k]; return x.lost && !x.by; }).map(k => { const x = this.run.takes[k]; return { key: k, by: '', id: x.id, name: this.nameOf(x.id), n: x.n, value: L.worthOf(x, { [x.id]: this.price(x.id) }), was: (run.members[x.was] || {}).name || '' }; }), inChests: this.rowsWorth(this.lootIn(), this.merged(Object.keys(this.left), 'nowMix')), last: !!run.last, oneByOne: !!run.oneByOne, added: this.rows(this.added()), much: this.much(s), still: this.still(s), gameMe: this.gameMe || '', leadLeft: this.leadLeft(), otherParty: (this.step === 'take' || this.step === 'done') && !run.guest && this.partyNow.length > 0 && !this.meets(this.partyNow, this.sharers().map(k => run.members[k].name)), gameLead: this.gameLead && L.key(this.gameLead) !== s.leader.key && this.gameLead !== run.leadFor && (run.members[L.key(this.gameLead)] || {}).status === 'in' ? { key: L.key(this.gameLead), name: this.gameLead } : null, iLead: !!this.gameLead && L.key(this.gameLead) === L.key(this.me), me: this.me, meKey: L.key(this.me), noTurns: !!this.run.noTurns, asks: Object.keys(this.run.members).filter(k => this.run.members[k].status === 'ask').map(k => ({ key: k, name: this.run.members[k].name })),
      programs: Object.fromEntries(Object.keys(this.reports).filter(k => k !== L.key(this.me)).map(k => [k, { on: this.reports[k].on, opened: this.reports[k].opened, short: (this.short || {})[k] || 0 }])), chestCount: Object.keys(this.left).length,
      synced: this.list.whole || this.list.ids.size > 1, whole: this.list.whole, unseen: this.list.unnamed(), maybeMore: this.maybeMore(), leftParty: this.leftParty(), partyOver: this.ended && this.leftParty().length > 0, allInGame: this.allInGame(), emptied: !!run.emptied, around: this.step === 'party' || this.step === 'take' ? this.around() : [], partySize: this.partyNow.length + 1, host: run.host || null,
      chests: Object.keys(this.chests).map(k => { const c = this.chests[k], items = this.rows(this.calm && !this.left[k] && !c.unread && k === ask[0] ? this.begun(c) : c.items);   /* what a yes counts, also what was taken since */ return { key: k, name: c.name || 'Chest ' + c.no, named: !!c.name, counts: c.counts, away: !!c.away, dropped: !!c.dropped, whose: /@ISLAND@/.test(c.place || '') ? 'island' : c.name === 'Bank' ? 'bank' : '', in: !!this.left[k], next: k === ask[0], asks: ask.includes(k), unread: c.unread, value: items.reduce((a, x) => a + told(c, k, x), 0), n: items.reduce((a, x) => a + x.n, 0), ...(k === ask[0] ? { things: items.map(x => ({ id: x.id, name: x.name, n: x.n, value: told(c, k, x) })) } : {}) }; }),
      turnAt: (run.turn && run.turn.at) || 0, ackAt: run.ackAt || 0, spoke: Object.keys(this.spoke).filter(k => run.turn && run.turn.key && this.spoke[k] > (run.turn.at || 0) && !s.takes.some(x => x.by === k)),
      guest: !!run.guest, more: this.more, hidden: Object.keys(run.members).filter(k => run.members[k].status === 'out' && k !== L.key(this.me)).map(k => ({ key: k, name: run.members[k].name, old: !!run.members[k].old })),   // old: taken out of the split before this one, so nobody is asked about it
      sums: { scanned: sum(this.pot()), taken: Object.values(run.takes || {}).reduce((a, x) => a + x.n, 0), left: sum(this.nowIn()) }, shelf: this.shelved(), canResume: !!this.before && (this.step === 'party' || this.step === 'scan'),
      stopped: !!this.before && !this.before.kept && (this.before.step !== 'done' || !!this.before.open) && this.now() - this.before.at < 3 * 3600e3,   // only just stopped in the middle: then the way back is shown at once. Later it waits under "From last time"
     
      lastParty: this.lastParty.filter(not).filter(kept), partyNow: this.run.guest ? [] : this.partyNow.filter(not).filter(kept), near: { sure: !!this.near.sure, who: this.others().filter(o => this.near.sees(o.key, L.key)).map(o => o.name) },
      watch: [...this.reader.open.keys()].reverse().filter(k => this.left[k]).map(k => this.chests[k] ? this.chests[k].name || 'Chest ' + this.chests[k].no : '')[0] || '',
      closing: !!this.closing, without: this.others().filter(o => !this.has(o.key)).map(o => o.key),
      shut: this.before_().map(k => (this.chests[k] || {}).name || 'Chest ' + (this.chests[k] || {}).no),
      look: this.step === 'take' && this.look ? { key: this.look.key, name: this.look.name, at: this.look.at, chests: this.look.chests.map(k => (this.chests[k] || {}).name || 'Chest ' + (this.chests[k] || {}).no) } : null,
      openAgain: (this.step === 'done' ? this.paid() ? [] : this.late : [...new Set(this.unopened.concat(Object.keys(this.gap), Object.keys(this.again).filter(k => this.again[k])))]).map(k => { const c = this.chests[k] || {}; return c.name || 'Chest ' + c.no; }),
      settle: settle && { share: settle.share, rest: settle.rest, ask: settle.ask, loose: settle.loose, keeper: settle.keeper, rows: settle.rows, pay: settle.pay }, /* for party chat, each short enough for the game. `lines` is the same in one piece, for a control page from before */ say, lines: { turns: say.turns.join(' '), split: msg, pay: say.pay.join(' ') }
    };
  }
  /* saved after every change, so a restart in the middle of a split loses nothing it had seen */
  save() { const { id, step, me, chests, run, base, left, readAt, hist, partyNow, gamePrice, fixed, look, lockedAt, reports, gap, never, lastParty, before, more, here, gameLead, partyOf, outFor, partyAt, asking, late, shelf, since, closing } = this; return { v: 1, swapped: !!this.swapped, since, closing: !!closing, undos: (this.undos || []).slice(-10), asking, late, shelf, gone: [...this.gone], ended: this.ended, gameLead, partyOf, outFor, partyAt, out: [...this.out], list: this.list.keep(), at: this.now(), id, step, me, chests, run, base, left, readAt, hist, partyNow, gamePrice, fixed, look, lockedAt, reports, gap, never, lastParty, before, more, here, paidFor: this.paidFor, applied: [...this.applied] }; }
  load(s) {
    if (!s || s.v !== 1) return; const old = this.now() - s.at > 12 * 3600e3;
    this.me = s.me || ''; this.list.back(s.list);   // up to version 25 a number was kept here that could be the loot message's (301): left behind
    this.never = s.never || this.never; this.lastParty = s.lastParty || this.lastParty; if (old) { this.fresh(); this.shelf = s.shelf || []; if (s.step === 'party' && s.before) this.before = s.before; if (s.step === 'take' || s.step === 'done') this.before = { ...s, before: null, shelf: undefined, at: this.now() - 4 * 3600e3 }; return; }
    for (const k of ['id', 'step', 'asking', 'chests', 'run', 'base', 'left', 'readAt', 'hist', 'partyNow', 'partyOf', 'outFor', 'partyAt', 'gameLead', 'gamePrice', 'fixed', 'look', 'lockedAt', 'reports', 'gap', 'before', 'more', 'here', 'late', 'shelf', 'paidFor', 'since']) if (s[k] !== undefined) this[k] = s[k];
    this.closing = s.closing ? this.now() : 0; this.undos = s.undos || []; this.swapped = !!s.swapped; this.gone = new Set(s.gone || []); this.ended = !!s.ended; this.applied = new Set(s.applied || []); this.out = new Set(Object.keys(this.run.members).filter(k => this.run.members[k].status === 'out' && k !== L.key(this.me)).concat(s.out || [])); this.forgetParty();
    Object.keys(this.chests).forEach(k => { this.reader.kept.add(k); if (this.chests[k].name) this.reader.names.set(k, this.chests[k].name); });
    this.missed();
  }
}
module.exports = { runs, Split, isName };
