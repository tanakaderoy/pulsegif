'use strict';

const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const { EventEmitter } = require('node:events');
const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const { PassThrough } = require('node:stream');
const test = require('node:test');
const ffmpegStatic = require('ffmpeg-static');

const { parseTweetInput } = require('../src/url-parser');
const {
  ERROR_MESSAGES,
  MAX_MEDIA_URL_LENGTH,
  MAX_MP4_BYTES,
  assertSafeTwimgUrl,
  createPinnedLookup,
  downloadTwimgToFile,
  isPublicIp,
  performSafeMediaRequest,
  proxyTwimgStream,
} = require('../src/ssrf');
const { createResolveCache, resolveTweetMedia } = require('../src/resolver');
const {
  TMP_PREFIX,
  buildDownloadFilename,
  createConverterPool,
  readGifDimensions,
} = require('../src/converter');
const {
  CONTENT_SECURITY_POLICY,
  HSTS_HEADER_VALUE,
  PERMISSIONS_POLICY,
  createAbuseTracker,
  extractClientIp,
  isScannerProbe,
  normalizeClientKey,
} = require('../src/security');
const { createLogger, extractTraceId } = require('../src/logger');
const { classifyUserAgent, isLikelyBot, visitorHash } = require('../src/visitor');
const { DEFAULT_APK_RELEASE_URL, createApp } = require('../server');

const CANONICAL_VECTORS = [
  ['https://x.com/KW7MD8FEWT7lMXx/status/1773005814061511090', '1773005814061511090'],
  [
    'http://www.twitter.com/user_1/status/1773005814061511090/video/1?s=20&t=Abc#top',
    '1773005814061511090',
  ],
  ['mobile.twitter.com/i/web/status/1773005814061511090', '1773005814061511090'],
  ['https://mobile.x.com/status/1773005814061511090/', '1773005814061511090'],
  ['https://fxtwitter.com/user/status/1773005814061511090/photo/1', '1773005814061511090'],
  ['https://vxtwitter.com/user/status/1773005814061511090?s=46', '1773005814061511090'],
  ['https://fixupx.com/user/status/1773005814061511090', '1773005814061511090'],
  [
    'Love this clip 😂\nhttps://x.com/user/status/1773005814061511090?s=20&t=xyz.',
    '1773005814061511090',
  ],
  ['  1773005814061511090  ', '1773005814061511090'],
  ['2025', null],
  ['123456789', null],
  ['https://evil-x.com/user/status/1773005814061511090', null],
  ['https://notx.com/user/status/1773005814061511090', null],
  ['https://x.com.evil.com/user/status/1773005814061511090', null],
  ['https://evil.com@x.com/user/status/1773005814061511090', null],
  ['https://example.com/?next=https://x.com/user/status/1773005814061511090', null],
];

test('URL parser matches all 16 canonical parity vectors and rejects empty @ userinfo', () => {
  for (const [input, expected] of CANONICAL_VECTORS) {
    const res = parseTweetInput(input);
    if (expected === null) {
      assert.equal(res.ok, false, `Expected reject for: ${input}`);
      assert.equal(res.code, 'INVALID_URL');
    } else {
      assert.equal(res.ok, true, `Expected match for: ${input}`);
      assert.equal(res.tweetId, expected);
    }
  }
  assert.deepEqual(parseTweetInput('https://@x.com/u/status/1773005814061511090'), {
    ok: false,
    code: 'INVALID_URL',
  });
  assert.deepEqual(parseTweetInput('   '), { ok: false, code: 'EMPTY_INPUT' });
  assert.deepEqual(parseTweetInput(''), { ok: false, code: 'EMPTY_INPUT' });
  assert.deepEqual(
    parseTweetInput('\u200B\uFEFFhttps://x.com/u/status/1773005814061511090\u200C\u200D'),
    { ok: true, tweetId: '1773005814061511090' },
  );
  assert.deepEqual(parseTweetInput('\u200B1773005814061511090\uFEFF'), {
    ok: true,
    tweetId: '1773005814061511090',
  });
});

test('SSRF guards validate twimg hosts, reject @ delimiter, and block all private/special IPs', () => {
  assert.equal(
    assertSafeTwimgUrl('https://video.twimg.com/tweet_video/Abc.mp4').hostname,
    'video.twimg.com',
  );
  assert.equal(
    assertSafeTwimgUrl('https://video-cf.twimg.com/ext_tw_video/1/pu/vid/x.mp4').hostname,
    'video-cf.twimg.com',
  );

  const badUrls = [
    'http://video.twimg.com/tweet_video/a.mp4',
    'https://user:pass@video.twimg.com/tweet_video/a.mp4',
    'https://@video.twimg.com/tweet_video/a.mp4',
    'https://video.twimg.com:8443/tweet_video/a.mp4',
    'https://169.254.169.254/latest/meta-data/',
    'https://127.0.0.1/a.mp4',
    'https://[::1]/a.mp4',
    'https://evil-twimg.com/a.mp4',
    'https://twimg.com/a.mp4',
    'https://video.twimg.com.evil.com/a.mp4',
    'file:///etc/passwd',
  ];
  for (const bad of badUrls) {
    assert.throws(() => assertSafeTwimgUrl(bad), { code: 'INVALID_MEDIA_URL' }, bad);
  }

  assert.equal(isPublicIp('151.101.1.69'), true);
  assert.equal(isPublicIp('2606:2800:220:1:248:1893:25c8:1946'), true);

  const privateIps = [
    '0.0.0.0',
    '10.0.0.1',
    '100.64.0.1',
    '127.0.0.1',
    '169.254.169.254',
    '172.16.0.1',
    '192.0.0.1',
    '192.0.2.1',
    '192.168.1.10',
    '198.18.0.1',
    '198.51.100.1',
    '203.0.113.1',
    '224.0.0.1',
    '240.0.0.1',
    '::',
    '::1',
    '::127.0.0.1',
    '::169.254.169.254',
    'fc00::1',
    'fd12:3456::1',
    'fe80::1',
    'ff02::1',
    '64:ff9b::1',
    '64:ff9b:1::1',
    '100::1',
    '2001:0000::1',
    '2001:db8::1',
    '2002:7f00:0001::',
    '::ffff:127.0.0.1',
    '::ffff:169.254.169.254',
    '::ffff:7f00:1',
  ];
  for (const ip of privateIps) {
    assert.equal(isPublicIp(ip), false, `Should reject IP ${ip}`);
  }
});

test('createPinnedLookup rejects DNS answers containing private IPs', (_, done) => {
  const lookup = createPinnedLookup((_host, _opts, cb) => {
    cb(null, [
      { address: '151.101.1.69', family: 4 },
      { address: '169.254.169.254', family: 4 },
    ]);
  });
  lookup('video.twimg.com', {}, (err) => {
    assert.ok(err);
    assert.equal(err.code, 'INVALID_MEDIA_URL');
    done();
  });
});

function createMockRequestFn(handlers) {
  let callIndex = 0;
  return (options, onResponse) => {
    const handler = handlers[callIndex++];
    const req = new EventEmitter();
    req.destroyed = false;
    req.setTimeout = () => req;
    req.destroy = () => {
      req.destroyed = true;
    };
    req.end = () => {
      setImmediate(() => {
        if (options.lookup && handler.triggerLookup !== false) {
          options.lookup(options.hostname, {}, (err) => {
            if (err) {
              req.emit('error', err);
              return;
            }
            sendMockResponse();
          });
        } else {
          sendMockResponse();
        }
      });
    };
    function sendMockResponse() {
      const res = new PassThrough();
      res.statusCode = handler.status;
      res.headers = handler.headers || {};
      onResponse(res);
      if (handler.streamFn) {
        handler.streamFn(res);
      } else {
        if (handler.chunks) {
          for (const chunk of handler.chunks) {
            res.write(chunk);
          }
        }
        res.end();
      }
    }
    return req;
  };
}

test('performSafeMediaRequest blocks bad redirects, >3 hops, DNS rebind, oversize Content-Length, chunked >30 MiB, and bad MIME/ftyp', async () => {
  const publicDns = (_h, _o, cb) => cb(null, [{ address: '151.101.1.69', family: 4 }]);

  // Redirect to evil host
  await assert.rejects(
    performSafeMediaRequest('https://video.twimg.com/a.mp4', {
      dnsLookup: publicDns,
      requestFn: createMockRequestFn([
        { status: 302, headers: { location: 'https://evil.example/payload.mp4' } },
      ]),
    }),
    { code: 'INVALID_MEDIA_URL' },
  );

  // Redirect chain > 3 hops
  await assert.rejects(
    performSafeMediaRequest('https://video.twimg.com/0.mp4', {
      dnsLookup: publicDns,
      requestFn: createMockRequestFn([
        { status: 302, headers: { location: 'https://video.twimg.com/1.mp4' } },
        { status: 302, headers: { location: 'https://video.twimg.com/2.mp4' } },
        { status: 302, headers: { location: 'https://video.twimg.com/3.mp4' } },
        { status: 302, headers: { location: 'https://video.twimg.com/4.mp4' } },
      ]),
    }),
    { code: 'INVALID_MEDIA_URL' },
  );

  // DNS rebinding on second hop
  let dnsCalls = 0;
  await assert.rejects(
    performSafeMediaRequest('https://video.twimg.com/0.mp4', {
      dnsLookup: (_h, _o, cb) => {
        dnsCalls += 1;
        if (dnsCalls === 1) {
          cb(null, [{ address: '151.101.1.69', family: 4 }]);
        } else {
          cb(null, [{ address: '127.0.0.1', family: 4 }]);
        }
      },
      requestFn: createMockRequestFn([
        { status: 302, headers: { location: 'https://video.twimg.com/rebind.mp4' } },
        { status: 200, headers: { 'content-type': 'video/mp4' } },
      ]),
    }),
    { code: 'INVALID_MEDIA_URL' },
  );

  // Too large Content-Length
  await assert.rejects(
    performSafeMediaRequest('https://video.twimg.com/a.mp4', {
      dnsLookup: publicDns,
      requestFn: createMockRequestFn([
        {
          status: 200,
          headers: {
            'content-type': 'video/mp4',
            'content-length': String(MAX_MP4_BYTES + 1),
          },
        },
      ]),
    }),
    { code: 'MEDIA_TOO_LARGE' },
  );

  // HTML response
  await assert.rejects(
    performSafeMediaRequest('https://video.twimg.com/a.mp4', {
      dnsLookup: publicDns,
      requestFn: createMockRequestFn([
        { status: 200, headers: { 'content-type': 'text/html' } },
      ]),
    }),
    { code: 'UNSUPPORTED_MEDIA' },
  );

  // Chunked stream exceeding 30 MiB aborts and deletes temp file
  const oversizeFile = path.join(os.tmpdir(), `${TMP_PREFIX}chunked-over-cap.mp4`);
  const oneMiB = Buffer.alloc(1024 * 1024, 0x41);
  oneMiB.write('ftyp', 4, 'ascii');
  await assert.rejects(
    downloadTwimgToFile('https://video.twimg.com/a.mp4', oversizeFile, {
      dnsLookup: publicDns,
      requestFn: createMockRequestFn([
        {
          status: 200,
          headers: { 'content-type': 'video/mp4' },
          streamFn: (res) => {
            let written = 0;
            const push = () => {
              if (res.destroyed) return;
              if (written >= 32) {
                res.end();
                return;
              }
              written += 1;
              res.write(oneMiB);
              setImmediate(push);
            };
            push();
          },
        },
      ]),
    }),
    { code: 'MEDIA_TOO_LARGE' },
  );
  assert.equal(fs.existsSync(oversizeFile), false);

  // Non-ftyp file payload rejected and cleaned up
  const tmpFile = path.join(os.tmpdir(), `${TMP_PREFIX}bad-ftyp-test.mp4`);
  await assert.rejects(
    downloadTwimgToFile('https://video.twimg.com/a.mp4', tmpFile, {
      dnsLookup: publicDns,
      requestFn: createMockRequestFn([
        {
          status: 200,
          headers: { 'content-type': 'video/mp4' },
          chunks: [Buffer.from('NOT_AN_MP4_FILE')],
        },
      ]),
    }),
    { code: 'UNSUPPORTED_MEDIA' },
  );
  assert.equal(fs.existsSync(tmpFile), false);
});

