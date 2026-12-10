const { createServer } = require('node:http');
const { createReadStream } = require('node:fs');
const { stat } = require('node:fs/promises');
const { execFile } = require('node:child_process');
const path = require('node:path');

const types = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8',
  '.jpg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp', '.ico': 'image/x-icon',
  '.mp4': 'video/mp4', '.m4a': 'audio/mp4', '.wav': 'audio/wav',
};

const server = createServer(async (request, response) => {
  if (!['GET', 'HEAD'].includes(request.method)) {
    response.writeHead(405, { Allow: 'GET, HEAD' }).end();
    return;
  }

  let file, size, type;
  try {
    const pathname = decodeURIComponent(new URL(request.url, 'http://127.0.0.1').pathname);
    file = path.resolve(__dirname, pathname === '/' ? 'index.html' : '.' + pathname);
    const relative = path.relative(__dirname, file);
    type = types[path.extname(file)];
    if (relative.startsWith('..') || path.isAbsolute(relative) || !type) {
      response.writeHead(404).end();
      return;
    }
    const details = await stat(file);
    if (!details.isFile()) { response.writeHead(404).end(); return; }
    size = details.size;
  } catch {
    response.writeHead(404).end();
    return;
  }

  let start = 0;
  let end = size - 1;
  const headers = { 'Content-Type': type, 'Accept-Ranges': 'bytes', 'Cache-Control': 'no-cache' };
  const range = request.headers.range;
  if (range) {
    const match = /^bytes=(\d*)-(\d*)$/.exec(range);
    if (match && (match[1] || match[2])) {
      if (match[1]) {
        start = Number(match[1]);
        end = Math.min(match[2] ? Number(match[2]) : end, end);
      } else {
        start = Math.max(0, size - Number(match[2]));
      }
    } else {
      start = size;
    }
    if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) || start > end) {
      response.writeHead(416, { 'Content-Range': `bytes */${size}` }).end();
      return;
    }
    headers['Content-Range'] = `bytes ${start}-${end}/${size}`;
  }
  headers['Content-Length'] = Math.max(0, end - start + 1);
  response.writeHead(range ? 206 : 200, headers);
  if (request.method === 'HEAD' || !size) { response.end(); return; }
  const stream = createReadStream(file, { start, end });
  stream.on('error', () => response.destroy());
  response.on('close', () => stream.destroy());
  stream.pipe(response);
});

server.listen(0, '127.0.0.1', () => {
  const url = `http://127.0.0.1:${server.address().port}/`;
  console.log(`RIKKAzzz preview: ${url}`);
  console.log('Close this window or press Ctrl+C to stop.');
  if (process.platform === 'win32' && !process.argv.includes('--no-open')) execFile('explorer.exe', [url], () => {});
});
