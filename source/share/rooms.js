/* The party page: its rules. share/server.js puts Node's own web server around it, online/worker.mjs
   Cloudflare's. It keeps rooms in memory only: nothing about anybody is written down, and a
   room is gone 12 hours after the last sign of its host, or at once when the host ends it.

   PRIVATE  the link is unguessable, and it also takes a code
   PARTY    whoever comes in picks their own name from the host's party list, once each
   LOCKED   nobody new gets in; those who are in stay
   PROGRAM  a member's own program joins the same way, and hands in what that member took from
            the counted chests (lib/own.js). Only the host's program gets it, to put the names right
   ONLINE   a free server may stop at any moment, and then forgets everything. The link stays the same: the
            room's name comes from the host's key, so only that host can make it again, and the host's program
            brings along who was in (as hashes of what their browser holds). Nobody has to come in again
   MESSAGES only among those who are in, only when the host has them on, short, the last 30, gone with the page (lib/talk.js)
   LIMITS   per address: how many rooms, how many wrong codes, how many calls and how much they send. All rooms
            together only hold so much, so nobody can fill the server's memory. A big body is only read from
            somebody who is let in. Nothing is logged
   A room only ever holds what lib/split.js calls shared(), and those reports: no places, no
   chest names, nobody outside the party. */
'use strict';
const crypto = require('crypto'), path = require('path');
const { json, file, body, live } = require('../lib/http'), { runs } = require('../lib/runs'), { message, mayTalk, KEPT } = require('../lib/talk');
const PAGES = path.join(__dirname, 'pages'), COMMON = path.join(__dirname, '..', 'common');
const rnd = n => crypto.randomBytes(n).toString('base64url');
const same = (a, b) => { const x = crypto.createHash('sha256').update(String(a)).digest(), y = crypto.createHash('sha256').update(String(b)).digest(); return crypto.timingSafeEqual(x, y); };
const TRIES = 10, TRY_TIME = 5 * 60e3, GONE = 10e3, AWAY = 15e3, HOUR = 3600e3;
const hash = t => crypto.createHash('sha256').update('loot-split ' + t).digest('base64url'), roomOf = key => hash('room ' + key).slice(0, 22);