test('resolver selects highest-bitrate MP4, falls back to vxtwitter, handles quotes, tooLong, and caps upstream body', async () => {
  const resolved = await resolveTweetMedia('1773005814061511090', {
    fetchFn: async () => ({
      ok: true,
      status: 200,
      headers: new Headers(),
      json: async () => ({
        tweet: {
          id: 'not-numeric-id',
          text: 'Check these out',
          author: { name: 'Creator', screen_name: 'creator_x', avatar_url: 'https://pbs.twimg.com/a.jpg' },
          media: {
            all: [
              { type: 'photo', url: 'https://pbs.twimg.com/static.jpg' },
              {
                type: 'video',
                duration: 24,
                width: 1280,
                height: 720,
                thumbnail_url: 'https://pbs.twimg.com/t1.jpg',
                url: 'https://video.twimg.com/low.mp4',
                variants: [
                  { content_type: 'application/x-mpegURL', url: 'https://video.twimg.com/a.m3u8' },
                  { content_type: 'video/mp4', bitrate: 500000, url: 'https://video.twimg.com/low.mp4' },
                  { content_type: 'video/mp4', bitrate: 2176000, url: 'https://video.twimg.com/high.mp4' },
                ],
              },
              {
                type: 'gif',
                duration: 0,
                width: 498,
                height: 300,
                thumbnail_url: 'https://pbs.twimg.com/t2.jpg',
                url: 'https://video.twimg.com/tweet_video/loop.mp4',
              },
            ],
          },
        },
      }),
    }),
  });
  assert.equal(resolved.sourceTweetId, '1773005814061511090'); // Non-numeric upstream id falls back safely
  assert.equal(resolved.hasSkippedPhotos, true);
  assert.equal(resolved.items.length, 2);
  assert.equal(resolved.items[0].mp4Url, 'https://video.twimg.com/high.mp4');
  assert.equal(resolved.items[0].tooLong, true);
  assert.equal(resolved.items[0].tooLongReason, 'video_over_15s');
  assert.equal(resolved.items[1].tooLong, false);
  assert.equal(resolved.defaultSelectedIndex, 1);
  assert.equal(resolved.allTooLong, false);

  // Oversize Content-Length rejected cleanly -> 502 UPSTREAM_UNAVAILABLE
  await assert.rejects(
    resolveTweetMedia('1000000000000000088', {
      fetchFn: async () => ({
        ok: true,
        status: 200,
        headers: new Headers({ 'content-length': String(5 * 1024 * 1024) }),
        json: async () => ({}),
      }),
    }),
    { status: 502, code: 'UPSTREAM_UNAVAILABLE' },
  );

  // Fallback to vxtwitter with 1-level quote fallback
  const fallback = await resolveTweetMedia('1000000000000000001', {
    fetchFn: async (url) => {
      if (url.includes('fxtwitter')) {
        return { ok: false, status: 502, headers: new Headers() };
      }
      return {
        ok: true,
        status: 200,
        headers: new Headers(),
        json: async () => ({
          user_name: 'Outer',
          user_screen_name: 'outer_u',
          text: 'RT commentary',
          media_extended: [],
          qrt: {
            tweetID: '1000000000000000002',
            user_name: 'Quoted Author',
            user_screen_name: 'quoted_u',
            text: 'Original gif',
            media_extended: [
              {
                type: 'gif',
                url: 'https://video.twimg.com/tweet_video/q.mp4',
                thumbnail_url: 'https://pbs.twimg.com/q.jpg',
                size: { width: 320, height: 240 },
                duration_millis: 25000,
              },
            ],
          },
        }),
      };
    },
  });
  assert.equal(fallback.isQuotedFallback, true);
  assert.equal(fallback.author.handle, 'quoted_u');
  assert.equal(fallback.sourceTweetId, '1000000000000000002');
  assert.equal(fallback.allTooLong, true);
  assert.equal(fallback.defaultSelectedIndex, -1);
  assert.equal(fallback.items[0].tooLongReason, 'gif_over_20s');

  // Both 404 -> POST_NOT_FOUND
  await assert.rejects(
    resolveTweetMedia('1000000000000000099', {
      fetchFn: async () => ({ ok: false, status: 404, headers: new Headers() }),
    }),
    { status: 404, code: 'POST_NOT_FOUND' },
  );

  // DEF-001: Primary 404 + vxtwitter HTTP 200 HTML error page -> POST_NOT_FOUND
  await assert.rejects(
    resolveTweetMedia('1234567890123456789', {
      fetchFn: async (url) => {
        if (url.includes('fxtwitter')) {
          return { ok: false, status: 404, headers: new Headers() };
        }
        return new Response('<html><meta content="Failed to scan your link!" /></html>', {
          status: 200,
          headers: { 'content-type': 'text/html; charset=utf-8' },
        });
      },
    }),
    { status: 404, code: 'POST_NOT_FOUND' },
  );

  // Real primary outage (502) + vxtwitter HTML error page stays 502 UPSTREAM_UNAVAILABLE
  await assert.rejects(
    resolveTweetMedia('1234567890123456789', {
      fetchFn: async (url) => {
        if (url.includes('fxtwitter')) {
          return { ok: false, status: 502, headers: new Headers() };
        }
        return new Response('<html><meta content="Failed to scan your link!" /></html>', {
          status: 200,
          headers: { 'content-type': 'text/html; charset=utf-8' },
        });
      },
    }),
    { status: 502, code: 'UPSTREAM_UNAVAILABLE' },
  );
});

test('converterPool enforces 503 SERVER_BUSY concurrency cap, cancels aborted queue waiters, and cleans temp files', async () => {
  const workDir = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'pulsegif-pool-'));
  let releaseFirst;
  const gate = new Promise((resolve) => {
    releaseFirst = resolve;
  });

  const pool = createConverterPool({
    tmpDir: workDir,
    maxConcurrent: 1,
    maxQueue: 1,
    queueWaitMs: 5000,
    downloadFn: async (_url, dest) => {
      await gate;
      await fs.promises.writeFile(dest, Buffer.from('0000ftyp'));
      throw new Error('stop_after_download');
    },
  });

  try {
    // 1st job holds active slot
    const job1 = pool.convertRemoteMp4ToGif({
      mp4Url: 'https://video.twimg.com/tweet_video/1.mp4',
      type: 'gif',
    });

    // 2nd job enters the single wait slot and aborts immediately
    const ac2 = new AbortController();
    const job2 = pool.convertRemoteMp4ToGif({
      mp4Url: 'https://video.twimg.com/tweet_video/2.mp4',
      type: 'gif',
      signal: ac2.signal,
    });
    assert.equal(pool.getStats().queuedCount, 1);

    // 3rd job overflows queue -> 503 SERVER_BUSY with Retry-After: 5
    await assert.rejects(
      pool.convertRemoteMp4ToGif({
        mp4Url: 'https://video.twimg.com/tweet_video/3.mp4',
        type: 'gif',
      }),
      (err) => err.status === 503 && err.code === 'SERVER_BUSY' && err.retryAfter === 5,
    );

    // Aborting queued waiter releases queue slot immediately
    ac2.abort();
    await assert.rejects(job2, { code: 'UPSTREAM_UNAVAILABLE' });
    assert.equal(pool.getStats().queuedCount, 0);

    // Already-aborted signal fails before entering pool
    const preAborted = new AbortController();
    preAborted.abort();
    await assert.rejects(
      pool.convertRemoteMp4ToGif({
        mp4Url: 'https://video.twimg.com/tweet_video/4.mp4',
        type: 'gif',
        signal: preAborted.signal,
      }),
      { code: 'UPSTREAM_UNAVAILABLE' },
    );

    releaseFirst();
    await assert.rejects(job1);

    const leftovers = (await fs.promises.readdir(workDir)).filter((n) => n.startsWith(TMP_PREFIX));
    assert.deepEqual(leftovers, []);
  } finally {
    await fs.promises.rm(workDir, { recursive: true, force: true });
  }
});

