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
  MAX_MP4_BYTES,
  assertSafeTwimgUrl,
  createPinnedLookup,
  downloadTwimgToFile,
  isPublicIp,
  performSafeMediaRequest,
} = require('../src/ssrf');
const { resolveTweetMedia } = require('../src/resolver');
const {
  TMP_PREFIX,
  buildDownloadFilename,
  createConverterPool,
  readGifDimensions,
} = require('../src/converter');
const { createApp } = require('../server');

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

    // APK route returns JSON 404 when absent
    const missingApk = await fetch(`${base}/download/pulsegif.apk`);
    assert.equal(missingApk.status, 404);
    assert.match(missingApk.headers.get('content-type') || '', /application\/json/);
    assert.equal((await missingApk.json()).error.code, 'NOT_FOUND');

    // APK route streams attachment headers when present
    const apkDir = path.join(pubDir, 'downloads');
    await fs.promises.mkdir(apkDir, { recursive: true });
    await fs.promises.writeFile(path.join(apkDir, 'pulsegif.apk'), Buffer.from('PK\x03\x04fakeapk'));
    const apkRes = await fetch(`${base}/download/pulsegif.apk`);
    assert.equal(apkRes.status, 200);
    assert.equal(apkRes.headers.get('content-type'), 'application/vnd.android.package-archive');
    assert.equal(apkRes.headers.get('content-disposition'), 'attachment; filename="pulsegif.apk"');
    assert.equal(apkRes.headers.get('cache-control'), 'no-cache');
    assert.equal((await apkRes.arrayBuffer()).byteLength, 11);

    const apkHead = await fetch(`${base}/download/pulsegif.apk`, { method: 'HEAD' });
    assert.equal(apkHead.status, 200);
    assert.equal(apkHead.headers.get('content-type'), 'application/vnd.android.package-archive');
    assert.equal(apkHead.headers.get('content-disposition'), 'attachment; filename="pulsegif.apk"');
    assert.equal(apkHead.headers.get('content-length'), '11');
    assert.equal((await apkHead.arrayBuffer()).byteLength, 0);
  } finally {
    await new Promise((resolve) => server.close(resolve));
    await fs.promises.rm(pubDir, { recursive: true, force: true });
    await fs.promises.rm(workDir, { recursive: true, force: true });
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
