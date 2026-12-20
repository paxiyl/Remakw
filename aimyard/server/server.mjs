// Aimyard Server: hosts online matches on a PC.
//  - serves the game to browsers (PC players open http://<this pc>:8777)
//  - runs the match (room.js) for browsers and phones over WebSocket
//  - announces itself on the local network so the Android app lists it
// No dependencies: plain Node (or the packaged AimyardServer executable).

import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import crypto from 'node:crypto';
import dgram from 'node:dgram';
import { execFile } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { Room, NET_PORT, BEACON_PORT, DEFAULT_RULES, ROTATION, PROTO, encodeCode } from '../../docs/room.js';

// ---------------------------------------------------------------- config
const packaged = !!process.isSea || /aimyardserver/i.test(path.basename(process.execPath));
const here = (() => {
  if (packaged) return path.dirname(process.execPath);
  try { return path.dirname(fileURLToPath(import.meta.url)); } catch (e) { return __dirname; } // eslint-disable-line no-undef
})();
const arg = (name, def) => {
  const i = process.argv.indexOf('--' + name);
  if (i < 0) return def;
  const v = process.argv[i + 1];
  return v === undefined || v.startsWith('--') ? true : v;
};
const cfgPath = path.join(here, 'aimyard-server.json');
const defaults = { name: os.hostname().slice(0, 20) + "'s server", port: NET_PORT, map: 'courtyard', rotation: ROTATION, rules: DEFAULT_RULES, openBrowser: true };
let cfg = defaults;
try { cfg = Object.assign({}, defaults, JSON.parse(fs.readFileSync(cfgPath, 'utf8'))); }
catch (e) { try { fs.writeFileSync(cfgPath, JSON.stringify(defaults, null, 2)); } catch (e2) { /* read-only folder */ } }
const port = +arg('port', cfg.port) || NET_PORT;
const name = String(arg('name', cfg.name));
const rules = Object.assign({}, DEFAULT_RULES, cfg.rules);
if (arg('frags') !== undefined) rules.fragLimit = +arg('frags');
if (arg('time') !== undefined) rules.timeLimit = +arg('time');
const webDir = [path.join(here, 'web'), path.join(here, '..', '..', 'docs')].find((d) => fs.existsSync(path.join(d, 'index.html')));
if (!webDir) { console.error('Cannot find the game files (a "web" folder next to the server).'); process.exit(1); }

const stamp = () => new Date().toTimeString().slice(0, 8);
const log = (s) => console.log(stamp() + '  ' + s);
const room = new Room({ name, map: String(arg('map', cfg.map)), rotation: arg('no-rotate') ? null : cfg.rotation, rules, log });

// ---------------------------------------------------------------- http
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml', '.ico': 'image/x-icon' };
const server = http.createServer((req, res) => {
  let p = decodeURIComponent((req.url || '/').split('?')[0]);
  if (p === '/aimyard.json') {
    res.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'no-store' });
    res.end(JSON.stringify(room.info()));
    return;
  }
  if (p === '/' || p === '') p = '/index.html';
  const file = path.normalize(path.join(webDir, p));
  if (!file.startsWith(webDir + path.sep) || /\.md$/i.test(file)) { res.writeHead(404); res.end(); return; }
  fs.readFile(file, (err, data) => {
    if (err) { res.writeHead(404, { 'content-type': 'text/plain' }); res.end('not found'); return; }
    res.writeHead(200, { 'content-type': MIME[path.extname(file).toLowerCase()] || 'application/octet-stream', 'cache-control': 'no-cache' });
    res.end(data);
  });
});