test('two-pass ffmpeg-static converts synthetic MP4 to looping GIF and cleans temp files', async () => {
  const workDir = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'pulsegif-test-'));
  const sampleMp4 = path.join(workDir, 'sample.mp4');

  try {
    const gen = spawnSync(
      ffmpegStatic,
      [
        '-y',
        '-f',
        'lavfi',
        '-i',
        'testsrc=duration=0.4:size=640x360:rate=15',
        '-pix_fmt',
        'yuv420p',
        '-c:v',
        'mpeg4',
        sampleMp4,
      ],
      { stdio: 'pipe' },
    );
    assert.equal(gen.status, 0, gen.stderr.toString());

    const pool = createConverterPool({ tmpDir: workDir });

    const orig = await pool.convertMp4FileToGif(sampleMp4, { quality: 'original', type: 'gif' });
    const origBuf = await fs.promises.readFile(orig.outPath);
    assert.equal(origBuf.subarray(0, 6).toString('ascii'), 'GIF89a');
    assert.equal(orig.width, 640);
    assert.equal(orig.height, 360);
    assert.ok(origBuf.includes(Buffer.from('NETSCAPE2.0', 'ascii')), 'Must loop infinitely');
    const dims = await readGifDimensions(orig.outPath);
    assert.deepEqual(dims, { width: 640, height: 360 });
    await orig.cleanup();

    const compact = await pool.convertMp4FileToGif(sampleMp4, { quality: 'compact', type: 'gif' });
    assert.equal(compact.width, 400);
    assert.equal(compact.height, 226);
    await compact.cleanup();

    const leftovers = (await fs.promises.readdir(workDir)).filter((n) => n.startsWith(TMP_PREFIX));
    assert.deepEqual(leftovers, []);
  } finally {
    await fs.promises.rm(workDir, { recursive: true, force: true });
  }
});

test('portrait 480x854 MP4 compact GIF is strictly smaller (<70% of original) and height <= 400', async () => {
  const workDir = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'pulsegif-portrait-'));
  const portraitMp4 = path.join(workDir, 'portrait.mp4');

  try {
    const gen = spawnSync(
      ffmpegStatic,
      [
        '-y',
        '-f',
        'lavfi',
        '-i',
        'testsrc=duration=0.8:size=480x854:rate=12.5',
        '-pix_fmt',
        'yuv420p',
        '-c:v',
        'mpeg4',
        portraitMp4,
      ],
      { stdio: 'pipe' },
    );
    assert.equal(gen.status, 0, gen.stderr.toString());

    const pool = createConverterPool({ tmpDir: workDir });

    const orig = await pool.convertMp4FileToGif(portraitMp4, { quality: 'original', type: 'gif' });
    const compact = await pool.convertMp4FileToGif(portraitMp4, { quality: 'compact', type: 'gif' });

    assert.equal(orig.width, 480);
    assert.equal(orig.height, 854);
    assert.ok(compact.height <= 400, `Expected compact height <= 400, got ${compact.height}`);
    assert.ok(
      compact.bytes < orig.bytes * 0.7,
      `Expected compact (${compact.bytes} B) < 70% of original (${orig.bytes} B)`,
    );

    await orig.cleanup();
    await compact.cleanup();

    const leftovers = (await fs.promises.readdir(workDir)).filter((n) => n.startsWith(TMP_PREFIX));
    assert.deepEqual(leftovers, []);
  } finally {
    await fs.promises.rm(workDir, { recursive: true, force: true });
  }
});

test('buildDownloadFilename matches FR-06 contract', () => {
  assert.equal(
    buildDownloadFilename({
      authorHandle: '@KW7MD8FEWT7lMXx',
      tweetId: '1773005814061511090',
      index: 0,
      total: 1,
      quality: 'original',
      format: 'gif',
    }),
    'pulsegif-KW7MD8FEWT7lMXx-1773005814061511090.gif',
  );
  assert.equal(
    buildDownloadFilename({
      authorHandle: 'user!name',
      tweetId: '1773005814061511090',
      index: 1,
      total: 3,
      quality: 'compact',
      format: 'gif',
    }),
    'pulsegif-username-1773005814061511090-2-compact.gif',
  );
  assert.equal(
    buildDownloadFilename({
      authorHandle: 'user',
      tweetId: '1773005814061511090',
      index: 0,
      total: 2,
      format: 'mp4',
    }),
    'pulsegif-user-1773005814061511090-1.mp4',
  );
});

test('HTTP routes enforce health, 413 body cap, /api JSON 404, X-Forwarded-For trust, rate limit, CORS, and SPA fallback', async () => {
  const pubDir = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'pulsegif-pub-'));
  await fs.promises.writeFile(path.join(pubDir, 'index.html'), '<h1>PulseGIF Test</h1>');

  const workDir = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'pulsegif-srv-'));
  const fakeGif = path.join(workDir, 'fake.gif');
  await fs.promises.writeFile(
    fakeGif,
    Buffer.from([0x47, 0x49, 0x46, 0x38, 0x39, 0x61, 0x20, 0x00, 0x10, 0x00, 0x00, 0x3b]),
  );

  const mockConverter = {
    isFfmpegAvailable: async () => true,
    killAllActive: () => {},
    convertRemoteMp4ToGif: async () => ({
      outPath: fakeGif,
      bytes: 12,
      width: 32,
      height: 16,
      cleanup: async () => {},
    }),
  };

  const { app } = createApp({
    converter: mockConverter,
    publicDir: pubDir,
    trustProxy: false,
    resolveFn: async (tweetId) => ({ tweetId, items: [] }),
    proxyMp4Fn: async (_url, res, { filename }) => {
      res.setHeader('Content-Type', 'video/mp4');
      res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
      res.end(Buffer.from('0000ftyp'));
    },
    resolveRateLimit: 2,
    convertRateLimit: 5,
  });

  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const base = `http://127.0.0.1:${port}`;

  try {
    const health = await fetch(`${base}/api/health`);
    assert.equal(health.status, 200);
    assert.deepEqual(await health.json(), { status: 'ok', ffmpeg: true });

    // Bare /api, /api/, and /api/unknown must ALL return JSON 404 NOT_FOUND
    for (const apiPath of ['/api', '/api/', '/api/unknown']) {
      const res = await fetch(`${base}${apiPath}`);
      assert.equal(res.status, 404, `Expected 404 for ${apiPath}`);
      assert.match(res.headers.get('content-type') || '', /application\/json/);
      assert.equal((await res.json()).error.code, 'NOT_FOUND');
    }

    // 16 KiB JSON body cap -> 413 PAYLOAD_TOO_LARGE
    const tooLarge = await fetch(`${base}/api/resolve`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ input: 'a'.repeat(20_000) }),
    });
    assert.equal(tooLarge.status, 413);
    assert.equal((await tooLarge.json()).error.code, 'PAYLOAD_TOO_LARGE');

    const invalid = await fetch(`${base}/api/resolve`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ input: 'https://evil-x.com/u/status/1773005814061511090' }),
    });
    assert.equal(invalid.status, 400);
    assert.equal((await invalid.json()).error.code, 'INVALID_URL');

    const valid = await fetch(`${base}/api/resolve`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-forwarded-for': '203.0.113.10' },
      body: JSON.stringify({ input: 'https://x.com/u/status/1773005814061511090' }),
    });
    assert.equal(valid.status, 200);

    // 3rd resolve with spoofed X-Forwarded-For still hits rate limit when trustProxy=false
    const rateLimited = await fetch(`${base}/api/resolve`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-forwarded-for': '198.51.100.77' },
      body: JSON.stringify({ input: 'https://x.com/u/status/1773005814061511090' }),
    });
    assert.equal(rateLimited.status, 429);
    assert.equal((await rateLimited.json()).error.code, 'RATE_LIMITED');

    const conv = await fetch(`${base}/api/convert`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        mp4Url: 'https://video.twimg.com/tweet_video/test.mp4',
        tweetId: '1773005814061511090',
        authorHandle: 'tester',
        quality: 'compact',
      }),
    });
    assert.equal(conv.status, 200);
    assert.equal(conv.headers.get('content-type'), 'image/gif');
    assert.equal(conv.headers.get('x-gif-width'), '32');
    assert.equal(conv.headers.get('x-gif-height'), '16');
    assert.equal(conv.headers.get('x-gif-bytes'), '12');
    assert.ok(
      conv.headers.get('access-control-expose-headers')?.includes('X-Gif-Width'),
      'CORS must expose custom GIF headers',
    );
    assert.ok(
      conv.headers.get('content-disposition')?.includes('pulsegif-tester-1773005814061511090-compact.gif'),
    );

    const mp4 = await fetch(
      `${base}/api/download?format=mp4&url=${encodeURIComponent('https://video.twimg.com/tweet_video/test.mp4')}&tweetId=1773005814061511090&authorHandle=tester`,
    );
    assert.equal(mp4.status, 200);
    assert.equal(mp4.headers.get('content-type'), 'video/mp4');

    const spa = await fetch(`${base}/some/route`);
    assert.equal(spa.status, 200);
    assert.match(await spa.text(), /PulseGIF Test/);

    const missingAsset = await fetch(`${base}/missing.js`);
    assert.equal(missingAsset.status, 404);

    // APK route redirects (302) to GitHub Releases with zero local file streaming
    const apkRes = await fetch(`${base}/download/pulsegif.apk`, { redirect: 'manual' });
    assert.equal(apkRes.status, 302);
    assert.equal(apkRes.headers.get('location'), DEFAULT_APK_RELEASE_URL);
    assert.equal(apkRes.headers.get('cache-control'), 'no-cache');
    assert.equal(apkRes.headers.get('cross-origin-resource-policy'), 'cross-origin');

    const apkHead = await fetch(`${base}/download/pulsegif.apk`, {
      method: 'HEAD',
      redirect: 'manual',
    });
    assert.equal(apkHead.status, 302);
    assert.equal(apkHead.headers.get('location'), DEFAULT_APK_RELEASE_URL);
    assert.equal(apkHead.headers.get('cache-control'), 'no-cache');
    assert.equal(apkHead.headers.get('cross-origin-resource-policy'), 'cross-origin');
    assert.equal((await apkHead.arrayBuffer()).byteLength, 0);
  } finally {
    await new Promise((resolve) => server.close(resolve));
    await fs.promises.rm(pubDir, { recursive: true, force: true });
    await fs.promises.rm(workDir, { recursive: true, force: true });
  }
});

