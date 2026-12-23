'use strict';

const { spawn } = require('node:child_process');
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const ffmpegStatic = require('ffmpeg-static');
const { appError, downloadTwimgToFile } = require('./ssrf');
const { sanitizeHandle } = require('./resolver');
const { createLogger } = require('./logger');

const TMP_DIR = os.tmpdir();
const TMP_PREFIX = 'xgif-';
const MAX_CONCURRENT_FFMPEG = 2;
const MAX_QUEUE_SLOTS = 2;
const QUEUE_WAIT_MS = 10_000;
const PASS_TIMEOUT_MS = 25_000;
const TOTAL_CONVERT_TIMEOUT_MS = 35_000;
const MAX_GIF_BYTES = 40 * 1024 * 1024;
const MAX_STDERR_BYTES = 4096;

const PRESET_CONFIG = Object.freeze({
  original: Object.freeze({
    filter:
      "select='isnan(prev_selected_t)+gte(t-prev_selected_t,0.05)',scale='if(gt(iw,ih),min(860,iw),-2)':'if(gt(iw,ih),-2,min(860,ih))':flags=lanczos",
    palettegen: 'palettegen=stats_mode=diff',
    paletteuse: 'paletteuse=dither=bayer:bayer_scale=5:diff_mode=rectangle',
  }),
  compact: Object.freeze({
    filter:
      "select='isnan(prev_selected_t)+gte(t-prev_selected_t,0.0833)',scale='if(gt(iw,ih),min(400,max(min(iw,160),trunc(iw*0.75/2)*2)),-2)':'if(gt(iw,ih),-2,min(400,max(min(ih,160),trunc(ih*0.75/2)*2)))':flags=lanczos",
    palettegen: 'palettegen=max_colors=128:stats_mode=diff',
    paletteuse: 'paletteuse=dither=bayer:bayer_scale=3:diff_mode=rectangle',
  }),
});

const QUALITY_FILTERS = Object.freeze({
  original: PRESET_CONFIG.original.filter,
  compact: PRESET_CONFIG.compact.filter,
});

const DURATION_CAPS = Object.freeze({
  gif: 20,
  video: 15,
});

function inferMediaType(mp4Url, explicitType) {
  if (explicitType === 'gif' || explicitType === 'video') {
    return explicitType;
  }
  try {
    const parsed = new URL(mp4Url);
    if (parsed.pathname.startsWith('/tweet_video/')) {
      return 'gif';
    }
  } catch {
    // Fall through to safer default
  }
  return 'video';
}

function buildDownloadFilename({
  authorHandle,
  tweetId,
  index = 0,
  total = 1,
  quality = 'original',
  format = 'gif',
}) {
  const safeHandle = sanitizeHandle(authorHandle);
  const safeId =
    typeof tweetId === 'string' && /^\d{1,25}$/.test(tweetId.trim())
      ? tweetId.trim()
      : 'clip';
  const safeIndex = Number.isInteger(index) && index >= 0 ? index : 0;
  const safeTotal = Number.isInteger(total) && total >= 1 ? total : 1;
  const ext = format === 'mp4' ? 'mp4' : 'gif';
  const itemPart = safeTotal > 1 ? `-${safeIndex + 1}` : '';
  const qualityPart = ext === 'gif' && quality === 'compact' ? '-compact' : '';
  return `pulsegif-${safeHandle}-${safeId}${itemPart}${qualityPart}.${ext}`;
}

async function readGifDimensions(gifPath) {
  const handle = await fs.promises.open(gifPath, 'r');
  try {
    const buf = Buffer.alloc(10);
    const { bytesRead } = await handle.read(buf, 0, 10, 0);
    if (bytesRead < 10) {
      throw appError(422, 'UNSUPPORTED_MEDIA');
    }
    const sig = buf.subarray(0, 6).toString('ascii');
    if (sig !== 'GIF89a' && sig !== 'GIF87a') {
      throw appError(422, 'UNSUPPORTED_MEDIA');
    }
    const width = buf.readUInt16LE(6);
    const height = buf.readUInt16LE(8);
    if (width <= 0 || height <= 0) {
      throw appError(422, 'UNSUPPORTED_MEDIA');
    }
    return { width, height };
  } finally {
    await handle.close();
  }
}

async function removeFiles(paths) {
  await Promise.allSettled(
    paths.filter(Boolean).map((p) => fs.promises.rm(p, { force: true })),
  );
}

async function cleanupOrphanTempFiles(tmpDir = TMP_DIR) {
  try {
    const entries = await fs.promises.readdir(tmpDir);
    const targets = entries
      .filter((name) => name.startsWith(TMP_PREFIX))
      .map((name) => path.join(tmpDir, name));
    await removeFiles(targets);
  } catch {
    // Best-effort cleanup
  }
}

