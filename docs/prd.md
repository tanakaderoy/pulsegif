# PulseGIF — Product Requirements Document (PRD)

| Field | Value |
| --- | --- |
| **Product Name** | PulseGIF |
| **Document Status** | Draft v1.0 (Ready for Design & Engineering) |
| **Platforms** | Phase 1: Public Web App · Phase 2: Personal Android App (sideloadable `.apk`) |
| **Pricing / Access** | Free · Zero signup · No watermarks |
| **Example Test Post** | `https://x.com/KW7MD8FEWT7lMXx/status/1773005814061511090` |

> **Internal Context vs. User-Facing Copy:** References to platform delivery choices in Section 1 (e.g., Phase 1 free Starter Tier web hosting on Google Cloud, Phase 2 cross-platform Flutter Android `.apk` with `ACTION_SEND`) are **internal specification context only**. See [Section 6: UX Copy Rules](#6-ux-copy-rules) — no underlying technology names or engineering jargon may ever appear in user-facing UI, errors, metadata, or help text.

---

## 1. Product Overview & Problem Statement

### The Problem
When someone posts a "GIF" on X (formerly Twitter), the platform strips the original `.gif` format and stores it internally as a silent, looping `.mp4` video file. For everyday users, this breaks the simple workflows they expect from a real GIF:
- Right-clicking or long-pressing often fails to offer a "Save image" option.
- Messaging apps, Slack, Discord, email clients, forums, and presentation slides frequently treat `.mp4` files as downloadable video attachments instead of auto-playing, infinitely looping images.
- Existing free converter websites often require accounts, plaster watermarks on downloads, aggressively downscale or stutter playback, bury the button under misleading ads, or break on mobile share links.

### The Solution
**PulseGIF** is a fast, free, zero-signup tool that turns any public X/Twitter post containing a GIF or short video clip into a **true, infinitely looping `.gif` file** — previewed live before saving, completely watermark-free.

### What "As-Is" True GIF Conversion Means
"As-is" means PulseGIF stays faithful to the original post's animated media rather than altering or degrading it unnecessarily:
1. **True looping `.gif` output**: Saved as a standard, universally playable `.gif` file configured to loop forever (not a renamed `.mp4`).
2. **Faithful framing & aspect ratio**: Original proportions are preserved strictly — no cropping, stretching, letterbox bars, watermarks, or added borders.
3. **Smooth timing & clean color**: Playback speed matches the source clip with crisp color fidelity and fluid motion in the default `Original` preset, capped reasonably only where needed for fast conversion and reliable chat/browser playback.
4. **Silent conversion for video clips**: Short video clips (≤ 15 seconds) are cleanly converted into silent looping GIFs, clearly labeled `Video clip` so users know audio is omitted (while the original remains reachable via the secondary `Raw MP4` link).

### Delivery Phases (Internal Scope)
- **Phase 1 — Public Web App**: A shareable, responsive public website (desktop and mobile browsers), hosted free on Google Cloud Starter Tier. Zero signup, zero storage of user history.
- **Phase 2 — Personal Android App (`.apk`)**: Built from the same cross-platform Flutter codebase as a personal, sideloadable Android `.apk` (no Play Store publishing required). Adds direct **Android Share Sheet** integration (`ACTION_SEND`), permissionless saving to `Downloads` on Android 10+, native `Share GIF` attachment sharing, and a subtle mobile-only server address setting.

### Product Principles
- **Instant & Frictionless**: Paste (or share) → preview → save. No logins, captchas, upsells, or pop-ups.
- **What You See Is What You Save**: Always preview the actual looping `.gif` before downloading, along with exact dimensions and file size.
- **Honest & Clutter-Free**: Plain-language feedback, one obvious primary action (`Save GIF`), zero ad-trap chrome, zero technical jargon.
- **Privacy by Default**: No accounts, no server-side galleries or saved link histories; temporary processing files are discarded automatically.

---

## 2. Target Users & Core User Journeys

### Target Users
1. **Casual Web Visitor (Desktop & Mobile Browser)**
   Browses X, spots a reaction GIF or short clip, copies the link, and wants a real `.gif` right away for Discord, Slack, iMessage/RCS, email, docs, or a group chat.
2. **First-Time Explorer**
   Opens PulseGIF from a shared link without an X post copied yet. Wants to verify output quality, speed, and loop smoothness in one click before bookmarking or using it.
3. **Mobile Power User (Personal Android APK)**
   Uses the X app heavily on Android and hates switching apps, copying links, stripping captions, and re-uploading files. Wants to tap Share inside X → PulseGIF → save to `Downloads` or send directly to a chat app.

### End-to-End Core Flow

```mermaid
flowchart TD
    A["Web: Paste link"] --> D["Parse & normalize X post ID"]
    B["Web: Tap 'Try example post'"] --> D
    C["Android: Share from X (ACTION_SEND)"] --> D
    D --> E{"Valid X link?"}
    E -- "No" --> ERR1["Friendly inline error"]
    E -- "Yes" --> F["Fetch post (fallback to quoted post if needed)"]
    F --> G{"Convertible GIF / short clip found?"}
    G -- "No / Restricted / Over limit" --> ERR2["Plain-language error + next step"]
    G -- "Yes (>1 item)" --> H["Show carousel/grid selector (1st selected)"]
    G -- "Yes (1 item)" --> I["Convert active preset (default: Original)"]
    H --> I
    I --> J["Live animated .gif preview + metadata"]
    J --> K{"User action"}
    K -- "Switch Original / Compact" --> I
    K -- "Save GIF" --> L["Web download OR Android Downloads (no prompt)"]
    K -- "Share GIF (Android)" --> M["Native share sheet with .gif file"]
    K -- "Raw MP4" --> N["Download/save original .mp4"]
```

### Journey 1: Web Visitor Pasting a Link
1. Visitor opens PulseGIF on desktop or mobile web.
2. Visitor pastes an X link (including messy links with tracking parameters or surrounding text) into the input box, or taps the **Paste** icon, and clicks **Get GIF** (or presses `Enter`).
3. Subtle progress copy appears immediately (`"Finding your post…"` → `"Creating your looping GIF…"`).
4. Within a few seconds, the live animated `.gif` preview renders alongside dimensions (e.g., `800 × 482`), file size (e.g., `2.1 MB`), source badge (`GIF` or `Video clip`), and author name + `@handle`.
5. *(Optional)* If the post has multiple GIFs/videos, the visitor picks another item from the selector.
6. *(Optional)* If the file feels large for Discord/Slack, the visitor switches from **`Original`** to **`Compact`**; the preview and file size update cleanly.
7. Visitor clicks **`Save GIF`**. The browser downloads the exact previewed `.gif` file immediately with subtle confirmation (`"GIF saved"`).
8. *(Optional)* Visitor clicks the subtle secondary **`Raw MP4`** link to grab the original video file instead.

### Journey 2: Web Visitor Clicking "Try example post"
1. Visitor arrives on PulseGIF with an empty input box and sees a clear secondary button: **`Try example post`**.
2. Clicking **`Try example post`** populates the field with `https://x.com/KW7MD8FEWT7lMXx/status/1773005814061511090` and automatically begins loading — no second click required.
3. The converted looping `.gif` preview appears with real dimensions, file size, source badge, and author attribution.
4. Visitor can toggle `Original` ↔ `Compact`, download via **`Save GIF`**, or paste their own link right over it.

### Journey 3: Mobile User Sharing Directly from X (Android Share Sheet)
1. User is scrolling the X app on Android and taps **Share** on a post → selects **PulseGIF**.
2. Android passes the shared text string (which may include caption text, hashtags, line breaks, and `?s=20&t=...` query params) into PulseGIF — works whether the app was closed (cold start) or already running (warm start).
3. PulseGIF automatically extracts the post link, fills the input, and starts loading immediately with zero extra taps.
4. The live animated `.gif` preview displays with author attribution, source type, dimensions, and file size.
5. User taps either:
   - **`Save GIF`** → saves directly to the phone's **`Downloads`** folder with **no storage permission prompt on Android 10+**, showing `"Saved to Downloads"`.
   - **`Share GIF`** → opens the Android share sheet with the actual `.gif` file attached, ready to send in WhatsApp, Messages, Discord, Slack, Telegram, etc.
6. *(Optional)* If the server address ever changes in the future, the user opens the discreet mobile-only settings icon, updates the server address, and keeps using the same installed APK.

---

## 3. Functional Requirements & Acceptance Criteria

Priority tags:
- **`[V1 Must]`** — Required for initial launch of the specified phase (Web for Phase 1; Android additions for Phase 2).
- **`[Nice-to-have]`** — Valuable polish; may ship in V1 if lightweight or follow right after launch.

### FR-01: X/Twitter Link Parsing & Normalization `[V1 Must]`
Support messy real-world links pasted by hand or forwarded by mobile share sheets.

**Accepted Input Formats**
- `x.com/<user>/status/<id>` (with `https://`, `http://`, `www.`, or no scheme)
- `twitter.com/<user>/status/<id>` (with `https://`, `http://`, `www.`, or no scheme)
- `mobile.twitter.com/<user>/status/<id>` (and `mobile.x.com` tolerated)
- `fxtwitter.com/<user>/status/<id>`
- `vxtwitter.com/<user>/status/<id>`
- `fixupx.com/<user>/status/<id>`
- `/i/web/status/<id>` paths on `x.com`, `twitter.com`, `mobile.twitter.com`, and the mirror domains above (e.g., `https://x.com/i/web/status/1773005814061511090`)
- Mobile share strings combining caption text, hashtags, emojis, newlines, and tracking query parameters (e.g., `Love this reaction 😂 https://x.com/user/status/1773005814061511090?s=20&t=AbCdEf123`)
- Trailing path segments such as `/video/1`, `/photo/1`, trailing `/`, or URL fragments (`#...`)
- Bare numeric tweet/post IDs (e.g., `1773005814061511090`), with leading/trailing whitespace trimmed

**Acceptance Criteria**
- [ ] All formats listed above resolve cleanly to the exact numeric post ID, stripping tracking parameters (`?s=...`, `?t=...`, etc.), fragments, and trailing media suffixes.
- [ ] Host matching rejects spoofed lookalike domains (e.g., `https://evil-x.com/user/status/123`, `https://notx.com/user/status/123`) and URLs that merely embed an X link inside another domain's query parameter (e.g., `https://example.com/?next=https://x.com/user/status/123`), while still extracting standalone valid X links embedded in plain-text mobile share captions.
- [ ] Leading/trailing spaces, tabs, and newlines are trimmed automatically.
- [ ] Input accepts bare numeric IDs composed strictly of digits (10–25 digits to avoid accidental short numbers like `"2025"` being mistaken for a post ID); shorter numeric strings show the invalid-link guidance.
- [ ] Pressing `Enter` inside the input field triggers conversion; clicking a clear (`×`) icon resets the input and restores the clean idle state (including hiding previous errors/previews).
- [ ] A **Paste** action button reads from the clipboard when supported by the browser/device; if clipboard access is denied on Web, show a brief inline tip (`"Press Ctrl+V (or Cmd+V) to paste your link"`).
- [ ] Submitting a different URL clears the prior result, metadata, and error state before rendering the new result.

---

### FR-02: Multi-GIF & Multi-Video Tweet Selector `[V1 Must]`
When a single X post contains more than one animated item (multiple GIFs and/or video clips), users can browse and choose which one to preview and save.

**Acceptance Criteria**
- [ ] Posts with exactly `1` convertible animated item do **not** show unnecessary carousel/grid clutter — they go straight to the preview card.
- [ ] Posts with `>1` convertible animated items display a clean carousel or compact thumbnail grid selector below or above the preview showing each item's thumbnail, position indicator (e.g., `1 of 3`), source badge (`GIF` or `Video clip`), and clip duration (for video clips, e.g., `0:06`).
- [ ] Item `1` is automatically selected and converted to a live `.gif` preview by default.
- [ ] Selecting any other item updates the live `.gif` preview, dimensions, file size, source badge, active preset output, `Save GIF`, `Share GIF`, and `Raw MP4` target to match the newly selected item.
- [ ] If a post mixes static photos with animated items, static photos are excluded from the selector and a subtle note reads: `"Static photos skipped — showing the animated clips from this post."`
- [ ] If one item in a multi-item post exceeds the duration limit while others are within the limit, show a disabled/warning badge on the oversized item (e.g., `"Too long"`) and automatically select the first valid item instead of failing the whole post.
- [ ] Keyboard arrow focus and tap targets (≥ 44 × 44 px) work smoothly on both desktop and touch screens.
- [ ] `[Nice-to-have]` Horizontal swipe gesture to switch items on mobile.
- [ ] `[Nice-to-have]` `"Save all"` ZIP download for multi-GIF posts (Web).

---

### FR-03: Quote-Tweet Media Fallback `[V1 Must]`
Users often paste a link to a commentary post quoting the actual GIF/video post.

**Acceptance Criteria**
- [ ] If the outer post has convertible animated media, display the outer post's media first (standard behavior).
- [ ] If the outer post has **no** GIF or video clip (text-only or photo-only) AND quotes another public post, automatically check the quoted post (one level deep).
- [ ] If the quoted post contains convertible animated media, load and convert it seamlessly, display a subtle contextual banner (e.g., `"Showing animated media from the quoted post"`), and attribute the displayed author name & `@handle` clearly to the quoted post's author.
- [ ] If the quoted post is deleted, protected, or inaccessible while the outer post has no media, display a helpful plain-language error explaining that the quoted post couldn't be opened.
- [ ] If neither the outer post nor the quoted post contains animated media, display the standard no-media error state (see Section 4).
- [ ] `[Nice-to-have]` When **both** the outer post and quoted post contain animated media, offer a subtle pill toggle (`"Outer post"` / `"Quoted post"`).

---

### FR-04: Quality Presets (`Original` vs `Compact`) `[V1 Must]`
Give users one simple, meaningful choice without overwhelming sliders or codec jargon.

| Preset | Default? | User-Facing Description | Product Behavior |
| --- | --- | --- | --- |
| **`Original`** | **Yes** | `"Sharpest look and smooth motion"` | Faithful aspect ratio, crisp color palette, and smooth frame cadence — capped sensibly (e.g., max long edge ~800px, balanced smooth timing) so conversions finish quickly and files play reliably in browsers and chat apps. |
| **`Compact`** | No | `"Smaller file for Discord, Slack, and texting"` | Same faithful aspect ratio with lighter dimensions and slightly gentler frame cadence tuned to minimize file size for chat upload limits (aiming for small shareable sizes, e.g., ≤ 8–10 MB when possible). |

**Acceptance Criteria**
- [ ] Presets appear as a clean two-option segmented control: **`Original`** (pre-selected) and **`Compact`**.
- [ ] Every output from either preset is a true, infinitely looping `.gif` with original aspect ratio preserved and zero watermarks.
- [ ] Switching presets refreshes the live animated `.gif` preview and updates the displayed dimensions and file size to reflect the newly active file.
- [ ] Rapidly toggling between `Original` and `Compact` never displays stale results — an earlier slower request must not overwrite the currently selected preset's preview or download file.
- [ ] Previously generated output for the active post/item + preset is cached temporarily in the current session so switching back (e.g., `Original` → `Compact` → `Original`) is instant without unnecessary waiting.
- [ ] If a source clip is already very small and `Compact` produces a similar or slightly smaller file, conversion succeeds normally with no error or warning.
- [ ] `[Nice-to-have]` When `Original` output exceeds 10 MB, display a gentle, dismissible nudge: `"Large file for some chat apps — try Compact for a smaller size."`

---

### FR-05: Live Animated `.gif` Preview & Metadata `[V1 Must]`
Users must see the real looping `.gif` — not a placeholder video — before and while saving.

**Acceptance Criteria**
- [ ] Preview renders the actual generated, infinitely looping `.gif` image file inline so users verify exact loop smoothness, colors, and sharpness before saving.
- [ ] Preview respects aspect ratio without clipping, letterboxing distortion, or overflow on narrow mobile screens (e.g., 360px wide) or wide desktop viewports.
- [ ] Loading state immediately communicates progress using plain language (e.g., `"Finding your post…"` → `"Creating your looping GIF…"`), with a subtle skeleton/spinner placeholder holding layout height to avoid jarring jumps.
- [ ] Metadata is always displayed clearly beside or immediately below the preview:
  - **Dimensions**: exact output pixel dimensions formatted with multiplication sign and spaces (e.g., `800 × 482`).
  - **File size**: exact size of the generated `.gif` — displayed in `KB` when under 1 MB (e.g., `842 KB`) and `MB` with one decimal place at or above 1 MB (e.g., `2.4 MB`).
  - **Source type**: clear badge displaying either **`GIF`** or **`Video clip`**. (For `Video clip`, optionally show a subtle muted note: `"Saved silently as a looping GIF"`.)
  - **Author attribution**: Display name and `@handle` (e.g., `Display Name` and `@handle`).
- [ ] Preview remains visible and animated *while* saving/downloading on both Web and Android (does not flash blank or vanish on click).
- [ ] Accessible `alt` text describes the preview cleanly (e.g., `"Animated GIF preview by @handle, 800 by 482 pixels"`).

---

### FR-06: Primary & Secondary Actions (`Save GIF`, `Share GIF`, `Raw MP4`) `[V1 Must]`

| Action | Emphasis | Web (Phase 1) | Android APK (Phase 2) |
| --- | --- | --- | --- |
| **`Save GIF`** | Primary button | Immediate browser download of `.gif` | Direct save to public `Downloads` folder (**no storage permission prompt on Android 10+**) |
| **`Share GIF`** | Co-primary / secondary prominent button | Hidden (or optional Copy GIF nice-to-have) | Opens native Android share sheet with actual `.gif` (`image/gif`) attached |
| **`Raw MP4`** | Subtle secondary text link | Downloads original `.mp4` file | Saves original `.mp4` file to `Downloads` |

**Acceptance Criteria**
- [ ] **`Save GIF`** saves the exact already-previewed `.gif` bytes without triggering a redundant second conversion when the preview is ready.
- [ ] Safe, readable filenames are used automatically:
  - Single item, `Original`: `pulsegif-<handle>-<postId>.gif`
  - Single item, `Compact`: `pulsegif-<handle>-<postId>-compact.gif`
  - Multi-item (item `N` of `>1`): `pulsegif-<handle>-<postId>-<N>.gif` (plus `-compact` if applicable)
  - Raw MP4: `pulsegif-<handle>-<postId>.mp4` (plus `-<N>` if multi-item)
- [ ] On Web, clicking `Save GIF` triggers an immediate browser download and shows subtle feedback (`"GIF saved"` / brief checkmark state for ~2–3 seconds) without navigating away.
- [ ] On Android 10+ (API 29+), tapping **`Save GIF`** writes directly to the device's `Downloads` folder (e.g., `Downloads/PulseGIF/` or `Downloads/`) with **zero runtime storage permission dialogs** and displays a clear confirmation (`"Saved to Downloads"`).
  - If saving fails (e.g., insufficient storage), display plain-language recovery copy (`"Couldn't save to Downloads. Free up a little space and try again, or use Share GIF."`).
  - Saved `.gif` files appear properly in the device's Files/Downloads app and gallery/photos picker.
- [ ] On Android, tapping **`Share GIF`** shares the actual `.gif` image file (`image/gif`) via the native Android share sheet — never a URL or `.mp4`. Works smoothly with common apps (Messages, WhatsApp, Discord, Slack, Telegram).
- [ ] **`Raw MP4`** is visually subordinate (subtle text link beneath or beside the primary button), never competing visually with `Save GIF`, and downloads/saves the original `.mp4` cleanly.
- [ ] Buttons prevent duplicate double-tap saves/downloads while an operation is actively in progress.
- [ ] `[Nice-to-have]` **`Copy GIF`** action on supported desktop browsers to paste directly into Slack/Discord/docs.

---

### FR-07: One-Click Verified Example Post `[V1 Must]`
Let new visitors experience PulseGIF instantly without hunting for an X link.

**Verified Example URL:** `https://x.com/KW7MD8FEWT7lMXx/status/1773005814061511090`

**Acceptance Criteria**
- [ ] A visible secondary action labeled **`Try example post`** appears on the initial empty/idle screen (below or adjacent to the input field).
- [ ] Tapping/clicking **`Try example post`** populates the input with `https://x.com/KW7MD8FEWT7lMXx/status/1773005814061511090` and immediately fetches, converts, and displays the live `.gif` preview without requiring a second click.
- [ ] All standard features (`Original` / `Compact` toggle, metadata, `Save GIF`, `Share GIF` on Android, `Raw MP4`) work identically on the example post.
- [ ] If the upstream post is temporarily unreachable, the standard friendly outage message appears (never a broken/empty screen or raw error).

---

### FR-08: Android Share Sheet Integration (Phase 2) `[V1 Must — Phase 2]`
Enable one-tap sharing directly from the X app into PulseGIF.

**Acceptance Criteria**
- [ ] PulseGIF registers to receive shared plain text (`ACTION_SEND`, MIME type `text/plain`) so it appears as **PulseGIF** in the Android Share Sheet inside X and mobile browsers.
- [ ] **Cold start**: Sharing from X while PulseGIF is fully closed launches PulseGIF, parses the URL out of the shared text (even with caption text, line breaks, and `?s=20&t=...`), fills the field, and automatically begins loading the preview.
- [ ] **Warm start**: Sharing a new post while PulseGIF is already open/backgrounded cleanly replaces the previous post/error/preview and immediately begins loading the newly shared post.
- [ ] **Non-X share text**: If a user accidentally shares plain text or a non-X link to PulseGIF, the app opens gracefully showing the invalid-link friendly message (never crashes or gets stuck loading).

---

### FR-09: Mobile-Only Server Address Setting (Phase 2) `[V1 Must — Phase 2]`
Keep the personal sideloadable `.apk` resilient if the public web address ever changes — without exposing internal settings to casual website visitors.

**Acceptance Criteria**
- [ ] The server address control is **completely absent on the Web app** (not shown, not hidden behind a visible menu).
- [ ] On the Android app, it sits behind a discreet, low-profile settings icon (e.g., gear icon in the header or subtle `"Connection"` link in the footer) so it does not clutter the main workflow.
- [ ] Displays the current active address clearly, an editable text field, **`Save`**, and **`Reset to default`** actions.
- [ ] Validation trims whitespace, removes trailing slashes, and requires a valid web address (`https://...`; `http://` may be accepted only for local testing addresses if desired). Malformed entries show plain-language feedback (`"Please enter a valid web address starting with https://."`).
- [ ] Changes persist on-device across app restarts and take effect immediately for the next post lookup.
- [ ] Plain-language copy only (e.g., title `"Server address"`, helper `"Only change this if PulseGIF moved to a new address."`, confirmation `"Address updated"`). Zero tech-stack terms.
- [ ] If a custom saved address fails to connect, the error state offers a quick **`Reset to default`** action so the user is never stranded.

---

### FR-10: Additional Nice-to-Have Enhancements `[Nice-to-have]`
- **Clipboard chip on focus/return**: When reopening PulseGIF with a valid X link on the clipboard, show a subtle `"Paste link from clipboard"` chip — never auto-fetch silently without user tap.
- **Keyboard shortcuts (Web)**: `Esc` clears input and preview; `←` / `→` navigates multi-item selectors.
- **Light & dark theme support**: Automatically follow system preference (`prefers-color-scheme`) with strong contrast and subtle polish.
- **Local-only recent items (Android)**: Optional on-device list of the last few saved links (strictly local, zero server storage, clearable with one tap).

---

## 4. Edge Cases & Error States

Every error state must:
- Keep the user's pasted input intact so they can inspect or edit it.
- Offer one clear next step (retry, clear, try example post, or pick `Compact`).
- Use calm, plain-language copy with **zero technical jargon** or HTTP status codes.

| Scenario | Trigger / Condition | User-Facing Headline | User-Facing Message | Action / Recovery CTA |
| --- | --- | --- | --- | --- |
| **Empty input** | User clicks `Get GIF` with blank or whitespace-only field | *(inline field helper)* | `"Paste an X post link to get started."` | Focus input + show **`Try example post`** |
| **Invalid / non-X URL** | Wrong domain, spoofed host, random text, malformed ID, or short digits | `"That doesn't look like an X post link"` | `"Copy a link from an X post (like x.com/…/status/…) and paste it here. You can also paste just the post ID."` | **`Clear`** · **`Try example post`** |
| **Private, protected, or deleted post** | Post removed, account protected/suspended, or restricted so it cannot be viewed publicly | `"We couldn't open that post"` | `"It may have been deleted, set to private, or restricted on X. PulseGIF only works with public posts."` | **`Try another link`** |
| **Text-only or photo-only post** | Neither outer post nor quoted post has a GIF or video clip | `"No GIF or video found"` | `"This post only contains text or still photos. Paste a post with a GIF or short video clip instead."` | **`Try example post`** |
| **Quoted post inaccessible** | Outer post has no media, and its quoted post is deleted/private | `"We couldn't reach the quoted post"` | `"This post doesn't have a GIF of its own, and the quoted post may be deleted or private."` | **`Try another link`** |
| **GIF too long (> 20s)** | Selected X GIF duration exceeds **20 seconds** | `"This GIF is a bit too long"` | `"PulseGIF converts GIFs up to 20 seconds so files stay quick and easy to share."` | **`Raw MP4`** link (if available) · **`Try another link`** |
| **Video clip too long (> 15s)** | Selected video clip duration exceeds **15 seconds** | `"This video clip is over 15 seconds"` | `"To keep GIFs crisp and shareable, video clips are limited to 15 seconds. You can still grab the original video below."` | **`Raw MP4`** link (if available) · **`Try another link`** |
| **File too large to process** | Source media or generated GIF exceeds safe processing size cap even after optimization | `"This clip is too large to convert"` | `"Its resolution or file size is higher than we can convert smoothly right now. You can still download the original video below."` | **`Raw MP4`** link · **`Try another link`** |
| **Network / upstream temporary outage** | User offline, X temporarily unreachable, or conversion timed out | `"Couldn't reach this post right now"` | `"There may be a temporary connection hiccup. Please check your connection and try again in a moment."` | **`Try again`** |
| **Rate limit / busy server** | User sent too many requests in a short window or service is momentarily busy | `"Things are busy right now"` | `"Please wait a few seconds and try again. Everything stays free — we just pace requests so it stays fast for everyone."` | **`Try again`** (brief cooldown) |
| **Mixed photos + animation** *(non-blocking info)* | Post contains both still photos and GIF(s)/video(s) | *(subtle muted note)* | `"Still photos were skipped — showing the animated media from this post."` | *(None needed)* |
| **One item too long in multi-media post** *(non-blocking)* | Post has ≥ 2 animated items and one exceeds 20s/15s | *(badge on item)* | `"Too long"` (on disabled tile); `"Only clips within our length limit can be turned into GIFs."` | Auto-select first valid item |
| **Android `Save GIF` fails** | Disk full or Downloads directory unavailable | `"Couldn't save to Downloads"` | `"Check that you have enough free space and try again — or share the GIF directly instead."` | **`Try again`** · **`Share GIF`** |
| **Custom server unreachable** *(Android only)* | Mobile user configured a custom server address that fails to respond | `"Couldn't connect to that address"` | `"Your custom server address didn't respond. Double-check the address or switch back to the default."` | **`Reset to default`** · **`Settings`** |

### Additional Behavioral Edge Cases
- **Stale async responses**: If a user pastes Post B (or switches `Original` → `Compact`) before Post A finishes converting, Post A's response must be discarded silently so the UI never displays mismatched preview/metadata.
- **Duplicate taps**: Disable `Get GIF` while actively fetching the exact same URL (or deduplicate in-flight requests); keep `Clear` responsive so users can always cancel/reset.
- **Broken clipboard access (Web)**: Never throw an uncaught error when browser denies clipboard read; show `"Press Ctrl+V (or Cmd+V) to paste your link."`
- **Reduced motion preference**: Do not replace the preview with a static frame by default — users came specifically to inspect the looping GIF. Keep surrounding UI transitions (spinners, fades, drawers) calm and respectful of reduced-motion settings.
- **Responsive layout boundaries**: Test narrow phones (~360px wide), tablets, and wide desktop screens — buttons stay reachable, filenames/handles truncate gracefully with ellipsis, and metadata wraps cleanly without horizontal page scroll.

---

## 5. Non-Goals for V1

To keep PulseGIF fast, focused, and easy to maintain, the following are **explicitly out of scope for V1**:
1. **No accounts, login, or signup** — zero passwords, OAuth prompts, or saved user profiles.
2. **No profile timeline scraping or bulk downloading** — single post links only (including all media inside that single post and its quote-tweet fallback).
3. **No server-side gallery, feed, or history storage** — PulseGIF does not publish, index, or permanently store converted GIFs or submitted links.
4. **No watermarks or branding overlays** — never add logos, corner text, or end frames to any downloaded GIF or MP4.
5. **No editing suite** — no trimming sliders, cropping, text/meme captions, stickers, filters, or speed controls in V1.
6. **No direct posting to social apps** — sharing uses the user's device share sheet on Android or local download on Web.
7. **No Play Store publishing** — Phase 2 is distributed privately as a personal sideloadable Android `.apk`.
8. **No ads, paywalls, or tiered plans** — free and clean for every visitor.
9. **No other social platforms** — X/Twitter only (no TikTok, Instagram, Reddit, Threads, or YouTube).
10. **No native iOS app in V1/Phase 2** — iOS visitors use the mobile-friendly Web app.

---

## 6. UX Copy Rules

### Tone & Voice
- **Direct, calm, and helpful** — sound like a sharp little utility you bookmark and recommend to friends.
- **Plain human language** — describe *what the user gets* (a looping GIF, smaller file for chats, saved to Downloads), never *how the software builds it*.
- **Honest and brief** — short sentences, active verbs (`Paste`, `Get GIF`, `Save GIF`, `Share GIF`, `Try example post`), zero exclamation-mark clutter or hype.

### Strictly Banned Terms in User-Facing Copy
Never allow any of the following terms in UI labels, buttons, placeholders, tooltips, progress text, error messages, help text, footers, HTML titles/meta descriptions, or Android UI strings:

- **Platform / stack names (strictly prohibited):**
  - `Flutter`
  - `Cloud Run`
  - `FFmpeg`
  - `Node.js`
  - `Google Cloud`
- **Engineering / implementation jargon (also prohibited):**
  - `API`, `endpoint`, `backend`, `serverless`, `container`, `pipeline`, `transcode`, `codec`, `palettegen`, `regex`, `JSON`, `CORS`, `HTTP 404` / `429` / `500` / `503`, `timeout exception`, `MediaStore`, `scoped storage`, `ACTION_SEND`, `intent`, `H.264`, `GIF89a`.

### Preferred Vocabulary

| Use this (User-Facing) | Avoid this |
| --- | --- |
| `X post` / `post link` | `tweet object`, `status endpoint`, `API resource` |
| `Looping GIF` / `true GIF` | `transcoded GIF89a`, `re-encoded asset` |
| `Video clip` | `MP4 stream`, `H.264 video track` |
| `Creating your looping GIF…` | `Running conversion pipeline…`, `Transcoding…` |
| `Original` / `Compact` | `High bitrate` / `Compressed palette` |
| `Saved to Downloads` | `Written to external storage / MediaStore` |
| `Server address` *(mobile-only setting)* | `Backend API base URL override` |
| `Things are busy right now` | `Rate limit exceeded (HTTP 429)` |

### Ready-to-Use Core Microcopy Deck

| Surface | Copy |
| --- | --- |
| **App tagline / Hero** | `Turn any X GIF into a real looping GIF.` |
| **Subheadline** | `Paste an X post link to preview and save a true GIF — free, watermark-free, no account needed.` |
| **Input placeholder** | `Paste an X or Twitter post link…` |
| **Primary submit button** | `Get GIF` |
| **Example button** | `Try example post` |
| **Paste helper button** | `Paste` |
| **Loading step 1** | `Finding your post…` |
| **Loading step 2** | `Creating your looping GIF…` |
| **Preset 1 (`Original`)** | `Original` — `Sharpest look and smooth motion` |
| **Preset 2 (`Compact`)** | `Compact` — `Smaller file for Discord, Slack, and texting` |
| **Source badges** | `GIF` · `Video clip` |
| **Quote-tweet note** | `Showing animated media from the quoted post.` |
| **Primary download CTA** | `Save GIF` (confirmed: `GIF saved` on Web · `Saved to Downloads` on Android) |
| **Android share CTA** | `Share GIF` |
| **Secondary link** | `Raw MP4` |
| **Footer privacy line** | `Free · No signup · No watermarks · Nothing stored` |
| **Mobile-only setting title** | `Server address` |
| **Mobile-only setting note** | `Only change this if PulseGIF moved to a new address.` |
| **Mobile-only reset button** | `Reset to default` |

---

## 7. Non-Functional Requirements & Release Checklist

### Key Product Quality Bars
- **Perceived Speed**: Input response and progress state appear instantaneously (< 100 ms); typical GIF previews render within a few seconds on a standard connection.
- **Privacy & Ephemerality**: No user accounts, cookies, or tracking banners required. Temporary conversion artifacts are cleared automatically after delivery.
- **Compatibility**:
  - **Web**: Latest two major versions of Chrome, Safari (desktop & iOS), Firefox, and Edge.
  - **Android (Phase 2)**: Android 10+ saves directly to `Downloads` with zero storage permission prompts; generated `.gif` loops properly in Android Gallery/Photos, Messages, WhatsApp, Discord, and Slack.
- **Accessibility**: Minimum 44 × 44 px tap targets, legible text contrast (WCAG AA), visible keyboard focus states, descriptive `aria-label` / semantics on icon buttons, and informative `alt` text on the animated preview.

### Pre-Launch Acceptance Checklist
- [ ] **Example post**: `https://x.com/KW7MD8FEWT7lMXx/status/1773005814061511090` loads in one click via **`Try example post`**, renders live looping `.gif` preview with exact dimensions, file size, source badge, and author attribution.
- [ ] **URL matrix**: Verified parsing for `x.com`, `twitter.com`, `mobile.twitter.com`, `fxtwitter.com`, `vxtwitter.com`, `fixupx.com`, `/i/web/status/...`, mobile share caption strings with `?s=20&t=...`, trailing `/video/1`, and bare numeric IDs; rejected spoofed hosts.
- [ ] **Multi-media & quote tweets**: Verified >1 animated item selector updates preview/actions correctly; verified photo-only outer post falls back to quoted post GIF/video.
- [ ] **Presets & looping**: Both `Original` (default) and `Compact` output true infinitely looping `.gif` files with preserved aspect ratio, zero watermarks, accurate live preview, and updated size/dimensions; rapid preset toggling never races.
- [ ] **Actions**: Web `Save GIF` downloads exact previewed `.gif`; `Raw MP4` downloads original `.mp4` as a subtle secondary link.
- [ ] **Android APK (Phase 2)**: Share Sheet (`ACTION_SEND`) works on cold start and warm start; `Save GIF` writes to `Downloads` with **no storage permission prompt** on Android 10+; `Share GIF` attaches actual `.gif` (`image/gif`); mobile-only `Server address` setting works, persists, resets cleanly, and does **not** appear on Web.
- [ ] **Error copy & edge cases**: Triggered and visually verified empty input, invalid URL, deleted/private post, text/photo-only post, >20s GIF, >15s video clip, network outage, and busy/rate-limit states.
- [ ] **Copy audit**: Automated/manual string check confirms zero occurrences of `Flutter`, `Cloud Run`, `FFmpeg`, `Node.js`, `Google Cloud`, or technical jargon anywhere in user-facing UI, errors, metadata, or tooltips.

### Lightweight Success Metrics (Privacy-Friendly, No PII)
- Conversion success rate on valid public posts with convertible media (target: > 95%).
- Median time from submit/share to live animated `.gif` preview.
- Preset split (`Original` vs `Compact`) to validate whether default sizing hits the sweet spot.
- Download completion rate (`Save GIF` / `Share GIF` vs `Raw MP4`).
- Zero unexpected storage permission prompts on Android 10+ devices.
