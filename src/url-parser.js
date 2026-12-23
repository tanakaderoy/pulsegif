'use strict';

const ALLOWED_HOSTS = new Set([
  'x.com',
  'twitter.com',
  'mobile.twitter.com',
  'mobile.x.com',
  'fxtwitter.com',
  'vxtwitter.com',
  'fixupx.com',
]);

const BARE_ID_RE = /^\d{10,25}$/;
const STATUS_PATH_RE =
  /^\/(?:[A-Za-z0-9_]{1,30}\/status|i\/web\/status|i\/status|status)\/(\d{10,25})(?:\/(?:video|photo)\/\d+|\/analytics)?\/?$/i;
const HAS_SCHEME_RE = /^[a-zA-Z][a-zA-Z0-9+.-]*:\/\//;

const LEADING_WRAPPERS = new Set(['(', '[', '<', '"', "'"]);
const TRAILING_WRAPPERS = new Set([')', ']', '>', '"', "'", '.', ',', ';', '!', '?']);

function stripOuterWrappers(token) {
  let start = 0;
  let end = token.length;
  while (start < end && LEADING_WRAPPERS.has(token[start])) {
    start += 1;
  }
  while (end > start && TRAILING_WRAPPERS.has(token[end - 1])) {
    end -= 1;
  }
  return token.slice(start, end);
}

function normalizeHost(hostname) {
  const lower = hostname.toLowerCase();
  if (lower.startsWith('www.')) {
    return lower.slice(4);
  }
  return lower;
}

function startsWithAllowedHostAndSlash(value) {
  const lower = value.toLowerCase();
  for (const host of ALLOWED_HOSTS) {
    if (lower.startsWith(`${host}/`) || lower.startsWith(`www.${host}/`)) {
      return true;
    }
  }
  return false;
}

function tryExtractTweetIdFromToken(rawToken) {
  const cleaned = stripOuterWrappers(rawToken);
  if (!cleaned) {
    return null;
  }

  let candidate = cleaned;
  if (!HAS_SCHEME_RE.test(candidate)) {
    if (!startsWithAllowedHostAndSlash(candidate)) {
      return null;
    }
    candidate = `https://${candidate}`;
  }

  // Reject any '@' inside the authority substring (including empty userinfo like https://@x.com/...)
  const schemeSep = candidate.indexOf('://');
  if (schemeSep !== -1) {
    const afterScheme = candidate.slice(schemeSep + 3);
    const authorityEnd = afterScheme.search(/[/?#]/);
    const authority = authorityEnd === -1 ? afterScheme : afterScheme.slice(0, authorityEnd);
    if (authority.includes('@')) {
      return null;
    }
  }

  let parsed;
  try {
    parsed = new URL(candidate);
  } catch {
    return null;
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return null;
  }
  if (parsed.username !== '' || parsed.password !== '') {
    return null;
  }

  const host = normalizeHost(parsed.hostname);
  if (!ALLOWED_HOSTS.has(host)) {
    return null;
  }

  const match = STATUS_PATH_RE.exec(parsed.pathname);
  if (!match) {
    return null;
  }

  return match[1];
}

/**
 * Parses an X/Twitter post URL, mobile share string, or bare numeric ID.
 * Never scans inside query parameters, fragments, or foreign domain paths.
 *
 * @param {unknown} input
 * @returns {{ ok: true, tweetId: string } | { ok: false, code: 'EMPTY_INPUT' | 'INVALID_URL' }}
 */
function parseTweetInput(input) {
  if (typeof input !== 'string') {
    return { ok: false, code: 'EMPTY_INPUT' };
  }

  const trimmed = input.replace(/[\u200B-\u200D\uFEFF]/g, '').trim();
  if (!trimmed) {
    return { ok: false, code: 'EMPTY_INPUT' };
  }

  if (BARE_ID_RE.test(trimmed)) {
    return { ok: true, tweetId: trimmed };
  }

  const tokens = trimmed.split(/\s+/);
  for (const token of tokens) {
    const tweetId = tryExtractTweetIdFromToken(token);
    if (tweetId) {
      return { ok: true, tweetId };
    }
  }

  return { ok: false, code: 'INVALID_URL' };
}

module.exports = {
  ALLOWED_HOSTS,
  parseTweetInput,
};
