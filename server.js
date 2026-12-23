'use strict';

const crypto = require('node:crypto');
const fs = require('node:fs');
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
const {
  ALLOW_HEADER_VALUE,
  ALLOWED_METHODS,
  CONTENT_SECURITY_POLICY,
  DEFAULT_BAN_DURATIONS_MS,
  DEFAULT_MAX_RATE_KEYS,
  DEFAULT_MAX_URL_LENGTH,
  DEFAULT_STRIKE_THRESHOLD,
  DEFAULT_STRIKE_WINDOW_MS,
  HSTS_HEADER_VALUE,
  PERMISSIONS_POLICY,
  applyRateLimitHeaders,
  createAbuseTracker,
  createConcurrencyGuard,
  createMultiTierRateLimiter,
  createOriginPolicy,
  createRateLimiter,
  extractClientIp,
  isJsonContentType,
  isScannerProbe,
  normalizeClientKey,
} = require('./src/security');

const PUBLIC_DIR = path.resolve(__dirname, 'public');
const RATE_WINDOW_MS = 60_000;
const SUSTAINED_WINDOW_MS = 60 * 60_000;
const APK_WINDOW_MS = 15 * 60_000;
const PATH_TRAVERSAL_RE = /(?:^|[/\\])\.\.(?:[/\\]|$)/;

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

