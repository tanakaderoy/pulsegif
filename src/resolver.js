'use strict';

const { appError, assertSafeTwimgUrl } = require('./ssrf');
const { DEFAULT_MAX_MEDIA_URL_LENGTH, hasAsciiControlChar } = require('./security');

const FX_BASE = 'https://api.fxtwitter.com/status/';
const VX_BASE = 'https://api.vxtwitter.com/Twitter/status/';
const UPSTREAM_USER_AGENT = 'Mozilla/5.0 (compatible; PulseGif/1.0)';
const UPSTREAM_TIMEOUT_MS = 10_000;
const MAX_UPSTREAM_JSON_BYTES = 2 * 1024 * 1024;
const MAX_MEDIA_ITEMS = 20;
const MAX_AUTHOR_NAME_LENGTH = 120;
const MAX_RESOLVE_CACHE_ENTRIES = 200;
const RESOLVE_CACHE_TTL_MS = 5 * 60_000;
const RESOLVE_NOT_FOUND_TTL_MS = 60_000;
const TWEET_ID_RE = /^\d{10,25}$/;

const DURATION_LIMIT_SEC = Object.freeze({
  gif: 20,
  video: 15,
});

function sanitizeTweetId(raw, fallback) {
  const candidate = raw !== undefined && raw !== null ? String(raw).trim() : '';
  return TWEET_ID_RE.test(candidate) ? candidate : fallback;
}

function sanitizeHandle(raw) {
  if (typeof raw !== 'string') return 'post';
  const cleaned = raw.trim().replace(/^@+/, '').replace(/[^A-Za-z0-9_]/g, '').slice(0, 30);
  return cleaned || 'post';
}

function sanitizeAuthorName(raw, fallbackHandle) {
  if (typeof raw !== 'string') return fallbackHandle;
  const trimmed = raw.trim();
  if (!trimmed) return fallbackHandle;
  return trimmed.slice(0, MAX_AUTHOR_NAME_LENGTH);
}

function sanitizeHttpsImageUrl(raw) {
  if (typeof raw !== 'string' || !raw.trim()) return null;
  if (raw.length > DEFAULT_MAX_MEDIA_URL_LENGTH || hasAsciiControlChar(raw)) return null;
  try {
    const parsed = new URL(raw.trim());
    if (parsed.protocol !== 'https:') return null;
    if (parsed.username !== '' || parsed.password !== '') return null;
    return parsed.toString();
  } catch {
    return null;
  }
}

function sanitizeAvatarUrl(raw) {
  return sanitizeHttpsImageUrl(raw);
}

function sanitizeThumbnailUrl(raw) {
  return sanitizeHttpsImageUrl(raw);
}

function safeMp4OrNull(raw) {
  try {
    return assertSafeTwimgUrl(raw).toString();
  } catch {
    return null;
  }
}

function truncateText(raw) {
  if (typeof raw !== 'string') return '';
  const trimmed = raw.trim();
  return trimmed.length > 280 ? `${trimmed.slice(0, 279)}…` : trimmed;
}

function annotateItem(baseItem, sourceTweetId, index) {
  const limit = DURATION_LIMIT_SEC[baseItem.type];
  const durationSec = Number.isFinite(baseItem.durationSec) && baseItem.durationSec > 0
    ? Number(baseItem.durationSec.toFixed(2))
    : 0;
  const tooLong = durationSec > limit;
  const tooLongReason = tooLong
    ? baseItem.type === 'gif'
      ? 'gif_over_20s'
      : 'video_over_15s'
    : null;

  return {
    index,
    id: `${sourceTweetId}_${index}`,
    type: baseItem.type,
    mp4Url: baseItem.mp4Url,
    thumbnailUrl: baseItem.thumbnailUrl,
    width: baseItem.width > 0 ? Math.round(baseItem.width) : 0,
    height: baseItem.height > 0 ? Math.round(baseItem.height) : 0,
    durationSec,
    tooLong,
    tooLongReason,
  };
}

