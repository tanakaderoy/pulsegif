'use strict';

const dns = require('node:dns');
const fs = require('node:fs');
const https = require('node:https');
const net = require('node:net');

const MAX_MP4_BYTES = 30 * 1024 * 1024;
const MAX_REDIRECTS = 3;
const IDLE_TIMEOUT_MS = 15_000;
const HEADER_TIMEOUT_MS = 20_000;
const TOTAL_TIMEOUT_MS = 25_000;
const TWIMG_SUBDOMAIN_RE = /^[a-z0-9-]+(?:\.[a-z0-9-]+)*\.twimg\.com$/;
const REDIRECT_STATUSES = new Set([301, 302, 303, 307, 308]);

class AppError extends Error {
  constructor(status, code, message, extra = {}) {
    super(message);
    this.name = 'AppError';
    this.status = status;
    this.code = code;
    this.retryAfter = extra.retryAfter || null;
  }
}

const ERROR_MESSAGES = Object.freeze({
  EMPTY_INPUT: 'Paste an X post link to get started.',
  INVALID_URL:
    'Copy a link from an X post (like x.com/…/status/…) and paste it here. You can also paste just the post ID.',
  INVALID_MEDIA_URL: "This media link isn't supported. Try fetching the X post again.",
  INVALID_PARAMETER: "Something in this request wasn't valid. Refresh and try again.",
  NOT_FOUND: "We couldn't find what you were looking for.",
  POST_RESTRICTED:
    'It may have been deleted, set to private, or restricted on X. PulseGIF only works with public posts.',
  POST_NOT_FOUND:
    'It may have been deleted, set to private, or restricted on X. PulseGIF only works with public posts.',
  PAYLOAD_TOO_LARGE: 'That request was too large to process.',
  NO_ANIMATED_MEDIA:
    'This post only contains text or still photos. Paste a post with a GIF or short video clip instead.',
  QUOTED_POST_UNAVAILABLE:
    "This post doesn't have a GIF of its own, and the quoted post may be deleted or private.",
  MEDIA_TOO_LARGE:
    'Its resolution or file size is higher than we can convert smoothly right now. You can still download the original video below.',
  OUTPUT_TOO_LARGE:
    'Try Compact for a smaller size, or download the original video below.',
  UNSUPPORTED_MEDIA:
    "This clip couldn't be converted. You can still try the original video below.",
  RATE_LIMITED:
    'Please wait a few seconds and try again. Everything stays free — we just pace requests so it stays fast for everyone.',
  UPSTREAM_UNAVAILABLE:
    'There may be a temporary connection hiccup. Please check your connection and try again in a moment.',
  SERVER_BUSY:
    'Please wait a few seconds and try again. Everything stays free — we just pace requests so it stays fast for everyone.',
  CONVERSION_TIMEOUT:
    'There may be a temporary connection hiccup. Please check your connection and try again in a moment.',
  INTERNAL_ERROR: 'Something went wrong on our end. Please try again in a moment.',
});

function appError(status, code, extra = {}) {
  return new AppError(status, code, ERROR_MESSAGES[code] || ERROR_MESSAGES.INTERNAL_ERROR, extra);
}

/**
 * Validates that rawUrl is an HTTPS URL pointing exclusively to video.twimg.com
 * or a valid *.twimg.com subdomain without credentials, unusual ports, or IP literals.
 */
