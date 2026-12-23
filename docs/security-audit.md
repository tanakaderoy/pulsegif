# PulseGIF Backend Security Audit & Abuse-Resilience Report

**Scope:** Node.js backend (`server.js`, `src/security.js`, `src/ssrf.js`, `src/resolver.js`, `src/converter.js`)
**Deployment Target:** Google Cloud Run Starter Tier (`--max=1`, `--no-cpu-boost`, unauthenticated public access, `us-west2`)
**Primary Domains:** `https://pulsegif.cloud.run` and `https://x-gif-saver-1058073287126.us-west2.run.app`

---

## 1. Executive Summary

PulseGIF is a public, unauthenticated utility that resolves public X/Twitter post media, proxies or converts MP4 clips to looping GIFs via `ffmpeg-static`, serves a Flutter Web bundle, and redirects `/download/pulsegif.apk` (`302`) to GitHub Releases. Because the app runs on a **free Cloud Run Starter Tier (`--max=1`)** deployment with no paid WAF or user accounts, a single abusive actor or automated scanner can easily degrade availability for every real user by exhausting CPU, RAM (including RAM-backed `/tmp`), upstream quotas (`fxtwitter`/`vxtwitter`), or outbound egress.

This hardening pass implements **layered L7 defense-in-depth** inside the Node.js application without adding external dependencies or paid infrastructure, while preserving plain-language, jargon-free user-facing copy across `ERROR_MESSAGES`.

---

## 2. Cloud Run Starter Tier (`--max=1`) Realities

| Constraint | Operational Impact on Security |
| --- | --- |
| **Single container (`--max=1`)** | One misbehaving client consuming CPU or memory affects 100% of users simultaneously. Global circuit breakers are mandatory alongside per-IP quotas. |
| **RAM-backed `/tmp` (`tmpfs`)** | Every temporary MP4 (up to 30 MiB), palette PNG, and output GIF (up to 40 MiB) consumes container RAM. Strict concurrency caps and immediate `finally` cleanup prevent OOM kills. |
| **Shared egress IP & upstream APIs** | Uncached or coalesced-free floods against `/api/resolve` can trigger IP-level `429` bans from `api.fxtwitter.com` / `api.vxtwitter.com`, breaking the app for everyone. |
| **Ephemeral in-memory state** | Container recycles reset rate-limit windows, strike counts, bans, and resolve caches. All in-memory `Map` structures are strictly bounded with LRU eviction and periodic `.unref()` pruning so attackers cannot force heap exhaustion. |
| **No paid WAF / Cloud Armor** | Application-layer controls must run as cheaply as possible at the top of the Express pipeline (before JSON parsing, filesystem `stat()`, or `ffmpeg` spawning). |
| **TLS terminated at GFE** | Cloud Run terminates HTTPS at Google Front End and forwards `X-Forwarded-For` with the connecting client IP appended at the rightmost position. |

---

## 3. Defense Layers: GFE (L3/L4) vs. PulseGIF App (L7)

```mermaid
flowchart TD
    Client["Client / Scanner / Bot"] --> GFE["Google Front End (L3/L4)\nTLS termination, SYN/UDP floods,\nconnection buffering, HSTS edge"]
    GFE --> NodeHTTP["Node.js HTTP Server\nheadersTimeout=15s, requestTimeout=80s,\nkeepAliveTimeout=65s, maxRequestsPerSocket=100,\nmaxHeadersCount=64"]
    NodeHTTP --> TopGuard["Top-of-Pipeline Guard (server.js)\nSecurity Headers, IP normalize (::ffff: + IPv6 /64),\nTemporary Ban Check, URL <=2048, Method Allowlist,\nNull-Byte / Traversal / Scanner Probe Filter"]
    TopGuard --> ApiGuard["/api/* Guard\nCache-Control: no-store,\nOrigin Allowlist + Sec-Fetch-Site,\nStrict CORS (no '*'), JSON Content-Type,\n16 KiB Body Cap"]
    TopGuard --> ApkGuard["/download/pulsegif.apk\nCross-site link allowed,\n302 redirect to GitHub Releases,\n10/15m IP + 60/15m global"]
    TopGuard --> StaticGuard["Static Bundle & 404 Guard\nFlutter Web CSP, safe path containment,\n120/m per-IP miss limiter"]
    ApiGuard --> Limiters["Multi-Tier Atomic Rate Limiters\nBurst + Sustained + Global\n+ Per-IP/Global Concurrency Semaphores"]
    Limiters --> Resolve["src/resolver.js\nLRU 200 cache (5m ok / 60s 404)\n+ single-flight coalescing"]
    Limiters --> Ssrf["src/ssrf.js\nHTTPS *.twimg.com, <=1024 chars,\nno control chars, DNS pinning,\n<=3 hops, <=30 MiB, ftyp check"]
    Ssrf --> Ffmpeg["src/converter.js\nmax 2 concurrent + 2 queue,\n-threads 1, -protocol_whitelist file,\nhard timeouts & orphan cleanup"]
```

