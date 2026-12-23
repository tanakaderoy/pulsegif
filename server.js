'use strict';

const crypto = require('node:crypto');
const fs = require('node:fs');
const net = require('node:net');
const path = require('node:path');
const express = require('express');
const cors = require('cors');
const { parseTweetInput } = require('./src/url-parser');
const {
  AppError,
  appError,
  assertSafeTwimgUrl,
  proxyTwimgStream,
} = require('./src/ssrf');
const { resolveTweetMedia } = require('./src/resolver');
const {
  buildDownloadFilename,
  cleanupOrphanTempFiles,
  createConverterPool,
  inferMediaType,
} = require('./src/converter');

const PUBLIC_DIR = path.resolve(__dirname, 'public');
const MAX_RATE_KEYS = 10_000;
const RATE_WINDOW_MS = 60_000;

const MIME_TYPES = Object.freeze({
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.wasm': 'application/wasm',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.ttf': 'font/ttf',
  '.otf': 'font/otf',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8',
  '.map': 'application/json; charset=utf-8',
  '.apk': 'application/vnd.android.package-archive',
});

const NO_CACHE_FILES = new Set([
  'index.html',
  'flutter_service_worker.js',
  'flutter_bootstrap.js',
  'flutter.js',
  'main.dart.js',
  'version.json',
  'manifest.json',
]);

function extractClientIp(req, { trustProxy = Boolean(process.env.K_SERVICE) } = {}) {
  if (trustProxy) {
    const xff = req.headers['x-forwarded-for'];
    if (typeof xff === 'string' && xff.trim()) {
      const parts = xff.split(',');
      for (let i = parts.length - 1; i >= 0; i -= 1) {
        const candidate = parts[i].trim();
        if (net.isIP(candidate) !== 0) {
          return candidate;
        }
      }
    }
  }
  const remote = req.socket?.remoteAddress || 'unknown';
  return remote;
}

function createRateLimiter({ maxRequests, windowMs = RATE_WINDOW_MS, maxKeys = MAX_RATE_KEYS }) {
  const buckets = new Map();

  function prune(now) {
    const cutoff = now - windowMs;
    for (const [key, timestamps] of buckets) {
      const kept = timestamps.filter((t) => t > cutoff);
      if (kept.length === 0) {
        buckets.delete(key);
      } else {
        buckets.set(key, kept);
      }
    }
  }

  const timer = setInterval(() => prune(Date.now()), windowMs);
  if (typeof timer.unref === 'function') {
    timer.unref();
  }

  return function checkLimit(ip) {
    const now = Date.now();
    const cutoff = now - windowMs;

    if (!buckets.has(ip) && buckets.size >= maxKeys) {
      prune(now);
      if (buckets.size >= maxKeys) {
        const oldestKey = buckets.keys().next().value;
        if (oldestKey !== undefined) {
          buckets.delete(oldestKey);
        }
      }
    }

    const existing = buckets.get(ip) || [];
    const recent = existing.filter((t) => t > cutoff);
    if (recent.length >= maxRequests) {
      // Refresh LRU insertion order
      buckets.delete(ip);
      buckets.set(ip, recent);
      const retryAfterSec = Math.max(1, Math.ceil((recent[0] + windowMs - now) / 1000));
      return { allowed: false, retryAfter: retryAfterSec };
    }

    recent.push(now);
    buckets.delete(ip);
    buckets.set(ip, recent);
    return { allowed: true, retryAfter: 0 };
  };
}

function sendError(res, err) {
  const resolved = err instanceof AppError ? err : appError(500, 'INTERNAL_ERROR');
  if (resolved.retryAfter) {
    res.setHeader('Retry-After', String(resolved.retryAfter));
  }
  res.setHeader('Cache-Control', 'no-store');
  res.status(resolved.status).json({
    error: {
      code: resolved.code,
      message: resolved.message,
      detail: null,
    },
  });
}

function parseNonNegativeInt(raw, fallback = 0) {
  if (raw === undefined || raw === null || raw === '') return fallback;
  const num = Number(raw);
  if (!Number.isInteger(num) || num < 0 || num > 99) {
    throw appError(400, 'INVALID_PARAMETER');
  }
  return num;
}

function parsePositiveInt(raw, fallback = 1) {
  if (raw === undefined || raw === null || raw === '') return fallback;
  const num = Number(raw);
  if (!Number.isInteger(num) || num < 1 || num > 100) {
    throw appError(400, 'INVALID_PARAMETER');
  }
  return num;
}

function parseQuality(raw) {
  if (raw === undefined || raw === null || raw === '') return 'original';
  if (raw === 'original' || raw === 'compact') return raw;
  throw appError(400, 'INVALID_PARAMETER');
}

