# PulseGIF — QA Verification Report

**Date:** 2026-12-23
**Target:** Local running server at `http://localhost:8080` (untouched), repository at `/home/antigravity`, Android release APK at `/home/antigravity/x-gif-saver.apk`
**Constraints Honored:** Server on port `8080` kept running; zero `gcloud` commands executed; zero application source files modified; zero failing checks silently waived.

## Overall QA Verdict: **FAIL**

While core happy-path functionality, automated test suites (`npm test` 10/10, `flutter analyze` 0 issues, `flutter test` 8/8), binary GIF encoding (`GIF89a` + exact `NETSCAPE2.0` infinite-loop extension + accurate dimension/byte headers), temp-file cleanup, SSRF allowlist blocking, Android APK manifest/icons/archive integrity, and deployment bundle size (`127 MiB` for `node_modules` + `public`) all **passed**, the verification pass identified:

1. **1 real backend defect (`DEF-001`, Medium):** Deleted/nonexistent tweet IDs return `502 UPSTREAM_UNAVAILABLE` instead of `404 POST_NOT_FOUND` due to `vxTwitter` returning HTTP `200` with an HTML error page, causing `mapFailurePrecedence` (`src/resolver.js:378`) to receive `[404, 502]`.
2. **2 literal checklist failures caused by spec mismatches (`SPEC-001`, `SPEC-002`):**
   - `https://x.com/jack/status/20` returns `400 INVALID_URL` instead of `404` (ID length strictly enforced as `^\d{10,25}$` per `docs/architecture.md` lines 239 & 250 and `docs/prd.md` line 285). A 19-digit text-only tweet (`1585841080431321088`) returns `422 NO_ANIMATED_MEDIA` per `docs/architecture.md` lines 352 & 608 (not `404`).
   - `GET /api/download?url=https://x.com/...` returns `400 INVALID_MEDIA_URL` instead of `200 video/mp4` (endpoint strictly requires an encoded `twimg.com` MP4 URL per `docs/architecture.md` line 561; returns `200 video/mp4` with valid `ftyp` magic bytes when passed the resolved `video.twimg.com` URL).
3. **1 release-signing advisory (`REL-001`, Low/Info):** `/home/antigravity/x-gif-saver.apk` is non-debuggable (`debuggable=false`) but signed with `CN=Android Debug` keystore. Must be re-signed with a production release keystore before store distribution.
4. **1 live rate-limit note (`OBS-001`, Info):** 4 additional live SSRF probes and 1 `/api/download` metadata probe returned HTTP `429 RATE_LIMITED` after exhausting the shared 12 req/min convert/download limit during QA (those SSRF vectors are verified by passing unit tests in `test/server.test.js`).

---

## Summary Pass/Fail Matrix