function extractFxMediaList(tweet) {
  const mediaAll = Array.isArray(tweet?.media?.all)
    ? tweet.media.all
    : Array.isArray(tweet?.media?.videos)
      ? tweet.media.videos
      : [];

  const hasSkippedPhotos = mediaAll.some((m) => m?.type === 'photo' || m?.type === 'image');
  const items = [];

  for (const m of mediaAll) {
    if (items.length >= MAX_MEDIA_ITEMS) {
      break;
    }
    if (!m || (m.type !== 'gif' && m.type !== 'video')) {
      continue;
    }

    let mp4Url = null;
    if (m.type === 'gif') {
      mp4Url = safeMp4OrNull(m.url);
    } else {
      if (Array.isArray(m.variants) && m.variants.length > 0) {
        const candidates = m.variants
          .filter((v) => v && v.content_type === 'video/mp4')
          .map((v) => ({
            url: safeMp4OrNull(v.url),
            bitrate: Number(v.bitrate) || 0,
          }))
          .filter((v) => Boolean(v.url))
          .sort((a, b) => b.bitrate - a.bitrate);
        if (candidates.length > 0) {
          mp4Url = candidates[0].url;
        }
      }
      if (!mp4Url) {
        mp4Url = safeMp4OrNull(m.url);
      }
    }

    if (!mp4Url) {
      continue;
    }

    items.push({
      type: m.type,
      mp4Url,
      thumbnailUrl: sanitizeThumbnailUrl(m.thumbnail_url),
      width: Number(m.width) || 0,
      height: Number(m.height) || 0,
      durationSec: Number(m.duration) || 0,
    });
  }

  return { items, hasSkippedPhotos };
}

function buildResolvedPayload({
  tweetId,
  sourceTweetId,
  url,
  isQuotedFallback,
  hasSkippedPhotos,
  author,
  text,
  rawItems,
}) {
  const items = rawItems.map((item, idx) => annotateItem(item, sourceTweetId, idx));
  const defaultSelectedIndex = items.findIndex((item) => !item.tooLong);
  const allTooLong = items.length > 0 && defaultSelectedIndex === -1;

  return {
    tweetId,
    sourceTweetId,
    url,
    isQuotedFallback,
    hasSkippedPhotos,
    defaultSelectedIndex,
    allTooLong,
    author,
    text: truncateText(text),
    items,
  };
}

function parseFxPayload(data, requestedTweetId) {
  const tweet = data?.tweet;
  if (!tweet || typeof tweet !== 'object') {
    return { ok: false, malformed: true };
  }

  const outer = extractFxMediaList(tweet);
  if (outer.items.length > 0) {
    const handle = sanitizeHandle(tweet.author?.screen_name);
    const sourceTweetId = sanitizeTweetId(tweet.id, requestedTweetId);
    return {
      ok: true,
      payload: buildResolvedPayload({
        tweetId: requestedTweetId,
        sourceTweetId,
        url: `https://x.com/${handle}/status/${requestedTweetId}`,
        isQuotedFallback: false,
        hasSkippedPhotos: outer.hasSkippedPhotos,
        author: {
          name: sanitizeAuthorName(tweet.author?.name, handle),
          handle,
          avatarUrl: sanitizeAvatarUrl(tweet.author?.avatar_url),
        },
        text: tweet.text || '',
        rawItems: outer.items,
      }),
    };
  }

  if (tweet.quote && typeof tweet.quote === 'object') {
    const quoted = extractFxMediaList(tweet.quote);
    if (quoted.items.length > 0) {
      const handle = sanitizeHandle(tweet.quote.author?.screen_name);
      const sourceTweetId = sanitizeTweetId(tweet.quote.id, requestedTweetId);
      return {
        ok: true,
        payload: buildResolvedPayload({
          tweetId: requestedTweetId,
          sourceTweetId,
          url: `https://x.com/${handle}/status/${sourceTweetId}`,
          isQuotedFallback: true,
          hasSkippedPhotos: outer.hasSkippedPhotos || quoted.hasSkippedPhotos,
          author: {
            name: sanitizeAuthorName(tweet.quote.author?.name, handle),
            handle,
            avatarUrl: sanitizeAvatarUrl(tweet.quote.author?.avatar_url),
          },
          text: tweet.quote.text || tweet.text || '',
          rawItems: quoted.items,
        }),
      };
    }
  }

  const quoteUnavailable = Boolean(
    (tweet.quote_id && !tweet.quote) ||
      (tweet.is_quote && !tweet.quote) ||
      (tweet.quoted_status_id && !tweet.quote),
  );

  return { ok: true, payload: null, quoteUnavailable };
}

