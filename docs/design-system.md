# PulseGIF — Shared Web & Android Design System

> **System Name:** *Contact Sheet*  
> **Platforms:** Responsive Web (desktop & mobile) + Android APK (with Share Sheet workflow)  
> **Version:** 1.0  
> **Primary Theme:** Light (*Studio Ice-Paper + Cobalt Blue*) · **Adaptive Theme:** Dark (*Midnight Slate + Cerulean Blue*)

---

## 1. Design Principles & Aesthetic Direction

### Aesthetic Direction: *Contact Sheet*
PulseGIF is styled like a **precision studio tool** — crisp ice-paper neutrals, high-contrast midnight ink, sharp 1 px physical hairlines, and a single crisp **Cobalt Blue** / **Cerulean Blue** accent (`#0B57D0` light / `#58A6FF` dark, `210°–220°` HSL) reserved exclusively for primary actions and active state indicators. It feels fast, dependable, and tactile rather than glossy or promotional.

On dark mode, the surface shifts to a deep **midnight slate** (`213°` neutral hue) for crisp low-light contrast and OLED readability.

### Core Principles
1. **One Job, Immediately Ready** — The URL input bar sits above the fold with zero login walls, marketing hero clutter, or navigation bloat. A user should understand and complete the task in under five seconds.
2. **Physical Craft Over Digital Noise** — Hierarchy is established with contrast, typographic scale, spacing, and 1 px hairline rules — never glowing borders, ambient particle canvases, or layered card stacks.
3. **Truthful Feedback, Zero Anxiety** — Replace vague spinners with a calm 3-step stage rail (`Finding post` → `Converting to GIF` → `Ready`) and plain-language recovery alerts when a link fails.
4. **Media Is the Hero** — Once converted, the looping GIF sits centered inside a quiet neutral matte stage with zero overlays obstructing the animation. Technical metadata sits neatly beneath it in monospace tabular figures.
5. **Cross-Platform Restraint** — Web and Android share the exact same color, typography, radius, and component language. Platform differences appear only where functionally native (keyboard hints & hover states on Web; Share Sheet handoff, native `Share GIF`, and server settings icon on Android).

### Motion Philosophy: *Shutter & Detent*
Every animation behaves like a damped camera shutter or mechanical toggle — crisp, decisive, and purposeful.

- **No ambient idle motion:** Nothing pulses, floats, breathes, or shimmers when waiting for input.
- **Tactile state confirmation:** Press detents, thumb slides, and stage advances confirm user action in `120–240 ms`.
- **Single continuous progress indicator:** Only the active conversion hairline inside the stage rail animates during work.
- **Reduced motion honored:** When `prefers-reduced-motion: reduce` (Web) or `MediaQuery.disableAnimationsOf(context)` (Android) is active, translate/scale transitions collapse to instant state swaps or `80 ms` opacity fades, and the stage hairline renders as a static solid segment.

| Interaction | Duration | Curve / Spring | Effect |
| --- | --- | --- | --- |
| Button hover / border tint | `150 ms` | `easeOut` | Fill/border color shift only |
| Primary button press detent | `100 ms` | `Cubic(0.2, 0.0, 0.0, 1.0)` | Scale `0.985` + pressed fill |
| Segmented toggle thumb slide | `180 ms` | `Cubic(0.2, 0.0, 0.0, 1.0)` | Horizontal thumb slide + subtle color fade |
| Input focus border transition | `120 ms` | `easeOut` | `borderHairline` → `inkPrimary` |
| Paste / Save button confirm | `1200 ms` / `1800 ms` | Instant swap → `150 ms` fade back | Label/icon temporarily switches to check + `Pasted` / `Saved` |
| Stage rail indeterminate sweep | `1600 ms` loop | `Cubic(0.4, 0.0, 0.2, 1.0)` | Calm 2 px vermilion hairline travel along active connector |
| Result card reveal | `240 ms` | `Cubic(0.2, 0.0, 0.0, 1.0)` | Opacity `0 → 1` + vertical translate `8 px → 0` |
| Inline alert expand/dismiss | `180 ms` | `Cubic(0.2, 0.0, 0.0, 1.0)` | Height + opacity transition |
| Thumbnail strip selection | `140 ms` | `easeOut` | Border highlight + stage crossfade (`160 ms`) |

**Android Haptics:**
- `HapticFeedback.lightImpact()` on `Paste` tap and quality segment toggle.
- `HapticFeedback.selectionClick()` on multi-item thumbnail tap.
- `HapticFeedback.mediumImpact()` on conversion reaching `Ready` and on `Save GIF` completion.

---

### Strict Design Laws & Banned Patterns

These rules are non-negotiable across tokens, layouts, assets, and copy:

| Rule | Enforced Requirement |
| --- | --- |
| **No purple / violet accents** | Hue band `245°–325°` is strictly prohibited in all light/dark tokens, tints, borders, and illustrations. |
| **No gradient text fills** | Headlines and keywords render in solid `inkPrimary` only. No CSS `background-clip: text` or `ShaderMask` gradients. |
| **No eyebrow pill badge above `<h1>`** | Never place a biscuit/pill badge, chip, or pulsing status dot above the main headline. |
| **No grid or particle backgrounds** | Page canvas is a flat solid warm tone. The only patterned surface allowed is the isolated neutral micro-checkerboard inside the Media Stage well for transparent GIFs. |
| **No glowing colored borders** | Zero colored `box-shadow` halos, neon outlines, or blurred colored focus rings. Focus uses crisp solid `inkPrimary` borders/offsets. |
| **No icon-stuffed bento boxes** | Never build rounded-tile marketing grids packed with boxed icons. |
| **Max 2 levels of card nesting** | Outer surface card = **Level 1**. Inset media stage or inline child element = **Level 2**. Never nest a bordered card inside a Level 2 container. |
| **No dashboard chrome** | Single centered utility column only. No sidebars, stat tiles, KPIs, or charts. |
| **No tech-stack callouts in UI copy** | User-facing strings, footer notes, FAQ, tooltips, and error messages must **never** mention Flutter, Cloud Run, FFmpeg, Node.js, Google Cloud, REST, API, WASM, or codec internals. |

---

## 2. Color Palette Tokens

All hues stay strictly outside the banned `245°–325°` band:
- **Studio Ice-Paper & Midnight Slate Neutrals:** `210°–220°`
- **Cobalt / Cerulean Blue Brand Accent:** `212°–217°` (`#0B57D0` light / `#58A6FF` dark)
- **Darkroom Sage (Success):** `142°–153°`
- **Amber Ochre (Warning):** `34°–37°`
- **Crimson Oxide (Error):** `349°–356°`
- **Muted Slate (Info):** `201°–204°`

### 2.1 Light Mode — *Proof Paper* (Primary)