test('APK redirect validates HTTPS apkReleaseUrl and returns 404 when disabled or invalid', async () => {
  const invalidUrls = [
    '',
    'http://insecure.example/pulsegif.apk',
    'https://@example.com/pulsegif.apk',
    'https://user:pass@example.com/pulsegif.apk',
    'https://example.com/releases/pulsegif.apk\r\nX-Injected: 1',
  ];

  for (const apkReleaseUrl of invalidUrls) {
    const { app, security } = createApp({ apkReleaseUrl });
    const server = http.createServer(app);
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    const { port } = server.address();
    try {
      const res = await fetch(`http://127.0.0.1:${port}/download/pulsegif.apk`, {
        redirect: 'manual',
      });
      assert.equal(res.status, 404);
      assert.match(res.headers.get('content-type') || '', /application\/json/);
      assert.equal((await res.json()).error.code, 'NOT_FOUND');
    } finally {
      security.dispose();
      await new Promise((resolve) => server.close(resolve));
    }
  }

  const customUrl = 'https://example.com/releases/pulsegif.apk';
  const { app, security } = createApp({ apkReleaseUrl: customUrl });
  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  try {
    const res = await fetch(`http://127.0.0.1:${port}/download/pulsegif.apk`, {
      redirect: 'manual',
    });
    assert.equal(res.status, 302);
    assert.equal(res.headers.get('location'), customUrl);
    assert.equal(res.headers.get('cache-control'), 'no-cache');
    assert.equal(res.headers.get('cross-origin-resource-policy'), 'cross-origin');
  } finally {
    security.dispose();
    await new Promise((resolve) => server.close(resolve));
  }
});

test('static bundle serves no-cache headers and consistent ?v= cache-busting hashes', async () => {
  const pubDir = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'pulsegif-cache-'));
  await fs.promises.writeFile(path.join(pubDir, 'main.dart.js'), 'console.log("blue-theme");');
  await fs.promises.writeFile(
    path.join(pubDir, 'index.html'),
    '<!doctype html><script src="flutter_bootstrap.js" async></script>',
  );
  await fs.promises.writeFile(
    path.join(pubDir, 'flutter_bootstrap.js'),
    '_flutter.buildConfig={"builds":[{"compileTarget":"dart2js","renderer":"canvaskit","mainJsPath":"main.dart.js"}]};',
  );

  const { app } = createApp({ publicDir: pubDir });
  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const base = `http://127.0.0.1:${port}`;

  try {
    const indexRes = await fetch(`${base}/`);
    assert.equal(indexRes.status, 200);
    assert.equal(indexRes.headers.get('cache-control'), 'no-cache');
    const indexBody = await indexRes.text();
    const indexMatch = indexBody.match(/src="flutter_bootstrap\.js\?v=([0-9a-f]{10})"/);
    assert.ok(indexMatch, `Expected cache-busted flutter_bootstrap.js in ${indexBody}`);

    const bootstrapRes = await fetch(`${base}/flutter_bootstrap.js`);
    assert.equal(bootstrapRes.status, 200);
    assert.equal(bootstrapRes.headers.get('cache-control'), 'no-cache');
    const bootstrapBody = await bootstrapRes.text();
    const bootstrapMatch = bootstrapBody.match(/"mainJsPath":"main\.dart\.js\?v=([0-9a-f]{10})"/);
    assert.ok(bootstrapMatch, `Expected cache-busted main.dart.js in ${bootstrapBody}`);
    assert.equal(bootstrapMatch[1], indexMatch[1]);

    const mainRes = await fetch(`${base}/main.dart.js`);
    assert.equal(mainRes.status, 200);
    assert.equal(mainRes.headers.get('cache-control'), 'no-cache');
  } finally {
    await new Promise((resolve) => server.close(resolve));
    await fs.promises.rm(pubDir, { recursive: true, force: true });
  }
});

test('full copy audit confirms zero banned tech-stack or jargon terms across backend and frontend copy', async () => {
  const banned = [
    /\bflutter\b/i,
    /\bcloud run\b/i,
    /\bffmpeg\b/i,
    /\bnode\.?js\b/i,
    /\bgoogle cloud\b/i,
    /\bexpress\b/i,
    /\bbun\b/i,
    /\bdart\b/i,
    /\bfxtwitter\b/i,
    /\bvxtwitter\b/i,
    /\bssrf\b/i,
    /\bapi\b/i,
    /\bendpoint\b/i,
    /\bbackend\b/i,
    /\bserverless\b/i,
    /\bcontainer\b/i,
    /\bpipeline\b/i,
    /\btranscod/i,
    /\bcodec\b/i,
    /\bpalettegen\b/i,
    /\bregex\b/i,
    /\bjson\b/i,
    /\bcors\b/i,
    /\bmediastore\b/i,
    /\baction_send\b/i,
    /\bgif89a\b/i,
    /\bh\.264\b/i,
    /\bhttp\s*\d{3}\b/i,
  ];

  // 1. Server error messages
  for (const [code, msg] of Object.entries(ERROR_MESSAGES)) {
    for (const pattern of banned) {
      assert.equal(pattern.test(msg), false, `Banned term ${pattern} in ERROR_MESSAGES.${code}: ${msg}`);
    }
  }

  // 2. Web HTML/manifest & Android strings.xml (strip script/link tags in index.html for event name check)
  const rootDir = path.resolve(__dirname, '..');
  const html = await fs.promises.readFile(path.join(rootDir, 'flutter_app/web/index.html'), 'utf8');
  const htmlNoScripts = html
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<link[^>]*>/gi, '');
  const stringsXml = await fs.promises.readFile(
    path.join(rootDir, 'flutter_app/android/app/src/main/res/values/strings.xml'),
    'utf8',
  );
  const manifestJson = JSON.parse(
    await fs.promises.readFile(path.join(rootDir, 'flutter_app/web/manifest.json'), 'utf8'),
  );

  for (const pattern of banned) {
    assert.equal(pattern.test(htmlNoScripts), false, `Banned term ${pattern} in web/index.html`);
    assert.equal(pattern.test(stringsXml), false, `Banned term ${pattern} in strings.xml`);
    assert.equal(pattern.test(manifestJson.name), false, `Banned term ${pattern} in manifest name`);
    assert.equal(
      pattern.test(manifestJson.description),
      false,
      `Banned term ${pattern} in manifest description`,
    );
  }

  // 3. Dart UI string literals under flutter_app/lib/src/widgets & app.dart (excluding import lines)
  const dartFiles = [
    path.join(rootDir, 'flutter_app/lib/src/app.dart'),
    ...(await fs.promises.readdir(path.join(rootDir, 'flutter_app/lib/src/widgets')))
      .filter((f) => f.endsWith('.dart'))
      .map((f) => path.join(rootDir, 'flutter_app/lib/src/widgets', f)),
  ];
  for (const file of dartFiles) {
    const content = await fs.promises.readFile(file, 'utf8');
    const lines = content.split('\n').filter((l) => !l.trim().startsWith('import '));
    const quoted = lines.join('\n').match(/(?:'(?:[^'\\]|\\.)*'|"(?:[^"\\]|\\.)*")/g) || [];
    for (const lit of quoted) {
      for (const pattern of banned) {
        assert.equal(
          pattern.test(lit),
          false,
          `Banned term ${pattern} in ${path.basename(file)}: ${lit}`,
        );
      }
    }
  }
});

test('normalizeClientKey strips ::ffff: prefixes and buckets IPv6 addresses to /64', () => {
  assert.equal(normalizeClientKey('203.0.113.5'), '203.0.113.5');
  assert.equal(normalizeClientKey('::ffff:203.0.113.5'), '203.0.113.5');
  assert.equal(normalizeClientKey('::FFFF:192.0.2.10'), '192.0.2.10');
  assert.equal(normalizeClientKey('0:0:0:0:0:ffff:192.0.2.10'), '192.0.2.10');
  assert.equal(normalizeClientKey('::ffff:cb00:7105'), '203.0.113.5');

  const keyA = normalizeClientKey('2606:2800:220:1:248:1893:25c8:1946');
  const keyB = normalizeClientKey('2606:2800:0220:0001:ffff:aaaa:bbbb:cccc');
  const keyOtherSubnet = normalizeClientKey('2606:2800:220:2::1');
  assert.equal(keyA, '2606:2800:220:1::/64');
  assert.equal(keyB, keyA);
  assert.notEqual(keyOtherSubnet, keyA);
  assert.equal(normalizeClientKey('fe80::1%eth0'), 'fe80:0:0:0::/64');
  assert.equal(normalizeClientKey('not-an-ip'), 'unknown');
  assert.equal(normalizeClientKey(''), 'unknown');

  // extractClientIp reads X-Forwarded-For from the RIGHT only when trustProxy=true
  const fakeReq = {
    headers: { 'x-forwarded-for': '198.51.100.1, 203.0.113.9' },
    socket: { remoteAddress: '10.0.0.1' },
  };
  assert.equal(extractClientIp(fakeReq, { trustProxy: false }), '10.0.0.1');
  assert.equal(extractClientIp(fakeReq, { trustProxy: true }), '203.0.113.9');
  assert.equal(
    extractClientIp(
      { headers: { 'x-forwarded-for': '203.0.113.9, invalid' }, socket: { remoteAddress: '10.0.0.1' } },
      { trustProxy: true },
    ),
    '203.0.113.9',
  );
});

test('mp4Url validation rejects URLs >1024 chars and ASCII control characters', () => {
  const longPath = 'a'.repeat(MAX_MEDIA_URL_LENGTH);
  assert.throws(
    () => assertSafeTwimgUrl(`https://video.twimg.com/${longPath}.mp4`),
    { code: 'INVALID_MEDIA_URL' },
  );

  for (const ch of ['\0', '\n', '\r', '\t', '\x1f', '\x7f']) {
    assert.throws(
      () => assertSafeTwimgUrl(`https://video.twimg.com/tweet_video/test${ch}.mp4`),
      { code: 'INVALID_MEDIA_URL' },
    );
  }
});

