/* A NEW VERSION (2026-12-22). The program is one file, so updating is: get the new file, check it, put it in
   place, restart. The restart takes the split, the party page and the allowed listening part along, as always.

   What makes it safe: it only looks at one page on GitHub, and takes nothing that is not signed with the key of
   whoever makes Loot Split. That key is not on GitHub and not in here, only the half that checks it. So somebody who
   gets into the page still can't send anybody a program. Nothing is installed without a press.

   What goes out: a plain request for a file, as from a browser. Nothing about the player, the party or the loot. */
'use strict';
const fs = require('fs'), path = require('path'), crypto = require('crypto'), http = require('http'), { spawn, execFile } = require('child_process');
const own = (globalThis.LOOT && globalThis.LOOT.update) || {}, FROM = own.from || 'https://raw.githubusercontent.com/snurrgos/loot-split/main/update/', KEY = own.key || 'MCowBQYDK2VwAyEA35pb9O8UXi2RSWuy1Qu/V2Jf/0ATAfBvTaCK4FlR/cI=';
const MANY = 12e6;

async function fetchFile(name, max, get = fetch) {
  const r = await get(FROM + name, { signal: AbortSignal.timeout(60e3), headers: { 'User-Agent': 'loot-split' }, cache: 'no-store' });
  if (!r.ok) { const e = new Error('It could not be fetched (' + r.status + '). Try again later.'); e.status = r.status; throw e; }
  const parts = []; let n = 0; for await (const c of r.body) { n += c.length; if (n > max) throw new Error('What came is not Loot Split. Nothing was changed.'); parts.push(c); } return Buffer.concat(parts);
}
/* the news is signed as it stands: { news: '{"version":21,…}', sign } */
function read(text, key = KEY) {
  const { news, sign } = JSON.parse(text); if (!crypto.verify(null, Buffer.from('loot-split ' + news), crypto.createPublicKey({ key: Buffer.from(key, 'base64'), format: 'der', type: 'spki' }), Buffer.from(String(sign), 'base64'))) throw new Error('The news about a new version is not signed by the maker, so it is left alone.');
  const n = JSON.parse(news); if (!Number.isInteger(n.version) || !Number.isInteger(n.size) || !/^[0-9a-f]{64}$/.test(n.sum)) throw new Error('The news about a new version could not be read.');
  return { version: n.version, size: n.size, sum: n.sum, byHand: n.byHand === true, mac: n.mac === true, /* there is an installer for the Mac too */ notes: (process.platform === 'darwin' && Array.isArray(n.macNotes) ? n.macNotes : Array.isArray(n.notes) ? n.notes : []).slice(0, 6).map(x => String(x).slice(0, 200)) };
}
const look = async get => read((await fetchFile('update.json', 20e3, get)).toString('utf8'));
async function take(news, get) {
  const b = await fetchFile('loot-split-' + news.version + '.js', MANY, get);
  if (b.length !== news.size || crypto.createHash('sha256').update(b).digest('hex') !== news.sum) throw new Error('The new version did not arrive whole. Nothing was changed. Try again in a few minutes.'); return b;
}
/* puts it in place, but only when it starts and says the right version. The one from before stays beside it */
const names = file => ({ fresh: path.join(path.dirname(file), 'loot-split-new.js'), before: path.join(path.dirname(file), 'loot-split-before.js') });
async function place(file, bytes, version) {
  const { fresh, before } = names(file); fs.writeFileSync(fresh, bytes);
  try {
    const said = await new Promise((r, no) => execFile(process.execPath, [fresh, '--check'], { timeout: 20e3, windowsHide: true }, (e, out) => e ? no(new Error('The new version does not start on this PC, so you keep this one.')) : r(out)));
    if (said.trim() !== 'Loot Split ' + version) throw new Error('What came is another version than it said. Nothing was changed.');
    fs.copyFileSync(file, before); fs.renameSync(fresh, file);
  } catch (e) { try { fs.unlinkSync(fresh); } catch (x) {} throw e; }
}
/* a last look from outside: does the new one answer? If not, the one from before goes back and starts */
function watch(file, version, pid) { const p = spawn(process.execPath, [names(file).before, '--watch', file, String(version), String(pid)], { detached: true, stdio: 'ignore', windowsHide: true, cwd: process.cwd(), env: process.env }); p.on('error', () => {}); p.unref(); }
function watcher(DATA, port, args = process.argv) {
  const [file, version, pid] = args.slice(args.indexOf('--watch') + 1), end = Date.now() + 25e3;
  const up = () => new Promise(r => { const q = http.get({ host: '127.0.0.1', port, path: '/status', timeout: 1500, headers: { Host: '127.0.0.1:' + port } }, res => { let t = ''; res.on('data', d => { t += d; }); res.on('end', () => { try { r(JSON.parse(t).version === Number(version)); } catch (e) { r(false); } }); }); q.on('error', () => r(false)); q.on('timeout', () => { q.destroy(); r(false); }); });
  const say = t => { try { fs.appendFileSync(path.join(DATA, 'log.txt'), new Date().toISOString() + ' ' + t + '\n'); } catch (e) {} };
  (async () => {
    while (Date.now() < end) { if (await up()) { say('Updated to version ' + version); process.exit(0); } await new Promise(r => setTimeout(r, 500)); }
    say('Version ' + version + ' did not start. The one from before is put back'); try { process.kill(Number(pid)); } catch (e) {} await new Promise(r => setTimeout(r, 500));
    try { fs.copyFileSync(names(file).before, file); fs.writeFileSync(path.join(DATA, 'restart.json'), JSON.stringify({ at: Date.now(), undone: Number(version) }), { mode: 0o600 }); } catch (e) { say('Not put back: ' + e.message); process.exit(1); }
    const p = spawn(process.execPath, [file, '--no-window', '--again'], { detached: true, stdio: 'ignore', windowsHide: true, cwd: process.cwd(), env: process.env }); p.on('error', e => { say('Not started: ' + e.message); process.exit(1); }); p.on('spawn', () => { p.unref(); process.exit(0); });
  })();
}
module.exports = { look, read, take, place, watch, watcher, names };