function parseExplicitMediaType(raw) {
  if (raw === undefined || raw === null || raw === '') return undefined;
  if (raw === 'gif' || raw === 'video') return raw;
  throw appError(400, 'INVALID_PARAMETER');
}

function streamConvertedGif(req, res, converter, params) {
  // Validate synchronously BEFORE attaching client close listener
  const safeUrl = assertSafeTwimgUrl(params.mp4Url).toString();
  const quality = parseQuality(params.quality);
  const index = parseNonNegativeInt(params.index, 0);
  const total = parsePositiveInt(params.total, 1);
  const explicitType = parseExplicitMediaType(params.type);
  const resolvedType = inferMediaType(safeUrl, explicitType);
  const filename = buildDownloadFilename({
    authorHandle: params.authorHandle,
    tweetId: params.tweetId,
    index,
    total,
    quality,
    format: 'gif',
  });

  const controller = new AbortController();
  const onClose = () => {
    if (!res.writableEnded) {
      controller.abort();
    }
  };
  res.on('close', onClose);

  return converter
    .convertRemoteMp4ToGif({
      mp4Url: safeUrl,
      quality,
      type: resolvedType,
      signal: controller.signal,
    })
    .then((result) => {
      if (controller.signal.aborted || res.destroyed || res.headersSent) {
        return result.cleanup();
      }

      let cleanupStarted = false;
      const runCleanup = () => {
        if (cleanupStarted) return;
        cleanupStarted = true;
        result.cleanup();
      };

      res.status(200);
      res.setHeader('Content-Type', 'image/gif');
      res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
      res.setHeader('Content-Length', String(result.bytes));
      res.setHeader('X-Gif-Bytes', String(result.bytes));
      res.setHeader('X-Gif-Width', String(result.width));
      res.setHeader('X-Gif-Height', String(result.height));
      res.setHeader('Cache-Control', 'no-store');

      const stream = fs.createReadStream(result.outPath);
      stream.on('error', () => {
        runCleanup();
        if (!res.destroyed) res.destroy();
      });
      res.once('finish', runCleanup);
      res.once('close', () => {
        stream.destroy();
        runCleanup();
      });
      stream.pipe(res);
      return undefined;
    })
    .finally(() => {
      res.removeListener('close', onClose);
    });
}