function extractVxMediaList(node) {
  const mediaExtended = Array.isArray(node?.media_extended) ? node.media_extended : [];
  const hasSkippedPhotos = mediaExtended.some(
    (m) => m?.type === 'image' || m?.type === 'photo',
  );
  const items = [];

  for (const m of mediaExtended) {
    if (items.length >= MAX_MEDIA_ITEMS) {
      break;
    }
    if (!m || (m.type !== 'gif' && m.type !== 'video')) {
      continue;
    }
    const mp4Url = safeMp4OrNull(m.url);
    if (!mp4Url) {
      continue;
    }
    const durationMillis = Number(m.duration_millis) || 0;
    items.push({
      type: m.type,
      mp4Url,
      thumbnailUrl: sanitizeThumbnailUrl(m.thumbnail_url),
      width: Number(m.size?.width) || 0,
      height: Number(m.size?.height) || 0,
      durationSec: durationMillis > 0 ? durationMillis / 1000 : 0,
    });
  }

  return { items, hasSkippedPhotos };
}

function parseVxPayload(data, requestedTweetId) {
  if (!data || typeof data !== 'object' || (!data.media_extended && !data.user_screen_name)) {
    return { ok: false, malformed: true };
  }

  const outer = extractVxMediaList(data);
  if (outer.items.length > 0) {
    const handle = sanitizeHandle(data.user_screen_name);
    const sourceTweetId = sanitizeTweetId(data.tweetID, requestedTweetId);
    return {
      ok: true,
      payload: buildResolvedPayload({
        tweetId: requestedTweetId,
        sourceTweetId,
        url: `https://x.com/${handle}/status/${requestedTweetId}`,
        isQuotedFallback: false,
        hasSkippedPhotos: outer.hasSkippedPhotos,
        author: {
          name: sanitizeAuthorName(data.user_name, handle),
          handle,
          avatarUrl: sanitizeAvatarUrl(data.user_profile_image_url),
        },
        text: data.text || '',
        rawItems: outer.items,
      }),
    };
  }

  if (data.qrt && typeof data.qrt === 'object') {
    const quoted = extractVxMediaList(data.qrt);
    if (quoted.items.length > 0) {
      const handle = sanitizeHandle(data.qrt.user_screen_name);
      const sourceTweetId = sanitizeTweetId(data.qrt.tweetID, requestedTweetId);
      return {
        ok: true,
        payload: buildResolvedPayload({
          tweetId: requestedTweetId,
          sourceTweetId,
          url: `https://x.com/${handle}/status/${sourceTweetId}`,
          isQuotedFallback: true,
          hasSkippedPhotos: outer.hasSkippedPhotos || quoted.hasSkippedPhotos,
          author: {
            name: sanitizeAuthorName(data.qrt.user_name, handle),
            handle,
            avatarUrl: sanitizeAvatarUrl(data.qrt.user_profile_image_url),
          },
          text: data.qrt.text || data.text || '',
          rawItems: quoted.items,
        }),
      };
    }
  }

  const quoteUnavailable = Boolean(data.qrtURL && !data.qrt);
  return { ok: true, payload: null, quoteUnavailable };
}

