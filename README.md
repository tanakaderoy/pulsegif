# PulseGIF

[![CI](https://github.com/tanakaderoy/pulsegif/actions/workflows/ci.yml/badge.svg)](https://github.com/tanakaderoy/pulsegif/actions/workflows/ci.yml)

Paste any public X/Twitter post link to preview and download a **true looping `.gif`** — free, watermark-free, and no account needed.

- **Web App:** [https://pulsegif.cloud.run](https://pulsegif.cloud.run) *(fallback Cloud Run URL: `https://x-gif-saver-1058073287126.us-west2.run.app`)*
- **Android APK (arm64 sideload):** [https://pulsegif.cloud.run/download/pulsegif.apk](https://pulsegif.cloud.run/download/pulsegif.apk) *(debug-signed for personal sideloading)*

> Note: Custom `.cloud.run` domains take ~8–10 seconds to propagate after creation.

## Features

- **True looping GIF conversion:** X stores "GIFs" as MP4 clips. PulseGIF runs a two-pass VFR-safe `ffmpeg` palette workflow (`palettegen` + `paletteuse` with `-loop 0`) so downloads loop cleanly everywhere.
- **Original & Compact presets:**
  - **Original:** long edge capped at 860 px with full palette quality.
  - **Compact:** long edge capped at 400 px (with a 75% floor so small clips still shrink), 128-color palette, and Bayer dithering for noticeably smaller files.
- **Quote-tweet & multi-media support:** Automatically falls back one level to quoted posts when the outer post has no video/GIF, and lets you switch between multiple clips.
- **Hardened media proxy:** Strict URL parsing, SSRF IP/CIDR allow-blocking (IPv4 & IPv6), DNS pinning on every hop, redirect cap, payload/size caps, concurrency queue limits, and automatic temp-file cleanup.
- **Responsive Flutter client (Web & Android):** Adaptive light/dark **Cobalt Blue** theme (`#0B57D0` light / `#58A6FF` dark), keyboard navigation, accessibility semantics, and `ACTION_SEND` share-intent support on Android.
- **Cache-busted static serving:** `server.js` hashes `main.dart.js` once at startup and serves `index.html` and `flutter_bootstrap.js` with `Cache-Control: no-cache` and matching `?v=<hash>` query strings.

## Project Layout

| Path | Description |
| --- | --- |
| `server.js` | Express server, rate limiter, API routes, cache-busted static serving, and `/download/pulsegif.apk` route |
| `src/` | `url-parser.js`, `ssrf.js`, `resolver.js`, and `converter.js` |
| `test/` | Node.js built-in test runner suite (`server.test.js`), including real `ffmpeg-static` conversion and UI copy-audit tests |
| `flutter_app/` | Flutter Web & Android client (`lib/`, `test/`, `web/`, `android/`) |
| `docs/` | Product, design, architecture, code review, and QA documentation |
| `.github/` | GitHub Actions CI workflow and pull request template |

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

### Build sideloadable Android APK (arm64)

```bash
cd flutter_app
flutter build apk --release --split-per-abi --dart-define=API_BASE_URL=https://pulsegif.cloud.run
```

To host the APK from `server.js`, copy `flutter_app/build/app/outputs/flutter-apk/app-arm64-v8a-release.apk` to `public/downloads/pulsegif.apk`.

## Deploying to Cloud Run (Free Starter Tier)

Before uploading with `--no-build --run-upload`, prune `devDependencies` so the archive stays well under the 250 MiB limit:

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
  --labels=managed-by=antigravity \
  --quiet
```

## Documentation

- [Product Requirements (PRD)](docs/prd.md)
- [Design System](docs/design-system.md)
- [Architecture](docs/architecture.md)
- [Code Review Report](docs/code-review.md)
- [QA Report](docs/qa-report.md)
- [Contributing Guide](CONTRIBUTING.md)

## License

[MIT](LICENSE)
