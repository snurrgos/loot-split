/* The few things both servers need: files, JSON, live updates, safe headers. */
'use strict';
const fs = require('fs'), path = require('path'), zlib = require('zlib');
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.txt': 'text/plain; charset=utf-8', '.ttf': 'font/ttf' };
const SAFE = {
  'Content-Security-Policy': "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; connect-src 'self'; font-src 'self'; img-src 'self' data: https://render.albiononline.com; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=()', 'Cross-Origin-Resource-Policy': 'same-origin', 'Cross-Origin-Opener-Policy': 'same-origin', 'Referrer-Policy': 'no-referrer', 'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex, nofollow'
};
/* files come from the folder, or from inside the one-file program (build.js), where a font is kept as base64 */
function textOf(dir, name, as = 'utf8') {
  const L = globalThis.LOOT, f = path.join(dir, name), k = L && path.relative(L.root, f).split(path.sep).join('/');
  return L && Object.hasOwn(L.files, k) ? as ? L.files[k] : Buffer.from(L.files[k], 'base64') : fs.existsSync(f) ? fs.readFileSync(f, as) : null;
}
/* squeezed: a whole split is text that repeats itself, and online every byte counts. Only where the server asks for it (res.squeeze) */
function json(res, status, body, headers) {
  const t = JSON.stringify(body), h = { ...SAFE, 'Content-Type': 'application/json; charset=utf-8', ...headers };
  if (res.squeeze && t.length > 1400) { res.writeHead(status, { ...h, 'Content-Encoding': 'gzip', Vary: 'Accept-Encoding' }); return res.end(zlib.gzipSync(t, { level: 5 })); }
  res.writeHead(status, h); res.end(t);
}
function file(res, dir, name) {
  const type = TYPES[path.extname(name)], text = type ? textOf(dir, path.basename(name), type === TYPES['.ttf'] ? null : 'utf8') : null;
  if (text === null) return json(res, 404, { error: 'Not found.' });
  res.writeHead(200, { ...SAFE, 'Content-Type': type, ...(type === TYPES['.ttf'] ? { 'Cache-Control': 'public, max-age=604800' } : {}) }); res.end(text);
}
/* only JSON is taken: another website cannot send that here without asking first */
function body(req, max = 512 * 1024) {
  return new Promise((ok, no) => {
    if (!/^application\/json\b/.test(req.headers['content-type'] || '')) return no(Object.assign(new Error('JSON only.'), { status: 415 }));
    let n = 0; const parts = []; req.size = 0;
    req.on('data', d => { n += d.length; req.size = n; if (n > max) { no(Object.assign(new Error('Too much.'), { status: 413 })); req.destroy(); } else parts.push(d); });
    req.on('end', () => { try { const v = JSON.parse(Buffer.concat(parts).toString('utf8') || '{}'); if (!v || typeof v !== 'object') throw 0; ok(v); } catch (e) { no(Object.assign(new Error('Not readable.'), { status: 400 })); } });
    req.on('error', no);
  });
}
/* stack: who does not read any more is let go when this much is waiting for them */
function live(req, res, onClose, { stack = 2e6, beat: each = () => {} } = {}) {
  res.writeHead(200, { ...SAFE, 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store, no-transform', 'X-Accel-Buffering': 'no', ...(res.squeeze ? { 'Content-Encoding': 'gzip', Vary: 'Accept-Encoding' } : {}) });
  const gz = res.squeeze ? zlib.createGzip({ level: 5, memLevel: 7, windowBits: 14 }) : null; if (gz) { gz.on('error', () => res.destroy()); gz.pipe(res); }
  const put = t => { if (!gz) return res.write(t); gz.write(t); gz.flush(zlib.constants.Z_SYNC_FLUSH); }; put('retry: 2000\n\n');
  res.on('error', () => {}); req.on('error', () => {}); const say = t => { if (res.destroyed || res.writableEnded) return; if (res.writableLength + (gz ? gz.writableLength + gz.readableLength : 0) > stack) return res.destroy(); put(t); };   // the other side may be gone at any moment
  const beat = setInterval(() => { say(': \n\n'); each(); }, 20000); if (beat.unref) beat.unref();
  res.on('close', () => { clearInterval(beat); if (gz) gz.destroy(); onClose(); });
  const send = data => say('data: ' + JSON.stringify(data) + '\n\n');
  send.last = data => { send(data); if (gz) gz.end(); else if (!res.destroyed) res.end(); }; return send;   // the last thing they hear from here
}
module.exports = { textOf, json, file, body, live };