| Token | Role | Hex | HSL | Notes |
| --- | --- | --- | --- | --- |
| `canvas` | App / page background | `#F7F4EE` | `hsl(40, 36%, 95%)` | Warm alabaster paper; flat, no texture |
| `surface` | Level 1 cards, input container, top sheet | `#FFFDFA` | `hsl(36, 100%, 99%)` | Crisp warm white |
| `surfaceRaised` | Level 2 active toggle thumb, menus, tooltips | `#FFFFFF` | `hsl(0, 0%, 100%)` | Pure white lift over `surfaceSunken` |
| `surfaceSunken` | Media stage matte, segmented track, neutral chips | `#EFEBE2` | `hsl(42, 29%, 91%)` | Recessed proof well |
| `surfaceChecker` | Media stage alpha checkerboard alternate cell | `#E6E1D6` | `hsl(41, 24%, 87%)` | 8×8 px pattern, Media Stage only |
| `borderHairline` | Structural 1 px card edges & horizontal dividers | `#DDD7CB` | `hsl(40, 21%, 83%)` | Decorative separation |
| `borderSubtleHover` | Card / secondary row hover border | `#C4BCAC` | `hsl(40, 17%, 72%)` | Subtle tactile feedback |
| `borderStrong` | Essential interactive control outlines | `#867D6E` | `hsl(37, 10%, 48%)` | Meets WCAG 1.4.11 (`≥ 3:1`) |
| `inkPrimary` | Headlines, body copy, primary labels, active focus | `#1A1714` | `hsl(30, 13%, 9%)` | Warm carbon ink |
| `inkSecondary` | Subtitle, metadata values, body descriptions | `#524B42` | `hsl(34, 11%, 29%)` | Balanced reading tone |
| `inkMuted` | Helper hints, placeholders, step numbers, captions | `#6B6257` | `hsl(33, 10%, 38%)` | Accessible muted text (`≥ 5:1`) |
| `inkInverse` | Label text on `accentPrimary` solid fills | `#FFFDFA` | `hsl(36, 100%, 99%)` | Crisp label on vermilion |
| `accentPrimary` | Primary CTA fills (`Get GIF`, `Save GIF`), active mark | `#C83E1D` | `hsl(12, 75%, 45%)` | Signal Vermilion tuned for white ink AA |
| `accentHover` | Primary CTA hover fill (Web) | `#AE3417` | `hsl(12, 77%, 39%)` | Deeper press ink |
| `accentPressed` | Primary CTA active / pressed fill | `#942B12` | `hsl(12, 78%, 33%)` | Tactile detent |
| `accentTint` | Active selection highlight, Android share hint bg | `#FAECE8` | `hsl(13, 64%, 95%)` | Subtle warm blush |
| `accentBorder` | Subtle border on vermilion-tinted notices | `#E3B6AA` | `hsl(13, 50%, 78%)` | Flat, never glowing |
| `accentText` | Inline links (`Try example post`, `Convert another` active) | `#A63014` | `hsl(12, 78%, 36%)` | Darker vermilion for text AA |
| `success` | Completed stage dot, checkmark icon | `#1F6E4A` | `hsl(153, 56%, 28%)` | Darkroom Sage |
| `successText` | Success banner / status copy | `#195C3D` | `hsl(152, 57%, 23%)` | High-contrast pine ink |
| `successTint` | Success notice surface | `#E8F3EC` | `hsl(142, 31%, 93%)` | Soft matte tint |
| `successBorder` | Success notice 1 px hairline | `#B3D6C2` | `hsl(146, 30%, 77%)` | Hairline border |
| `warning` | Soft warning icon (e.g., large file hint) | `#945808` | `hsl(34, 90%, 31%)` | Amber Ochre |
| `warningText` | Warning banner copy | `#7C4906` | `hsl(34, 91%, 25%)` | High-contrast ochre ink |
| `warningTint` | Warning banner surface | `#FCF2E3` | `hsl(36, 81%, 94%)` | Warm amber tint |
| `warningBorder` | Warning banner 1 px hairline | `#E6C99E` | `hsl(36, 59%, 76%)` | Hairline border |
| `error` | Inline error icon & invalid URL border | `#A62639` | `hsl(351, 63%, 40%)` | Crimson Oxide (distinct from `12°` accent) |
| `errorText` | Error headline & recovery text | `#8D1E2F` | `hsl(351, 65%, 34%)` | High-contrast oxblood ink |
| `errorTint` | Error banner surface | `#FBEBEC` | `hsl(356, 67%, 95%)` | Warm rose-oxide tint |
| `errorBorder` | Error banner 1 px hairline | `#E4B7BC` | `hsl(353, 45%, 81%)` | Hairline border |
| `info` | Neutral notice icon | `#3F4D56` | `hsl(203, 15%, 29%)` | Warm muted slate |
| `infoText` | Neutral notice text | `#344048` | `hsl(204, 16%, 24%)` | High-contrast slate ink |
| `infoTint` | Neutral notice surface (e.g., `Shared from X`) | `#EDF0F2` | `hsl(204, 16%, 94%)` | Quiet neutral wash |
| `infoBorder` | Neutral notice 1 px hairline | `#C5CDD2` | `hsl(203, 13%, 80%)` | Hairline border |

### 2.2 Dark Mode — *Darkroom Slate-Ink* (Adaptive)

| Token | Role | Hex | HSL | Notes |
| --- | --- | --- | --- | --- |
| `canvas` | App / page background | `#141210` | `hsl(30, 11%, 7%)` | Warm graphite-ink (zero blue/purple cast) |
| `surface` | Level 1 cards, input container, bottom sheet | `#1D1A17` | `hsl(30, 12%, 10%)` | Stepped elevation (no shadow needed) |
| `surfaceRaised` | Level 2 active toggle thumb, menus, tooltips | `#26221E` | `hsl(30, 12%, 13%)` | Crisp raised surface |
| `surfaceSunken` | Media stage matte, segmented track, neutral chips | `#0F0D0B` | `hsl(30, 15%, 5%)` | Recessed darkroom matte |
| `surfaceChecker` | Media stage alpha checkerboard alternate cell | `#191613` | `hsl(30, 14%, 9%)` | Low-glare 8×8 px pattern |
| `borderHairline` | Structural 1 px card edges & horizontal dividers | `#312C27` | `hsl(30, 11%, 17%)` | Replaces drop shadows |
| `borderSubtleHover` | Card / secondary row hover border | `#474038` | `hsl(32, 12%, 25%)` | Subtle tactile step |
| `borderStrong` | Essential interactive control outlines | `#786F62` | `hsl(35, 10%, 43%)` | Meets WCAG 1.4.11 (`≥ 3:1` even on `surfaceRaised`) |
| `inkPrimary` | Headlines, body copy, primary labels, active focus | `#F4EFE6` | `hsl(39, 39%, 93%)` | Warm bone ink (less harsh than `#FFFFFF`) |
| `inkSecondary` | Subtitle, metadata values, body descriptions | `#C4BBB0` | `hsl(33, 14%, 73%)` | Comfortable long-read contrast |
| `inkMuted` | Helper hints, placeholders, step numbers, captions | `#9C9285` | `hsl(34, 10%, 57%)` | Accessible muted text (`≥ 5:1`) |
| `inkInverse` | Label text on dark-mode `accentPrimary` fills | `#141210` | `hsl(30, 11%, 7%)` | Dark ink over warm vermilion key |
| `accentPrimary` | Primary CTA fills (`Get GIF`, `Save GIF`), active mark | `#E85A34` | `hsl(13, 80%, 56%)` | Tactile warm vermilion (no neon glow) |
| `accentHover` | Primary CTA hover fill (Web) | `#F0704D` | `hsl(13, 84%, 62%)` | Brighter tactile key highlight |
| `accentPressed` | Primary CTA active / pressed fill | `#D9522C` | `hsl(13, 69%, 51%)` | Retains WCAG AA with `inkInverse` |
| `accentTint` | Active selection highlight, Android share hint bg | `#2D1A14` | `hsl(14, 38%, 13%)` | Deep muted terracotta wash |
| `accentBorder` | Subtle border on vermilion-tinted notices | `#6B3323` | `hsl(13, 51%, 28%)` | Flat 1 px rule |
| `accentText` | Inline links on dark canvas/surface | `#F58A6C` | `hsl(13, 87%, 69%)` | Warm legible coral link |
| `success` | Completed stage dot, checkmark icon | `#6AC496` | `hsl(149, 43%, 59%)` | Lifted sage |
| `successText` | Success banner / status copy | `#78CFA2` | `hsl(149, 48%, 64%)` | High-contrast sage |
| `successTint` | Success notice surface | `#14261D` | `hsl(150, 31%, 11%)` | Dark pine tint |
| `successBorder` | Success notice 1 px hairline | `#2A523D` | `hsl(148, 32%, 24%)` | Hairline border |
| `warning` | Soft warning icon | `#E6AF55` | `hsl(37, 74%, 62%)` | Warm amber |
| `warningText` | Warning banner copy | `#EDBA66` | `hsl(37, 79%, 66%)` | High-contrast amber |
| `warningTint` | Warning banner surface | `#291F11` | `hsl(35, 41%, 11%)` | Dark ochre tint |
| `warningBorder` | Warning banner 1 px hairline | `#5A4420` | `hsl(37, 48%, 24%)` | Hairline border |
| `error` | Inline error icon & invalid URL border | `#F07F8E` | `hsl(352, 79%, 72%)` | Softened oxblood-rose |
| `errorText` | Error headline & recovery text | `#F593A0` | `hsl(352, 83%, 77%)` | High-contrast error copy |
| `errorTint` | Error banner surface | `#2C161A` | `hsl(349, 33%, 13%)` | Deep oxblood tint |
| `errorBorder` | Error banner 1 px hairline | `#662E37` | `hsl(350, 38%, 29%)` | Hairline border |
| `info` | Neutral notice icon | `#B3BFC6` | `hsl(202, 14%, 74%)` | Quiet silver-slate |
| `infoText` | Neutral notice text | `#C2CDD3` | `hsl(201, 16%, 79%)` | High-contrast slate |
| `infoTint` | Neutral notice surface | `#1B2125` | `hsl(204, 16%, 13%)` | Muted slate wash |
| `infoBorder` | Neutral notice 1 px hairline | `#3A454C` | `hsl(203, 13%, 26%)` | Hairline border |

### 2.3 Verified WCAG 2.1 Contrast Ratios

All body/label pairs pass **WCAG AA (`≥ 4.5:1`)** and all essential interactive UI borders/icons pass **WCAG 1.4.11 (`≥ 3.0:1`)**:

