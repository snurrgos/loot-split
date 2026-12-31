/* The program each player runs. It listens to their own game, and shows one page in the browser
   on their own PC. They either HOST a split, or JOIN somebody else's.

     npm start        for real, on the PC the game runs on
     npm run demo     a made-up party plays by itself, nothing from the game is needed

   Addresses: this page 4500, the party page 4600. PARTY_PAGE=https://… uses a party page that is
   online instead of the one on this PC. Both only answer on this PC until then. */
'use strict';
const http = require('http'), fs = require('fs'), path = require('path');
const { Split } = require('../lib/split'), { REGIONS, follow } = require('../lib/region'), L = require('../lib/loot-core');
const { textOf, json, file, body, live } = require('../lib/http'), { folderOf } = require('./window'), { spawn } = require('child_process'), { HostLink, MemberLink } = require('./link'), { loadItems } = require('./items'), { watched, guard, self } = require('./guard'), update = require('./update'), { Diary } = require('../lib/diary'), { message, mayTalk } = require('../lib/talk');

/* the one-file program keeps its data beside itself; not in AppData, see windows/install.ps1 */
const HOME = globalThis.LOOT ? path.join(require('os').homedir(), 'LootSplit') : path.join(__dirname, '..', 'data');
/* The number an update compares goes up by one each time. People see it as 2.0, 2.1 and so on (25 December 2026) */
const nice = v => v >= 31 ? '2.' + (v - 31) : String(v);
const START = Date.now(), VERSION = 44, STUCK = Number(process.env.STUCK) || 10e3, DEMO = process.argv.includes('--demo'), AGAIN = process.argv.includes('--again'), PORT = Number(process.env.PORT) || 4500, PARTY_PORT = Number(process.env.PARTY_PORT) || 4600;
const DATA = process.env.DATA || path.join(HOME, DEMO ? 'demo' : ''), ONE = globalThis.LOOT, PARTY_PAGE = (process.env.PARTY_PAGE || (ONE && ONE.page) || '').replace(/\/$/, '');
const NOTICE = 2;   // raise it when the words of the notice change (common/ui.js): then everybody sees it once more
const OWN = require('./capture').quiet();   // installed with its own listening part: then it listens by itself, without a question from Windows
const LOGS = ONE && (process.platform === 'win32' || !!process.env.LOOT_SPLIT_SHELL);   // an installed program: no terminal to read there
const PAGES = path.join(__dirname, 'pages'), COMMON = path.join(__dirname, '..', 'common');

