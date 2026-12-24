/* COMES BACK BY ITSELF. On 2026-12-22 the program was suddenly gone in the middle of a split, without
   a line in the log. So a second, tiny process of the same program waits beside it. It is told what
   a restart would hand over (the party page, who is in it, the line to the listening helper) and
   keeps that in memory only. When the program is gone without having said goodbye, it starts it
   again, with the split that is saved every two seconds. Three times in five minutes, then it stops. */
'use strict';
const fs = require('fs'), path = require('path'), { spawn } = require('child_process');
const MANY = 3, WITHIN = 5 * 60e3;
function self(extra) { let sea = false; try { sea = require('node:sea').isSea(); } catch (e) {} const a = process.argv.slice(1).filter(x => !['--again', '--no-window', '--guard'].includes(x)).concat(extra); return sea ? a.slice(1) : a; }

/* in the program itself */
function watched(tries, onLost) {
  const p = spawn(process.execPath, self(['--guard']), { detached: true, stdio: ['ignore', 'ignore', 'ignore', 'ipc'], windowsHide: true, cwd: process.cwd(), env: process.env }); let up = true, bye = false;
  const off = e => { if (!up) return; up = false; if (!bye) onLost(e && e.message); }; p.on('error', off); p.on('exit', () => off()); p.on('disconnect', () => off()); p.unref(); if (p.channel) p.channel.unref();
  const send = (m, then = () => {}) => { if (!up || !p.connected) return then(); try { p.send(m, () => then()); } catch (e) { then(); } };
  send({ tries }); return { keep: hand => send({ hand }), bye: then => { bye = true; send({ bye: true }, then); } };
}
/* in the second process */
function guard(DATA) {
  let hand = {}, tries = [], bye = false; const say = t => { try { fs.appendFileSync(path.join(DATA, 'log.txt'), new Date().toISOString() + ' ' + t + '\n'); } catch (e) {} };
  process.on('message', m => { if (m.bye) { bye = true; process.exit(0); } if (m.hand) hand = m.hand; if (m.tries) tries = m.tries; });
  process.on('disconnect', () => {
    if (bye) return; const now = Date.now(); tries = tries.filter(t => now - t < WITHIN);
    if (tries.length >= MANY) { say('The program ended without a goodbye again. It is not started any more: ' + MANY + ' times in five minutes is enough'); return process.exit(1); }
    say('The program ended without a goodbye. Starting it again, with the split'); const f = path.join(DATA, 'restart.json');
    try { try { fs.unlinkSync(f); } catch (e) {} fs.writeFileSync(f, JSON.stringify({ ...hand, at: now, tries: tries.concat(now), fell: true }), { mode: 0o600 }); } catch (e) { say('Not handed over: ' + e.message); }
    const p = spawn(process.execPath, self(['--no-window', '--again']), { detached: true, stdio: 'ignore', windowsHide: true, cwd: process.cwd(), env: process.env });
    p.on('error', e => { say('Not started: ' + e.message); process.exit(1); }); p.on('spawn', () => { p.unref(); process.exit(0); });
  });
}
module.exports = { watched, guard, self };