// ---------------------------------------------------------------- websocket (RFC 6455, text frames)
function wsFrame(text) {
  const body = Buffer.from(text, 'utf8'), n = body.length;
  const head = n < 126 ? Buffer.from([0x81, n]) : n < 65536 ? Buffer.from([0x81, 126, n >> 8, n & 255])
    : (() => { const b = Buffer.alloc(10); b[0] = 0x81; b[1] = 127; b.writeBigUInt64BE(BigInt(n), 2); return b; })();
  return Buffer.concat([head, body]);
}
server.on('upgrade', (req, sock) => {
  const key = req.headers['sec-websocket-key'];
  if (!key || (req.headers.upgrade || '').toLowerCase() !== 'websocket') { sock.destroy(); return; }
  const accept = crypto.createHash('sha1').update(key + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11').digest('base64');
  sock.write('HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ' + accept + '\r\n\r\n');
  sock.setNoDelay(true);
  let open = true, buf = Buffer.alloc(0), frag = [];
  const conn = {
    send: (s) => { if (open) sock.write(wsFrame(s)); },
    close: () => { if (!open) return; try { sock.write(Buffer.from([0x88, 0])); } catch (e) { /* gone */ } sock.end(); },
  };
  const done = () => { if (!open) return; open = false; room.close(conn); };
  room.open(conn);
  sock.on('data', (d) => {
    buf = buf.length ? Buffer.concat([buf, d]) : d;
    while (buf.length >= 2) {
      const fin = buf[0] & 0x80, op = buf[0] & 15, masked = buf[1] & 0x80;
      let n = buf[1] & 127, off = 2;
      if (n === 126) { if (buf.length < 4) return; n = buf.readUInt16BE(2); off = 4; }
      else if (n === 127) { if (buf.length < 10) return; n = Number(buf.readBigUInt64BE(2)); off = 10; }
      if (n > 1 << 20) { sock.destroy(); return; }
      const mk = masked ? off : -1; if (masked) off += 4;
      if (buf.length < off + n) return;
      const payload = Buffer.from(buf.subarray(off, off + n));
      if (masked) for (let i = 0; i < n; i++) payload[i] ^= buf[mk + (i & 3)];
      buf = buf.subarray(off + n);
      if (op === 8) { conn.close(); done(); return; }
      if (op === 9) { sock.write(Buffer.concat([Buffer.from([0x8a, payload.length]), payload])); continue; }
      if (op === 10) continue;
      if (op === 1 || op === 0) {
        frag.push(payload);
        if (fin) { const text = Buffer.concat(frag).toString('utf8'); frag = []; room.message(conn, text); }
      }
    }
  });
  sock.on('close', done);
  sock.on('error', done);
});

// ---------------------------------------------------------------- LAN discovery
function lanAddrs() {
  const out = [];
  for (const list of Object.values(os.networkInterfaces())) {
    for (const a of list || []) {
      if (a.family !== 'IPv4' && a.family !== 4) continue;
      if (a.internal) continue;
      const ip = a.address.split('.').map(Number), mask = a.netmask.split('.').map(Number);
      out.push({ ip: a.address, bcast: ip.map((v, i) => (v & mask[i]) | (~mask[i] & 255)).join('.') });
    }
  }
  return out;
}
const beacon = dgram.createSocket({ type: 'udp4', reuseAddr: true });
beacon.on('error', () => {});
beacon.bind(() => {
  try { beacon.setBroadcast(true); } catch (e) { /* no broadcast */ }
  setInterval(() => {
    const info = Object.assign({ aimyard: PROTO, port }, room.info());
    const msg = Buffer.from(JSON.stringify(info));
    const targets = new Set(['255.255.255.255', ...lanAddrs().map((a) => a.bcast)]);
    for (const t of targets) beacon.send(msg, BEACON_PORT, t, () => {});
  }, 1000);
});

// ---------------------------------------------------------------- run
let last = performance.now();
setInterval(() => { const t = performance.now(); room.tick((t - last) / 1000); last = t; }, 1000 / 60);

server.on('error', (e) => {
  console.error(e.code === 'EADDRINUSE' ? `Port ${port} is already in use. Close the other server or start with --port <number>.` : e.message);
  process.exit(1);
});
server.listen(port, '0.0.0.0', () => {
  const ips = lanAddrs().map((a) => a.ip);
  console.log('');
  console.log('  AIMYARD SERVER  ·  ' + name);
  console.log('  ------------------------------------------------------------');
  console.log('  Play on this PC:      http://localhost:' + port);
  for (const ip of ips) console.log('  Other PCs (browser):  http://' + ip + ':' + port);
  const code = ips.length ? encodeCode(ips[0], port) : '';
  if (code) console.log('  MATCH CODE:           ' + code + '      (type it in MULTIPLAYER > Join)');
  console.log('  Phones (Android app): MULTIPLAYER tab, the match is listed automatically');
  console.log('                        on the same Wi-Fi, or type the match code.');
  console.log('  Settings: ' + cfgPath);
  console.log('  Close this window to stop the server.');
  console.log('');
  if (cfg.openBrowser && !arg('no-browser')) {
    const url = 'http://localhost:' + port;
    if (process.platform === 'win32') execFile('cmd', ['/c', 'start', '', url], () => {});
    else if (process.platform === 'darwin') execFile('open', [url], () => {});
    else if (process.env.DISPLAY || process.env.WAYLAND_DISPLAY) execFile('xdg-open', [url], () => {});
  }
});