async function main() {
  if (process.argv.includes('--check')) return process.stdout.write('Loot Split ' + VERSION + '\n', () => process.exit(0));   // an update asks this before it is put in place
  fs.mkdirSync(DATA, { recursive: true }); if (process.argv.includes('--guard')) return guard(DATA); if (process.argv.includes('--watch')) return update.watcher(DATA, PORT);
  const diary = new Diary();
  if (LOGS) {   // what goes wrong is kept in a file. It goes on after a restart, so it also shows how the one before ended
    const f = path.join(DATA, 'log.txt'), say = (...a) => { try { fs.appendFileSync(f, new Date().toISOString() + ' ' + diary.clean(a.join(' ')) + '\n'); } catch (e) {} };
    try { if (fs.existsSync(f) && fs.statSync(f).size > 5e5) fs.renameSync(f, path.join(DATA, 'log-before.txt')); } catch (e) {} console.log = console.warn = console.error = say;
    say('Version ' + nice(VERSION) + ' starts' + (AGAIN ? ' again' : ''));
  }
  /* what the program says goes into the log and into the report; neither has anybody's name in it, see lib/diary.js */
  for (const k of ['log', 'warn', 'error']) { const out = console[k].bind(console); console[k] = (...a) => { diary.add(a.join(' ')); out(...a); }; } diary.say = t => console.log(t);
  process.on('exit', c => console.log('Ended (' + c + ')'));
  /* whatever goes wrong is written down, and then the guard starts it again */
  process.on('uncaughtException', e => { console.error('Stopped by an error: ' + (e && e.stack || e)); try { if (!DEMO) keepSplit(); } catch (x) {} process.exit(1); });
  let keepSplit = () => {}, mind = null; const bye = why => { console.log('Closing: ' + why); keepSplit(); };
  for (const s of ['SIGINT', 'SIGTERM', 'SIGHUP', 'SIGBREAK']) try { process.on(s, () => { bye(s + ' from Windows or another program'); if (!mind || !/INT|TERM/.test(s)) process.exit(0); mind.bye(() => process.exit(0)); setTimeout(() => process.exit(0), 500); }); } catch (e) {}   // a closed terminal is no wish to quit: then it comes back
  const read = (f, d) => { try { return JSON.parse(fs.readFileSync(path.join(DATA, f), 'utf8')); } catch (e) { return d; } };
  const write = (f, v) => { const t = path.join(DATA, f); fs.writeFileSync(t + '.new', JSON.stringify(v)); fs.renameSync(t + '.new', t); };   // never half a file
  /* handed over by the program before this one, seconds ago. It holds keys, so it is gone once read */
  const left = read('restart.json', null), again = left && (AGAIN || left.update) ? left : null;   /* after an update the installer starts it, and only the listening part goes on */ try { fs.unlinkSync(path.join(DATA, 'restart.json')); } catch (e) {} const from = again && Date.now() - again.at < 60e3 ? again : {};
  const items = await loadItems(HOME), hadWindow = !!(left && left.update);
  const set = { region: DEMO ? 'europe' : '', overlay: false, tips: true, ...read('settings.json', {}) }, stage = { at: 0, show: null, want: null }, /* stage: a stream with its own overlay, see STREAMER MODE */ game = { heard: 0, problem: '' };
  /* A NEW VERSION, see update.js. Only the installed program can be updated; the others are somebody's work in progress */
  const script = ONE && /^loot-split\.js$/.test(path.basename(process.argv[1] || '')) && process.env.LOOT_SPLIT_TRY !== '1' ? process.argv[1] : '', up = { news: null, busy: '', problem: '', knows: false, done: from.updated === VERSION, undone: 0 };
  if (from.undone) { up.undone = set.bad = Number(from.undone) || 0; if (!DEMO) write('settings.json', set); }
  /* every split is kept by itself, with who took what, also when it is stopped or the program falls */
  let past = DEMO ? [] : read('history.json', []), kept = ''; if (!Array.isArray(past)) past = [];
  const keepPast = () => { const e = split.record(), t = e && JSON.stringify(e); if (!e || t === kept) return; kept = t; past = [e, ...past.filter(x => x.id !== e.id)].slice(0, 50); if (!DEMO) write('history.json', past); };
  let dirty = true, unsaved = false;
  const split = new Split({ items, changed: () => { dirty = true; unsaved = true; } }); split.load(DEMO ? null : read('split.json', null));
  keepSplit = () => { if (!DEMO) write('split.json', split.save()); }; if (from.fell) console.log('Back after it fell, on step ' + split.step);
  split.own.back(from.own);
  /* after a restart the program before this one may need a moment to let go of the port */
  const listen = (server, port, ready, no) => { let n = 0; server.on('error', e => AGAIN && e.code === 'EADDRINUSE' && n++ < 60 ? setTimeout(() => server.listen(port, '127.0.0.1'), 250) : no(e)); server.on('listening', ready); server.listen(port, '127.0.0.1'); };
  const share = PARTY_PAGE ? null : require('../share/server').createShare(); if (share) { share.back(from.rooms); listen(share.server, PARTY_PORT, () => {}, () => {}); }
  const host = new HostLink(PARTY_PAGE || 'http://127.0.0.1:' + PARTY_PORT), member = new MemberLink();
  host.talk = set.talk !== false; Object.assign(host, from.host); Object.assign(member, from.member);

  split.say = (t, k) => console.log(t + (k ? ' ' + (diary.know(k) || 'somebody') : ''));
  /* what was pressed, and where: a log that only shows what changed can't tell a press from something the game did (24 December 2026) */
  const pressed = (a, by) => { if (a.do === 'me') return; const x = [a.key, a.to, a.name].filter(v => typeof v === 'string' && v && v !== '-').map(v => diary.know(L.key(v)) || 'somebody'); console.log('Pressed in ' + by + ': ' + String(a.do).slice(0, 20) + (a.chest && a.chest !== '*' ? ', ' + diary.chest(a.chest) : a.chest ? ', all that wait' : '') + (x.length ? ', ' + x.join(' to ') : '') + (typeof a.on === 'boolean' ? a.on ? ', on' : ', off' : '')); };
  const feed = { onEvent: (c, p) => split.event(c, p), onRequest: (o, p) => split.request(o, p), onZone: z => split.zone(z), onGap: () => split.missed(), onMe: (n, id) => { split.self(id, n); const was = split.me; if (split.heardMe(n, host.on || member.on)) { if (split.me !== was) console.log('Character: from the game' + (!was ? '' : was.toLowerCase() === split.me.toLowerCase() ? ', the same one with other capitals' : ', another one than before')); dirty = true; } }, onRegion: follow({ get: () => set.region, busy: () => split.step !== 'party', picked: () => !!set.picked, heard: r => { if (r === (game.server || '')) return; game.server = r; dirty = true; if (r) console.log('Server: the game says ' + REGIONS[r].name + ', and ' + (set.picked ? 'another one is picked by hand' : 'a split is open')); }, set: r => { console.log('Server: ' + REGIONS[r].name + ', from the game' + (set.region ? ' (was ' + (REGIONS[set.region] || { name: set.region }).name + ')' : '')); set.region = r; if (!DEMO) write('settings.json', set); dirty = true; } }), state: game };
  if (DEMO) require('./demo').start({ split, host, items, feed, partyPage: host.base }); 
  const ears = DEMO ? null : require('./capture').start(feed, { dir: DATA, again: from.ears,   /* asks Windows only once this copy has the port: a second one just opens the window */ changed: () => { dirty = true; } });

  /* looked for when it starts and a few times a day, unless switched off. No answer is no problem: then there is no news */
  const quiet = () => (split.step === 'party' || split.step === 'done') && !member.on;
  async function news(asked) {
    if (!script || up.busy || (!asked && set.news === false)) return; up.problem = '';
    try { const n = await update.look(); up.news = n.version > VERSION && (process.platform !== 'darwin' || !process.env.LOOT_SPLIT_SHELL || n.mac) ? { ...n, byHand: n.byHand || !!process.env.LOOT_SPLIT_SHELL } : null;   /* LootSplit.exe lies in Program Files: a new version comes with its installer */ up.knows = true; if (up.news) console.log('Version ' + nice(n.version) + ' is out'); } catch (e) { up.news = null; up.knows = false;   /* it could not look, so it never says "this is the newest one" */ if (asked) up.problem = e.status === 404 ? 'There is no news about new versions yet.' : e.status || e.name === 'TypeError' || e.name === 'TimeoutError' ? 'It could not look for a new version. Is the internet there? Try again later.' : e.message; }
    dirty = true;
  }
  setTimeout(news, 15e3).unref(); setInterval(news, 6 * 3600e3).unref();
  async function renew(by) {
    const n = up.news; if (!n || n.byHand || up.busy || going) return; if (!quiet()) throw new Error('First finish the split. The update waits for you.');
    up.busy = 'Getting version ' + nice(n.version) + '…'; up.problem = ''; dirty = true; console.log('Update to version ' + n.version + ' pressed in ' + by);
    try { const b = await update.take(n); if (!quiet()) throw new Error('A split has started, so the update waits.'); up.busy = 'Checking it…'; dirty = true; await update.place(script, b, n.version); up.busy = 'Starting version ' + nice(n.version) + '…'; dirty = true; tell(); restart(by, n.version); }
    catch (e) { up.busy = ''; up.problem = e.code ? 'The new version could not be saved on this PC. You keep this one.' : e.name === 'TypeError' || e.name === 'TimeoutError' ? 'The new version could not be fetched. Is the internet there? You keep this one.' : e.message; console.warn('Update: ' + e.message); dirty = true; }
  }
  /* how each person is linked: their own program, the party page, or not at all, which is no fault: the host counts for them */
  function links() {
    const o = {}; if (!host.on) return o;
    for (const v of host.viewers) { const is = v.app ? v.here ? v.deaf ? 'deaf' : 'program' : 'lost' : v.here ? 'page' : 'away'; if (!o[v.key] || v.app) o[v.key] = is; } return o;
  }
  /* for another program on this PC: the whole split, with the numbers behind it. Nothing about the party page */
  /* STREAMER MODE, off for everybody who does not stream. One switch says whether viewers see the split. With a stream
     program connected (it tells /stream) that is the same switch as over there: pressed here it is asked for there,
     and only what it answers counts. Without one it is the overlay of this program. Only this PC gets here: no
     member, also not the party leader, can reach it, and hiding never stops the counting */
  const staged = () => Date.now() - stage.at < 20e3, seen = () => staged() && stage.show === true,
    /* the person's own choice wins: off stays off with a control page connected too. Without a choice, a connected one switches it on */
    streams = () => set.streamer === false ? !!set.overlay : !!(set.streamer || set.overlay || staged()), begins = () => set.streamer !== false && set.onstream !== false;
  const shown = () => staged() && stage.show !== null ? stage.show : staged() ? begins() : !!set.overlay;
  /* a split is open here, but the control page counts another one (28 December 2026): then viewers do not see this one, and that is said */
  const stuck = () => staged() && !!stage.off && split.step !== 'party' && !member.on && Date.now() - stage.off > STUCK;
  const air = () => ({ on: streams() || seen(), mode: streams(), show: stage.want ? stage.want.show : shown(), wait: !!stage.want, linked: staged(), going: staged() && stage.show !== null, stuck: stuck(), seen: overlays.size, had: !!set.obs, sample: sampleTill > Date.now() });
  /* made-up loot on the overlay of this program for ten seconds, to see that OBS has it. Never on the overlay of a connected stream */
  /* THE FILE FOR OBS, see pages/obs.html. It lies beside the program's own files, is written again at every start, and is shown in its folder to be dragged from there */
  const obsFile = path.join(DATA, 'Loot Split overlay.html'), putObs = () => { const t = textOf(PAGES, 'obs.html').replace('127.0.0.1:4500', '127.0.0.1:' + PORT); let was = ''; try { was = fs.readFileSync(obsFile, 'utf8'); } catch (e) {} if (was !== t) fs.writeFileSync(obsFile, t); };
  const showObs = () => { putObs(); if (process.env.LOOT_SPLIT_NO_FOLDER) return; const [f, a, o] = folderOf(process.platform, obsFile); spawn(f, a, { ...o, detached: true, stdio: 'ignore' }).on('error', e => console.error('Folder:', e.message)).unref(); };
  if (streams()) try { putObs(); } catch (e) { console.error('The file for OBS:', e.message); }
  let oldPage = false; let sampleTill = 0; const sampleSplit = () => { const p = (key, name, value) => ({ key, name, share: true, items: 1, value, ready: false }), t = (by, id, name, value) => ({ key: by + id, by, id, name, n: 1, value, ts: 1, sure: true }); return { id: 'test', step: 'take', total: 900000, items: 3, share: 300000, people: [p('a', 'This is a test', 280000), p('b', 'Anna', 150000), p('c', 'Ben', 0)], takes: [t('a', 'T6_BAG', 'Bag', 280000), t('b', 'T5_CAPE', 'Cape', 150000)], turn: { key: 'c', name: 'Ben' }, left: [], pay: [], loose: [] }; };
  const onOverlay = () => sampleTill > Date.now() ? { on: true, start: START, split: sampleSplit() } : shown() ? { on: true, start: START, split: partySplit() } : { on: false, start: START };
  function onStream(show) {
    console.log((show ? 'Show' : 'Hide') + ' on stream pressed: ' + (!staged() ? 'its own overlay' + (split.step === 'party' ? ', no split is open' : '') : stage.show === null ? split.step === 'party' ? 'no split is open, so it counts for the next one' : 'the control page counts another split, so it counts for the next one' : 'asked the control page'));
    if (!staged()) { set.overlay = show; return; }
    if (stage.show === null) { set.onstream = show; return; }   // no split now: how the next one starts
    const w = stage.want = { show, id: Date.now() }; setTimeout(() => { if (stage.want === w) { stage.want = null; dirty = true; } }, 6000).unref();
  }
  const outside = () => ({ stream: { begin: begins(), want: stage.want }, v: 1, version: VERSION, region: set.region, picked: !!set.picked, other: game.server && game.server !== set.region ? game.server : '', sound: set.sound !== false, hears: Date.now() - game.heard < 60e3, need: !!game.need, problem: game.problem, links: links(), pricesAt: 0, split: member.on ? null : split.view(), run: member.on ? null : split.result().run }), others = new Set(); let lastOut = '';
  const pages = new Set(), overlays = new Set();
  /* HOST OR JOIN: asked when the program is opened, and when its window comes back after a while. Never in the middle of
     something: an open split or party page, or a split somebody joined, says enough */
  let role = '', away = 0; const asks = () => !role && !member.on && !host.on && split.step === 'party' && !!split.me;
  const partySplit = () => member.on ? member.state && member.state.split : split.shared();
  /* messages of the party page this program has open, or is in */
  const chatNow = () => member.on ? { ...member.chat, me: member.state ? member.state.you : '' } : host.on ? { ...host.chat, on: host.talk, me: 'host:', mine: true } : null, talked = [];
  function view() {
    return {
      links: links(), pricesAt: 0,
      choose: asks(), version: VERSION, shown: nice(VERSION), start: START, demo: DEMO, notice: !DEMO && set.notice !== NOTICE, copy: process.env.LOOT_SPLIT_TRY === '1', region: set.region, picked: !!set.picked, other: game.server && game.server !== set.region ? game.server : '', tips: set.tips !== false, sound: set.sound, regions: Object.fromEntries(Object.entries(REGIONS).map(([k, r]) => [k, r.name])), past: past.filter(e => e.id !== split.id || split.step === 'party').slice(0, 20), stream: air(), overlay: { on: shown(), url: `http://127.0.0.1:${PORT}/overlay`, file: obsFile },
      game: { ok: Date.now() - game.heard < 60e3, problem: game.problem, need: !!game.need, quiet: OWN }, split: split.view(),
      news: { can: !!script, on: set.news !== false, version: up.news ? up.news.version : 0, shown: up.news ? nice(up.news.version) : '', notes: up.news ? up.news.notes : [], byHand: !!(up.news && up.news.byHand), bad: !!up.news && set.bad === up.news.version, may: quiet(), busy: up.busy, problem: up.problem, looked: up.knows, done: up.done, undone: up.undone, undoneShown: up.undone ? nice(up.undone) : '' },
      chat: chatNow(), party: { on: host.on, url: host.url(), invite: host.invite(), code: host.code, locked: host.locked, problem: host.problem, viewers: host.viewers, online: !!PARTY_PAGE, oldPage },
      member: { on: member.on, problem: member.problem, link: member.link, state: member.state && { you: member.state.you, runs: !!member.state.runs, away: !!member.state.away, locked: member.state.locked, split: member.state.split } }
    };
  }
  /* the lines of the start before this one too: what went wrong is often the reason for the new start */
  const earlier = () => { if (!LOGS) return []; try { const l = fs.readFileSync(path.join(DATA, 'log.txt'), 'utf8').slice(-40e3).split('\n').slice(1).filter(Boolean), i = l.map(x => / Version [\d.]+ starts/.test(x)).lastIndexOf(true); return l.slice(0, i < 0 ? 0 : i).slice(-60).map(x => { const d = new Date(x.slice(0, 24)); return isNaN(d) ? x : d.toLocaleString('sv-SE').slice(5) + x.slice(24); }); } catch (e) { return []; } };
  const report = () => { const s = split.view(), l = Object.values(links()); return diary.report(['Version ' + nice(VERSION) + (DEMO ? ', demo' : ''), 'System: ' + process.platform + ' ' + require('os').release() + ', Node ' + process.versions.node, 'Albion server: ' + (set.region || 'not known yet'), 'Hears the game: ' + (Date.now() - game.heard < 60e3 ? 'yes' : 'no') + (game.need ? ', not allowed yet' : '') + (game.problem ? ', ' + game.problem : ''), 'Step: ' + (member.on ? 'in the split of somebody else' : s.step) + ', people ' + s.people.length + ', chests ' + s.chests.length + ', things without a name ' + s.loose.length, 'Party page: ' + (host.on ? 'open, ' + (l.length ? l.join(', ') : 'nobody in it') : 'closed') + (host.problem ? ', ' + host.problem : ''), 'Streaming: ' + (streams() ? 'on' : 'off') + (staged() ? ', control page connected' : '')], earlier()); };
  let last = '', lastOver = '', heard = null;
  function tell() {
    const h = Date.now() - game.heard < 60e3; if (h !== heard) { if (h || heard !== null) console.log(h ? 'Hears the game' : 'Does not hear the game any more'); heard = h; }
    const w = view(), v = JSON.stringify(w); if (v !== last) { last = v; try { diary.page(w); } catch (e) { console.warn('Log: ' + e.message); } pages.forEach(s => s(JSON.parse(v))); }
    if (others.size) { const x = JSON.stringify(outside()); if (x !== lastOut) { lastOut = x; others.forEach(s => s(JSON.parse(x))); } }
    const o = JSON.stringify(onOverlay()); if (o !== lastOver) { lastOver = o; overlays.forEach(s => s(JSON.parse(o))); }
  }
  async function syncHost() {
    const s = split.shared(), people = split.run.members, me = L.key(split.me);
    const got = await host.sync({ region: set.region, split: s, tags: split.tags(host.room), control: split.run.runner || null, members: Object.keys(people).filter(k => people[k].status === 'in' && k !== me).map(k => ({ key: k, name: people[k].name })) });
    if (!host.on) split.programs = {}; if (!got) return;
    split.programs = Object.fromEntries(got.viewers.filter(v => v.app && v.here && !v.deaf).map(v => [v.key, true])); const now = Date.now();
    for (const r of got.reports) split.report(host.room, r.key, { on: r.on, at: now - r.seen, since: now - r.since, opened: r.opened, log: r.log.map(({ age, ...x }) => ({ ...x, ts: now - age })) });
    for (const e of got.events) { if (e.t !== 'ask') pressed({ do: e.t === 'run' ? (e.a || {}).do : e.t }, 'the party page by ' + (diary.know(e.key) || 'somebody')); if (e.t === 'done') split.doneSelf(e.key); else if (e.t === 'later') split.saysLater(e.key); else if (e.t === 'run') split.runBy(e.key, e.a); else if (e.t === 'ask') split.askBy(e.key, e.on !== false); }
    if (split.runner() && got.runner === false) split.act({ do: 'leadLeft' });   // they left or were sent out
    dirty = true;
  }
  setInterval(() => { split.calm = !member.on; split.tick(); if (dirty) { dirty = false; tell(); } }, 300);
  /* a free server counts every call: online it asks each second only while people take, and less often when nothing is going on */
  /* a new party never gets the page of the one before: the old link would show them the new split. pageFor: who it was opened for */
  let partyNo = split.partyNo, pageFor = []; const pageParty = () => {
    if (!host.on) { pageFor = []; partyNo = split.partyNo; return; } if (!pageFor.length) pageFor = split.partyOf;
    if (partyNo === split.partyNo) return; partyNo = split.partyNo; if (split.partyOf.length && (!pageFor.length || split.meets(split.partyOf, pageFor))) return;
    console.log('Party page: closed, because this is another party'); oldPage = true; pageFor = []; host.close().catch(e => console.warn('Party page:', e.message)).finally(() => { dirty = true; });
  };
  let beats = 0; let ran = 0; const due = (link, step, led) => !/^https:/.test(link) || Date.now() - ran < 10e3 || beats % ({ take: 1, scan: 2 }[step] || (led ? 2 : 4)) === 0;   // led: somebody on the party page has the leader's buttons, and what they press should not take long
  setInterval(() => { beats++; pageParty(); if (split.gameMe && split.step === 'party' && !host.on && !member.on && split.heardMe(split.gameMe)) dirty = true; if (host.on && due(PARTY_PAGE, split.step, split.runner())) syncHost().catch(e => console.warn('Party page:', e.message)); if (member.on && due(member.url, ((member.state || {}).split || {}).step)) member.sync(split.own, Date.now() - game.heard > 60e3).then(() => { dirty = true; }); tell(); }, 1000);
  setInterval(() => { if (unsaved && !DEMO) { unsaved = false; write('split.json', split.save()); keepPast(); } }, 2000);

  const own = new Set([`127.0.0.1:${PORT}`, `localhost:${PORT}`]);
  split.isHere = key => host.on && (host.viewers || []).some(v => v.key === key && v.here);
  const party = {
    open: async () => { if (member.on) throw new Error('Leave the other party first.'); if (!split.me) throw new Error('Fill in your character name first.'); if (!host.on) await host.open(); oldPage = false; },
    close: () => host.close(), lock: () => { host.locked = true; }, unlock: () => { host.locked = false; }, code: () => host.freshCode(), out: a => { host.drop.push(String(a.key)); },
    join: async a => { if (!split.me) throw new Error('Fill in your character name first.'); if (host.on) throw new Error('Close your own party page first.'); if (split.step === 'take') throw new Error('Finish your own split first.'); await member.join(a.link, a.code, split.me); if (split.step === 'scan') split.act({ do: 'back' });   /* one person scans, and here that is the host of the other split */ await member.sync(split.own, Date.now() - game.heard > 60e3); },
    say: async a => { const m = message(a); if (!m) throw new Error('Write something first.'); if (member.on) { await member.post('say', m); await member.sync(split.own, Date.now() - game.heard > 60e3); return; } if (!host.on) throw new Error('Open the party page first.'); if (!host.talk) throw new Error('Messages are switched off.'); if (!mayTalk(talked, Date.now())) throw new Error('A little slower. Try again in a few seconds.'); host.mouth.push(m); },
    talk: a => { host.talk = a.on === true; if (!host.talk) host.chat = { on: false, list: [], rev: '' }; set.talk = host.talk; write('settings.json', set); },
    leave: () => member.leave(), done: () => member.on && member.post('done'), later: () => member.on && member.post('later'), run: a => { if (!member.on) throw new Error('You are not in a party split.'); ran = Date.now(); return member.post('run', a.a); }, askLead: a => { if (!member.on) throw new Error('You are not in a party split.'); return member.post('ask', { on: a.on !== false }); }
  };
  /* closing and restarting: only its own window, or a program that can read this file. A stray call is refused, and written down
     (2026-12-22: the tests of another program closed it in the middle of the evening) */
  let key = ''; try { key = fs.readFileSync(path.join(DATA, 'key.txt'), 'utf8').trim(); } catch (e) {} if (!/^[\w-]{32}$/.test(key)) { key = require('crypto').randomBytes(24).toString('base64url'); try { fs.writeFileSync(path.join(DATA, 'key.txt'), key, { mode: 0o600 }); } catch (e) { console.warn('key.txt:', e.message); } }
  const mayStop = req => !!req.headers.origin || String(req.headers['x-loot-split-key'] || '') === key;
  let going = false, minded = '';
  const hand = ears_ => ({ host: host.keep(), member: member.keep(), rooms: share ? share.keep() : [], own: split.own.keep(), ears: ears_ });
  const tellGuard = () => { if (!mind || going) return; const h = hand(ears && ears.keep()), s = JSON.stringify(h); if (s !== minded) { minded = s; mind.keep(h); } };
  /* its own page sends where it is; another program on this PC does not. A website never gets this far: see `from` below */
  const who = req => req.headers.origin ? 'its own window' : 'another program on this PC (' + String(req.headers['user-agent'] || 'no name').replace(/[^\w ./-]/g, '').slice(0, 40) + ')';
  function restart(by, version) {
    if (going) return; going = true; if (!version) console.log('Restart pressed in ' + by); if (mind) mind.bye();
    if (!DEMO) write('split.json', split.save());
    const f = path.join(DATA, 'restart.json'); try { fs.unlinkSync(f); } catch (e) {}
    fs.writeFileSync(f, JSON.stringify({ at: Date.now(), updated: version, ...hand(ears && ears.handOver()) }), { mode: 0o600 });
    setTimeout(() => {   // the helper has read its R by now
      for (const s of [server, share && share.server]) if (s) { s.close(); s.closeAllConnections(); }
      const p = require('child_process').spawn(process.execPath, self(['--no-window', '--again']), { detached: true, stdio: 'ignore', windowsHide: true, cwd: process.cwd(), env: process.env });
      p.on('error', e => { console.error('Restart:', e.message); process.exit(1); }); p.on('spawn', () => { p.unref(); if (version) update.watch(script, version, p.pid); process.exit(0); });
    }, 300);
  }
  const server = http.createServer(async (req, res) => {
    try {
      /* only this PC's own page may talk to the program: no other website, and no other name for this address */
      if (!own.has(req.headers.host)) return json(res, 403, { error: 'Not from here.' });
      const p = new URL(req.url, 'http://x').pathname;
      if (req.method === 'GET') {
        if (p === '/') return file(res, PAGES, 'app.html'); if (p === '/overlay') return file(res, PAGES, 'overlay.html');
        if (p === '/report') return json(res, 200, { text: report() });
        if (p === '/live') { const s = live(req, res, () => { pages.delete(s); if (!pages.size) away = Date.now(); }); if (!pages.size && away && Date.now() - away > 10 * 60e3) role = ''; pages.add(s); return s(view()); }
        if (p === '/split/live') { const s = live(req, res, () => others.delete(s)); others.add(s); return s(outside()); }
        if (p === '/overlay/live') { const s = live(req, res, () => { overlays.delete(s); dirty = true; }); overlays.add(s); dirty = true; if (!set.obs && / OBS\//.test(req.headers['user-agent'] || '')) { set.obs = true; if (!DEMO) write('settings.json', set); } return s(onOverlay()); }
        if (p.startsWith('/common/fonts/')) return file(res, path.join(COMMON, 'fonts'), p); if (p.startsWith('/common/')) return file(res, COMMON, p); if (p.startsWith('/pages/')) return file(res, PAGES, p);
        /* for another program on this PC, such as a stream's: is it on, and does it hear the game? Nothing about people or loot */
        if (p === '/status') return json(res, 200, { app: 'loot-split', v: 1, version: VERSION, open: split.step === 'scan' || split.step === 'take' || host.on || member.on, game: { ok: Date.now() - game.heard < 60e3, need: !!game.need, problem: game.problem } });
        return json(res, 404, { error: 'Not found.' });
      }
      const from = req.headers.origin; if (from && !own.has(from.replace(/^http:\/\//, ''))) return json(res, 403, { error: 'Not from here.' });
      const b = await body(req);
      if ((p === '/quit' || p === '/restart') && !mayStop(req)) { console.log((p === '/quit' ? 'Quit' : 'Restart') + ' refused: asked by ' + who(req) + ' without the key'); return json(res, 403, { error: 'Only its own window, or a program with the key in key.txt, can do this.' }); }
      if (p === '/quit') {   // the party page is closed with it, the split is kept
        const why = b.why === 'removed' || b.why === 'update' ? b.why : 'quit'; json(res, 200, {}); going = true; const by = why === 'quit' && (b.by === 'window' ? 'Its window was closed (the cross, or whatever else asked the window to close)' : b.by === 'clock' ? 'Quit pressed at the icon beside the clock' : b.by === 'menu' ? 'Quit pressed in the menu at the top of the screen, or in the Dock' : '');
        bye(by || (why === 'quit' ? 'Quit pressed in ' : why === 'removed' ? 'Uninstalled by ' : 'Closed for an update by ') + who(req)); pages.forEach(s => s({ bye: why })); others.forEach(s => s({ bye: why }));   /* the stream hears at once that it is closed, and does not wait for a restart */ /* every open window says what happened */ if (mind) mind.bye(); const on = why === 'update' && !DEMO && ears ? ears.handOver() : null; if (why === 'update' && !DEMO) { const f = path.join(DATA, 'restart.json'); try { fs.unlinkSync(f); } catch (e) {} fs.writeFileSync(f, JSON.stringify({ at: Date.now(), update: true, ears: on || undefined }), { mode: 0o600 }); } if (!on && ears && ears.end) ears.end(); setTimeout(() => process.exit(0), 3000).unref(); await Promise.allSettled([host.on && host.close(), member.leave()]); return setTimeout(() => process.exit(0), 200);
      }
      if (p === '/restart') {   // the split, the party page, who is in it, and the listening helper all go on
        json(res, 200, {}); return restart(who(req));
      }
      if (p === '/update') {
        if (!mayStop(req)) return json(res, 403, { error: 'Only its own window can do this.' });
        if (b.do === 'look') await news(true); else if (b.do === 'get') renew(who(req)).catch(e => { up.problem = e.message; dirty = true; }); else if (b.do === 'seen') { up.done = false; up.undone = 0; } else throw new Error('Unknown action.');
      }
      else if (p === '/act') { keepPast(); const id = split.id, over = split.step === 'done'; pressed(b, who(req)); split.press(b); if (id && id !== split.id && !over && !b.keep && past.some(e => e.id === id)) { past = past.filter(e => e.id !== id); kept = ''; if (!DEMO) write('history.json', past); }   /* cancelled: never a finished split. Going on with it keeps it again */ if (b.do !== 'me') role = 'host'; if (split.step === 'done') keepPast(); }
      else if (p === '/party') { if (!Object.hasOwn(party, b.do)) throw new Error('Unknown action.'); await party[b.do](b); if (host.on) await syncHost(); }
      else if (p === '/history') { if (b.clear !== true) throw new Error('Unknown action.'); past = []; if (!DEMO) write('history.json', past); }
      else if (p === '/note') { if (!from || notes++ > 40) return json(res, 200, {}); console.warn('Its window: ' + String(b.text || '').replace(/\s+/g, ' ').slice(0, 300)); }
      else if (p === '/stream') { stage.at = Date.now(); stage.show = typeof b.show === 'boolean' ? b.show : null; if (stage.show !== null || split.step === 'party' || member.on) stage.off = 0; else if (!stage.off) stage.off = Date.now(); if (b.party) split.told(b.party, b.whole === true); if (stage.want && b.got === stage.want.id) stage.want = null; }
      else if (p === '/role') { role = b.role === 'host' ? 'host' : ''; }
      else if (p === '/obs') showObs();
      else if (p === '/set') { if (b.sample === true) { sampleTill = Date.now() + 10e3; setTimeout(() => { dirty = true; }, 10100).unref(); } if (typeof b.overlay === 'boolean') onStream(b.overlay); if (typeof b.streamer === 'boolean') { if (!b.streamer) { if (set.streamer !== false) set.wasOverlay = !!set.overlay; set.overlay = false; if (seen()) onStream(false); } else if (set.wasOverlay || set.streamer === undefined && !staged()) { set.overlay = true; set.wasOverlay = false; }   /* the first time it is on at once: who says that they stream wants it seen. Not with a control page connected: there the switch over there decides */   /* off and on again: its own overlay is as it was */ set.streamer = b.streamer; } if (b.notice === true) { set.notice = NOTICE; if ((set.listen || OWN) && ears && game.need) ears.listen(); } if (typeof b.tips === 'boolean') set.tips = b.tips; if (typeof b.sound === 'boolean') set.sound = b.sound; if (typeof b.news === 'boolean') { set.news = b.news; if (b.news) news(); else up.news = null; } if (b.region === 'auto') { set.picked = false; console.log('Server: follows the game'); if (game.server && game.server !== set.region) { set.region = game.server; } game.server = ''; } else if (typeof b.region === 'string' && Object.hasOwn(REGIONS, b.region)) { if (set.region !== b.region) { } if (game.server === b.region) game.server = ''; set.region = b.region; set.picked = true; console.log('Server: ' + REGIONS[b.region].name + ', picked by hand'); } if (b.listen && ears && set.notice === NOTICE) { set.listen = true; ears.listen(); } write('settings.json', set); }
      else return json(res, 404, { error: 'Not found.' });
      dirty = false; tell(); json(res, 200, {});
    } catch (e) { if (!e.status || e.status === 409) console.log('Said on screen: ' + e.message); if (!res.headersSent) json(res, e.status || 400, { error: e.message }); }
  });
  /* the file in OBS knocks here until this program is open, and only hears that it is. A knock, because newer browsers stop a page from asking
     for anything else on this PC. Only OBS gets an answer, and only for a page from this computer's disk. A website can make its page look like
     one without an address (a sandboxed frame), but it cannot say that it is OBS */
  server.on('upgrade', (req, s) => {
    s.on('error', () => {}); const k = String(req.headers['sec-websocket-key'] || '');
    if (req.url !== '/overlay/here' || !own.has(req.headers.host) || !/ OBS\//.test(req.headers['user-agent'] || '') || !/^(null|file:\/\/|https?:\/\/absolute)$/.test(req.headers.origin || '') || !/^[\w+/=]{24}$/.test(k)) return s.end('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n');
    s.end(Buffer.concat([Buffer.from('HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ' + require('crypto').createHash('sha1').update(k + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11').digest('base64') + '\r\n\r\n'), Buffer.from([0x88, 0])]));
  });
  let notes = 0; const page = 'http://127.0.0.1:' + PORT, show = () => { if (ONE && !process.argv.includes('--no-window')) require('./window').open(page); };
  listen(server, PORT, () => { console.log(`Loot Split${DEMO ? ' (demo)' : ''}: open http://127.0.0.1:${PORT} in your browser`); if (ears && set.notice === NOTICE && game.need && (OWN || (set.listen && !from.ears))) ears.listen(); if (!DEMO) { mind = watched(from.tries || [], why => { mind = null; console.log('The guard is gone' + (why ? ': ' + why : '')); }); tellGuard(); setInterval(tellGuard, 1000); } if (!hadWindow) return show(); /* after an update the window from before comes back by itself: only without one a new one opens */ setTimeout(() => { if (!pages.size) show(); }, 3500); }, e => { if (e.code === 'EADDRINUSE') show(); console.error(e.code === 'EADDRINUSE' ? 'The program is already running. Open http://127.0.0.1:' + PORT : e.message); setTimeout(() => process.exit(e.code === 'EADDRINUSE' ? 2 : 1), 1500); });
}
main();