| Foreground / Background Pair | Light Mode | Dark Mode | Target |
| --- | --- | --- | --- |
| `inkPrimary` on `canvas` | `16.26:1` | `16.32:1` | ≥ 4.5:1 (AAA) |
| `inkPrimary` on `surface` | `17.58:1` | `15.12:1` | ≥ 4.5:1 (AAA) |
| `inkSecondary` on `canvas` | `7.83:1` | `9.86:1` | ≥ 4.5:1 (AAA) |
| `inkSecondary` on `surface` | `8.46:1` | `9.14:1` | ≥ 4.5:1 (AAA) |
| `inkMuted` on `canvas` | `5.45:1` | `6.11:1` | ≥ 4.5:1 (AA) |
| `inkMuted` on `surface` | `5.89:1` | `5.66:1` | ≥ 4.5:1 (AA) |
| `inkMuted` on `surfaceSunken` (Light) / `surfaceRaised` (Dark) | `5.03:1` | `5.16:1` | ≥ 4.5:1 (AA) |
| `inkInverse` on `accentPrimary` | `4.97:1` | `5.29:1` | ≥ 4.5:1 (AA) |
| `inkInverse` on `accentHover` | `6.26:1` | `6.34:1` | ≥ 4.5:1 (AA) |
| `inkInverse` on `accentPressed` | `7.91:1` | `4.62:1` | ≥ 4.5:1 (AA) |
| `accentText` on `canvas` | `6.26:1` | `7.77:1` | ≥ 4.5:1 (AA) |
| `accentText` on `surface` | `6.77:1` | `7.20:1` | ≥ 4.5:1 (AA) |
| `accentText` on `accentTint` | `5.97:1` | `6.88:1` | ≥ 4.5:1 (AA) |
| `accentPrimary` on `surface` (UI icon/border) | `4.97:1` | `4.90:1` | ≥ 3.0:1 (AA UI) |
| `borderStrong` on `surface` (UI outline) | `4.00:1` | `3.50:1` | ≥ 3.0:1 (AA UI) |
| `borderStrong` on `canvas` (UI outline) | `3.70:1` | `3.78:1` | ≥ 3.0:1 (AA UI) |
| `borderStrong` on `surfaceSunken` (Light) / `surfaceRaised` (Dark) | `3.41:1` | `3.19:1` | ≥ 3.0:1 (AA UI) |
| `successText` on `successTint` | `6.99:1` | `8.49:1` | ≥ 4.5:1 (AA) |
| `warningText` on `warningTint` | `6.74:1` | `9.10:1` | ≥ 4.5:1 (AA) |
| `errorText` on `errorTint` | `7.71:1` | `7.73:1` | ≥ 4.5:1 (AA) |
| `infoText` on `infoTint` | `9.30:1` | `10.05:1` | ≥ 4.5:1 (AA) |

> **Disabled State Rule:** Disabled controls reduce label/fill opacity (or shift to `surfaceSunken` bg + `inkMuted` text on non-primary actions). For primary busy state (`Getting GIF…`), keep `accentPrimary` fill at `0.78` opacity or switch to neutral `surfaceSunken` + `inkSecondary` text so contrast stays crisp while clearly signaling non-interactivity.

---

## 3. Typography System

### Google Fonts Pairing
An editorial-utility pairing that feels like a precision media tool — crisp geometric headlines, effortless readable UI controls, and tabular monospace technical specs:

- **Display & Brand Wordmark:** **`Space Grotesk`** (weights `600`, `700`) — tight, confident ink silhouette for `<h1>`, wordmark, and section headers.
- **UI & Body:** **`DM Sans`** (weights `400`, `500`, `600`) — warm optical balance across buttons, inputs, alerts, `@handle` labels, and FAQ copy.
- **Technical Metadata:** **`JetBrains Mono`** (weights `400`, `500`) — strictly for dimensions (`720×406`), file size (`3.4 MB`), duration (`3.2 s`), step indices (`01`, `02`, `03`), thumbnail counters (`1 / 4`), keyboard hints (`⌘V`), and post IDs. Always enable `FontFeature.tabularFigures()`.

*(Minimal bundle option: if restricting to two font families to shrink first load, `Space Grotesk` may be replaced by `DM Sans` Bold with identical tight tracking, keeping `JetBrains Mono` for metadata.)*

### Type Scale

| Token | Font Family | Desktop Size (`≥ 600 px`) | Mobile Size (`< 600 px`) | Weight | Line Height | Letter Spacing | Usage |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `displayHero` | `Space Grotesk` | `40 px` | `31 px` | `700` | `1.08` | `-0.03em` (`-1.2 px` / `-0.9 px`) | Single hero `<h1>` (solid `inkPrimary` — never gradient) |
| `brandWordmark` | `Space Grotesk` | `18 px` | `17 px` | `700` | `1.10` | `-0.03em` (`-0.5 px`) | Top bar `PulseGIF` wordmark |
| `titleSection` | `Space Grotesk` | `18 px` | `17 px` | `600` | `1.25` | `-0.02em` (`-0.35 px`) | Sheet titles, FAQ/settings headers |
| `bodyLead` | `DM Sans` | `16 px` | `15 px` | `400` | `1.50` | `-0.005em` | 1-line hero subtitle |
| `body` | `DM Sans` | `15 px` | `15 px` | `400` | `1.50` | `0` | Alert copy, FAQ answers, footer body |
| `inputText` | `DM Sans` | `15 px` | `15 px` | `400` | `1.35` | `0` | URL field text & placeholder |
| `labelButton` | `DM Sans` | `14 px` | `15 px` | `600` | `1.15` | `-0.005em` | Primary/secondary buttons (`Get GIF`, `Save GIF`, `Paste`) |
| `labelControl` | `DM Sans` | `13 px` | `13 px` | `500` | `1.25` | `0` | Segmented toggle items, `@handle`, alert title |
| `caption` | `DM Sans` | `12 px` | `12 px` | `400` | `1.40` | `0.005em` | Quality helper hint, inline link captions |
| `metaMono` | `JetBrains Mono` | `12 px` | `12 px` | `400` | `1.30` | `0.01em` | Dimensions, file size, duration, `1 / 4` count (`tabular-nums`) |
| `microTag` | `JetBrains Mono` | `11 px` | `11 px` | `500` | `1.10` | `0.04em` | `GIF`, `VIDEO → GIF`, `01`–`03`, `⌘V` shortcut hint |

### Copy & Readability Rules
- **No all-caps shouting** on buttons or section headings; reserve uppercase only for compact 1–2 word format tags (`GIF`, `VIDEO → GIF`, `RAW MP4` only inside mono chips — buttons stay Title/Sentence case: `Save GIF`, `Share GIF`, `Get GIF`).
- **Line length cap:** Hero subtitle and footer answers max `62ch` so lines breathe neatly across desktop.
- **Zero tech-stack leakage:** Refer to files as *GIF* / *MP4* / *post link* — never mention servers, pipelines, encoders, or frameworks.

---

## 4. Spacing, Radius, Elevation & Breakpoints

### 4.1 Spacing Grid (`4 px` Base / `8 px` Rhythm)

| Token | Value | Primary Uses |
| --- | --- | --- |
| `space4` | `4 px` | Icon-to-chip inner gap, URL bar internal button inset |
| `space8` | `8 px` | Inline icon+label gap, thumbnail strip gap, tightly paired captions |
| `space12` | `12 px` | Vertical gap between hero `<h1>` and subtitle, card internal row spacing |
| `space16` | `16 px` | Mobile outer horizontal padding, card padding (mobile), alert padding |
| `space20` | `20 px` | Card padding (desktop), stage rail padding, action row top margin |
| `space24` | `24 px` | Tablet horizontal padding, gap between URL bar and Result/Stage card |
| `space32` | `32 px` | Gap between Hero and URL Input Bar |
| `space40` | `40 px` | Top bar bottom breathing room (mobile) |
| `space48` | `48 px` | Top bar bottom breathing room (desktop), pre-footer separator gap |
| `space64` | `64 px` | Bottom page safe breathing room (desktop Web) |

### 4.2 Layout Measure & Breakpoints

Single focused vertical rail — **no sidebars, no multi-column dashboard splits**. Top bar, Hero, URL Input Bar, Quality Toggle, Stage Rail, Result Card, and Footer all share the exact same `680 px` center measure so vertical edges align like a typeset proof sheet.

| Breakpoint Class | Viewport Width | Outer Horizontal Padding | Max Column Width | Layout Adaptation |
| --- | --- | --- | --- | --- |
| **Compact Narrow** | `< 520 px` | `16 px` | `100%` | URL bar stacks `Get GIF` full-width directly below input (`8 px` gap) for easy thumb tap; Result action row stacks or splits 50/50 (`Save GIF` + `Share GIF` on Android) |
| **Compact** | `520 – 599 px` | `16 px` | `100%` | Inline URL bar (`Paste` + `Get GIF` inside bar); footer 3-step stacks vertically |
| **Medium** | `600 – 899 px` | `24 px` | `680 px` centered | Inline URL bar; 3-step footer switches to 3-column horizontal strip |
| **Expanded (Desktop)** | `≥ 900 px` | `32 px` | `680 px` centered | Generous top breathing room (`space48`–`space64`), full hover states, `⌘V`/`Ctrl+V` keyboard hints |

**Touch Targets:** Every interactive control on Android and mobile Web enforces a minimum `48 × 48 px` hit target (visual height may be `40–44 px` inside a padded tap area).

### 4.3 Corner Radii & Concentric Nesting Rule

Concentric rule: **`innerRadius = max(6, outerRadius - innerPadding)`** so nested corners track optically rather than pinching.

