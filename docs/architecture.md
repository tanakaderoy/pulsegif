# PulseGIF — Technical Architecture Specification

| Field | Value |
| --- | --- |
| **Product** | PulseGIF — True Looping GIF Converter for X/Twitter Posts |
| **Document Status** | v1.0 — Implementation-Ready Architecture |
| **Backend Runtime** | Node.js `v22.23.5` (`server.js`, zero web-framework dependencies, CommonJS) |
| **Client Runtime** | Unified Flutter `3.50.0` / Dart `3.14.0` (Web + Android APK) |
| **Hosting Target** | Google Cloud Run Starter Tier (stateless, single-instance `--max=1`, `512 MiB` RAM) |
| **Source Specs** | [`docs/prd.md`](./prd.md) · [`docs/design-system.md`](./design-system.md) |
| **Verified Example Post** | `https://x.com/KW7MD8FEWT7lMXx/status/1773005814061511090` |

> **Internal Engineering Spec Only:** All infrastructure, framework, encoder, and protocol names in this document (`Cloud Run`, `Node.js`, `FFmpeg`, `Flutter`, `MediaStore`, `ACTION_SEND`, `fxtwitter`, `vxtwitter`, HTTP codes) are strictly internal. Per PRD Section 6, **none of these terms may appear in any user-facing UI label, error message, HTML `<title>`/`<meta>`, tooltip, or Android resource string.**

---

## 1. Locked Environment & Platform Facts

Every value below is verified against the target environment and devbox toolchain. Do not substitute alternatives or re-introduce blocked endpoints.

### 1.1 Google Cloud Starter Tier Target

| Property | Locked Value |
| --- | --- |
| **Project ID** | `core-nomad-dtpdm` |
| **Project Number** | `1058073287126` |
| **Canonical Region** | `us-west2` |
| **Service Name** | `x-gif-saver` |
| **Deterministic URL** | `https://x-gif-saver-1058073287126.us-west2.run.app` |
| **Deploy Command** | `gcloud alpha run deploy x-gif-saver --source . --region=us-west2 --project=core-nomad-dtpdm --no-build --base-image=nodejs22 --run-upload --max=1 --no-cpu-boost --allow-unauthenticated` |
| **State & Auth** | **100% Stateless** — NO Firestore, NO Firebase Auth, NO database, NO Cloud Storage, NO Dockerfile, NO Cloud Build |
| **Instance Limits** | `512 MiB` default RAM (includes `/tmp` tmpfs!), `--max=1`, `--no-cpu-boost`, `250 MiB` compressed upload limit |
| **Blocked Upstream** | `cdn.syndication.twimg.com` returns **HTTP 403** from cloud IPs — **do not use** |

### 1.2 Verified Devbox Toolchain

| Tool | Version / Location | Notes |
| --- | --- | --- |
| **Node.js** | `v22.23.5` (`/opt/nvm/current/bin/node`) | Matches Cloud Run `--base-image=nodejs22`; runtime & test runner |
| **Bun** | `1.2.14` (`/usr/local/bun/bin/bun`) | Package installer **only**; never used for `start` or `test` |
| **Flutter** | `3.50.0` (channel `stable`, `/opt/flutter/bin/flutter`) | Unified Web + Android client builds |
| **Dart** | `3.14.0` | Bundled with Flutter `3.50.0` |
| **OpenJDK** | `21.0.13.0.3` (`/usr/bin/java`) | Android Gradle toolchain |
| **Android SDK** | Platforms `android-34`, `android-35`, `android-36` | Zero heavy native plugins required |

---

## 2. System Architecture & Deployment Topology

A single stateless Cloud Run container serves both the compiled Flutter Web static bundle (`public/`) and the JSON/binary API (`/api/*`) from the same origin. Phase 2 Android APKs reuse the exact same Flutter codebase and call the same HTTPS backend directly, adding native `ACTION_SEND` Share Sheet handling, `MediaStore.Downloads` saving, `FileProvider` GIF sharing, and a mobile-only server address override.

```mermaid
flowchart TD
    subgraph Clients["Clients (Unified Flutter 3.50 Codebase)"]
        WEB["Web Browser (Desktop & Mobile) - Same Origin"]
        AND["Android APK (Phase 2) - ACTION_SEND & Native Channel"]
    end

    subgraph CloudRun["Google Cloud Run Starter Tier (us-west2 · --max=1 · 512 MiB RAM)"]
        SRV["Node.js 22 HTTP Server (server.js)"]
        STATIC["Static Bundle (public/ - Flutter Web Release)"]
        PARSER["Strict URL Parser & Allowlist"]
        RES["Media Resolver Chain"]
        GUARD["SSRF Guard (DNS-Pinned IP + Redirect + 30 MiB Cap)"]
        FFMPEG["Two-Pass ffmpeg-static Pipeline (Max 2 Concurrent)"]
        TMP["/tmp tmpfs (Ephemeral, Cleaned in finally)"]
    end

    subgraph Upstreams["Verified External Hosts (HTTPS Only)"]
        FX["api.fxtwitter.com (Primary)"]
        VX["api.vxtwitter.com (Fallback)"]
        TWIMG["video.twimg.com / *.twimg.com (MP4 Stream Only)"]
    end

    WEB -->|"GET / & static assets"| SRV
    WEB -->|"POST /api/resolve, /api/convert, GET /api/download"| SRV
    AND -->|"HTTPS to configurable Server Address"| SRV

    SRV --> STATIC
    SRV --> PARSER
    PARSER --> RES
    RES -->|"1. Primary"| FX
    RES -->|"2. Fallback"| VX
    SRV --> GUARD
    GUARD -->|"Verified HTTPS MP4 <= 30 MiB"| TWIMG
    GUARD --> TMP
    TMP --> FFMPEG
    FFMPEG -->|"image/gif stream + dimension headers"| SRV
```

### Architectural Principles
1. **Zero-database, zero-secret simplicity**: No API keys, no user tables, no cookies, no server-side gallery. Nothing persists across requests.
2. **Same-origin Web, portable Android**: Web uses relative `/api/*` paths (zero cross-origin friction in production). Android defaults to `https://x-gif-saver-1058073287126.us-west2.run.app` and stores optional overrides only in local `SharedPreferences`.
3. **Minimal dependency surface**:
   - **Server**: `ffmpeg-static` is the **only** runtime npm dependency. Routing, HTTP client, DNS validation, concurrency limiting, static serving, and unit tests use Node.js 22 built-ins (`http`, `https`, `dns`, `net`, `fs`, `path`, `crypto`, `child_process`, `node:test`).
   - **Flutter**: `http`, `google_fonts`, and `web` only. Native Android capabilities use a single thin Kotlin `MethodChannel("com.pulsegif/native")`.
4. **Memory-first engineering**: Because `/tmp` on Cloud Run is RAM-backed `tmpfs` inside the `512 MiB` ceiling, every pipeline stage streams, bounds size, caps concurrency, and deletes temporary artifacts as soon as they are no longer needed.

---

## 3. Node.js Server Architecture & Packaging

### 3.1 Repository Layout (Root / Server)

```text
/home/antigravity/
├── package.json            # trustedDependencies: ["ffmpeg-static"]; node start/test scripts
├── server.js               # Complete HTTP server, API routes, SSRF guard, resolver, ffmpeg runner
├── .gcloudignore           # Keeps node_modules/ & public/; excludes flutter_app/, docs/, test/, *.apk
├── public/                 # Built Flutter Web output (copied from flutter_app/build/web)
├── test/
│   └── server.test.js      # node --test unit + integration tests (mocked upstream + real ffmpeg smoke)
├── docs/
│   ├── prd.md
│   ├── design-system.md
│   └── architecture.md
└── flutter_app/            # Unified Flutter Web & Android project (excluded from Cloud Run upload)
```

> Keeping `server.js` self-contained (or splitting into small cohesive CommonJS helper modules under `lib/` if readability benefits, e.g., `lib/url-parser.js`, `lib/ssrf.js`, `lib/resolver.js`, `lib/converter.js` imported by `server.js`) avoids build steps while keeping the Cloud Run upload trivial. Either layout works identically with `--no-build --run-upload`; if split into `lib/`, explicitly include `lib/` in `.gcloudignore` allow rules.

### 3.2 `package.json` Specification

