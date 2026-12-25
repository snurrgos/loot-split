/* The line between this program and the party page, for the host and for a member. Both only
   speak plain HTTP to one address, so moving the party page online changes that address only. */
'use strict';
/* says what it is: Cloudflare turns callers without a proper name away */
const AGENT = 'LootSplit/1 (loot split program)';
/* the server's day starts at midnight UTC. Said in this PC's own time */
const newDay = () => new Date(Math.ceil((Date.now() + 1) / 864e5) * 864e5).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
const full = () => 'The party page is full for today and works again from ' + newDay() + '. The split goes on in the host\'s program.';
const post = async (url, body, headers, wait = 8000) => {
  const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json', 'User-Agent': AGENT, ...headers }, body: JSON.stringify(body), signal: AbortSignal.timeout(wait) });
  /* somebody else's server answers here: never take more than a split can be */
  let n = 0; const parts = []; if (r.body) for await (const d of r.body) { n += d.length; if (n > 4e6) throw new Error('The party page sent too much.'); parts.push(d); }
  let j = {}; const text = Buffer.concat(parts).toString('utf8'); try { j = JSON.parse(text) || {}; } catch (e) {} const day = !r.ok && (j.day === true || !j.error && (r.status === 429 || /\b1027\b/.test(text))); if (day) j = { error: full(), day }; if (!r.ok) throw Object.assign(new Error(j.error || 'The party page did not answer.'), { status: r.status, body: j }); return { j, r };
};
const ABC = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const newCode = () => Array.from({ length: 6 }, () => ABC[require('crypto').randomInt(ABC.length)]).join('');

/* HOST: keeps the room as it should be. If the server forgot it (a restart), it makes the same room again, with
   the same link and everybody who was in: the key is made here, and the room's name comes from the key. */