| Token | Value | Usage |
| --- | --- | --- |
| `radiusXs` | `4 px` | Format tags (`GIF`, `VIDEO → GIF`), keyboard hint chip (`⌘V`) |
| `radiusSm` | `8 px` | Media Stage well (inside `16 px` card with `12–16 px` padding), thumbnail items, segmented active thumb |
| `radiusMd` | `10 px` | URL input bar, segmented track, primary/secondary buttons, inline alert banners |
| `radiusLg` | `16 px` | Level 1 cards (Result Preview Card, Stage Rail container, Android Settings bottom sheet top corners) |
| `radiusFull` | `999 px` | Stage indicator dots only — **never** eyebrow pills above `<h1>` |

### 4.4 Elevation, Borders & Focus Rings

Hierarchy relies on **hairlines + warm value stepping**. Colored glow shadows are banned.

| Level | Surface | Border | Light Mode Shadow | Dark Mode Shadow |
| --- | --- | --- | --- | --- |
| **Level 0** (Canvas) | `canvas` | None | None | None |
| **Level 1** (Card / Input / Stage Rail) | `surface` | `1 px solid borderHairline` (`borderStrong` on interactive hover) | `0 1px 2px rgba(26,23,20,0.04)`, `0 8px 24px -12px rgba(26,23,20,0.06)` | None (border + surface step only) |
| **Level 2** (Active Segmented Thumb / Popover) | `surfaceRaised` | `1 px solid borderHairline` (Dark only, optional subtle Light) | `0 1px 3px rgba(26,23,20,0.08)`, `0 2px 6px -2px rgba(26,23,20,0.05)` | `0 2px 8px rgba(0,0,0,0.36)` (neutral black only) |
| **Focus Ring** | — | Crisp solid `2 px` `inkPrimary` border (inputs) or `2 px` `inkPrimary` outline with `2 px` offset (buttons/toggles) | Zero blur / zero glow | Zero blur / zero glow |

**Maximum Nesting Check (2 Levels Max):**
```
Canvas (Level 0 — flat)
└── Result Preview Card (Level 1 — 1px borderHairline)
    ├── Media Stage Well (Level 2 — surfaceSunken, subtle matte/checkerboard)
    ├── Thumbnail Strip (borderless row; each thumb is Level 2 image chip)
    ├── Metadata Row (borderless flex row)
    └── Action Row (borderless button row)
```

---

## 5. Component & State Specifications

### 5.1 Minimal Top Bar
- **Height:** `56 px` (mobile) / `64 px` (desktop), aligned cleanly to the `680 px` content measure.
- **Background:** `canvas` (flat). When scrolled on Web/Android (`scrollOffset > 8 px`), apply subtle `1 px solid borderHairline` bottom rule; otherwise bare for maximum calm.
- **Left — Brand Mark + Wordmark:**
  - Compact `24 × 24 px` solid vector proof mark: rounded-square crop frame (`rx="6"`, `inkPrimary` stroke `2 px`) enclosing a clean minimal loop/corner aperture wedge filled in `accentPrimary` (`Signal Vermilion`). Flat color only — no gradients, no blur.
  - `PulseGIF` wordmark in `Space Grotesk` `700`, `inkPrimary`, `8 px` gap from mark.
- **Right — Minimal Controls (no nav links, no login, no badges):**
  - Theme toggle icon button (`40 × 40 px` visual, `48 × 48 px` hit target): crisp line sun / moon icon (`18 px`, `inkSecondary` → `inkPrimary` hover). Tooltip: `Switch to dark mode` / `Switch to light mode`.
  - **Android Only:** Settings sliders/gear icon button (`48 × 48 px` hit target) opening the Server Endpoint bottom sheet. Hidden on public Web.

---

### 5.2 Hero Header
Opens **directly** on the headline — **no eyebrow pill badge, no pulsing status dot, no decorative graphics above it.**

```text
Turn X GIFs into real loops.          <-- <h1> Space Grotesk 700, solid inkPrimary
Paste any post link to save a crisp,  <-- 1-line subtitle, DM Sans 400, inkSecondary
looping .gif — no signup needed.
```

- **Spacing:** `space32` (mobile) / `space48` (desktop) below Top Bar; `space12` between `<h1>` and subtitle; `space28–32` before URL Input Bar.
- **Alignment:** Left-aligned on desktop & mobile (feels editorial and tool-like, locks directly to the left edge of the URL Input Bar and Result Card!). Optional centered alignment is avoided in favor of strict left-edge alignment across the `680 px` rail.
- **Headline Copy Rule:** Short (≤ 6 words), concrete, solid `inkPrimary`, tight `-0.03em` tracking.

---

### 5.3 URL Input Bar

**Desktop / Tablet (`≥ 520 px`) — Single Tactile Bar (`56 px` height):**
```text
┌──────────────────────────────────────────────────────────────────────┐
│ [link]  https://x.com/user/status/...        [×] [ Paste ] [Get GIF] │
└──────────────────────────────────────────────────────────────────────┘
  Try example post                                       Ctrl+V / ⌘V
```

**Narrow Mobile (`< 520 px`) — Clean Stacked Pair:**
```text
┌─────────────────────────────────────────┐
│ [link]  Paste X post link...   [ Paste ]│  <-- 52 px height
└─────────────────────────────────────────┘
┌─────────────────────────────────────────┐
│                Get GIF                  │  <-- 48 px height, full width
└─────────────────────────────────────────┘
  Try example post
```

- **Container:** `surface`, `radiusMd` (`10 px`), Level 1 shadow (Light only), `1 px solid borderHairline` resting → `borderStrong` on hover → **`1.5 px`–`2 px` solid `inkPrimary` border on focus** (no outer colored glow!).
- **Inline Elements:**
  - Leading link icon (`18 px`, `inkMuted`).
  - `TextField`: `DM Sans` `15 px`, `inkPrimary`, placeholder `Paste an X post link…` (`inkMuted`). Autocorrect disabled; URL keyboard type on Android; single-line horizontal scroll with `TextInputAction.go`.
  - Clear icon button (`×`, `inkMuted` → `inkPrimary`): visible only when text is non-empty.
  - **`Paste` button:** subtle neutral button (`surfaceSunken`, `radiusSm` `8 px`, `1 px` `borderHairline`, `inkPrimary` `DM Sans 500 13 px`). Tapping reads clipboard, populates input, and flashes check icon + `Pasted` for `1.2 s`. If clipboard permission is denied on Web, show concise inline info hint: `Press Ctrl+V (or ⌘V) to paste directly.`
  - **`Get GIF` primary button:** `accentPrimary` fill, `inkInverse` text (`DM Sans 600`), `radiusSm` `8 px` inside `56 px` bar (`6 px` inset) or `radiusMd` `10 px` when stacked on mobile. Minimum width `104 px` desktop.
- **Helper Row Below (`space8` top margin):**
  - Left: `Try example post` text button (`DM Sans 500 13 px`, `accentText`, underline on hover). Loads a curated sample post link and starts conversion immediately (or fills clearly).
  - Right (Desktop Web only): `⌘V` (macOS) / `Ctrl+V` (Win/Linux) compact mono hint chip (`surfaceSunken`, `inkMuted`, `radiusXs` `4 px`).
- **Android Share Sheet Handoff:** When launched via `ACTION_SEND` with a post URL, pre-fill the field, show a compact neutral `infoTint` line above the stage (`Shared from X`), and begin conversion automatically.
- **States:**
  - *Empty / Idle:* Standard resting bar; `Get GIF` remains visually enabled (`accentPrimary`) and tapping while empty triggers gentle inline validation (`Paste an X post link first.`) rather than dead silence.
  - *Focused:* Crisp `inkPrimary` border; placeholder subtly dims slightly less than `inkMuted` loss.
  - *Converting / Busy:* Input becomes `readOnly`, `Paste` disables, `Get GIF` displays compact `14 px` stroke-matched spinner + `Working…` (or neutral `surfaceSunken` fill) to prevent double submits.
  - *Invalid URL:* Border shifts to `1.5 px solid error`, concise inline `errorText` caption directly beneath (no jarring horizontal shake animation).

---

### 5.4 Quality Segmented Toggle

Placed `space16` below the URL Input Bar helper row, flush left with the rail.

```text
┌────────────┬────────────┐
│  Original  │  Compact   │    Best sharpness & full motion — larger file.
└────────────┴────────────┘
```

*(On narrow mobile `< 520 px`, toggle spans 100% width with 2 equal halves; helper hint sits `space6–8` neatly below it.)*

- **Track:** `surfaceSunken`, `radiusMd` (`10 px`), `3 px` internal padding, `1 px solid borderHairline`. Total height `38 px` (mobile tap target padded to `48 px`).
- **Active Thumb:** `surfaceRaised`, `radiusSm` (`7 px` concentric with `10 - 3`), Level 2 shadow (Light) or `1 px solid borderHairline` (Dark). Text: `inkPrimary`, `DM Sans 600 13 px`.
- **Inactive Segment:** Transparent bg, `inkSecondary` (`inkPrimary` on hover), `DM Sans 500 13 px`.
- **Dynamic Helper Hint (`caption`, `inkMuted`):**
  - `Original` selected: `Best sharpness and frame rate — larger file.`
  - `Compact` selected: `Smaller file size — faster to send in chat apps.`
