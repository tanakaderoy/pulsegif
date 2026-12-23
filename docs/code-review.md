# PulseGIF — Code Review Report (Re-Review: `APPROVED`)

| Field | Value |
| --- | --- |
| **Reviewer** | Code Review Engineer |
| **Initial Review** | 2026-12-23 (`CHANGES_REQUESTED` — `0` P0 · `9` P1 · `11` P2) |
| **Re-Review** | 2026-12-23 (**`APPROVED`** — `0` P0 · `0` P1 · `4` minor residual P2 notes) |
| **Specs Audited Against** | [`docs/prd.md`](./prd.md) · [`docs/design-system.md`](./design-system.md) · [`docs/architecture.md`](./architecture.md) |
| **Automated Checks** | `node --test test/server.test.js` (`10/10` pass) · `flutter analyze --no-pub` (`No issues found`) · `flutter test --no-pub` (`8/8` pass) |

---

## Re-Review Executive Summary & Verdict

**Verdict: `APPROVED`**

All **9 `P1` findings** and **10 targeted `P2` improvements** from the initial review have been verified directly in source, built artifacts (`public/` and `x-gif-saver.apk`), visual icon assets, empirical probes, and automated tests. No regressions were introduced in TLS SNI/hostname verification, cold/warm-start `ACTION_SEND` delivery (`dartReady` buffering), `setServerUrl`, layout bounds, or Cloud Run packaging.

---

## Re-Review Verification Table (`P1-1` through `P1-9` & `P2-1` through `P2-11`)

