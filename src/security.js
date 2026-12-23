'use strict';

const net = require('node:net');

const DEFAULT_MAX_RATE_KEYS = 10_000;
const DEFAULT_MAX_STRIKE_KEYS = 10_000;
const DEFAULT_MAX_URL_LENGTH = 2048;
const DEFAULT_MAX_MEDIA_URL_LENGTH = 1024;
const DEFAULT_STRIKE_THRESHOLD = 8;
const DEFAULT_STRIKE_WINDOW_MS = 10 * 60_000;
const DEFAULT_BAN_RESET_MS = 60 * 60_000;
const DEFAULT_BAN_DURATIONS_MS = Object.freeze([60_000, 300_000, 900_000]);
const DEFAULT_PRUNE_INTERVAL_CAP_MS = 60_000;

const ALLOWED_METHODS = Object.freeze(['GET', 'HEAD', 'POST', 'OPTIONS']);
const ALLOW_HEADER_VALUE = ALLOWED_METHODS.join(', ');

const DEFAULT_ALLOWED_ORIGINS = Object.freeze([
  'https://pulsegif.cloud.run',
  'https://x-gif-saver-1058073287126.us-west2.run.app',
]);

const LOCALHOST_ORIGIN_RE = /^http:\/\/(?:localhost|127\.0\.0\.1)(?::(\d{1,5}))?$/i;

const SCANNER_PROBE_RE =
  /(?:^|\/)(?:\.env(?:\.[a-z0-9._-]+)?|wp-login\.php|wp-admin|phpmyadmin|xmlrpc\.php|\.git|cgi-bin|actuator)(?:\/|$)/i;

const CONTENT_SECURITY_POLICY =
  "default-src 'self'; script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval' https://www.gstatic.com; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' data: https://fonts.gstatic.com; img-src 'self' data: blob: https://pbs.twimg.com https://*.twimg.com; connect-src 'self' https://www.gstatic.com https://fonts.googleapis.com https://fonts.gstatic.com https://pbs.twimg.com https://*.twimg.com; worker-src 'self' blob:; object-src 'none'; base-uri 'self'; frame-ancestors 'none'; form-action 'self'";

const PERMISSIONS_POLICY = 'camera=(), microphone=(), geolocation=(), payment=(), usb=()';
const HSTS_HEADER_VALUE = 'max-age=31536000; includeSubDomains';

/**
 * Returns true if str contains any ASCII control character (0x00-0x1F or 0x7F).
 * Uses charCode inspection instead of a regex to satisfy ESLint no-control-regex.
 */
function hasAsciiControlChar(str) {
  if (typeof str !== 'string') {
    return false;
  }
  for (let i = 0; i < str.length; i += 1) {
    const code = str.charCodeAt(i);
    if (code <= 0x1f || code === 0x7f) {
      return true;
    }
  }
  return false;
}

function stripAsciiControlChars(str) {
  if (typeof str !== 'string') {
    return '';
  }
  let out = '';
  for (let i = 0; i < str.length; i += 1) {
    const code = str.charCodeAt(i);
    if (code > 0x1f && code !== 0x7f) {
      out += str[i];
    }
  }
  return out;
}

function parseIpv4Octets(address) {
  const parts = address.split('.');
  if (parts.length !== 4) {
    return null;
  }
  const octets = [];
  for (const part of parts) {
    if (!/^\d{1,3}$/.test(part)) {
      return null;
    }
    const n = Number(part);
    if (n < 0 || n > 255) {
      return null;
    }
    octets.push(n);
  }
  return octets;
}

