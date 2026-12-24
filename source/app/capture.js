/* Reads the game's messages as they arrive at this PC. It only listens: nothing is sent to the
   game, and nothing about the game is changed. On Windows; a Mac has capture-mac.js.

   Windows lets only an administrator listen, so a small helper (listen.ps1) does that and
   nothing else; the program itself runs without those rights. The helper hands the game's packets
   to this program over a line on this PC, and stops when the program stops. Where Npcap and the
   module "cap" are installed, that is used instead. */
'use strict';
const QUIET = 30e3;   // the game is never silent this long: something was missed
const net = require('net'), fs = require('fs'), path = require('path'), crypto = require('crypto'), { spawn } = require('child_process');
const { PhotonParser } = require('../lib/protocol18'), { regionOf } = require('../lib/region'), { textOf } = require('../lib/http');
const PORTS = [5055, 5056, 5058], JOIN = 2, CHANGE_CLUSTER = 41;

/* one IPv4 packet in, the game's messages out */
function packets({ onEvent, onRequest, onZone, onRegion, onGap, onMe, state }) {
  let spoke = false; const parser = new PhotonParser(), safe = f => (...a) => { spoke = true; try { f(...a); } catch (e) { console.error('Message skipped:', e.message); } };
  parser.onEvent = safe((code, p) => onEvent(p[252], p));
  parser.onRequest = safe((code, p) => onRequest(Number(p[253] ?? code), p));
  parser.onResponse = safe((code, ret, p) => { const op = Number(p[253] ?? code); if (op === JOIN && onMe && typeof p[2] === 'string') onMe(p[2], p[1]); if (op === JOIN || op === CHANGE_CLUSTER) onZone(String((op === JOIN ? p[8] : p[0]) || '')); });
  return b => {
    if (b.length < 28 || b[0] >> 4 !== 4 || b[9] !== 17) return false; const h = (b[0] & 15) * 4; if (b.length < h + 8 || (b.readUInt16BE(6) & 0x1fff)) return false;
    if (!PORTS.includes(b.readUInt16BE(h)) && !PORTS.includes(b.readUInt16BE(h + 2))) return false;
    const ip = o => [...b.subarray(o, o + 4)].join('.'), from = PORTS.includes(b.readUInt16BE(h)) && regionOf(ip(12)), to = PORTS.includes(b.readUInt16BE(h + 2)) && regionOf(ip(16)), region = from || to, end = Math.min(b.length, h + Math.max(8, b.readUInt16BE(h + 4)));
    if (!region) return false;   // the game's port, but not one of Albion's own addresses: not the game
    const t = Date.now(); if (state.heard && t - state.heard > QUIET && onGap) onGap();   // before this packet is read
    state.heard = t; spoke = false;
    try { parser.handlePacket(Buffer.from(b.subarray(h + 8, end))); } catch (e) {} if (spoke) onRegion(region); return true;   // only real game messages say where somebody plays: asking a server how fast it answers does not
  };
}

/* the line from the helper: its secret first, then every packet with its length in front */
function line(secret, take, { up = () => {}, down = () => {} } = {}) {   // up gets the connection
  const want = Buffer.from(secret + '\n');
  return net.createServer(s => {
    let buf = Buffer.alloc(0), ok = false; const wait = setTimeout(() => ok || s.destroy(), 5000); s.on('error', () => {});
    s.on('data', d => {
      buf = buf.length ? Buffer.concat([buf, d]) : d;
      if (!ok) { if (buf.length < want.length) return; if (!crypto.timingSafeEqual(buf.subarray(0, want.length), want)) return s.destroy(); ok = true; buf = buf.subarray(want.length); up(s); }
      let at = 0; while (buf.length - at >= 2) { const n = buf.readUInt16BE(at); if (buf.length - at - 2 < n) break; take(buf.subarray(at + 2, at + 2 + n)); at += 2 + n; } buf = buf.subarray(at);
    });
    s.on('close', () => { clearTimeout(wait); if (ok) down(); });
  });
}

function withCap(capMod, take) {
  const { Cap } = capMod; let bound = 0;
  for (const dev of Cap.deviceList()) {
    if (!(dev.addresses || []).some(a => a.addr && a.addr.includes('.') && !a.addr.startsWith('127.'))) continue;
    try {
      const cap = new Cap(), buf = Buffer.alloc(65535), type = cap.open(dev.name, 'udp and (port 5055 or port 5056 or port 5058)', 10 * 1024 * 1024, buf);
      if (cap.setMinBytes) cap.setMinBytes(0); cap.on('packet', n => { if (type === 'ETHERNET' && buf.readUInt16BE(12) === 0x0800) take(buf.subarray(14, n)); }); bound++;
    } catch (e) {}
  }
  return bound;
}

/* The script lies where other programs of this user could change it, and it runs with more rights
   than they have. So the part with the rights reads it once, checks it, and runs what it checked. */
