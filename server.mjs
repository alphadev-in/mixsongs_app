import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import { createServer } from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), 'dist');
const port = Number(process.env.PORT) || 8080;
const host = process.env.HOST || '0.0.0.0';

const MIME_TYPES = {
  '.css': 'text/css; charset=utf-8',
  '.gif': 'image/gif',
  '.html': 'text/html; charset=utf-8',
  '.ico': 'image/x-icon',
  '.jpeg': 'image/jpeg',
  '.jpg': 'image/jpeg',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.map': 'application/json; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.txt': 'text/plain; charset=utf-8',
  '.webp': 'image/webp',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.xml': 'application/xml; charset=utf-8',
};

const SECURITY_HEADERS = {
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
};

function resolveWithinRoot(pathname) {
  const relative = pathname.replace(/^\/+/, '');
  const fullPath = path.resolve(root, relative);
  return fullPath === root || fullPath.startsWith(`${root}${path.sep}`) ? fullPath : null;
}

async function existingFile(candidate) {
  try {
    const info = await stat(candidate);
    if (info.isFile()) return candidate;
    if (info.isDirectory()) {
      const nestedIndex = path.join(candidate, 'index.html');
      if ((await stat(nestedIndex)).isFile()) return nestedIndex;
    }
  } catch {
    // Missing or inaccessible path: let the caller apply SPA fallback / 404.
  }
  return null;
}

async function resolveRequestFile(pathname) {
  if (pathname === '/' || pathname === '') {
    return existingFile(path.join(root, 'index.html'));
  }

  const candidate = resolveWithinRoot(pathname);
  if (!candidate) return null;

  const file = await existingFile(candidate);
  if (file) return file;

  // Serve index.html for client-side routes (/dashboard, /c/slug, etc.), but
  // return a real 404 for missing assets/files with extensions.
  const looksLikeFile =
    pathname.startsWith('/assets/') ||
    pathname.startsWith('/.') ||
    path.extname(pathname) !== '';
  if (looksLikeFile) return null;

  return existingFile(path.join(root, 'index.html'));
}

function sendText(response, statusCode, message, extraHeaders = {}) {
  const body = `${message}\n`;
  response.writeHead(statusCode, {
    ...SECURITY_HEADERS,
    'Content-Type': 'text/plain; charset=utf-8',
    'Content-Length': Buffer.byteLength(body),
    'Cache-Control': 'no-store',
    ...extraHeaders,
  });
  response.end(body);
}

async function handleRequest(request, response) {
  const method = request.method || 'GET';
  if (method !== 'GET' && method !== 'HEAD') {
    sendText(response, 405, 'Method Not Allowed', { Allow: 'GET, HEAD' });
    return;
  }

  let pathname;
  try {
    pathname = decodeURIComponent(new URL(request.url || '/', 'http://localhost').pathname);
  } catch {
    sendText(response, 400, 'Bad Request');
    return;
  }
  if (pathname.includes('\0')) {
    sendText(response, 400, 'Bad Request');
    return;
  }

  const file = await resolveRequestFile(pathname);
  if (!file) {
    sendText(response, 404, 'Not Found');
    return;
  }

  const info = await stat(file);
  const isAsset = pathname.startsWith('/assets/');
  const isIndex = path.basename(file) === 'index.html';
  const headers = {
    ...SECURITY_HEADERS,
    'Content-Type':
      MIME_TYPES[path.extname(file).toLowerCase()] || 'application/octet-stream',
    'Content-Length': info.size,
    'Cache-Control': isAsset
      ? 'public, max-age=31536000, immutable'
      : isIndex
        ? 'no-cache, no-store, must-revalidate'
        : 'public, max-age=3600',
  };

  response.writeHead(200, headers);
  if (method === 'HEAD') {
    response.end();
    return;
  }

  const stream = createReadStream(file);
  stream.on('error', () => {
    if (!response.headersSent) {
      sendText(response, 500, 'Internal Server Error');
    } else {
      response.destroy();
    }
  });
  stream.pipe(response);
}

const server = createServer((request, response) => {
  handleRequest(request, response).catch((error) => {
    console.error('Request handling failed', error);
    if (!response.headersSent) {
      sendText(response, 500, 'Internal Server Error');
    } else {
      response.destroy();
    }
  });
});

server.listen(port, host, () => {
  console.log(`MixSongs static server listening on http://${host}:${port}`);
});

function shutdown() {
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(0), 5000).unref();
}

process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);