### What GFE Protects (L3/L4)
- TLS termination and certificate management.
- Volumetric TCP/UDP/SYN floods and malformed transport framing before packets reach Node.js.
- Basic HTTP/1.1 & HTTP/2 request buffering.

### What PulseGIF Protects (L7 Application Layer)
- Abuse pacing, concurrency saturation, scraping floods, CSRF/hotlinking, SSRF probes, FFmpeg protocol escapes, scanner chatter, header/URL abuse, and upstream thundering herds.

---

## 4. Threats Identified & Mitigations Implemented

| Threat | Previous Risk | Implemented Mitigation | Files |
| --- | --- | --- | --- |
| **Scraping / API floods & container saturation** | Single-tier per-IP limiters (`30/min` resolve, `12/min` convert) had no sustained quota, no global circuit breaker, and no per-IP concurrency limit. | Atomic multi-tier rate limiters (burst + sustained + global) emitting `RateLimit-Limit`, `RateLimit-Remaining`, `RateLimit-Reset`, and `Retry-After` on `429`. Per-IP concurrency guard (max `2`) across `/api/convert` and `/api/download`. Rejecting on one tier never unfairly burns another tier's quota. | `src/security.js`, `server.js` |
| **IPv6 `/64` rotation & `X-Forwarded-For` spoofing** | Attackers with a standard residential `/64` IPv6 prefix could rotate host bits to bypass per-IP rate limits; `::ffff:` mapped IPv4s could create duplicate buckets. | `normalizeClientKey` strips `::ffff:` (dotted-quad and hex forms) and buckets IPv6 addresses to their canonical `/64` network prefix. `extractClientIp` trusts `X-Forwarded-For` strictly from the **right** and **only** when `trustProxy` is true (`K_SERVICE`). | `src/security.js`, `server.js` |
| **Repeat abusers & automated vulnerability scanners** | Scanners probing `/.env`, `/wp-admin`, `/.git`, etc., or attackers spamming `429`/`413`/`INVALID_MEDIA_URL` could keep hitting JSON parsing and filesystem stats indefinitely. | Bounded LRU `createAbuseTracker` (`maxKeys: 10_000`) records strikes on repeated `429`s, `INVALID_MEDIA_URL` SSRF probes, `413` oversized payloads, path traversal / null-byte / malformed percent-encoding probes, and scanner paths (`/.env`, `/wp-login.php`, `/wp-admin`, `/phpmyadmin`, `/xmlrpc.php`, `/.git`, `/cgi-bin`, `/actuator`). `8` strikes in `10 min` trigger escalating bans (`60s` -> `300s` -> `900s`, resetting after `1h` idle), checked **before** JSON parsing, CORS, static FS stats, or FFmpeg. Scanner probes return generic `404` to avoid confirming detection rules. | `src/security.js`, `server.js` |
| **CSRF, hotlinking, & cross-site `<form>` attacks** | `cors({ origin: '*' })` allowed any website to script the API or hotlink conversions, and missing `Content-Type` checks exposed POST routes to simple form requests. | Explicit origin allowlist (`https://pulsegif.cloud.run`, `https://x-gif-saver-1058073287126.us-west2.run.app`, `ALLOWED_ORIGINS` env var, plus `http://localhost:*`/`127.0.0.1:*` only when `!K_SERVICE`). Rejects disallowed `Origin` (including `'null'`) and `Sec-Fetch-Site: cross-site` on `/api/*` with `403 FORBIDDEN`. Requests with no `Origin` (Android APK, CLI) remain allowed. `POST /api/resolve` and `POST /api/convert` enforce `Content-Type: application/json` (`415 UNSUPPORTED_MEDIA_TYPE`). Cross-site `Sec-Fetch-Site` remains **allowed** on `/download/pulsegif.apk` so links from README/chat work. | `src/security.js`, `server.js` |
| **SSRF, DNS rebinding, URL smuggling & FFmpeg protocol escapes** | Already strongly mitigated by host allowlist + IP/CIDR checks + DNS pinning, but lacked an `mp4Url` length cap, raw control-char check before `new URL()` (which silently strips `\t`, `\r`, `\n`), `Content-Disposition` sanitization inside direct `proxyTwimgStream` calls, and FFmpeg input protocol whitelisting. | `assertSafeTwimgUrl` rejects `mp4Url > 1024` chars and any ASCII control char (`0x00–0x1F`, `0x7F`) before `trim()`/`new URL()` on every redirect hop. `proxyTwimgStream` sanitizes `filename` and enforces a default global concurrency cap of `4`. FFmpeg Pass 1 and Pass 2 pass `-protocol_whitelist file` before **every** `-i` input to block playlist/dref/network escapes. `killAllActive()` rejects queued waiters during shutdown. | `src/ssrf.js`, `src/converter.js`, `src/security.js` |
| **Raw MP4 proxy & APK bandwidth exhaustion** | Unlimited concurrent raw MP4 proxy streams or APK downloads could saturate container memory, sockets, or free-tier egress. | `/api/download?format=mp4`: max `4` concurrent streams globally and max `2` per IP (`503 SERVER_BUSY`, `Retry-After: 5`). APK binaries are no longer stored or streamed from Cloud Run (eliminated via GitHub Releases + `302` redirect on `/download/pulsegif.apk`, throttled at `10 / 15 min` per IP and `60 / 15 min` global). All MP4 proxy slots release idempotently on `finish`, `close`, error, and `finally`. | `src/security.js`, `src/ssrf.js`, `server.js` |
| **Upstream thundering herd (`fxtwitter`/`vxtwitter`)** | Repeated or concurrent lookups for the same viral post ID triggered redundant external HTTP calls and risked upstream `429` bans. | Bounded LRU resolve cache in `src/resolver.js` (`200` entries, `5 min` TTL for successes, `60s` negative cache for `404 POST_NOT_FOUND`, deep-cloned via `structuredClone` to prevent cache poisoning) plus single-flight promise coalescing by `tweetId` (using `.then(clear, clear)` to prevent dangling rejected promises). Transient `502`s are not negatively cached. Also bounds `author.name` to `120` chars, `items` to `20`, and avatar/thumbnail URLs to `1024` chars with no credentials/control chars. | `src/resolver.js` |
| **HTTP protocol, header, & URL abuse** | Unexpected HTTP methods, huge query strings, and long-lived keep-alive sockets could consume parser time and descriptors. | Global method allowlist (`GET`, `HEAD`, `POST`, `OPTIONS`; others return `405 METHOD_NOT_ALLOWED` + `Allow`). Early `originalUrl.length > 2048` cap (`414 URI_TOO_LONG`). `server.maxRequestsPerSocket = 100`, `server.maxHeadersCount = 64` alongside `headersTimeout = 15s`, `requestTimeout = 80s`, `keepAliveTimeout = 65s`. Final 4-arg Express error handler prevents stack-trace leaks. | `server.js` |
| **Browser security posture (XSS, clickjacking, MIME sniffing, feature access)** | Missing CSP, `Permissions-Policy`, `Cross-Origin-Resource-Policy`, and `Strict-Transport-Security`. | Sets `X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer`, `X-Frame-Options: DENY`, `Permissions-Policy: camera=(), microphone=(), geolocation=(), payment=(), usb=()`, `Cross-Origin-Resource-Policy: same-origin` (`cross-origin` on APK), `Strict-Transport-Security: max-age=31536000; includeSubDomains` when `trustProxy` is true, and Flutter Web CanvasKit + Google Fonts + Twimg `Content-Security-Policy` on HTML/static responses. | `src/security.js`, `server.js` |
| **404 / unknown-route enumeration floods** | Unbounded probing of missing static files or `/api/*` paths incurred repeated disk `stat()` calls. | Per-IP miss limiter (`120/min`) enforced on non-API 404 misses, unknown `/api/*` routes, and non-`GET`/`HEAD` catch-all misses. Existing static files bypass this limiter so Flutter Web asset loading is unaffected. | `server.js` |