const q = s => "'" + String(s).replace(/'/g, "''") + "'";
function command(script, text, port, secret) {
  const hash = crypto.createHash('sha256').update(text).digest('hex').toUpperCase();
  const run = `$b = [IO.File]::ReadAllBytes(${q(script)}); $h = [BitConverter]::ToString([Security.Cryptography.SHA256]::Create().ComputeHash($b)).Replace('-', ''); if ($h -ne '${hash}') { exit 9 }; & ([ScriptBlock]::Create([Text.Encoding]::UTF8.GetString($b))) -Port ${Number(port)} -Secret '${secret}'`;
  return `try { Start-Process powershell.exe -Verb RunAs -WindowStyle Hidden -ArgumentList ${q(`-NoProfile -ExecutionPolicy Bypass -Command "${run}"`)} } catch { exit 5 }`;
}
/* → { listen } for the button. state.need: Windows has to be asked first.
   { handOver } for a restart: the helper is told to come back to the same port with the same
   secret, so Windows need not be asked again. `again` is what the program before this one handed over. */
/* which listening part this version has: one that is already allowed is only kept if it is this very one */
/* LootSplit.exe says where it is. Then its own listener is used and no PowerShell: LootSplitListener.exe,
   a Windows service that the installer put in and that LootSplit.exe may start. Windows asked once, at the install, and never here */
const SHELL = process.env.LOOT_SPLIT_SHELL || '', withListener = () => !!SHELL && path.win32.basename(SHELL).toLowerCase() === 'lootsplit.exe';
/* the Mac program says where it is in the same way: …/Loot Split.app */
const onMac = () => process.platform === 'darwin' && /\/Loot Split\.app$/.test(SHELL);
const part = () => withListener() ? crypto.createHash('sha256').update(fs.readFileSync(path.join(path.dirname(SHELL), 'LootSplitListener.exe'))).digest('hex') : crypto.createHash('sha256').update(textOf(__dirname, 'listen.ps1')).digest('hex');
const OWN_NO = { 5: 'Windows did not let Loot Split start the part that hears the game. Install Loot Split again.', 6: 'The part that hears the game is missing. Install Loot Split again.', 7: 'The part that hears the game started and stopped again. Restart the PC, or install Loot Split again.' };
function start(feed, { dir, changed = () => {}, again = null, platform = process.platform }) {
  const { state } = feed, take = packets(feed); let busy = false, before = false;
  if (platform === 'darwin' && onMac()) return require('./capture-mac').start(feed, take, { changed });
  if (platform !== 'win32') { state.problem = platform === 'darwin' ? 'Listening to the game works in the installed program only.' : 'Listening to the game works on Windows and Mac only.'; return { listen() {}, handOver: () => null, keep: () => null, end() {} }; }
  let capMod = null; try { capMod = require('cap'); } catch (e) {} if (capMod && withCap(capMod, take)) return { listen() {}, handOver: () => null, keep: () => null, end() {} };
  let helper = null;
  const say = (need, problem) => { if (problem) console.log('Listening:', problem); state.need = need; state.problem = problem || ''; changed(); };
  function listen() {
    if (busy) return; busy = true; console.log(withListener() ? 'Listening: starting the listening service' : 'Listening: asking Windows'); say(false); const secret = crypto.randomBytes(24).toString('hex'), script = path.join(dir, 'listen.ps1'); let on = false, over = false;
    const stop = why => { if (over) return; over = true; busy = false; helper = null; srv.close(); say(true, why); }; let port = 0;
    const srv = line(secret, take, { up: s => { on = true; console.log('Listening: started'); helper = { s, port, secret }; if (before && feed.onGap) feed.onGap(); before = true; srv.close(); changed(); }, down: () => stop('Listening to the game has stopped.') }).on('error', e => stop(e.message));
    srv.listen(0, '127.0.0.1', () => {
      port = srv.address().port; const own = withListener(), text = own ? '' : textOf(__dirname, 'listen.ps1'); if (!own) fs.writeFileSync(script, text);
      (own ? spawn(SHELL, ['--listen', String(port), secret], { windowsHide: true, stdio: 'ignore' }) : spawn('powershell.exe', ['-NoProfile', '-Command', command(script, text, port, secret)], { windowsHide: true, stdio: 'ignore' }))
        .on('error', e => stop(e.message)).on('exit', c => { if (c) stop(own ? OWN_NO[c] || 'The part that hears the game did not start.' : 'Windows did not allow it, so the program cannot hear the game.'); else setTimeout(() => on || stop('The listening part did not start.'), 30e3); });
    });
  }
  function comeBack({ port, secret }) {   // no answer in 25 s: then the button
    busy = true; say(false); let on = false, over = false, tries = 0; const stop = why => { if (over) return; over = true; busy = false; helper = null; srv.close(); if (!on && withListener()) return listen();   /* it can simply be started anew, Windows asks nothing */ say(true, why); };
    const srv = line(secret, take, { up: s => { on = true; console.log('Listening: goes on, Windows is not asked again'); before = true; helper = { s, port, secret }; srv.close(); changed(); }, down: () => stop('Listening to the game has stopped.') });
    srv.on('error', e => e.code === 'EADDRINUSE' && tries++ < 40 ? setTimeout(() => over || srv.listen(port, '127.0.0.1'), 250) : stop('')); srv.listen(port, '127.0.0.1');
    setTimeout(() => on || stop(''), 25e3);
  }
  const handOver = () => { if (!helper || helper.s.destroyed) return null; const { s, port, secret } = helper; s.write('R'); return { port, secret, part: part() }; };
  /* for the guard: after a fall the helper waits 20 seconds for the program, as it does with a restart */
  const keep = () => helper && !helper.s.destroyed ? { port: helper.port, secret: helper.secret, part: part() } : null, end = () => { if (helper && !helper.s.destroyed) helper.s.write('Q'); };
  if (again && again.port && again.secret && again.part === part()) comeBack(again); else say(true); return { listen, handOver, keep, end };
}
module.exports = { start, packets, line, command, quiet: () => withListener() || onMac() };
