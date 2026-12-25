/* Makes one file out of the program, so nothing else has to be installed.
     node build.js bundle              dist/loot-split.js, everything in one script
     node build.js windows             dist/LootSplit.zip, with an icon, for a PC that has Node
     node build.js friends             dist/LootSplit-friends.zip, for a PC that has nothing yet. Everything comes in it: needs vendor/node/node.exe
                                       and vendor/node/LICENSE, both out of node-v…-win-x64.zip from nodejs.org (the sum is in windows/install.ps1)
     node build.js exe <node.exe>      dist/LootSplit.exe, from Windows' own Node of the same version
     node build.js online              dist/online, the only part that goes on the internet: the party page, ready for Cloudflare
     node build.js mac                 dist/LootSplit.pkg, the installer for a Mac (Apple chips and Intel). Only on a Mac, with Apple's command line tools
     node build.js mac-try [node]      dist/mac: the same program without an installer, to look at on this Mac. Nothing is installed
     node build.js news <file.json>    dist/update, what the installed programs look at: the new version, signed. See docs/release.md
   PARTY_PAGE=https://… is built in: where the party page is online. UPDATE_TEST is for the tests only. */
'use strict';
const fs = require('fs'), path = require('path'), { execFileSync } = require('child_process');
const ROOT = __dirname, DIST = path.join(ROOT, 'dist'), rel = f => path.relative(ROOT, f).split(path.sep).join('/');
/* every script that one needs, and how they find each other without a folder */
function parts(entry, words = (f, t) => t) {
  const mods = {}, add = f => { const id = rel(f); if (id in mods) return; const src = fs.readFileSync(f, 'utf8'); mods[id] = words(id, src); for (const m of src.matchAll(/require\('(\.[^']+)'\)/g)) add(path.resolve(path.dirname(f), m[1] + (m[1].endsWith('.js') ? '' : '.js'))); };
  add(path.join(ROOT, entry)); return `const MODS = {
${Object.entries(mods).map(([id, src]) => JSON.stringify(id) + ': function (require, module, exports, __dirname) {\n' + src + '\n}').join(',\n')}
};
function load(id) { if (HAVE[id]) return HAVE[id].exports; const m = HAVE[id] = { exports: {} }, dir = PATH.posix.dirname(id), need = n => n[0] === '.' ? load(PATH.posix.join(dir, n.endsWith('.js') ? n : n + '.js')) : outside(n); need.main = null; MODS[id](need, m, m.exports, PATH.join(ROOT, dir)); return m.exports; }`;
}
/* the same words on a Mac, with "Mac" where Windows has "PC". Every page the program shows, and what it says itself */
const macWords = (f, t) => {
  if (f === 'app/pages/app.js') { const part = f => fs.readFileSync(path.join(ROOT, f), 'utf8').trim(), was = part('windows/program/part.txt').replace(/'/g, "\\'"); if (!t.includes(was)) throw new Error('The words about the listener in app.js and part.txt differ.'); t = t.replace(was, () => part('mac/part.txt').replace(/'/g, "\\'")).replace(/^\/\*.*\*\/$/gm, x => x.replace(/Windows/g, 'windows')).replace(/\bWindows (asks|then asks)/g, 'Your Mac $1'); }
  return /^(app|common|lib)\//.test(f) ? t.replace(/\b(this|your|same|clean) PC\b/gi, '$1 Mac') : t;
};
function bundle(words = (f, t) => t) {
  const files = {}; for (const d of ['app', 'app/pages', 'share/pages', 'common']) for (const f of fs.readdirSync(path.join(ROOT, d))) if (/\.(html|css|ps1|svg)$/.test(f) || (f.endsWith('.js') && d !== 'app')) files[d + '/' + f] = fs.readFileSync(path.join(ROOT, d, f), 'utf8');
  const fonts = 'common/fonts/'; for (const f of fs.readdirSync(path.join(ROOT, fonts))) if (/\.(ttf|txt)$/.test(f)) files[fonts + f] = fs.readFileSync(path.join(ROOT, fonts, f), f.endsWith('.ttf') ? 'base64' : 'utf8');
  const items = path.join(ROOT, 'data/items.json'); if (fs.existsSync(items)) files['data/items.json'] = fs.readFileSync(items, 'utf8'); else console.warn('No item names built in: run the demo once first.');
  for (const f of Object.keys(files)) if (/\.(js|html)$/.test(f)) files[f] = words(f, files[f]);
  const out = `'use strict';
const PATH = require('path'), ROOT = PATH.resolve('/loot-split'), HAVE = {}, outside = require;
globalThis.LOOT = { root: ROOT, page: ${JSON.stringify(process.env.PARTY_PAGE || '')}, update: ${process.env.UPDATE_TEST || 'null'}, files: ${JSON.stringify(files)} };
${parts('app/main.js', words)}
load('app/main.js');
`;
  fs.mkdirSync(DIST, { recursive: true }); const f = path.join(DIST, 'loot-split.js'); fs.writeFileSync(f, out); return f;
}
function exe(node, name) {
  const main = bundle(), output = path.join(DIST, name), conf = path.join(DIST, 'sea.json');
  fs.writeFileSync(conf, JSON.stringify({ main, output, executable: path.resolve(node), disableExperimentalSEAWarning: true, useCodeCache: false, useSnapshot: false }));
  try { execFileSync(process.execPath, ['--build-sea', conf], { stdio: 'inherit' }); } finally { fs.rmSync(conf, { force: true }); } return output;
}
const [what, node] = process.argv.slice(2);
function windows() {
  const js = bundle(), dir = path.join(DIST, 'LootSplit-setup'), zip = path.join(DIST, 'LootSplit.zip'); fs.rmSync(dir, { recursive: true, force: true }); fs.rmSync(zip, { force: true }); fs.mkdirSync(dir);
  fs.copyFileSync(js, path.join(dir, 'loot-split.js')); fs.readdirSync(path.join(ROOT, 'windows')).filter(f => f[0] !== '.' && f !== 'friends' && f !== 'program' && f !== 'page').forEach(f => { const from = path.join(ROOT, 'windows', f), to = path.join(dir, f); if (/\.(ico|exe)$/.test(f)) fs.copyFileSync(from, to); else fs.writeFileSync(to, fs.readFileSync(from, 'utf8').replace(/\r?\n/g, '\r\n')); });
  fs.writeFileSync(path.join(dir, 'fonts-license.txt'), fs.readFileSync(path.join(ROOT, 'common/fonts/fonts-license.txt'), 'utf8').replace(/\r?\n/g, '\r\n'));
  execFileSync('zip', ['-qr', zip, 'LootSplit-setup'], { cwd: DIST }); return zip;
}
/* THE WINDOWS PROGRAM: LootSplit.exe and its listener out of windows/program (C#), today's program beside them, and one installer
   around it. Needs the .NET SDK (DOTNET=…) and NSIS (makensis). Nothing here is signed: that comes after, on dist/program and the setup */
const webview = () => { const own = process.env.NUGET_PACKAGES || path.join(require('os').homedir(), '.nuget/packages'), v = /WebView2" Version="([\d.]+)"/.exec(fs.readFileSync(path.join(ROOT, 'windows/program/LootSplit/LootSplit.csproj'), 'utf8'))[1]; return path.join(own, 'microsoft.web.webview2', v, 'LICENSE.txt'); };
/* what people see: 31 is 2.0, 32 is 2.1. The number that counts for an update stays whole (app/main.js) */
const nice = v => Number(v) >= 31 ? '2.' + (v - 31) : String(v);
function setup() {
  const src = path.join(ROOT, 'windows/program'), dir = path.join(DIST, 'program'), out = path.join(DIST, 'LootSplit-Setup.exe'), dotnet = process.env.DOTNET || 'dotnet', version = /VERSION = (\d+)/.exec(fs.readFileSync(path.join(ROOT, 'app/main.js'), 'utf8'))[1];
  const js = bundle(); fs.rmSync(dir, { recursive: true, force: true }); fs.rmSync(out, { force: true });
  for (const p of ['LootSplitListener', 'LootSplit']) execFileSync(dotnet, ['publish', path.join(src, p, p + '.csproj'), '-c', 'Release', '-o', dir, '--nologo', '-v', 'q', '-p:Version=' + version + '.0.0'], { stdio: 'inherit' });
  for (const f of fs.readdirSync(dir)) if (/\.(xml|pdb)$/i.test(f) || f === 'Microsoft.Web.WebView2.Wpf.dll') fs.rmSync(path.join(dir, f));
  const exe = path.join(ROOT, 'vendor/node/node.exe'), sum = /\$NodeSum = '([0-9A-F]{64})'/.exec(fs.readFileSync(path.join(ROOT, 'windows/install.ps1'), 'utf8'))[1];
  if (require('crypto').createHash('sha256').update(fs.readFileSync(exe)).digest('hex').toUpperCase() !== sum) throw new Error('vendor/node/node.exe is not the published one.');
  fs.copyFileSync(exe, path.join(dir, 'node.exe')); fs.copyFileSync(js, path.join(dir, 'loot-split.js'));
  for (const [a, b] of [['vendor/node/LICENSE', 'node-license.txt'], ['LICENSE', 'license.txt'], ['common/fonts/fonts-license.txt', 'fonts-license.txt'], ['windows/program/notice.txt', 'notice.txt'], [path.relative(ROOT, webview()), 'webview2-license.txt']]) fs.writeFileSync(path.join(dir, b), fs.readFileSync(path.join(ROOT, a), 'utf8').replace(/\r?\n/g, '\r\n'));
  const files = [], dirs = [], walk = d => { for (const e of fs.readdirSync(path.join(dir, d), { withFileTypes: true })) { const f = d ? d + '/' + e.name : e.name; if (e.isDirectory()) { walk(f); dirs.push(f); } else files.push(f); } }; walk('');
  const list = path.join(DIST, 'installed.nsh'), win = f => '"$INSTDIR\\' + f.replace(/\//g, '\\') + '"'; fs.writeFileSync(list, files.map(f => 'Delete ' + win(f)).concat(dirs.map(d => 'RMDir ' + win(d))).join('\n') + '\n');
  const notice = path.join(DIST, 'notice.txt'); fs.writeFileSync(notice, ['notice.txt', 'part.txt'].map(f => fs.readFileSync(path.join(src, f), 'utf8').trim()).join('\n\n').replace(/\n/g, '\r\n') + '\r\n');
  execFileSync('makensis', ['-V2', '-WX', ...Object.entries({ OUT: out, FILES: dir, LIST: list, NOTICE: notice, ICON: path.join(ROOT, 'windows/loot-split.ico'), VERSION: version, SHOWN: nice(version) }).map(([k, v]) => '-D' + k + '=' + v), path.join(src, 'setup.nsi')], { stdio: 'inherit', env: { ...process.env, LC_ALL: 'en_US.UTF-8' } }); return out;
}
/* what friends get: one file to double-click, a page to read, and the rest in a folder */
function friends() {
  windows(); const from = path.join(DIST, 'LootSplit-setup'), dir = path.join(DIST, 'Loot Split'), zip = path.join(DIST, 'LootSplit-friends.zip'); fs.rmSync(dir, { recursive: true, force: true }); fs.rmSync(zip, { force: true }); fs.mkdirSync(path.join(dir, 'files'), { recursive: true });
  for (const f of fs.readdirSync(from)) fs.copyFileSync(path.join(from, f), path.join(dir, 'files', f));
  /* Node comes with it, so nobody is asked about it or has to get it. Only the exact file nodejs.org publishes */
  const exe = path.join(ROOT, 'vendor/node/node.exe'), sum = /\$NodeSum = '([0-9A-F]{64})'/.exec(fs.readFileSync(path.join(ROOT, 'windows/install.ps1'), 'utf8'))[1], ok = fs.existsSync(exe) && require('crypto').createHash('sha256').update(fs.readFileSync(exe)).digest('hex').toUpperCase() === sum;
  if (ok) { fs.copyFileSync(exe, path.join(dir, 'files', 'node.exe')); fs.writeFileSync(path.join(dir, 'files', 'node-license.txt'), fs.readFileSync(path.join(ROOT, 'vendor/node/LICENSE'), 'utf8').replace(/\r?\n/g, '\r\n')); }
  else if (node !== '--without-node') throw new Error('vendor/node/node.exe is not there or not the published one. For the tests only: node build.js friends --without-node');
  const text = (a, b) => fs.writeFileSync(path.join(dir, b), fs.readFileSync(a, 'utf8').replace(/\r?\n/g, '\r\n')); for (const f of fs.readdirSync(path.join(ROOT, 'windows/friends'))) if (f[0] !== '.') text(path.join(ROOT, 'windows/friends', f), f); text(path.join(ROOT, 'LICENSE'), 'LICENSE.txt');
  if (!ok) return dir;   // never a zip that would not work
  execFileSync('zip', ['-9qrX', zip, 'Loot Split'], { cwd: DIST }); return zip;
}
/* ONLINE: the party page and nothing else. Not the program, not how it reads the game, nothing of anybody's own */
function online() {
  const dir = path.join(DIST, 'online'), of = f => fs.readFileSync(path.join(ROOT, f), 'utf8'); fs.rmSync(dir, { recursive: true, force: true }); fs.mkdirSync(dir, { recursive: true });
  const files = Object.fromEntries([...fs.readdirSync(path.join(ROOT, 'share/pages')).filter(f => f[0] !== '.').map(f => 'share/pages/' + f), 'common/ui.js', 'common/tips.js', 'common/base.css', 'common/logo.svg', 'common/chest.svg', 'common/fonts/fonts-license.txt'].map(f => [f, of(f)])); for (const f of ['Cinzel', 'Inter']) files['common/fonts/' + f + '.ttf'] = fs.readFileSync(path.join(ROOT, 'common/fonts/' + f + '.ttf'), 'base64');
  const inner = `const PATH = path, ROOT = '/loot-split', HAVE = {};\nglobalThis.LOOT = { root: ROOT, page: '', files: ${JSON.stringify(files)} };\n${parts('share/rooms.js')}\nMODS['share/edge.js'] = function (require, module) {\n${of('share/edge.js')}\n};`;
  fs.writeFileSync(path.join(dir, 'worker.mjs'), of('online/worker.mjs').replace('/* THE PARTS */', () => inner)); fs.writeFileSync(path.join(dir, 'LICENSE'), of('LICENSE'));
  for (const f of ['wrangler.jsonc', 'README.md', 'package.json']) fs.writeFileSync(path.join(dir, f), of('online/' + f)); return dir;
}
/* WHAT THE INSTALLED PROGRAMS LOOK AT: the program itself, and the news about it, signed. The key stays on the computer that makes it */
function news(file) {
  const crypto = require('crypto'), key = process.env.SIGN_KEY || path.join(require('os').homedir(), '.loot-split-key', 'sign.pem'), dir = path.join(DIST, 'update'), js = fs.readFileSync(bundle()), version = Number(/VERSION = (\d+)/.exec(js.toString('utf8'))[1]), { notes = [], byHand, mac, macNotes } = JSON.parse(fs.readFileSync(file, 'utf8'));
  if (!process.env.PARTY_PAGE) throw new Error('PARTY_PAGE is missing: everybody would lose the online party page.');
  const text = JSON.stringify({ version, size: js.length, sum: crypto.createHash('sha256').update(js).digest('hex'), byHand: !!byHand, mac: mac === true || undefined, macNotes, notes }); fs.rmSync(dir, { recursive: true, force: true }); fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'loot-split-' + version + '.js'), js); fs.writeFileSync(path.join(dir, 'update.json'), JSON.stringify({ news: text, sign: crypto.sign(null, Buffer.from('loot-split ' + text), fs.readFileSync(key)).toString('base64') }) + '\n'); return dir;
}
/* THE MAC PROGRAM: a window (mac/app, Swift), its listener (mac/listener, C), and today's program beside them. Both for Apple chips and
   Intel in one. The program lies in /Library/Application Support/Loot Split, where only an administrator can change it. Not signed by
   Apple's rules: that comes after, and needs a paid certificate */
const MAC = { version: '24.24.0', files: ['arm64', 'x64'] }, sums = () => Object.fromEntries(fs.readFileSync(path.join(ROOT, 'mac/node-sums.txt'), 'utf8').split('\n').map(l => /^([0-9a-f]{64}) {2}(\w+)$/.exec(l)).filter(Boolean).map(m => [m[2], m[1]]));
function macProgram() {
  if (process.platform !== 'darwin') throw new Error('The Mac program can only be built on a Mac.');
  const dir = path.join(DIST, 'mac'), app = path.join(dir, 'app/Loot Split.app'), own = path.join(dir, 'parts'), version = /VERSION = (\d+)/.exec(fs.readFileSync(path.join(ROOT, 'app/main.js'), 'utf8'))[1], run = (f, a) => execFileSync(f, a, { stdio: ['ignore', 'inherit', 'inherit'] });
  const of = f => path.join(ROOT, 'mac', f), text = f => fs.readFileSync(path.join(ROOT, f), 'utf8'), js = bundle(macWords); fs.rmSync(dir, { recursive: true, force: true }); for (const d of [app + '/Contents/MacOS', app + '/Contents/Resources', own]) fs.mkdirSync(d, { recursive: true });
  const bins = ['arm64', 'x86_64'].map(a => { const o = path.join(dir, 'LootSplit-' + a); run('swiftc', ['-O', '-swift-version', '5', '-target', a + '-apple-macosx13.5', '-o', o, of('app/main.swift')]); return o; });
  run('lipo', ['-create', ...bins, '-output', app + '/Contents/MacOS/LootSplit']); bins.forEach(b => fs.rmSync(b));
  fs.writeFileSync(app + '/Contents/Info.plist', text('mac/app/Info.plist').replace(/(ShortVersionString<\/key>\s*<string>)VERSION</, (_, a) => a + nice(version) + '<').replace(/>VERSION</g, '>' + version + '<'));
  const set = path.join(dir, 'LootSplit.iconset'); run('swift', [of('icon.swift'), path.join(ROOT, 'windows/loot-split.ico'), set]); run('iconutil', ['-c', 'icns', '-o', app + '/Contents/Resources/LootSplit.icns', set]); fs.rmSync(set, { recursive: true });
  run('clang', ['-Wall', '-Wextra', '-Werror', '-Os', '-fstack-protector-strong', '-arch', 'arm64', '-arch', 'x86_64', '-mmacosx-version-min=13.5', '-o', path.join(own, 'LootSplitListener'), of('listener/listener.c'), '-lbsm']);
  fs.copyFileSync(js, path.join(own, 'loot-split.js')); for (const f of ['uninstall.sh', 'cleanup.sh']) { fs.copyFileSync(of('pkg/' + f), path.join(own, f)); fs.chmodSync(path.join(own, f), 0o755); }
  for (const [a, b] of [['LICENSE', 'license.txt'], ['common/fonts/fonts-license.txt', 'fonts-license.txt'], ['vendor/node/LICENSE', 'node-license.txt']]) if (fs.existsSync(path.join(ROOT, a))) fs.copyFileSync(path.join(ROOT, a), path.join(own, b)); else if (what === 'mac') throw new Error(a + ' is missing.');
  fs.writeFileSync(path.join(own, 'notice.txt'), [text('windows/program/notice.txt'), text('mac/part.txt')].map(t => t.trim()).join('\n\n') + '\n');
  const id = process.env.MAC_SIGN || '-', more = id === '-' ? [] : ['--options', 'runtime', '--timestamp'];   // "-": no certificate, only what an Apple chip needs to run it at all
  run('codesign', ['-f', '-s', id, ...more, '-i', 'io.github.snurrgos.lootsplit.listener', path.join(own, 'LootSplitListener')]); run('codesign', ['-f', '-s', id, ...more, app]); return { dir, app, own, version, run };
}
function macTry() { const { dir, app, own } = macProgram(); fs.symlinkSync(fs.realpathSync(node || process.execPath), path.join(own, 'node')); return 'LOOT_SPLIT_PARTS="' + own + '" "' + app + '/Contents/MacOS/LootSplit" --demo'; }
function mac() {
  const crypto = require('crypto'), sum = sums(), from = a => path.join(ROOT, 'vendor/node-mac', a, 'node');
  for (const a of MAC.files) if (!fs.existsSync(from(a)) || crypto.createHash('sha256').update(fs.readFileSync(from(a))).digest('hex') !== sum[a]) throw new Error('vendor/node-mac/' + a + '/node is not there, or not the published one of ' + MAC.version + '.');
  const { dir, own, version, run } = macProgram(), out = path.join(DIST, 'LootSplit.pkg'), id = 'io.github.snurrgos.lootsplit', pk = path.join(dir, 'pk'), root = n => path.join(dir, 'root-' + n); fs.rmSync(out, { force: true }); fs.mkdirSync(pk);
  const put = (f, n, to) => { const t = path.join(root(n), to); fs.mkdirSync(path.dirname(t), { recursive: true }); fs.cpSync(f, t, { recursive: true, verbatimSymlinks: true }); };
  /* only our own folder is in a package, never one of the Mac's: an installer could change who may write there. postinstall puts the plist in its place */
  put(own, 'parts', ''); put(path.join(ROOT, 'mac/pkg/' + id + '.listener.plist'), 'parts', id + '.listener.plist'); put(path.join(ROOT, 'mac/pkg/' + id + '.cleanup.plist'), 'parts', id + '.cleanup.plist'); put(path.join(dir, 'app/Loot Split.app'), 'app', ''); for (const a of MAC.files) { put(from(a), 'node-' + a, 'node'); fs.chmodSync(path.join(root('node-' + a), 'node'), 0o755); }
  const scripts = path.join(dir, 'scripts'); fs.mkdirSync(scripts); for (const f of ['preinstall', 'postinstall']) { fs.copyFileSync(path.join(ROOT, 'mac/pkg', f), path.join(scripts, f)); fs.chmodSync(path.join(scripts, f), 0o755); }
  const one = (n, name, ...more) => run('pkgbuild', ['--quiet', '--root', root(n), '--install-location', n === 'app' ? '/Applications/Loot Split.app' : '/Library/Application Support/Loot Split', '--identifier', id + '.' + name, '--version', version, '--ownership', 'recommended', '--min-os-version', '13.5', ...more, path.join(pk, n + '.pkg')]);
  for (const a of MAC.files) one('node-' + a, 'node.' + a); one('app', 'app'); one('parts', 'parts', '--scripts', scripts);
  const res = path.join(dir, 'res'), dist = path.join(dir, 'distribution.xml'); fs.mkdirSync(res); for (const f of ['welcome.html', 'done.html']) fs.writeFileSync(path.join(res, f), fs.readFileSync(path.join(ROOT, 'mac/pkg', f), 'utf8').replace(/VERSION/g, nice(version))); fs.writeFileSync(path.join(res, 'notice.txt'), fs.readFileSync(path.join(own, 'notice.txt'), 'utf8') + '\nBy pressing Agree you say: I have read this and use it at my own risk.\n'); run('sips', ['-s', 'format', 'png', '-Z', '128', path.join(dir, 'app/Loot Split.app/Contents/Resources/LootSplit.icns'), '--out', path.join(res, 'logo.png')]); fs.writeFileSync(dist, fs.readFileSync(path.join(ROOT, 'mac/pkg/distribution.xml'), 'utf8').replace(/"VERSION"/g, '"' + version + '"'));
  run('productbuild', ['--quiet', '--distribution', dist, '--package-path', pk, '--resources', res, ...(process.env.MAC_SIGN_PKG ? ['--sign', process.env.MAC_SIGN_PKG] : []), out]); return out;
}
if (what === 'mac') console.log(mac()); else if (what === 'mac-try') console.log(macTry()); else if (what === 'setup') console.log(setup()); else if (what === 'news' && node) console.log(news(node)); else if (what === 'online') console.log(online()); else if (what === 'windows') console.log(windows()); else if (what === 'friends') console.log(friends()); else if (what === 'exe' && node) console.log(exe(node, /\.exe$/i.test(node) ? 'LootSplit.exe' : 'LootSplit')); else console.log(bundle());