test('abuse tracker escalates temporary IP bans (60s -> 300s -> 900s) and resets after idle', () => {
  let now = 1_000_000;
  const tracker = createAbuseTracker({
    maxKeys: 5,
    strikeThreshold: 8,
    strikeWindowMs: 10 * 60_000,
    banDurationsMs: [60_000, 300_000, 900_000],
    banResetMs: 60 * 60_000,
    nowFn: () => now,
  });

  try {
    const ip = '2001:db8:1:2::10';
    for (let i = 0; i < 7; i += 1) {
      assert.equal(tracker.recordStrike(ip, 'scanner_probe').banned, false);
    }
    // 8th strike from a different host IP in the same /64 triggers 60s ban
    const ban1 = tracker.recordStrike('2001:db8:1:2::beef', 'scanner_probe');
    assert.equal(ban1.banned, true);
    assert.equal(ban1.retryAfter, 60);
    assert.equal(tracker.checkBan('2001:db8:1:2::9999').banned, true);

    // After 60s expires, 8 more strikes escalate to 300s
    now += 61_000;
    assert.equal(tracker.checkBan(ip).banned, false);
    for (let i = 0; i < 7; i += 1) tracker.recordStrike(ip, 'rate_limited');
    const ban2 = tracker.recordStrike(ip, 'rate_limited');
    assert.equal(ban2.banned, true);
    assert.equal(ban2.retryAfter, 300);

    // After 300s expires, 8 more strikes escalate to 900s
    now += 301_000;
    for (let i = 0; i < 7; i += 1) tracker.recordStrike(ip, 'ssrf_probe');
    const ban3 = tracker.recordStrike(ip, 'ssrf_probe');
    assert.equal(ban3.banned, true);
    assert.equal(ban3.retryAfter, 900);

    // After 900s expires, escalation stays capped at 900s
    now += 901_000;
    for (let i = 0; i < 7; i += 1) tracker.recordStrike(ip, 'ssrf_probe');
    const ban4 = tracker.recordStrike(ip, 'ssrf_probe');
    assert.equal(ban4.banned, true);
    assert.equal(ban4.retryAfter, 900);

    // After clean idle > 1 hour, escalation resets back to 60s
    now += 61 * 60_000;
    for (let i = 0; i < 7; i += 1) tracker.recordStrike(ip, 'scanner_probe');
    const banReset = tracker.recordStrike(ip, 'scanner_probe');
    assert.equal(banReset.banned, true);
    assert.equal(banReset.retryAfter, 60);

    // Bounded LRU eviction holds at maxKeys
    for (let i = 0; i < 12; i += 1) {
      tracker.recordStrike(`198.51.100.${i}`, 'scanner_probe');
    }
    assert.equal(tracker.size(), 5);
  } finally {
    tracker.stop();
  }
});

test('scanner probe matcher catches common exploit paths without false positives', () => {
  for (const p of [
    '/.env',
    '/.env.local',
    '/wp-login.php',
    '/wp-admin',
    '/wp-admin/install.php',
    '/phpmyadmin/',
    '/xmlrpc.php',
    '/.git/config',
    '/cgi-bin/test.sh',
    '/actuator/health',
  ]) {
    assert.equal(isScannerProbe(p), true, `Expected scanner match: ${p}`);
  }
  for (const p of ['/', '/main.dart.js', '/environment-info', '/api/health', '/download/pulsegif.apk']) {
    assert.equal(isScannerProbe(p), false, `Unexpected scanner match: ${p}`);
  }
});

test('resolve cache caches successes (5m TTL), negative-caches 404s (60s TTL), clones payloads, and deduplicates in-flight calls', async () => {
  let now = 5_000_000;
  const cache = createResolveCache({
    maxEntries: 2,
    successTtlMs: 5 * 60_000,
    notFoundTtlMs: 60_000,
    nowFn: () => now,
  });

  try {
    let fetchCalls = 0;
    const makeOkFetch = () => async () => {
      fetchCalls += 1;
      await new Promise((r) => setTimeout(r, 15));
      return {
        ok: true,
        status: 200,
        headers: new Headers(),
        json: async () => ({
          tweet: {
            id: '1773005814061511090',
            text: 'Cached clip',
            author: { name: 'Author', screen_name: 'author', avatar_url: 'https://pbs.twimg.com/a.jpg' },
            media: {
              all: [
                {
                  type: 'gif',
                  duration: 2,
                  width: 320,
                  height: 240,
                  thumbnail_url: 'https://pbs.twimg.com/t.jpg',
                  url: 'https://video.twimg.com/tweet_video/ok.mp4',
                },
              ],
            },
          },
        }),
      };
    };

    // Single-flight coalescing across 4 concurrent requests
    const results = await Promise.all([
      resolveTweetMedia('1773005814061511090', { fetchFn: makeOkFetch(), cache }),
      resolveTweetMedia('1773005814061511090', { fetchFn: makeOkFetch(), cache }),
      resolveTweetMedia('1773005814061511090', { fetchFn: makeOkFetch(), cache }),
      resolveTweetMedia('1773005814061511090', { fetchFn: makeOkFetch(), cache }),
    ]);
    assert.equal(fetchCalls, 1);
    assert.equal(cache.inFlightSize(), 0);

    // Mutating returned object does not poison cache
    results[0].author.handle = 'poisoned';
    const cachedAgain = await resolveTweetMedia('1773005814061511090', {
      fetchFn: makeOkFetch(),
      cache,
    });
    assert.equal(fetchCalls, 1);
    assert.equal(cachedAgain.author.handle, 'author');

    // After 5m TTL expires, re-fetches
    now += 5 * 60_000 + 1;
    await resolveTweetMedia('1773005814061511090', { fetchFn: makeOkFetch(), cache });
    assert.equal(fetchCalls, 2);

    // 404 negative cache lasts 60s (1 uncached miss calls fxtwitter + vxtwitter = 2 fetches)
    let notFoundCalls = 0;
    const fetch404 = async () => {
      notFoundCalls += 1;
      return { ok: false, status: 404, headers: new Headers() };
    };
    await assert.rejects(
      resolveTweetMedia('1000000000000000404', { fetchFn: fetch404, cache }),
      { status: 404, code: 'POST_NOT_FOUND' },
    );
    assert.equal(notFoundCalls, 2);
    await assert.rejects(
      resolveTweetMedia('1000000000000000404', { fetchFn: fetch404, cache }),
      { status: 404, code: 'POST_NOT_FOUND' },
    );
    assert.equal(notFoundCalls, 2);
    assert.equal(cache.inFlightSize(), 0);

    now += 60_001;
    await assert.rejects(
      resolveTweetMedia('1000000000000000404', { fetchFn: fetch404, cache }),
      { status: 404, code: 'POST_NOT_FOUND' },
    );
    assert.equal(notFoundCalls, 4);

    // Transient 502 is NOT negatively cached (2 fetches per call)
    let errCalls = 0;
    const fetch502 = async () => {
      errCalls += 1;
      return { ok: false, status: 502, headers: new Headers() };
    };
    await assert.rejects(
      resolveTweetMedia('1000000000000000502', { fetchFn: fetch502, cache }),
      { status: 502, code: 'UPSTREAM_UNAVAILABLE' },
    );
    await assert.rejects(
      resolveTweetMedia('1000000000000000502', { fetchFn: fetch502, cache }),
      { status: 502, code: 'UPSTREAM_UNAVAILABLE' },
    );
    assert.equal(errCalls, 4);

    // LRU cap maxEntries = 2
    cache.setSuccess('1000000000000000010', { id: 1 });
    cache.setSuccess('1000000000000000011', { id: 2 });
    cache.setSuccess('1000000000000000012', { id: 3 });
    assert.equal(cache.size(), 2);
    assert.equal(cache.get('1000000000000000010'), null);
  } finally {
    cache.stop();
  }
});

test('proxyTwimgStream enforces global concurrency cap of 4 and releases cleanly', async () => {
  const publicDns = (_h, _o, cb) => cb(null, [{ address: '151.101.1.69', family: 4 }]);
  const releases = [];
  const requestFn = (_options, onResponse) => {
    const req = new EventEmitter();
    req.destroyed = false;
    req.setTimeout = () => req;
    req.destroy = () => {
      req.destroyed = true;
    };
    req.end = () => {
      setImmediate(() => {
        const res = new PassThrough();
        res.statusCode = 200;
        res.headers = { 'content-type': 'video/mp4' };
        onResponse(res);
        res.write(Buffer.from('0000ftyp'));
        releases.push(() => res.end());
      });
    };
    return req;
  };

  const makeMockClientRes = () => {
    const client = new PassThrough();
    client.headersSent = false;
    client.status = () => client;
    client.setHeader = () => {};
    return client;
  };

  const active = [];
  for (let i = 0; i < 4; i += 1) {
    active.push(
      proxyTwimgStream(`https://video.twimg.com/${i}.mp4`, makeMockClientRes(), {
        filename: `clip-${i}.mp4`,
        dnsLookup: publicDns,
        requestFn,
      }),
    );
  }

  // 5th concurrent stream hits global cap -> 503 SERVER_BUSY with Retry-After: 5
  await assert.rejects(
    proxyTwimgStream('https://video.twimg.com/overflow.mp4', makeMockClientRes(), {
      filename: 'overflow.mp4',
      dnsLookup: publicDns,
      requestFn,
    }),
    (err) => err.status === 503 && err.code === 'SERVER_BUSY' && err.retryAfter === 5,
  );

  // Wait briefly until all 4 streams have queued their end callbacks, then release
  await new Promise((r) => setTimeout(r, 20));
  for (const endStream of releases) endStream();
  await Promise.all(active);

  // Slot is released cleanly after completion
  const followUp = proxyTwimgStream('https://video.twimg.com/after.mp4', makeMockClientRes(), {
    filename: 'after.mp4',
    dnsLookup: publicDns,
    requestFn,
  });
  await new Promise((r) => setTimeout(r, 20));
  releases[releases.length - 1]();
  await followUp;
});