async function fetchUpstreamJson(url, fetchFn) {
  try {
    const res = await fetchFn(url, {
      method: 'GET',
      headers: {
        'User-Agent': UPSTREAM_USER_AGENT,
        Accept: 'application/json',
      },
      signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS),
    });

    if (!res.ok) {
      return { ok: false, status: res.status };
    }

    const contentLen = Number(res.headers.get('content-length') || 0);
    if (Number.isFinite(contentLen) && contentLen > MAX_UPSTREAM_JSON_BYTES) {
      await res.body?.cancel?.().catch(() => {});
      return { ok: false, status: 502 };
    }

    let json;
    let rawText = '';
    try {
      if (res.body && typeof res.body.getReader === 'function') {
        const reader = res.body.getReader();
        const chunks = [];
        let totalBytes = 0;
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          totalBytes += value.byteLength;
          if (totalBytes > MAX_UPSTREAM_JSON_BYTES) {
            await reader.cancel().catch(() => {});
            return { ok: false, status: 502 };
          }
          chunks.push(Buffer.from(value));
        }
        rawText = Buffer.concat(chunks).toString('utf8');
        json = JSON.parse(rawText);
      } else if (typeof res.text === 'function') {
        rawText = await res.text();
        if (Buffer.byteLength(rawText, 'utf8') > MAX_UPSTREAM_JSON_BYTES) {
          return { ok: false, status: 502 };
        }
        json = JSON.parse(rawText);
      } else {
        json = await res.json();
      }
    } catch {
      const contentType = (res.headers.get('content-type') || '').toLowerCase();
      if (
        contentType.includes('text/html') &&
        /failed to scan your link/i.test(rawText)
      ) {
        return { ok: false, status: 404 };
      }
      return { ok: false, status: 502 };
    }
    return { ok: true, status: res.status, json };
  } catch {
    return { ok: false, status: 502 };
  }
}

function mapFailurePrecedence(statuses) {
  if (statuses.length > 0 && statuses.every((s) => s === 404)) {
    return appError(404, 'POST_NOT_FOUND');
  }
  if (statuses.some((s) => s === 401 || s === 403)) {
    return appError(403, 'POST_RESTRICTED');
  }
  if (statuses.some((s) => s === 429)) {
    return appError(429, 'RATE_LIMITED', { retryAfter: 5 });
  }
  return appError(502, 'UPSTREAM_UNAVAILABLE');
}

function createResolveCache({
  maxEntries = MAX_RESOLVE_CACHE_ENTRIES,
  successTtlMs = RESOLVE_CACHE_TTL_MS,
  notFoundTtlMs = RESOLVE_NOT_FOUND_TTL_MS,
  pruneIntervalMs = 60_000,
  nowFn = () => Date.now(),
} = {}) {
  const entries = new Map();
  const inFlight = new Map();
  const safeMax = Math.max(1, Number(maxEntries) || MAX_RESOLVE_CACHE_ENTRIES);

  function prune(now) {
    for (const [key, entry] of entries) {
      if (entry.expiresAt <= now) {
        entries.delete(key);
      }
    }
  }

  const timer = setInterval(() => prune(nowFn()), Math.max(1_000, pruneIntervalMs));
  if (typeof timer.unref === 'function') {
    timer.unref();
  }

  function setEntry(key, value) {
    const now = nowFn();
    if (!entries.has(key) && entries.size >= safeMax) {
      prune(now);
      while (entries.size >= safeMax) {
        const oldest = entries.keys().next().value;
        if (oldest === undefined) break;
        entries.delete(oldest);
      }
    }
    entries.delete(key);
    entries.set(key, value);
  }

  function getEntry(key) {
    const entry = entries.get(key);
    if (!entry) return null;
    if (entry.expiresAt <= nowFn()) {
      entries.delete(key);
      return null;
    }
    entries.delete(key);
    entries.set(key, entry);
    return entry;
  }

  function get(tweetId) {
    const entry = getEntry(tweetId);
    if (!entry) return null;
    if (entry.kind === 'ok') {
      return { kind: 'ok', payload: structuredClone(entry.payload) };
    }
    return { kind: 'not_found' };
  }

  function setSuccess(tweetId, payload) {
    setEntry(tweetId, {
      kind: 'ok',
      payload: structuredClone(payload),
      expiresAt: nowFn() + successTtlMs,
    });
  }

  function setNotFound(tweetId) {
    setEntry(tweetId, {
      kind: 'not_found',
      expiresAt: nowFn() + notFoundTtlMs,
    });
  }

  async function runSingleFlight(tweetId, loader) {
    const cached = get(tweetId);
    if (cached) {
      if (cached.kind === 'ok') {
        return cached.payload;
      }
      throw appError(404, 'POST_NOT_FOUND');
    }

    const existing = inFlight.get(tweetId);
    if (existing) {
      return structuredClone(await existing);
    }

    const promise = (async () => {
      try {
        const payload = await loader();
        setSuccess(tweetId, payload);
        return payload;
      } catch (err) {
        if (err && err.status === 404 && err.code === 'POST_NOT_FOUND') {
          setNotFound(tweetId);
        }
        throw err;
      }
    })();

    if (inFlight.size < safeMax) {
      inFlight.set(tweetId, promise);
      const clearInFlight = () => {
        if (inFlight.get(tweetId) === promise) {
          inFlight.delete(tweetId);
        }
      };
      promise.then(clearInFlight, clearInFlight);
    }

    return structuredClone(await promise);
  }

  return {
    get,
    setSuccess,
    setNotFound,
    runSingleFlight,
    clear: () => {
      entries.clear();
      inFlight.clear();
    },
    size: () => entries.size,
    inFlightSize: () => inFlight.size,
    stop: () => clearInterval(timer),
  };
}