function parseIpv6Hextets(rawAddress) {
  if (rawAddress.includes('%')) {
    return null; // Reject zone IDs
  }
  let addr = rawAddress.toLowerCase();
  let embeddedIpv4 = null;
  const lastColon = addr.lastIndexOf(':');
  if (lastColon !== -1 && addr.includes('.')) {
    const v4Part = addr.slice(lastColon + 1);
    const octets = parseIpv4Octets(v4Part);
    if (!octets) {
      return null;
    }
    embeddedIpv4 = [
      (octets[0] << 8) | octets[1],
      (octets[2] << 8) | octets[3],
    ];
    addr = `${addr.slice(0, lastColon + 1)}0:0`;
  }

  const halves = addr.split('::');
  if (halves.length > 2) {
    return null;
  }

  const left = halves[0] ? halves[0].split(':').filter(Boolean) : [];
  const right = halves.length === 2 && halves[1] ? halves[1].split(':').filter(Boolean) : [];

  if (halves.length === 1 && left.length !== 8) {
    return null;
  }
  if (halves.length === 2 && left.length + right.length >= 8) {
    return null;
  }

  const zerosCount = halves.length === 2 ? 8 - (left.length + right.length) : 0;
  const parts = [...left, ...Array(zerosCount).fill('0'), ...right];
  if (parts.length !== 8) {
    return null;
  }

  const hextets = [];
  for (const part of parts) {
    if (!/^[0-9a-f]{1,4}$/.test(part)) {
      return null;
    }
    hextets.push(Number.parseInt(part, 16));
  }

  if (embeddedIpv4) {
    hextets[6] = embeddedIpv4[0];
    hextets[7] = embeddedIpv4[1];
  }
  return hextets;
}

/**
 * Extracts client IP from Express/Node request.
 * Trusts X-Forwarded-For from the RIGHT only when trustProxy is true.
 */
