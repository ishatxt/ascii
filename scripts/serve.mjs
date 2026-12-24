// Static + WebSocket multiplayer server on port 3000 (`npm run dev`, `--dist`, or `--src`).
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import url from 'node:url';
import zlib from 'node:zlib';
import { attachMultiplayerServer, getMultiplayerStats } from '../server/index.js';

const projectRoot = path.resolve(path.dirname(url.fileURLToPath(import.meta.url)), '..');
const forceSrc = process.argv.includes('--src');
const distDir = path.join(projectRoot, 'dist');
const distIndex = path.join(distDir, 'index.html');
const useDist = !forceSrc && fs.existsSync(distIndex);
const root = useDist ? distDir : projectRoot;
const portArgIdx = process.argv.indexOf('--port');
const cliPort = portArgIdx >= 0 ? Number(process.argv[portArgIdx + 1]) : NaN;
const port = Number.isFinite(cliPort) && cliPort > 0
  ? cliPort
  : (Number(process.env.PORT) || 3000);
const host = process.env.HOST || '0.0.0.0';

const types = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.map': 'application/json',
  '.mp3': 'audio/mpeg',
  '.woff2': 'font/woff2',
  '.ico': 'image/x-icon',
};

const COMPRESSIBLE = new Set(['.html', '.js', '.mjs', '.css', '.json', '.svg', '.map']);
const gzipCache = new Map();

function sendData(req, res, file, ext, raw, mtimeMs) {
  const acceptsGzip = /\bgzip\b/i.test(req.headers['accept-encoding'] || '');
  const canGzip = acceptsGzip && COMPRESSIBLE.has(ext) && raw.length > 1024;
  const cacheControl = ext === '.html'
    ? 'no-cache'
    : (useDist ? 'public, max-age=3600' : 'no-store');

  const headers = {
    'Content-Type': types[ext] || 'application/octet-stream',
    'Cache-Control': cacheControl,
    'Vary': 'Accept-Encoding',
  };

  if (canGzip) {
    const cached = gzipCache.get(file);
    if (cached && cached.mtimeMs === mtimeMs && cached.rawLen === raw.length) {
      headers['Content-Encoding'] = 'gzip';
      headers['Content-Length'] = cached.buf.length;
      res.writeHead(200, headers);
      res.end(req.method === 'HEAD' ? undefined : cached.buf);
      return;
    }
    zlib.gzip(raw, { level: zlib.constants.Z_DEFAULT_COMPRESSION }, (err, gz) => {
      if (err) {
        headers['Content-Length'] = raw.length;
        res.writeHead(200, headers);
        res.end(req.method === 'HEAD' ? undefined : raw);
        return;
      }
      if (gzipCache.size < 64) {
        gzipCache.set(file, { mtimeMs, rawLen: raw.length, buf: gz });
      }
      headers['Content-Encoding'] = 'gzip';
      headers['Content-Length'] = gz.length;
      res.writeHead(200, headers);
      res.end(req.method === 'HEAD' ? undefined : gz);
    });
    return;
  }

  headers['Content-Length'] = raw.length;
  res.writeHead(200, headers);
  res.end(req.method === 'HEAD' ? undefined : raw);
}

const server = http.createServer((req, res) => {
  const reqUrl = new URL(req.url || '/', 'http://localhost');
  if (reqUrl.pathname === '/health') {
    const body = Buffer.from(JSON.stringify({ ok: true, ...getMultiplayerStats() }));
    res.writeHead(200, { 'Content-Type': 'application/json', 'Content-Length': body.length });
    res.end(req.method === 'HEAD' ? undefined : body);
    return;
  }
  if (reqUrl.pathname === '/favicon.ico') {
    res.writeHead(204, { 'Cache-Control': 'public, max-age=86400' });
    res.end();
    return;
  }

  let p;
  try {
    p = decodeURIComponent(reqUrl.pathname);
  } catch {
    res.writeHead(400);
    return res.end('bad request');
  }
  if (p.endsWith('/')) p += 'index.html';
  const file = path.normalize(path.join(root, p));
  if (file !== root && !file.startsWith(root + path.sep)) {
    res.writeHead(403);
    return res.end();
  }
  fs.stat(file, (statErr, stat) => {
    if (statErr || !stat.isFile()) {
      res.writeHead(404);
      return res.end('not found');
    }
    fs.readFile(file, (err, data) => {
      if (err) {
        res.writeHead(404);
        return res.end('not found');
      }
      sendData(req, res, file, path.extname(file).toLowerCase(), data, stat.mtimeMs);
    });
  });
});

const mp = attachMultiplayerServer(server, { path: '/ws' });

function shutdown() {
  mp.close(() => {
    server.close(() => process.exit(0));
  });
  setTimeout(() => process.exit(0), 1500).unref();
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);

server.listen(port, host, () => {
  console.log(`AVADRA server (${useDist ? 'dist' : 'src'}): http://${host}:${port} (ws: /ws)`);
});