function createConverterPool({
  ffmpegPath = ffmpegStatic,
  maxConcurrent = MAX_CONCURRENT_FFMPEG,
  maxQueue = MAX_QUEUE_SLOTS,
  queueWaitMs = QUEUE_WAIT_MS,
  tmpDir = TMP_DIR,
  downloadFn = downloadTwimgToFile,
  logger = createLogger(),
} = {}) {
  let activeCount = 0;
  const waitQueue = [];
  const activeChildren = new Set();

  function acquireSlot(signal) {
    if (signal?.aborted) {
      return Promise.reject(appError(502, 'UPSTREAM_UNAVAILABLE'));
    }
    if (activeCount < maxConcurrent) {
      activeCount += 1;
      return Promise.resolve();
    }
    if (waitQueue.length >= maxQueue) {
      return Promise.reject(appError(503, 'SERVER_BUSY', { retryAfter: 5 }));
    }
    return new Promise((resolve, reject) => {
      const cleanupWaiter = () => {
        clearTimeout(timer);
        if (signal) signal.removeEventListener('abort', onAbort);
      };
      const waiter = {
        resolve: () => {
          cleanupWaiter();
          resolve();
        },
        reject: (err) => {
          cleanupWaiter();
          reject(err);
        },
      };
      const removeFromQueue = () => {
        const idx = waitQueue.indexOf(waiter);
        if (idx !== -1) {
          waitQueue.splice(idx, 1);
        }
      };
      const onAbort = () => {
        removeFromQueue();
        waiter.reject(appError(502, 'UPSTREAM_UNAVAILABLE'));
      };
      const timer = setTimeout(() => {
        removeFromQueue();
        waiter.reject(appError(503, 'SERVER_BUSY', { retryAfter: 5 }));
      }, queueWaitMs);
      if (typeof timer.unref === 'function') timer.unref();
      if (signal) signal.addEventListener('abort', onAbort, { once: true });
      waitQueue.push(waiter);
    });
  }

  function releaseSlot() {
    if (waitQueue.length > 0) {
      const next = waitQueue.shift();
      next.resolve();
      return;
    }
    activeCount = Math.max(0, activeCount - 1);
  }

  function runFfmpeg(args, { timeoutMs, signal }) {
    if (signal?.aborted) {
      return Promise.reject(appError(502, 'UPSTREAM_UNAVAILABLE'));
    }

    return new Promise((resolve, reject) => {
      let settled = false;
      let timedOut = false;
      let aborted = false;
      let reapFallbackTimer = null;
      let stderrBuf = Buffer.alloc(0);

      const child = spawn(ffmpegPath, args, {
        shell: false,
        stdio: ['ignore', 'ignore', 'pipe'],
      });
      activeChildren.add(child);

      const done = (err) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        if (reapFallbackTimer) clearTimeout(reapFallbackTimer);
        activeChildren.delete(child);
        if (signal) signal.removeEventListener('abort', onAbort);
        if (err) {
          reject(err);
        } else {
          resolve();
        }
      };

      const killAndWait = (err) => {
        try {
          child.kill('SIGKILL');
        } catch {
          done(err);
          return;
        }
        if (!reapFallbackTimer) {
          reapFallbackTimer = setTimeout(() => done(err), 1500);
          if (typeof reapFallbackTimer.unref === 'function') reapFallbackTimer.unref();
        }
      };

      const onAbort = () => {
        aborted = true;
        killAndWait(appError(502, 'UPSTREAM_UNAVAILABLE'));
      };

      if (signal) {
        signal.addEventListener('abort', onAbort, { once: true });
      }

      const timer = setTimeout(() => {
        timedOut = true;
        killAndWait(appError(504, 'CONVERSION_TIMEOUT'));
      }, timeoutMs);
      if (typeof timer.unref === 'function') timer.unref();

      child.stderr.on('data', (chunk) => {
        const merged = Buffer.concat([stderrBuf, chunk]);
        stderrBuf = merged.length > MAX_STDERR_BYTES
          ? merged.subarray(merged.length - MAX_STDERR_BYTES)
          : merged;
      });

      child.on('error', () => {
        done(appError(500, 'INTERNAL_ERROR'));
      });

      child.on('close', (code) => {
        if (aborted) {
          done(appError(502, 'UPSTREAM_UNAVAILABLE'));
          return;
        }
        if (timedOut) {
          done(appError(504, 'CONVERSION_TIMEOUT'));
          return;
        }
        if (code !== 0) {
          const msg = stderrBuf.toString('utf8').trim();
          if (msg) {
            const safeMsg = msg
              .replace(/https?:\/\/\S+/gi, '[redacted-url]')
              .replace(/xgif-[0-9a-f-]+/gi, '[tmp-file]')
              .slice(0, 500);
            logger.warn('media conversion failed', { code, detail: safeMsg });
          }
          done(appError(422, 'UNSUPPORTED_MEDIA'));
          return;
        }
        done(null);
      });
    });
  }

  async function convertMp4FileToGif(inPath, { quality = 'original', type = 'video', signal } = {}) {
    const preset = quality === 'compact' ? 'compact' : 'original';
    const presetCfg = PRESET_CONFIG[preset];
    const capSec = DURATION_CAPS[type === 'gif' ? 'gif' : 'video'];
    const uuid = crypto.randomUUID();
    const palettePath = path.join(tmpDir, `${TMP_PREFIX}${uuid}.png`);
    const outPath = path.join(tmpDir, `${TMP_PREFIX}${uuid}.gif`);

    const startedAt = Date.now();
    let keepOutput = false;

    try {
      // Pass 1: Diff-weighted global palette (zero decoded frame buffering)
      const pass1Args = [
        '-y',
        '-nostdin',
        '-hide_banner',
        '-loglevel',
        'error',
        '-threads',
        '1',
        '-t',
        String(capSec),
        '-protocol_whitelist',
        'file',
        '-i',
        inPath,
        '-vf',
        `${presetCfg.filter},${presetCfg.palettegen}`,
        palettePath,
      ];
      await runFfmpeg(pass1Args, { timeoutMs: PASS_TIMEOUT_MS, signal });

      const remainingMs = TOTAL_CONVERT_TIMEOUT_MS - (Date.now() - startedAt);
      if (remainingMs <= 1000) {
        throw appError(504, 'CONVERSION_TIMEOUT');
      }

      // Pass 2: Bayer-dithered, rectangle-diff VFR infinite looping GIF
      const pass2Args = [
        '-y',
        '-nostdin',
        '-hide_banner',
        '-loglevel',
        'error',
        '-threads',
        '1',
        '-t',
        String(capSec),
        '-protocol_whitelist',
        'file',
        '-i',
        inPath,
        '-protocol_whitelist',
        'file',
        '-i',
        palettePath,
        '-lavfi',
        `${presetCfg.filter} [x]; [x][1:v] ${presetCfg.paletteuse}`,
        '-fps_mode',
        'vfr',
        '-loop',
        '0',
        outPath,
      ];
      await runFfmpeg(pass2Args, {
        timeoutMs: Math.min(PASS_TIMEOUT_MS, remainingMs),
        signal,
      });

      const stat = await fs.promises.stat(outPath);
      if (stat.size <= 0) {
        throw appError(422, 'UNSUPPORTED_MEDIA');
      }
      if (stat.size > MAX_GIF_BYTES) {
        throw appError(422, 'OUTPUT_TOO_LARGE');
      }

      const { width, height } = await readGifDimensions(outPath);
      keepOutput = true;

      let cleaned = false;
      const cleanup = () => {
        if (cleaned) return Promise.resolve();
        cleaned = true;
        return fs.promises.rm(outPath, { force: true }).catch(() => {});
      };

      return {
        outPath,
        bytes: stat.size,
        width,
        height,
        cleanup,
      };
    } finally {
      // Immediately reclaim palette (and output on error) before streaming starts
      const toRemove = keepOutput ? [palettePath] : [palettePath, outPath];
      await removeFiles(toRemove);
    }
  }

  async function convertRemoteMp4ToGif({
    mp4Url,
    quality = 'original',
    type,
    signal,
    dnsLookup,
    requestFn,
  }) {
    await acquireSlot(signal);
    const uuid = crypto.randomUUID();
    const inPath = path.join(tmpDir, `${TMP_PREFIX}${uuid}.mp4`);

    try {
      const resolvedType = inferMediaType(mp4Url, type);
      await downloadFn(mp4Url, inPath, { signal, dnsLookup, requestFn });
      const result = await convertMp4FileToGif(inPath, {
        quality,
        type: resolvedType,
        signal,
      });
      return result;
    } finally {
      // Reclaim input MP4 immediately before streaming GIF response
      await removeFiles([inPath]);
      releaseSlot();
    }
  }

  function killAllActive() {
    while (waitQueue.length > 0) {
      const waiter = waitQueue.shift();
      waiter.reject(appError(503, 'SERVER_BUSY', { retryAfter: 5 }));
    }
    for (const child of activeChildren) {
      try {
        child.kill('SIGKILL');
      } catch {
        // Ignore
      }
    }
    activeChildren.clear();
  }

  async function isFfmpegAvailable() {
    if (!ffmpegPath || typeof ffmpegPath !== 'string') {
      return false;
    }
    try {
      await fs.promises.access(ffmpegPath, fs.constants.X_OK);
      return true;
    } catch {
      return false;
    }
  }

  return {
    convertMp4FileToGif,
    convertRemoteMp4ToGif,
    isFfmpegAvailable,
    killAllActive,
    getStats: () => ({ activeCount, queuedCount: waitQueue.length }),
  };
}

module.exports = {
  MAX_CONCURRENT_FFMPEG,
  MAX_GIF_BYTES,
  QUALITY_FILTERS,
  TMP_PREFIX,
  buildDownloadFilename,
  cleanupOrphanTempFiles,
  createConverterPool,
  inferMediaType,
  readGifDimensions,
};