- **Post-Result Toggle Behavior:** If a conversion is already displayed and the user switches between `Original` and `Compact`, keep the current preview visible and surface a subtle inline bar or button right below the toggle (`Convert as Compact` / `Convert as Original`) OR immediately re-run conversion if user clicks it, avoiding unexpected flicker or lost previews.

---

### 5.5 Progressive Conversion Stage Indicator

Replaces generic center-screen spinners with a calm, un-nested **Level 1 proof rail** (`surface`, `radiusLg` `16 px`, `1 px solid borderHairline`, `padding: 20 px`):

```text
┌──────────────────────────────────────────────────────────────────────┐
│  (✓) Finding post  ────  (•) Converting to GIF  ────  ( ) Ready      │
│                                                                      │
│  Turning frames into a smooth loop…              Usually a few sec.  │
│  ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░░  │
└──────────────────────────────────────────────────────────────────────┘
```

*(On `< 520 px` narrow mobile, stage labels tighten cleanly or wrap into a crisp vertical 3-row list with left-aligned node column.)*

- **Three Exact Stages:**
  1. `Finding post` — Fetching post media metadata.
  2. `Converting to GIF` — Creating the true looping `.gif`.
  3. `Ready` — Settled cleanly for `280 ms` before transitioning to the Result Preview Card.
- **Node Styling:**
  - *Completed:* `10 px` solid `success` dot (or `14 px` tiny crisp check inside `success`). Label `inkPrimary` (`DM Sans 500`).
  - *Active:* `10 px` solid `accentPrimary` dot with clean crisp `2 px` hollow ring (`surface` gap + `1.5 px` `accentPrimary` outline — static, **no glowing halo or pulsing ripple!**). Label `inkPrimary` (`DM Sans 600`).
  - *Pending:* `8 px` hollow circle (`1.5 px` `borderStrong`). Label `inkMuted` (`DM Sans 400`).
- **Progress Hairline:** Single `2 px` tall horizontal track (`surfaceSunken`) spanning full card width inside bottom padding. Completed portion fills solid `accentPrimary`; active leg performs a calm `1600 ms` sliding segment sweep (`accentPrimary`). On reduced motion, renders as fixed solid segments (`33%` / `66%` / `100%`).
- **Reassurance Copy:** Bottom left shows current concise micro-status (`Looking up the post…` → `Building a smooth looping GIF…` → `Done.`); right side shows `Usually a few seconds.` only if elapsed time exceeds `4 s`. **Never display fake percentages, codecs, or server internals.**

---

### 5.6 Result Preview Card

Single **Level 1 card** (`surface`, `radiusLg` `16 px`, `1 px solid borderHairline`, `padding: 16 px` mobile / `20 px` desktop, Level 1 shadow in Light mode). Strictly ≤ 2 levels of nesting inside.

```text
┌──────────────────────────────────────────────────────────────────────┐
│ ┌──────────────────────────────────────────────────────────────────┐ │
│ │                                                                  │ │
│ │                  [ Looping GIF Preview — contain ]               │ │
│ │                                                                  │ │
│ └──────────────────────────────────────────────────────────────────┘ │
│                                                                      │
│ [thumb 1] [thumb 2] [thumb 3]                                 1 / 3  │  <-- only if >1 item
│                                                                      │
│ @authorhandle   GIF                          720×406 · 3.4 MB · 3.2s │
│ ──────────────────────────────────────────────────────────────────── │
│ [   Save GIF   ]  [  Share GIF  ]*      Raw MP4    Convert another   │
└──────────────────────────────────────────────────────────────────────┘
* Share GIF button appears on Android only.
```

- **Media Stage Well (Level 2):**
  - Container: `surfaceSunken`, `radiusSm` (`8 px`), `1 px solid borderHairline` (keeps edges razor crisp against white or dark GIF frames).
  - Sizing: `width: 100%`, `minHeight: 180 px`, `maxHeight: 440 px` (desktop) / `360 px` (mobile), `BoxFit.contain`, centered with `8–12 px` matte breathing room if letterboxed (so ultra-wide, square, and tall `9:16` GIFs all look intentionally framed like contact proofs).
  - Alpha Checkerboard: Subtle `8 × 8 px` neutral checkerboard (`surfaceSunken` + `surfaceChecker`) displayed behind transparent GIF pixels (or gentle dark matte toggle not needed in v1 — light/dark theme toggle naturally flips the matte!).
  - **Zero overlays** over the GIF surface — no corner watermarks, no `HD` badges, no hover play buttons obscuring the loop.
- **Multi-Item Thumbnail Strip** *(rendered only when post contains `> 1` media items)*:
  - Borderless horizontal scrollable row (`space12` above metadata, `space8` gap between items).
  - Each thumbnail: `56 × 56 px`, `radiusSm` (`8 px`), `BoxFit.cover`.
  - Resting: `1 px solid borderHairline`, `0.85` opacity.
  - Selected: `2 px solid accentPrimary` outer border with `2 px` `surface` matte inset, `1.0` opacity (no colored glow).
  - Right edge: static count indicator `1 / 3` (`metaMono`, `inkMuted`, `tabular-nums`).
- **Metadata Row (borderless flex row, `space16` top margin):**
  - Left cluster:
    - Author handle (`@handle` in `DM Sans 500 14 px`, `inkPrimary`, single line ellipsis on narrow screens).
    - Source tag (`GIF` or `VIDEO → GIF`): compact `radiusXs` (`4 px`) chip, `surfaceSunken` bg, `1 px solid borderHairline`, `microTag` (`JetBrains Mono 500 11 px`), `inkSecondary`. No pulsing dots or garish colors.
  - Right cluster (`metaMono`, `12 px`, `inkSecondary`, `tabular-nums`):
    - Dimensions (`720×406`) · File size (`3.4 MB`) · Duration (`3.2 s`).
    - On `< 520 px` narrow mobile, wraps cleanly onto a second tight line directly below `@handle`.
- **Divider:** `1 px solid borderHairline` (`space16` vertical margin).
- **Action Row:**
  - **Primary CTA — `Save GIF`:** `accentPrimary` fill, `inkInverse` label (`DM Sans 600`), download icon (`16 px`), `48 px` height, `radiusMd` (`10 px`). On Web triggers direct `.gif` download; on Android saves to device Gallery/Downloads. Transitions to `success` check + `Saved` label for `1.8 s` (staying legible and tactile).
  - **Secondary CTA (Android only) — `Share GIF`:** `surface` fill, `1 px solid borderStrong`, `inkPrimary` label, share icon (`16 px`), `48 px` height, `radiusMd` (`10 px`). Opens native Android Share Sheet with the `.gif` file. Placed side-by-side (`50/50` split) with `Save GIF` on mobile.
  - **Tertiary Text Actions:**
    - `Raw MP4` (`DM Sans 500 13 px`, `inkSecondary` → `inkPrimary` hover): subtle secondary action for users who also want the original silent `.mp4`.
    - `Convert another` (`DM Sans 500 13 px`, `accentText`, underline on hover): clears result, empties URL bar, returns focus cleanly to input.

---

### 5.7 Error, Empty & Inline Alert States

Warm-tinted, calm, actionable banners (`radiusMd` `10 px`, `1 px` semantic border, `padding: 14 px 16 px`, crisp `18 px` leading line icon, zero stack traces, zero scary codes).

```text
┌──────────────────────────────────────────────────────────────────────┐
│ (!)  We couldn't find that post.                                     │
│      It may be deleted, private, or from a suspended account.        │
│                                                  [ Convert another ] │
└──────────────────────────────────────────────────────────────────────┘
```

| State | Variant | Headline | Helper Line | Recovery Action |
| --- | --- | --- | --- | --- |
| Invalid URL | `errorTint` | `That doesn't look like an X post link.` | `Paste a link like x.com/name/status/123456.` | `Try example` |
| Private / Deleted | `errorTint` | `We couldn't find that post.` | `It may be deleted, private, or unavailable.` | `Convert another` |
| No Media in Post | `warningTint` | `No GIF or video in this post.` | `This post only contains text or still images.` | `Try another link` |
| Large File Notice | `warningTint` | `Large GIF (14.2 MB)` | `Switch to Compact for easier sharing in chats.` | `Use Compact` |
| Busy / Rate Limit | `warningTint` | `Too many requests right now.` | `Pause for a moment, then give it another try.` | `Retry` |
| Offline / Failed | `errorTint` | `Couldn't connect right now.` | `Check your connection and try again.` | `Retry` |
| Android Unconfigured | `infoTint` | `Add your conversion address first.` | `Open settings to connect PulseGIF on this phone.` | `Open settings` |
| Empty / Idle State | *(No banner)* | — | Hero + URL Input Bar + Quality Toggle + 3-step footer. No empty-state placeholder box or dummy chart. | — |

---

### 5.8 Concise 3-Step Footer & Short FAQ Note

Separated from the workspace by `space48–64` and a single full-measure `1 px solid borderHairline` rule. Sits **directly on `canvas`** — **no bordered bento boxes, no giant icon squares.**

