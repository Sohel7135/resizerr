import os from 'node:os';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { mkdtemp, rm } from 'node:fs/promises';
import express from 'express';
import multer from 'multer';
import { MAX_BYTES, MAX_FILES } from './limits.mjs';
import { requireInput } from './files.mjs';

export function startService(name, port, operations) {
  const app = express();
  const storage = multer.diskStorage({
    destination(req, _file, callback) {
      callback(null, req.uploadDir);
    },
    filename(_req, file, callback) {
      const safeExt = path.extname(file.originalname || '').replace(/[^a-zA-Z0-9.]/g, '').slice(0, 12);
      callback(null, randomUUID() + safeExt);
    }
  });
  const upload = multer({
    storage,
    limits: {
      files: MAX_FILES + 1,
      fileSize: MAX_BYTES,
      fieldSize: 256 * 1024,
      fields: 1,
      parts: MAX_FILES + 3
    }
  }).fields([{ name: 'files', maxCount: MAX_FILES }, { name: 'asset', maxCount: 1 }]);

  let busy = 0;
  let shuttingDown = false;
  const activeCleanups = new Set();

  app.disable('x-powered-by');
  app.get('/health', (_, res) => {
    if (shuttingDown) return res.status(503).json({ service: name, status: 'shutting_down' });
    res.json({ service: name, status: 'ok', busy });
  });

  app.post('/tools/:tool', async (req, res, next) => {
    const requestId = req.headers['x-request-id'] || randomUUID();
    res.set('X-Request-Id', requestId);
    res.locals.requestId = requestId;
    if (shuttingDown) {
      res.set('Connection', 'close');
      return res.status(503).json({ error: 'The processing service is restarting.', code: 'SERVICE_UNAVAILABLE', requestId });
    }
    if (!Object.hasOwn(operations, req.params.tool)) {
      return res.status(404).json({ error: 'Unknown tool.', code: 'UNKNOWN_TOOL', requestId });
    }
    if (busy >= 2) {
      return res.status(429).json({ error: 'This tool is busy. Try again shortly.', code: 'SERVICE_BUSY', requestId });
    }
    busy++;
    let released = false;
    let uploadDir;
    const cleanup = async () => {
      if (uploadDir) {
        const dir = uploadDir;
        uploadDir = null;
        await rm(dir, { recursive: true, force: true, maxRetries: 3 }).catch(() => {});
      }
    };
    const release = () => {
      if (!released) {
        released = true;
        busy--;
        const p = cleanup().finally(() => {
          activeCleanups.delete(p);
          if (shuttingDown && busy === 0) maybeFinishShutdown();
        });
        activeCleanups.add(p);
      }
    };
    res.locals.releaseJob = release;
    res.on('close', () => { if (!res.locals.processing) release(); });
    try {
      uploadDir = await mkdtemp(path.join(os.tmpdir(), 'resizerr-upload-'));
      req.uploadDir = uploadDir;
      upload(req, res, err => {
        if (err) return next(err);
        next();
      });
    } catch (err) {
      release();
      next(err);
    }
  }, async (req, res) => {
    res.locals.processing = true;
    try {
      let settings;
      try { settings = JSON.parse(req.body.settings || '{}'); }
      catch { requireInput(false, 'Settings must be valid JSON.', 400, 'INVALID_SETTINGS'); }
      requireInput(settings && typeof settings === 'object' && !Array.isArray(settings), 'Settings must be an object.', 400, 'INVALID_SETTINGS');
      const files = req.files?.files || [];
      const asset = req.files?.asset?.[0];
      requireInput(files.length > 0, 'Add at least one document.', 400, 'MISSING_FILES');
      requireInput(
        [...files, ...(asset ? [asset] : [])].reduce((size, item) => size + item.size, 0) <= MAX_BYTES,
        'The combined upload exceeds 40 MB.',
        413,
        'PAYLOAD_TOO_LARGE'
      );
      let result;
      try {
        result = await operations[req.params.tool](files, settings, asset);
      } catch (error) {
        if (error.status) throw error;
        console.error(JSON.stringify({ level: 'error', service: name, tool: req.params.tool, requestId: res.locals.requestId, message: error.message }));
        requireInput(false, 'This file or its settings could not be processed. Check the format and values.', 422, 'PROCESSING_FAILED');
      }
      if (result.headers) res.set(result.headers);
      res.type(result.type).attachment(result.name).send(result.data);
    } finally {
      res.locals.releaseJob();
    }
  });

  app.use((error, _req, res, _next) => {
    res.locals.releaseJob?.();
    const isMulter = error instanceof multer.MulterError;
    const status = isMulter ? (error.code === 'LIMIT_FILE_SIZE' ? 413 : 400) : error.status || 500;
    const code = isMulter
      ? (error.code === 'LIMIT_FILE_SIZE' ? 'PAYLOAD_TOO_LARGE' : 'INVALID_UPLOAD')
      : error.code || (status === 500 ? 'INTERNAL_ERROR' : 'INVALID_INPUT');
    if (status === 500) {
      console.error(JSON.stringify({ level: 'error', service: name, requestId: res.locals.requestId, message: error.message }));
    }
    res.status(status).json({
      error: status === 500 ? 'Document processing failed.' : error.message,
      code,
      requestId: res.locals.requestId
    });
  });

  const server = app.listen(Number(port), process.env.BIND_HOST || '127.0.0.1', error => {
    if (error) throw error;
    console.log(name + ' listening on ' + port);
  });

  function maybeFinishShutdown() {
    if (shuttingDown && busy === 0) {
      Promise.allSettled([...activeCleanups]).finally(() => {
        server.close(() => process.exit(0));
      });
    }
  }

  function shutdown() {
    if (shuttingDown) return;
    shuttingDown = true;
    server.close(() => {
      if (busy === 0) Promise.allSettled([...activeCleanups]).finally(() => process.exit(0));
    });
    setTimeout(() => process.exit(0), 15000).unref();
  }

  process.once('SIGTERM', shutdown);
  process.once('SIGINT', shutdown);
  return server;
}