const defaultResolveCache = createResolveCache();

async function fetchTweetMediaUncached(tweetId, fetchFn) {
  const failureStatuses = [];
  let sawQuoteUnavailable = false;
  let sawValidEmptyPost = false;

  // 1. Primary upstream
  const fxRes = await fetchUpstreamJson(`${FX_BASE}${encodeURIComponent(tweetId)}`, fetchFn);
  if (fxRes.ok) {
    const parsed = parseFxPayload(fxRes.json, tweetId);
    if (parsed.ok && parsed.payload) {
      return parsed.payload;
    }
    if (parsed.ok) {
      sawValidEmptyPost = true;
      sawQuoteUnavailable = sawQuoteUnavailable || Boolean(parsed.quoteUnavailable);
    } else {
      failureStatuses.push(502);
    }
  } else {
    failureStatuses.push(fxRes.status);
  }

  // 2. Fallback upstream when primary failed or ambiguous missing quote
  if (!sawValidEmptyPost || sawQuoteUnavailable) {
    const vxRes = await fetchUpstreamJson(
      `${VX_BASE}${encodeURIComponent(tweetId)}`,
      fetchFn,
    );
    if (vxRes.ok) {
      const parsed = parseVxPayload(vxRes.json, tweetId);
      if (parsed.ok && parsed.payload) {
        return parsed.payload;
      }
      if (parsed.ok) {
        sawValidEmptyPost = true;
        sawQuoteUnavailable = sawQuoteUnavailable || Boolean(parsed.quoteUnavailable);
      } else {
        failureStatuses.push(502);
      }
    } else {
      failureStatuses.push(vxRes.status);
    }
  }

  if (sawValidEmptyPost) {
    if (sawQuoteUnavailable) {
      throw appError(422, 'QUOTED_POST_UNAVAILABLE');
    }
    throw appError(422, 'NO_ANIMATED_MEDIA');
  }

  throw mapFailurePrecedence(failureStatuses);
}

async function resolveTweetMedia(tweetId, { fetchFn = globalThis.fetch, cache } = {}) {
  const useCustomFetch = fetchFn !== globalThis.fetch;
  const activeCache = cache === undefined
    ? (useCustomFetch ? null : defaultResolveCache)
    : (cache || null);

  if (!activeCache) {
    return fetchTweetMediaUncached(tweetId, fetchFn);
  }
  return activeCache.runSingleFlight(tweetId, () => fetchTweetMediaUncached(tweetId, fetchFn));
}

module.exports = {
  DURATION_LIMIT_SEC,
  MAX_RESOLVE_CACHE_ENTRIES,
  RESOLVE_CACHE_TTL_MS,
  RESOLVE_NOT_FOUND_TTL_MS,
  createResolveCache,
  defaultResolveCache,
  parseFxPayload,
  parseVxPayload,
  resolveTweetMedia,
  sanitizeHandle,
};