---

## 5. Configurable Limits & Defaults Table

All limits are configurable via `createApp({...})` options (with `resolveRateLimit` and `convertRateLimit` preserved as the per-IP burst options for backward compatibility).

| Control | `createApp` Option | Default Limit | Window | Exhausted Response |
| --- | --- | --- | --- | --- |
| Resolve per-IP burst | `resolveRateLimit` | `20` req | `60s` | `429 RATE_LIMITED` + `RateLimit-*` + `Retry-After` |
| Resolve per-IP sustained | `resolveSustainedRateLimit` | `90` req | `1h` | `429 RATE_LIMITED` + `RateLimit-*` + `Retry-After` |
| Resolve global breaker | `resolveGlobalRateLimit` | `120` req | `60s` | `429 RATE_LIMITED` + `RateLimit-*` + `Retry-After` |
| Convert / Download per-IP burst | `convertRateLimit` | `6` req | `60s` | `429 RATE_LIMITED` + `RateLimit-*` + `Retry-After` |
| Convert / Download per-IP sustained | `convertSustainedRateLimit` | `30` req | `1h` | `429 RATE_LIMITED` + `RateLimit-*` + `Retry-After` |
| Convert / Download global breaker | `convertGlobalRateLimit` | `30` req | `60s` | `429 RATE_LIMITED` + `RateLimit-*` + `Retry-After` |
| Convert / Download concurrency (per IP) | `convertMaxConcurrentPerIp` | `2` active | live | `503 SERVER_BUSY` + `Retry-After: 5` |
| FFmpeg pool concurrency / queue | `createConverterPool` | `2` active / `2` queue | `10s` wait | `503 SERVER_BUSY` + `Retry-After: 5` |
| Raw MP4 proxy concurrency (per IP) | `mp4ProxyPerIpMaxConcurrent` | `2` active | live | `503 SERVER_BUSY` + `Retry-After: 5` |
| Raw MP4 proxy concurrency (global) | `mp4ProxyGlobalMaxConcurrent` | `4` active | live | `503 SERVER_BUSY` + `Retry-After: 5` |
| APK redirect per-IP | `apkRateLimit` | `10` req | `15m` | `429 RATE_LIMITED` + `RateLimit-*` + `Retry-After` |
| APK redirect global | `apkGlobalRateLimit` | `60` req | `15m` | `429 RATE_LIMITED` + `RateLimit-*` + `Retry-After` |
| APK redirect target | `apkReleaseUrl` (`APK_RELEASE_URL`) | GitHub Releases `latest` | per req | `302` (`https:` only; else `404 NOT_FOUND`) |
| Health per-IP | `healthRateLimit` | `60` req | `60s` | `429 RATE_LIMITED` + `RateLimit-*` + `Retry-After` |
| Health global | `healthGlobalRateLimit` | `300` req | `60s` | `429 RATE_LIMITED` + `RateLimit-*` + `Retry-After` |
| Unknown / 404 flood guard (per IP) | `notFoundRateLimit` | `120` req | `60s` | `429 RATE_LIMITED` + `RateLimit-*` + `Retry-After` |
| Abuse strike threshold & window | `strikeThreshold`, `strikeWindowMs` | `8` strikes | `10m` | Triggers temp ban |
| Escalating ban durations | `banDurationsMs` | `60s`, `300s`, `900s` | `1h` idle reset | `429 RATE_LIMITED` + `Retry-After` |
| Max tracked keys per Map | `rateLimitMaxKeys` | `10,000` (global: `4`) | `.unref()` prune <= `60s` | LRU oldest-key eviction |
| Max request URL length | `maxUrlLength` | `2048` chars | per req | `414 URI_TOO_LONG` |
| Max `mp4Url` length | `MAX_MEDIA_URL_LENGTH` | `1024` chars | per req | `400 INVALID_MEDIA_URL` (+ strike) |
| Max JSON body size | `express.json` | `16 KiB` | per req | `413 PAYLOAD_TOO_LARGE` (+ strike) |
| Resolve LRU cache | `createResolveCache` | `200` entries | `5m` ok / `60s` 404 | Coalesced + cloned |

