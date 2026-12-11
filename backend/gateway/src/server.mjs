import express from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { proxyTool } from './tool-proxy.mjs';

const root = fileURLToPath(new URL('../../../', import.meta.url));
const app = express();

app.disable('x-powered-by');
app.use((_req, res, next) => {
  res.set({
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'no-referrer',
    'Content-Security-Policy': "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' blob: data:; connect-src 'self' blob:; worker-src 'self' blob:; object-src 'none'; frame-ancestors 'none'; base-uri 'self'"
  });
  next();
});
app.get('/api/health', (_req, res) => res.json({ service: 'gateway', status: 'ok' }));
app.post('/api/tools/:tool', proxyTool);

for (const dependency of ['angular', 'angular-route', 'bootstrap', 'bootstrap-icons', 'pdfjs-dist', 'pdf-lib', 'node-forge'])
  app.use('/vendor/' + dependency, express.static(path.join(root, 'node_modules', dependency), { index: false }));
app.use(express.static(path.join(root, 'frontend')));

const server = app.listen(Number(process.env.PORT || 3000), process.env.BIND_HOST || '127.0.0.1', error => {
  if (error) throw error;
  console.log('resizerr is available at http://localhost:' + (process.env.PORT || 3000));
});

function shutdown() {
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(0), 10000).unref();
}
process.once('SIGTERM', shutdown);
process.once('SIGINT', shutdown);
