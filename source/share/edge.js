/* The same rules on a host that speaks Request and Response instead of Node's own web server (Cloudflare).
   It gives rooms.js the few things of a Node request and answer that it uses, and nothing else. */
'use strict';
function answer(handle, request, address) {
  return new Promise((ok, no) => {
    const url = new URL(request.url), headers = {}; for (const [k, v] of request.headers) headers[k.toLowerCase()] = v;
    const on = {}, tell = (what, x) => { for (const f of on[what] || []) f(x); }, add = (what, f) => { (on[what] = on[what] || []).push(f); };
    /* what comes in is only read when somebody asks for it, and no further than they want */
    let reader = null, stop = false; const read = async () => { try { if (request.body) { reader = request.body.getReader(); while (!stop) { const { done, value } = await reader.read(); if (done) break; tell('in data', Buffer.from(value)); } } if (!stop) tell('in end'); } catch (e) { if (!stop) tell('in error', e); } };
    const req = { method: request.method, url: url.pathname + url.search, headers, socket: { remoteAddress: address }, on(what, f) { add('in ' + what, f); if (what === 'end') read(); return req; }, destroy() { stop = true; if (reader) reader.cancel().catch(() => {}); } };
    const text = new TextEncoder(); let status = 200, head = {}, out = null, closed = false; const close = () => { if (closed) return; closed = true; res.destroyed = true; tell('close'); };
    const res = {
      headersSent: false, writableEnded: false, destroyed: false, on(what, f) { add(what, f); return res; },
      get writableLength() { return out ? Math.max(0, -(out.desiredSize || 0)) : 0; },
      writeHead(s, h) { status = s; head = h || {}; res.headersSent = true; return res; },
      write(t) {
        if (closed || res.writableEnded) return false;
        if (!out) ok(new Response(new ReadableStream({ start(c) { out = c; }, cancel() { close(); } }, { highWaterMark: 0, size: x => x.byteLength }), { status, headers: head }));
        try { out.enqueue(text.encode(t)); } catch (e) { close(); } return true;
      },
      end(t) { if (res.writableEnded || closed) return; res.writableEnded = true; if (!out) { ok(new Response(t === undefined ? null : t, { status, headers: head })); return close(); } if (t !== undefined) try { out.enqueue(text.encode(t)); } catch (e) {} try { out.close(); } catch (e) {} close(); },
      destroy() { if (closed) return; if (out) try { out.error(new Error('closed')); } catch (e) {} close(); }
    };
    if (request.signal) request.signal.addEventListener('abort', () => { if (out) close(); });
    Promise.resolve(handle(req, res)).catch(no);
  });
}
module.exports = { answer };