test('HTTP hardening enforces multi-tier rate limits, IPv6 /64 bucketing, CORS/CSRF, 415/405/414, security headers, and scanner bans', async () => {
  const pubDir = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'pulsegif-sec-pub-'));
  await fs.promises.writeFile(path.join(pubDir, 'index.html'), '<!doctype html><h1>PulseGIF</h1>');
  await fs.promises.writeFile(path.join(pubDir, 'asset.js'), 'console.log(1);');

  let now = 2_000_000;
  const { app, security } = createApp({
    publicDir: pubDir,
    trustProxy: true,
    allowLocalhostOrigins: false,
    resolveRateLimit: 2,
    resolveSustainedRateLimit: 3,
    resolveGlobalRateLimit: 4,
    healthRateLimit: 2,
    healthGlobalRateLimit: 3,
    notFoundRateLimit: 2,
    apkRateLimit: 2,
    apkGlobalRateLimit: 3,
    resolveFn: async (tweetId) => ({ tweetId, items: [] }),
    converter: {
      isFfmpegAvailable: async () => true,
      killAllActive: () => {},
      convertRemoteMp4ToGif: async () => {
        throw new Error('unused');
      },
    },
    nowFn: () => now,
  });

  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const base = `http://127.0.0.1:${port}`;

  try {
    // 1. Security headers (CSP on static, HSTS when trustProxy=true, CORP, Permissions-Policy)
    const home = await fetch(`${base}/`, { headers: { 'x-forwarded-for': '198.51.100.1' } });
    assert.equal(home.status, 200);
    assert.equal(home.headers.get('content-security-policy'), CONTENT_SECURITY_POLICY);
    assert.equal(home.headers.get('permissions-policy'), PERMISSIONS_POLICY);
    assert.equal(home.headers.get('cross-origin-resource-policy'), 'same-origin');
    assert.equal(home.headers.get('strict-transport-security'), HSTS_HEADER_VALUE);
    assert.equal(home.headers.get('x-content-type-options'), 'nosniff');
    assert.equal(home.headers.get('referrer-policy'), 'no-referrer');
    assert.equal(home.headers.get('x-frame-options'), 'DENY');

    // Existing static asset works repeatedly without hitting 404 flood guard
    for (let i = 0; i < 4; i += 1) {
      const asset = await fetch(`${base}/asset.js`, { headers: { 'x-forwarded-for': '198.51.100.2' } });
      assert.equal(asset.status, 200);
    }

    // 2. HTTP method allowlist (405 + Allow header)
    const putRes = await fetch(`${base}/api/health`, {
      method: 'PUT',
      headers: { 'x-forwarded-for': '198.51.100.3' },
    });
    assert.equal(putRes.status, 405);
    assert.equal(putRes.headers.get('allow'), 'GET, HEAD, POST, OPTIONS');
    assert.equal((await putRes.json()).error.code, 'METHOD_NOT_ALLOWED');

    // 3. Early URL length cap (>2048 -> 414 URI_TOO_LONG)
    const longRes = await fetch(`${base}/api/health?x=${'a'.repeat(2100)}`, {
      headers: { 'x-forwarded-for': '198.51.100.4' },
    });
    assert.equal(longRes.status, 414);
    assert.equal((await longRes.json()).error.code, 'URI_TOO_LONG');

    // 4. Origin & Sec-Fetch-Site protection on /api/*
    const evilOrigin = await fetch(`${base}/api/resolve`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        origin: 'https://evil.example',
        'x-forwarded-for': '198.51.100.5',
      },
      body: JSON.stringify({ input: '1773005814061511090' }),
    });
    assert.equal(evilOrigin.status, 403);
    assert.equal((await evilOrigin.json()).error.code, 'FORBIDDEN');

    const nullOrigin = await fetch(`${base}/api/resolve`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        origin: 'null',
        'x-forwarded-for': '198.51.100.5',
      },
      body: JSON.stringify({ input: '1773005814061511090' }),
    });
    assert.equal(nullOrigin.status, 403);

    const blockedLocalhost = await fetch(`${base}/api/health`, {
      headers: { origin: 'http://localhost:5173', 'x-forwarded-for': '198.51.100.5' },
    });
    assert.equal(blockedLocalhost.status, 403);

    const crossSiteApi = await fetch(`${base}/api/health`, {
      headers: { 'sec-fetch-site': 'cross-site', 'x-forwarded-for': '198.51.100.5' },
    });
    assert.equal(crossSiteApi.status, 403);

    const allowlistedCrossSite = await fetch(`${base}/api/health`, {
      headers: {
        origin: 'https://pulsegif.cloud.run',
        'sec-fetch-site': 'cross-site',
        'x-forwarded-for': '198.51.100.6',
      },
    });
    assert.equal(allowlistedCrossSite.status, 200);
    assert.equal(
      allowlistedCrossSite.headers.get('access-control-allow-origin'),
      'https://pulsegif.cloud.run',
    );

    const evilPreflight = await fetch(`${base}/api/resolve`, {
      method: 'OPTIONS',
      headers: {
        origin: 'https://evil.example',
        'access-control-request-method': 'POST',
        'x-forwarded-for': '198.51.100.5',
      },
    });
    assert.equal(evilPreflight.status, 403);

    const allowedOrigin = await fetch(`${base}/api/resolve`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        origin: 'https://pulsegif.cloud.run',
        'sec-fetch-site': 'same-origin',
        'x-forwarded-for': '198.51.100.6',
      },
      body: JSON.stringify({ input: '1773005814061511090' }),
    });
    assert.equal(allowedOrigin.status, 200);
    assert.equal(allowedOrigin.headers.get('access-control-allow-origin'), 'https://pulsegif.cloud.run');
    assert.notEqual(allowedOrigin.headers.get('access-control-allow-origin'), '*');
    assert.match(allowedOrigin.headers.get('vary') || '', /Origin/i);
    assert.ok(allowedOrigin.headers.get('ratelimit-limit'));
    assert.ok(allowedOrigin.headers.get('ratelimit-remaining'));
    assert.ok(allowedOrigin.headers.get('ratelimit-reset'));

    // Cross-site APK redirect is ALLOWED and emits cross-origin CORP
    const crossSiteApk = await fetch(`${base}/download/pulsegif.apk`, {
      redirect: 'manual',
      headers: { 'sec-fetch-site': 'cross-site', 'x-forwarded-for': '198.51.100.7' },
    });
    assert.equal(crossSiteApk.status, 302);
    assert.equal(crossSiteApk.headers.get('location'), DEFAULT_APK_RELEASE_URL);
    assert.equal(crossSiteApk.headers.get('cross-origin-resource-policy'), 'cross-origin');
    assert.ok(crossSiteApk.headers.get('ratelimit-limit'));

    // APK per-IP limit (2)
    assert.equal(
      (
        await fetch(`${base}/download/pulsegif.apk`, {
          redirect: 'manual',
          headers: { 'x-forwarded-for': '198.51.100.7' },
        })
      ).status,
      302,
    );
    const apkLimited = await fetch(`${base}/download/pulsegif.apk`, {
      redirect: 'manual',
      headers: { 'x-forwarded-for': '198.51.100.7' },
    });
    assert.equal(apkLimited.status, 429);
    assert.ok(apkLimited.headers.get('retry-after'));

    // 5. Non-JSON POST rejected with 415 UNSUPPORTED_MEDIA_TYPE
    const formPost = await fetch(`${base}/api/resolve`, {
      method: 'POST',
      headers: {
        'content-type': 'application/x-www-form-urlencoded',
        'x-forwarded-for': '198.51.100.8',
      },
      body: 'input=1773005814061511090',
    });
    assert.equal(formPost.status, 415);
    assert.equal((await formPost.json()).error.code, 'UNSUPPORTED_MEDIA_TYPE');

    const textConvert = await fetch(`${base}/api/convert`, {
      method: 'POST',
      headers: { 'content-type': 'text/plain', 'x-forwarded-for': '198.51.100.8' },
      body: '{}',
    });
    assert.equal(textConvert.status, 415);

    // 6. Control-char & oversize mp4Url rejected via HTTP
    const longMp4 = await fetch(`${base}/api/convert`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-forwarded-for': '198.51.100.9' },
      body: JSON.stringify({ mp4Url: `https://video.twimg.com/${'a'.repeat(1030)}.mp4` }),
    });
    assert.equal(longMp4.status, 400);
    assert.equal((await longMp4.json()).error.code, 'INVALID_MEDIA_URL');

    // 7. IPv6 /64 bucketing + sustained limit + global circuit breaker (atomic)
    const v6a = '2001:db8:abcd:0001::1';
    const v6b = '2001:db8:abcd:0001:ffff:1111:2222:3333';
    const v6Other = '2001:db8:abcd:0002::1';
    assert.equal(
      (await fetch(`${base}/api/resolve`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-forwarded-for': v6a },
        body: JSON.stringify({ input: '1773005814061511090' }),
      })).status,
      200,
    );
    assert.equal(
      (await fetch(`${base}/api/resolve`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-forwarded-for': v6b },
        body: JSON.stringify({ input: '1773005814061511090' }),
      })).status,
      200,
    );
    // 3rd from same /64 hits burst limit (2)
    assert.equal(
      (await fetch(`${base}/api/resolve`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-forwarded-for': v6b },
        body: JSON.stringify({ input: '1773005814061511090' }),
      })).status,
      429,
    );
    // Distinct /64 succeeds (uses 4th global slot: allowedOrigin #1 + v6a #2 + v6b #3 + v6Other #4)
    assert.equal(
      (await fetch(`${base}/api/resolve`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-forwarded-for': v6Other },
        body: JSON.stringify({ input: '1773005814061511090' }),
      })).status,
      200,
    );
    // 5th global request hits global limit without burning fresh IP's burst bucket
    const globalDenied = await fetch(`${base}/api/resolve`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-forwarded-for': '203.0.113.200' },
      body: JSON.stringify({ input: '1773005814061511090' }),
    });
    assert.equal(globalDenied.status, 429);
    // Advance burst window by 61s: fresh IP still has full quota, v6a hits sustained limit (3) after 1 more
    now += 61_000;
    assert.equal(
      (await fetch(`${base}/api/resolve`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-forwarded-for': '203.0.113.200' },
        body: JSON.stringify({ input: '1773005814061511090' }),
      })).status,
      200,
    );
    assert.equal(
      (await fetch(`${base}/api/resolve`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-forwarded-for': v6a },
        body: JSON.stringify({ input: '1773005814061511090' }),
      })).status,
      200,
    );
    assert.equal(
      (await fetch(`${base}/api/resolve`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-forwarded-for': v6a },
        body: JSON.stringify({ input: '1773005814061511090' }),
      })).status,
      429,
    );

    // 8. Health rate limit & 404 flood guard
    assert.equal(
      (await fetch(`${base}/api/health`, { headers: { 'x-forwarded-for': '198.51.100.50' } })).status,
      200,
    );
    assert.equal(
      (await fetch(`${base}/api/health`, { headers: { 'x-forwarded-for': '198.51.100.50' } })).status,
      200,
    );
    assert.equal(
      (await fetch(`${base}/api/health`, { headers: { 'x-forwarded-for': '198.51.100.50' } })).status,
      429,
    );

    assert.equal(
      (await fetch(`${base}/missing-1.js`, { headers: { 'x-forwarded-for': '198.51.100.60' } })).status,
      404,
    );
    assert.equal(
      (await fetch(`${base}/missing-2.js`, { headers: { 'x-forwarded-for': '198.51.100.60' } })).status,
      404,
    );
    assert.equal(
      (await fetch(`${base}/missing-3.js`, { headers: { 'x-forwarded-for': '198.51.100.60' } })).status,
      429,
    );

    // 9. Vulnerability scanner probes trigger 8-strike temporary 60s IP ban
    const scannerIp = '198.51.100.99';
    const probes = [
      '/.env',
      '/wp-login.php',
      '/wp-admin',
      '/phpmyadmin',
      '/xmlrpc.php',
      '/.git/config',
      '/cgi-bin/env.cgi',
      '/actuator/health',
    ];
    for (const probe of probes) {
      const pRes = await fetch(`${base}${probe}`, { headers: { 'x-forwarded-for': scannerIp } });
      assert.equal(pRes.status, 404, `Expected 404 for scanner probe ${probe}`);
    }
    const bannedRes = await fetch(`${base}/api/health`, {
      headers: { 'x-forwarded-for': scannerIp },
    });
    assert.equal(bannedRes.status, 429);
    assert.equal(bannedRes.headers.get('retry-after'), '60');
    assert.equal((await bannedRes.json()).error.code, 'RATE_LIMITED');
  } finally {
    security.dispose();
    await new Promise((resolve) => server.close(resolve));
    await fs.promises.rm(pubDir, { recursive: true, force: true });
  }
});