function assertSafeTwimgUrl(rawUrl) {
  if (typeof rawUrl !== 'string' || !rawUrl.trim()) {
    throw appError(400, 'INVALID_MEDIA_URL');
  }

  const trimmed = rawUrl.trim();
  const schemeSep = trimmed.indexOf('://');
  if (schemeSep !== -1) {
    const afterScheme = trimmed.slice(schemeSep + 3);
    const authorityEnd = afterScheme.search(/[/?#]/);
    const authority = authorityEnd === -1 ? afterScheme : afterScheme.slice(0, authorityEnd);
    if (authority.includes('@')) {
      throw appError(400, 'INVALID_MEDIA_URL');
    }
  }

  let parsed;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw appError(400, 'INVALID_MEDIA_URL');
  }

  if (parsed.protocol !== 'https:') {
    throw appError(400, 'INVALID_MEDIA_URL');
  }
  if (parsed.username !== '' || parsed.password !== '') {
    throw appError(400, 'INVALID_MEDIA_URL');
  }
  if (parsed.port !== '' && parsed.port !== '443') {
    throw appError(400, 'INVALID_MEDIA_URL');
  }

  const host = parsed.hostname.toLowerCase();
  const bareHost = host.startsWith('[') && host.endsWith(']') ? host.slice(1, -1) : host;
  if (!bareHost || net.isIP(bareHost) !== 0) {
    throw appError(400, 'INVALID_MEDIA_URL');
  }

  const isAllowed =
    bareHost === 'video.twimg.com' ||
    (bareHost.endsWith('.twimg.com') && TWIMG_SUBDOMAIN_RE.test(bareHost));
  if (!isAllowed) {
    throw appError(400, 'INVALID_MEDIA_URL');
  }

  return parsed;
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

function isPublicIpv4Octets(octets) {
  const [a, b, c] = octets;
  if (a === 0) return false; // 0.0.0.0/8
  if (a === 10) return false; // 10.0.0.0/8
  if (a === 100 && b >= 64 && b <= 127) return false; // 100.64.0.0/10
  if (a === 127) return false; // 127.0.0.0/8
  if (a === 169 && b === 254) return false; // 169.254.0.0/16 (metadata/link-local)
  if (a === 172 && b >= 16 && b <= 31) return false; // 172.16.0.0/12
  if (a === 192 && b === 0 && c === 0) return false; // 192.0.0.0/24
  if (a === 192 && b === 0 && c === 2) return false; // 192.0.2.0/24 (TEST-NET-1)
  if (a === 192 && b === 168) return false; // 192.168.0.0/16
  if (a === 198 && (b === 18 || b === 19)) return false; // 198.18.0.0/15
  if (a === 198 && b === 51 && c === 100) return false; // 198.51.100.0/24 (TEST-NET-2)
  if (a === 203 && b === 0 && c === 113) return false; // 203.0.113.0/24 (TEST-NET-3)
  if (a >= 224) return false; // 224.0.0.0/4 multicast + 240.0.0.0/4 reserved
  return true;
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

function isPublicIp(address) {
  if (typeof address !== 'string' || !address) {
    return false;
  }
  const version = net.isIP(address);
  if (version === 4) {
    const octets = parseIpv4Octets(address);
    return octets ? isPublicIpv4Octets(octets) : false;
  }
  if (version === 6) {
    const h = parseIpv6Hextets(address);
    if (!h) return false;

    const allZeroPrefix =
      h[0] === 0 && h[1] === 0 && h[2] === 0 && h[3] === 0 && h[4] === 0 && h[5] === 0;
    if (allZeroPrefix) return false; // ::, ::1, and deprecated IPv4-compatible ::/96

    const isV4Mapped =
      h[0] === 0 && h[1] === 0 && h[2] === 0 && h[3] === 0 && h[4] === 0 && h[5] === 0xffff;
    if (isV4Mapped) {
      const octets = [
        (h[6] >> 8) & 0xff,
        h[6] & 0xff,
        (h[7] >> 8) & 0xff,
        h[7] & 0xff,
      ];
      return isPublicIpv4Octets(octets);
    }

    if ((h[0] & 0xfe00) === 0xfc00) return false; // fc00::/7 unique local
    if ((h[0] & 0xffc0) === 0xfe80) return false; // fe80::/10 link-local
    if ((h[0] & 0xff00) === 0xff00) return false; // ff00::/8 multicast
    if (h[0] === 0x0064 && h[1] === 0xff9b) return false; // NAT64 64:ff9b::/96 & 64:ff9b:1::/48
    if (h[0] === 0x0100 && h[1] === 0 && h[2] === 0 && h[3] === 0) return false; // discard 100::/64
    if (h[0] === 0x2001 && h[1] === 0x0000) return false; // Teredo 2001:0000::/32
    if (h[0] === 0x2001 && h[1] === 0x0db8) return false; // Documentation 2001:db8::/32
    if (h[0] === 0x2002) return false; // 6to4 2002::/16

    return true;
  }
  return false;
}

function createPinnedLookup(dnsLookup = dns.lookup) {
  return (hostname, options, callback) => {
    const cb = typeof options === 'function' ? options : callback;
    const opts = typeof options === 'function' ? {} : options || {};
    dnsLookup(hostname, { all: true, verbatim: true }, (err, addresses) => {
      if (err) {
        cb(err);
        return;
      }
      if (!Array.isArray(addresses) || addresses.length === 0) {
        cb(appError(400, 'INVALID_MEDIA_URL'));
        return;
      }
      for (const entry of addresses) {
        if (!entry || !isPublicIp(entry.address)) {
          cb(appError(400, 'INVALID_MEDIA_URL'));
          return;
        }
      }
      if (opts.all) {
        cb(null, addresses);
        return;
      }
      cb(null, addresses[0].address, addresses[0].family);
    });
  };
}

function isAllowedMediaContentType(rawHeader) {
  if (!rawHeader || typeof rawHeader !== 'string') {
    return false;
  }
  const mime = rawHeader.split(';')[0].trim().toLowerCase();
  return mime.startsWith('video/') || mime === 'application/octet-stream';
}

function hasFtypSignature(buf) {
  return buf.length >= 8 && buf.subarray(4, 8).toString('ascii') === 'ftyp';
}

async function verifyFileFtyp(filePath) {
  const handle = await fs.promises.open(filePath, 'r');
  try {
    const header = Buffer.alloc(8);
    const { bytesRead } = await handle.read(header, 0, 8, 0);
    return bytesRead === 8 && hasFtypSignature(header);
  } finally {
    await handle.close();
  }
}

function performSafeMediaRequest(
  initialUrl,
  { signal, dnsLookup = dns.lookup, requestFn = https.request, totalTimeoutMs = HEADER_TIMEOUT_MS } = {},
) {
  return new Promise((resolve, reject) => {
    let settled = false;
    let activeReq = null;
    let activeRes = null;

    const finishError = (err) => {
      if (settled) return;
      settled = true;
      clearTimeout(wallTimer);
      if (signal) {
        signal.removeEventListener('abort', onAbort);
      }
      if (activeRes && !activeRes.destroyed) activeRes.destroy();
      if (activeReq && !activeReq.destroyed) activeReq.destroy();
      reject(err);
    };

    const onAbort = () => {
      finishError(appError(502, 'UPSTREAM_UNAVAILABLE'));
    };

    if (signal?.aborted) {
      finishError(appError(502, 'UPSTREAM_UNAVAILABLE'));
      return;
    }
    if (signal) {
      signal.addEventListener('abort', onAbort, { once: true });
    }

    const wallTimer = setTimeout(() => {
      finishError(appError(504, 'CONVERSION_TIMEOUT'));
    }, totalTimeoutMs);
    if (typeof wallTimer.unref === 'function') wallTimer.unref();

    const attempt = (targetUrl, hops) => {
      let parsed;
      try {
        parsed = assertSafeTwimgUrl(targetUrl);
      } catch (err) {
        finishError(err);
        return;
      }

      const req = requestFn(
        {
          protocol: parsed.protocol,
          hostname: parsed.hostname,
          port: 443,
          path: `${parsed.pathname}${parsed.search}`,
          method: 'GET',
          servername: parsed.hostname,
          lookup: createPinnedLookup(dnsLookup),
          headers: {
            'User-Agent': 'Mozilla/5.0 (compatible; PulseGif/1.0)',
            Accept: 'video/mp4,video/*,application/octet-stream',
          },
          timeout: IDLE_TIMEOUT_MS,
        },
        (res) => {
          activeRes = res;
          const status = res.statusCode || 0;

          if (REDIRECT_STATUSES.has(status)) {
            const location = res.headers.location;
            res.resume();
            res.destroy();
            activeRes = null;
            if (!location || hops >= MAX_REDIRECTS) {
              finishError(appError(400, 'INVALID_MEDIA_URL'));
              return;
            }
            let nextUrl;
            try {
              nextUrl = new URL(location, parsed).toString();
            } catch {
              finishError(appError(400, 'INVALID_MEDIA_URL'));
              return;
            }
            attempt(nextUrl, hops + 1);
            return;
          }

          if (status !== 200) {
            res.resume();
            res.destroy();
            if (status === 404) {
              finishError(appError(404, 'POST_NOT_FOUND'));
            } else if (status === 403 || status === 401) {
              finishError(appError(403, 'POST_RESTRICTED'));
            } else if (status === 429) {
              finishError(appError(429, 'RATE_LIMITED'));
            } else {
              finishError(appError(502, 'UPSTREAM_UNAVAILABLE'));
            }
            return;
          }

          if (!isAllowedMediaContentType(res.headers['content-type'])) {
            res.resume();
            res.destroy();
            finishError(appError(422, 'UNSUPPORTED_MEDIA'));
            return;
          }

          const rawLen = res.headers['content-length'];
          if (rawLen !== undefined) {
            const parsedLen = Number(rawLen);
            if (!Number.isFinite(parsedLen) || parsedLen < 0) {
              res.resume();
              res.destroy();
              finishError(appError(502, 'UPSTREAM_UNAVAILABLE'));
              return;
            }
            if (parsedLen > MAX_MP4_BYTES) {
              res.resume();
              res.destroy();
              finishError(appError(422, 'MEDIA_TOO_LARGE'));
              return;
            }
          }

          if (settled) {
            res.destroy();
            return;
          }
          settled = true;
          clearTimeout(wallTimer);
          if (signal) {
            signal.removeEventListener('abort', onAbort);
          }
          resolve({ req, res, parsedUrl: parsed });
        },
      );

      activeReq = req;
      req.setTimeout(IDLE_TIMEOUT_MS, () => {
        finishError(appError(504, 'CONVERSION_TIMEOUT'));
      });
      req.on('error', (err) => {
        if (err instanceof AppError) {
          finishError(err);
          return;
        }
        finishError(appError(502, 'UPSTREAM_UNAVAILABLE'));
      });
      req.end();
    };

    attempt(initialUrl, 0);
  });
}

async function downloadTwimgToFile(initialUrl, destPath, options = {}) {
  const { req, res } = await performSafeMediaRequest(initialUrl, options);
  const { signal } = options;

  return new Promise((resolve, reject) => {
    let bytesReceived = 0;
    let settled = false;
    let idleTimer = null;
    const out = fs.createWriteStream(destPath, { flags: 'w' });

    const resetIdleTimer = () => {
      if (idleTimer) clearTimeout(idleTimer);
      idleTimer = setTimeout(() => {
        fail(appError(504, 'CONVERSION_TIMEOUT'));
      }, IDLE_TIMEOUT_MS);
      if (typeof idleTimer.unref === 'function') idleTimer.unref();
    };

    const wallTimer = setTimeout(() => {
      fail(appError(504, 'CONVERSION_TIMEOUT'));
    }, TOTAL_TIMEOUT_MS);
    if (typeof wallTimer.unref === 'function') wallTimer.unref();

    const clearTimers = () => {
      clearTimeout(wallTimer);
      if (idleTimer) {
        clearTimeout(idleTimer);
        idleTimer = null;
      }
    };

    const fail = (err) => {
      if (settled) return;
      settled = true;
      clearTimers();
      if (signal) signal.removeEventListener('abort', onAbort);
      res.unpipe(out);
      if (!res.destroyed) res.destroy();
      if (!req.destroyed) req.destroy();
      out.destroy();
      fs.promises
        .rm(destPath, { force: true })
        .catch(() => {})
        .finally(() => reject(err));
    };

    const onAbort = () => fail(appError(502, 'UPSTREAM_UNAVAILABLE'));
    if (signal?.aborted) {
      fail(appError(502, 'UPSTREAM_UNAVAILABLE'));
      return;
    }
    if (signal) signal.addEventListener('abort', onAbort, { once: true });

    resetIdleTimer();
    res.on('data', (chunk) => {
      resetIdleTimer();
      bytesReceived += chunk.length;
      if (bytesReceived > MAX_MP4_BYTES) {
        fail(appError(422, 'MEDIA_TOO_LARGE'));
      }
    });

    res.on('error', () => fail(appError(502, 'UPSTREAM_UNAVAILABLE')));
    out.on('error', () => fail(appError(500, 'INTERNAL_ERROR')));

    out.on('finish', async () => {
      if (settled) return;
      clearTimers();
      if (signal) signal.removeEventListener('abort', onAbort);
      try {
        const isMp4 = await verifyFileFtyp(destPath);
        if (!isMp4) {
          await fs.promises.rm(destPath, { force: true });
          settled = true;
          reject(appError(422, 'UNSUPPORTED_MEDIA'));
          return;
        }
        settled = true;
        resolve({ bytes: bytesReceived });
      } catch {
        await fs.promises.rm(destPath, { force: true }).catch(() => {});
        settled = true;
        reject(appError(500, 'INTERNAL_ERROR'));
      }
    });

    res.pipe(out);
  });
}

async function proxyTwimgStream(initialUrl, clientRes, { filename, signal, ...options } = {}) {
  const { req, res: upstreamRes } = await performSafeMediaRequest(initialUrl, {
    ...options,
    signal,
  });

  return new Promise((resolve, reject) => {
    let settled = false;
    let headerSent = false;
    let bytesReceived = 0;
    let initialChunks = [];
    let initialBytes = 0;
    let idleTimer = null;
    let onDrain = null;

    const resetIdleTimer = () => {
      if (idleTimer) clearTimeout(idleTimer);
      idleTimer = setTimeout(() => {
        fail(appError(504, 'CONVERSION_TIMEOUT'));
      }, IDLE_TIMEOUT_MS);
      if (typeof idleTimer.unref === 'function') idleTimer.unref();
    };

    const cleanup = () => {
      clearTimeout(wallTimer);
      if (idleTimer) {
        clearTimeout(idleTimer);
        idleTimer = null;
      }
      if (signal) signal.removeEventListener('abort', onAbort);
      if (onDrain) {
        clientRes.removeListener('drain', onDrain);
        onDrain = null;
      }
      clientRes.removeListener('close', onClientClose);
    };

    const fail = (err) => {
      if (settled) return;
      settled = true;
      cleanup();
      if (!upstreamRes.destroyed) upstreamRes.destroy();
      if (!req.destroyed) req.destroy();
      if (!headerSent && !clientRes.headersSent) {
        reject(err);
      } else {
        if (!clientRes.destroyed) clientRes.destroy();
        resolve({ bytes: bytesReceived });
      }
    };

    const onAbort = () => fail(appError(502, 'UPSTREAM_UNAVAILABLE'));
    const onClientClose = () => {
      if (!clientRes.writableEnded) {
        fail(appError(502, 'UPSTREAM_UNAVAILABLE'));
      }
    };

    const wallTimer = setTimeout(() => fail(appError(504, 'CONVERSION_TIMEOUT')), TOTAL_TIMEOUT_MS);
    if (typeof wallTimer.unref === 'function') wallTimer.unref();

    if (signal) signal.addEventListener('abort', onAbort, { once: true });
    clientRes.on('close', onClientClose);
    resetIdleTimer();

    const writeMp4Headers = () => {
      headerSent = true;
      clientRes.status(200);
      clientRes.setHeader('Content-Type', 'video/mp4');
      clientRes.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
      clientRes.setHeader('Cache-Control', 'no-store');
      if (upstreamRes.headers['content-length']) {
        clientRes.setHeader('Content-Length', upstreamRes.headers['content-length']);
      }
    };

    upstreamRes.on('data', (chunk) => {
      resetIdleTimer();
      bytesReceived += chunk.length;
      if (bytesReceived > MAX_MP4_BYTES) {
        fail(appError(422, 'MEDIA_TOO_LARGE'));
        return;
      }

      if (!headerSent) {
        initialChunks.push(chunk);
        initialBytes += chunk.length;
        if (initialBytes < 8) {
          return;
        }
        const merged = Buffer.concat(initialChunks);
        initialChunks = [];
        if (!hasFtypSignature(merged)) {
          fail(appError(422, 'UNSUPPORTED_MEDIA'));
          return;
        }
        writeMp4Headers();
        clientRes.write(merged);
        return;
      }

      if (!clientRes.write(chunk)) {
        upstreamRes.pause();
        if (onDrain) clientRes.removeListener('drain', onDrain);
        onDrain = () => {
          onDrain = null;
          if (!upstreamRes.destroyed) upstreamRes.resume();
        };
        clientRes.once('drain', onDrain);
      }
    });

    upstreamRes.on('end', () => {
      if (settled) return;
      if (!headerSent) {
        fail(appError(422, 'UNSUPPORTED_MEDIA'));
        return;
      }
      settled = true;
      cleanup();
      clientRes.end();
      resolve({ bytes: bytesReceived });
    });

    upstreamRes.on('error', () => fail(appError(502, 'UPSTREAM_UNAVAILABLE')));
    clientRes.on('error', () => fail(appError(502, 'UPSTREAM_UNAVAILABLE')));
  });
}

module.exports = {
  AppError,
  ERROR_MESSAGES,
  MAX_MP4_BYTES,
  MAX_REDIRECTS,
  appError,
  assertSafeTwimgUrl,
  createPinnedLookup,
  downloadTwimgToFile,
  hasFtypSignature,
  isPublicIp,
  performSafeMediaRequest,
  proxyTwimgStream,
};