### Bounded Memory Footprint (Worst Case)
Even if `10,000` unique IPv4 addresses or IPv6 `/64` prefixes simultaneously saturate every map:
- Per-IP sliding-window timestamp maps + strike tracker: capped at `10,000` keys per map with oldest-key LRU eviction and periodic `.unref()` pruning (interval `min(windowMs, 60s)`). Combined heap overhead stays on the order of tens of MiB — well within Cloud Run's container memory budget.
- Global rate-limit maps only hold **1 key** (`'__global__'`).
- Resolve cache holds at most `200` entries (`<= 200` in-flight promises).
- Active concurrency maps delete keys immediately when count reaches `0`, bounding size to active concurrent requests.

---

## 6. Residual Risks & Cloud-Edge Tradeoffs

Be candid about what an in-process Node.js guard on `--max=1` **cannot** solve on its own:

1. **Distributed Botnets (Many Unique IPv4s / IPv6 `/64`s):**
   Per-IP limits and temporary bans cannot stop thousands of distinct residential/botnet IPs simultaneously. Global circuit breakers protect the container from crashing and limit upstream bans, but real users will share `429`/`503` backpressure during an active distributed flood.
   - *Mitigation path if traffic grows:* Put **Cloudflare Free** (proxy orange-cloud, Basic WAF + Bot Fight Mode + edge caching of static assets) in front of the domain, or upgrade to a Cloud Run Load Balancer + **Google Cloud Armor**.
   - *Proxy-trust caveat:* If a CDN/reverse proxy (like Cloudflare) is later placed in front of Cloud Run, the rightmost `X-Forwarded-For` entry becomes the proxy's IP rather than the end user's. You must switch client IP extraction to verify the proxy's IP range / authenticated origin header (e.g., `CF-Connecting-IP` only when traffic is strictly restricted to Cloudflare).