```text
──────────────────────────────────────────────────────────────────────
01                      02                       03
Copy the post link      Choose quality           Save the real GIF
From X on web or the    Original for sharpness,  Loops cleanly in any
app's Share menu.       Compact for fast chats.  chat, doc, or gallery.

──────────────────────────────────────────────────────────────────────
Why does X save GIFs as MP4?
X converts uploaded GIFs into silent looping videos to reduce file
size. PulseGIF turns them back into standard .gif files that loop
everywhere you paste or send them.
```

- **Step Numbers (`01`, `02`, `03`):** `microTag` (`JetBrains Mono 500 11 px`), `accentText` (`Light` `#A63014` / `Dark` `#F58A6C`).
- **Step Title:** `DM Sans 600 14 px`, `inkPrimary`.
- **Step Body:** `DM Sans 400 13 px`, `inkSecondary`, max 2 short lines.
- **FAQ Note:** Single plain-text expandable `<details>` / `ExpansionTile` or static short note directly underneath (`13 px` `inkSecondary`). Zero tech-stack mentions.
- **Bottom Line (optional):** Minimal copyright/utility line (`PulseGIF · Free, no-signup GIF utility`).

---

### 5.9 Android-Only Server Settings Sheet

Minimal Level 1 modal bottom sheet (`surface`, top corners `radiusLg` `16 px`, grab handle `36 × 4 px` `borderHairline`, `padding: 20 px`):
- Title (`titleSection`): `Conversion address`
- Helper (`caption`, `inkSecondary`): `Enter the address PulseGIF uses on this device.`
- Single URL `TextField` (`borderHairline` → `inkPrimary` focus)
- Action pair: `Cancel` (text button) + `Save` (`accentPrimary` primary button)
- Zero technical jargon in user-facing labels.

---

## 6. Flutter `ThemeData` / Token Mapping

Translate this system 1:1 into `lib/src/theme/app_theme.dart`. Do **not** use `ColorScheme.fromSeed(...)` (which leaks muted purple/lilac Material 3 tones into chips, dividers, and surface tints). Always set `surfaceTintColor: Colors.transparent` on cards, sheets, dialogs, and app bars.

> **Reminder:** References to Flutter, `ThemeData`, and `google_fonts` belong strictly in Dart source code — never expose them in UI strings.

### 6.1 Exact Dart Token Constants (`lib/src/theme/app_theme.dart`)

```dart
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:google_fonts/google_fonts.dart';

/// Semantic color tokens for PulseGIF ("Contact Sheet").
/// Zero hues fall within the banned 245°-325° purple/violet range.
@immutable
class PulseColors extends ThemeExtension<PulseColors> {
  const PulseColors({
    required this.canvas,
    required this.surface,
    required this.surfaceRaised,
    required this.surfaceSunken,
    required this.surfaceChecker,
    required this.borderHairline,
    required this.borderSubtleHover,
    required this.borderStrong,
    required this.inkPrimary,
    required this.inkSecondary,
    required this.inkMuted,
    required this.inkInverse,
    required this.accentPrimary,
    required this.accentHover,
    required this.accentPressed,
    required this.accentTint,
    required this.accentBorder,
    required this.accentText,
    required this.success,
    required this.successText,
    required this.successTint,
    required this.successBorder,
    required this.warning,
    required this.warningText,
    required this.warningTint,
    required this.warningBorder,
    required this.error,
    required this.errorText,
    required this.errorTint,
    required this.errorBorder,
    required this.info,
    required this.infoText,
    required this.infoTint,
    required this.infoBorder,
  });

  final Color canvas;
  final Color surface;
  final Color surfaceRaised;
  final Color surfaceSunken;
  final Color surfaceChecker;
  final Color borderHairline;
  final Color borderSubtleHover;
  final Color borderStrong;
  final Color inkPrimary;
  final Color inkSecondary;
  final Color inkMuted;
  final Color inkInverse;
  final Color accentPrimary;
  final Color accentHover;
  final Color accentPressed;
  final Color accentTint;
  final Color accentBorder;
  final Color accentText;
  final Color success;
  final Color successText;
  final Color successTint;
  final Color successBorder;
  final Color warning;
  final Color warningText;
  final Color warningTint;
  final Color warningBorder;
  final Color error;
  final Color errorText;
  final Color errorTint;
  final Color errorBorder;
  final Color info;
  final Color infoText;
  final Color infoTint;
  final Color infoBorder;

  /// Light mode — Proof Paper
  static const PulseColors light = PulseColors(
    canvas: Color(0xFFF7F4EE),
    surface: Color(0xFFFFFDFA),
    surfaceRaised: Color(0xFFFFFFFF),
    surfaceSunken: Color(0xFFEFEBE2),
    surfaceChecker: Color(0xFFE6E1D6),
    borderHairline: Color(0xFFDDD7CB),
    borderSubtleHover: Color(0xFFC4BCAC),
    borderStrong: Color(0xFF867D6E),
    inkPrimary: Color(0xFF1A1714),
    inkSecondary: Color(0xFF524B42),
    inkMuted: Color(0xFF6B6257),
    inkInverse: Color(0xFFFFFDFA),
    accentPrimary: Color(0xFFC83E1D),
    accentHover: Color(0xFFAE3417),
    accentPressed: Color(0xFF942B12),
    accentTint: Color(0xFFFAECE8),
    accentBorder: Color(0xFFE3B6AA),
    accentText: Color(0xFFA63014),
    success: Color(0xFF1F6E4A),
    successText: Color(0xFF195C3D),
    successTint: Color(0xFFE8F3EC),
    successBorder: Color(0xFFB3D6C2),
    warning: Color(0xFF945808),
    warningText: Color(0xFF7C4906),
    warningTint: Color(0xFFFCF2E3),
    warningBorder: Color(0xFFE6C99E),
    error: Color(0xFFA62639),
    errorText: Color(0xFF8D1E2F),
    errorTint: Color(0xFFFBEBEC),
    errorBorder: Color(0xFFE4B7BC),
    info: Color(0xFF3F4D56),
    infoText: Color(0xFF344048),
    infoTint: Color(0xFFEDF0F2),
    infoBorder: Color(0xFFC5CDD2),
  );

  /// Dark mode — Darkroom Slate-Ink
  static const PulseColors dark = PulseColors(
    canvas: Color(0xFF141210),
    surface: Color(0xFF1D1A17),
    surfaceRaised: Color(0xFF26221E),
    surfaceSunken: Color(0xFF0F0D0B),
    surfaceChecker: Color(0xFF191613),
    borderHairline: Color(0xFF312C27),
    borderSubtleHover: Color(0xFF474038),
    borderStrong: Color(0xFF786F62),
    inkPrimary: Color(0xFFF4EFE6),
    inkSecondary: Color(0xFFC4BBB0),
    inkMuted: Color(0xFF9C9285),
    inkInverse: Color(0xFF141210),
    accentPrimary: Color(0xFFE85A34),
    accentHover: Color(0xFFF0704D),
    accentPressed: Color(0xFFD9522C),
    accentTint: Color(0xFF2D1A14),
    accentBorder: Color(0xFF6B3323),
    accentText: Color(0xFFF58A6C),
    success: Color(0xFF6AC496),
    successText: Color(0xFF78CFA2),
    successTint: Color(0xFF14261D),
    successBorder: Color(0xFF2A523D),
    warning: Color(0xFFE6AF55),
    warningText: Color(0xFFEDBA66),
    warningTint: Color(0xFF291F11),
    warningBorder: Color(0xFF5A4420),
    error: Color(0xFFF07F8E),
    errorText: Color(0xFFF593A0),
    errorTint: Color(0xFF2C161A),
    errorBorder: Color(0xFF662E37),
    info: Color(0xFFB3BFC6),
    infoText: Color(0xFFC2CDD3),
    infoTint: Color(0xFF1B2125),
    infoBorder: Color(0xFF3A454C),
  );

  @override
  PulseColors copyWith({
    Color? canvas,
    Color? surface,
    Color? surfaceRaised,
    Color? surfaceSunken,
    Color? surfaceChecker,
    Color? borderHairline,
    Color? borderSubtleHover,
    Color? borderStrong,
    Color? inkPrimary,
    Color? inkSecondary,
    Color? inkMuted,
    Color? inkInverse,
    Color? accentPrimary,
    Color? accentHover,
    Color? accentPressed,
    Color? accentTint,
    Color? accentBorder,
    Color? accentText,
    Color? success,
    Color? successText,
    Color? successTint,
    Color? successBorder,
    Color? warning,
    Color? warningText,
    Color? warningTint,
    Color? warningBorder,
    Color? error,
    Color? errorText,
    Color? errorTint,
    Color? errorBorder,
    Color? info,
    Color? infoText,
    Color? infoTint,
    Color? infoBorder,
  }) {
    return PulseColors(
      canvas: canvas ?? this.canvas,
      surface: surface ?? this.surface,
      surfaceRaised: surfaceRaised ?? this.surfaceRaised,
      surfaceSunken: surfaceSunken ?? this.surfaceSunken,
      surfaceChecker: surfaceChecker ?? this.surfaceChecker,
      borderHairline: borderHairline ?? this.borderHairline,
      borderSubtleHover: borderSubtleHover ?? this.borderSubtleHover,
      borderStrong: borderStrong ?? this.borderStrong,
      inkPrimary: inkPrimary ?? this.inkPrimary,
      inkSecondary: inkSecondary ?? this.inkSecondary,
      inkMuted: inkMuted ?? this.inkMuted,
      inkInverse: inkInverse ?? this.inkInverse,
      accentPrimary: accentPrimary ?? this.accentPrimary,
      accentHover: accentHover ?? this.accentHover,
      accentPressed: accentPressed ?? this.accentPressed,
      accentTint: accentTint ?? this.accentTint,
      accentBorder: accentBorder ?? this.accentBorder,
      accentText: accentText ?? this.accentText,
      success: success ?? this.success,
      successText: successText ?? this.successText,
      successTint: successTint ?? this.successTint,
      successBorder: successBorder ?? this.successBorder,
      warning: warning ?? this.warning,
      warningText: warningText ?? this.warningText,
      warningTint: warningTint ?? this.warningTint,
      warningBorder: warningBorder ?? this.warningBorder,
      error: error ?? this.error,
      errorText: errorText ?? this.errorText,
      errorTint: errorTint ?? this.errorTint,
      errorBorder: errorBorder ?? this.errorBorder,
      info: info ?? this.info,
      infoText: infoText ?? this.infoText,
      infoTint: infoTint ?? this.infoTint,
      infoBorder: infoBorder ?? this.infoBorder,
    );
  }

  @override
  PulseColors lerp(covariant PulseColors? other, double t) {
    if (other is! PulseColors) return this;
    Color l(Color a, Color b) => Color.lerp(a, b, t)!;
    return PulseColors(
      canvas: l(canvas, other.canvas),
      surface: l(surface, other.surface),
      surfaceRaised: l(surfaceRaised, other.surfaceRaised),
      surfaceSunken: l(surfaceSunken, other.surfaceSunken),
      surfaceChecker: l(surfaceChecker, other.surfaceChecker),
      borderHairline: l(borderHairline, other.borderHairline),
      borderSubtleHover: l(borderSubtleHover, other.borderSubtleHover),
      borderStrong: l(borderStrong, other.borderStrong),
      inkPrimary: l(inkPrimary, other.inkPrimary),
      inkSecondary: l(inkSecondary, other.inkSecondary),
      inkMuted: l(inkMuted, other.inkMuted),
      inkInverse: l(inkInverse, other.inkInverse),
      accentPrimary: l(accentPrimary, other.accentPrimary),
      accentHover: l(accentHover, other.accentHover),
      accentPressed: l(accentPressed, other.accentPressed),
      accentTint: l(accentTint, other.accentTint),
      accentBorder: l(accentBorder, other.accentBorder),
      accentText: l(accentText, other.accentText),
      success: l(success, other.success),
      successText: l(successText, other.successText),
      successTint: l(successTint, other.successTint),
      successBorder: l(successBorder, other.successBorder),
      warning: l(warning, other.warning),
      warningText: l(warningText, other.warningText),
      warningTint: l(warningTint, other.warningTint),
      warningBorder: l(warningBorder, other.warningBorder),
      error: l(error, other.error),
      errorText: l(errorText, other.errorText),
      errorTint: l(errorTint, other.errorTint),
      errorBorder: l(errorBorder, other.errorBorder),
      info: l(info, other.info),
      infoText: l(infoText, other.infoText),
      infoTint: l(infoTint, other.infoTint),
      infoBorder: l(infoBorder, other.infoBorder),
    );
  }
}

extension PulseColorsContext on BuildContext {
  PulseColors get colors => Theme.of(this).extension<PulseColors>()!;
}
```

