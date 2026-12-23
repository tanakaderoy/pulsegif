# PulseGIF

[![CI](https://github.com/tanakaderoy/pulsegif/actions/workflows/ci.yml/badge.svg)](https://github.com/tanakaderoy/pulsegif/actions/workflows/ci.yml)

Paste any public X/Twitter post link to preview and download a **true looping `.gif`** — free, watermark-free, and no account needed.

- **Web App:** [https://pulsegif.cloud.run](https://pulsegif.cloud.run) *(fallback Cloud Run URL: `https://x-gif-saver-1058073287126.us-west2.run.app`)*
- **Android APK (arm64 sideload):** [https://github.com/tanakaderoy/pulsegif/releases/latest/download/pulsegif.apk](https://github.com/tanakaderoy/pulsegif/releases/latest/download/pulsegif.apk) *(debug-signed for personal sideloading; `/download/pulsegif.apk` redirects here with `302`)*

> Note: Custom `.cloud.run` domains take ~8–10 seconds to propagate after creation.

## Features

- **True looping GIF conversion:** X stores "GIFs" as MP4 clips. PulseGIF runs a two-pass VFR-safe `ffmpeg` palette workflow (`palettegen` + `paletteuse` with `-loop 0`) so downloads loop cleanly everywhere.
- **Original & Compact presets:**
  - **Original:** long edge capped at 860 px with full palette quality.
  - **Compact:** long edge capped at 400 px (with a 75% floor so small clips still shrink), 128-color palette, and Bayer dithering for noticeably smaller files.
- **Quote-tweet & multi-media support:** Automatically falls back one level to quoted posts when the outer post has no video/GIF, and lets you switch between multiple clips.
- **Hardened media proxy & abuse resilience:** Strict URL parsing, SSRF IP/CIDR allow-blocking (IPv4 & IPv6), DNS pinning on every hop, FFmpeg `-protocol_whitelist file`, multi-tier per-IP + global rate limiting (with IPv6 `/64` bucketing and `RateLimit-*` headers), per-IP concurrency caps, APK redirect throttling, escalating strike-based temporary IP bans, strict Origin/`Sec-Fetch-Site`/CORS/CSRF checks, CSP/HSTS/Permissions-Policy headers, resolve caching with single-flight deduplication, and automatic temp-file cleanup.
- **Responsive Flutter client (Web & Android):** Adaptive light/dark **Cobalt Blue** theme (`#0B57D0` light / `#58A6FF` dark), keyboard navigation, accessibility support, and `ACTION_SEND` share-intent support on Android.
- **Cache-busted static serving:** `server.js` hashes `main.dart.js` once at startup and serves `index.html` and `flutter_bootstrap.js` with `Cache-Control: no-cache` and matching `?v=<hash>` query strings.

## Project Layout

| Path | Description |
| --- | --- |
| `server.js` | Express server, security middleware, API routes, cache-busted static serving, and `/download/pulsegif.apk` redirect to GitHub Releases |
| `src/` | `security.js`, `url-parser.js`, `ssrf.js`, `resolver.js`, `converter.js`, `logger.js`, and `visitor.js` |
| `ops/observability/` | Idempotent GCP setup script and Cloud Monitoring dashboard configuration |
| `test/` | Node.js built-in test runner suite (`server.test.js`), including real `ffmpeg-static` conversion, abuse-resilience, and UI copy-audit tests |
| `flutter_app/` | Flutter Web & Android client (`lib/`, `test/`, `web/`, `android/`) |
| `docs/` | Product, design, architecture, security audit, code review, and QA documentation |
| `.github/` | GitHub Actions CI and Android APK release workflows plus pull request template |

## Local Development

### Backend (Node.js 22+)

```bash
npm ci
npm run lint
npm test
npm start
```

The server listens on `http://127.0.0.1:8080` locally (or `0.0.0.0:$PORT` on Cloud Run).

### Frontend (Flutter 3.50+ / Dart 3.14+)

```bash
cd flutter_app
flutter pub get
dart format --output=none --set-exit-if-changed lib test
flutter analyze
flutter test
```

### Build Flutter Web bundle into `public/`

```bash
cd flutter_app
flutter build web --release
cd ..
rm -rf public && cp -r flutter_app/build/web public
```

### Build & Release Android APK (arm64)

APKs are hosted on **GitHub Releases** (not on Cloud Run) so zero APK storage or download bandwidth hits Google Cloud. Pushing a `v*` tag (or manually dispatching `.github/workflows/release-apk.yml`) builds and publishes `pulsegif.apk` and `pulsegif.apk.sha256` automatically:

- Permanent download link: `https://github.com/tanakaderoy/pulsegif/releases/latest/download/pulsegif.apk`
- `GET`/`HEAD /download/pulsegif.apk` on `server.js` returns a `302` redirect to `APK_RELEASE_URL` (defaults to the link above; set to an empty string to disable the route).
- CI APKs are debug-signed for personal sideloading with ephemeral runner keys unless a release keystore secret is configured.

To build locally:

```bash
cd flutter_app
flutter build apk --release --split-per-abi --dart-define=API_BASE_URL=https://pulsegif.cloud.run
```

## Observability & Analytics

PulseGIF tracks aggregate usage and service health using **structured JSON stdout logs** ingested by Google Cloud Logging and Cloud Monitoring — with **no cookies, no third-party scripts, and no client analytics SDK**.

- **What is logged:**
  - Compact request logs (`type: "request"`): normalized `route` (`/api/health`, `/api/resolve`, `/api/convert`, `/api/download`, `/download/pulsegif.apk`, `page`, `asset`, `other`), `method`, `status`, `latencyMs`, `bytes`, `bot`, and optional `logging.googleapis.com/trace`. Successful static `asset` requests are skipped to keep log volume low.
  - Analytics events (`type: "analytics"`, skipped for bots): `page_view` (`path: "/" | "spa"`), `resolve` (`ok`, `errorCode`, `mediaCount`), `convert` (`ok`, `errorCode`, `quality`, `durationMs`, `bytes`, `width`, `height`), `download_mp4` (`ok`, `errorCode`, `bytes`), `apk_download`, and `rate_limited` (`route`, `code`). Each event includes a daily rotating 16-character `HMAC-SHA256` `visitor` hash.
- **Deliberately never logged:** raw IP addresses, full X/Twitter URLs or post IDs, author handles, query strings, request bodies, or full `User-Agent` strings.
- **Environment variables:**
  - `VISITOR_HASH_SECRET` — HMAC secret stored in Secret Manager (`visitor-hash-secret`) and mounted on Cloud Run. If unset locally, the server generates an ephemeral random secret per process and logs one `WARNING`.
  - `GOOGLE_CLOUD_PROJECT` — GCP project ID used to populate `logging.googleapis.com/trace` from `X-Cloud-Trace-Context` (omitted when unset).
- **Free-tier report (no admin roles):** `bash ops/observability/report.sh [days]` (default 7, max 30) reads the logs with only `roles/logging.viewer` and prints daily visitors, page views, the resolve → convert funnel, conversion success/latency/size/quality, user-facing error codes, rate limits, per-route request latency (p50/p95), status codes, Cloud Run 5xx, and server warnings. It never prints raw platform request logs, which contain URLs and IPs.
- **Uptime check:** `.github/workflows/uptime.yml` checks `/api/health` (expects `{"status":"ok","ffmpeg":true}`), the home page (`200`), and the APK redirect (`302`) every 15 minutes, retrying 3 times. A failed run emails whoever last edited the schedule. Run it on demand with `gh workflow run uptime.yml`. GitHub pauses schedules after 60 days without repository activity.
- **Dashboards & setup (needs admin roles):** Reproducible setup scripts and dashboard configs live under `ops/observability/` (`setup.sh`, `dashboard.json`). View logs in **Logs Explorer** (`jsonPayload.type="analytics"`), daily unique visitors in **Log Analytics**, and metrics/alerts in **Cloud Monitoring**. `setup.sh` needs project admin roles, which a Google-managed starter project does not grant; use `report.sh` and the uptime workflow there instead.

## Deploying to Cloud Run (Free Starter Tier)

Before uploading with `--no-build --run-upload`, prune `devDependencies` so the archive stays well under the 250 MiB limit (keeping `--update-secrets` and `--update-env-vars` so telemetry continues working across redeploys):

```bash
npm prune --omit=dev
CLOUDSDK_CORE_INTERACTIVE_UX_STYLE=OFF gcloud alpha run deploy x-gif-saver \
  --project="<PROJECT_ID>" \
  --billing-project="<PROJECT_ID>" \
  --source . \
  --no-build \
  --base-image=nodejs22 \
  --run-upload \
  --region="us-west2" \
  --allow-unauthenticated \
  --max=1 \
  --no-cpu-boost \
  --update-secrets=VISITOR_HASH_SECRET=visitor-hash-secret:latest \
  --update-env-vars=GOOGLE_CLOUD_PROJECT=<PROJECT_ID> \
  --labels=managed-by=antigravity \
  --quiet
```

## Documentation

- [Product Requirements (PRD)](docs/prd.md)
- [Design System](docs/design-system.md)
- [Architecture](docs/architecture.md)
- [Security Audit & Abuse Resilience](docs/security-audit.md)
- [Code Review Report](docs/code-review.md)
- [QA Report](docs/qa-report.md)
- [Contributing Guide](CONTRIBUTING.md)

## License

[MIT](LICENSE)
