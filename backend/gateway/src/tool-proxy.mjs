import http from 'node:http';
import { randomUUID } from 'node:crypto';
import { MAX_BYTES } from '../../packages/processing/src/limits.mjs';

const routes = new Map();
const groups = {
  PDF: ['merge', 'split', 'extract', 'remove', 'organize', 'compress', 'page-numbers', 'watermark', 'crop', 'edit', 'visual-sign', 'images-to-pdf'],
  CONVERSION: ['office-to-pdf', 'pdf-to-pdfa', 'pdf-to-word', 'pdf-to-excel', 'pdf-to-powerpoint', 'pdf-to-jpg', 'ocr'],
  SECURITY: ['protect', 'unlock', 'repair', 'digital-sign']
};
Object.entries(groups).forEach(([group, tools], index) => {
  const host = new URL(process.env[group + '_SERVICE'] || 'http://127.0.0.1:' + (4101 + index));
  tools.forEach(tool => routes.set(tool, host));
});

const RATE_WINDOW_MS = 60_000;
const RATE_LIMIT_MAX = Math.max(1, Number(process.env.RATE_LIMIT_MAX || 120));
const buckets = new Map();

function checkRateLimit(req) {
  const key = req.ip || req.socket?.remoteAddress || 'local';
  const now = Date.now();
  let entry = buckets.get(key);
  if (!entry || entry.resetAt <= now) {
    entry = { count: 0, resetAt: now + RATE_WINDOW_MS };
    buckets.set(key, entry);
  }
  entry.count++;
  if (buckets.size > 2000) {
    for (const [ip, item] of buckets) if (item.resetAt <= now) buckets.delete(ip);
  }
  return entry.count <= RATE_LIMIT_MAX;
}

const maximum = MAX_BYTES + 512 * 1024;
export function proxyTool(req, res) {
  const requestId = req.headers['x-request-id'] || randomUUID();
  res.set('X-Request-Id', requestId);
  const fail = (status, error, code) => res.status(status).json({ error, code, requestId });

  if (!checkRateLimit(req)) return fail(429, 'Too many requests. Try again shortly.', 'RATE_LIMITED');
  const host = routes.get(req.params.tool);
  if (!host) return fail(404, 'Unknown tool.', 'UNKNOWN_TOOL');
  if (!req.is('multipart/form-data')) return fail(415, 'Use multipart/form-data.', 'UNSUPPORTED_MEDIA_TYPE');
  if (Number(req.headers['content-length']) > maximum) return fail(413, 'Uploads are limited to 40 MB.', 'PAYLOAD_TOO_LARGE');

  const headers = { 'content-type': req.headers['content-type'], 'x-request-id': requestId };
  if (req.headers['content-length']) headers['content-length'] = req.headers['content-length'];
  const remote = http.request(new URL('/tools/' + req.params.tool, host), { method: 'POST', headers, timeout: 135000 }, response => {
    res.status(response.statusCode);
    for (const name of ['content-type', 'content-disposition', 'content-length', 'x-original-bytes', 'x-result-bytes', 'x-request-id'])
      if (response.headers[name] !== undefined) res.set(name, response.headers[name]);
    res.set('Cache-Control', 'no-store');
    response.pipe(res);
  });
  let received = 0;
  req.on('data', chunk => {
    received += chunk.length;
    if (received > maximum && !res.headersSent) {
      req.unpipe(remote);
      fail(413, 'Uploads are limited to 40 MB.', 'PAYLOAD_TOO_LARGE');
      remote.destroy();
    }
  });
  req.on('aborted', () => remote.destroy());
  res.on('close', () => remote.destroy());
  remote.on('timeout', () => remote.destroy());
  remote.on('error', () => {
    if (!res.headersSent) fail(503, 'The processing service is unavailable.', 'SERVICE_UNAVAILABLE');
    else if (!res.writableEnded) res.destroy();
  });
  req.pipe(remote);
}
