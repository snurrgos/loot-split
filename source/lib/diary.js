/* WHAT HAPPENED, in plain lines: for the log on this PC, and for the report somebody can send when something goes wrong.
   Nobody's name is in it. The player here is "you" and the others are "player 1", "player 2", in the order they came;
   chests are numbered. Party links, addresses and the folder of this PC's user are taken out of every line. */
'use strict';
const os = require('os');
const LINK = { program: 'connected with the program', page: 'on the page', deaf: 'connected, but does not hear the game', lost: 'lost', away: 'away' };
const MANY = 400, clock = t => { const d = new Date(t), p = n => String(n).padStart(2, '0'); return p(d.getHours()) + ':' + p(d.getMinutes()) + ':' + p(d.getSeconds()); }, count = (n, one) => n + ' ' + one + (n === 1 ? '' : 's');
const safe = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
class Diary {
  constructor({ now = Date.now, say = t => this.add(t), home = os.homedir(), user = os.userInfo().username, pc = os.hostname() } = {}) { Object.assign(this, { now, say, lines: [], who: new Map(), names: new Map(), chests: new Map(), was: {}, linked: '{}', hide: [home, home.replace(/\\/g, '/'), pc, user].filter(x => x && x.length > 2) }); }
  /* the number stays with the person for as long as the program runs */
  know(key, name, me) { if (!key) return ''; if (name) this.names.set(String(name).toLowerCase(), key); if (me) this.who.set(key, 'you'); else if (!this.who.has(key)) this.who.set(key, 'player ' + (1 + [...this.who.values()].filter(x => x !== 'you').length)); return this.who.get(key); }
  clean(t) {
    let s = String(t); for (const h of this.hide) s = s.replace(new RegExp(safe(h), 'gi'), '~');
    s = s.replace(/\b[a-z]+:\/\/(?!127\.0\.0\.1)[^\s"')]+/gi, '(an address)').replace(/\b(?!127\.0\.0\.1)\d{1,3}(\.\d{1,3}){3}\b/g, '(an address)').replace(/\S+@\S+\.\w+/g, '(an address)').replace(/[\w-]{20,}/g, x => /[a-z]/.test(x) && /[A-Z]/.test(x) && /\d/.test(x) ? '(hidden)' : x);
    const l = [...this.names.keys()].sort((a, b) => b.length - a.length); return l.length ? s.replace(new RegExp('(?<![\\w])(' + l.map(safe).join('|') + ')(?![\\w])', 'gi'), x => this.who.get(this.names.get(x.toLowerCase())) || x) : s;
  }
  add(t) { const s = this.clean(t); this.lines.push(clock(this.now()) + ' ' + s); if (this.lines.length > MANY) this.lines.shift(); return s; }
  note(t) { this.say(t); }
  chest(k) { if (!this.chests.has(k)) this.chests.set(k, 'chest ' + (this.chests.size + 1)); return this.chests.get(k); }
  /* the whole page, each time it changed: the own split, the party page, and the split of somebody else */
  page(w) {
    this.look(w.split); const l = JSON.stringify([w.party.on, w.party.problem, w.links]), m = w.member, s = m.on && m.state && m.state.split;
    if (l !== this.linked) { const [on, problem, links] = JSON.parse(this.linked.length > 2 ? this.linked : '[false,"",{}]'); this.linked = l; if (on !== w.party.on) this.note('Party page: ' + (w.party.on ? 'open' : 'closed')); if (problem !== w.party.problem && w.party.problem) this.note('Party page: ' + w.party.problem); for (const k in w.links) if (links[k] !== w.links[k]) this.note('Party page: ' + (this.know(k) || 'somebody') + ' is ' + (LINK[w.links[k]] || w.links[k])); }
    if (!!this.was.in !== m.on) { this.was.in = m.on; this.was.other = null; this.note(m.on ? 'Joined the split of somebody else' : 'Out of the split of somebody else' + (m.problem ? ': ' + m.problem : '')); } else if (m.on && m.problem && m.problem !== this.was.problem) this.note('Party page: ' + m.problem); this.was.problem = m.problem;
    if (s) this.look({ ...s, meKey: m.state.you, hidden: [], chests: [], sums: null }, 'other');
  }
  /* one split: what is new since the last look */
  look(v, side = 'own') {
    const o = this.was[side], on = (a, b) => !o || JSON.stringify(a) !== JSON.stringify(b); this.was[side] = null;
    for (const p of v.people.concat(v.hidden || [])) this.know(p.key, p.name, p.key === v.meKey); if (o && o.id !== v.id && v.step !== 'party') this.chests.clear();
    const n = { id: v.id, step: v.step, people: v.people.map(p => [p.key, p.share]), chests: v.chests.map(c => [c.key, c.n, c.unread, c.counts, c.in]), takes: Object.fromEntries(v.takes.map(t => [t.key, [t.by, t.id, t.n, t.sure]])), loose: v.loose.map(t => t.key), turn: (v.turn && v.turn.key) || '', ready: v.people.filter(p => p.ready).map(p => p.key), waits: v.chests.filter(c => (v.openAgain || []).includes(c.name)).map(c => c.key), paid: v.pay.filter(p => p.done).length, lead: v.leader.key, sums: v.sums };
    const who = k => this.know(k) || 'nobody', many = n => n === 1 ? '1 person' : n + ' people', thing = (id, x) => id + (x > 1 ? ' x' + x : '');
    if (on(n.people, o && o.people)) this.note('Party: ' + many(n.people.length) + ', ' + count(n.people.filter(p => p[1]).length, 'share') + (o ? '' : ', step ' + v.step));
    if (o && (o.step !== n.step || o.id !== n.id)) this.note('Step: ' + n.step + (n.step === 'take' ? (v.sums ? ', ' + count(v.chests.filter(c => c.in).length, 'chest') + ', ' + count(v.sums.scanned, 'item') : '') + ', total ' + v.total + ', each ' + v.share : n.step === 'done' && v.sums ? ', ' + v.sums.scanned + ' scanned, ' + v.sums.taken + ' taken, ' + v.sums.left + ' left' : ''));
    for (const c of n.chests) { const b = o && o.chests.find(x => x[0] === c[0]); if (n.step === 'scan' ? !b || on(c.slice(1, 4), b.slice(1, 4)) : b && b[4] !== c[4]) this.note('Scan: ' + this.chest(c[0]) + ', ' + count(c[1], 'item') + (c[2] ? ', ' + c[2] + ' not read' : '') + (n.step === 'scan' ? c[3] ? '' : ', not counted' : c[4] ? ', in the split' : ', not in the split')); }
    if (o && o.id === n.id) {
      for (const k in n.takes) { const [by, id, x, sure] = n.takes[k], b = o.takes[k]; if (!b) this.note('Took: ' + (by ? who(by) : 'nobody named') + ', ' + thing(id, x) + (sure ? ', certain' : ', seen in the chest')); else if (b[0] !== by) this.note('Moved: ' + thing(id, x) + ' from ' + (b[0] ? who(b[0]) : 'nobody') + ' to ' + (by ? who(by) : 'nobody')); else if (b[2] !== x) this.note('Changed: ' + (by ? who(by) : 'nobody named') + ', ' + thing(id, x) + ', was ' + b[2]); }
      for (const k in o.takes) if (!n.takes[k] && Object.keys(n.takes).length < 200) this.note('Back: ' + thing(o.takes[k][1], o.takes[k][2]) + ', had ' + (o.takes[k][0] ? who(o.takes[k][0]) : 'nobody named'));
      if (n.loose.length > o.loose.length) this.note('Without a name: ' + count(n.loose.length, 'thing'));
      if (n.turn !== o.turn && n.turn) this.note('Turn: ' + who(n.turn)); for (const k of n.ready) if (!o.ready.includes(k)) this.note('Done: ' + who(k)); if (n.waits.length && n.waits.join() !== o.waits.join()) this.note('Waits until opened once more: ' + n.waits.map(x => this.chest(x)).join(', ')); if (n.paid !== o.paid) this.note('Paid: ' + n.paid + ' of ' + v.pay.length);
    }
    if (o && n.lead !== o.lead) this.note('Leader: ' + who(n.lead)); this.was[side] = n;
  }
  /* what somebody copies: how it is now, and the last lines. `before`: lines of an earlier start, out of the log file */
  report(facts, before = []) { return ['Loot Split report', ...facts.map(x => this.clean(x)), '', 'What happened last, newest at the bottom:', ...before.concat(this.lines).slice(-150).map(x => this.clean(x))].join('\n'); }
}
module.exports = { Diary };