2. **In-Memory State Resets & LRU Eviction Under Churn:**
   Because state lives in RAM inside a single container, scale-to-zero cold starts or container restarts wipe active bans, rate buckets, and cache entries. Under massive random-IP spoofing across a distributed attack (> `10,000` distinct IPs inside one window), LRU eviction can cycle out an older banned IP.
3. **Egress & Billing Exposure on APK Downloads *(Resolved)*:**
   Previously, serving a ~17 MiB APK directly from Cloud Run consumed outbound bandwidth and stream descriptors. The APK is now hosted on GitHub Releases, `/download/pulsegif.apk` returns a lightweight `302` redirect to `APK_RELEASE_URL` (validated `https:` only), and `.gcloudignore` excludes `*.apk` and `public/downloads/`.
4. **CSP `'unsafe-inline'` Directive:**
   Flutter Web's bootstrap preloader and generated inline loader require `'unsafe-inline'` (and CanvasKit WebAssembly requires `'wasm-unsafe-eval'`). All external script/style/font/image/connect origins are tightly allowlisted, and `object-src 'none'`, `base-uri 'self'`, `frame-ancestors 'none'`, and `form-action 'self'` are enforced.
5. **No Bot Challenge / Proof-of-Work:**
   Native Android APK share intents and CLI tools call `/api/*` directly with no browser context or `Origin`. Adding CAPTCHAs or Turnstile would break the frictionless Android UX; if abuse escalates, apply challenges conditionally at the CDN edge for web traffic only or introduce Firebase App Check.
6. **Public `Origin` Header Is Spoofable Outside Browsers:**
   `Origin` and `Sec-Fetch-Site` defend against browser-based CSRF, click-assisted abuse, and third-party website hotlinking. Non-browser scripts can omit `Origin` and are instead governed by rate limits, concurrency caps, strike bans, and `mp4Url` SSRF checks.
7. **Content-Type Header Case/Parameters & Raw Body Streaming:**
   `express.json({ limit: '16kb' })` aborts oversized JSON bodies with `413` and records a strike, while `server.requestTimeout = 80_000` bounds slow uploads. Slowloris clients holding idle sockets below `headersTimeout = 15s` are dropped by Node's HTTP parser and GFE.

---

## 7. User-Facing Copy Verification