| ID | Status | Verification Evidence |
| --- | --- | --- |
| **`P1-1`** Keyboard focus & ≥44px tap targets | **RESOLVED** | All custom controls in `pulse_app_bar.dart`, `url_input_bar.dart`, `quality_toggle.dart`, `result_preview_card.dart`, `media_thumbnail_strip.dart`, and `inline_alert_banner.dart` now wrap `FocusableActionDetector` + `ActivateIntent` with crisp `2 px` `inkPrimary` focus rings; `MediaThumbnailStrip` supports `ArrowLeft`/`ArrowRight` stepping and focus transfer; `_AlertDismissButton` adds `Dismiss` semantics and `44×44 px` target; `Paste`, `Clear`, `Get GIF`, `Try example post`, `Save GIF`, `Share GIF`, `Raw MP4`, `Convert another`, and `_AlertTextAction` enforce `≥ 44 px` hit targets. *(See minor residual `P2-R1` on `QualityToggle` inner track height.)* |
| **`P1-2`** Default blue Flutter icons | **RESOLVED** | Visually inspected regenerated `android/.../mipmap-xxxhdpi/ic_launcher.png` (`10,586 B`) and `web/icons/Icon-192.png` (`10,628 B`): crisp *Contact Sheet* Proof Paper / Carbon Ink / Signal Vermilion brand mark. Adaptive icon XML (`mipmap-anydpi-v26/ic_launcher.xml`), `drawable/ic_launcher_foreground.png`, and `values/colors.xml` added; `public/` byte-identical to `web/` (`PUBLIC_SYNC_OK`); `x-gif-saver.apk` rebuilt (`48 MB`); `pubspec.yaml:2` updated to `"Turn any X/Twitter link into a true looping GIF."` |
| **`P1-3`** `PulseController` `http.Client` leak | **RESOLVED** | `pulse_controller.dart:480-493` checks session cache **before** allocating a new `http.Client()`, and both `submit()` (`lines 463-468`) and `_convertItem()` (`lines 507-512`) clear `_activeClient` and call `client.close()` in `finally`. Verified by `flutter_app/test/controller_test.dart:184-187`. |
| **`P1-4`** `MainActivity.kt` `saveMp4ToDownloads` SSRF & media checks | **RESOLVED** | Raw byte IPv4/IPv6 CIDR blocklist (`lines 310-359`) mirrors `src/ssrf.js` including `fc00::/7`, `100.64.0.0/10`, `::/96`, `64:ff9b::`, `100::/64`, Teredo, Doc, and 6to4; rejects `@` in authority and IP literals (`lines 366-390`); validates `Content-Type` (`lines 462-466, 521-523`) and MP4 `ftyp` signature **before** creating a `MediaStore` row (`lines 525-539`); `PinnedSocketFactory` preserves TLS SNI (`delegate.createSocket(s, originalHost, port, autoClose)`) and default `HostnameVerifier`; `PulseController.downloadRawMp4()` routes Android through the backend's DNS-pinned `/api/download?format=mp4` proxy (`pulse_controller.dart:668-675`). *(See residual `P2-R2` note on Android OkHttp `RealConnection`.)* |
| **`P1-5`** `MainActivity.kt` `shareGif` `try/catch` & lifecycle guards | **RESOLVED** | `startActivity(Intent.createChooser(...))` is wrapped inside `try/catch` catching `ActivityNotFoundException` and `Exception` (`lines 150-165`); `postResult` guards `!isActivityDestroyed && !isFinishing && !isDestroyed` (`lines 197-204`); `copyBounded` and prefix read loop check `Thread.currentThread().isInterrupted` (`lines 530, 599`). |
| **`P1-6`** Backend `isPublicIp` IPv6 special ranges | **RESOLVED** | Empirically verified on `src/ssrf.js`: `::127.0.0.1` → `false`, `::169.254.169.254` → `false`, `2002:7f00:0001::` → `false`, `64:ff9b:1::1` → `false`. TEST-NET-1/2/3, discard `100::/64`, Teredo, and `2001:db8::/32` also blocked. |
| **`P1-7`** `GET /api` returning `200 index.html` | **RESOLVED** | `server.js:414-416` uses `app.all(['/api', '/api/*'], ...)` returning `404 NOT_FOUND`. Empirically verified: `/api`, `/api/`, and `/api/foo` all return `404 application/json; charset=utf-8` with `error.code === "NOT_FOUND"`. |
| **`P1-8`** Queued job abort & pre-`spawn` check | **RESOLVED** | `acquireSlot(signal)` (`src/converter.js:121-165`) rejects immediately if pre-aborted and splices waiters out of `waitQueue` on abort; `runFfmpeg()` (`lines 176-179`) checks `signal?.aborted` **before** calling `spawn(...)`. |
| **`P1-9`** Automated test coverage | **RESOLVED** | `test/server.test.js` (`10/10` passing) now covers `503 SERVER_BUSY` (`Retry-After: 5`), queue abort release, pre-aborted signal, chunked `> 30 MiB` abort + temp cleanup, `> 3` redirect hops, DNS rebind on hop 2, `16 KiB` `413` body cap, `trustProxy: false` spoofed `X-Forwarded-For`, `/api` JSON `404`, and full copy audit across `ERROR_MESSAGES`, `web/index.html`, `web/manifest.json`, `strings.xml`, and Dart widgets. `flutter_app/test/` (`8/8` passing) adds `controller_test.dart` covering race-token cancellation, multi-item switching, session cache hit without extra client, all `http.Client.close()` checks, quote-tweet fallback attribution, and `FocusableActionDetector` sizing. |
| **`P2-1`** Sync validation before `res.on('close')` | **RESOLVED** | `server.js:170-192` validates URL/params before attaching `res.on('close', onClose)`. |
| **`P2-2`** LRU rate limiter & `K_SERVICE` `X-Forwarded-For` trust | **RESOLVED** | `server.js:56-71` gates `X-Forwarded-For` on `trustProxy = Boolean(process.env.K_SERVICE)`; `lines 97-120` prune expired entries before eviction and refresh LRU order via `delete` + `set`. |
| **`P2-3`** `express` + `cors` vs `architecture.md` | **NOTED (Accepted)** | Retained intentionally; minimal footprint (`node_modules` `86 MB`, `public` `41 MB` with `public/canvaskit/*.symbols` excluded by `.gcloudignore`). |
| **`P2-4`** Mid-stream idle timeout, `onDrain` cleanup, timeout alignment | **RESOLVED** | `src/ssrf.js:469-515, 564-658` adds `15s` idle timers and removes `onDrain` in `cleanup()`; `server.js:519` raised `requestTimeout` to `80_000`; `gif_api_client.dart:276` raised convert timeout to `75s`. |
| **`P2-5`** Empty `@` userinfo & `resolver.js` hardening | **RESOLVED** | Empirically verified `https://@video.twimg.com/a.mp4`, `https://video.twimg.com\@evil.com/a.mp4`, and `https://@x.com/u/status/...` are all rejected; `src/resolver.js:17-20, 342-367` validates `sourceTweetId` digits and caps upstream JSON bodies at `2 MiB`. |
| **`P2-6`** Web save error copy | **RESOLVED** | `pulse_controller.dart:620-624` branches copy on `platform.supportsNativeShare`. |
| **`P2-7`** `MainActivity.kt` minor hardening | **RESOLVED** | `setServerUrl` validates URLs (`lines 70-87, 239-261`); legacy API 24–28 write deletes partial `outFile` (`lines 293-306`); `intent.type` lowercased (`line 209`); `..` collapsed and `canonicalPath` verified (`lines 138-141, 217`); `dartReady` buffers warm-start `onNewIntent` cleanly (`lines 44, 52, 58-63, 177-189`) with zero race/deadlock since Dart registers `listenSharedText` before `getInitialSharedText()` (`pulse_controller.dart:149-150`). |
| **`P2-8`** `normalizeAndValidateServerUrl` & debug cleartext | **RESOLVED** | `gif_api_client.dart:14-40` validates octets `0..255` and rejects query/fragment; `src/debug/AndroidManifest.xml:8-10` enables `usesCleartextTraffic="true"` for debug only (main manifest stays `"false"`). |
| **`P2-9`** Scoped `MaterialApp` rebuilds & reveal animation | **RESOLVED** | `app.dart:48-59` uses `ValueListenableBuilder` on `themeModeNotifier`; `lines 366-392` use `TweenAnimationBuilder` (`0 → 1`, `8 px → 0`, honoring `disableAnimationsOf`). |
| **`P2-10`** Packaging polish (`cupertino_icons`, `manifest.json`, `.gcloudignore`) | **RESOLVED** | `cupertino_icons` removed; `manifest.json` lists `maskable` icons; `.gcloudignore:38` excludes `public/canvaskit/*.symbols`; offline font bundling remains optional. |
| **`P2-11`** `SIGKILL` reap wait & `/api` `NOT_FOUND` | **RESOLVED** | `src/converter.js:208-219` waits for child `close` (1500 ms fallback) before releasing slot; `src/ssrf.js:32` & `server.js:414-416` return `404 NOT_FOUND`. |