test('per-IP convert/download concurrency cap (max 2) and raw MP4 global cap (max 4)', async () => {
  const pubDir = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'pulsegif-conc-pub-'));
  const workDir = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'pulsegif-conc-work-'));

  const fakeGif = path.join(workDir, 'fake.gif');
  await fs.promises.writeFile(
    fakeGif,
    Buffer.from([0x47, 0x49, 0x46, 0x38, 0x39, 0x61, 0x20, 0x00, 0x10, 0x00, 0x00, 0x3b]),
  );

  const releaseConvert = [];
  const releaseMp4 = [];

  const { app, security } = createApp({
    publicDir: pubDir,
    trustProxy: true,
    convertRateLimit: 50,
    convertSustainedRateLimit: 50,
    convertGlobalRateLimit: 50,
    convertMaxConcurrentPerIp: 2,
    mp4ProxyPerIpMaxConcurrent: 2,
    mp4ProxyGlobalMaxConcurrent: 4,
    converter: {
      isFfmpegAvailable: async () => true,
      killAllActive: () => {},
      convertRemoteMp4ToGif: () =>
        new Promise((resolve) => {
          releaseConvert.push(() =>
            resolve({
              outPath: fakeGif,
              bytes: 12,
              width: 32,
              height: 16,
              cleanup: async () => {},
            }),
          );
        }),
    },
    proxyMp4Fn: (_url, res, { filename }) =>
      new Promise((resolve) => {
        res.setHeader('Content-Type', 'video/mp4');
        res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
        releaseMp4.push(() => {
          res.end(Buffer.from('0000ftyp'));
          resolve({ bytes: 8 });
        });
      }),
  });

  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const base = `http://127.0.0.1:${port}`;

  try {
    // 1. Per-IP concurrent convert/download limit = 2
    const c1 = fetch(`${base}/api/convert`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-forwarded-for': '198.51.100.10' },
      body: JSON.stringify({ mp4Url: 'https://video.twimg.com/tweet_video/1.mp4' }),
    });
    const c2 = fetch(`${base}/api/download?format=gif&url=${encodeURIComponent('https://video.twimg.com/tweet_video/2.mp4')}`, {
      headers: { 'x-forwarded-for': '198.51.100.10' },
    });
    await new Promise((r) => setTimeout(r, 25));

    const c3 = await fetch(`${base}/api/convert`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-forwarded-for': '198.51.100.10' },
      body: JSON.stringify({ mp4Url: 'https://video.twimg.com/tweet_video/3.mp4' }),
    });
    assert.equal(c3.status, 503);
    assert.equal(c3.headers.get('retry-after'), '5');
    assert.equal((await c3.json()).error.code, 'SERVER_BUSY');

    // Different IP still succeeds
    const cOther = fetch(`${base}/api/convert`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-forwarded-for': '198.51.100.11' },
      body: JSON.stringify({ mp4Url: 'https://video.twimg.com/tweet_video/4.mp4' }),
    });
    await new Promise((r) => setTimeout(r, 25));

    while (releaseConvert.length > 0) releaseConvert.shift()();
    const convResults = await Promise.all([c1, c2, cOther]);
    for (const r of convResults) assert.equal(r.status, 200);
    await Promise.all(convResults.map((r) => r.arrayBuffer()));
    for (let i = 0; i < 20 && security.convertIpGuard.getStats().globalActive > 0; i += 1) {
      await new Promise((r) => setTimeout(r, 10));
    }
    assert.equal(security.convertIpGuard.getStats().globalActive, 0);

    // 2. Raw MP4 global cap = 4 (2 from IP A + 2 from IP B; 5th from IP C -> 503)
    const mp4Url = encodeURIComponent('https://video.twimg.com/tweet_video/m.mp4');
    const mp4Reqs = [
      fetch(`${base}/api/download?format=mp4&url=${mp4Url}`, { headers: { 'x-forwarded-for': '198.51.100.21' } }),
      fetch(`${base}/api/download?format=mp4&url=${mp4Url}`, { headers: { 'x-forwarded-for': '198.51.100.21' } }),
      fetch(`${base}/api/download?format=mp4&url=${mp4Url}`, { headers: { 'x-forwarded-for': '198.51.100.22' } }),
      fetch(`${base}/api/download?format=mp4&url=${mp4Url}`, { headers: { 'x-forwarded-for': '198.51.100.22' } }),
    ];
    await new Promise((r) => setTimeout(r, 25));

    const mp4Overflow = await fetch(`${base}/api/download?format=mp4&url=${mp4Url}`, {
      headers: { 'x-forwarded-for': '198.51.100.23' },
    });
    assert.equal(mp4Overflow.status, 503);
    assert.equal(mp4Overflow.headers.get('retry-after'), '5');

    while (releaseMp4.length > 0) releaseMp4.shift()();
    const mp4Results = await Promise.all(mp4Reqs);
    for (const r of mp4Results) assert.equal(r.status, 200);
    await Promise.all(mp4Results.map((r) => r.arrayBuffer()));
    for (let i = 0; i < 20 && security.mp4ProxyGuard.getStats().globalActive > 0; i += 1) {
      await new Promise((r) => setTimeout(r, 10));
    }
    assert.equal(security.mp4ProxyGuard.getStats().globalActive, 0);

    assert.equal(security.apkGlobalGuard, undefined);
  } finally {
    security.dispose();
    await new Promise((resolve) => server.close(resolve));
    await fs.promises.rm(pubDir, { recursive: true, force: true });
    await fs.promises.rm(workDir, { recursive: true, force: true });
  }
});

test('dev-mode omits HSTS, allows localhost origin, supports allowedOrigins override, and blocks traversal/null-byte/malformed paths with strikes', async () => {
  const pubDir = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'pulsegif-edge-pub-'));
  await fs.promises.writeFile(path.join(pubDir, 'index.html'), '<h1>Edge</h1>');

  const { app, security } = createApp({
    publicDir: pubDir,
    trustProxy: false,
    allowLocalhostOrigins: true,
    allowedOrigins: ['https://custom.pulsegif.example'],
    converter: {
      isFfmpegAvailable: async () => true,
      killAllActive: () => {},
      convertRemoteMp4ToGif: async () => {
        throw new Error('unused');
      },
    },
  });

  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();

  const rawGet = (rawPath) =>
    new Promise((resolve, reject) => {
      const req = http.request({ host: '127.0.0.1', port, path: rawPath, method: 'GET' }, (res) => {
        res.resume();
        res.on('end', () => resolve(res));
      });
      req.on('error', reject);
      req.end();
    });

  try {
    const devHealth = await fetch(`http://127.0.0.1:${port}/api/health`, {
      headers: { origin: 'http://localhost:5173' },
    });
    assert.equal(devHealth.status, 200);
    assert.equal(devHealth.headers.get('strict-transport-security'), null);
    assert.equal(devHealth.headers.get('access-control-allow-origin'), 'http://localhost:5173');

    const customOk = await fetch(`http://127.0.0.1:${port}/api/health`, {
      headers: { origin: 'https://custom.pulsegif.example' },
    });
    assert.equal(customOk.status, 200);
    assert.equal(customOk.headers.get('access-control-allow-origin'), 'https://custom.pulsegif.example');

    const traversal = await rawGet('/..%2f..%2fetc/passwd');
    assert.equal(traversal.statusCode, 403);

    const nullByte = await rawGet('/index%00.html');
    assert.equal(nullByte.statusCode, 400);

    const badPct = await rawGet('/%E0%A4%A');
    assert.equal(badPct.statusCode, 400);

    assert.equal(security.abuseTracker.size(), 1);
  } finally {
    security.dispose();
    await new Promise((resolve) => server.close(resolve));
    await fs.promises.rm(pubDir, { recursive: true, force: true });
  }
});

test('visitorHash rotates daily, differs by secret, emits 16 hex chars, and classifies bots/UAs coarsely', () => {
  const day1 = Date.parse('2026-12-23T10:00:00Z');
  const day1Later = Date.parse('2026-12-23T23:59:59Z');
  const day2 = Date.parse('2026-12-24T00:00:00Z');
  const ua = 'Mozilla/5.0 (Linux; Android 14) Chrome/126.0.0.0 Mobile Safari/537.36';

  const h1 = visitorHash('198.51.100.42', ua, { secret: 'secret-a', nowFn: () => day1 });
  const h1Later = visitorHash('198.51.100.42', ua, { secret: 'secret-a', nowFn: () => day1Later });
  const h2 = visitorHash('198.51.100.42', ua, { secret: 'secret-a', nowFn: () => day2 });
  const hOtherSecret = visitorHash('198.51.100.42', ua, { secret: 'secret-b', nowFn: () => day1 });

  assert.match(h1, /^[0-9a-f]{16}$/);
  assert.equal(h1, h1Later);
  assert.notEqual(h1, h2);
  assert.notEqual(h1, hOtherSecret);

  assert.equal(classifyUserAgent(ua), 'chrome');
  assert.equal(classifyUserAgent('Mozilla/5.0 (Macintosh) Firefox/128.0'), 'firefox');
  assert.equal(classifyUserAgent('Mozilla/5.0 (iPhone) Version/17.0 Safari/605.1.15'), 'safari');
  assert.equal(classifyUserAgent('Dart/3.14 (dart:io)'), 'android-app');
  assert.equal(classifyUserAgent('CustomClient/1.0'), 'other');

  assert.equal(isLikelyBot(''), true);
  assert.equal(isLikelyBot('curl/8.5.0'), true);
  assert.equal(isLikelyBot('GoogleStackdriverMonitoring/1.0'), true);
  assert.equal(isLikelyBot(ua), false);

  assert.equal(extractTraceId('0123456789abcdef0123456789abcdef/42;o=1'), '0123456789abcdef0123456789abcdef');
  assert.equal(extractTraceId('not-a-valid-trace'), null);
});