All new backend error codes added to `ERROR_MESSAGES` in `src/ssrf.js` (`FORBIDDEN`, `METHOD_NOT_ALLOWED`, `URI_TOO_LONG`, `UNSUPPORTED_MEDIA_TYPE`) use plain, friendly, jargon-free wording and pass the automated banned-term copy audit in `test/server.test.js`:
- `FORBIDDEN`: `"This request isn't allowed from here. Please open PulseGIF directly and try again."`
- `METHOD_NOT_ALLOWED`: `"That action isn't supported here. Please refresh and try again."`
- `URI_TOO_LONG`: `"That link is too long to open. Please paste a shorter X post link."`
- `UNSUPPORTED_MEDIA_TYPE`: `"Something in this request wasn't valid. Refresh and try again."`

---

## 8. Telemetry & Privacy Note

PulseGIF emits compact structured JSON logs to stdout for Cloud Logging and Cloud Monitoring without third-party analytics SDKs, cookies, or client-side trackers:
- **Logged:** coarse route label (`/api/health`, `/api/resolve`, `/api/convert`, `/api/download`, `/download/pulsegif.apk`, `page`, `asset`, `other`), HTTP method, status code, latency, byte count, `bot` boolean, daily rotating 16-hex-char `HMAC-SHA256` visitor hash (`VISITOR_HASH_SECRET` + normalized IP bucket + coarse UA family + UTC date `YYYY-MM-DD`), optional Cloud Trace correlation ID, and aggregate event fields (`page_view`, `resolve`, `convert`, `download_mp4`, `apk_download`, `rate_limited`).
- **Never logged:** raw IP addresses, full X/Twitter URLs or tweet IDs, author handles, query strings, request bodies, or full `User-Agent` strings. Any `ffmpeg` stderr lines written on failure redact URLs and temp filenames.
- **Bot traffic:** Requests with empty UAs or matching common crawler/monitor patterns still receive normal responses (subject to rate limits), but analytics events are skipped.
- **Hardening intact:** CSP (`default-src 'self' ...`), `Referrer-Policy: no-referrer`, CORS/Origin checks, rate limits, and bans are unchanged.

---

## 9. Verification Checklist

Run the full lint and test suite after changes:

```bash
npm run lint && npm test
```

Automated test coverage in `test/server.test.js` verifies:
- Canonical X URL parsing & SSRF IPv4/IPv6/DNS-rebinding/redirect/ftyp guards
- IPv6 `/64` bucketing, `::ffff:` stripping (dotted & hex), and right-side `X-Forwarded-For` trust gating
- `mp4Url > 1024` chars and ASCII control-character rejection
- Multi-tier rate limiting (atomic burst + sustained + global), `RateLimit-*` and `Retry-After` headers, health limits, and 404 flood guard (without blocking existing static assets)
- Per-IP conversion/download concurrency cap (`max 2`), raw MP4 proxy global cap (`max 4` on both route and direct `proxyTwimgStream`), and APK `302` redirect validation (`https:` `apkReleaseUrl` only, `404` when disabled/invalid, rate-limited per-IP/global)
- Escalating temporary IP bans (`60s` -> `300s` -> `900s`, capped, idle reset, LRU bound) and scanner probe detection
- Disallowed `Origin` (including `'null'`), `Sec-Fetch-Site: cross-site` `403` rejection on `/api/*`, allowed origin echo (no `*`), missing-Origin Android/CLI pass-through, cross-site APK redirect allowance, and custom `allowedOrigins` override
- Non-JSON POST rejection (`415`), HTTP method allowlist (`405` + `Allow`), and URL length cap (`414`)
- Security headers (`Content-Security-Policy`, `Permissions-Policy`, `Cross-Origin-Resource-Policy`, conditional `Strict-Transport-Security`)
- Raw path traversal (`403`), null-byte (`400`), and malformed percent-encoding (`400`) rejection + strike tracking
- Resolve cache (`5m` success TTL, `60s` 404 negative cache, non-cached `502`, deep-clone isolation, LRU cap) and single-flight deduplication
- Real two-pass `ffmpeg-static` conversion with `-protocol_whitelist file`
- Structured JSON request/analytics logging, daily rotating HMAC `visitorHash`, bot filtering, Cloud Trace correlation, and zero PII/URL/UA leakage
- Full backend + frontend banned-term copy audit