### 6.2 Layout, Radius, Shadow & Duration Tokens

```dart
abstract final class AppSpacing {
  static const double s4 = 4;
  static const double s8 = 8;
  static const double s12 = 12;
  static const double s16 = 16;
  static const double s20 = 20;
  static const double s24 = 24;
  static const double s32 = 32;
  static const double s40 = 40;
  static const double s48 = 48;
  static const double s64 = 64;
  static const double maxContentWidth = 680;
}

abstract final class AppBreakpoints {
  static const double compactNarrow = 520;
  static const double medium = 600;
  static const double expanded = 900;
}

abstract final class AppRadius {
  static const double xs = 4;
  static const double sm = 8;
  static const double md = 10;
  static const double lg = 16;
  static const double full = 999;

  static final BorderRadius card = BorderRadius.circular(lg);
  static final BorderRadius control = BorderRadius.circular(md);
  static final BorderRadius stage = BorderRadius.circular(sm);
  static final BorderRadius tag = BorderRadius.circular(xs);
}

abstract final class AppDurations {
  static const Duration press = Duration(milliseconds: 100);
  static const Duration focus = Duration(milliseconds: 120);
  static const Duration hover = Duration(milliseconds: 150);
  static const Duration segment = Duration(milliseconds: 180);
  static const Duration alert = Duration(milliseconds: 180);
  static const Duration reveal = Duration(milliseconds: 240);
  static const Duration sweep = Duration(milliseconds: 1600);
  static const Duration pasteConfirm = Duration(milliseconds: 1200);
  static const Duration saveConfirm = Duration(milliseconds: 1800);
  static const Curve standard = Cubic(0.2, 0.0, 0.0, 1.0);
  static const Curve sweepCurve = Cubic(0.4, 0.0, 0.2, 1.0);
}

abstract final class AppShadows {
  static const List<BoxShadow> cardLight = [
    BoxShadow(
      color: Color(0x0A1A1714), // rgba(26, 23, 20, 0.04)
      offset: Offset(0, 1),
      blurRadius: 2,
    ),
    BoxShadow(
      color: Color(0x0F1A1714), // rgba(26, 23, 20, 0.06)
      offset: Offset(0, 8),
      blurRadius: 24,
      spreadRadius: -12,
    ),
  ];

  static const List<BoxShadow> raisedLight = [
    BoxShadow(
      color: Color(0x141A1714), // rgba(26, 23, 20, 0.08)
      offset: Offset(0, 1),
      blurRadius: 3,
    ),
    BoxShadow(
      color: Color(0x0D1A1714), // rgba(26, 23, 20, 0.05)
      offset: Offset(0, 2),
      blurRadius: 6,
      spreadRadius: -2,
    ),
  ];

  static const List<BoxShadow> raisedDark = [
    BoxShadow(
      color: Color(0x5C000000), // neutral black only, never colored
      offset: Offset(0, 2),
      blurRadius: 8,
    ),
  ];
}
```

### 6.3 Typography & `ThemeData` Construction Notes