function sendError(res, err, { abuseTracker, clientKey } = {}) {
  const resolved = err instanceof AppError ? err : appError(500, 'INTERNAL_ERROR');
  if (abuseTracker && clientKey && resolved.code === 'INVALID_MEDIA_URL') {
    abuseTracker.recordStrike(clientKey, 'ssrf_probe');
  }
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

function parseConvertParams(params) {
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
  return { safeUrl, quality, resolvedType, filename };
}

function streamConvertedGif(req, res, converter, validated, { onDone } = {}) {
  let doneCalled = false;
  const finishSlot = () => {
    if (doneCalled) return;
    doneCalled = true;
    if (typeof onDone === 'function') {
      onDone();
    }
  };

  const controller = new AbortController();
  const onClose = () => {
    if (!res.writableEnded) {
      controller.abort();
    }
  };
  res.on('close', onClose);

  return converter
    .convertRemoteMp4ToGif({
      mp4Url: validated.safeUrl,
      quality: validated.quality,
      type: validated.resolvedType,
      signal: controller.signal,
    })
    .then((result) => {
      if (controller.signal.aborted || res.destroyed || res.headersSent) {
        finishSlot();
        return result.cleanup();
      }

      let cleanupStarted = false;
      const runCleanup = () => {
        if (cleanupStarted) return;
        cleanupStarted = true;
        finishSlot();
        result.cleanup();
      };

      res.status(200);
      res.setHeader('Content-Type', 'image/gif');
      res.setHeader('Content-Disposition', `attachment; filename="${validated.filename}"`);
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
    .catch((err) => {
      finishSlot();
      throw err;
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
  resolveRateLimit = 20,
  resolveSustainedRateLimit = 90,
  resolveGlobalRateLimit = 120,
  convertRateLimit = 6,
  convertSustainedRateLimit = 30,
  convertGlobalRateLimit = 30,
  convertMaxConcurrentPerIp = 2,
  mp4ProxyGlobalMaxConcurrent = 4,
  mp4ProxyPerIpMaxConcurrent = 2,
  apkRateLimit = 4,
  apkGlobalRateLimit = 20,
  apkWindowMs = APK_WINDOW_MS,
  apkMaxConcurrent = 3,
  healthRateLimit = 60,
  healthGlobalRateLimit = 300,
  notFoundRateLimit = 120,
  rateWindowMs = RATE_WINDOW_MS,
  sustainedWindowMs = SUSTAINED_WINDOW_MS,
  rateLimitMaxKeys = DEFAULT_MAX_RATE_KEYS,
  maxUrlLength = DEFAULT_MAX_URL_LENGTH,
  strikeThreshold = DEFAULT_STRIKE_THRESHOLD,
  strikeWindowMs = DEFAULT_STRIKE_WINDOW_MS,
  banDurationsMs = DEFAULT_BAN_DURATIONS_MS,
  allowedOrigins,
  allowLocalhostOrigins = !process.env.K_SERVICE,
  trustProxy = Boolean(process.env.K_SERVICE),
  nowFn = () => Date.now(),
} = {}) {
  const app = express();
  app.disable('x-powered-by');

  const originPolicy = createOriginPolicy({
    allowedOrigins,
    allowLocalhostOrigins,
  });

  const abuseTracker = createAbuseTracker({
    maxKeys: rateLimitMaxKeys,
    strikeThreshold,
    strikeWindowMs,
    banDurationsMs,
    nowFn,
  });

  const checkResolveLimit = createMultiTierRateLimiter([
    {
      name: 'resolve_ip_burst',
      scope: 'ip',
      limiter: createRateLimiter({
        maxRequests: resolveRateLimit,
        windowMs: rateWindowMs,
        maxKeys: rateLimitMaxKeys,
        nowFn,
      }),
    },
    {
      name: 'resolve_ip_sustained',
      scope: 'ip',
      limiter: createRateLimiter({
        maxRequests: resolveSustainedRateLimit,
        windowMs: sustainedWindowMs,
        maxKeys: rateLimitMaxKeys,
        nowFn,
      }),
    },
    {
      name: 'resolve_global',
      scope: 'global',
      limiter: createRateLimiter({
        maxRequests: resolveGlobalRateLimit,
        windowMs: rateWindowMs,
        maxKeys: 4,
        nowFn,
      }),
    },
  ]);

  const checkConvertLimit = createMultiTierRateLimiter([
    {
      name: 'convert_ip_burst',
      scope: 'ip',
      limiter: createRateLimiter({
        maxRequests: convertRateLimit,
        windowMs: rateWindowMs,
        maxKeys: rateLimitMaxKeys,
        nowFn,
      }),
    },
    {
      name: 'convert_ip_sustained',
      scope: 'ip',
      limiter: createRateLimiter({
        maxRequests: convertSustainedRateLimit,
        windowMs: sustainedWindowMs,
        maxKeys: rateLimitMaxKeys,
        nowFn,
      }),
    },
    {
      name: 'convert_global',
      scope: 'global',
      limiter: createRateLimiter({
        maxRequests: convertGlobalRateLimit,
        windowMs: rateWindowMs,
        maxKeys: 4,
        nowFn,
      }),
    },
  ]);

  const checkApkLimit = createMultiTierRateLimiter([
    {
      name: 'apk_ip',
      scope: 'ip',
      limiter: createRateLimiter({
        maxRequests: apkRateLimit,
        windowMs: apkWindowMs,
        maxKeys: rateLimitMaxKeys,
        nowFn,
      }),
    },
    {
      name: 'apk_global',
      scope: 'global',
      limiter: createRateLimiter({
        maxRequests: apkGlobalRateLimit,
        windowMs: apkWindowMs,
        maxKeys: 4,
        nowFn,
      }),
    },
  ]);

  const checkHealthLimit = createMultiTierRateLimiter([
    {
      name: 'health_ip',
      scope: 'ip',
      limiter: createRateLimiter({
        maxRequests: healthRateLimit,
        windowMs: rateWindowMs,
        maxKeys: rateLimitMaxKeys,
        nowFn,
      }),
    },
    {
      name: 'health_global',
      scope: 'global',
      limiter: createRateLimiter({
        maxRequests: healthGlobalRateLimit,
        windowMs: rateWindowMs,
        maxKeys: 4,
        nowFn,
      }),
    },
  ]);

  const checkNotFoundLimit = createRateLimiter({
    maxRequests: notFoundRateLimit,
    windowMs: rateWindowMs,
    maxKeys: rateLimitMaxKeys,
    nowFn,
  });

  const convertIpGuard = createConcurrencyGuard({
    maxPerIp: convertMaxConcurrentPerIp,
    maxGlobal: 0,
    maxKeys: rateLimitMaxKeys,
  });

  const mp4ProxyGuard = createConcurrencyGuard({
    maxPerIp: mp4ProxyPerIpMaxConcurrent,
    maxGlobal: mp4ProxyGlobalMaxConcurrent,
    maxKeys: rateLimitMaxKeys,
  });

  const apkGlobalGuard = createConcurrencyGuard({
    maxPerIp: 0,
    maxGlobal: apkMaxConcurrent,
    maxKeys: 4,
  });

  const enforceMultiLimit = (limiter, req, res) => {
    const result = limiter(req.clientKey);
    applyRateLimitHeaders(res, result);
    if (!result.allowed) {
      abuseTracker.recordStrike(req.clientKey, 'rate_limited');
      sendError(res, appError(429, 'RATE_LIMITED', { retryAfter: result.retryAfter }));
      return false;
    }
    return true;
  };

  const enforceNotFoundLimit = (req, res) => {
    const result = checkNotFoundLimit(req.clientKey);
    applyRateLimitHeaders(res, result);
    if (!result.allowed) {
      abuseTracker.recordStrike(req.clientKey, 'rate_limited');
      sendError(res, appError(429, 'RATE_LIMITED', { retryAfter: result.retryAfter }));
      return false;
    }
    return true;
  };

  // Top-of-pipeline: security headers, client IP normalization, temporary bans,
  // URL length cap, HTTP method allowlist, and early traversal/scanner probe checks.
  app.use((req, res, next) => {
    const rawUrl = req.originalUrl || req.url || '/';
    const rawPathname = rawUrl.split('?')[0];
    const isApkRoute = rawPathname === '/download/pulsegif.apk';
    const isApiRoute = rawPathname === '/api' || rawPathname.startsWith('/api/');

    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Permissions-Policy', PERMISSIONS_POLICY);
    res.setHeader('Cross-Origin-Resource-Policy', isApkRoute ? 'cross-origin' : 'same-origin');
    if (trustProxy) {
      res.setHeader('Strict-Transport-Security', HSTS_HEADER_VALUE);
    }

    const clientKey = normalizeClientKey(extractClientIp(req, { trustProxy }));
    req.clientKey = clientKey;

    const ban = abuseTracker.checkBan(clientKey);
    if (ban.banned) {
      sendError(res, appError(429, 'RATE_LIMITED', { retryAfter: ban.retryAfter }));
      return;
    }

    if (rawUrl.length > maxUrlLength) {
      sendError(res, appError(414, 'URI_TOO_LONG'));
      return;
    }

    if (!ALLOWED_METHODS.includes(req.method)) {
      res.setHeader('Allow', ALLOW_HEADER_VALUE);
      sendError(res, appError(405, 'METHOD_NOT_ALLOWED'));
      return;
    }

    if (rawPathname.includes('\0') || /%00/i.test(rawPathname)) {
      abuseTracker.recordStrike(clientKey, 'null_byte_probe');
      res.status(400).type('text/plain').send('Bad request');
      return;
    }

    let decodedPathname;
    try {
      decodedPathname = decodeURIComponent(rawPathname);
    } catch {
      abuseTracker.recordStrike(clientKey, 'malformed_path_probe');
      res.status(400).type('text/plain').send('Bad request');
      return;
    }

    if (decodedPathname.includes('\0')) {
      abuseTracker.recordStrike(clientKey, 'null_byte_probe');
      res.status(400).type('text/plain').send('Bad request');
      return;
    }

    if (PATH_TRAVERSAL_RE.test(decodedPathname)) {
      abuseTracker.recordStrike(clientKey, 'path_traversal_probe');
      res.status(403).type('text/plain').send('Forbidden');
      return;
    }

    if (isScannerProbe(rawPathname) || isScannerProbe(decodedPathname)) {
      abuseTracker.recordStrike(clientKey, 'scanner_probe');
      if (isApiRoute) {
        sendError(res, appError(404, 'NOT_FOUND'));
      } else {
        res.status(404).type('text/plain').send('Not found');
      }
      return;
    }

    next();
  });

  // Cache-Control no-store on all API routes
  app.use('/api', (_req, res, next) => {
    res.setHeader('Cache-Control', 'no-store');
    next();
  });

  // Origin allowlist & cross-site fetch protection on /api/*
  app.use('/api', (req, res, next) => {
    const origin = req.headers.origin;
    if (origin !== undefined && !originPolicy.isOriginAllowed(origin)) {
      sendError(res, appError(403, 'FORBIDDEN'));
      return;
    }
    const fetchSite =
      typeof req.headers['sec-fetch-site'] === 'string'
        ? req.headers['sec-fetch-site'].trim().toLowerCase()
        : '';
    if (fetchSite === 'cross-site' && !(origin && originPolicy.isOriginAllowed(origin))) {
      sendError(res, appError(403, 'FORBIDDEN'));
      return;
    }
    next();
  });

  // Allowlisted CORS for /api/* routes (no wildcard '*')
  const apiCors = cors({
    origin: (origin, callback) => {
      callback(null, originPolicy.isOriginAllowed(origin));
    },
    methods: ALLOWED_METHODS,
    allowedHeaders: ['Content-Type'],
    exposedHeaders: [
      'Content-Disposition',
      'X-Gif-Bytes',
      'X-Gif-Width',
      'X-Gif-Height',
      'RateLimit-Limit',
      'RateLimit-Remaining',
      'RateLimit-Reset',
      'Retry-After',
    ],
    maxAge: 86400,
    optionsSuccessStatus: 204,
    credentials: false,
  });
  app.use('/api', apiCors);
  app.options('/api/*', apiCors);

  // Enforce application/json on POST /api/resolve and POST /api/convert (blocks HTML <form> CSRF)
  app.use(['/api/resolve', '/api/convert'], (req, res, next) => {
    if (req.method === 'POST' && !isJsonContentType(req.headers['content-type'])) {
      sendError(res, appError(415, 'UNSUPPORTED_MEDIA_TYPE'));
      return;
    }
    next();
  });

  // Strict 16 KiB JSON body cap on API routes
  app.use('/api', express.json({ limit: '16kb' }));

  app.use('/api', (err, req, res, next) => {
    if (!err) {
      next();
      return;
    }
    if (err.type === 'entity.too.large') {
      abuseTracker.recordStrike(req.clientKey, 'payload_too_large');
      sendError(res, appError(413, 'PAYLOAD_TOO_LARGE'));
      return;
    }
    if (err instanceof SyntaxError && err.status === 400) {
      sendError(res, appError(400, 'INVALID_PARAMETER'));
      return;
    }
    sendError(res, err, { abuseTracker, clientKey: req.clientKey });
  });

  app.get('/api/health', async (req, res) => {
    if (!enforceMultiLimit(checkHealthLimit, req, res)) {
      return;
    }
    const ffmpegOk = await converter.isFfmpegAvailable();
    if (ffmpegOk) {
      res.status(200).json({ status: 'ok', ffmpeg: true });
      return;
    }
    res.status(503).json({ status: 'degraded', ffmpeg: false });
  });

  app.post('/api/resolve', async (req, res) => {
    if (!enforceMultiLimit(checkResolveLimit, req, res)) {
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
      sendError(res, err, { abuseTracker, clientKey: req.clientKey });
    }
  });

  app.post('/api/convert', async (req, res) => {
    if (!enforceMultiLimit(checkConvertLimit, req, res)) {
      return;
    }

    let validated;
    try {
      validated = parseConvertParams({
        mp4Url: req.body?.mp4Url,
        quality: req.body?.quality,
        index: req.body?.index,
        total: req.body?.total,
        type: req.body?.type,
        authorHandle: req.body?.authorHandle,
        tweetId: req.body?.tweetId,
      });
    } catch (err) {
      sendError(res, err, { abuseTracker, clientKey: req.clientKey });
      return;
    }

    const slot = convertIpGuard.acquire(req.clientKey);
    if (!slot.ok) {
      sendError(res, appError(503, 'SERVER_BUSY', { retryAfter: slot.retryAfter }));
      return;
    }

    try {
      await streamConvertedGif(req, res, converter, validated, { onDone: slot.release });
    } catch (err) {
      slot.release();
      if (!res.headersSent) {
        sendError(res, err, { abuseTracker, clientKey: req.clientKey });
      } else if (!res.destroyed) {
        res.destroy();
      }
    }
  });

  app.get('/api/download', async (req, res) => {
    if (!enforceMultiLimit(checkConvertLimit, req, res)) {
      return;
    }

    let format;
    let safeUrl;
    let index;
    let total;
    try {
      format = req.query.format === undefined || req.query.format === ''
        ? 'gif'
        : String(req.query.format).toLowerCase();
      if (format !== 'gif' && format !== 'mp4') {
        throw appError(400, 'INVALID_PARAMETER');
      }

      const rawUrl = typeof req.query.url === 'string' ? req.query.url : '';
      safeUrl = assertSafeTwimgUrl(rawUrl).toString();
      index = parseNonNegativeInt(req.query.index, 0);
      total = parsePositiveInt(req.query.total, 1);
    } catch (err) {
      sendError(res, err, { abuseTracker, clientKey: req.clientKey });
      return;
    }

    if (format === 'mp4') {
      const ipSlot = convertIpGuard.acquire(req.clientKey);
      if (!ipSlot.ok) {
        sendError(res, appError(503, 'SERVER_BUSY', { retryAfter: ipSlot.retryAfter }));
        return;
      }
      const proxySlot = mp4ProxyGuard.acquire(req.clientKey);
      if (!proxySlot.ok) {
        ipSlot.release();
        sendError(res, appError(503, 'SERVER_BUSY', { retryAfter: proxySlot.retryAfter }));
        return;
      }

      const releaseAll = () => {
        proxySlot.release();
        ipSlot.release();
      };
      res.once('finish', releaseAll);
      res.once('close', releaseAll);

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
      } catch (err) {
        if (!res.headersSent) {
          sendError(res, err, { abuseTracker, clientKey: req.clientKey });
        } else if (!res.destroyed) {
          res.destroy();
        }
      } finally {
        res.removeListener('close', onClose);
        releaseAll();
      }
      return;
    }

    let validated;
    try {
      validated = parseConvertParams({
        mp4Url: safeUrl,
        quality: typeof req.query.quality === 'string' ? req.query.quality : undefined,
        index,
        total,
        type: typeof req.query.type === 'string' ? req.query.type : undefined,
        authorHandle: typeof req.query.authorHandle === 'string' ? req.query.authorHandle : undefined,
        tweetId: typeof req.query.tweetId === 'string' ? req.query.tweetId : undefined,
      });
    } catch (err) {
      sendError(res, err, { abuseTracker, clientKey: req.clientKey });
      return;
    }

    const slot = convertIpGuard.acquire(req.clientKey);
    if (!slot.ok) {
      sendError(res, appError(503, 'SERVER_BUSY', { retryAfter: slot.retryAfter }));
      return;
    }

    try {
      await streamConvertedGif(req, res, converter, validated, { onDone: slot.release });
    } catch (err) {
      slot.release();
      if (!res.headersSent) {
        sendError(res, err, { abuseTracker, clientKey: req.clientKey });
      } else if (!res.destroyed) {
        res.destroy();
      }
    }
  });

  // Unknown API endpoints (including bare /api) return structured 404 JSON
  app.all(['/api', '/api/*'], (req, res) => {
    if (!enforceNotFoundLimit(req, res)) {
      return;
    }
    sendError(res, appError(404, 'NOT_FOUND'));
  });

  // Direct HTTPS Android APK download route (cross-site allowed for chat/README links)
  const handleApkDownload = async (req, res) => {
    res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
    if (!enforceMultiLimit(checkApkLimit, req, res)) {
      return;
    }

    const apkPath = path.resolve(publicDir, 'downloads', 'pulsegif.apk');
    try {
      const stat = await fs.promises.stat(apkPath);
      if (!stat.isFile()) {
        sendError(res, appError(404, 'NOT_FOUND'));
        return;
      }

      if (req.method === 'HEAD') {
        res.status(200);
        res.setHeader('Content-Type', 'application/vnd.android.package-archive');
        res.setHeader('Content-Disposition', 'attachment; filename="pulsegif.apk"');
        res.setHeader('Content-Length', String(stat.size));
        res.setHeader('Cache-Control', 'no-cache');
        res.end();
        return;
      }

      const slot = apkGlobalGuard.acquire(null);
      if (!slot.ok) {
        sendError(res, appError(503, 'SERVER_BUSY', { retryAfter: slot.retryAfter }));
        return;
      }

      try {
        res.status(200);
        res.setHeader('Content-Type', 'application/vnd.android.package-archive');
        res.setHeader('Content-Disposition', 'attachment; filename="pulsegif.apk"');
        res.setHeader('Content-Length', String(stat.size));
        res.setHeader('Cache-Control', 'no-cache');

        const stream = fs.createReadStream(apkPath);
        res.once('finish', slot.release);
        res.once('close', () => {
          stream.destroy();
          slot.release();
        });
        stream.on('error', () => {
          slot.release();
          if (!res.headersSent) sendError(res, appError(404, 'NOT_FOUND'));
          else res.destroy();
        });
        stream.pipe(res);
      } catch (err) {
        slot.release();
        throw err;
      }
    } catch {
      if (!res.headersSent) {
        sendError(res, appError(404, 'NOT_FOUND'));
      } else if (!res.destroyed) {
        res.destroy();
      }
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
      abuseTracker.recordStrike(req.clientKey, 'null_byte_probe');
      res.status(400).type('text/plain').send('Bad request');
      return;
    }

    let decodedPath;
    try {
      decodedPath = decodeURIComponent(rawPath);
    } catch {
      abuseTracker.recordStrike(req.clientKey, 'malformed_path_probe');
      res.status(400).type('text/plain').send('Bad request');
      return;
    }

    if (decodedPath.includes('\0')) {
      abuseTracker.recordStrike(req.clientKey, 'null_byte_probe');
      res.status(400).type('text/plain').send('Bad request');
      return;
    }

    const relativePath = decodedPath === '/' ? 'index.html' : decodedPath.replace(/^\/+/, '');
    const targetPath = path.resolve(publicDir, relativePath);

    if (targetPath !== resolvedPublic && !targetPath.startsWith(`${resolvedPublic}${path.sep}`)) {
      abuseTracker.recordStrike(req.clientKey, 'path_traversal_probe');
      res.status(403).type('text/plain').send('Forbidden');
      return;
    }

    const sendFileSafely = async (filePath) => {
      const ext = path.extname(filePath).toLowerCase();
      const base = path.basename(filePath).toLowerCase();
      res.setHeader('Content-Security-Policy', CONTENT_SECURITY_POLICY);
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

    if (!enforceNotFoundLimit(req, res)) {
      return;
    }
    res.status(404).type('text/plain').send('Not found');
  });

  // Catch-all for non-GET/HEAD misses outside /api
  app.use((req, res) => {
    if (!enforceNotFoundLimit(req, res)) {
      return;
    }
    res.status(404).type('text/plain').send('Not found');
  });

  // Final error handler to prevent stack-trace leaks
  app.use((err, req, res, _next) => {
    sendError(res, err, { abuseTracker, clientKey: req.clientKey });
  });

  const security = {
    abuseTracker,
    originPolicy,
    convertIpGuard,
    mp4ProxyGuard,
    apkGlobalGuard,
    dispose: () => {
      abuseTracker.stop();
      checkResolveLimit.stop();
      checkConvertLimit.stop();
      checkApkLimit.stop();
      checkHealthLimit.stop();
      checkNotFoundLimit.stop();
    },
  };

  return { app, converter, security };
}

function startServer() {
  const PORT = Number(process.env.PORT) || 8080;
  const HOST = process.env.K_SERVICE ? '0.0.0.0' : '127.0.0.1';
  const { app, converter, security } = createApp();

  cleanupOrphanTempFiles().catch(() => {});

  const server = app.listen(PORT, HOST, () => {
    console.log(`PulseGIF listening on http://localhost:${PORT}`);
  });

  server.headersTimeout = 15_000;
  server.requestTimeout = 80_000;
  server.keepAliveTimeout = 65_000;
  server.maxRequestsPerSocket = 100;
  server.maxHeadersCount = 64;

  let shuttingDown = false;
  const shutdown = (signal) => {
    if (shuttingDown) return;
    shuttingDown = true;
    console.log(`Received ${signal}, shutting down cleanly...`);
    converter.killAllActive();
    security.dispose();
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