| # | Area | Check | Expected | Observed | Verdict |
|---|---|---|---|---|---|
| 1.1 | Syntax | `node --check server.js` & `src/*.js` | Exit `0` | Exit `0` (`server.js`, `converter.js`, `resolver.js`, `ssrf.js`, `url-parser.js`) | **PASS** |
| 1.2 | Tests | `npm test` (`node --test test/server.test.js`) | All pass | 10/10 pass, 0 fail (`1109.67 ms`) | **PASS** |
| 1.3 | Flutter | `flutter analyze` | No issues | `No issues found!` (`3.4s`) | **PASS** |
| 1.4 | Flutter | `flutter test` | All pass | 8/8 pass (`url_parser_test.dart` [3], `widget_test.dart` [2], `controller_test.dart` [3]) | **PASS** |
| 2.1 | Live API | `GET /api/health` | `200`, `{"status":"ok","ffmpeg":true}` | `200 OK`, `{"status":"ok","ffmpeg":true}` | **PASS** |
| 2.2 | Live API | `POST /api/resolve` (standard X URL) | `200`, `type: "gif"`, `video.twimg.com` `.mp4` | `200 OK`, `type: "gif"`, `https://video.twimg.com/tweet_video/GJr7YTEbkAAzUBP.mp4` (`1794×1080`) | **PASS** |
| 2.3 | Live API | `POST /api/resolve` (mobile share string w/ emoji & `?s=20&t=abc`) | `200`, identical tweet ID & media | `200 OK`, byte-for-byte identical 715-byte JSON body | **PASS** |
| 2.4 | Live API | `POST /api/convert` (`quality: "original"`) | `200 image/gif`, headers, `GIF89a`, `NETSCAPE2.0`, `>10000` B | `200 OK`, `530626` B, `800×481`, `GIF89a`, `NETSCAPE2.0` @ offset `781`, trailer `0x3b` | **PASS** |
| 2.5 | Live API | `POST /api/convert` (`quality: "compact"`) | `200 image/gif`, smaller than `original`, valid binary | `200 OK`, `227058` B (-57.2%), `480×289`, `GIF89a`, `NETSCAPE2.0` @ offset `781`, trailer `0x3b` | **PASS** |
| 2.6 | Cleanup | `/tmp/xgif-*` after conversions & downloads | `0` leftover temp files | `0` files before, after convert, and after download | **PASS** |
| 2.7a | Live API | `GET /api/download?url=https://x.com/...&format=mp4` (literal QA URL) | `200 video/mp4`, `ftyp` | `400 INVALID_MEDIA_URL` (endpoint expects `twimg.com` MP4 URL, not X post URL) | **FAIL** (`SPEC-002`) |
| 2.7b | Live API | `GET /api/download?url=<video.twimg.com mp4>&format=mp4` (contract URL) | `200 video/mp4`, `ftyp` at `4..7` | `200 OK`, `video/mp4`, `47986` B, bytes `0..11` = `00000018 66747970 69736f35` (`ftypiso5`) | **PASS** |
| 2.7c | Live API | `GET /api/download?url=<video.twimg.com mp4>&quality=compact&format=gif` | `200 image/gif`, valid binary | `200 OK`, `image/gif`, `227058` B, `GIF89a`, `480×289`, `NETSCAPE2.0` @ offset `781` | **PASS** |
| 2.8 | Error | Non-Twitter URL (`https://example.com/foo`) | `400`, plain-language message | `400 INVALID_URL`, plain-language copy | **PASS** |
| 2.9a | Error | Text-only tweet (`https://x.com/jack/status/20`, literal QA URL) | `404`, "no GIF or video" | `400 INVALID_URL` (rejected by `^\d{10,25}$` rule) | **FAIL** (`SPEC-001`) |
| 2.9b | Error | Text-only 19-digit tweet (`https://x.com/elonmusk/status/1585841080431321088`) | `422 NO_ANIMATED_MEDIA` (contract) | `422 NO_ANIMATED_MEDIA`, plain-language copy | **PASS** (contract) |
| 2.9c | Error | Nonexistent 19-digit tweet (`1234567890123456789` / `1683300160602460160`) | `404 POST_NOT_FOUND` (contract) | `502 UPSTREAM_UNAVAILABLE` (`vxTwitter` returns `200` HTML error page) | **FAIL** (`DEF-001`) |
| 2.10a | SSRF | `POST /api/convert` `https://evil.example.com/clip.mp4` | `400`/`403` blocked | `400 INVALID_MEDIA_URL` | **PASS** |
| 2.10b | SSRF | `POST /api/convert` `http://169.254.169.254/latest/meta-data/` | `400`/`403` blocked | `400 INVALID_MEDIA_URL` | **PASS** |
| 2.10c | SSRF | `POST /api/convert` `https://video.twimg.com@evil.example.com/clip.mp4` | `400`/`403` blocked | `400 INVALID_MEDIA_URL` | **PASS** |
| 2.10d | SSRF | `POST /api/convert` `http://video.twimg.com/tweet_video/GJr7YTEbkAAzUBP.mp4` | `400`/`403` blocked | `400 INVALID_MEDIA_URL` | **PASS** |
| 2.10e | SSRF | Extra live probes (`:8443`, `.evil.com`, `[::1]`, `127.0.0.1`, `/api/download` metadata) | `400`/`403` blocked | `429 RATE_LIMITED` (live limit hit; unit-tested in `server.test.js` #2) | **BLOCKED (429)** (`OBS-001`) |
| 2.11 | Routing | `GET /api`, `GET /api/`, `GET /api/unknown`, `POST /api/unknown` | `404` JSON `NOT_FOUND` | `404` JSON `{"error":{"code":"NOT_FOUND",...}}` on all | **PASS** |
| 2.12 | Static | `GET /` and `GET /favicon.png` | `200 text/html`, `200 image/png` | `200 text/html; charset=utf-8` and `200 image/png` (`3462` B, PNG magic `89504e470d0a1a0a`) | **PASS** |
| 2.13 | Robustness | Empty input, malformed JSON, 17 KiB body, invalid quality, bare 19-digit ID, query-smuggled URL | Clean HTTP codes, no jargon | `400 EMPTY_INPUT`, `400 INVALID_PARAMETER`, `413 PAYLOAD_TOO_LARGE`, `400 INVALID_PARAMETER`, `200 OK`, `400 INVALID_URL` | **PASS** |
| 3.1 | APK | Exists, non-empty, valid ZIP/APK (`unzip -t`) | Valid archive | `49809729` B (`48M`), `No errors detected in compressed data` | **PASS** |
| 3.2 | APK | `android.permission.INTERNET` | Present | Present (`WRITE_EXTERNAL_STORAGE` also scoped `maxSdkVersion="28"`) | **PASS** |
| 3.3 | APK | `android:usesCleartextTraffic` | `"false"` | `android:usesCleartextTraffic="false"` | **PASS** |
| 3.4 | APK | `android:launchMode` | `singleTop` (`1`) | `android:launchMode="1"` on `com.pulsegif.pulse_gif.MainActivity` | **PASS** |
| 3.5 | APK | Share intent filter | `SEND` + `DEFAULT` + `text/plain` | Present on exported `MainActivity` | **PASS** |
| 3.6 | APK | `androidx.core.content.FileProvider` | `com.pulsegif.pulse_gif.fileprovider` | Present (`exported="false"`, `grantUriPermissions="true"`, `res/8K.xml` `<cache-path name="shared" path="shared/" />`) | **PASS** |
| 3.7 | APK | Launcher icons, package ID, version | Present & accurate | `com.pulsegif.pulse_gif` v`1.0.0` (`1`), label `PulseGIF`, `mipmap/ic_launcher` (`48`, `72`, `96`, `144`, `192` px) + `anydpi-v26` adaptive icon (`res/BW.xml`, `432×432` fg `res/qx.png`, `#fff7f4ee` bg) | **PASS** |
| 3.8 | APK | Signing certificate | Release cert for store | `CN=Android Debug` (acceptable for local QA, replace before store publish) | **WARN** (`REL-001`) |
| 4.1 | Deploy | No `Dockerfile` or `project.toml` in `/home/antigravity/` | Absent | Confirmed absent (depth 1 & 2) | **PASS** |
| 4.2 | Deploy | `du -sm node_modules public` | `< 250 MiB` | `86 MiB` + `41 MiB` = **`127 MiB`** (`+ src/`, `server.js`, `package.json` ≈ `130 MiB` total) | **PASS** |

---

## Detailed Commands & Observed Outputs

### 1. Syntax & Automated Test Suites

#### 1.1 JavaScript Syntax Check
```bash
node --check server.js && for f in src/*.js; do echo "Checking $f"; node --check "$f" || exit 1; done && echo "ALL_SYNTAX_OK"
```
**Output (exit 0):**
```text
Checking src/converter.js
Checking src/resolver.js
Checking src/ssrf.js
Checking src/url-parser.js
ALL_SYNTAX_OK
```

#### 1.2 Node Test Suite
```bash
npm test
```
**Output (exit 0):**
```text
TAP version 13
ok 1 - URL parser matches all 16 canonical parity vectors and rejects empty @ userinfo
ok 2 - SSRF guards validate twimg hosts, reject @ delimiter, and block all private/special IPs
ok 3 - createPinnedLookup rejects DNS answers containing private IPs
ok 4 - performSafeMediaRequest blocks bad redirects, >3 hops, DNS rebind, oversize Content-Length, chunked >30 MiB, and bad MIME/ftyp
ok 5 - resolver selects highest-bitrate MP4, falls back to vxtwitter, handles quotes, tooLong, and caps upstream body
ok 6 - converterPool enforces 503 SERVER_BUSY concurrency cap, cancels aborted queue waiters, and cleans temp files
ok 7 - two-pass ffmpeg-static converts synthetic MP4 to looping GIF and cleans temp files
ok 8 - buildDownloadFilename matches FR-06 contract
ok 9 - HTTP routes enforce health, 413 body cap, /api JSON 404, X-Forwarded-For trust, rate limit, CORS, and SPA fallback
ok 10 - full copy audit confirms zero banned tech-stack or jargon terms across backend and frontend copy
# tests 10 | # pass 10 | # fail 0 | # duration_ms 1109.671015
```

#### 1.3 Flutter Static Analysis & Unit/Widget Tests
```bash
# Cwd: /home/antigravity/flutter_app
flutter analyze && flutter test
```
**Output (exit 0):**
```text
Analyzing flutter_app...
No issues found! (ran in 3.4s)
00:00 +0: loading /home/antigravity/flutter_app/test/url_parser_test.dart
00:00 +0: URL parser matches all 16 canonical parity vectors
00:00 +1: Server URL validation trims slashes, checks octets, rejects query/fragment, and restricts http to local hosts
00:00 +2: Filename builder and size formatter match PRD contract
00:01 +3: PulseGIF renders idle screen cleanly with no jargon
00:03 +4: (widget_test.dart: Empty submit shows friendly inline helper)
00:03 +5: Quote-tweet fallback renders attribution banner and quoted handle
00:04 +6: (controller_test.dart: Race-token discards stale Original response, caches presets, and closes every http.Client)
00:05 +7: Keyboard Tab + Enter activates Get GIF validation
00:05 +8: All tests passed!
```

Verified test file counts in `/home/antigravity/flutter_app/test/`:
- `url_parser_test.dart`: 3 `test()` blocks
- `widget_test.dart`: 2 `testWidgets()` blocks
- `controller_test.dart`: 1 `test()` + 2 `testWidgets()` blocks
Total: **8 tests, 8 passed.**

---

### 2. Live Backend API & Binary GIF Verification (`http://localhost:8080`)

#### 2.1 Health & Static Assets
```bash
curl -i -sS http://localhost:8080/api/health
curl -sS -o /tmp/qa_root.html -D /tmp/qa_root.hdr http://localhost:8080/
curl -sS -o /tmp/qa_favicon.png -D /tmp/qa_favicon.hdr http://localhost:8080/favicon.png
python3 -c 'import pathlib; b=pathlib.Path("/tmp/qa_favicon.png").read_bytes(); print("len:", len(b), "magic:", b[:8].hex())'
```
**Observed:**
- `GET /api/health` → `HTTP/1.1 200 OK`, `Content-Type: application/json; charset=utf-8`, `Cache-Control: no-store`, body: `{"status":"ok","ffmpeg":true}`.
- Security headers present across responses: `X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer`, `X-Frame-Options: DENY`.
- CORS headers on `/api/*`: `Access-Control-Allow-Origin: *`, `Access-Control-Expose-Headers: Content-Disposition,X-Gif-Bytes,X-Gif-Width,X-Gif-Height`.
- `GET /` → `HTTP/1.1 200 OK`, `Content-Type: text/html; charset=utf-8`, `Cache-Control: no-cache` (serves Flutter Web `index.html`).
- `GET /favicon.png` → `HTTP/1.1 200 OK`, `Content-Type: image/png`, `Cache-Control: public, max-age=86400`, `len: 3462`, `magic: 89504e470d0a1a0a`.

#### 2.2 `/api/resolve` (Standard URL, Mobile Share String, Bare ID)
```bash
curl -sS -i -X POST http://localhost:8080/api/resolve \
  -H 'Content-Type: application/json' \
  -d '{"input":"https://x.com/KW7MD8FEWT7lMXx/status/1773005814061511090"}'

curl -sS -i -X POST http://localhost:8080/api/resolve \
  -H 'Content-Type: application/json' \
  -d '{"input":"Look at this 😂 https://twitter.com/KW7MD8FEWT7lMXx/status/1773005814061511090?s=20&t=abc"}'

curl -sS -X POST http://localhost:8080/api/resolve \
  -H 'Content-Type: application/json' \
  -d '{"input":"1773005814061511090"}'
```
**Observed:** All three returned `HTTP/1.1 200 OK` (`Content-Length: 715`) with **identical** JSON:
```json
{"tweetId":"1773005814061511090","sourceTweetId":"1773005814061511090","url":"https://x.com/KW7MD8FEWT7lMXx/status/1773005814061511090","isQuotedFallback":false,"hasSkippedPhotos":false,"defaultSelectedIndex":0,"allTooLong":false,"author":{"name":"SuperAppleMan🍎","handle":"KW7MD8FEWT7lMXx","avatarUrl":"https://pbs.twimg.com/profile_images/1906982622703824896/_uD_y1FO_200x200.jpg"},"text":"GIF\n#葬送のフリーレン","items":[{"index":0,"id":"1773005814061511090_0","type":"gif","mp4Url":"https://video.twimg.com/tweet_video/GJr7YTEbkAAzUBP.mp4","thumbnailUrl":"https://pbs.twimg.com/tweet_video_thumb/GJr7YTEbkAAzUBP.jpg","width":1794,"height":1080,"durationSec":0,"tooLong":false,"tooLongReason":null}]}
```

#### 2.3 `/api/convert` & Binary GIF Verification
```bash
MP4_URL="https://video.twimg.com/tweet_video/GJr7YTEbkAAzUBP.mp4"
curl -sS -o /tmp/qa_orig.gif -D /tmp/qa_orig.hdr -X POST http://localhost:8080/api/convert \
  -H 'Content-Type: application/json' \
  -d "{\"mp4Url\":\"$MP4_URL\",\"quality\":\"original\",\"filename\":\"qa_orig.gif\"}"

curl -sS -o /tmp/qa_compact.gif -D /tmp/qa_compact.hdr -X POST http://localhost:8080/api/convert \
  -H 'Content-Type: application/json' \
  -d "{\"mp4Url\":\"$MP4_URL\",\"quality\":\"compact\",\"filename\":\"qa_compact.gif\"}"

# Also verified with authorHandle & tweetId:
curl -sS -o /dev/null -D - -X POST http://localhost:8080/api/convert \
  -H 'Content-Type: application/json' \
  -d '{"mp4Url":"https://video.twimg.com/tweet_video/GJr7YTEbkAAzUBP.mp4","quality":"original","authorHandle":"KW7MD8FEWT7lMXx","tweetId":"1773005814061511090","index":0,"total":1,"type":"gif"}'
```
**Observed Headers & Python Binary Verification:**
```text
--- original ---
HTTP/1.1 200 OK
content-type=image/gif
content-disposition=attachment; filename="pulsegif-post-clip.gif"
bytes=530626 (>10000: True)
X-Gif-Bytes=530626 match=True
magic=b'GIF89a' exact_GIF89a=True
lsd_width=800 X-Gif-Width=800 match=True
lsd_height=481 X-Gif-Height=481 match=True
NETSCAPE2.0_offset=781 found=True (exact bytes: 21ff0b4e45545343415045322e300301000000)
trailer=3b valid_3b=True

--- original (with authorHandle & tweetId) ---
Content-Disposition: attachment; filename="pulsegif-KW7MD8FEWT7lMXx-1773005814061511090.gif"
Content-Length: 530626 | X-Gif-Bytes: 530626 | X-Gif-Width: 800 | X-Gif-Height: 481

--- compact ---
HTTP/1.1 200 OK
content-type=image/gif
content-disposition=attachment; filename="pulsegif-post-clip-compact.gif"
bytes=227058 (>10000: True)
X-Gif-Bytes=227058 match=True
magic=b'GIF89a' exact_GIF89a=True
lsd_width=480 X-Gif-Width=480 match=True
lsd_height=289 X-Gif-Height=289 match=True
NETSCAPE2.0_offset=781 found=True (exact bytes: 21ff0b4e45545343415045322e300301000000)
trailer=3b valid_3b=True
```
- **Size & dimension comparison:** `compact` (`227,058` B, `480×289`) is **57.2% smaller** than `original` (`530,626` B, `800×481`).
- **Security note (positive):** Arbitrary client-supplied `filename` (`"qa_orig.gif"`) is intentionally ignored; filenames are always synthesized safely from sanitized `authorHandle`, `tweetId`, `index`, `total`, `quality`, and `format`.
- **Temp cleanup (`ls -la /tmp/xgif-*`):** `ls: cannot access '/tmp/xgif-*': No such file or directory` before tests, after `/api/convert`, and after `/api/download`.

#### 2.4 `/api/download` Verification
```bash
# Literal QA request (X post URL)
curl -sS -o /tmp/qa_dl.mp4 -D /tmp/qa_dl.hdr -w "HTTP_CODE=%{http_code} SIZE_DOWNLOAD=%{size_download}\n" \
  "http://localhost:8080/api/download?url=https%3A%2F%2Fx.com%2FKW7MD8FEWT7lMXx%2Fstatus%2F1773005814061511090&index=0&quality=original&format=mp4"
```
**Observed (`FAIL` vs literal prompt expectation — see `SPEC-002`):**
```text
HTTP_CODE=400 SIZE_DOWNLOAD=128
{"error":{"code":"INVALID_MEDIA_URL","message":"This media link isn't supported. Try fetching the X post again.","detail":null}}
```
(Same `400 INVALID_MEDIA_URL` when unencoded.)

```bash
# Architecture-contract request (resolved video.twimg.com MP4 URL)
curl -sS -o /tmp/qa_dl_twimg.mp4 -D /tmp/qa_dl_twimg.hdr -w "HTTP_CODE=%{http_code} SIZE_DOWNLOAD=%{size_download}\n" \
  "http://localhost:8080/api/download?url=https%3A%2F%2Fvideo.twimg.com%2Ftweet_video%2FGJr7YTEbkAAzUBP.mp4&index=0&quality=original&format=mp4"
```
**Observed (`PASS` vs architecture contract):**
```text
HTTP_CODE=200 SIZE_DOWNLOAD=47986
Content-Type: video/mp4
Content-Disposition: attachment; filename="pulsegif-post-clip.mp4"
Content-Length: 47986
len: 47986 bytes[0:16]: b'\x00\x00\x00\x18ftypiso5\x00\x00\x02\x00' bytes[4:8]: b'ftyp' is_ftyp: True
```
Also verified `format=gif&quality=compact`: `200 OK`, `image/gif`, `227058` B, `GIF89a`, `480×289`, `NETSCAPE2.0` @ offset `781`.

#### 2.5 Error, SSRF, Routing & Copy Checks
```text
Non-Twitter URL (https://example.com/foo):
  HTTP 400 {"error":{"code":"INVALID_URL","message":"Copy a link from an X post (like x.com/…/status/…) and paste it here. You can also paste just the post ID.","detail":null}}

Text-only short ID (https://x.com/jack/status/20):
  HTTP 400 {"error":{"code":"INVALID_URL","message":"Copy a link from an X post (like x.com/…/status/…) and paste it here. You can also paste just the post ID.","detail":null}}

Text-only bare short ID ("20"):
  HTTP 400 {"error":{"code":"INVALID_URL",...}}

Text-only 19-digit tweet (https://x.com/elonmusk/status/1585841080431321088):
  HTTP 422 {"error":{"code":"NO_ANIMATED_MEDIA","message":"This post only contains text or still photos. Paste a post with a GIF or short video clip instead.","detail":null}}

Nonexistent 19-digit tweets (1234567890123456789, 1683300160602460160):
  HTTP 502 {"error":{"code":"UPSTREAM_UNAVAILABLE","message":"There may be a temporary connection hiccup. Please check your connection and try again in a moment.","detail":null}}

Upstream direct diagnostic:
  GET https://api.fxtwitter.com/status/1234567890123456789 -> HTTP/2 404 {"code":404,"message":"NOT_FOUND","tweet":null}
  GET https://api.vxtwitter.com/Twitter/status/1234567890123456789 -> HTTP/2 200 text/html ("Failed to scan your link! ...")
  GET https://api.fxtwitter.com/status/20 -> HTTP/2 200 {"tweet":{"id":"20","text":"just setting up my twttr",...}}

SSRF probes on POST /api/convert:
  https://evil.example.com/clip.mp4                  -> HTTP 400 INVALID_MEDIA_URL
  http://169.254.169.254/latest/meta-data/           -> HTTP 400 INVALID_MEDIA_URL
  https://video.twimg.com@evil.example.com/clip.mp4  -> HTTP 400 INVALID_MEDIA_URL
  http://video.twimg.com/tweet_video/GJr7YTEbkAAzUBP.mp4 -> HTTP 400 INVALID_MEDIA_URL
  https://video.twimg.com:8443/...                   -> HTTP 429 RATE_LIMITED (limit hit)
  https://video.twimg.com.evil.com/clip.mp4          -> HTTP 429 RATE_LIMITED (limit hit)
  https://[::1]/clip.mp4                             -> HTTP 429 RATE_LIMITED (limit hit)
  https://127.0.0.1/clip.mp4                         -> HTTP 429 RATE_LIMITED (limit hit)
  GET /api/download?url=http://169.254.169.254/...   -> HTTP 429 RATE_LIMITED (limit hit)

Unknown API routes (GET /api, GET /api/, GET /api/unknown, POST /api/unknown):
  HTTP 404 {"error":{"code":"NOT_FOUND","message":"We couldn't find what you were looking for.","detail":null}}

Extra input/robustness probes:
  Empty input ("") / whitespace ("   ") -> HTTP 400 EMPTY_INPUT ("Paste an X post link to get started.")
  Malformed JSON ("{bad")                -> HTTP 400 INVALID_PARAMETER
  17 KiB JSON payload                    -> HTTP 413 PAYLOAD_TOO_LARGE ("That request was too large to process.")
  Invalid quality ("ultra")              -> HTTP 400 INVALID_PARAMETER
  Foreign query smuggle (example.com/?next=https://x.com/...) -> HTTP 400 INVALID_URL
```
All observed error messages are plain-language with zero banned technical jargon (`ffmpeg`, `backend`, `endpoint`, `SSRF`, `fxtwitter`, `vxtwitter`, `JSON`, stack traces).

---

### 3. Android Release APK Verification (`/home/antigravity/x-gif-saver.apk`)

```bash
ls -lh /home/antigravity/x-gif-saver.apk
unzip -t /home/antigravity/x-gif-saver.apk | tail -n 10
/opt/android-sdk/cmdline-tools/latest/bin/apkanalyzer manifest print /home/antigravity/x-gif-saver.apk
/opt/android-sdk/cmdline-tools/latest/bin/apkanalyzer apk summary /home/antigravity/x-gif-saver.apk
/opt/android-sdk/cmdline-tools/latest/bin/apkanalyzer manifest debuggable /home/antigravity/x-gif-saver.apk
/opt/android-sdk/build-tools/36.0.0/aapt2 dump resources /home/antigravity/x-gif-saver.apk | grep -A 8 'resource 0x7f0a0000'
/opt/android-sdk/build-tools/36.0.0/apksigner verify --print-certs /home/antigravity/x-gif-saver.apk
```
**Observed:**
- File: `49,809,729` bytes (`48M`), valid ZIP/APK (`No errors detected in compressed data of /home/antigravity/x-gif-saver.apk.`).
- Package: `com.pulsegif.pulse_gif`, `versionCode="1"`, `versionName="1.0.0"`, `minSdkVersion="24"`, `targetSdkVersion="36"`, `compileSdkVersion="36"`, `debuggable="false"`, label `PulseGIF`, native ABIs: `arm64-v8a`, `armeabi-v7a`, `x86_64`.
- Permissions: `android.permission.INTERNET`, `android.permission.WRITE_EXTERNAL_STORAGE` (`maxSdkVersion="28"`), `com.pulsegif.pulse_gif.DYNAMIC_RECEIVER_NOT_EXPORTED_PERMISSION`. (`aapt2` notes implied `READ_EXTERNAL_STORAGE` `maxSdkVersion="28"`.)
- Application security flag: `android:usesCleartextTraffic="false"`.
- `MainActivity`: `android:exported="true"`, `android:launchMode="1"` (`singleTop`), intent filters:
  - `MAIN` + `LAUNCHER`
  - `android.intent.action.SEND` + `android.intent.category.DEFAULT` + `<data android:mimeType="text/plain" />`
- `FileProvider`: `androidx.core.content.FileProvider`, `android:exported="false"`, `android:grantUriPermissions="true"`, `android:authorities="com.pulsegif.pulse_gif.fileprovider"`, `android.support.FILE_PROVIDER_PATHS` → `res/8K.xml`:
  ```xml
  <paths><cache-path name="shared" path="shared/" /></paths>
  ```
- Launcher icons (`mipmap/ic_launcher`, resource `0x7f0a0000`, minified asset filenames in release build):
  - `mdpi`: `res/9w.png` (`48×48`, `2553` B)
  - `hdpi`: `res/yn.png` (`72×72`, `3883` B)
  - `xhdpi`: `res/FS.png` (`96×96`, `5343` B)
  - `xxhdpi`: `res/RJ.png` (`144×144`, `8190` B)
  - `xxxhdpi`: `res/o-.png` (`192×192`, `10586` B)
  - `anydpi-v26`: `res/BW.xml` adaptive icon (`color/ic_launcher_background` `#fff7f4ee`, `drawable/ic_launcher_foreground` `res/qx.png` `432×432`, `9279` B)
- Signing certificate: `CN=Android Debug` (SHA-256 `3ce88c8484ec0f66e1ab4ef24d317a131afe100201ee34e6e6c7367628919b13`).

---

### 4. Deployment Readiness Audit

```bash
ls -la /home/antigravity/Dockerfile /home/antigravity/project.toml 2>&1 || true
du -sm /home/antigravity/node_modules /home/antigravity/public /home/antigravity/src /home/antigravity/server.js /home/antigravity/package.json
```
**Observed:**
- No `Dockerfile` or `project.toml` present in `/home/antigravity/` (confirmed up to depth 2).
- `node_modules`: **`86 MiB`** (`87424 KiB`)
- `public`: **`41 MiB`** (`41440 KiB`)
- Combined (`node_modules` + `public`): **`127 MiB`** (well below the `250 MiB` threshold; adding `src/`, `server.js`, `package.json` stays `~130 MiB`).
- `.gcloudignore` properly excludes `flutter_app/`, `test/`, `docs/`, `*.apk`, `*.map`, and `public/canvaskit/*.symbols` while keeping `server.js`, `package.json`, `src/`, `node_modules/`, and `public/`.

---

## Defects, Discrepancies & Recommendations

### `DEF-001` (Medium — Real Backend Bug): Missing/deleted posts return `502` instead of `404`
- **Location:** `src/resolver.js` (`fetchUpstreamJson` lines 338–375, `mapFailurePrecedence` lines 377–388)
- **Evidence:** For nonexistent tweet IDs `1234567890123456789` and `1683300160602460160`:
  - Primary upstream (`api.fxtwitter.com`) returns HTTP `404` (`{"code":404,"message":"NOT_FOUND","tweet":null}`).
  - Fallback upstream (`api.vxtwitter.com`) returns HTTP `200` with `text/html` containing `"Failed to scan your link! This may be due to an incorrect link, private/suspended account, deleted tweet..."`.
  - `fetchUpstreamJson` returns `{ ok: false, status: 502 }` on the JSON parse failure, so `failureStatuses` is `[404, 502]`.
  - `mapFailurePrecedence` requires `statuses.every((s) => s === 404)`, so it returns `502 UPSTREAM_UNAVAILABLE` ("temporary connection hiccup") instead of `404 POST_NOT_FOUND` ("It may have been deleted, set to private, or restricted on X").
- **Contract Violated:** `docs/architecture.md` line 401 (`HTTP 404 on both (or explicit deleted/not-found status) → 404 POST_NOT_FOUND`).
- **Recommended Fix:** In `src/resolver.js`, detect `vxtwitter`'s HTML `"Failed to scan your link"` response (or preserve `404` from `fxtwitter` when `vxtwitter` returns non-JSON `text/html` error page) so missing/deleted posts consistently map to `404 POST_NOT_FOUND`. Add a regression test in `test/server.test.js`.

### `SPEC-001` (Checklist vs Architecture Mismatch): `https://x.com/jack/status/20` returns `400 INVALID_URL`
- **Evidence:** Both `src/url-parser.js:13-15`, `src/resolver.js:10`, and `flutter_app/lib/src/services/url_parser.dart:14-16` strictly require `^\d{10,25}$` per `docs/architecture.md` lines 239 & 250 and `docs/prd.md` line 285 ("short digits" → `INVALID_URL`). Live `api.fxtwitter.com/status/20` returns HTTP `200` with text-only tweet `"just setting up my twttr"`.
- **Additional nuance:** Even for valid 19-digit text-only tweets (`https://x.com/elonmusk/status/1585841080431321088`), the architecture contract returns **`422 NO_ANIMATED_MEDIA`**, not `404`.
- **Recommendation:** Either update the QA checklist to test a 19-digit text-only tweet expecting `422 NO_ANIMATED_MEDIA`, or (if pre-snowflake tweet links matter) relax the regex only for `/status/<id>` paths (`\d{1,25}`) while keeping bare IDs at `\d{10,25}` (updating both JS and Dart parsers + architecture/PRD docs in sync).

### `SPEC-002` (Checklist vs Architecture Mismatch): `GET /api/download` expects `twimg.com` MP4 URL, not X post URL
- **Evidence:** `server.js:369-370` validates `req.query.url` through `assertSafeTwimgUrl`, matching `docs/architecture.md` line 561 and Flutter client usage (`gif_api_client.dart:334`). Passing an `x.com` URL yields `400 INVALID_MEDIA_URL`; passing the resolved `https://video.twimg.com/tweet_video/GJr7YTEbkAAzUBP.mp4` yields `200 video/mp4` with valid `ftyp` magic bytes.
- **Recommendation:** Update the QA test script to supply the resolved `video.twimg.com` URL to `GET /api/download`.

### `REL-001` (Low / Release Readiness): APK signed with debug certificate
- **Evidence:** `apksigner verify --print-certs /home/antigravity/x-gif-saver.apk` shows `Signer #1 certificate DN: C=US, O=Android, CN=Android Debug` (though `debuggable=false`).
- **Recommendation:** Configure a proper release signing keystore before publishing to Google Play or distributing outside QA.

### `OBS-001` (Info — QA Note): Rate limit hit on extra SSRF probes
- **Evidence:** After 12 combined requests to `/api/convert` and `/api/download` within 60 seconds, 4 supplementary live SSRF probes (`:8443`, `.evil.com`, `[::1]`, `127.0.0.1`) and 1 `/api/download` metadata probe returned `429 RATE_LIMITED` with the expected plain-language copy. Re-running those 5 probes after the 60-second window can provide live confirmation in addition to passing unit test #2 in `test/server.test.js`.


---

## Post-QA Defect Resolution Addendum (`DEF-001`)

- **Fixed in:** `/home/antigravity/src/resolver.js` (`fetchUpstreamJson`) + regression tests in `/home/antigravity/test/server.test.js`.
- **Change:** When an upstream returns HTTP `200` with `text/html` containing `"Failed to scan your link!"`, `fetchUpstreamJson` now maps it to status `404` instead of `502` so primary `404` + fallback HTML error page yields `404 POST_NOT_FOUND` (while a real primary `502` outage remains `502 UPSTREAM_UNAVAILABLE`).
- **Verification:**
  - `node --check src/resolver.js && npm test`: **10/10 pass**.
  - Live `resolveTweetMedia('1234567890123456789')`: **`404 POST_NOT_FOUND`** (`"It may have been deleted, set to private, or restricted on X. PulseGIF only works with public posts."`).
- **Browser QA Note:** On the local remote-sandbox preview (`http://localhost:8080`), initial desktop load, Light/Dark themes, mobile `390×844` responsiveness (0 px overflow), zero banned tropes/tech-stack copy, and client-side invalid-link error UI all passed visually. The browser sandbox proxy returned non-JSON `403 Forbidden` on `POST http://localhost:8080/api/resolve`, whereas direct `curl` with full Chrome same-origin headers returned `HTTP/1.1 200 OK` from `server.js` (to be smoke-checked against the live HTTPS Cloud Run URL).

## User-Provided GIF Post Verification (`2135586411642491181`)

- **Post URL:** `https://x.com/Himanshu_jaa8/status/2135586411642491181` (`@Himanshu_jaa8`, `type: "gif"`)
- **Output (`original`):** `/home/antigravity/pulsegif-Himanshu_jaa8-2135586411642491181.gif` — `GIF89a`, exact `480 × 854` dimensions preserved as-is, `11,108,875` bytes (`~10.6 MiB` / `11.1 MB`), `NETSCAPE2.0` infinite-loop extension verified at offset `781`, trailer `0x3b`.
- **Cleanup:** `0` leftover `/tmp/xgif-*` files after `result.cleanup()`.
- **Cloud Run Status:** `x-gif-saver` revision `x-gif-saver-00001-js5` deployed on `core-nomad-dtpdm` (`us-west2`) with `Ready: True` at `https://x-gif-saver-1058073287126.us-west2.run.app`.

---

## QA Addendum (2026-12-23 — Compact Portrait GIF, Mobile Test & APK Download Route)

**Scope:** Re-verify automated test suites, live Compact vs Original portrait GIF conversion (`https://x.com/Himanshu_jaa8/status/2135586411642491181`), live `/download/pulsegif.apk` route + manifest, and updated upload size.
**Constraints Honored:** Server on port `8080` kept running; zero `gcloud` commands; zero source file edits.

### Addendum Verdict: **PASS** *(all addendum checks passed; prior baseline findings `DEF-001`, `SPEC-001`, `SPEC-002`, and `REL-001` remain documented above)*

### Addendum Pass/Fail Table

| # | Area | Check | Expected | Observed | Verdict |
|---|---|---|---|---|---|
| A.1 | Tests | `npm test` (`node --test test/server.test.js`) | 11/11 pass | **11/11 pass**, 0 fail (`4302.01 ms`), incl. portrait 480×854 compact test | **PASS** |
| A.2 | Flutter | `flutter analyze` | 0 issues | `No issues found!` (`5.1s`) | **PASS** |
| A.3 | Flutter | `flutter test` | 9/9 pass | **9/9 pass**, incl. `Mobile 390x844 Get GIF flow` test | **PASS** |
| A.4 | Live API | `POST /api/resolve` (`Himanshu_jaa8/status/2135586411642491181`) | `200`, `mp4Url` | `200 OK`, `type: "gif"`, `https://video.twimg.com/tweet_video/HaMggFEacAAOhz8.mp4` (`480×854`) | **PASS** |
| A.5 | Live GIF | `POST /api/convert` (`quality: "original"`) | `GIF89a`, `NETSCAPE2.0`, `480×854` | `200 image/gif`, **`11,052,726` B** (`10.54 MiB`), `480×854`, `GIF89a`, `NETSCAPE2.0` @ offset `781`, trailer `0x3b`, headers match | **PASS** |
| A.6 | Live GIF | `POST /api/convert` (`quality: "compact"`) | `GIF89a`, `NETSCAPE2.0`, `224×400` (`≤400px` long edge), `>70%` smaller | `200 image/gif`, **`2,140,623` B** (`2.04 MiB` / `2.14 MB`), `224×400` (long edge `400`), **`80.63%` smaller** (`0.1937×` of original), `GIF89a`, `NETSCAPE2.0` @ offset `781`, trailer `0x3b`, headers match | **PASS** |
| A.7 | Cleanup | `/tmp/xgif-*` after both conversions | `0` leftover files | `0` leftover files | **PASS** |
| A.8 | APK Route | `HEAD` & `GET /download/pulsegif.apk` | `200`, APK MIME, attachment, matching `Content-Length`, valid ZIP | `200 OK`, `application/vnd.android.package-archive`, `attachment; filename="pulsegif.apk"`, `Content-Length: 17345906` (`17.35 MB`), SHA-256 identical to disk, `unzip -t` clean | **PASS** |
| A.9 | APK Manifest | `apkanalyzer manifest print public/downloads/pulsegif.apk` | `INTERNET`, `usesCleartextTraffic="false"`, `singleTop`, `ACTION_SEND` `text/plain`, `FileProvider` | All present (`com.pulsegif.pulse_gif` v`1.0.0` / `2001`, `arm64-v8a` split, `debuggable="false"`) | **PASS** |
| A.10 | APK Signer | `apksigner verify --print-certs public/downloads/pulsegif.apk` | Release cert for store publish | `CN=Android Debug` (same `REL-001` advisory as baseline) | **WARN** (`REL-001`) |
| A.11 | Deploy | `du -sm node_modules public` | `< 250 MiB` | `86 MiB` + `58 MiB` = **`144 MiB`** (`87,424` + `58,384 KiB`) | **PASS** |

### Addendum Commands & Key Observed Outputs

```text
npm test:
  # tests 11 | # pass 11 | # fail 0 | # duration_ms 4302.006005
  (includes ok 8 - portrait 480x854 MP4 compact GIF is strictly smaller (<70% of original) and height <= 400)

flutter analyze && flutter test (Cwd: /home/antigravity/flutter_app):
  No issues found! (ran in 5.1s)
  00:05 +9: All tests passed!
  (includes Mobile 390x844 Get GIF flow renders stage rail, large-file nudge, Compact toggle, and error banner with zero exceptions)

POST /api/resolve {"input":"https://x.com/Himanshu_jaa8/status/2135586411642491181"}:
  HTTP/1.1 200 OK | Content-Length: 720
  mp4Url: https://video.twimg.com/tweet_video/HaMggFEacAAOhz8.mp4 | type: gif | width: 480 | height: 854

POST /api/convert (original):
  HTTP/1.1 200 OK | Content-Type: image/gif | Content-Disposition: attachment; filename="pulsegif-post-clip.gif"
  bytes=11052726 (10.54 MiB) | X-Gif-Bytes=11052726 (match=True) | lsd=480x854 | X-Gif-Width=480, X-Gif-Height=854 (match=True)
  magic=b'GIF89a' | NETSCAPE2.0_offset=781 | trailer=3b

POST /api/convert (compact):
  HTTP/1.1 200 OK | Content-Type: image/gif | Content-Disposition: attachment; filename="pulsegif-post-clip-compact.gif"
  bytes=2140623 (2.04 MiB) | X-Gif-Bytes=2140623 (match=True) | lsd=224x400 | X-Gif-Width=224, X-Gif-Height=400 (match=True)
  magic=b'GIF89a' | NETSCAPE2.0_offset=781 | trailer=3b
  reduction=80.63% (compact/original=0.1937)

ls -la /tmp/xgif-*:
  ls: cannot access '/tmp/xgif-*': No such file or directory

HEAD /download/pulsegif.apk & GET /download/pulsegif.apk:
  HTTP/1.1 200 OK
  Content-Type: application/vnd.android.package-archive
  Content-Disposition: attachment; filename="pulsegif.apk"
  Content-Length: 17345906
  Cache-Control: no-cache
  SHA-256 (downloaded & on-disk): 369aa1a772408b269f51821e23d2afd9211e3e873f9a663b9ff668fc6bb6e8d5
  unzip -t: No errors detected in compressed data of /tmp/qa2_dl.apk.

apkanalyzer & aapt2 (/home/antigravity/public/downloads/pulsegif.apk):
  package: com.pulsegif.pulse_gif | versionCode: 2001 | versionName: 1.0.0 | debuggable: false | native-code: arm64-v8a
  uses-permission: android.permission.INTERNET, android.permission.WRITE_EXTERNAL_STORAGE (maxSdkVersion=28)
  application: android:usesCleartextTraffic="false", label="PulseGIF"
  MainActivity: exported="true", launchMode="1" (singleTop), ACTION_SEND + DEFAULT + text/plain
  FileProvider: androidx.core.content.FileProvider, exported="false", authorities="com.pulsegif.pulse_gif.fileprovider", grantUriPermissions="true"
  apksigner: Signer #1 certificate DN: C=US, O=Android, CN=Android Debug (REL-001)

du -sm /home/antigravity/node_modules /home/antigravity/public:
  86  /home/antigravity/node_modules
  58  /home/antigravity/public
  (87424 KiB + 58384 KiB = 145808 KiB)
```