Bun (`1.2.14`) blocks `postinstall` scripts by default unless explicitly trusted. `"trustedDependencies"` is mandatory so `bun install` downloads the Linux x64 `ffmpeg` binary into `node_modules/ffmpeg-static/`. Execution and testing stay strictly on standard Node.js `v22` to match the Cloud Run `--base-image=nodejs22` runtime.

```json
{
  "name": "pulsegif",
  "version": "1.0.0",
  "private": true,
  "type": "commonjs",
  "engines": {
    "node": ">=22.0.0"
  },
  "scripts": {
    "start": "node server.js",
    "test": "node --test test/server.test.js"
  },
  "dependencies": {
    "ffmpeg-static": "^5.2.0"
  },
  "trustedDependencies": [
    "ffmpeg-static"
  ]
}
```

**Why CommonJS (`"type": "commonjs"`)**: `ffmpeg-static` exports the binary path string directly via `module.exports`. Using CommonJS avoids ESM interop edge cases and requires zero transpilation or bundling.

### 3.3 Server Binding & Graceful Shutdown

```js
const PORT = Number(process.env.PORT) || 8080;
const HOST = process.env.K_SERVICE ? '0.0.0.0' : '127.0.0.1';

server.listen(PORT, HOST, () => {
  console.log(`PulseGIF listening on http://localhost:${PORT}`);
});
```

- `K_SERVICE` is injected automatically by Cloud Run, so production binds to `0.0.0.0:$PORT` for ingress while local development stays bound to `127.0.0.1:$PORT`.
- Logging `http://localhost:${PORT}` ensures local dev previews detect readiness deterministically.
- On `SIGTERM` / `SIGINT`: stop accepting new connections, kill any active `ffmpeg` child processes cleanly, purge remaining `/tmp/xgif-*` files, and exit within `5s` (Cloud Run gives `10s` grace before `SIGKILL`).
- Set HTTP server timeouts explicitly: `server.headersTimeout = 15_000`, `server.requestTimeout = 60_000`, `server.keepAliveTimeout = 65_000` (slightly above Google Cloud's load-balancer idle timeout to prevent race `502`s).

### 3.4 Cloud Run 512 MiB Memory Budget & Upload Footprint

> [!IMPORTANT]
> **Cloud Run `/tmp` shares the 512 MiB container RAM ceiling.** Every byte written to `/tmp/xgif-*.mp4`, `/tmp/xgif-*.png`, and `/tmp/xgif-*.gif` directly reduces RAM available to Node.js and `ffmpeg`.

| Component | Typical | Worst Case (2 Concurrent Jobs) | Mitigation |
| --- | --- | --- | --- |
| Node.js 22 runtime + HTTP server | ~60 MiB | ~75 MiB | Zero framework bloat; stream GIF from disk (never `fs.readFile` full GIF into V8 heap) |
| Active `ffmpeg` process RSS (`-threads 1`) | ~55 MiB | ~180 MiB (`2 × ~90 MiB`) | Two-pass avoids buffering decoded frames; `-threads 1` caps per-process decode pool |
| `/tmp/xgif-*.mp4` (input) | 1–6 MiB | ~60 MiB (`2 × 30 MiB` cap) | Hard `30 MiB` stream abort; deleted immediately after Pass 2 finishes |
| `/tmp/xgif-*.png` (palette) | < 0.1 MiB | < 0.2 MiB | Deleted immediately after Pass 2 finishes |
| `/tmp/xgif-*.gif` (output) | 1–8 MiB | ~80 MiB (`2 × 40 MiB` cap) | Hard `40 MiB` output check; streamed via `fs.createReadStream` and deleted on `close`/`finish`/`error` |
| **Total RAM** | **~120 MiB** | **~395 MiB** | **~117 MiB safety headroom** below 512 MiB OOM kill line |

**Compressed Upload Budget (`--no-build --run-upload`, 250 MiB limit):**
- `node_modules/ffmpeg-static/` (Linux x64 binary): ~75–80 MiB raw → ~28–32 MiB compressed
- `public/` (Flutter Web `--release` build): ~15–25 MiB raw → ~6–12 MiB compressed
- `server.js` + `package.json`: < 50 KiB
- **Estimated upload size: ~35–45 MiB compressed** (~18% of the `250 MiB` ceiling).

### 3.5 `.gcloudignore` Specification

Because `--no-build --run-upload` uploads `node_modules/` and `public/` **directly** from the devbox without running Cloud Build, **do not blindly include `.gitignore` via `#!include:.gitignore`** if `.gitignore` ignores `node_modules/` or `public/`. Use an explicit allow-by-default exclusion list:

```gitignore
# Explicitly exclude dev/mobile/doc artifacts; KEEP server.js, package.json, node_modules/, public/
.git/
.gitignore
.env
.env.*
.firebaserc
.android/
.gradle/
.gemini/
.pub-cache/
docs/
flutter_app/
test/
coverage/
tmp/
*.apk
*.aab
*.log
*.md
bun.lock
package-lock.json
```

> Verify prior to every deploy that `gcloud meta list-files-for-upload` includes `server.js`, `package.json`, `node_modules/ffmpeg-static/`, and `public/index.html`, and excludes `flutter_app/`, `docs/`, `test/`, and `*.apk`. Also verify `node_modules/ffmpeg-static/ffmpeg` is a **Linux x86-64 ELF binary** with execute bit (`chmod +x`).

---

## 4. URL Parsing & SSRF / Resource Guardrails

### 4.1 Strict X/Twitter Link Parser (Shared Parity: `server.js` & `url_parser.dart`)

Both the server and the Flutter client run the exact same deterministic parsing contract so invalid inputs fail instantaneously on-device while the server re-validates independently against hostile callers.

**Allowed Hostnames** (lowercased exact match after stripping **at most one** leading `www.`):
- `x.com`
- `twitter.com`
- `mobile.twitter.com`
- `mobile.x.com`
- `fxtwitter.com`
- `vxtwitter.com`
- `fixupx.com`

**Accepted Path Patterns** (case-insensitive on literal segments):
- `/<handle>/status/<id>` where `<handle>` matches `[A-Za-z0-9_]{1,30}`
- `/i/web/status/<id>`
- `/i/status/<id>`
- `/status/<id>`
- Optional trailing suffix ignored: `/video/<digits>`, `/photo/<digits>`, `/analytics`, trailing `/`, query string (`?...`), fragment (`#...`).
- `<id>` must be **strictly 10–25 ASCII digits** (`^\d{10,25}$`).

**Anti-Spoofing & Anti-Smuggling Algorithm:**
1. Trim leading/trailing whitespace, tabs, and newlines. Empty → `EMPTY_INPUT`.
2. If the entire trimmed string matches `^\d{10,25}$` → return `{ tweetId: trimmed }`.
3. Split input on whitespace into standalone tokens.
4. For each token, strip **only** balanced outer wrapper punctuation (`(`, `)`, `[`, `]`, `<`, `>`, `"`, `'`, trailing `.`, `,`, `;`, `!`, `?`). Never split on `?` or `/` inside a URL token.
5. For each candidate token:
   - Parse with standard URL parser (`new URL(token)` / `Uri.tryParse(token)`). If the token lacks a scheme but starts with an allowlisted hostname (or `www.` + allowlisted hostname) followed by `/`, prepend `https://` once and parse.
   - Require `protocol` ∈ `{ http:, https: }`, empty `username` and `password`, and `hostname` strictly in the allowlist Set (after removing at most one leading `www.`). Never use `.endsWith('x.com')`.
   - Reject any token whose outer host is **not** allowlisted — **never** regex-scan inside `query`, `fragment`, or `pathname` of a foreign host.
   - Validate `pathname` matches `^/(?:[A-Za-z0-9_]{1,30}/status|i/web/status|i/status|status)/(\d{10,25})(?:/(?:video|photo)/\d+|/analytics)?/?$`.
   - Return the first valid `tweetId` found among standalone tokens (mobile share captions contain plain text alongside one standalone X URL token).
6. If no token matched → `INVALID_URL`.

**Canonical Parity Test Vectors** (must pass identically in `test/server.test.js` and `flutter_app/test/url_parser_test.dart`):

| Input | Expected |
| --- | --- |
| `https://x.com/KW7MD8FEWT7lMXx/status/1773005814061511090` | `1773005814061511090` |
| `http://www.twitter.com/user_1/status/1773005814061511090/video/1?s=20&t=Abc#top` | `1773005814061511090` |
| `mobile.twitter.com/i/web/status/1773005814061511090` | `1773005814061511090` |
| `https://mobile.x.com/status/1773005814061511090/` | `1773005814061511090` |
| `https://fxtwitter.com/user/status/1773005814061511090/photo/1` | `1773005814061511090` |
| `https://vxtwitter.com/user/status/1773005814061511090?s=46` | `1773005814061511090` |
| `https://fixupx.com/user/status/1773005814061511090` | `1773005814061511090` |
| `Love this clip 😂\nhttps://x.com/user/status/1773005814061511090?s=20&t=xyz.` | `1773005814061511090` |
| `  1773005814061511090  ` | `1773005814061511090` |
| `2025` | REJECT (`INVALID_URL`) |
| `123456789` (9 digits) | REJECT (`INVALID_URL`) |
| `https://evil-x.com/user/status/1773005814061511090` | REJECT (`INVALID_URL`) |
| `https://notx.com/user/status/1773005814061511090` | REJECT (`INVALID_URL`) |
| `https://x.com.evil.com/user/status/1773005814061511090` | REJECT (`INVALID_URL`) |
| `https://evil.com@x.com/user/status/1773005814061511090` | REJECT (`INVALID_URL`) |
| `https://example.com/?next=https://x.com/user/status/1773005814061511090` | REJECT (`INVALID_URL`) |

### 4.2 SSRF Guardrails for Media Stream Fetches (`assertSafeTwimgUrl` + DNS-Pinned `https.get`)

Every outbound MP4 fetch (in `POST /api/convert` and `GET /api/download`) passes through a strict custom downloader built on Node's `https` module (never `fetch` with automatic redirects):

1. **URL Syntax & Origin Rules**:
   - `parsed.protocol === 'https:'` (reject `http:`, `file:`, `data:`, `ftp:`).
   - `parsed.username === '' && parsed.password === ''`.
   - `parsed.port === '' || parsed.port === '443'`.
   - `host = parsed.hostname.toLowerCase()` must NOT be an IP literal (`net.isIP(host) === 0`) and must satisfy:
     `host === 'video.twimg.com' || (host.endsWith('.twimg.com') && /^[a-z0-9-]+(?:\.[a-z0-9-]+)*\.twimg\.com$/.test(host))`.
2. **DNS-Rebinding Prevention (TOCTOU-Safe)**:
   - Provide a custom `lookup` callback to `https.request(...)` that resolves DNS and validates **every** returned IPv4/IPv6 address (including unwrapping IPv4-mapped IPv6 `::ffff:a.b.c.d`) against blocked non-public ranges before returning the IP to the socket:
     - IPv4: `0.0.0.0/8`, `10.0.0.0/8`, `100.64.0.0/10`, `127.0.0.0/8`, `169.254.0.0/16`, `172.16.0.0/12`, `192.0.0.0/24`, `192.168.0.0/16`, `198.18.0.0/15`, `224.0.0.0/4`, `240.0.0.0/4`.
     - IPv6: `::`, `::1`, `fc00::/7`, `fe80::/10`, `ff00::/8`, and any `::ffff:*` whose embedded IPv4 fails the IPv4 check.
   - Because the socket connects directly to the checked address, DNS rebinding between pre-check and connect is impossible.
3. **Manual Redirect Verification**:
   - Handle `301`, `302`, `303`, `307`, `308` explicitly with `MAX_REDIRECTS = 3`.
   - Resolve `Location` against the current hop URL, then re-run **both** `assertSafeTwimgUrl(nextUrl)` and DNS-pinned IP validation on every hop. Destroy the prior response body before following.
4. **Status, Content-Type, Magic Bytes, Size & Timeout Caps**:
   - Require upstream HTTP `200` (reject `206`, `403`, `404`, `5xx`).
   - Require `Content-Type` starting with `video/` or equal to `application/octet-stream` (reject `text/html` error pages).
   - Reject immediately if `Content-Length` header exceeds `MAX_MP4_BYTES = 30 * 1024 * 1024` (`30 MiB`).
   - Count streamed chunks in real time; abort with `req.destroy()` and delete partial temp file the instant `bytesReceived > MAX_MP4_BYTES`.
   - Idle socket timeout: `15_000 ms`; total download wall timeout: `25_000 ms`.
   - Before invoking `ffmpeg`, verify bytes `4..7` of the downloaded file equal ASCII `'ftyp'` (reject non-MP4 payloads cleanly).
   - Propagate client disconnect (`res.on('close')` before `res.writableEnded`) to destroy the upstream socket immediately.

### 4.3 Concurrency Guard, Rate Limiting & HTTP Hardening

| Guardrail | Limit / Policy | Response on Exceed |
| --- | --- | --- |
| **Global `ffmpeg` Concurrency** | `MAX_CONCURRENT_FFMPEG = 2` active jobs (small FIFO wait queue max `2` slots, max wait `10s`) | `503` `SERVER_BUSY` + `Retry-After: 5` |
| **Subprocess Timeout** | `35_000 ms` per pass (`45_000 ms` combined), `SIGKILL` on expiry | `504` `CONVERSION_TIMEOUT` |
| **Per-IP Rate Limit (`/api/resolve`)** | `30` requests / `60s` sliding window | `429` `RATE_LIMITED` + `Retry-After` |
| **Per-IP Rate Limit (`/api/convert`, `/api/download`)** | `12` requests / `60s` sliding window | `429` `RATE_LIMITED` + `Retry-After` |
| **Rate-Limit Map Cap** | Max `10_000` IP keys, pruned every `60s` (prevents header-spoof memory growth) | Evict oldest window entries |
| **JSON Request Body Limit** | `16 KiB` (`16_384` bytes) max on `POST /api/*` | `413` `PAYLOAD_TOO_LARGE` |
| **Filename Sanitization** | Strip leading `@`, allow `[A-Za-z0-9_]` up to 30 chars (fallback `post`), digits-only `tweetId` (fallback `clip`) | Eliminates header injection in `Content-Disposition` |

**Client IP Extraction:** On Cloud Run, the ingress proxy appends the real client IP to `X-Forwarded-For`; read the last valid entry before trusting socket remoteAddress (bounded to prevent spoofing crashes).

**Security & CORS Headers:**
- All responses: `X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer`, `X-Frame-Options: DENY`.
- `/api/*`: `Access-Control-Allow-Origin: *` (public stateless API, no cookies/credentials), `Access-Control-Allow-Methods: GET, POST, OPTIONS`, `Access-Control-Allow-Headers: Content-Type`, `Access-Control-Expose-Headers: Content-Disposition, X-Gif-Bytes, X-Gif-Width, X-Gif-Height`, `Access-Control-Max-Age: 86400`, `Cache-Control: no-store`. Preflight `OPTIONS` returns `204`.
- Static `public/` HTML: avoid blocking Flutter Web CanvasKit WASM — if setting CSP, include `'wasm-unsafe-eval'` in `script-src`, plus `connect-src 'self' https://fonts.googleapis.com https://fonts.gstatic.com` (or omit font external origins if fonts are bundled in `assets/fonts/`).

---

## 5. Verified Tweet Media Resolver Chain

`cdn.syndication.twimg.com` returns HTTP `403` from cloud IPs and is excluded permanently.

```mermaid
sequenceDiagram
    participant C as Client (Web / Android)
    participant S as server.js (/api/resolve)
    participant FX as api.fxtwitter.com
    participant VX as api.vxtwitter.com

    C->>S: POST /api/resolve { input }
    S->>S: parseTweetId(input)
    alt Invalid URL or bare ID
        S-->>C: 400 { error: { code: "INVALID_URL", message } }
    else Valid 10-25 digit tweetId
        S->>FX: GET /status/{tweetId} (UA: PulseGif/1.0, 10s timeout)
        alt FX returns 200 with tweet object
            S->>S: Extract animated items (outer -> quote 1 level deep)
        else FX fails (timeout / 4xx / 5xx / malformed JSON) OR ambiguous missing quote
            S->>VX: GET /Twitter/status/{tweetId} (10s timeout)
            S->>S: Extract animated items (outer -> qrt 1 level deep)
        end
        S->>S: Filter photos (hasSkippedPhotos), flag tooLong (gif>20s, video>15s)
        alt Animated item(s) found (even if tooLong)
            S-->>C: 200 ResolvedTweet JSON
        else Outer empty + quote inaccessible
            S-->>C: 422 { error: { code: "QUOTED_POST_UNAVAILABLE", message } }
        else Outer & quote have no animated media
            S-->>C: 422 { error: { code: "NO_ANIMATED_MEDIA", message } }
        else Upstream 404 / 403 / 429 / 5xx
            S-->>C: 404/403/429/502 clean error JSON
        end
    end
```

### 5.1 Primary Upstream — `fxtwitter`
- Request: `GET https://api.fxtwitter.com/status/${tweetId}`
- Headers: `User-Agent: Mozilla/5.0 (compatible; PulseGif/1.0)`, `Accept: application/json`
- Timeout: `10_000 ms` (`AbortSignal.timeout(10_000)`)
- Verified JSON fields:
  - `data.tweet.{ id, url, text, author: { name, screen_name, avatar_url }, media: { all: [...], videos: [...] }, quote?: { ... } }`
- Extraction rules:
  1. Read media list from `tweet.media?.all` (preserving post ordering), falling back to `tweet.media?.videos` if `media.all` is absent.
  2. Set `hasSkippedPhotos = mediaAll.some((m) => m.type === 'photo' || m.type === 'image')`.
  3. Keep animated entries where `m.type === 'gif' || m.type === 'video'`.
  4. **MP4 URL selection**:
     - `m.type === 'gif'`: use `m.url` (`https://video.twimg.com/tweet_video/...mp4`).
     - `m.type === 'video'`: if `Array.isArray(m.variants)`, filter strictly to `v.content_type === 'video/mp4'` whose URL passes `assertSafeTwimgUrl`, sort descending by `Number(v.bitrate) || 0`, and pick the highest-bitrate URL; fall back to `m.url` if `variants` is absent.
  5. **Fields per item**: `url` → `mp4Url`, `thumbnail_url` → `thumbnailUrl`, `width`, `height`, `durationSec = Number(m.duration) || 0` (`0` is normal for X GIFs).
  6. **1-level quote fallback**: If outer tweet yields `0` animated items and `tweet.quote` is present, repeat steps 1–5 **once** on `tweet.quote`. Set `isQuotedFallback = true`, `sourceTweetId = String(quote.id || tweetId)`, and attribute `author` to `quote.author` (preserving `hasSkippedPhotos` from outer/quoted post). If `tweet.quote_id` exists (or outer tweet signals a quote) but `tweet.quote` is null/empty without media, mark `quoteUnavailable = true`.

### 5.2 Fallback Upstream — `vxtwitter`
- Invoked when primary fails (network error, timeout, non-`200`, invalid JSON, missing `data.tweet`), or when primary returns `0` animated items and `quoteUnavailable` is true.
- Request: `GET https://api.vxtwitter.com/Twitter/status/${tweetId}`
- Headers: `User-Agent: Mozilla/5.0 (compatible; PulseGif/1.0)`, `Accept: application/json`
- Timeout: `10_000 ms`
- Verified JSON fields:
  - `{ user_name, user_screen_name, text, media_extended: [{ id_str, type: "gif"|"video"|"image", url, thumbnail_url, size: { width, height }, duration_millis }], qrt?: { ... } }`
- Extraction rules:
  1. `hasSkippedPhotos = mediaExtended.some((m) => m.type === 'image' || m.type === 'photo')`.
  2. Filter `m.type === 'gif' || m.type === 'video'`.
  3. `durationSec = Number(m.duration_millis) ? Number(m.duration_millis) / 1000 : 0`.
  4. `width = Number(m.size?.width) || 0`, `height = Number(m.size?.height) || 0`.
  5. **1-level quote fallback**: If outer tweet yields `0` animated items and `data.qrt?.media_extended` exists, extract **once** from `data.qrt`, set `isQuotedFallback = true`, and attribute `author` to `qrt.user_name` / `qrt.user_screen_name`.

### 5.3 Duration Limit Flagging (`tooLong`)

| Media `type` | Limit (`DURATION_LIMIT_SEC`) | `tooLongReason` | Behavior |
| --- | --- | --- | --- |
| `gif` | `20` seconds | `"gif_over_20s"` | Flagged `tooLong: durationSec > 20` |
| `video` | `15` seconds | `"video_over_15s"` | Flagged `tooLong: durationSec > 15` |

- **Mixed multi-item post** (e.g., 1 valid clip + 1 oversized clip): `/api/resolve` returns HTTP `200` with **all** animated items intact, `defaultSelectedIndex` pointing to the first item where `!tooLong`, and `allTooLong: false`. The client disables the oversized tile with a `"Too long"` badge while converting the valid sibling normally (FR-02).
- **Single oversized item (or all items oversized)**: `/api/resolve` still returns HTTP `200` with `items` intact, `defaultSelectedIndex: -1`, and `allTooLong: true`. This gives the client the real `mp4Url`, `durationSec`, `thumbnailUrl`, and `author` needed to display the PRD's length-limit error state **with a working `Raw MP4` recovery link**. `/api/convert` independently enforces duration limits during `ffmpeg` execution via `-t <CAP>`.

### 5.4 Upstream Failure Precedence
If both `fxtwitter` and `vxtwitter` fail:
- HTTP `404` on both (or explicit deleted/not-found status) → `404 POST_NOT_FOUND`
- HTTP `401` or `403` (protected/restricted) → `403 POST_RESTRICTED`
- HTTP `429` → `429 RATE_LIMITED`
- Network errors, timeouts, `5xx`, or malformed payloads → `502 UPSTREAM_UNAVAILABLE`

---

## 6. Memory-Safe Two-Pass `ffmpeg-static` MP4 → GIF Pipeline

Single-pass `split [a][b]; [a] palettegen ...; [b] paletteuse` buffers **all decoded frames** in RAM between `palettegen` and `paletteuse`, causing OOM kills under `512 MiB` RAM on `1080p` clips. PulseGIF uses a **strict two-pass disk-backed pipeline** with `-threads 1` and immediate temp-file eviction.

### 6.1 Quality Presets & Duration Caps

| Preset (`quality`) | Filter Graph (`<FILTER>`) | Output Timing & Sizing Rationale |
| --- | --- | --- |
| **`original`** *(default)* | `fps=20,scale='min(800,iw)':-1:flags=lanczos` | Exact `5 cs` (`50 ms`) GIF89a frame delay (zero timing jitter); preserves native width when `<= 800 px`; Lanczos keeps sharp edges & exact aspect ratio |
| **`compact`** | `fps=15,scale='min(480,iw)':-1:flags=lanczos` | ~`64%` fewer pixels + `25%` fewer frames than `800px@20fps` for small shareable Discord/Slack/chat sizes |

- **Duration cap (`<CAP>`)**:
  - `type === 'gif'` → `20`
  - `type === 'video'` → `15`
  - If `type` is omitted on `/api/convert` or `/api/download`, infer `'gif'` when `mp4Url` pathname starts with `/tweet_video/`, else default safely to `'video'` (`15s`).

### 6.2 Exact Two-Pass Invocation

Temp files live under `/tmp` with a `crypto.randomUUID()` prefix so concurrent jobs never collide:
- `inPath = /tmp/xgif-${uuid}.mp4`
- `palettePath = /tmp/xgif-${uuid}.png`
- `outPath = /tmp/xgif-${uuid}.gif`

Always invoke via `child_process.spawn(ffmpegPath, args, { shell: false, stdio: ['ignore', 'ignore', 'pipe'] })` (zero shell interpolation; retain only the last `4 KiB` of `stderr` for server logs).

**Pass 1 — Global Diff-Weighted Palette Generation:**
```text
ffmpeg -y -nostdin -hide_banner -loglevel error -threads 1 \
  -t <CAP> -i <inPath> \
  -vf "<FILTER>,palettegen=stats_mode=diff" \
  <palettePath>
```

**Pass 2 — Bayer-Dithered, Rectangle-Diff Looping GIF:**
```text
ffmpeg -y -nostdin -hide_banner -loglevel error -threads 1 \
  -t <CAP> -i <inPath> -i <palettePath> \
  -lavfi "<FILTER> [x]; [x][1:v] paletteuse=dither=bayer:bayer_scale=5:diff_mode=rectangle" \
  -loop 0 <outPath>
```

- `-t <CAP>` is placed **before** `-i <inPath>` so demuxing/decoding stops immediately at the cap.
- `-loop 0` writes the Netscape 2.0 application extension for infinite looping.
- `bayer_scale=5` + `diff_mode=rectangle` reduces flicker and cuts file size dramatically on static reaction-GIF backgrounds.

### 6.3 Exact GIF Header Dimension Parsing (Zero `ffprobe` Dependency)

Read only bytes `0..9` from `outPath` using `fs.promises.open`:
1. Verify `buf.subarray(0, 6).toString('ascii')` is `'GIF89a'` or `'GIF87a'`.
2. Read exact output dimensions (little-endian unsigned 16-bit integers):
   - `width = buf.readUInt16LE(6)`
   - `height = buf.readUInt16LE(8)`
3. Verify `width > 0 && height > 0`.
4. Read exact output byte length via `(await fs.promises.stat(outPath)).size`.
5. Reject with `422 OUTPUT_TOO_LARGE` if `gifBytes > MAX_GIF_BYTES` (`40 * 1024 * 1024`).

### 6.4 Staged Cleanup & Streaming Delivery

1. Inside the conversion `try { ... } finally { ... }`: delete `inPath` and `palettePath` **immediately** after Pass 2 completes — reclaiming up to `30 MiB` of `/tmp` RAM **before** streaming begins.
2. On `200 OK`: send headers, then pipe `fs.createReadStream(outPath)` directly to `res` (never buffers the entire GIF into Node heap).
3. Attach a once-guarded cleanup callback to `res.on('finish')`, `res.on('close')`, `res.on('error')`, and `stream.on('error')` to `fs.promises.rm(outPath, { force: true })`.
4. On any error before headers are sent, delete all three temp files (`inPath`, `palettePath`, `outPath`) inside `finally` via `Promise.allSettled`.
5. On server startup, best-effort delete any orphaned `/tmp/xgif-*` files.

---

## 7. Complete API Contract & Error Taxonomy

### 7.1 Endpoints

#### `GET /api/health`
Verifies process liveness and executable access (`fs.constants.X_OK`) on the `ffmpeg-static` binary.
- **`200 OK`**:
  ```json
  { "status": "ok", "ffmpeg": true }
  ```
- **`503 Service Unavailable`** (if binary missing/non-executable):
  ```json
  { "status": "degraded", "ffmpeg": false }
  ```

#### `POST /api/resolve`
- **Request (`application/json`, max `16 KiB`)**:
  ```json
  { "input": "https://x.com/KW7MD8FEWT7lMXx/status/1773005814061511090" }
  ```
- **`200 OK`**:
  ```json
  {
    "tweetId": "1773005814061511090",
    "sourceTweetId": "1773005814061511090",
    "url": "https://x.com/KW7MD8FEWT7lMXx/status/1773005814061511090",
    "isQuotedFallback": false,
    "hasSkippedPhotos": false,
    "defaultSelectedIndex": 0,
    "allTooLong": false,
    "author": {
      "name": "Example Author",
      "handle": "KW7MD8FEWT7lMXx",
      "avatarUrl": "https://pbs.twimg.com/profile_images/..."
    },
    "text": "Optional caption excerpt (truncated server-side to 280 chars)",
    "items": [
      {
        "index": 0,
        "id": "1773005814061511090_0",
        "type": "gif",
        "mp4Url": "https://video.twimg.com/tweet_video/Example.mp4",
        "thumbnailUrl": "https://pbs.twimg.com/tweet_video_thumb/Example.jpg",
        "width": 498,
        "height": 300,
        "durationSec": 0,
        "tooLong": false,
        "tooLongReason": null
      }
    ]
  }
  ```

#### `POST /api/convert`
- **Request (`application/json`, max `16 KiB`)**:
  ```json
  {
    "tweetId": "1773005814061511090",
    "authorHandle": "KW7MD8FEWT7lMXx",
    "index": 0,
    "total": 1,
    "mp4Url": "https://video.twimg.com/tweet_video/Example.mp4",
    "quality": "original",
    "type": "gif"
  }
  ```
  - `mp4Url` (required): validated by `assertSafeTwimgUrl`.
  - `quality` (optional, default `"original"`): `"original" | "compact"`.
  - `type` (optional): `"gif" | "video"` (inferred from `/tweet_video/` if omitted, else `"video"`).
  - `tweetId`, `authorHandle` (optional): sanitized strictly for filename generation.
  - `index` (optional, default `0`): non-negative integer (`0`-based).
  - `total` (optional, default `1`): positive integer; when `total > 1`, filename appends `-${index + 1}`.
- **`200 OK` Binary Response & Required Headers**:
  ```http
  Content-Type: image/gif
  Content-Disposition: attachment; filename="pulsegif-KW7MD8FEWT7lMXx-1773005814061511090.gif"
  Content-Length: 2148320
  X-Gif-Bytes: 2148320
  X-Gif-Width: 800
  X-Gif-Height: 482
  Access-Control-Expose-Headers: Content-Disposition, X-Gif-Bytes, X-Gif-Width, X-Gif-Height
  Cache-Control: no-store
  ```

#### `GET /api/download`
Convenience direct-download endpoint for `Raw MP4` streaming and direct GIF links.
- **Query parameters**:
  - `url` (required): encoded `twimg.com` MP4 URL (validated identically by `assertSafeTwimgUrl`).
  - `format` (optional, default `"gif"`): `"gif" | "mp4"`.
  - `quality` (optional, default `"original"`): `"original" | "compact"` (used when `format=gif`).
  - `index` (optional, default `0`), `total` (optional, default `1`), `tweetId`, `authorHandle`, `type`.
- **`format=mp4`**: Proxies the verified HTTPS `twimg.com` stream directly to `res` (zero `ffmpeg`, zero `/tmp` buffering, full SSRF + redirect + `30 MiB` byte cap) with `Content-Type: video/mp4` and `Content-Disposition: attachment; filename="pulsegif-<handle>-<postId>[-<N>].mp4"`.
- **`format=gif`**: Runs the exact same two-pass pipeline and returns identical headers as `POST /api/convert`.

#### Static Web Asset Fallback (`GET` / `HEAD` non-`/api/*`)
- Serves `/home/antigravity/public/` safely:
  1. Reject null bytes (`%00`) and decode path safely (`400` on malformed URI encoding).
  2. Resolve `const target = path.resolve(PUBLIC_DIR, '.' + decodedPath)` and confirm `target === PUBLIC_DIR || target.startsWith(PUBLIC_DIR + path.sep)`.
  3. Serve exact file if present (MIME map includes `.wasm: application/wasm`, `.js`, `.css`, `.json`, `.html`, `.svg`, `.png`, `.ico`, `.woff2`, `.ttf`).
  4. If missing and request path has no file extension (e.g., `/`), serve `public/index.html` (`Cache-Control: no-cache`). Missing asset paths with extensions return `404`.
  5. Cache policy: `no-cache` for `index.html`, `flutter_service_worker.js`, `version.json`, `manifest.json`; `public, max-age=86400` for assets.

### 7.2 Deterministic Filename Contract (Matches PRD FR-06)

| Scenario | Generated Filename |
| --- | --- |
| Single item, `original` | `pulsegif-<handle>-<tweetId>.gif` |
| Single item, `compact` | `pulsegif-<handle>-<tweetId>-compact.gif` |
| Multi-item (`index=i`, `total>1`), `original` | `pulsegif-<handle>-<tweetId>-<i+1>.gif` |
| Multi-item (`index=i`, `total>1`), `compact` | `pulsegif-<handle>-<tweetId>-<i+1>-compact.gif` |
| Raw MP4, single / multi-item | `pulsegif-<handle>-<tweetId>.mp4` / `pulsegif-<handle>-<tweetId>-<i+1>.mp4` |

### 7.3 Error JSON Schema & Plain-Language Code Mapping

Every non-`2xx` API response returns:
```json
{
  "error": {
    "code": "POST_NOT_FOUND",
    "message": "It may have been deleted, set to private, or restricted on X. PulseGIF only works with public posts.",
    "detail": null
  }
}
```

| HTTP | `error.code` | Plain-Language `error.message` (PRD-Aligned, Zero Jargon) |
| --- | --- | --- |
| `400` | `EMPTY_INPUT` | `Paste an X post link to get started.` |
| `400` | `INVALID_URL` | `Copy a link from an X post (like x.com/…/status/…) and paste it here. You can also paste just the post ID.` |
| `400` | `INVALID_MEDIA_URL` | `This media link isn't supported. Try fetching the X post again.` |
| `400` | `INVALID_PARAMETER` | `Something in this request wasn't valid. Refresh and try again.` |
| `403` | `POST_RESTRICTED` | `It may have been deleted, set to private, or restricted on X. PulseGIF only works with public posts.` |
| `404` | `POST_NOT_FOUND` | `It may have been deleted, set to private, or restricted on X. PulseGIF only works with public posts.` |
| `413` | `PAYLOAD_TOO_LARGE` | `That request was too large to process.` |
| `422` | `NO_ANIMATED_MEDIA` | `This post only contains text or still photos. Paste a post with a GIF or short video clip instead.` |
| `422` | `QUOTED_POST_UNAVAILABLE` | `This post doesn't have a GIF of its own, and the quoted post may be deleted or private.` |
| `422` | `MEDIA_TOO_LARGE` | `Its resolution or file size is higher than we can convert smoothly right now. You can still download the original video below.` |
| `422` | `OUTPUT_TOO_LARGE` | `Try Compact for a smaller size, or download the original video below.` |
| `422` | `UNSUPPORTED_MEDIA` | `This clip couldn't be converted. You can still try the original video below.` |
| `429` | `RATE_LIMITED` | `Please wait a few seconds and try again. Everything stays free — we just pace requests so it stays fast for everyone.` |
| `502` | `UPSTREAM_UNAVAILABLE` | `There may be a temporary connection hiccup. Please check your connection and try again in a moment.` |
| `503` | `SERVER_BUSY` | `Please wait a few seconds and try again. Everything stays free — we just pace requests so it stays fast for everyone.` |
| `504` | `CONVERSION_TIMEOUT` | `There may be a temporary connection hiccup. Please check your connection and try again in a moment.` |
| `500` | `INTERNAL_ERROR` | `Something went wrong on our end. Please try again in a moment.` |

---

## 8. Unified Flutter Web + Android Architecture (`/home/antigravity/flutter_app/`)

### 8.1 Minimal Dependencies (`pubspec.yaml`)

| Package | Purpose | Reason Included |
| --- | --- | --- |
| `http` | API calls (`/api/resolve`, `/api/convert`, `/api/health`) | Lightweight, pure Dart, works identically on Web & Android |
| `google_fonts` | `Space Grotesk`, `DM Sans`, `JetBrains Mono` | Matches `docs/design-system.md` (*Contact Sheet*) exactly |
| `web` | Browser Blob download, `URL.createObjectURL`, anchor click | Modern Dart JS interop replacing deprecated `dart:html` |

**Explicitly excluded** (to keep APK tiny, Gradle lean, and zero permission/plugin bloat): `shared_preferences`, `share_plus`, `receive_sharing_intent`, `path_provider`, `permission_handler`, `dio`, `video_player`.

### 8.2 Directory Layout (`flutter_app/`)

```text
flutter_app/
├── pubspec.yaml
├── web/
│   ├── index.html                        # SEO meta, theme-color, static preloader <h1>, first-frame removal
│   ├── manifest.json                     # Web app manifest (#F7F4EE / #141210 theme tokens)
│   └── icons/                            # App icons matching brand mark
├── android/
│   └── app/
│       ├── build.gradle.kts              # applicationId "com.pulsegif.app", compileSdk 36, targetSdk 35, minSdk 24
│       └── src/main/
│           ├── AndroidManifest.xml       # INTERNET only (maxSdkVersion=28 legacy opt), singleTop, ACTION_SEND, FileProvider
│           ├── res/xml/file_paths.xml    # Exposes cacheDir/shared/ for Share GIF
│           ├── res/values/strings.xml    # "PulseGIF" (zero tech-stack jargon)
│           └── kotlin/com/pulsegif/app/
│               └── MainActivity.kt       # MethodChannel("com.pulsegif/native") implementation
├── test/
│   └── url_parser_test.dart              # Mirrors canonical Node URL parity test vectors
└── lib/
    ├── main.dart                         # ensureSemantics() on Web, theme toggle, home scaffold
    └── src/
        ├── theme/
        │   └── app_theme.dart            # Exact tokens from design-system.md (PulseColors, AppTheme, AppTypography)
        ├── models/
        │   └── tweet_media.dart          # QualityPreset, MediaType, TweetAuthor, TweetMediaItem, ResolvedTweet, ConvertedGif, ApiError, filename helper
        ├── services/
        │   ├── url_parser.dart           # Exact Dart mirror of server.js parseTweetId()
        │   └── gif_api_client.dart       # HTTP client, base URL resolution, error mapping, /api/download URL builder
        ├── platform/
        │   ├── downloader.dart           # Abstract PlatformBridge + conditional export
        │   ├── downloader_stub.dart      # Fallback stub (unsupported platform)
        │   ├── downloader_web.dart       # package:web Blob download + Raw MP4 anchor trigger
        │   └── downloader_io.dart        # Android MethodChannel("com.pulsegif/native") wrapper
        └── widgets/
            ├── pulse_app_bar.dart        # Top bar (brand mark, wordmark, theme toggle, Android-only gear icon)
            ├── url_input_bar.dart        # Responsive input, Paste, Clear, Get GIF, Try example post, Ctrl+V/⌘V chip
            ├── quality_toggle.dart       # Original / Compact segmented control with animated thumb
            ├── stage_progress_rail.dart  # 3-step stage rail (Finding post -> Converting to GIF -> Ready)
            ├── result_preview_card.dart  # Level 1 card, checkerboard matte well, metadata, actions
            ├── media_thumbnail_strip.dart# Multi-item selector (shown only when >1 items; disabled tooLong badge)
            ├── inline_alert_banner.dart  # Warm-tinted semantic banners (error / warning / info)
            ├── server_settings_sheet.dart# Android-only bottom sheet (Server address, Save, Reset to default)
            └── footer_steps.dart         # 01/02/03 footer + concise FAQ disclosure
```

### 8.3 Client State, Race Protection & Session Cache

Keep orchestration in a focused `ChangeNotifier` (or state class inside `main.dart` / `home_screen.dart`):
1. **Race-Condition Prevention**: Maintain a monotonically increasing `int _requestToken`. Every new submit, clear, item selection, or preset switch increments `_requestToken` and closes/cancels the prior in-flight `http.Client` request when possible. Any response whose captured token `!= _requestToken` is silently discarded — preventing stale slower responses from overwriting the currently selected preset or post (FR-04).
2. **Session Conversion Cache**: Cache `ConvertedGif` (raw `Uint8List` + exact `width`, `height`, `bytes`, `filename`) in an in-memory bounded map keyed by `"$tweetId:$itemIndex:${quality.name}"` (LRU cap: `6` entries or `40 MiB` total). Toggling `Original → Compact → Original` hits memory instantaneously with zero redundant server calls.
3. **Preview & Zero-Reconvert Save**: Preview displays `Image.memory(gif.bytes, fit: BoxFit.contain, gaplessPlayback: true)` inside the Level 2 matte/checkerboard well (`AppRadius.stage`). Clicking `Save GIF` or `Share GIF` reuses `gif.bytes` directly without re-converting and without unmounting or flashing the preview.
4. **Large File Nudge**: If `quality == QualityPreset.original` and `gif.bytes > 10 * 1024 * 1024`, show a calm, dismissible `warningTint` banner suggesting `Compact` with a one-tap `Use Compact` button.
5. **Clipboard Safety on Web**: `Paste` calls `Clipboard.getData(Clipboard.kTextPlain)` inside `try/catch`; if permission is denied or empty, display the calm inline info tip: `"Press Ctrl+V (or Cmd+V) to paste your link."`
6. **Base URL Rules**:
   - **Web (`kIsWeb`)**: Always same-origin (`baseUrl = ''`, so requests go to `/api/...`). Settings icon and sheet are **strictly omitted** from the widget tree when `kIsWeb` is true (PRD FR-09).
   - **Android**: Defaults to `https://x-gif-saver-1058073287126.us-west2.run.app`. Reads persisted override from `SharedPreferences` via `getServerUrl` on startup. Validation trims whitespace, strips trailing slashes, requires `https://` (allowing `http://` strictly for local testing hosts `localhost`, `127.0.0.1`, `10.0.2.2`, or `192.168.x.x`). When a custom server fails to connect, the error banner offers a direct `Reset to default` action.

### 8.4 Web Accessibility & SEO Preloader (`web/index.html`)

- **Semantics bootstrap**: Inside `lib/main.dart`, immediately after `WidgetsFlutterBinding.ensureInitialized()`:
  ```dart
  if (kIsWeb) {
    SemanticsBinding.instance.ensureSemantics();
  }
  ```
  This exposes the complete accessible widget tree to screen readers, keyboard navigation, and automated accessibility audits from frame 1.
- **Preview `alt` text**: Wrap `Image.memory` with `Semantics(image: true, label: 'Animated GIF preview by @${author.handle}, ${gif.width} by ${gif.height} pixels', child: ...)`.
- **`web/index.html` Preloader & Metadata**:
  - `<title>PulseGIF — Turn X GIFs into real looping GIFs</title>`
  - `<meta name="description" content="Paste an X post link to preview and save a true looping GIF — free, watermark-free, no account needed.">`
  - `<meta name="theme-color" content="#F7F4EE" media="(prefers-color-scheme: light)">`
  - `<meta name="theme-color" content="#141210" media="(prefers-color-scheme: dark)">`
  - Lightweight semantic `<div id="preloader">` rendering `<h1>Turn X GIFs into real loops.</h1>` and a 1-line subtitle using matching Proof Paper (`#F7F4EE` / `#1A1714`) and Darkroom Slate-Ink (`#141210` / `#F4EFE6`) system styles — zero banned tech-stack words, zero flash of unstyled content.
  - Inline script listens for `window.addEventListener('flutter-first-frame', () => preloader?.remove(), { once: true })` to remove the preloader cleanly on first rendered frame.

### 8.5 Web Download Mechanics (`downloader_web.dart`)

- **`saveGif(Uint8List bytes, String filename)`**:
  1. Convert `bytes` to `web.Blob([bytes.toJS].toJS, web.BlobPropertyBag(type: 'image/gif'))`.
  2. Create `final objectUrl = web.URL.createObjectURL(blob)`.
  3. Create `web.HTMLAnchorElement` with `href = objectUrl`, `download = filename`, `style.display = 'none'`, append to `document.body`, invoke `.click()`, remove element.
  4. Defer `web.URL.revokeObjectURL(objectUrl)` by `Duration(seconds: 2)` so browsers complete reading the Blob before revocation.
- **`saveMp4(String downloadApiUrl, String filename)`**:
  1. Trigger a hidden `<a href="$downloadApiUrl" download="$filename">` click targeting `/api/download?format=mp4&...`. Server sets `Content-Disposition: attachment`, so the browser downloads directly without navigating away or buffering the MP4 in Dart memory.

---

## 9. Android Native Integration (Phase 2 APK)

### 9.1 `AndroidManifest.xml`

- `android:launchMode="singleTop"` on `MainActivity` so warm-start shares from X deliver into `onNewIntent(intent)` instead of creating duplicate app instances.
- Permissions: `INTERNET` only (plus `WRITE_EXTERNAL_STORAGE` strictly scoped `android:maxSdkVersion="28"` if supporting Android 9 devices; **zero storage permission prompts on Android 10+ / API 29+**).
- Register Share Sheet receiver and `FileProvider`:

```xml
<uses-permission android:name="android.permission.INTERNET" />
<uses-permission
    android:name="android.permission.WRITE_EXTERNAL_STORAGE"
    android:maxSdkVersion="28" />

<application
    android:label="@string/app_name"
    android:usesCleartextTraffic="false">

    <activity
        android:name=".MainActivity"
        android:exported="true"
        android:launchMode="singleTop"
        android:configChanges="orientation|keyboardHidden|keyboard|screenSize|smallestScreenSize|locale|layoutDirection|fontScale|screenLayout|density|uiMode"
        android:windowSoftInputMode="adjustResize">

        <intent-filter>
            <action android:name="android.intent.action.MAIN" />
            <category android:name="android.intent.category.LAUNCHER" />
        </intent-filter>

        <intent-filter>
            <action android:name="android.intent.action.SEND" />
            <category android:name="android.intent.category.DEFAULT" />
            <data android:mimeType="text/plain" />
        </intent-filter>
    </activity>

    <provider
        android:name="androidx.core.content.FileProvider"
        android:authorities="${applicationId}.fileprovider"
        android:exported="false"
        android:grantUriPermissions="true">
        <meta-data
            android:name="android.support.FILE_PROVIDER_PATHS"
            android:resource="@xml/file_paths" />
    </provider>
</application>
```

**`res/xml/file_paths.xml`:**
```xml
<?xml version="1.0" encoding="utf-8"?>
<paths>
    <cache-path name="shared_gifs" path="shared/" />
</paths>
```

> **Note on `usesCleartextTraffic="false"`**: Production traffic is strictly HTTPS. If a local LAN HTTP server address needs testing during development, enable cleartext only in a `debug` manifest overlay (`src/debug/AndroidManifest.xml`), never in the release APK.

### 9.2 `shareGif` Strategy: `FileProvider` vs `MediaStore.Downloads`

To prevent `FileUriExposedException` on Android 7+ (API 24+), `shareGif` must hand off a `content://` URI with `Intent.FLAG_GRANT_READ_URI_PERMISSION`.

| Approach | Pros | Cons | Decision |
| --- | --- | --- | --- |
| **`FileProvider` (`cacheDir/shared/`)** | Never clutters user's `Downloads` folder on repeated shares; OS cleans cache automatically; filename preserved cleanly in URI path; broadest compatibility with WhatsApp/Discord/Slack/Messages; `androidx.core.content.FileProvider` is already bundled via Flutter's Android embedding (zero extra Gradle deps) | Needs 1 `<provider>` entry + 4-line `file_paths.xml` | **Chosen for `shareGif`** |
| **`MediaStore.Downloads` URI** | Zero XML setup | Every tap on `Share GIF` leaves a duplicate `.gif` file inside the user's public `Downloads` folder unless manually deduplicated | **Chosen for `saveGifToDownloads` & `saveMp4ToDownloads` only** |

### 9.3 `MethodChannel("com.pulsegif/native")` Contract (`MainActivity.kt`)

All file writes and HTTP streams execute on a single background `ExecutorService` (`Executors.newSingleThreadExecutor()`), posting `result.success(...)` / `result.error(...)` back onto `runOnUiThread { ... }`. Shutdown the executor cleanly in `onDestroy()`.

| Method | Direction | Arguments | Return Value | Native Implementation |
| --- | --- | --- | --- | --- |
| `getInitialSharedText` | Dart → Kotlin | none | `String?` | Returns cold-start `Intent.EXTRA_TEXT` (when `action == ACTION_SEND` and `type == "text/plain"`) **once**, then sets internal `pendingSharedText = null` so rebuilds never re-submit. |
| `onSharedText` | Kotlin → Dart | `String` | `void` | Called inside `onNewIntent(intent)` on warm-start `ACTION_SEND`; Dart replaces active post/error immediately and triggers lookup. |
| `saveGifToDownloads` | Dart → Kotlin | `{ bytes: ByteArray, filename: String }` | `String` (URI) | Sanitizes filename (`[^A-Za-z0-9._-]`). On API 29+: inserts into `MediaStore.Downloads.EXTERNAL_CONTENT_URI` with `DISPLAY_NAME`, `MIME_TYPE = "image/gif"`, `RELATIVE_PATH = Environment.DIRECTORY_DOWNLOADS + "/PulseGIF"`, `IS_PENDING = 1`; writes bytes via `openOutputStream`; updates `IS_PENDING = 0` (`contentResolver.delete` on error!). On API 24–28 fallback: writes to `Environment.getExternalStoragePublicDirectory(DIRECTORY_DOWNLOADS)/PulseGIF` + triggers `MediaScannerConnection.scanFile`. |
| `saveMp4ToDownloads` | Dart → Kotlin | `{ url: String, filename: String }` | `String` (URI) | Opens `HttpURLConnection` off main thread (validates `https:` + host is `*.twimg.com` or active PulseGIF server host; manual redirect check max 3 hops; `30 MiB` cap; `15s` connect/read timeouts) and streams directly into `MediaStore.Downloads` (`MIME_TYPE = "video/mp4"`, `IS_PENDING` transaction). |
| `shareGif` | Dart → Kotlin | `{ bytes: ByteArray, filename: String }` | `Boolean` | Purges stale files (> 24h) in `cacheDir/shared/`, writes `cacheDir/shared/<sanitizedFilename>`, creates `content://` URI via `FileProvider.getUriForFile(this, "$packageName.fileprovider", file)`, builds `Intent(ACTION_SEND)` with `type = "image/gif"`, `EXTRA_STREAM = uri`, `clipData = ClipData.newUri(contentResolver, filename, uri)` (ensures thumbnail/permission propagation across Android 10+), `FLAG_GRANT_READ_URI_PERMISSION`, launches `Intent.createChooser(shareIntent, "Share GIF")`. |
| `getServerUrl` | Dart → Kotlin | none | `String?` | Reads `"server_url"` from `getSharedPreferences("pulsegif_prefs", Context.MODE_PRIVATE)`. |
| `setServerUrl` | Dart → Kotlin | `{ url: String? }` | `Boolean` | Trims and writes `"server_url"`, or calls `.remove("server_url")` when `null`/empty (reset to default). |

> **JNI Transfer Note:** Flutter `MethodChannel` passes `ByteArray` in-process via direct `ByteBuffer` over JNI — it does **not** cross Android Binder IPC and is therefore exempt from the `1 MiB` `TransactionTooLargeException` limit. Typical GIFs (`1–15 MiB`) transfer in milliseconds.

---

## 10. Build, Verification & Deployment Runbook

### 10.1 Local Install, Test & Web Build

```bash
# 1. Install server dependency (runs ffmpeg-static postinstall via trustedDependencies)
/usr/local/bun/bin/bun install

# 2. Verify server unit & integration suite on Node 22 (never bun run)
node --test test/server.test.js

# 3. Verify Flutter unit tests & build release Web bundle
flutter test                                    # run with Cwd: /home/antigravity/flutter_app
flutter build web --release                     # run with Cwd: /home/antigravity/flutter_app

# 4. Stage Web output into public/ for single-container serving
rm -rf /home/antigravity/public && cp -r /home/antigravity/flutter_app/build/web /home/antigravity/public

# 5. Confirm upload footprint stays well below 250 MiB compressed limit
du -sh /home/antigravity/node_modules /home/antigravity/public
```

### 10.2 Deploy to Cloud Run Starter Tier

```bash
gcloud alpha run deploy x-gif-saver \
  --source . \
  --region=us-west2 \
  --project=core-nomad-dtpdm \
  --no-build \
  --base-image=nodejs22 \
  --run-upload \
  --max=1 \
  --no-cpu-boost \
  --allow-unauthenticated
```

**Post-Deploy Smoke Verification** (target: `https://x-gif-saver-1058073287126.us-west2.run.app`):
1. `GET /api/health` → `200`, `{ "status": "ok", "ffmpeg": true }`.
2. `POST /api/resolve` with `{ "input": "https://x.com/KW7MD8FEWT7lMXx/status/1773005814061511090" }` → `200`, valid `items[0].mp4Url` on `video.twimg.com`.
3. `POST /api/convert` with resolved item (`quality: "original"` and `"compact"`) → `200`, `Content-Type: image/gif`, valid `GIF89a` header, non-zero `X-Gif-Width`, `X-Gif-Height`, `X-Gif-Bytes`, `Content-Disposition` filename matching FR-06, `Access-Control-Expose-Headers` present.
4. `GET /api/download?format=mp4&url=...` → `200`, `Content-Type: video/mp4`, `Content-Disposition: attachment`.
5. Spoofed URL (`https://evil-x.com/user/status/1773005814061511090`) → `400 INVALID_URL`; SSRF target (`https://169.254.169.254/latest/meta-data/`) → `400 INVALID_MEDIA_URL`.

### 10.3 Phase 2 Android Release APK

```bash
flutter build apk --release                     # run with Cwd: /home/antigravity/flutter_app
# Output: /home/antigravity/flutter_app/build/app/outputs/flutter-apk/app-release.apk
```

Verify on device (Android 10+):
- Cold-start Share from X (`ACTION_SEND` with caption + `?s=20&t=...`) auto-loads preview.
- Warm-start Share replaces previous post cleanly.
- `Save GIF` writes to `Downloads/PulseGIF/` with **zero runtime permission dialog**.
- `Share GIF` attaches real `image/gif` via `FileProvider` without `FileUriExposedException` or duplicate `Downloads` files.
- Mobile-only `Server address` persists across restarts, resets cleanly, and is absent on Web.

### 10.4 Required Automated Test Coverage

- **URL Parser Parity**: All 16 canonical vectors in Section 4.1 tested in both `test/server.test.js` and `flutter_app/test/url_parser_test.dart`.
- **SSRF Guard**: Reject `http:`, userinfo URLs, non-`twimg.com`, IP literals, loopback, RFC 1918, `169.254.169.254`, IPv4-mapped IPv6, redirects onto non-`twimg.com`, `Content-Length > 30 MiB`, chunked streams exceeding `30 MiB`, and `text/html` or non-`ftyp` responses.
- **Resolver Chain**: Primary `fxtwitter` GIF + multi-item + highest-bitrate MP4 variant selection; fallback to `vxtwitter` on timeout/`5xx`/`404`; 1-level quote fallback with quoted author attribution; `hasSkippedPhotos`; mixed valid + `tooLong` items selecting first valid item; all-`tooLong` post returning `allTooLong: true` with `mp4Url`.
- **Two-Pass Conversion**: Real tiny synthetic MP4 converted via `ffmpeg-static` verifying both `original` and `compact`, `GIF89a` bytes 6–9 dimensions match headers, Netscape infinite loop extension bytes present, duration caps honored, and `/tmp/xgif-*` directory empty after success, error, and simulated client disconnect.
- **Concurrency & Rate Limit**: 3rd simultaneous conversion hits `503 SERVER_BUSY` (after queue cap); rapid IP burst hits `429 RATE_LIMITED`.
- **UX Copy Audit**: Automated check confirming zero occurrences of banned stack/jargon terms (`Flutter`, `Cloud Run`, `FFmpeg`, `Node.js`, `Google Cloud`, `API`, `endpoint`, `backend`, `serverless`, `container`, `pipeline`, `transcode`, `codec`, `palettegen`, `regex`, `JSON`, `CORS`, `MediaStore`, `ACTION_SEND`, `GIF89a`, `H.264`, HTTP status codes) across user-facing Flutter UI strings, `web/index.html`, `strings.xml`, and `error.message` values in `server.js`.

---

## 11. Key Decisions & Spec Harmonization Notes

1. **Preset Switching UX (PRD FR-04 vs Design System 5.4)**: Keep the currently displayed GIF preview visible (never flash blank) while switching between `Original` and `Compact`; show a subtle inline progress rail state and swap atomically when the new bytes arrive (instant swap on session cache hit). This satisfies both FR-04's live-refresh expectation and Design System 5.4's anti-flicker rule.
2. **Error Copy Alignment**: PRD Section 4 and Design System Section 5.7 use slightly different wording variants; standardize all user-facing strings on the PRD Section 4/6 copy deck, keeping messages concise, plain-language, and strictly free of technical terms.
3. **Oversized Post Recovery (`200` on `/api/resolve`, `422` on `/api/convert`)**: Returning `200` with `tooLong: true` + `allTooLong: true` from `/api/resolve` ensures even single-item oversized posts immediately expose `mp4Url`, `thumbnailUrl`, and `durationSec` so the client can render the `Raw MP4` recovery CTA without a second request.
4. **Font Loading Strategy**: Use `google_fonts` per `design-system.md`. If offline-first rendering is desired for the sideloaded Android APK, bundle only the required weights (`SpaceGrotesk-SemiBold/Bold`, `DMSans-Regular/Medium/SemiBold`, `JetBrainsMono-Regular/Medium`) in `flutter_app/assets/fonts/` (~300 KiB total) so the app never falls back to system fonts offline.
5. **Android `minSdk` Choice**: Setting `minSdk = 24` matches Flutter `3.50.0` defaults while targeting `targetSdk = 35` / `compileSdk = 36`. All Android 10+ (API 29+) devices take the permissionless `MediaStore.Downloads` path; the `maxSdkVersion="28"` legacy storage declaration protects older sideloads without introducing any runtime prompt on modern Android.