class HostLink {
  constructor(base) { this.base = base; this.room = ''; this.key = ''; this.code = ''; this.on = false; this.locked = false; this.viewers = []; this.drop = []; this.out = false; this.problem = ''; this.busy = false; this.talk = true; this.chat = { on: true, list: [], rev: '' }; this.mouth = []; }
  url() { return this.room ? this.base + '/p/' + this.room : ''; }
  invite() { return this.room ? this.url() + '#' + this.code : ''; }   // what is behind # stays in the browser: the page's server never logs it
  async open() { const key = this.key || require('crypto').randomBytes(32).toString('base64url'), { j } = await post(this.base + '/api/rooms', { viewers: this.viewers.map(v => ({ h: v.h, key: v.key, app: v.app })) }, { Authorization: 'Bearer ' + key }, /^https/.test(this.base) ? 75000 : 8000); this.room = j.room; this.key = key; if (!this.code) this.code = newCode(); this.on = true; }   // a free server that slept takes about a minute to wake up
  async close() { const { room, key } = this; Object.assign(this, { on: false, room: '', key: '', code: '', viewers: [], locked: false, problem: '', chat: { on: this.talk, list: [], rev: '' }, mouth: [] }); if (room) await post(this.base + '/api/rooms/' + room + '/end', {}, { Authorization: 'Bearer ' + key }).catch(() => {}); }
  freshCode() { this.code = newCode(); this.out = true; }
  keep() { const { on, room, key, code, locked, drop, out, talk } = this; return { on, room, key, code, locked, drop, out, talk }; }   // for a restart
  async sync(what) {   // → { events, reports } or null
    if (!this.on || this.busy) return null; this.busy = true; const drop = this.drop.splice(0), say = this.mouth.splice(0, 5), out = this.out; this.out = false;
    try {
      const { j } = await post(this.base + '/api/rooms/' + this.room, { ...what, code: this.code, locked: this.locked, drop, everyoneOut: out, talk: this.talk, say, heard: this.chat.rev }, { Authorization: 'Bearer ' + this.key });
      this.viewers = j.viewers; if (j.chat) this.chat = j.chat; this.problem = ''; return j;
    } catch (e) {
      this.drop.push(...drop); this.mouth.unshift(...say); this.out = this.out || out;
      if (e.status === 404) { const old = this.room; try { await this.open(); this.problem = old === this.room ? '' : 'The party page was restarted. Share the new link.'; } catch (e2) { this.problem = e2.status ? e2.message : 'No connection to the party page. Trying again.'; } } else this.problem = e.body && e.body.day ? e.message : 'No connection to the party page. Trying again.';
      return null;
    } finally { this.busy = false; }
  }
}
/* MEMBER: hands in what this player took, and gets the split back. */
class MemberLink {
  constructor() { this.on = false; this.state = null; this.problem = ''; this.link = ''; this.busy = false; this.lost = 0; this.v = ''; this.chat = { on: false, list: [], rev: '' }; }
  async join(link, code, name) {
    const t = String(link || '').trim(), m = /(https?:\/\/[^/\s]+)\/p\/([\w-]{22})(?![\w-])\/?(?:#([A-Za-z0-9]+))?/.exec(t);   // also in the middle of a pasted message
    if (!m) throw new Error(!t ? 'Paste the link from the host first.' : /^#?[A-Za-z0-9]{4,8}$/.test(t) ? 'That is only the code. Paste the whole link, from https to the last letter.' : 'That is not the invite. Paste the whole link from the host. It starts with https.'); code = code || m[3] || '';
    const url = m[1] + '/p/' + m[2]; if (!/^https:/.test(m[1]) && !/^http:\/\/(127\.0\.0\.1|localhost)(:|$)/.test(m[1])) throw new Error('That link is not safe to use (it does not start with https).'); if (!code) throw new Error('The end of the link is missing: the # and the code after it. Copy the whole link once more.');
    const a = await post(url + '/join', { code, app: true }), key = require('../lib/loot-core').key(name), mine = (a.j.names || []).find(x => x.key === key);
    if (!mine) throw new Error(name + ' is not in the host\'s party list, or is already connected. Ask the host to check.');
    const b = await post(url + '/join', { code, app: true, key }), c = b.r.headers.get('set-cookie') || '';
    Object.assign(this, { on: true, url, room: m[2], link: url + '#' + code, cookie: c.split(';')[0], state: null, problem: '', lost: 0, v: '', chat: { on: false, list: [], rev: '' } });
  }
  async post(what, body) { return (await post(this.url + '/' + what, body || {}, { Cookie: this.cookie })).j; }
  async sync(own, deaf) {   // deaf: this program does not hear the game now, so the host must not count on it
    if (!this.on || this.busy) return; this.busy = true;
    try { const s = this.state && this.state.split, r = own.report(this.room, this.state && this.state.tags); const got = await this.post('report', { deaf: !!deaf, have: this.state ? this.v : '', heard: this.chat.rev, ...(s ? { id: s.id, ...r } : {}) }); const { chat, ...rest } = got; if (chat) this.chat = { on: !!chat.on, list: Array.isArray(chat.list) ? chat.list.slice(-40) : [], rev: String(chat.rev) }; if (!got.same) { this.v = got.v; this.state = rest; } this.problem = ''; this.lost = 0; }
    catch (e) { const gone = e.status === 404 && Date.now() - (this.lost = this.lost || Date.now()) > 5 * 60e3;   // the host's program makes it again, usually within seconds
      if (e.status === 401 || e.status === 410 || gone) { this.on = false; this.state = null; this.problem = e.status !== 401 ? 'The host has closed the party page.' : 'You are not on the party page any more. The host has started with a new party, sent you out or made a new invite. Should you be in? Ask them for the link.'; } else this.problem = (e.body && e.body.day ? e.message : 'No connection.') + ' What you take is kept, and sent when it is back.'; }
    finally { this.busy = false; }
  }
  keep() { const { on, url, room, link, cookie } = this; return { on, url, room, link, cookie }; }   // for a restart
  async leave() { if (this.on) await this.post('leave').catch(() => {}); this.on = false; this.state = null; this.problem = ''; }
}
module.exports = { HostLink, MemberLink };
