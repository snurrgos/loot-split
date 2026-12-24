/* The party page on Node's own web server: beside the app, or on any host that runs Node. The rules are in rooms.js. */
'use strict';
const http = require('http'), { createRooms, roomOf } = require('./rooms');
function createShare(o = {}) {
  const { handle, ...share } = createRooms(o), server = http.createServer(handle), timer = setInterval(share.clean, 60e3); timer.unref(); server.on('close', () => clearInterval(timer));
  if (o.online) { server.requestTimeout = 30e3; server.keepAliveTimeout = 120e3; server.headersTimeout = 125e3; }   // a line that dawdles is closed; the host's own proxy keeps its lines open
  return { server, ...share };
}
module.exports = { createShare, roomOf };

if (require.main === module) {
  const port = Number(process.env.PORT) || 4600, at = process.env.HOST || '127.0.0.1';
  const s = createShare({ online: process.env.ONLINE === '1', ipHeader: (process.env.IP_HEADER || '').toLowerCase(), secure: process.env.SECURE === '1', download: process.env.DOWNLOAD || '' }).server; s.maxConnections = 3000; for (const x of ['SIGTERM', 'SIGINT']) process.on(x, () => process.exit(0));
  s.listen(port, at, () => console.log(`Party page on http://${at}:${port}`));
}