function createRooms({ now = Date.now, secure = false, download = '', online = false, ipHeader = '', keepFor = online ? HOUR : 12 * HOUR, maxRooms = online ? 500 : 5000, calls = 25, most = 40e6, stack = 2e6, squeeze = online } = {}) {
  const big = online ? 256 * 1024 : 512 * 1024; let held = 0;   // what all rooms hold now, in characters
  const rooms = new Map(), ended = new Map(), folk = new Map();   // folk: address → how much it did lately. Only online, gone after an hour
  /* one house has one IPv4 address, or a whole range of IPv6 addresses: the first half says which house */
  const house = ip => { if (!ip.includes(':') || /^::ffff:\d/i.test(ip)) return ip; const [a, b] = ip.split('::'), l = a.split(':'), r = b ? b.split(':') : []; if (b !== undefined) while (l.length + r.length < 8) l.push('0'); return l.concat(r).slice(0, 4).map(x => x.replace(/^0+(?=.)/, '').toLowerCase() || '0').join(':'); };
  const from = req => house(String((ipHeader && req.headers[ipHeader] || '').split(',').pop().trim() || req.socket.remoteAddress || '').slice(0, 60));
  function person(req) { const ip = from(req); let f = folk.get(ip); if (folk.size > 20000) folk.clear(); if (!f) folk.set(ip, f = { left: calls * 5, at: now(), made: [], tries: [], open: new Set() }); return f; }
  function tooMuch(req) { if (!online) return false; const f = person(req), t = now(); f.left = Math.min(calls * 5, f.left + (t - f.at) / 1000 * calls); f.at = t; if (f.left < 1) return true; f.left--; return false; }
  const weigh = (r, k, n) => { const old = r.size[k] || 0; if (n > old && held + n - old > most) throw Object.assign(new Error('The party pages are full right now. Try again later.'), { status: 503 }); held += n - old; if (n) r.size[k] = n; else delete r.size[k]; };
  const paid = req => { if (online) person(req).left -= req.size / 65536; };   // sending much counts as many calls
  const clean = () => { for (const [id, r] of rooms) if (now() - r.at > keepFor) end(id); for (const [id, t] of ended) if (now() - t > HOUR) ended.delete(id); for (const [ip, f] of folk) if (now() - f.at > HOUR && !f.open.size) folk.delete(ip); };
  let cleaned = now(); const sweep = () => { if (now() - cleaned > 60e3) { cleaned = now(); clean(); } };
  function end(id) { const r = rooms.get(id); if (!r) return; for (const k of Object.keys(r.size)) weigh(r, k, 0); rooms.delete(id); ended.set(id, now()); for (const v of r.viewers.values()) v.send.forEach(s => s.last({ out: 'over' })); }
  function out(r, token, why) { const v = r.viewers.get(token); if (!v) return; r.viewers.delete(token); weigh(r, 'v' + token, 0); v.send.forEach(s => s.last({ out: why })); }
  const mine = (r, t) => !!(r.control && r.control.who.includes(t) && r.viewers.get(t) && r.viewers.get(t).key === r.control.key);
  const say = (r, v) => ({ runs: [...r.viewers].some(([t, x]) => x === v && mine(r, t)), ...(v.app ? { tags: r.tags } : {}), you: v.key, away: now() - r.at > AWAY, locked: r.locked, region: r.region, split: r.split });
  /* only what is new goes out: online every byte counts */
  const tell = r => { for (const v of r.viewers.values()) { if (!v.send.size) continue; const t = JSON.stringify(say(r, v)); if (t === v.said) continue; v.said = t; v.send.forEach(s => s(JSON.parse(t))); } };
  /* messages go by themselves, so a take does not send them all again. Only to a page that asked for them: one from before does not know them */
  const talkOf = r => ({ on: !!r.talk, list: r.chat || [], rev: r.chatRev || '' });
  const tellChat = r => { for (const v of r.viewers.values()) for (const s of v.send) if (s.chat && s.chatRev !== r.chatRev) { s.chatRev = r.chatRev; s({ chat: talkOf(r) }); } };
  function speak(r, key, name, m) { r.chat = (r.chat || []).concat({ i: rnd(6), key, name, ...m }).slice(-KEPT); r.chatRev = rnd(6); weigh(r, 'chat', JSON.stringify(r.chat).length); tellChat(r); }
  const cookie = (req, id) => { const m = new RegExp('(?:^|;\\s*)ls_' + id + '=([\\w-]+)').exec(req.headers.cookie || ''); return m ? hash(m[1]) : ''; };
  const free = (r, app) => { const used = new Set([...r.viewers.values()].filter(v => v.app === app).map(v => v.key)); return r.members.filter(m => !used.has(m.key)).map(m => ({ key: m.key, name: m.name })); };

  function host(r, b, size) {
    weigh(r, 'split', size);
    r.at = now(); r.fresh = false;
    if (b.code && b.code !== r.code) { r.code = String(b.code); r.tries = []; }
    r.locked = !!b.locked; r.region = String(b.region || ''); r.members = (Array.isArray(b.members) ? b.members : []).slice(0, 40).map(m => ({ key: String(m.key), name: String(m.name).slice(0, 30) }));
    r.split = b.split || null; r.tags = (Array.isArray(b.tags) ? b.tags : []).slice(0, 100).map(String);
    /* the party leader: whoever is in under that name when the host picks them, else the first who comes in under it.
       Not somebody who takes the name after them */
    const c = b.control && b.control.key ? { key: String(b.control.key), at: Number(b.control.at) || 0 } : null;
    if (!c) r.control = null; else if (!r.control || r.control.key !== c.key || r.control.at !== c.at) { const who = [...r.viewers].filter(([, v]) => v.key === c.key).map(([t]) => t); r.control = { ...c, who, wait: !who.length }; }
    if (b.everyoneOut) [...r.viewers.keys()].forEach(t => out(r, t, 'closed'));
    for (const [t, v] of [...r.viewers]) if ((b.drop || []).includes(v.key) || !r.members.some(m => m.key === v.key)) { out(r, t, 'removed'); if ((b.drop || []).includes(v.key) && (r.chat || []).some(x => x.key === v.key)) { r.chat = r.chat.filter(x => x.key !== v.key); r.chatRev = rnd(6); } }   // what somebody who was sent out wrote goes with them
    const on = b.talk === true; if (on !== !!r.talk) { r.talk = on; r.chatRev = rnd(6); if (!on) { r.chat = []; weigh(r, 'chat', 0); } }
    if (on) for (const x of (Array.isArray(b.say) ? b.say : []).slice(0, 5)) { const m = message(x); if (m) speak(r, 'host:', String((r.split && r.split.hostName) || 'The host').slice(0, 30), m); }
    tell(r); tellChat(r);
    return { ...(b.talk === undefined || b.heard === (r.chatRev || '') ? {} : { chat: talkOf(r) }), runner: !r.control || r.control.wait || r.control.who.some(t => mine(r, t)), events: r.events.splice(0), viewers: [...r.viewers].map(([h, v]) => ({ h, key: v.key, app: v.app, here: v.app ? now() - v.at < GONE : v.send.size > 0, deaf: !!v.deaf })),
      reports: [...r.viewers.values()].filter(v => v.app && v.rep && v.rep.id === (r.split || {}).id).map(v => ({ key: v.key, on: now() - v.at < GONE && !v.deaf, seen: now() - v.at, since: now() - v.rep.since, opened: v.rep.opened, log: v.rep.log.map(({ ts, ...x }) => ({ ...x, age: now() - ts })) })) };
  }

  async function handle(req, res) {
    sweep(); res.squeeze = squeeze && /\bgzip\b/.test(req.headers['accept-encoding'] || '');
    try {
      if (tooMuch(req)) return json(res, 429, { error: 'Too much at once. Wait a moment.' });
      const url = new URL(req.url, 'http://x'), p = url.pathname.split('/').filter(Boolean), post = req.method === 'POST';
      if (!p.length && req.method === 'GET') return file(res, PAGES, 'about.html'); if (p[0] === 'health') return json(res, 200, { ok: true, sees: !ipHeader || !!req.headers[ipHeader] });   // sees: does each caller's own address come through?
      if (p[0] === 'common' && p[1] === 'fonts' && p.length === 3) return file(res, path.join(COMMON, 'fonts'), p[2]); if (p[0] === 'common' && p.length === 2) return file(res, COMMON, p[1]);
      if (p[0] === 'pages' && p.length === 2) return file(res, PAGES, p[1]);
      if (p[0] === 'api' && p[1] === 'rooms' && post) {   // the host's app
        const key = (req.headers.authorization || '').replace(/^Bearer /, '');
        if (p.length === 2) {   // a new room, or the same one again after this server lost it
          if (!/^[\w-]{43}$/.test(key)) return json(res, 400, { error: 'No key.' }); const id = roomOf(key); clean(); if (rooms.has(id)) return json(res, 200, { room: id }); const b = await body(req, 32768); paid(req); if (rooms.has(id)) return json(res, 200, { room: id });
          if (rooms.size >= maxRooms) return json(res, 503, { error: 'The party pages are full right now. Try again later.' });
          if (online) { const f = person(req); f.made = f.made.filter(t => now() - t < HOUR); if (f.made.length >= 20) return json(res, 429, { error: 'Too many party pages from your address. Try again in an hour.' }); f.made.push(now()); }
          const was = (Array.isArray(b.viewers) ? b.viewers : []).slice(0, 80).filter(v => v && /^[\w-]{43}$/.test(v.h)).map(v => [v.h, { key: String(v.key).slice(0, 40), app: !!v.app, at: now(), send: new Set() }]);
          ended.delete(id); rooms.set(id, { key, code: rnd(16), locked: true, region: '', members: [], split: null, tags: [], viewers: new Map(was), size: {}, events: [], tries: [], at: now(), fresh: true }); return json(res, 200, { room: id });
        }
        const r = rooms.get(p[2]);
        if (!r || !same(key, r.key)) return json(res, 404, { error: 'No such room.' });
        const b = await body(req, big); paid(req); if (rooms.get(p[2]) !== r) return json(res, 404, { error: 'No such room.' });
        if (p[3] === 'end') { end(p[2]); return json(res, 200, {}); }
        return json(res, 200, host(r, b, req.size));
      }
      if (p[0] !== 'p' || !/^[\w-]{22}$/.test(p[1] || '')) return json(res, 404, { error: 'Not found.' });
      const id = p[1], r = rooms.get(id), token = cookie(req, id), me = r && !r.fresh && r.viewers.get(token);
      if (p.length === 2 && req.method === 'GET') return file(res, PAGES, 'party.html');
      if (!r || r.fresh) return ended.has(id) ? json(res, 410, { error: 'This page is closed.' }) : json(res, 404, { error: 'This page is not here now.' });
      if (p[2] === 'live') {
        if (!me) return json(res, 401, { error: 'Not in.', locked: r.locked });
        const f = online ? person(req) : null, send = live(req, res, () => { me.send.delete(send); if (f) f.open.delete(send); }, { stack, beat: () => { sweep(); if (rooms.get(id) === r) tell(r); } }); me.send.add(send); if (f) { f.open.add(send); if (f.open.size > 40) [...f.open][0].last({ out: 'tabs' }); } if (me.send.size > 4) [...me.send][0].last({ out: 'tabs' }); me.said = JSON.stringify(say(r, me)); send(say(r, me)); if (url.searchParams.get('chat') === '1') { send.chat = true; send.chatRev = r.chatRev; send({ chat: talkOf(r) }); } return;
      }
      if (p[2] === 'me') return json(res, 200, { in: !!me, locked: r.locked, download });
      if (!post) return json(res, 404, { error: 'Not found.' });
      if (!me && p[2] !== 'join') return json(res, 401, { error: 'Not in.' });   // before anything big is read
      const b = await body(req, p[2] === 'report' ? big : 4096); paid(req); if (rooms.get(id) !== r || me && r.viewers.get(token) !== me) return json(res, 401, { error: 'Not in.' });
      if (p[2] === 'join') {
        if (me) return json(res, 200, { in: true });
        if (r.locked) return json(res, 403, { error: 'The host has locked this page. Ask them to unlock it for a moment.', locked: true });
        r.tries = r.tries.filter(t => now() - t < TRY_TIME);
        const f = online ? person(req) : null; if (f) f.tries = f.tries.filter(t => now() - t < TRY_TIME);
        if (r.tries.length >= (online ? TRIES * 5 : TRIES) || f && f.tries.length >= TRIES) return json(res, 429, { error: 'Too many wrong codes. Try again in a few minutes.' });
        if (!same(String(b.code || '').toUpperCase().replace(/[^A-Z0-9]/g, ''), r.code)) { r.tries.push(now()); if (f) f.tries.push(now()); return json(res, 403, { error: 'That code is not right.' }); }
        const app = !!b.app, names = free(r, app); if (!b.key) return json(res, 200, { names });
        const m = names.find(x => x.key === b.key); if (!m) return json(res, 409, { error: 'That name is already here.', names });
        const t = rnd(24); r.viewers.set(hash(t), { key: m.key, app, at: now(), send: new Set() }); if (r.control && r.control.wait && r.control.key === m.key) { r.control.who = [hash(t)]; r.control.wait = false; } if (r.events.length < 100) r.events.push({ t: 'joined', key: m.key });
        return json(res, 200, { in: true }, { 'Set-Cookie': `ls_${id}=${t}; Path=/p/${id}; HttpOnly; SameSite=Strict; Max-Age=43200${secure ? '; Secure' : ''}` });
      }
      if (!me) return json(res, 401, { error: 'Not in.' });
      if (p[2] === 'report') {   // a member's program: everything they took so far, and what the page knows back
        me.at = now(); me.deaf = b.deaf === true; const num = v => Math.max(0, Number(v) || 0), str = v => String(v).slice(0, 60);
        if (me.app && b.id && Array.isArray(b.log)) weigh(r, 'v' + token, req.size); if (me.app && b.id && Array.isArray(b.log)) me.rep = { id: str(b.id), since: now() - num(b.age), opened: (Array.isArray(b.opened) ? b.opened : []).slice(0, 100).map(str), log: b.log.slice(-1500).map(x => ({ i: str(x.i), c: str(x.c), id: str(x.id), n: Math.trunc(Number(x.n)) || 0, ts: now() - num(x.age) })) };
        const t = JSON.stringify(say(r, me)), v = hash(t).slice(0, 12); return json(res, 200, { ...(b.have === v ? { same: true } : { ...JSON.parse(t), v }), ...(b.heard === undefined || b.heard === (r.chatRev || '') ? {} : { chat: talkOf(r) }) });
      }
      if (p[2] === 'say') {
        const m = message(b); if (!r.talk) return json(res, 403, { error: 'The host has switched messages off.' }); if (!m) return json(res, 400, { error: 'Write something first.' });
        if (m.kind === 'nudge' && !mine(r, token)) return json(res, 403, { error: 'Only the host and the party leader can do that.' });
        if (!mayTalk(me.talked = me.talked || [], now())) return json(res, 429, { error: 'A little slower. Try again in a few seconds.' }); speak(r, me.key, (r.members.find(x => x.key === me.key) || {}).name || '', m); return json(res, 200, {});
      }
      if (p[2] === 'done') { if (r.events.length < 100) r.events.push({ t: 'done', key: me.key }); return json(res, 200, {}); }   // only ever for themselves
      if (p[2] === 'later') { if (r.events.length < 100) r.events.push({ t: 'later', key: me.key }); return json(res, 200, {}); }   // let the next one go first: only their own turn
      if (p[2] === 'run') {   // the party leader presses something. The host's program checks it once more, and does it
        const a = runs(b); if (!mine(r, token)) return json(res, 403, { error: 'You are not the party leader.' }); if (!a) return json(res, 400, { error: 'That is not possible from here.' });
        if (r.events.length >= 100) return json(res, 429, { error: 'One moment, the host is not answering.' }); r.events.push({ t: 'run', key: me.key, a }); return json(res, 200, {});
      }
      if (p[2] === 'ask') {   // may I lead? The party leader answers with their own buttons (run, above)
        if (me.asked && now() - me.asked < 2000 && b.on !== false) return json(res, 429, { error: 'One moment, you have just asked.' }); me.asked = now(); if (r.events.length < 100) r.events.push({ t: 'ask', key: me.key, on: b.on !== false }); return json(res, 200, {});
      }
      if (p[2] === 'leave') { out(r, token, 'left'); return json(res, 200, {}); }
      json(res, 404, { error: 'Not found.' });
    } catch (e) { if (!res.headersSent) json(res, e.status || 500, { error: e.status ? e.message : 'Something went wrong.' }); else res.end(); }
  }
  /* for a restart of the program it runs in: the same links, and everybody who was in is still in */
  const keep = () => [...rooms].map(([id, r]) => [id, { ...r, hashed: true, chat: [], chatRev: rnd(6), viewers: [...r.viewers].map(([t, { send, ...v }]) => [t, v]) }]);
  const back = list => { for (const [id, r] of list || []) rooms.set(id, { ...r, size: {}, viewers: new Map(r.viewers.map(([t, v]) => [r.hashed ? t : hash(t), { ...v, send: new Set() }])) }); };
  return { handle, clean, rooms, keep, back, held: () => held };
}
module.exports = { createRooms, roomOf };
