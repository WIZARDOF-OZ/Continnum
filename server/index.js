import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';

import providersRouter from './routes/providers.js';
import synthesizeRouter from './routes/synthesize.js';
import chatRouter from './routes/chat.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

const app = express();
const PORT = process.env.PORT ?? 3000;
const HOST = process.env.HOST || '127.0.0.1';
const IS_PROD =
  process.env.NODE_ENV === 'production' || process.argv.includes('--prod');

const ALLOWED_ORIGINS = new Set([
  'http://localhost:3000',
  'http://127.0.0.1:3000',
  'http://localhost:5173',
  'http://127.0.0.1:5173',
  `http://localhost:${PORT}`,
  `http://127.0.0.1:${PORT}`,
  ...(process.env.CORS_ORIGINS || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean),
]);

function isSameHostOrigin(origin, hostHeader) {
  if (!origin || !hostHeader) return false;
  try {
    return new URL(origin).host === hostHeader;
  } catch {
    return false;
  }
}

const RATE_LIMIT_WINDOW_MS = 60_000;
const RATE_LIMIT_MAX = 60;
const rateLimitStore = new Map();

// ── global middleware ────────────────────────────────────────
app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'no-referrer');
  next();
});
app.use(
  cors((req, callback) => {
    const origin = req.header('Origin');
    if (
      !origin ||
      ALLOWED_ORIGINS.has(origin) ||
      isSameHostOrigin(origin, req.header('Host'))
    ) {
      return callback(null, { origin: true });
    }
    return callback(
      Object.assign(new Error('Not allowed by CORS'), { status: 403 }),
    );
  }),
);
app.use(express.json({ limit: '2mb' }));

app.use('/api', (req, res, next) => {
  const now = Date.now();
  const ip = req.ip || req.socket?.remoteAddress || 'unknown';
  let entry = rateLimitStore.get(ip);
  if (!entry || now >= entry.resetAt) {
    entry = { count: 0, resetAt: now + RATE_LIMIT_WINDOW_MS };
    rateLimitStore.set(ip, entry);
  }
  entry.count += 1;

  if (rateLimitStore.size > 10_000) {
    for (const [key, val] of rateLimitStore) {
      if (now >= val.resetAt) rateLimitStore.delete(key);
    }
  }

  if (entry.count > RATE_LIMIT_MAX) {
    const retryAfter = Math.max(1, Math.ceil((entry.resetAt - now) / 1000));
    res.setHeader('Retry-After', String(retryAfter));
    return res.status(429).json({ error: 'Too many requests' });
  }
  next();
});

// ── API routes ───────────────────────────────────────────────
app.use(providersRouter);
app.use(synthesizeRouter);
app.use(chatRouter);
app.use('/api', (_req, res) => res.status(404).json({ error: 'Not found' }));

// ── frontend serving ─────────────────────────────────────────
async function configureFrontend() {
  if (IS_PROD) {
    // Serve pre-built Vite output
    const distPath = resolve(__dirname, '..', 'dist');
    app.use(express.static(distPath));

    // SPA fallback — let the client router handle unknown paths
    app.get('*', (_req, res) => {
      res.sendFile(resolve(distPath, 'index.html'));
    });
  } else {
    // Dev mode: attach Vite dev server as middleware
    try {
      const { createServer: createViteServer } = await import('vite');
      const vite = await createViteServer({
        server: { middlewareMode: true },
        appType: 'spa',
      });
      app.use(vite.middlewares);
    } catch (err) {
      console.warn(
        '[dev] Could not start Vite dev server — frontend will not be served.',
        err.message,
      );
    }
  }
}

// ── error-handling middleware ─────────────────────────────────
// eslint-disable-next-line no-unused-vars
app.use((err, _req, res, _next) => {
  console.error('[server] Unhandled error:', err);
  const rawStatus = Number.isInteger(err?.status) ? err.status : 500;
  const status = rawStatus >= 400 && rawStatus <= 599 ? rawStatus : 500;
  const message =
    status >= 500 ? 'Internal server error' : err?.message || 'Request error';
  res.status(status).json({
    error: message,
  });
});

// ── start ────────────────────────────────────────────────────
configureFrontend()
  .then(() => {
    app.listen(PORT, HOST, () => {
      console.log(
        `✓ Continuum server listening on http://${HOST}:${PORT} [${IS_PROD ? 'production' : 'development'}]`,
      );
    });
  })
  .catch((err) => {
    console.error('Failed to start server:', err);
    process.exit(1);
  });