test('structured logger emits valid Cloud Logging JSON with trace correlation and zero PII/URL/UA leakage', async () => {
  const pubDir = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'pulsegif-obs-pub-'));
  const workDir = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'pulsegif-obs-work-'));
  await fs.promises.writeFile(path.join(pubDir, 'index.html'), '<!doctype html><h1>PulseGIF</h1>');
  await fs.promises.writeFile(path.join(pubDir, 'main.dart.js'), 'console.log("app");');
  const fakeGif = path.join(workDir, 'out.gif');
  await fs.promises.writeFile(
    fakeGif,
    Buffer.from([0x47, 0x49, 0x46, 0x38, 0x39, 0x61, 0x20, 0x00, 0x10, 0x00, 0x00, 0x3b]),
  );

  const lines = [];
  const prevProject = process.env.GOOGLE_CLOUD_PROJECT;
  process.env.GOOGLE_CLOUD_PROJECT = 'demo-project-123';
  const now = Date.parse('2026-12-23T18:00:00Z');
  let shouldFailConvert = false;

  const logger = createLogger({
    write: (line) => lines.push(line),
    nowFn: () => now,
  });

  const { app, security } = createApp({
    publicDir: pubDir,
    trustProxy: true,
    logger,
    visitorHashSecret: 'test-visitor-secret',
    nowFn: () => now,
    resolveRateLimit: 10,
    convertRateLimit: 10,
    apkRateLimit: 1,
    resolveFn: async (tweetId) => ({
      tweetId,
      items: [{ url: 'https://video.twimg.com/tweet_video/test.mp4', type: 'gif' }],
    }),
    proxyMp4Fn: async (_url, res) => {
      res.setHeader('Content-Type', 'video/mp4');
      res.end(Buffer.from('0000ftyp'));
      return { bytes: 8 };
    },
    converter: {
      isFfmpegAvailable: async () => true,
      killAllActive: () => {},
      convertRemoteMp4ToGif: async () => {
        if (shouldFailConvert) {
          const err = new Error('fail');
          err.name = 'AppError';
          throw Object.assign(err, { status: 500, code: 'INTERNAL_ERROR' });
        }
        return {
          outPath: fakeGif,
          bytes: 12,
          width: 32,
          height: 16,
          cleanup: async () => {},
        };
      },
    },
  });

  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  const base = `http://127.0.0.1:${port}`;
  const humanUa = 'Mozilla/5.0 (X11; Linux x86_64) Chrome/126.0.0.0 Safari/537.36';
  const traceId = 'abcdef0123456789abcdef0123456789';
  const waitForLogs = async (predicate) => {
    for (let i = 0; i < 30; i += 1) {
      const parsed = lines.map((line) => JSON.parse(line));
      if (predicate(parsed)) return parsed;
      await new Promise((r) => setTimeout(r, 15));
    }
    return lines.map((line) => JSON.parse(line));
  };

  try {
    // 1. Page view on "/" and SPA route, with trace header; static asset skipped at INFO
    const home = await fetch(`${base}/?secretQuery=doNotLogMe`, {
      headers: {
        'user-agent': humanUa,
        'x-forwarded-for': '203.0.113.77',
        'x-cloud-trace-context': `${traceId}/999;o=1`,
      },
    });
    assert.equal(home.status, 200);
    await home.text();

    const spa = await fetch(`${base}/some/route`, {
      headers: { 'user-agent': humanUa, 'x-forwarded-for': '203.0.113.77' },
    });
    assert.equal(spa.status, 200);
    await spa.text();

    const asset = await fetch(`${base}/main.dart.js`, {
      headers: { 'user-agent': humanUa, 'x-forwarded-for': '203.0.113.77' },
    });
    assert.equal(asset.status, 200);
    await asset.text();

    // 2. Bot UA gets served but emits zero analytics events
    const botHome = await fetch(`${base}/`, {
      headers: {
        'user-agent': 'GoogleStackdriverMonitoring/1.0',
        'x-forwarded-for': '203.0.113.88',
      },
    });
    assert.equal(botHome.status, 200);
    await botHome.text();

    // 3. Resolve + Convert (ok: true and ok: false -> 5xx ERROR)
    const resolveRes = await fetch(`${base}/api/resolve`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'user-agent': humanUa,
        'x-forwarded-for': '203.0.113.77',
      },
      body: JSON.stringify({ input: 'https://x.com/tester/status/1773005814061511090' }),
    });
    assert.equal(resolveRes.status, 200);
    await resolveRes.json();

    const convOk = await fetch(`${base}/api/convert`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'user-agent': humanUa,
        'x-forwarded-for': '203.0.113.77',
      },
      body: JSON.stringify({
        mp4Url: 'https://video.twimg.com/tweet_video/test.mp4',
        quality: 'compact',
      }),
    });
    assert.equal(convOk.status, 200);
    await convOk.arrayBuffer();

    shouldFailConvert = true;
    const convFail = await fetch(`${base}/api/convert`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'user-agent': humanUa,
        'x-forwarded-for': '203.0.113.77',
      },
      body: JSON.stringify({ mp4Url: 'https://video.twimg.com/tweet_video/test.mp4' }),
    });
    assert.equal(convFail.status, 500);
    await convFail.json();

    // 4. MP4 download + APK redirect + 429 rate_limited event + 4xx WARNING log
    const mp4Res = await fetch(
      `${base}/api/download?format=mp4&url=${encodeURIComponent('https://video.twimg.com/tweet_video/test.mp4')}`,
      { headers: { 'user-agent': humanUa, 'x-forwarded-for': '203.0.113.77' } },
    );
    assert.equal(mp4Res.status, 200);
    await mp4Res.arrayBuffer();

    const apkOk = await fetch(`${base}/download/pulsegif.apk`, {
      redirect: 'manual',
      headers: { 'user-agent': humanUa, 'x-forwarded-for': '203.0.113.77' },
    });
    assert.equal(apkOk.status, 302);
    await apkOk.text();

    const apkLimited = await fetch(`${base}/download/pulsegif.apk`, {
      redirect: 'manual',
      headers: { 'user-agent': humanUa, 'x-forwarded-for': '203.0.113.77' },
    });
    assert.equal(apkLimited.status, 429);
    await apkLimited.json();

    const entries = await waitForLogs((parsed) => {
      const convEvents = parsed.filter((e) => e.type === 'analytics' && e.event === 'convert');
      const rlEvents = parsed.filter((e) => e.type === 'analytics' && e.event === 'rate_limited');
      return convEvents.length >= 2 && rlEvents.length >= 1;
    });

    // Never log raw IP, query string, tweet URL/ID, handle, or full UA
    const combined = lines.join('\n');
    assert.doesNotMatch(combined, /203\.0\.113\.77/);
    assert.doesNotMatch(combined, /203\.0\.113\.88/);
    assert.doesNotMatch(combined, /doNotLogMe/);
    assert.doesNotMatch(combined, /1773005814061511090/);
    assert.doesNotMatch(combined, /video\.twimg\.com/);
    assert.doesNotMatch(combined, /Chrome\/126\.0\.0\.0/);

    // Request logs: asset skipped at INFO, 5xx -> ERROR, 4xx -> WARNING, trace populated
    const reqLogs = entries.filter((e) => e.type === 'request');
    assert.equal(reqLogs.some((e) => e.route === 'asset'), false);
    const homeReq = reqLogs.find((e) => e.route === 'page' && e.bot === false);
    assert.ok(homeReq);
    assert.equal(homeReq.severity, 'INFO');
    assert.equal(homeReq.status, 200);
    assert.equal(typeof homeReq.latencyMs, 'number');
    assert.equal(
      homeReq['logging.googleapis.com/trace'],
      `projects/demo-project-123/traces/${traceId}`,
    );

    const errReq = reqLogs.find((e) => e.route === '/api/convert' && e.status === 500);
    assert.ok(errReq);
    assert.equal(errReq.severity, 'ERROR');

    const warnReq = reqLogs.find((e) => e.route === '/download/pulsegif.apk' && e.status === 429);
    assert.ok(warnReq);
    assert.equal(warnReq.severity, 'WARNING');

    // Analytics events
    const analytics = entries.filter((e) => e.type === 'analytics');
    assert.equal(analytics.some((e) => e.bot === true), false);

    const pageViews = analytics.filter((e) => e.event === 'page_view');
    assert.deepEqual(
      pageViews.map((e) => e.path),
      ['/', 'spa'],
    );
    assert.match(pageViews[0].visitor, /^[0-9a-f]{16}$/);

    const resolves = analytics.filter((e) => e.event === 'resolve');
    assert.equal(resolves.length, 1);
    assert.equal(resolves[0].ok, true);
    assert.equal(resolves[0].mediaCount, 1);

    const converts = analytics.filter((e) => e.event === 'convert');
    assert.equal(converts.length, 2);
    const convTrue = converts.find((e) => e.ok === true);
    const convFalse = converts.find((e) => e.ok === false);
    assert.ok(convTrue);
    assert.equal(convTrue.quality, 'compact');
    assert.equal(convTrue.bytes, 12);
    assert.equal(convTrue.width, 32);
    assert.equal(convTrue.height, 16);
    assert.equal(typeof convTrue.durationMs, 'number');
    assert.ok(convFalse);
    assert.equal(convFalse.errorCode, 'INTERNAL_ERROR');

    assert.equal(analytics.filter((e) => e.event === 'download_mp4' && e.ok === true).length, 1);
    assert.equal(analytics.filter((e) => e.event === 'apk_download').length, 1);
    const rl = analytics.find((e) => e.event === 'rate_limited');
    assert.ok(rl);
    assert.equal(rl.route, '/download/pulsegif.apk');
    assert.equal(rl.code, 'RATE_LIMITED');
  } finally {
    if (prevProject === undefined) delete process.env.GOOGLE_CLOUD_PROJECT;
    else process.env.GOOGLE_CLOUD_PROJECT = prevProject;
    security.dispose();
    await new Promise((resolve) => server.close(resolve));
    await fs.promises.rm(pubDir, { recursive: true, force: true });
    await fs.promises.rm(workDir, { recursive: true, force: true });
  }
});