```dart
abstract final class AppTypography {
  static TextStyle hero(PulseColors c, {required bool isMobile}) =>
      GoogleFonts.spaceGrotesk(
        fontSize: isMobile ? 31 : 40,
        fontWeight: FontWeight.w700,
        height: 1.08,
        letterSpacing: isMobile ? -0.9 : -1.2,
        color: c.inkPrimary,
      );

  static TextStyle wordmark(PulseColors c, {required bool isMobile}) =>
      GoogleFonts.spaceGrotesk(
        fontSize: isMobile ? 17 : 18,
        fontWeight: FontWeight.w700,
        height: 1.1,
        letterSpacing: -0.5,
        color: c.inkPrimary,
      );

  static TextStyle metaMono(PulseColors c, {Color? color}) =>
      GoogleFonts.jetBrainsMono(
        fontSize: 12,
        fontWeight: FontWeight.w400,
        height: 1.3,
        letterSpacing: 0.12,
        color: color ?? c.inkSecondary,
        fontFeatures: const [FontFeature.tabularFigures()],
      );

  static TextStyle microTag(PulseColors c, {Color? color}) =>
      GoogleFonts.jetBrainsMono(
        fontSize: 11,
        fontWeight: FontWeight.w500,
        height: 1.1,
        letterSpacing: 0.44,
        color: color ?? c.inkSecondary,
        fontFeatures: const [FontFeature.tabularFigures()],
      );

  static TextTheme textTheme(PulseColors c) {
    final base = GoogleFonts.dmSansTextTheme();
    return base.copyWith(
      headlineSmall: GoogleFonts.spaceGrotesk(
        fontSize: 18,
        fontWeight: FontWeight.w600,
        height: 1.25,
        letterSpacing: -0.35,
        color: c.inkPrimary,
      ),
      bodyLarge: GoogleFonts.dmSans(
        fontSize: 16,
        fontWeight: FontWeight.w400,
        height: 1.5,
        letterSpacing: -0.08,
        color: c.inkSecondary,
      ),
      bodyMedium: GoogleFonts.dmSans(
        fontSize: 15,
        fontWeight: FontWeight.w400,
        height: 1.5,
        color: c.inkPrimary,
      ),
      bodySmall: GoogleFonts.dmSans(
        fontSize: 12,
        fontWeight: FontWeight.w400,
        height: 1.4,
        letterSpacing: 0.06,
        color: c.inkMuted,
      ),
      labelLarge: GoogleFonts.dmSans(
        fontSize: 14,
        fontWeight: FontWeight.w600,
        height: 1.15,
        letterSpacing: -0.07,
        color: c.inkPrimary,
      ),
      labelMedium: GoogleFonts.dmSans(
        fontSize: 13,
        fontWeight: FontWeight.w500,
        height: 1.25,
        color: c.inkSecondary,
      ),
    );
  }
}

abstract final class AppTheme {
  static ThemeData get light => _build(Brightness.light, PulseColors.light);
  static ThemeData get dark => _build(Brightness.dark, PulseColors.dark);

  static SystemUiOverlayStyle overlayFor(Brightness brightness) {
    final isDark = brightness == Brightness.dark;
    return SystemUiOverlayStyle(
      statusBarColor: Colors.transparent,
      systemNavigationBarColor: Colors.transparent,
      statusBarIconBrightness: isDark ? Brightness.light : Brightness.dark,
      systemNavigationBarIconBrightness:
          isDark ? Brightness.light : Brightness.dark,
    );
  }

  static ThemeData _build(Brightness brightness, PulseColors c) {
    final scheme = ColorScheme(
      brightness: brightness,
      primary: c.accentPrimary,
      onPrimary: c.inkInverse,
      secondary: c.inkPrimary,
      onSecondary: c.surface,
      error: c.error,
      onError: brightness == Brightness.light ? c.inkInverse : c.canvas,
      surface: c.surface,
      onSurface: c.inkPrimary,
      surfaceContainerHighest: c.surfaceSunken,
      onSurfaceVariant: c.inkSecondary,
      outline: c.borderStrong,
      outlineVariant: c.borderHairline,
    );

    return ThemeData(
      useMaterial3: true,
      brightness: brightness,
      colorScheme: scheme,
      scaffoldBackgroundColor: c.canvas,
      canvasColor: c.canvas,
      splashFactory: NoSplash.splashFactory,
      highlightColor: Colors.transparent,
      textTheme: AppTypography.textTheme(c),
      extensions: [c],
      dividerTheme: DividerThemeData(
        color: c.borderHairline,
        thickness: 1,
        space: 1,
      ),
      cardTheme: CardThemeData(
        color: c.surface,
        elevation: 0,
        surfaceTintColor: Colors.transparent,
        margin: EdgeInsets.zero,
        shape: RoundedRectangleBorder(
          borderRadius: AppRadius.card,
          side: BorderSide(color: c.borderHairline),
        ),
      ),
      textSelectionTheme: TextSelectionThemeData(
        cursorColor: c.inkPrimary,
        selectionColor: c.accentTint,
        selectionHandleColor: c.accentPrimary,
      ),
      filledButtonTheme: FilledButtonThemeData(
        style: ButtonStyle(
          minimumSize: const WidgetStatePropertyAll(Size(0, 48)),
          padding: const WidgetStatePropertyAll(
            EdgeInsets.symmetric(horizontal: 20),
          ),
          elevation: const WidgetStatePropertyAll(0),
          shape: WidgetStatePropertyAll(
            RoundedRectangleBorder(borderRadius: AppRadius.control),
          ),
          backgroundColor: WidgetStateProperty.resolveWith((states) {
            if (states.contains(WidgetState.disabled)) return c.surfaceSunken;
            if (states.contains(WidgetState.pressed)) return c.accentPressed;
            if (states.contains(WidgetState.hovered)) return c.accentHover;
            return c.accentPrimary;
          }),
          foregroundColor: WidgetStateProperty.resolveWith((states) {
            if (states.contains(WidgetState.disabled)) return c.inkMuted;
            return c.inkInverse;
          }),
          overlayColor: const WidgetStatePropertyAll(Colors.transparent),
          textStyle: WidgetStatePropertyAll(
            GoogleFonts.dmSans(
              fontSize: 14,
              fontWeight: FontWeight.w600,
              letterSpacing: -0.07,
            ),
          ),
        ),
      ),
      outlinedButtonTheme: OutlinedButtonThemeData(
        style: ButtonStyle(
          minimumSize: const WidgetStatePropertyAll(Size(0, 48)),
          padding: const WidgetStatePropertyAll(
            EdgeInsets.symmetric(horizontal: 16),
          ),
          elevation: const WidgetStatePropertyAll(0),
          backgroundColor: WidgetStateProperty.resolveWith((states) {
            if (states.contains(WidgetState.pressed)) return c.surfaceSunken;
            if (states.contains(WidgetState.hovered)) return c.surfaceSunken;
            return c.surface;
          }),
          foregroundColor: WidgetStatePropertyAll(c.inkPrimary),
          side: WidgetStateProperty.resolveWith((states) {
            if (states.contains(WidgetState.focused)) {
              return BorderSide(color: c.inkPrimary, width: 2);
            }
            return BorderSide(color: c.borderStrong);
          }),
          overlayColor: const WidgetStatePropertyAll(Colors.transparent),
          shape: WidgetStatePropertyAll(
            RoundedRectangleBorder(borderRadius: AppRadius.control),
          ),
        ),
      ),
      textButtonTheme: TextButtonThemeData(
        style: ButtonStyle(
          foregroundColor: WidgetStateProperty.resolveWith((states) {
            if (states.contains(WidgetState.disabled)) return c.inkMuted;
            return c.accentText;
          }),
          overlayColor: const WidgetStatePropertyAll(Colors.transparent),
          padding: const WidgetStatePropertyAll(
            EdgeInsets.symmetric(horizontal: 8, vertical: 8),
          ),
          minimumSize: const WidgetStatePropertyAll(Size(0, 40)),
        ),
      ),
      inputDecorationTheme: InputDecorationTheme(
        filled: true,
        fillColor: c.surface,
        hintStyle: GoogleFonts.dmSans(fontSize: 15, color: c.inkMuted),
        contentPadding: const EdgeInsets.symmetric(horizontal: 14, vertical: 14),
        border: OutlineInputBorder(
          borderRadius: AppRadius.control,
          borderSide: BorderSide(color: c.borderHairline),
        ),
        enabledBorder: OutlineInputBorder(
          borderRadius: AppRadius.control,
          borderSide: BorderSide(color: c.borderHairline),
        ),
        focusedBorder: OutlineInputBorder(
          borderRadius: AppRadius.control,
          borderSide: BorderSide(color: c.inkPrimary, width: 1.5),
        ),
        errorBorder: OutlineInputBorder(
          borderRadius: AppRadius.control,
          borderSide: BorderSide(color: c.error, width: 1.5),
        ),
        focusedErrorBorder: OutlineInputBorder(
          borderRadius: AppRadius.control,
          borderSide: BorderSide(color: c.error, width: 2),
        ),
      ),
      tooltipTheme: TooltipThemeData(
        decoration: BoxDecoration(
          color: c.inkPrimary,
          borderRadius: AppRadius.tag,
        ),
        textStyle: GoogleFonts.dmSans(
          fontSize: 12,
          fontWeight: FontWeight.w500,
          color: c.canvas,
        ),
      ),
      scrollbarTheme: ScrollbarThemeData(
        thickness: const WidgetStatePropertyAll(6),
        radius: const Radius.circular(AppRadius.xs),
        thumbColor: WidgetStatePropertyAll(c.borderSubtleHover),
      ),
      bottomSheetTheme: BottomSheetThemeData(
        backgroundColor: c.surface,
        surfaceTintColor: Colors.transparent,
        shape: const RoundedRectangleBorder(
          borderRadius: BorderRadius.vertical(top: Radius.circular(AppRadius.lg)),
        ),
      ),
      snackBarTheme: SnackBarThemeData(
        behavior: SnackBarBehavior.floating,
        backgroundColor: c.inkPrimary,
        contentTextStyle: GoogleFonts.dmSans(
          fontSize: 13,
          fontWeight: FontWeight.w500,
          color: c.canvas,
        ),
        shape: RoundedRectangleBorder(borderRadius: AppRadius.control),
      ),
    );
  }
}
```

### 6.4 Implementation Checklist for Engineering
- **Font Loading:** Call `GoogleFonts.config.allowRuntimeFetching` appropriately (bundle fonts in `assets/fonts/` for offline-resilient Android APK if desired).
- **Web Cursor & Hover:** Wrap custom clickable elements (segmented tabs, thumbnails, `Try example post`, theme icon) in `MouseRegion(cursor: SystemMouseCursors.click)`.
- **Edge-to-Edge Android:** Apply `AnnotatedRegion<SystemUiOverlayStyle>(value: AppTheme.overlayFor(brightness), ...)` and `SafeArea` around the centered scroll view.
- **No Material Ripple Wash:** Keep `NoSplash.splashFactory` so buttons rely on tactile color shift + `0.985` press scale (`AnimatedScale`).
- **Media Stage Checkerboard:** Render the `8 × 8 px` alpha checkerboard using a lightweight `CustomPainter` alternating `colors.surfaceSunken` and `colors.surfaceChecker` strictly clipped to `AppRadius.stage`.
- **Pre-Launch Audit:** Confirm zero purple/violet hues, zero pulsing pills above `<h1>`, zero card nesting deeper than Level 2, zero colored glow shadows, and zero tech-stack words in any user-visible string.