function extractClientIp(req, { trustProxy = Boolean(process.env.K_SERVICE) } = {}) {
  if (trustProxy) {
    const rawXff = req?.headers?.['x-forwarded-for'];
    const xff = Array.isArray(rawXff) ? rawXff.join(',') : rawXff;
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
  return req?.socket?.remoteAddress || 'unknown';
}

/**
 * Normalizes a client IP into a stable rate-limit/abuse bucket key:
 * - Strips IPv4-mapped IPv6 prefixes (::ffff:a.b.c.d and hex form ::ffff:hhhh:hhhh).
 * - Buckets IPv6 addresses to their canonical /64 network prefix so rotating host
 *   interface bits within a single /64 allocation cannot bypass per-IP controls.
 */
function normalizeClientKey(rawIp) {
  if (typeof rawIp !== 'string') {
    return 'unknown';
  }
  let candidate = rawIp.trim();
  if (!candidate) {
    return 'unknown';
  }
  const zoneIdx = candidate.indexOf('%');
  if (zoneIdx !== -1) {
    candidate = candidate.slice(0, zoneIdx);
  }

  const version = net.isIP(candidate);
  if (version === 4) {
    const octets = parseIpv4Octets(candidate);
    return octets ? octets.join('.') : 'unknown';
  }
  if (version === 6) {
    const h = parseIpv6Hextets(candidate);
    if (!h) {
      return 'unknown';
    }
    const isV4Mapped =
      h[0] === 0 && h[1] === 0 && h[2] === 0 && h[3] === 0 && h[4] === 0 && h[5] === 0xffff;
    if (isV4Mapped) {
      const a = (h[6] >> 8) & 0xff;
      const b = h[6] & 0xff;
      const c = (h[7] >> 8) & 0xff;
      const d = h[7] & 0xff;
      return `${a}.${b}.${c}.${d}`;
    }
    return `${h[0].toString(16)}:${h[1].toString(16)}:${h[2].toString(16)}:${h[3].toString(16)}::/64`;
  }
  return 'unknown';
}

/**
 * Bounded LRU sliding-window rate limiter with periodic .unref() pruning.
 * Returns a callable checkLimit(key) function that also exposes peek/consume/stop/size.
 */
function createRateLimiter({
  maxRequests,
  windowMs = 60_000,
  maxKeys = DEFAULT_MAX_RATE_KEYS,
  pruneIntervalMs,
  nowFn = () => Date.now(),
} = {}) {
  const buckets = new Map();
  const safeMaxRequests = Math.max(1, Number(maxRequests) || 1);
  const safeWindowMs = Math.max(100, Number(windowMs) || 60_000);
  const safeMaxKeys = Math.max(1, Number(maxKeys) || DEFAULT_MAX_RATE_KEYS);
  const intervalMs = pruneIntervalMs
    ? Math.max(100, pruneIntervalMs)
    : Math.max(1_000, Math.min(safeWindowMs, DEFAULT_PRUNE_INTERVAL_CAP_MS));

  function prune(now) {
    const cutoff = now - safeWindowMs;
    for (const [key, timestamps] of buckets) {
      const kept = timestamps.filter((t) => t > cutoff);
      if (kept.length === 0) {
        buckets.delete(key);
      } else if (kept.length !== timestamps.length) {
        buckets.set(key, kept);
      }
    }
  }

  const timer = setInterval(() => prune(nowFn()), intervalMs);
  if (typeof timer.unref === 'function') {
    timer.unref();
  }

  function evictIfNeeded(key, now) {
    if (!buckets.has(key) && buckets.size >= safeMaxKeys) {
      prune(now);
      while (buckets.size >= safeMaxKeys) {
        const oldestKey = buckets.keys().next().value;
        if (oldestKey === undefined) break;
        buckets.delete(oldestKey);
      }
    }
  }

  function evaluate(key, { commit = true } = {}) {
    const now = nowFn();
    const cutoff = now - safeWindowMs;
    const existing = buckets.get(key) || [];
    const recent = existing.filter((t) => t > cutoff);

    if (recent.length >= safeMaxRequests) {
      if (buckets.has(key)) {
        buckets.delete(key);
        buckets.set(key, recent);
      }
      const retryAfter = Math.max(1, Math.ceil((recent[0] + safeWindowMs - now) / 1000));
      return {
        allowed: false,
        limit: safeMaxRequests,
        remaining: 0,
        reset: retryAfter,
        retryAfter,
      };
    }

    if (!commit) {
      const nextCount = recent.length + 1;
      const oldest = recent.length > 0 ? recent[0] : now;
      const reset = Math.max(1, Math.ceil((oldest + safeWindowMs - now) / 1000));
      return {
        allowed: true,
        limit: safeMaxRequests,
        remaining: Math.max(0, safeMaxRequests - nextCount),
        reset,
        retryAfter: 0,
      };
    }

    evictIfNeeded(key, now);
    recent.push(now);
    buckets.delete(key);
    buckets.set(key, recent);
    const reset = Math.max(1, Math.ceil((recent[0] + safeWindowMs - now) / 1000));
    return {
      allowed: true,
      limit: safeMaxRequests,
      remaining: Math.max(0, safeMaxRequests - recent.length),
      reset,
      retryAfter: 0,
    };
  }

  const checkLimit = (key) => evaluate(key, { commit: true });
  checkLimit.peek = (key) => evaluate(key, { commit: false });
  checkLimit.consume = (key) => evaluate(key, { commit: true });
  checkLimit.size = () => buckets.size;
  checkLimit.stop = () => clearInterval(timer);
  return checkLimit;
}

/**
 * Evaluates multiple rate-limit tiers atomically: if any tier rejects, no other tier
 * is decremented. Returns the most restrictive RateLimit-* metadata for response headers.
 */
function createMultiTierRateLimiter(tiers) {
  function pickTightest(results) {
    let chosen = results[0];
    for (let i = 1; i < results.length; i += 1) {
      const cur = results[i];
      if (
        cur.remaining < chosen.remaining ||
        (cur.remaining === chosen.remaining && cur.reset > chosen.reset)
      ) {
        chosen = cur;
      }
    }
    return chosen;
  }

  const check = (clientKey) => {
    const peeks = tiers.map((tier) => {
      const key = tier.scope === 'global' ? '__global__' : clientKey;
      return { tier, res: tier.limiter.peek(key) };
    });

    const denied = peeks.filter((entry) => !entry.res.allowed);
    if (denied.length > 0) {
      let worst = denied[0];
      for (let i = 1; i < denied.length; i += 1) {
        if (denied[i].res.retryAfter > worst.res.retryAfter) {
          worst = denied[i];
        }
      }
      return {
        ...worst.res,
        scope: worst.tier.name || worst.tier.scope,
      };
    }

    const committed = tiers.map((tier) => {
      const key = tier.scope === 'global' ? '__global__' : clientKey;
      return tier.limiter.consume(key);
    });
    return {
      ...pickTightest(committed),
      scope: null,
    };
  };

  check.stop = () => {
    for (const tier of tiers) {
      if (typeof tier.limiter.stop === 'function') {
        tier.limiter.stop();
      }
    }
  };
  return check;
}

function applyRateLimitHeaders(res, result) {
  if (!result || typeof result !== 'object') {
    return;
  }
  if (Number.isFinite(result.limit)) {
    res.setHeader('RateLimit-Limit', String(result.limit));
  }
  if (Number.isFinite(result.remaining)) {
    res.setHeader('RateLimit-Remaining', String(Math.max(0, result.remaining)));
  }
  if (Number.isFinite(result.reset)) {
    res.setHeader('RateLimit-Reset', String(Math.max(1, result.reset)));
  }
  if (result.allowed === false && result.retryAfter) {
    res.setHeader('Retry-After', String(Math.max(1, result.retryAfter)));
  }
}

/**
 * Bounded per-IP + global concurrency semaphore with idempotent release().
 */
function createConcurrencyGuard({
  maxPerIp = 2,
  maxGlobal = 4,
  maxKeys = DEFAULT_MAX_RATE_KEYS,
} = {}) {
  let globalActive = 0;
  const perIpActive = new Map();

  function acquire(clientKey) {
    const hasIpLimit = Number.isFinite(maxPerIp) && maxPerIp > 0 && typeof clientKey === 'string';
    const hasGlobalLimit = Number.isFinite(maxGlobal) && maxGlobal > 0;

    if (hasIpLimit && (perIpActive.get(clientKey) || 0) >= maxPerIp) {
      return { ok: false, scope: 'ip', retryAfter: 5 };
    }
    if (hasGlobalLimit && globalActive >= maxGlobal) {
      return { ok: false, scope: 'global', retryAfter: 5 };
    }

    if (hasIpLimit) {
      if (!perIpActive.has(clientKey) && perIpActive.size >= maxKeys) {
        return { ok: false, scope: 'global', retryAfter: 5 };
      }
      const next = (perIpActive.get(clientKey) || 0) + 1;
      perIpActive.delete(clientKey);
      perIpActive.set(clientKey, next);
    }
    globalActive += 1;

    let released = false;
    const release = () => {
      if (released) return;
      released = true;
      globalActive = Math.max(0, globalActive - 1);
      if (hasIpLimit) {
        const cur = perIpActive.get(clientKey) || 0;
        if (cur <= 1) {
          perIpActive.delete(clientKey);
        } else {
          perIpActive.set(clientKey, cur - 1);
        }
      }
    };

    return { ok: true, release };
  }

  return {
    acquire,
    getStats: () => ({
      globalActive,
      activeIpCount: perIpActive.size,
      getIpActive: (key) => perIpActive.get(key) || 0,
    }),
  };
}

/**
 * Bounded LRU strike tracker with escalating temporary IP bans (60s -> 300s -> 900s).
 */
function createAbuseTracker({
  maxKeys = DEFAULT_MAX_STRIKE_KEYS,
  strikeThreshold = DEFAULT_STRIKE_THRESHOLD,
  strikeWindowMs = DEFAULT_STRIKE_WINDOW_MS,
  banDurationsMs = DEFAULT_BAN_DURATIONS_MS,
  banResetMs = DEFAULT_BAN_RESET_MS,
  pruneIntervalMs = DEFAULT_PRUNE_INTERVAL_CAP_MS,
  nowFn = () => Date.now(),
} = {}) {
  const entries = new Map();
  const safeDurations =
    Array.isArray(banDurationsMs) && banDurationsMs.length > 0
      ? banDurationsMs
      : DEFAULT_BAN_DURATIONS_MS;
  const safeThreshold = Math.max(1, Number(strikeThreshold) || DEFAULT_STRIKE_THRESHOLD);
  const safeMaxKeys = Math.max(1, Number(maxKeys) || DEFAULT_MAX_STRIKE_KEYS);

  function prune(now) {
    const strikeCutoff = now - strikeWindowMs;
    for (const [key, state] of entries) {
      state.strikes = state.strikes.filter((t) => t > strikeCutoff);
      const banExpired = state.banUntil <= now;
      const idleLong = now - state.lastSeen > banResetMs;
      if (banExpired && state.strikes.length === 0 && (state.escalationLevel === 0 || idleLong)) {
        entries.delete(key);
      } else if (banExpired && idleLong) {
        state.escalationLevel = 0;
      }
    }
  }

  const timer = setInterval(() => prune(nowFn()), Math.max(1_000, pruneIntervalMs));
  if (typeof timer.unref === 'function') {
    timer.unref();
  }

  function evictIfNeeded(key, now) {
    if (!entries.has(key) && entries.size >= safeMaxKeys) {
      prune(now);
      while (entries.size >= safeMaxKeys) {
        const oldestKey = entries.keys().next().value;
        if (oldestKey === undefined) break;
        entries.delete(oldestKey);
      }
    }
  }

  function checkBan(rawIpOrKey) {
    const key = normalizeClientKey(rawIpOrKey);
    const state = entries.get(key);
    if (!state) {
      return { banned: false, retryAfter: 0, escalationLevel: 0 };
    }
    const now = nowFn();
    if (state.banUntil > now) {
      entries.delete(key);
      entries.set(key, state);
      const retryAfter = Math.max(1, Math.ceil((state.banUntil - now) / 1000));
      return {
        banned: true,
        retryAfter,
        banUntil: state.banUntil,
        escalationLevel: state.escalationLevel,
      };
    }
    return { banned: false, retryAfter: 0, escalationLevel: state.escalationLevel };
  }

  function recordStrike(rawIpOrKey, reason = 'abuse', weight = 1) {
    const key = normalizeClientKey(rawIpOrKey);
    const now = nowFn();
    const strikeCutoff = now - strikeWindowMs;
    const safeWeight = Math.max(1, Math.min(safeThreshold, Number(weight) || 1));

    let state = entries.get(key);
    if (!state) {
      evictIfNeeded(key, now);
      state = { strikes: [], banUntil: 0, escalationLevel: 0, lastSeen: now };
    } else {
      if (state.banUntil <= now && now - state.lastSeen > banResetMs) {
        state.escalationLevel = 0;
      }
      state.strikes = state.strikes.filter((t) => t > strikeCutoff);
    }

    state.lastSeen = now;
    // Do not stack extra escalation steps while an existing ban is already active
    if (state.banUntil > now) {
      entries.delete(key);
      entries.set(key, state);
      const retryAfter = Math.max(1, Math.ceil((state.banUntil - now) / 1000));
      return {
        banned: true,
        retryAfter,
        strikeCount: state.strikes.length,
        escalationLevel: state.escalationLevel,
        reason,
      };
    }

    for (let i = 0; i < safeWeight; i += 1) {
      state.strikes.push(now);
    }

    let triggeredBan = false;
    let retryAfter = 0;
    if (state.strikes.length >= safeThreshold) {
      const idx = Math.min(state.escalationLevel, safeDurations.length - 1);
      const durationMs = safeDurations[idx];
      state.escalationLevel += 1;
      state.banUntil = now + durationMs;
      state.strikes = [];
      triggeredBan = true;
      retryAfter = Math.max(1, Math.ceil(durationMs / 1000));
    }

    entries.delete(key);
    entries.set(key, state);
    return {
      banned: triggeredBan,
      retryAfter,
      strikeCount: state.strikes.length,
      escalationLevel: state.escalationLevel,
      reason,
    };
  }

  return {
    checkBan,
    recordStrike,
    size: () => entries.size,
    stop: () => clearInterval(timer),
  };
}

function normalizeOriginString(raw) {
  if (typeof raw !== 'string') {
    return null;
  }
  const trimmed = raw.trim();
  if (!trimmed || hasAsciiControlChar(trimmed)) {
    return null;
  }
  return trimmed.toLowerCase().replace(/\/+$/, '');
}

function createOriginPolicy({
  allowedOrigins,
  allowLocalhostOrigins = !process.env.K_SERVICE,
  env = process.env,
} = {}) {
  const allowedSet = new Set();
  const baseList = allowedOrigins !== undefined
    ? Array.from(allowedOrigins)
    : Array.from(DEFAULT_ALLOWED_ORIGINS);

  for (const raw of baseList) {
    const normalized = normalizeOriginString(raw);
    if (normalized) {
      allowedSet.add(normalized);
    }
  }

  if (allowedOrigins === undefined && typeof env?.ALLOWED_ORIGINS === 'string') {
    for (const part of env.ALLOWED_ORIGINS.split(',')) {
      const normalized = normalizeOriginString(part);
      if (normalized && /^https?:\/\//i.test(normalized)) {
        allowedSet.add(normalized);
      }
    }
  }

  function isOriginAllowed(origin) {
    if (origin === undefined || origin === null || origin === '') {
      // Allow native mobile apps and CLI tools that omit Origin
      return true;
    }
    const normalized = normalizeOriginString(origin);
    if (!normalized) {
      return false;
    }
    if (allowedSet.has(normalized)) {
      return true;
    }
    if (allowLocalhostOrigins) {
      const match = LOCALHOST_ORIGIN_RE.exec(normalized);
      if (match) {
        if (!match[1]) {
          return true;
        }
        const port = Number(match[1]);
        return Number.isInteger(port) && port >= 1 && port <= 65535;
      }
    }
    return false;
  }

  return {
    isOriginAllowed,
    allowedOrigins: Array.from(allowedSet),
    allowLocalhostOrigins: Boolean(allowLocalhostOrigins),
  };
}

function isScannerProbe(rawOrDecodedPath) {
  if (typeof rawOrDecodedPath !== 'string' || !rawOrDecodedPath) {
    return false;
  }
  const pathname = rawOrDecodedPath.split('?')[0].split('#')[0];
  return SCANNER_PROBE_RE.test(pathname);
}

function isJsonContentType(rawHeader) {
  if (typeof rawHeader !== 'string' || !rawHeader.trim()) {
    return false;
  }
  const mediaType = rawHeader.split(';')[0].trim().toLowerCase();
  return mediaType === 'application/json';
}

module.exports = {
  ALLOWED_METHODS,
  ALLOW_HEADER_VALUE,
  CONTENT_SECURITY_POLICY,
  DEFAULT_ALLOWED_ORIGINS,
  DEFAULT_BAN_DURATIONS_MS,
  DEFAULT_MAX_MEDIA_URL_LENGTH,
  DEFAULT_MAX_RATE_KEYS,
  DEFAULT_MAX_STRIKE_KEYS,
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
  hasAsciiControlChar,
  isJsonContentType,
  isScannerProbe,
  normalizeClientKey,
  parseIpv4Octets,
  parseIpv6Hextets,
  stripAsciiControlChars,
};