function createApp({
  converter = createConverterPool(),
  resolveFn = resolveTweetMedia,
  proxyMp4Fn = proxyTwimgStream,
  publicDir = PUBLIC_DIR,
  resolveRateLimit = 30,
  convertRateLimit = 12,
  trustProxy = Boolean(process.env.K_SERVICE),
} = {}) {
  const app = express();
  app.disable('x-powered-by');

  const checkResolveLimit = createRateLimiter({ maxRequests: resolveRateLimit });
  const checkConvertLimit = createRateLimiter({ maxRequests: convertRateLimit });

  // Baseline security headers on all responses
  app.use((req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('X-Frame-Options', 'DENY');
    next();
  });

  // CORS for public stateless /api/* routes
  const apiCors = cors({
    origin: '*',
    methods: ['GET', 'POST', 'OPTIONS'],
    allowedHeaders: ['Content-Type'],
    exposedHeaders: ['Content-Disposition', 'X-Gif-Bytes', 'X-Gif-Width', 'X-Gif-Height'],
    maxAge: 86400,
    optionsSuccessStatus: 204,
  });
  app.use('/api', apiCors);
  app.options('/api/*', apiCors);

  // Strict 16 KiB JSON body cap on API routes
  app.use('/api', express.json({ limit: '16kb' }));

  app.use('/api', (err, _req, res, next) => {
    if (!err) {
      next();
      return;
    }
    if (err.type === 'entity.too.large') {
      sendError(res, appError(413, 'PAYLOAD_TOO_LARGE'));
      return;
    }
    if (err instanceof SyntaxError && err.status === 400) {
      sendError(res, appError(400, 'INVALID_PARAMETER'));
      return;
    }
    sendError(res, err);
  });

  // Cache-Control no-store on all API routes
  app.use('/api', (_req, res, next) => {
    res.setHeader('Cache-Control', 'no-store');
    next();
  });

  app.get('/api/health', async (_req, res) => {
    const ffmpegOk = await converter.isFfmpegAvailable();
    if (ffmpegOk) {
      res.status(200).json({ status: 'ok', ffmpeg: true });
      return;
    }
    res.status(503).json({ status: 'degraded', ffmpeg: false });
  });

  app.post('/api/resolve', async (req, res) => {
    const limit = checkResolveLimit(extractClientIp(req, { trustProxy }));
    if (!limit.allowed) {
      sendError(res, appError(429, 'RATE_LIMITED', { retryAfter: limit.retryAfter }));
      return;
    }

    try {
      const parsed = parseTweetInput(req.body?.input);
      if (!parsed.ok) {
        throw appError(400, parsed.code);
      }
      const payload = await resolveFn(parsed.tweetId);
      res.status(200).json(payload);
    } catch (err) {
      sendError(res, err);
    }
  });

  app.post('/api/convert', async (req, res) => {
    const limit = checkConvertLimit(extractClientIp(req, { trustProxy }));
    if (!limit.allowed) {
      sendError(res, appError(429, 'RATE_LIMITED', { retryAfter: limit.retryAfter }));
      return;
    }

    try {
      await streamConvertedGif(req, res, converter, {
        mp4Url: req.body?.mp4Url,
        quality: req.body?.quality,
        index: req.body?.index,
        total: req.body?.total,
        type: req.body?.type,
        authorHandle: req.body?.authorHandle,
        tweetId: req.body?.tweetId,
      });
    } catch (err) {
      if (!res.headersSent) {
        sendError(res, err);
      } else if (!res.destroyed) {
        res.destroy();
      }
    }
  });

  app.get('/api/download', async (req, res) => {
    const limit = checkConvertLimit(extractClientIp(req, { trustProxy }));
    if (!limit.allowed) {
      sendError(res, appError(429, 'RATE_LIMITED', { retryAfter: limit.retryAfter }));
      return;
    }

    try {
      const format = req.query.format === undefined || req.query.format === ''
        ? 'gif'
        : String(req.query.format).toLowerCase();
      if (format !== 'gif' && format !== 'mp4') {
        throw appError(400, 'INVALID_PARAMETER');
      }

      const rawUrl = typeof req.query.url === 'string' ? req.query.url : '';
      const safeUrl = assertSafeTwimgUrl(rawUrl).toString();
      const index = parseNonNegativeInt(req.query.index, 0);
      const total = parsePositiveInt(req.query.total, 1);

      if (format === 'mp4') {
        const filename = buildDownloadFilename({
          authorHandle: typeof req.query.authorHandle === 'string' ? req.query.authorHandle : undefined,
          tweetId: typeof req.query.tweetId === 'string' ? req.query.tweetId : undefined,
          index,
          total,
          format: 'mp4',
        });
        const controller = new AbortController();
        const onClose = () => {
          if (!res.writableEnded) controller.abort();
        };
        res.on('close', onClose);
        try {
          await proxyMp4Fn(safeUrl, res, { filename, signal: controller.signal });
        } finally {
          res.removeListener('close', onClose);
        }
        return;
      }

      await streamConvertedGif(req, res, converter, {
        mp4Url: safeUrl,
        quality: typeof req.query.quality === 'string' ? req.query.quality : undefined,
        index,
        total,
        type: typeof req.query.type === 'string' ? req.query.type : undefined,
        authorHandle: typeof req.query.authorHandle === 'string' ? req.query.authorHandle : undefined,
        tweetId: typeof req.query.tweetId === 'string' ? req.query.tweetId : undefined,
      });
    } catch (err) {
      if (!res.headersSent) {
        sendError(res, err);
      } else if (!res.destroyed) {
        res.destroy();
      }
    }
  });

  // Unknown API endpoints (including bare /api) return structured 404 JSON
  app.all(['/api', '/api/*'], (_req, res) => {
    sendError(res, appError(404, 'NOT_FOUND'));
  });

  // Direct HTTPS Android APK download route
  const handleApkDownload = async (req, res) => {
    const apkPath = path.resolve(publicDir, 'downloads', 'pulsegif.apk');
    try {
      const stat = await fs.promises.stat(apkPath);
      if (!stat.isFile()) {
        sendError(res, appError(404, 'NOT_FOUND'));
        return;
      }
      res.status(200);
      res.setHeader('Content-Type', 'application/vnd.android.package-archive');
      res.setHeader('Content-Disposition', 'attachment; filename="pulsegif.apk"');
      res.setHeader('Content-Length', String(stat.size));
      res.setHeader('Cache-Control', 'no-cache');
      if (req.method === 'HEAD') {
        res.end();
        return;
      }
      const stream = fs.createReadStream(apkPath);
      stream.on('error', () => {
        if (!res.headersSent) sendError(res, appError(404, 'NOT_FOUND'));
        else res.destroy();
      });
      stream.pipe(res);
    } catch {
      sendError(res, appError(404, 'NOT_FOUND'));
    }
  };
  app.get('/download/pulsegif.apk', handleApkDownload);
  app.head('/download/pulsegif.apk', handleApkDownload);

  // Safe static serving of built Flutter Web bundle with SPA fallback
  const resolvedPublic = path.resolve(publicDir);
  let bundleHash = '';
  try {
    const mainJsPath = path.join(resolvedPublic, 'main.dart.js');
    if (fs.existsSync(mainJsPath)) {
      bundleHash = crypto
        .createHash('sha256')
        .update(fs.readFileSync(mainJsPath))
        .digest('hex')
        .slice(0, 10);
    }
  } catch {
    bundleHash = '';
  }

  app.use(async (req, res, next) => {
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      next();
      return;
    }

    const rawPath = req.path || '/';
    if (rawPath.includes('\0') || rawPath.includes('%00')) {
      res.status(400).send('Bad request');
      return;
    }

    let decodedPath;
    try {
      decodedPath = decodeURIComponent(rawPath);
    } catch {
      res.status(400).send('Bad request');
      return;
    }

    if (decodedPath.includes('\0')) {
      res.status(400).send('Bad request');
      return;
    }

    const relativePath = decodedPath === '/' ? 'index.html' : decodedPath.replace(/^\/+/, '');
    const targetPath = path.resolve(publicDir, relativePath);

    if (targetPath !== resolvedPublic && !targetPath.startsWith(`${resolvedPublic}${path.sep}`)) {
      res.status(403).send('Forbidden');
      return;
    }

    const sendFileSafely = async (filePath) => {
      const ext = path.extname(filePath).toLowerCase();
      const base = path.basename(filePath).toLowerCase();
      res.setHeader('Content-Type', MIME_TYPES[ext] || 'application/octet-stream');
      if (NO_CACHE_FILES.has(base)) {
        res.setHeader('Cache-Control', 'no-cache');
      } else {
        res.setHeader('Cache-Control', 'public, max-age=86400');
      }

      if (bundleHash && (base === 'index.html' || base === 'flutter_bootstrap.js')) {
        let htmlOrJs = await fs.promises.readFile(filePath, 'utf8');
        if (base === 'index.html') {
          htmlOrJs = htmlOrJs.replace(
            /src="flutter_bootstrap\.js"/g,
            `src="flutter_bootstrap.js?v=${bundleHash}"`,
          );
        } else {
          htmlOrJs = htmlOrJs.replace(
            /"mainJsPath":"main\.dart\.js"/g,
            `"mainJsPath":"main.dart.js?v=${bundleHash}"`,
          );
        }
        const buf = Buffer.from(htmlOrJs, 'utf8');
        res.setHeader('Content-Length', String(buf.length));
        if (req.method === 'HEAD') {
          res.status(200).end();
          return;
        }
        res.status(200).end(buf);
        return;
      }

      if (req.method === 'HEAD') {
        const stat = await fs.promises.stat(filePath);
        res.setHeader('Content-Length', String(stat.size));
        res.status(200).end();
        return;
      }
      res.status(200);
      const stream = fs.createReadStream(filePath);
      stream.on('error', () => {
        if (!res.headersSent) res.status(404).end();
        else res.destroy();
      });
      stream.pipe(res);
    };

    try {
      const stat = await fs.promises.stat(targetPath);
      if (stat.isFile()) {
        await sendFileSafely(targetPath);
        return;
      }
    } catch {
      // Fall through to SPA fallback check
    }

    const hasExtension = path.extname(decodedPath) !== '';
    if (!hasExtension) {
      const indexFile = path.join(resolvedPublic, 'index.html');
      try {
        const stat = await fs.promises.stat(indexFile);
        if (stat.isFile()) {
          await sendFileSafely(indexFile);
          return;
        }
      } catch {
        // index.html not yet built
      }
    }

    res.status(404).type('text/plain').send('Not found');
  });

  return { app, converter };
}

function startServer() {
  const PORT = Number(process.env.PORT) || 8080;
  const HOST = process.env.K_SERVICE ? '0.0.0.0' : '127.0.0.1';
  const { app, converter } = createApp();

  cleanupOrphanTempFiles().catch(() => {});

  const server = app.listen(PORT, HOST, () => {
    console.log(`PulseGIF listening on http://localhost:${PORT}`);
  });

  server.headersTimeout = 15_000;
  server.requestTimeout = 80_000;
  server.keepAliveTimeout = 65_000;

  let shuttingDown = false;
  const shutdown = (signal) => {
    if (shuttingDown) return;
    shuttingDown = true;
    console.log(`Received ${signal}, shutting down cleanly...`);
    converter.killAllActive();
    server.close(() => {
      cleanupOrphanTempFiles().finally(() => process.exit(0));
    });
    const forceTimer = setTimeout(() => {
      cleanupOrphanTempFiles().finally(() => process.exit(0));
    }, 5000);
    if (typeof forceTimer.unref === 'function') forceTimer.unref();
  };

  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));

  return server;
}

if (require.main === module) {
  startServer();
}

module.exports = {
  createApp,
  createRateLimiter,
  extractClientIp,
};