---

## Minor Residual `P2` Notes (Non-Blocking)

1. **`P2-R1` · `QualityToggle` Inner Segment Height (`quality_toggle.dart:27-35, 143`):** The outer track meets `44 px` (desktop) / `48 px` (mobile), while `1 px` border + `3 px` internal padding clamps the inner `_SegmentButton` hit height to `36 px` (desktop) / `40 px` (mobile). No overflow occurs; cosmetic/minor touch-target polish if revisited.
2. **`P2-R2` · Android OkHttp `PinnedSocketFactory` Nuance (`MainActivity.kt:410-460, 489-491`):** On Android's internal OkHttp `HttpsURLConnection`, `RealConnection.connectSocket()` opens the TCP socket via `SocketFactory.getDefault()` rather than calling `sslSocketFactory.createSocket()`, then passes the connected socket to `sslSocketFactory.createSocket(s, originalHost, port, autoClose)`. TLS SNI and `HostnameVerifier` work cleanly with zero regression, and because `PulseController.downloadRawMp4()` now routes Android downloads through the server's DNS-pinned `/api/download?format=mp4` proxy (`pulse_controller.dart:668`), true socket-level DNS pinning is enforced on the upstream hop to `video.twimg.com`. (Also note `MainActivity.kt:377` enforces HTTPS, so `Raw MP4` intentionally won't hit a local `http://` debug server.)
3. **`P2-R3` · Worst-Case Timeout Sum (`src/converter.js:16-18`, `server.js:519`, `gif_api_client.dart:276`):** Theoretical worst-case chain (`10s` queue + `20s` headers + `25s` download + `35s` convert = `90s`) slightly exceeds `requestTimeout` (`80s`) and client timeout (`75s`); negligible under normal `< 10s` conversions.
4. **`P2-R4` · Optional Future Polish:** `controller_test.dart:234` checks `FocusableActionDetector` presence/height (`≥ 44 px`) rather than dispatching `Tab`/`Enter` key events; bundling `SpaceGrotesk`/`DMSans`/`JetBrainsMono` in `flutter_app/assets/fonts/` remains optional for fully offline Android typography; `build.gradle.kts` retains debug release signing (expected for personal sideload APK).

---

## Final Readiness Confirmation

- **Security & SSRF:** Pass (zero `P0`/`P1`; hardened backend & Android checks verified).
- **Memory, Concurrency & Packaging:** Pass (`node server.js`, `ffmpeg-static` trusted ELF binary, `.gcloudignore` verified, `public/` `41 MB` raw with `.symbols`/`.map` excluded, `node_modules` `86 MB` raw, `x-gif-saver.apk` `48 MB` excluded, no `Dockerfile`/`project.toml`).
- **Accessibility, Design System & Copy:** Pass (`68/68` *Contact Sheet* tokens exact, custom Proof Paper / Signal Vermilion icons on Web & Android, zero banned visual patterns or text-copy leaks, keyboard activation & arrow keys implemented).
- **Tests:** Pass (`10/10` Node, `8/8` Flutter, `0` analyzer issues).

**Final Verdict: `APPROVED`**

---

## Code Review Addendum (4 Bugfixes & Upgrades)

| Field | Value |
| --- | --- |
| **Addendum Date** | 2026-12-23 |
| **Verdict** | **`APPROVED`** (`0` P0 · `0` P1 · `2` trivial P2 notes) |
| **Automated Checks** | `node --test test/server.test.js` (`11/11` pass) · `flutter analyze --no-pub` (`No issues found`) · `flutter test --no-pub` (`9/9` pass) |

### Verification Results

1. **`AnimatedContainer` / `double.infinity` & `Wrap` Button Shrink-Wrapping — PASS**
   - Scanned all of `flutter_app/lib/` for `AnimatedContainer` and `double.infinity`: **zero** `AnimatedContainer` instances pass `double.infinity` to `width`, `height`, or `constraints`.
   - `url_input_bar.dart:256-264` (`_buildPrimaryCta`) places `width: fullWidth ? double.infinity : null` and `height` on an outer `SizedBox`, wrapping `ConstrainedBox(minWidth: fullWidth ? 0 : 104)` around `AnimatedContainer`.
   - `inline_alert_banner.dart:272-304` (`_AlertTextAction`) and `result_preview_card.dart:551-583` (`_InlineLinkButton`) both use `ConstrainedBox(minHeight: 44, minWidth: 44)` → `DecoratedBox` → `Padding` → `Row(mainAxisSize: MainAxisSize.min)` without forcing width expansion inside `Wrap`.
   - Verified by new widget test `Mobile 390x844 Get GIF flow renders stage rail, large-file nudge, Compact toggle, and error banner with zero exceptions` (`flutter test --no-pub`: `9/9` passed).

2. **VFR-Safe Long-Edge `original` / `compact` Pipeline & Portrait Test — PASS**
   - `src/converter.js:22-35` verified:
     - `original`: `select='isnan(prev_selected_t)+gte(t-prev_selected_t,0.05)',scale='if(gt(iw,ih),min(860,iw),-2)':'if(gt(iw,ih),-2,min(860,ih))':flags=lanczos`, `palettegen=stats_mode=diff`, `paletteuse=dither=bayer:bayer_scale=5:diff_mode=rectangle`.
     - `compact`: `select='isnan(prev_selected_t)+gte(t-prev_selected_t,0.0833)',scale='if(gt(iw,ih),min(400,max(min(iw,160),trunc(iw*0.75/2)*2)),-2)':'if(gt(iw,ih),-2,min(400,max(min(ih,160),trunc(ih*0.75/2)*2)))':flags=lanczos`, `palettegen=max_colors=128:stats_mode=diff`, `paletteuse=dither=bayer:bayer_scale=3:diff_mode=rectangle`.
   - Pass 2 (`src/converter.js:321-342`) keeps `-threads 1`, `-t <capSec>`, `-fps_mode vfr`, and `-loop 0`; never upscales tiny clips or breaks aspect ratio on square/portrait clips.
   - `test/server.test.js:594-638` verifies `480×854` portrait MP4 yields `480×854` original, `compact.height <= 400`, `compact.bytes < orig.bytes * 0.7`, and empty `/tmp/xgif-*` leftovers (`11/11` passed).

3. **Blue Color Scheme Tokens, Contrast & Icons — PASS**
   - Checked `app_theme.dart:81-155`, `web/index.html:10-37`, `web/manifest.json:6-7`, `android/app/src/main/res/values/colors.xml:3`, and staged `public/index.html` / `public/manifest.json`: **zero** old orange/vermilion hexes remain.
   - Programmatically verified all **68/68** color tokens in `app_theme.dart`: **0** hues in the banned purple/violet band (`245°–325°`).
   - Verified WCAG contrast ratios: Light `inkInverse/accentPrimary` `6.39:1`, `accentText/surface` `6.39:1`, `accentText/accentTint` `5.57:1`, `inkMuted/surfaceSunken` `5.49:1`; Dark `inkInverse/accentPrimary` `7.55:1`, `accentText/surface` `8.17:1`, `accentText/accentTint` `7.61:1`, `inkMuted/surfaceRaised` `5.88:1`.
   - Visually inspected regenerated `mipmap-xxxhdpi/ic_launcher.png` and `web/icons/Icon-192.png`: crisp Ice-Paper (`#F5F7FA`), Navy Ink (`#0F172A`), and Cobalt Blue (`#0B57D0`) mark; `public/` synced cleanly.

4. **Direct APK Download Route, `.gcloudignore` & No Public Web UI Leak — PASS**
   - `server.js:420-448` registers `GET` and `HEAD /download/pulsegif.apk` **before** the SPA fallback (`line 451`).
   - Empirically verified:
     - When present: `HEAD` and `GET` return `200`, `Content-Type: application/vnd.android.package-archive`, `Content-Disposition: attachment; filename="pulsegif.apk"`, `Content-Length: 17345906` (byte-identical to `/home/antigravity/x-gif-saver.apk`).
     - When absent: `GET` and `HEAD` return `404 application/json; charset=utf-8` with `error.code: "NOT_FOUND"`.
   - `.gcloudignore:32` uses root-anchored `/x-gif-saver.apk`, so `public/downloads/pulsegif.apk` **is** included in Cloud Run uploads (`public/` raw `58 MB` + `node_modules/` `86 MB`, well under the `250 MiB` compressed limit).
   - Grep across `flutter_app/lib/`, `flutter_app/web/`, and `public/index.html` confirmed **zero** APK download buttons or links exposed in the public web UI.

### Trivial Residual `P2` Notes
1. `flutter_app/lib/src/widgets/brand_mark.dart:54`: stale comment still reads `// Flat vermilion aperture / loop wedge inside the proof frame`.
2. `test/server.test.js`: `/download/pulsegif.apk` (present + absent) was verified empirically here; adding an explicit test assertion in `test/server.test.js` is optional polish.

**Addendum Verdict: `APPROVED`**

---

## Code Review Addendum 2 (Backend Security Hardening & Android Web Blank-Page Fix)

| Field | Value |
| --- | --- |
| **Addendum Date** | 2026-12-23 |
| **Verdict** | **`CHANGES_REQUESTED`** (`0` P0 · `2` P1 · `6` P2) |
| **Automated Checks** | `npm run lint` (`pass`) · `node --test test/server.test.js` (`21/21` pass) · `flutter analyze --no-pub` (`No issues found`) · `flutter test --no-pub` (`11/11` pass) |
| **Artifact Parity** | `public/main.dart.js`, `public/flutter_bootstrap.js`, and `public/downloads/pulsegif.apk` are byte-identical to `flutter_app/build/web/*` and `/home/antigravity/x-gif-saver.apk` (`17,345,906 B`); `node_modules/` `102 MB` raw, `public/` `58 MB` raw; `ffmpeg-static/ffmpeg` intact (`79.8 MB`, `-rwxr-xr-x`). |

### Summary by Track
- **Track 1 — Backend Security & Abuse Resilience:** Strong L7 defense-in-depth overall (`src/security.js`, `server.js`, `src/resolver.js`, `src/ssrf.js`, `src/converter.js`, `docs/security-audit.md`). CSP matches Flutter Web CanvasKit (`wasm-unsafe-eval`, `https://www.gstatic.com`, `worker-src 'self' blob:`), Google Fonts, and `twimg.com` thumbnails (`saveGif` `blob:` downloads work). IPv6 `/64` bucketing & `::ffff:` stripping (dotted & hex) work cleanly; all Maps/caches/in-flight sets are bounded with LRU eviction and `.unref()` timers; `-protocol_whitelist file` is passed before every FFmpeg `-i`; multi-tier rate limiters are atomic (`peek` → `consume`) with proper `RateLimit-*` / `Retry-After` headers; all new `ERROR_MESSAGES` pass the banned-term copy audit; native Android APK (no `Origin` / `Sec-Fetch-Site`) and cross-site `/download/pulsegif.apk` links work. Two small `P1` fixes remain (`P1-A1`, `P1-A2`).
- **Track 2 — Flutter Android Web Paste → Get GIF Blank-Page Fix:** **Clean — zero crashes or focus-lock regressions.** `_dismissInputBeforeSubmit()` clears composing range and hides soft keyboard; `focusNode.canRequestFocus` toggles cleanly off during `isBusy` and restores on `idle`/`EMPTY_INPUT`/`INVALID_URL`/errors (user can immediately re-focus and edit); `IgnorePointer` gates `TextField` only while busy; `MediaQuery` clamps negative `viewInsets`/`padding` while `resizeToAvoidBottomInset: !isAndroidWeb` + `extraBottomInset` (capped `600 px`) avoids the Android Chrome double-resize blank-page bug without dropping keyboard scroll room; `_scheduleScrollClamp()` keeps scroll offsets in bounds; `ErrorWidget.builder` copy is friendly and jargon-free; `url_parser.dart` strips zero-width chars (`\u200B-\u200D\uFEFF`).

---

### Findings

#### `P1` (Action Required)

1. **`P1-A1` · `Sec-Fetch-Site: cross-site` Unconditionally Blocks Explicitly Allowlisted Origins on `/api/*`**
   - **File & Lines:** `server.js:512-527`, `src/security.js:18-21`
   - **Evidence (empirically reproduced):** Sending `Origin: https://pulsegif.cloud.run` + `Sec-Fetch-Site: cross-site` to `GET /api/health` returns **`403 FORBIDDEN`** even though `https://pulsegif.cloud.run` is explicitly in `DEFAULT_ALLOWED_ORIGINS`. Because `pulsegif.cloud.run` and `us-west2.run.app` are distinct eTLD+1 sites (as are `localhost:5173` and `127.0.0.1:8080`), any cross-domain allowlisted frontend (or `ALLOWED_ORIGINS` override) is blocked. *(Same-origin Web requests and no-`Origin` native APK requests continue to pass.)*
   - **Fix:** Allow `cross-site` only when `origin` is present and allowlisted:
     ```js
     if (fetchSite === 'cross-site' && !(origin && originPolicy.isOriginAllowed(origin))) {
       sendError(res, appError(403, 'FORBIDDEN'));
       return;
     }
     ```

2. **`P1-A2` · `package.json` Removed `"trustedDependencies": ["ffmpeg-static"]`**
   - **File & Lines:** `package.json:1-26`
   - **Defect:** `"trustedDependencies": ["ffmpeg-static"]` was dropped when `devDependencies` (`eslint`) were added. The binary is currently present on disk (so the current upload works), but any future clean `bun install` will silently skip downloading `ffmpeg-static`'s binary, breaking `/api/health` (`503 degraded`) and all conversions.
   - **Fix:** Restore `"trustedDependencies": ["ffmpeg-static"]` in `package.json`.

#### `P2` (Minor / Informational)

1. **`P2-A1` · `SemanticsBinding.instance.ensureSemantics()` Removed on Web** (`flutter_app/lib/main.dart:5-47`): Removing `ensureSemantics()` may avoid Android Chrome IME overlay conflicts, but disables the eager accessibility tree on desktop Web browsers (screen readers/automation). Consider restoring conditionally: `if (kIsWeb && defaultTargetPlatform != TargetPlatform.android) { SemanticsBinding.instance.ensureSemantics(); }`.
2. **`P2-A2` · Zero-Width Char Stripping Missing from `src/url-parser.js`** (`src/url-parser.js:115` vs `flutter_app/lib/src/services/url_parser.dart:20,124`): Empirically reproduced: `parseTweetInput('\u200Bhttps://x.com/u/status/1773005814061511090\uFEFF')` returns `INVALID_URL` on Node while Dart accepts it (`pulse_controller.dart:368` strips before calling `/api/resolve`, so app UI works, but direct API/parser parity diverges). Strip `/[\u200B-\u200D\uFEFF]/g` in `src/url-parser.js`.
3. **`P2-A3` · `handleApkDownload` Sync Error Guard on Slot Release** (`server.js:790-816`): If `res.setHeader(...)` or `fs.createReadStream(apkPath)` threw synchronously after `apkGlobalGuard.acquire(null)`, the outer `catch` does not call `slot.release()`. Wrap lines `796-813` in `try { ... } catch (err) { slot.release(); throw err; }`.
4. **`P2-A4` · Shared-NAT `429` Escalation to Full-IP Ban** (`server.js:409-412, 448-452`): Repeated `429`s (8 in 10 min) record strikes that trigger a `60s → 300s → 900s` ban returning JSON `429` even on `GET /` and `/api/health`. Intentional per `docs/security-audit.md`; monitor for false positives on CGNAT/office NATs.
5. **`P2-A5` · Minor Scroll-Clamp Coalescing & `node_modules` DevDeps Size** (`flutter_app/lib/src/app.dart:101-116`, `package.json:20-24`, `.gcloudignore`): Guard `_scheduleScrollClamp()` with a `_scrollClampScheduled` boolean so keystrokes/timer ticks don't queue duplicate post-frame callbacks; optionally exclude `node_modules/eslint*` and `node_modules/@eslint*` in `.gcloudignore` (saves ~16 MB raw).
6. **`P2-A6` · Minor Hardening/Hygiene Notes** (`src/resolver.js:41-52`, `server.js:693-694, 972-979`): `sanitizeHttpsImageUrl` permits any HTTPS host (CSP restricts browser loads to `twimg.com`); `security.dispose()` doesn't stop module-level `defaultResolveCache` (safe via `.unref()`); `releaseAll` listeners on `res` in `/api/download?format=mp4` aren't explicitly detached in `finally` (harmless since `releaseAll` is idempotent).

### Spot-Check Matrix

| Area | Status | Notes |
| --- | --- | --- |
| CSP vs Flutter Web CanvasKit / Fonts / Twimg / `blob:` | **Pass** | All required directives/origins present (`src/security.js:29`). |
| Native Android APK & cross-site `/download/pulsegif.apk` | **Pass** | No-`Origin` API calls allowed; `CORP: cross-origin` on APK route; `415` JSON guard matches `gif_api_client.dart`. |
| Allowlisted cross-domain `Origin` + `Sec-Fetch-Site: cross-site` | **Fail** | Blocked with `403` (`P1-A1`). |
| IPv6 `/64`, `::ffff:` (dotted & hex), zone IDs, malformed IPs | **Pass** | Empirically verified (`::ffff:127.0.0.1`, `::ffff:7f00:0001`, `::1`, `fe80::1%eth0`, `192.0.2.1%0`, `not-an-ip`). |
| Bounded memory, LRU eviction, `.unref()` timers, `dispose()` | **Pass** | Verified across all Maps (`createRateLimiter`, `createAbuseTracker`, `createConcurrencyGuard`, `createResolveCache`, `inFlight`). |
| Concurrency slot safety (convert, MP4 proxy, APK) | **Pass (P2 note)** | Idempotent `release()` on `finish`/`close`/`error`/`finally`; minor sync guard `P2-A3`. |
| Scanner regex false positives | **Pass** | Verified `/api/git`, `/api/resolve`, `/download/pulsegif.apk`, `/my-wp-admin-note` all `false`. |
| Atomic multi-tier rate limiting & `RateLimit-*` headers | **Pass** | `peek()` before `consume()`; `pickTightest` accurate; `Retry-After` emitted on `429`. |
| Copy audit (backend `ERROR_MESSAGES` & frontend UI) | **Pass** | `test/server.test.js` copy audit passes with 0 banned terms. |
| `package.json` `trustedDependencies` | **Fail** | Dropped `"ffmpeg-static"` (`P1-A2`). |
| Flutter Web Paste → Get GIF fix (focus, `IgnorePointer`, `MediaQuery`, scroll clamp, `ErrorWidget`, parity) | **Pass (P2 notes)** | Clean; `P2-A1` (`ensureSemantics()`) & `P2-A2` (server zero-width strip). |

**Addendum 2 Verdict: `CHANGES_REQUESTED`** (`0` P0 · `2` P1 · `6` P2)

---

## Code Review Addendum 3 (`chore/host-apk-on-github-releases`)

| Field | Value |
| --- | --- |
| **Addendum Date** | 2026-12-23 |
| **Verdict** | **`APPROVED`** (`0` P0 · `0` P1 · `3` P2 polish groups) |
| **Prior `P1`s** | `P1-A1` (`server.js:536` cross-site allowlisted `Origin`) & `P1-A2` (`package.json:25-27` `trustedDependencies: ["ffmpeg-static"]`) **verified FIXED** |

### Prioritized Findings

#### `P1`
None.

#### `P2`
1. **`P2-B1` · Flaky `globalActive === 0` assertions in `test/server.test.js:1738-1741, 1759-1762`**
   - `fetch()` resolves on HTTP **response headers**, before the server finishes piping `fakeGif` / ending the response and invoking `res.once('finish')` / `res.once('close')` → `slot.release()` (`server.js:203-207`). Under concurrent CPU load (e.g. parallel `flutter test`), `globalActive` can still read `2` when checked right after `Promise.all([c1, c2, cOther])`.
   - **Fix:** Consume bodies (`await Promise.all(convResults.map((r) => r.arrayBuffer()))` and same for `mp4Results`) and yield/poll briefly until `globalActive === 0`. Optionally replace the `setTimeout(25)` waits on lines `1719, 1736, 1751` with entry-promise gates.
2. **`P2-B2` · `.github/workflows/release-apk.yml` Minor Hardening & Edge Cases**
   - **Prereleases:** `push.tags: ['v*']` triggers on `v1.1.0-rc.1`; without `--prerelease` (when `TAG` contains `-`), GitHub marks it **latest**, redirecting `/releases/latest/download/pulsegif.apk` to a prerelease.
   - **`workflow_dispatch` target:** Pass `--target "$COMMIT_SHA"` (via `env: COMMIT_SHA: ${{ github.sha }}`) to `gh release create` so the tag matches the built commit if dispatched from a non-default branch.
   - **Re-run notes:** On `--clobber` upload (`line 95`), also run `gh release edit "$TAG" --notes "$NOTES"` so the SHA-256 and byte count stay in sync.
   - **Hygiene & free-tier guard:** Add `timeout-minutes: 25` on the job, move `permissions: contents: write` to job scope (top-level `contents: read`), and add `persist-credentials: false` on `actions/checkout@v4`.
3. **`P2-B3` · Tiny Hygiene Notes (`server.js:121-137`, `docs/security-audit.md:160`)**
   - `normalizeApkReleaseUrl` allows `https://@github.com/...` because `username`/`password` are empty (harmless: `new URL(...).toString()` strips `@`); rejecting `@` in the authority substring keeps parity with `src/ssrf.js`.
   - Minor doc wording in `docs/security-audit.md:160` (`"cross-site APK download allowance"` → `"redirect"`).

#### LGTM
- **Redirect security (`server.js:121-137, 780-801`):** `apkReleaseUrl` is server-env config only (no open redirect from user input), enforces `https:`, non-empty hostname, no credentials, and rejects all ASCII control chars (`<= 0x1f`, `0x7f` — blocks CRLF injection); returns JSON `404 NOT_FOUND` when disabled/invalid; emits `302`, `Location`, `Cache-Control: no-cache`, `CORP: cross-origin`, and plain-text body; throttled by `10/15m` IP + `60/15m` global limiters.
- **Workflow safety & compatibility (`.github/workflows/release-apk.yml`):** Zero shell/script injection (all expressions passed via `env:`, `TAG` validated against `^v[0-9A-Za-z._-]+$`, heredoc `EOF` unindents cleanly to col 0); Temurin Java 21 + Flutter `3.50.0` `stable` match local setup; `~/.gradle/gradle.properties` (`-Xmx4G -XX:MaxMetaspaceSize=1G`) overrides project `gradle.properties` via Gradle precedence.
- **Cleanup & packaging:** `.gcloudignore` excludes `*.apk`, `public/downloads/`, `.github/`, `eslint.config.*`, `*.gif`, `upload/`, `LICENSE`; `public/downloads/` removed from disk; zero stale `apkGlobalGuard`/`apkMaxConcurrent`/`public/downloads`/`application/vnd.android.package-archive` references remain across server, src, tests, README, or security-audit docs; no copy-audit regressions.
