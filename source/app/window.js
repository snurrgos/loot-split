/* Opens the program's page. On Windows in a window of its own, through Chrome or Edge, so it
   looks like an app; without either, in the normal browser. */
'use strict';
const fs = require('fs'), path = require('path'), { spawn } = require('child_process');
function opener(url, env, exists) {
  const places = [env.ProgramFiles, env['ProgramFiles(x86)'], env.LOCALAPPDATA].filter(Boolean);
  for (const app of ['Google\\Chrome\\Application\\chrome.exe', 'Microsoft\\Edge\\Application\\msedge.exe']) for (const p of places) { const f = path.win32.join(p, app); if (exists(f)) return [f, ['--app=' + url, '--window-size=1280,900']]; }
  return ['rundll32.exe', ['url.dll,FileProtocolHandler', url]];
}
function open(url) { if (process.platform !== 'win32') return; const [f, a] = opener(url, process.env, fs.existsSync); spawn(f, a, { detached: true, stdio: 'ignore' }).on('error', e => console.error('Window:', e.message)).unref(); }
/* opens the folder with this file marked, so that it can be dragged from there */
function folderOf(platform, file) {
  if (platform === 'win32') return ['explorer.exe', ['/select,"' + file + '"'], { windowsVerbatimArguments: true }];
  return platform === 'darwin' ? ['open', ['-R', file], {}] : ['xdg-open', [path.dirname(file)], {}];
}
module.exports = { open, opener, folderOf };
