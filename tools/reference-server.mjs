#!/usr/bin/env node
// Tiny static server for the original tryoriel.app pages, so tools/verify.mjs
// can screenshot the reference locally for side-by-side comparison.
//
//   node tools/reference-server.mjs [port]        (default 8098)
//
// Routes:
//   /, /index.html               -> reference/oriel-index.html
//   /privacy/, /privacy          -> reference/oriel-privacy.html
//   /oriel.js, /site.js, /all.js -> reference/*
//   /oriel-style.css             -> reference/oriel-style.css
//   /media/*                     -> media/* (Range requests supported for video)
//   /media/w/all.js              -> media/w/all.js, or reference/all.js if absent
//   /favicon.ico, /favicon.svg   -> media/*
//   /_vercel/insights/script.js  -> empty 200 (the original analytics tag)
//   /health                      -> 200 "ok"

import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..');
const REFERENCE = path.join(ROOT, 'reference');
const MEDIA = path.join(ROOT, 'media');

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.htm': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.map': 'application/json; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.xml': 'application/xml; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.avif': 'image/avif',
  '.ico': 'image/x-icon',
  '.mp4': 'video/mp4',
  '.m4v': 'video/mp4',
  '.webm': 'video/webm',
  '.mp3': 'audio/mpeg',
  '.ogg': 'audio/ogg',
  '.wav': 'audio/wav',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.otf': 'font/otf',
  '.wasm': 'application/wasm',
};

function contentType(file) {
  return MIME[path.extname(file).toLowerCase()] || 'application/octet-stream';
}

function resolveRoute(rawPath) {
  let pathname;
  try {
    pathname = decodeURIComponent(rawPath);
  } catch {
    return null;
  }
  if (pathname.includes('\0')) return null;

  if (pathname === '/' || pathname === '/index.html') {
    return { file: path.join(REFERENCE, 'oriel-index.html') };
  }
  if (pathname === '/privacy' || pathname === '/privacy/' || pathname === '/privacy/index.html') {
    return { file: path.join(REFERENCE, 'oriel-privacy.html') };
  }
  if (pathname === '/oriel.js') return { file: path.join(REFERENCE, 'oriel.js') };
  if (pathname === '/site.js') return { file: path.join(REFERENCE, 'site.js') };
  if (pathname === '/all.js') return { file: path.join(REFERENCE, 'all.js') };
  if (pathname === '/oriel-style.css') return { file: path.join(REFERENCE, 'oriel-style.css') };
  if (pathname === '/favicon.ico') return { file: path.join(MEDIA, 'favicon.ico') };
  if (pathname === '/favicon.svg') return { file: path.join(MEDIA, 'favicon.svg') };

  if (pathname === '/media/w/all.js') {
    const own = path.join(MEDIA, 'w', 'all.js');
    return { file: fs.existsSync(own) ? own : path.join(REFERENCE, 'all.js') };
  }
  if (pathname.startsWith('/media/')) {
    const rel = pathname.slice('/media/'.length);
    const file = path.resolve(MEDIA, rel);
    if (file !== MEDIA && !file.startsWith(MEDIA + path.sep)) return null;
    return { file };
  }
  return null;
}

function sendText(res, status, body, type = 'text/plain; charset=utf-8', extra = {}) {
  const buf = Buffer.from(body, 'utf8');
  res.writeHead(status, {
    'Content-Type': type,
    'Content-Length': buf.length,
    'Cache-Control': 'no-cache',
    ...extra,
  });
  res.end(buf);
}

function serveFile(req, res, file) {
  fs.stat(file, (err, st) => {
    if (err || !st.isFile()) {
      sendText(res, 404, `Not found: ${req.url}\n`);
      return;
    }
    const headers = {
      'Content-Type': contentType(file),
      'Accept-Ranges': 'bytes',
      'Cache-Control': 'no-cache',
    };
    const range = req.headers.range;
    if (range) {
      const m = /^bytes=(\d*)-(\d*)$/.exec(String(range).trim());
      if (m) {
        let start;
        let end;
        if (m[1] === '' && m[2] !== '') {
          const suffix = Number(m[2]);
          start = Math.max(0, st.size - suffix);
          end = st.size - 1;
        } else {
          start = m[1] === '' ? 0 : Number(m[1]);
          end = m[2] === '' ? st.size - 1 : Math.min(Number(m[2]), st.size - 1);
        }
        if (!Number.isFinite(start) || !Number.isFinite(end) || start < 0 || start > end || start >= st.size) {
          res.writeHead(416, { ...headers, 'Content-Range': `bytes */${st.size}` });
          res.end();
          return;
        }
        res.writeHead(206, {
          ...headers,
          'Content-Range': `bytes ${start}-${end}/${st.size}`,
          'Content-Length': end - start + 1,
        });
        if (req.method === 'HEAD') {
          res.end();
          return;
        }
        const stream = fs.createReadStream(file, { start, end });
        stream.on('error', () => res.destroy());
        stream.pipe(res);
        return;
      }
    }
    res.writeHead(200, { ...headers, 'Content-Length': st.size });
    if (req.method === 'HEAD') {
      res.end();
      return;
    }
    const stream = fs.createReadStream(file);
    stream.on('error', () => res.destroy());
    stream.pipe(res);
  });
}

const portArg = process.argv[2] ?? process.env.PORT ?? '8098';
const port = Number(portArg);
if (!Number.isInteger(port) || port < 0 || port > 65535) {
  console.error(`Invalid port: ${portArg}`);
  process.exit(1);
}

const server = http.createServer((req, res) => {
  const method = req.method || 'GET';
  if (method !== 'GET' && method !== 'HEAD') {
    sendText(res, 405, 'Method not allowed\n', 'text/plain; charset=utf-8', { Allow: 'GET, HEAD' });
    return;
  }
  const rawUrl = req.url || '/';
  const pathname = rawUrl.split('?')[0];

  if (pathname === '/health') {
    sendText(res, 200, 'ok');
    return;
  }
  if (pathname === '/_vercel/insights/script.js') {
    sendText(res, 200, '/* analytics disabled in local reference server */\n', 'text/javascript; charset=utf-8');
    return;
  }

  const route = resolveRoute(pathname);
  if (!route) {
    sendText(res, 404, `Not found: ${pathname}\n`);
    return;
  }
  serveFile(req, res, route.file);
});

server.on('error', (err) => {
  console.error(`reference server error: ${err.message}`);
  process.exit(1);
});

server.listen(port, '127.0.0.1', () => {
  const addr = server.address();
  console.log(`reference server listening on http://127.0.0.1:${addr.port}`);
  console.log(`  /         -> reference/oriel-index.html`);
  console.log(`  /privacy/ -> reference/oriel-privacy.html`);
  console.log(`  /media/*  -> media/*`);
});
