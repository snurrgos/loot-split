/* HEARING THE GAME ON A MAC. The installed program has its own listener (mac/listener/listener.c). macOS keeps a socket file for
   it and starts it when this program asks there; nobody is asked anything after the install. It says one line, then every packet
   with its length in front. When the network changes it stops, and this program simply asks again. */
'use strict';
const net = require('net');
const FILE = '/var/run/loot-split.sock', SOON = 1000, LATER = 15e3, TRIES = 5;
const NO = {
  gone: 'The part that hears the game is missing. Install Loot Split again.',
  'not-loot-split': 'The part that hears the game did not answer this program. Is somebody else signed in at this Mac? If not, install Loot Split again.',
  'not-allowed': 'macOS did not let the part that hears the game listen. Restart the Mac, or install Loot Split again.',
  'no-network': 'The part that hears the game found no network it can listen to. Is this Mac online?',
  silent: 'The part that hears the game does not answer. Restart the Mac, or install Loot Split again.'
};
function start({ state, onGap }, take, { changed = () => {}, file = process.env.LOOT_SPLIT_SOCKET || FILE, soon = SOON } = {}) {
  let line = null, before = false, tries = 0, timer = null, over = false;
  const say = (need, problem) => { if (problem && problem !== state.problem) console.log('Listening:', problem); state.need = need; state.problem = problem || ''; changed(); };
  function listen() {
    if (line || over) return; clearTimeout(timer); say(false); let buf = Buffer.alloc(0), ok = false, why = ''; const s = line = net.connect(file);
    const wait = setTimeout(() => { if (!ok) { why = 'silent'; s.destroy(); } }, 60e3);   // without any network it waits for one
    s.on('error', e => { why = e.code === 'ENOENT' || e.code === 'ECONNREFUSED' ? 'gone' : 'silent'; });
    s.on('data', d => {
      buf = buf.length ? Buffer.concat([buf, d]) : d;
      if (!ok) {
        const end = buf.indexOf(10); if (end < 0) { if (buf.length > 100) s.destroy(); return; } const m = /^loot-split 1 ([\w-]+)$/.exec(buf.subarray(0, end).toString('latin1')); buf = buf.subarray(end + 1);
        if (!m || m[1] !== 'ok') { why = m && Object.hasOwn(NO, m[1]) ? m[1] : 'silent'; return s.destroy(); }
        ok = true; tries = 0; console.log('Listening: started'); if (before && onGap) onGap(); before = true; changed();
      }
      let at = 0; while (buf.length - at >= 2) { const n = buf.readUInt16BE(at); if (buf.length - at - 2 < n) break; take(buf.subarray(at + 2, at + 2 + n)); at += 2 + n; } buf = buf.subarray(at);
    });
    s.on('close', () => {
      clearTimeout(wait); line = null; if (over) return; if (ok) console.log('Listening: stopped, the network may have changed. Asking again');
      if (!ok && ++tries >= TRIES || why === 'gone') say(true, NO[why || 'silent']);   // said, and still tried now and then
      timer = setTimeout(listen, state.problem ? LATER : soon); timer.unref();
    });
  }
  say(true); return { listen: () => { if (!line) { tries = 0; listen(); } }, handOver: () => null, keep: () => null, end() { over = true; clearTimeout(timer); if (line) line.destroy(); } };
}
module.exports = { start, NO };
