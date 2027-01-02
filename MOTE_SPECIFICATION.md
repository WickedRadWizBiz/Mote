# Mote — Product, Design & Engineering Specification

**Version:** 1.0  
**Target Platforms:** Mobile-First (Android Primary, Windows PC Secondary; Web Prototype Active)  
**Core Pillars:** Zero-Chrome Desktop Publishing · Z-Axis Spatial Layout · Local-First Markdown · Gesture Typography · Procedural DSP Meditation

---

## Table of Contents

1. [Executive Vision & Core Philosophy](#1-executive-vision--core-philosophy)
2. [Visual Design System, Pigments & Solar Chronometry](#2-visual-design-system-pigments--solar-chronometry)
3. [Cinematic Boot & Idle Lifecycle (`. mote` Choreography)](#3-cinematic-boot--idle-lifecycle--mote-choreography)
4. [Z-Axis Spatial Canvas & InDesign Layering Engine](#4-z-axis-spatial-canvas--indesign-layering-engine)
5. [Inline Editing & Gesture Text Selection Model](#5-inline-editing--gesture-text-selection-model)
6. [Mobile-First Ergonomics: Dial, Bottom Bar & Haptic Language](#6-mobile-first-ergonomics-dial-bottom-bar--haptic-language)
7. [Surface Tension Typography (Water Ripple Physics)](#7-surface-tension-typography-water-ripple-physics)
8. [Procedural Audio & Meditation Architecture (DSP)](#8-procedural-audio--meditation-architecture-dsp)
9. [Local-First Persistence, Sample Library & Export](#9-local-first-persistence-sample-library--export)
10. [Technical Architecture & Data Flow](#10-technical-architecture--data-flow)
11. [Key Product Decisions & Trade-Offs](#11-key-product-decisions--trade-offs)
12. [Web Prototype vs. Native Android/Windows Porting Parity](#12-web-prototype-vs-native-androidwindows-porting-parity)
13. [Verification, Automated Test Suite & Known Hardening Items](#13-verification-automated-test-suite--known-hardening-items)

---

## 1. Executive Vision & Core Philosophy

**Mote** is a minimalist, mobile-first publishing engine and contemplative creative workspace designed for deep focus, structured editorial storytelling, and frictionless spatial composition.

It unites four traditionally separate paradigms into a single calm surface:

- **Distraction-Free Writing** *(inspired by OmmWriter / JotterPad)*: Eliminates persistent toolbars, file trees, status chrome, and blinking cursors so attention rests exclusively on composition.
- **Multi-Page Editorial Publishing** *(inspired by Adobe InDesign)*: Threaded column grids (single, two-column, and 62/38 golden ratio), optical drop caps, baseline grid snapping, Z-axis layering, and live glyph masking (`/clip`, `/punch`).
- **Local-First Plain Text** *(inspired by Obsidian)*: Every layout directive, scrim, blend mode, and layer assignment lives inline inside portable Markdown files stored locally with zero account lock-in.
- **Procedural Audio-Meditation & Hydrodynamic Tactility**: Real-time, zero-sample DSP synthesis coupled to local solar elevation, breath physics, modal keystroke acoustics, and water-surface ripple dynamics.

---

## 2. Visual Design System, Pigments & Solar Chronometry

### 2.1 Aesthetic Direction
- **Editorial Vellum & Monolith Minimalism**: Replaces clinical `#FFFFFF` / `#000000` screens with warm natural pigments, subtle translucent surfaces (`backdrop-filter: blur(16px)`), and zero-icon ergonomic controls.
- **No Unnecessary Chrome**: Navigation, solar controls, meditation modes, and document switching live in a single slim, responsive top bar (`44px`, `48px` on phones), while Undo, Pages and Add live in the `56px` bottom **Mote Bar**. Everything else about the look of a page is reached by holding or dragging the thing itself (see sections 5 and 6).

### 2.2 Typography & Type Scale

| Role | Font Family | Characteristics & Usage |
| :--- | :--- | :--- |
| **Editorial Prose & Display** | `Newsreader` (Variable Optical Serif, weights `200–800`, italic + regular, `opsz 6..72`) | Body prose (`19px` default, `15px–26px` range), InDesign 3-line Drop Caps (`3rem`), Z +0.5 depth titles (`6xl–7xl`), `/clip` & `/punch` masks (`5xl–7xl` bold/black), and Stillness Mode somatic whispers (italic). |
| **Structural & Slash Syntax** | `JetBrains Mono` (weights `300, 400, 500`) | Top bar micro-controls (`10px–11px`), solar elevation degrees, Z-plane badges, and gesture status pills. |
| **UI Utility Fallback** | `Plus Jakarta Sans` (weights `300–700`) | Dial, sheets, bottom bar, messages, hints and captions. |

**Rendering Polish:**
- `text-rendering: optimizeLegibility`, `-webkit-font-smoothing: antialiased`, `-moz-osx-font-smoothing: grayscale`.
- Custom selection tints: `rgba(226, 184, 135, 0.45)` in Daylight; `rgba(80, 110, 160, 0.50)` in Night.

### 2.3 Atmospheric Modes & Color Tokens

| Mode / Solar Phase | Canvas Base | Canvas Gradient | Primary Ink | Muted Ink | Accent Token | Sunbeam Opacity | Light Angle | Contrast Weight |
| :--- | :--- | :--- | :--- | :--- | :--- | :---: | :---: | :---: |
| **Daylight** *(Static)* | `#FAF3EB` | `175deg: #FAF3EB → #F5E6D8` | `#1E1B18` *(Charcoal Umber)* | `#685F56` | `rgba(226, 184, 135, 0.45)` *(Sunbeam Gold)* | `0.18` | `135°` | `400` |
| **Night** *(Static)* | `#0C0F14` | `180deg: #11151C → #0C0F14` | `#D8DCE3` *(Parchment Mist)* | `#7A8494` | `rgba(42, 52, 70, 0.65)` *(Moonlit Slate)* | `0.08` | `215°` | `350` |
| **Dynamic · Daylight** (`> 25°`) | `#FAF3EB` | `160deg: #FAF3EB → #F4E5D4` | `#1E1B18` | `#685F56` | `rgba(226, 184, 135, 0.35)` | `0.18 × normSun` | `120°–150°` | `420` |
| **Dynamic · Golden Hour** (`8°–25°`) | `#F7EDE2` | `145deg: #F9EFE4 → #EED5BA` | `#221915` | `#785E4F` | `rgba(235, 168, 92, 0.50)` | `0.28` | `105°` | `450` |
| **Dynamic · Dusk / Sunrise** (`-12°–8°`) | `#1B1A24` | `170deg: #261F2C → #161722` | `#E8E2D8` | `#968E9C` | `rgba(196, 130, 110, 0.45)` | `0.15` | `90°` | `380` |
| **Dynamic · Night** (`≤ -12°`) | `#0C0F14` | `180deg: #11151C → #0C0F14` | `#D8DCE3` | `#7A8494` | `rgba(42, 52, 70, 0.55)` | `0.06` | `220°` | `340` |

**Swatches** (for text, fills and gradients) follow the theme, so a note keeps readable colors in Night. The first five are for text on the page (contrast `4.5:1` or more), the others for fills:

| | `ink` | `muted` | `bronze` | `rust` | `moss` | `paper` | `sand` | `rose` | `sage` | `sky` |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| **Day** | Primary ink | `#5C5249` | `#7A4F28` | `#93361F` | `#48542A` | `#FFFBF3` | `#E6CFA9` | `#E3B7A4` | `#BCC5A0` | `#AFC3CB` |
| **Night** | Primary ink | `#A3ACBA` | `#DDB07F` | `#EB9A7E` | `#B4C488` | `#FFFBF3` | `#6B5638` | `#6E4440` | `#4A5738` | `#34495C` |

### 2.4 Solar Elevation Chronometry Math
Local solar elevation angle $\alpha \in [-90^\circ, +90^\circ]$ is recomputed every `60s` from the absolute instant (UTC) and coordinates, with an interactive top-bar override slider (`-60°` Midnight to `+80°` Solar Noon). Coordinates are those of the device time zone's reference city, so no location permission is needed; a zone with no city uses `37.77° N` and `15°` of longitude per hour of standard UTC offset.

With $d$ = days since `2000-01-01 12:00 UTC` (US Naval Observatory low-precision solar coordinates):

$$g = 357.529^\circ + 0.98560028^\circ d \qquad \lambda = 280.459^\circ + 0.98564736^\circ d + 1.915^\circ \sin g + 0.020^\circ \sin 2g$$

$$\varepsilon = 23.439^\circ - 0.00000036^\circ d \qquad \delta = \arcsin(\sin\varepsilon \sin\lambda) \qquad RA = \operatorname{atan2}(\cos\varepsilon \sin\lambda, \cos\lambda)$$

$$H = 15^\circ \cdot (18.697374558 + 24.06570982441908\, d) + \text{longitude} - RA$$

$$\alpha = \arcsin\bigl(\sin\phi \sin\delta + \cos\phi \cos\delta \cos H\bigr)$$

Where $\phi$ is latitude in radians and `normSun = clamp((alpha + 30) / 90, 0, 1)`.

**Phase Mapping Thresholds:**
- `alpha > 25°` → `daylight`
- `8° < alpha ≤ 25°` → `goldenHour`
- `-4° < alpha ≤ 8°` → `dusk`
- `-12° < alpha ≤ -4°` → `sunrise`
- `alpha ≤ -12°` → `night`

---

## 3. Cinematic Boot & Idle Lifecycle (`. mote` Choreography)

Mote opens on black with a single mote of dust in a beam of light, which becomes the period in "Mote." and then the page itself. The timeline lives in `src/utils/openingMotion.ts`; `openingDrawing.ts` draws each frame and `BootChoreography.tsx` plays it.

| Phase | Time Window | Visual & Motion Choreography |
| :--- | :--- | :--- |
| **Phase 1: Drift** | `0.0s – 4.8s` | A soft, streaked shaft of light fades up on black from the top left. One mote of dust, a bent scrap of fibre about 5px long, comes into focus in it. It is carried by slow air at under 30px/s: it lifts, hovers and sinks, tumbling and glinting. The air dies away and the mote stops, turning into a round white period, about 6px across, as it comes into sharp focus. |
| **Phase 2: Word** | `4.5s – 6.3s` | `M`, `o`, `t`, `e` fade in to the left of the dot (`0.16s` stagger, `0.7s` each), forming "Mote." in white Solway Light, while the beam fades out. |
| **Phase 3: Approach** | `6.3s – 8.2s` | The view flies into the period. The letters grow, and the gaps between them grow faster (`zoom^1.45`), so the word parts, and all of it fades out together over the first `0.75s`. The dot stays and grows until it fills the screen. |
| **Phase 4: Page** | `8.2s – 9.1s` | The filled screen fades to the page, its text and the controls. |

- **Dark palettes**: the dot dims from white to the page color as it grows, so the screen never flashes white at night.
- **Reduced motion**: when the device asks for it, "Mote." fades in, holds and fades to the page, with no drift or zoom (`2.4s`).

### Bypass & Replay Controls
- **Immediate Skip**: Clicking/tapping anywhere or pressing `Space` / `Enter` / `Escape` fades to the canvas in `0.3s`.
- **Direct Autostart**: Visiting `?autostart=1` or `#autostart` bypasses the opening entirely.
- **Replay**: Accessible at any time via `Menu → Replay opening`.

### Idle Lifecycle
Activity (`pointermove`, `pointerdown`, `keydown`) resets the idle timer (`idleTimeSec = 0`), polled every `2s`:
- **`0:00 – 2:00` (`0–119s`)**: Completely still canvas; no blinking cursor chrome.
- **`2:00 – 3:00` (`120–179s`)**: Breathing ellipsis (`...`) returns gently near the bottom center (`bottom-16`) as a 1-minute visual anchor.
- **`3:00+` (`≥ 180s`)**: Fades out completely until the canvas is touched again.

---

## 4. Z-Axis Spatial Canvas & InDesign Layering Engine

Mote separates writing from spatial publishing using a **4-Plane Z-Axis Architecture** controlled via inline Markdown directives and the picture dial.

### 4.1 The Four Depth Planes

| Z-State | Layer Name | CSS `z-index` | Behavior & Visual Treatment |
| :---: | :--- | :---: | :--- |
| **Z `-1`** | **Backdrop (Under)** | `1` | Full-bleed background photography, textures, color washes, `/scrim` gradient masks, and CSS `mix-blend-mode`. Opacity shifts to `1.0` when focused (`0.85` ambient). |
| **Z `0`** | **Prose / Inline** | `20` | Primary writing and publishing spread: threaded columns, baseline grid snapping, optical drop caps, surface-tension word drift, and live `/clip` & `/punch` typography. |
| **Z `+0.5`** | **Depth Split** | `10` | Renders oversized display titles (`6xl–7xl`) behind a foreground photo subject cutout (`mix-blend-mode` responsive) while body prose flows cleanly in front. |
| **Z `+1`** | **Overlay (Over)** | `30` | Non-blocking (`pointer-events-none`) floating layer above prose: editorial monogram stamp (`MOTE · 1.0` top-right seal) and user-defined transparent PNG stamps/vector accents. |

### 4.2 Inline Markdown Shorthand & Slash Commands

All layout state lives inside plain Markdown so documents remain portable and readable in any text editor:

```markdown
# Document Title

/scrim [top | bottom | radial | none]
/blend [diff | mult | screen | overlay | normal]

![Alt Text :: under, bleed, dim:35, blur:4, blend:mult](https://...)
![Subject :: depth, cutout:https://cutout.png, dim:25](https://...)
![Monogram :: over, dim:10](https://stamp.png)

/clip SILENCE
/punch LIGHT & SHADOW :: fill:sage

/style quote size:30, color:rust
/page columns:2, fill:sage 40%, fill:texture paper 25%

/text body, dropcap
The morning sun creeps over the [basalt ledge :: color:rust, size:24] without a sound.

![Quarry at dawn :: col:4, span:3, rows:10, down:2, wrap:box, round:12, fill:rust 40%](photo:k3f9a2)

![Circle :: col:5, span:2, rows:5, fill:bronze to rust 135deg](shape:circle)

/text quote
Space was never empty.
```

**One attribute grammar everywhere**: comma-separated `name` or `key:value`, split at the first `:`. A comma inside a value is `%2C` and `]` is `%5D`. Unknown attributes are kept as written, and an edit rewrites only the attributes it changes. Only `fill` may be repeated, once for each layer.

| Line | Meaning |
| :--- | :--- |
| `/text <style>, <attrs>` | Look of the block that starts on the very next line. The style name may be left out. |
| `/style <style> <attrs>` | Changes a style for the whole note. |
| `/clip <words> :: <attrs>`, `/punch <words> :: <attrs>` | Large words (section 4.3), with `fill:<layer>` and `here`. |
| `/page <attrs>` | The first one holds the settings of the note: `fixed` (section 4.5), `columns:1\|2\|3\|62/38`, `guides:16\|24\|32`, `fill:<layer>`. Each later one starts a new page there, with its own `columns` and `fill`. `layout:cover\|opener\|story\|essay\|quote` says which starter layout was chosen, and `text:middle\|bottom` where text that does not fill its first page stands (section 4.6). `numbers` and `running` (or `running:<words>`) in the first one count for the whole note, and `off` in a later one hides them there (section 4.7). `auto`, `look`, `held` and `keep` belong to Auto Arrange (section 4.6.1). |
| `[words :: attrs]` | The look of some words. `**bold**` and `*italic*` stay ordinary Markdown. |
| `![alt :: attrs](url)` | A picture. `photo:<id>` is a photo stored on this device. `shape:box`, `shape:circle` and `shape:line` are drawn instead and take the same attributes. |

- **Styles**: `headline`, `intro`, `body`, `quote`, `caption`, `byline`. Text without a `/text` line is body.
- **Text attributes**: `size`, `weight`, `lines`, `letters` and `words` (space between letters and words, in em), `align`, `color:<swatch>`, `dropcap` / `dropcap:off`, `fill:<layer>`. Words allow `size`, `weight`, `letters`, `words`, `color`, `fill` and `turn`.
- **Angles**: `turn:<degrees>` turns the whole frame with everything in it, `tilt:<degrees>` what is in it while the frame stays straight. Clockwise, from `-180` to `180`, to a tenth of a degree, left out when straight. Both may be set together. Pictures and `/text` lines take both, shapes and `[words :: turn:-8]` only `turn`, and `/style` neither (section 4.8).
- **Fill layers**, bottom first: `fill:rust`, `fill:sand to rose 160deg`, `fill:texture linen` (`paper`, `linen`, `grain`, `halftone`) or `fill:<picture url>`, each with an opacity at the end when it is not full, as in `fill:rust 40%`. They show through letters, lie over a picture, fill a shape, or lie behind the whole page. A single full color on text is written as `color:`.
- **Marks of a layout**: `by:layout.<note>.<sums>` and `was:<attributes>` on a `/page`, `/text` or picture line say what a starter layout wrote there and what stood there before, so that another layout can take back exactly that (section 4.6). Nothing is drawn for them, and a line on which nothing else is left goes away.
- **Lookalikes stay text**: a line such as `/page is a word`, or brackets without a known attribute, is ordinary prose. Only a line that is nothing but a picture is a picture, so a picture followed by words stays text. Addresses may hold balanced parentheses.
- **Raw Edit is stored byte for byte.** A look at the page without a change leaves the source as it is.

**Image Directive Parser Rules (`![alt :: attr1, attr2](url)`):**
- **Plane selectors**: `under` / `backdrop` / `z:-1` → `-1`; `depth` / `split` / `z:0.5` → `0.5`; `over` / `overlay` / `z:1` → `1`; omitted → `0`.
- **Modifiers**:
  - `bleed`: Full-bleed edge-to-edge coverage.
  - `dim:<0-100>`: Reduces image opacity to `(100 - dim) / 100`.
  - `blur:<px>`: Applies Gaussian `filter: blur(Npx)`.
  - `blend:<diff|mult|screen|overlay>`: Applies CSS `mix-blend-mode`.
  - `cutout:<url>`: Registers foreground subject cutout for `Z +0.5` depth splitting.
- **Placed pictures**: A picture with `col`, `span`, `rows` or `page` sits on the page grid, on any plane. A picture line without them on the text plane is a picture as wide as the text; on `under` / `over` it stays a full backdrop or stamp.
  - `col:1-6`, `span:1-6`, `rows:n` (24px each), `down:n` rows below the top of the following paragraph. Decimals are allowed off the grid.
  - `wrap:jump` (text above and below, the default), `wrap:box` (text beside it), `wrap:outline` (text follows the subject; shown as `box` on the scrolling page).
  - `page:n` and `row:1-33`: the place on a fixed page, counted within its section. `row` counts from the top of the paper, `down` does not apply there.
  - `fit:cover|contain`, `crop:x/y` in percent, `zoom:n`, `round:<px>|full`, `line:<px>`, `snap:off`, `scrim:bottom|top|radial` (that part fades into the color of the paper).
- **Directive Isolation**: When rendering the formatted editorial view, `# Title`, `/scrim`, `/blend`, `/clip`, `/punch`, `/text`, `/style`, `/page` and layered `![...]` lines are parsed into structured plane assets and stripped from body prose paragraphs so no raw syntax leaks into the spread. A `# Title` with a `/text` line right above it is also shown on the page.

### 4.3 Live Glyph Masking (`/clip`, `/punch`) & Pan-Inside-Glyph
- **`/clip <TEXT>` (Text Fill)**: Renders the active backdrop photograph strictly inside live letterforms via `background-clip: text`, `-webkit-text-fill-color: transparent`, and `background-size: 200%`.
- **`/punch <TEXT>` (Stencil Window)**: Renders an editorial card (`#EDE2D4` Day / `#181E29` Night) with high-contrast knocked-out typography using `mix-blend-mode: difference` against the canvas base color.
- **Pan-Inside-Glyph**: Dragging across a `/clip` heading captures the pointer and smoothly pans the internal image texture (`clipPan.x`, `clipPan.y` clamped to `0%–100%`) while the words remain stationary.
- **On the page**: Both stand at the top of the page. Moving one down puts its line between two paragraphs and adds `here`, so it is drawn where the line is. It never comes between a wrapped picture and its paragraph.
- **Fill**: `fill:` layers replace the page photo in `/clip` letters and the card color of `/punch`. Holding the words opens their dial (section 6.1).

### 4.4 Columns, Picture Grid, Guides & Drop Caps
- **Columns** (`/page columns:`): `1` is a centered measure (`max-w-2xl`). `2` and `3` balance the text across CSS columns with a hairline between them. `62/38` splits the blocks over two uneven columns. A headline, intro or byline at the top runs across all columns. Columns also show on a phone.
- **Picture grid**: Six columns with `12px` gaps and `24px` rows, inside the text column. Moving or resizing a picture snaps to it. The grid is drawn only while a picture moves and when snapping changes. **Triple-tapping a picture turns snapping off or on** for that picture (`snap:off`), as does Frame → Snap.
- **Wrapping**: `wrap:box` floats the picture on the side with less text room, with `shape-outside` keeping lines above it full width. With less than 1.5 grid columns left beside it, the text goes above and below instead.
- **Baseline guides** (`/page guides:`): Horizontal rules every `16px`, `24px` or `32px`.
- **Drop caps**: On the first body paragraph unless `dropcap:off`, and on any paragraph with `dropcap`. Never on a list or a quote with a mark at its start, and on a page with a layout not by itself on a paragraph under `110` characters.

### 4.5 Fixed Pages (`/page fixed`)
- **Pages**: Paper of `528×792px` (2:3, 5.5 × 8.25 in) with side margins of `36px` and `48px` above and below, next to each other in one row. The row is laid out at that size and shown smaller or larger as a whole, so **lines break the same on every screen**.
- **Flow**: Each section is one block of CSS columns as wide as all its pages. The browser breaks the lines, moves them on to the next column and adds pages as needed. Invisible pairs of floats (`pageFlow.ts`) cut out the margins, a head that runs across all columns, pictures and drop caps. The paragraphs are the same elements as on the scrolling page, so the caret, the keyboard and every gesture work alike.
- **Columns**: One of `456px`, two of `219px`, three of `140px`, or `264` and `174px` for `62/38`, with `18px` between them.
- **Alignment**: Text is justified only on pages of one column without a picture beside the paragraph. With two or more columns, and beside a picture, it is left-aligned with hyphens, which leaves no rivers. An explicit `align` always wins. `text-wrap: pretty` avoids a last line of one word where the browser can.
- **Drop caps** take the measured width of the letter with its quotes. A column with less than `64px` left beside the letter has none. A letter with a tail that reaches the fourth line, as in Q or Ç, keeps that line free too.
- **Type**: Body `19/24px` on the rows of the page. Paragraphs are told apart by an indent. `/style` lines change the sizes as usual.
- **Pictures** with `page` and `row` stay where they are, and text of every column flows around them. Text runs on the wider side of a picture in each column and jumps where less than `72px` is left. `wrap:outline` reads the outline from a small copy of the frame, with `12px` around it, so it follows circles and cut-outs. When the frame turns, the outline is worked out from that same copy, so it is there at once at every angle. Something round stays as it is while it turns, and so does the text beside it. Pictures without a place are as wide as their column, until they are moved. A new picture is half as wide as the page, with text beside it. **Wrap** never changes the size of a picture on pages.
- **Turning a note into pages** gives a picture that has text beside it a place on the page where its paragraph starts, on pages of one column. One Undo restores the exact source, and so does going back to Scrolling when nothing else changed, also after a restart.
- **Views**: One page on an upright phone. Two side by side from `900px`, and on a sideways phone from `560px`. Turning the phone keeps the page. Of two pages, the one touched or gone to last is the active one: Add, the Pages sheet and its columns apply to it, and the sheet names it. Swiping is the browser's own scrolling, which stops at every page.
- **Phone held sideways**: The whole spread fits the screen. The bottom bar stands beside it and the top bar is hidden. The arrow in the corner, "Show the top bar", brings it back.
- **Typing on a phone**: The pages grow until the text is at least `16px` on the screen, with the line above the keyboard, and shrink again afterwards. Only the scale changes, so no line breaks differently. The page waits for the last tap and up to `300ms` for the keyboard, and moves once.
- **Touch areas** of handles and small pictures stay `48px` on the screen at every scale.
- **Colors**: Paper and desk have their own Day, Night and Solar tones, with a soft shadow around the paper and a fold between two pages.
- Browsers that can't flow text this way keep the scrolling page and say so. The note is not changed.

### 4.6 Starter Layouts
**Layout**, on the page dial and in the Pages and Add sheets, turns a plain note into magazine pages in two taps. A layout is a function from a note to a note (`layouts.ts`). It writes `/page` and `/text` lines and the place of pictures, and never changes or reorders words. It is one step to undo. On the scrolling page it also turns the note into pages.

| Layout | What it does |
| :--- | :--- |
| **Cover** | The first picture fills the page under a soft edge as high as the words. Headline up to `100px` and byline at the bottom. Without a picture, the page has a color. The rest of the text starts on the next page as a two-column story, but one short paragraph stays on the cover. |
| **Feature opener** | A picture from edge to edge at the top, then headline, byline and intro, then two columns. An upright picture gets a taller frame. Without a picture the headline is larger. |
| **Two-column story** | Headline, byline and a short first paragraph across both columns, a drop cap, and the first picture in the second column on the last lines of the page. |
| **Photo essay** | One picture from edge to edge on each page, high and low in turn, with its caption and the text up to the next picture. The picture is as tall as the text leaves room for, so that no page is nearly empty. |
| **Quote page** | One quote, up to `62px`, a little above the middle of a tinted page. A quote from the middle of the text gets a page between the text before and after it, and the first picture goes on the cover before it. A headline, byline, caption or list is never the quote. |

- **Headline**: The first headline, or else the title, or a short first line. Its size is the largest from a fixed set at which no word breaks and the lines are not too tall. Sizes that a person chose stay.
- **Styles**: Paragraphs in quotation marks become pull quotes, `— Name` or `By Name` below them a byline, and a short line below a picture a caption. Text that already has a style keeps it.
- **Pictures**: Crops of upright pictures favor the upper part, where faces are. A caption stays right below its picture, or right above it where the picture ends the page. Pictures that a layout does not use are left alone.
- **Changing the layout**: Any layout after any other gives the same result as on the note without one. Each line that a layout writes carries a mark (section 4.2) with a short sum of every attribute it set and what stood there before. The next layout first takes back exactly the attributes that still fit their sum. What a person changed since no longer fits and stays, as does everything without a mark. A picture that a layout moved goes back only while it still stands next to one of the blocks it was put between. A page that a layout added is joined again, unless a person changed it: then it stays and is laid out by itself from then on.
- **Edge to edge**, a picture shows without its round corners, line and fit. They return with the next layout.
- **Old backdrops** (`under`, `depth`) become the picture of the layout, clear and without fade, blur and blend. `/scrim` lines stay in the note and draw no wash on pages with a layout. `/clip` and `/punch` words at the top are the name of the magazine on a cover, and a small line above the headline elsewhere.
- **Missing pictures**: A layout that wants a picture shows **Add picture** where there is room. It is only on the screen. The button is low in the frame, `44px` tall. The picture then goes into its place, also with Add → Picture.

### 4.6.1 Auto Arrange
`auto` on the first `/page` line makes a note arrange itself (`autoLayout.ts`). It is on in new notes. Older notes are without it until it is turned on, in the Pages sheet or with **Auto** in the Layout sheet. Each part of the note gets the first look that fits:

| What is in it | Look |
| :--- | :--- |
| One quote, with at most a title, a name and a picture | Quote page |
| No picture, and less than `450` characters | Plain page |
| No picture, and more text | Two-column story |
| One picture, a title and at most one paragraph under `170` characters | Cover |
| Up to `450` characters for each picture | Photo essay |
| A picture before longer text | Feature opener |
| Pictures further down in longer text | Two-column story. A picture on a later page stays between its paragraphs |

- **When**: After each change, as part of the same step to undo. Never while something is typed or held, or while a dial, sheet or panel is open. Putting the keyboard away ends typing. A note that is opened stays as it was left, and so does one after Undo.
- **What a person arranges stays**: A picture that was moved, sized, turned or framed gets `keep`, and so does text that was made plain or whose drop cap was changed. The pages it stands on keep their look (`held:<layout>`, with `split` on a page that goes back to the others once the picture is given back) while the rest goes on arranging itself. Columns and fills that a person chose stay too (`keep` on the `/page` line). Zoom and crop inside a frame do not take a picture out of the layout.
- **Giving back**: **Wrap → Arrange again** on the dial of such a picture, or **Effects → Clear** on text.
- **Choosing a look**: A layout that is picked while it is on stays (`look:<layout>`) and is arranged anew with each change. **Auto** leaves the choice to the rules again.
- **Turning it off** (`auto:off`) changes nothing on the page. What is moved from then on also has `keep`, for when it is turned on again.
- **Adding**: Several pictures can be picked at once, or dropped on the page. In a story or an opener they go to the words in view, elsewhere to the end of the page.

### 4.7 Page Numbers & Running Titles
- They stand in the bottom margin and are not part of the text. The number is on the outer side of its page, as the pages are paired, and the title on the inner side: with a cover, odd numbers are on the right, as in a printed magazine. Without one, page 1 is the left page of its pair, so odd numbers are on the left.
- The running title is the title of the note, or its first headline when it has none.
- Covers and quote pages have none, and neither do pages with a picture over that margin. Those still count.
- With a cover, the first page stands alone on the right, so pages 2 and 3 are seen together. Without one, pages 1 and 2 are.
- The first layout of a note turns both on. Pages sheet → Page numbers: Off, Number or With title.

### 4.8 Angles
Words and pictures can stand at any angle, together with their frame (`turn`) or inside it (`tilt`).

- **Turned pictures**: The place on the grid is that of the straight frame, which turns about its middle. On fixed pages the lines follow the sides of the turned frame with `12px` between them, and on the scrolling page the same with `shape-outside`. `wrap:jump` keeps the whole height of the turned frame free. The corner handles grow the frame along its own sides, and the corner across stays where it is. On fixed pages such a frame may start up to one column outside the margins, and it ends at the edge of its page. No other page shows it, also in the Pages sheet and in a PDF. Moving it up or down leaves it in its place across, also between the lines of the grid. Without a place, in a column, it gets as large as the column allows. From edge to edge (`bleed`) a frame does not turn.
- **Tilted pictures** are enlarged just enough that no corner of the frame stays empty. Crop and zoom go on top, and a drag inside goes the way of the finger. With `fit:contain` the picture keeps its size.
- **Turned paragraphs** keep the width of their column for breaking lines and turn about the middle of their words. They stand in one piece, never break over a page or column, and keep the height free that they reach, so they cover no other line. Sideways they may reach into the margin, but not over the edge of the page. One that is too large for the page at an angle is left as it was, and a message says so. If its words get too many later, it stands straight.
- **Tilted paragraphs**: Text has no visible frame, so inside its frame means between the sides of its column. The lines get shorter until the tilted words fit there.
- **Turned words** in a line stand in one piece and turn about their middle. The line keeps its height as long as they touch no other line. From there on it gets just as much room above and below as they need, which grows evenly with the angle. Words that were turned together are turned on together. More words than fit in a line are turned as the paragraph.
- **While it is typed in**, turned text stands straight in the same place. Taps, marks, the dial and dragging the spacing work on it as it stands, along the turned line.
- An angle belongs to its paragraph: `Enter` starts a straight one, another style keeps the angle, and Clear takes it away. Starter layouts leave angles alone. The PDF shows them as the screen does.
- **Light snap** (`angles.ts`): The angle that is shown is a function of the angle of the finger alone. Within `4°` of every `15°`, and `6°` of straight and upright, it bends smoothly toward that angle and rests on it for `1.5°` or `2.2°` to each side. It never jumps or turns back, so every angle can be reached. With `snap:off` on a picture nothing pulls.

---

## 5. Inline Editing & Gesture Text Selection Model

Mote opens directly into the **Formatted Editorial View** (with a one-tap `Raw Edit` toggle to edit the full Markdown). A paragraph is idle until it is tapped, which leaves holding and sliding free for the dial. Only the paragraph being typed in is `contentEditable`.

### 5.1 Gesture Contract

| User Gesture | Detection Criteria | Result |
| :--- | :--- | :--- |
| **Tap text** | Press and release without moving | The paragraph becomes editable, with the caret where the tap landed. It turns idle again when focus leaves it. On Android typing starts `400ms` later, when no second tap follows, so a double tap does not flash the keyboard. |
| **Double-tap text** | 2nd tap within `400ms` | Selects the word. With a finger this ends typing. The time is when the finger touched, not when a busy phone gets to it. |
| **Triple-tap text** | 3rd tap within `400ms` | Selects the sentence, with all its closing dots, marks and quotes. |
| **Triple-tap selected text** | On a selected sentence | Selects the paragraph. |
| **Drag selected text sideways** | Movement `> 8px` | Changes the space between letters for one word, between words for more. The selection stays, so it can be dragged again. |
| **Drag selected text up or down** | More than one word selected | Changes the space between the lines. |
| **Two fingers sideways on a paragraph** | A step every `60px` | Snaps the alignment: to the right left → center → right, to the left right → center → left. Justified text goes to the center first. |
| **Hold** | `380ms` with movement `< 8px` | Opens the dial for the word, picture or page under the thumb. Moving sooner is a normal scroll. |
| **Hold, then slide level** | First `16px` inside the spacing lane (section 6.1) | The dial fades and the slide changes the spacing, in one motion. |
| **Hold a selection** | Hold that starts inside selected text | Opens the dial for exactly that text. |
| **Hold while typing** | Hold in the focused paragraph | Ends typing and opens the dial, too. With a mouse, a press outside a selection is for selecting. |
| **Tap a picture** | | Selects it and shows two corner handles (`48px` touch area). Over a picture behind text, a touch on a word is for the word, and a touch where there is no word is for the picture. Inside its frame the picture takes every touch. |
| **Drag a selected picture or handle** | Movement `> 8px` | Moves or resizes it. More fingers coming or going do not end the drag. An unselected picture scrolls with the page. |
| **Double-tap a picture** | 2nd tap within `400ms` | Goes inside the frame: dragging moves the picture, the corner handles and pinching zoom it. A tap outside leaves. |
| **Triple-tap a picture** | 3rd tap within `400ms` | Turns snapping to the grid on or off, and changes nothing else. |
| **Drag the round handle** | Below a selected picture as it stands on the screen, or above it or in it where there is no room | Turns the frame around its middle, with everything in it, counted from where the finger began. A finger that starts within `35°` of straight up or down scrolls the page instead. A tap on the handle counts for the picture. Inside the frame (after a double tap) it turns the picture. A pill names the angle. |
| **Twist two fingers on a selected picture** | More than `6°` | Turns the frame. Inside it, the picture turns and zooms at once. |
| **Swipe on fixed pages** | Sideways, at once | Turns the page, or both pages of a view. |
| **Drag a picture to the side of the screen** | Rest within `30px` of the side for `500ms`, on fixed pages | Turns the page under the picture. Letting go puts it there, also in another section. No page goes away meanwhile. |
| **Tap an empty fixed page** | | Starts a paragraph there. |
| **Tap the page below the text** | On fixed pages | Puts the caret at the end of the text. |
| **Enter while typing** | On fixed pages | Starts a new indented paragraph, at the start of a paragraph an empty one above it. One left empty leaves nothing behind. At the end of a headline, byline, intro, caption or quote, the new paragraph is body text. `Backspace` at the start joins it to the one before. In the scrolling view, one Enter is a line break and a blank line starts a paragraph. |
| **Pull down at the top** | Drag down from the top of the page | Rests the page `40%` lower, within reach of the thumb, until it is scrolled or tapped. |
| **Mouse** | | Click and drag work as in any editor. An unmoved hold or a right-click opens the dial, also on empty page. |
| **Keyboard** | `Tab`, `Shift+F10` or the Menu key | Focus on text starts editing; the key opens the dial for what is in focus, or for the page. On fixed pages, arrows, `Page Up/Down`, `Home` and `End` turn the page when nothing is in focus, and arrows take a selected picture past the side to the next page. |

**No phone menu**: Android shows its Cut/Copy/Paste menu and handles whenever the browser itself has text selected. So words chosen with a finger are only marked (`mote-choice` highlight, or boxes where a browser has no highlights), and the page's own selection stays empty:
- The second and third `touchstart` of a multiple tap are prevented, as are `selectstart` under a finger and `contextmenu` and `dragstart` by touch, everywhere on the page.
- If a range appears anyway, it becomes the mark and the browser's own is removed at once, but not while the keyboard composes or changes text.
- Raw Edit, fields, the mouse and the keyboard keep their own selection and menus.

**Cut, Copy, Paste and Angle** stand in a row above the bottom bar or the keyboard (`48px` tall), once the taps are over. Angle opens the angle strip (section 6.3) for the marked words. With only a cursor there is just Paste, until something is typed. Copy writes plain words. Pasting them back inside Mote keeps their formatting. Words put into formatted text take over its look. Bold, italic and color end before a paragraph break and begin again after it, and joining two paragraphs makes them one again. Each is one step to undo. Where the browser refuses the clipboard, a message says so and names the keyboard's paste button. Typing, on the screen or on a real keyboard, replaces marked words.

Word, sentence and paragraph boundaries are found in the visible text, with Unicode word characters `[\p{L}\p{N}_'-]`.

**Hints** fade in at the bottom, above the on-screen keyboard, `400ms` after the last tap, and name the next step. A long one wraps, and it moves to the top when it would cover the line being typed. Each is shown once ever:
- After the caret: "Double tap to select the word"
- After a word: "Triple tap to select the sentence"
- After a sentence: "Triple tap again to select the paragraph"
- Inside a picture: "Drag to move the picture, corners to zoom"
- After turning a note into pages: "Swipe to turn the page"
- After adding a picture on a page: "Drag it to the side of the screen for another page"

### 5.2 Undo
One history of whole-note source text covers typing, layout and Raw Edit, so Undo restores the exact source. Typing in one paragraph is grouped until a `1s` pause, another paragraph or `40` characters. A dial gesture, a drag, a turn, or a change in the Fill panel is one step. `Ctrl/Cmd+Z`, `Shift+Z` and `Y` and the phone keyboard's own undo use the same history, which starts over when another note is opened.

### 5.3 Background vs. Prose Pointer Arbitrage
- The hydrodynamic `<canvas>` uses `pointer-events: none` so it **never** intercepts text clicks, drags, or hold gestures.
- Background pointer-downs on the spatial canvas container inspect `e.target`: if the user taps an editable paragraph, `<textarea>`, `<input>`, or `<button>`, ripples are ignored; if they tap open canvas space, a radial water ripple and soft water-drop sound are emitted immediately.

---

## 6. Mobile-First Ergonomics: Dial, Bottom Bar & Haptic Language

### 6.1 The Dial
Holding text, a picture, large words or empty page opens a dial of up to six wedges with the thumb in its middle (outer radius `140px`, hub `42px`). Where a whole circle has no room it becomes the part that faces the page: a half dial at a side, a wider arc (`170px`) at the top or bottom, and a quarter (`200px`) in a corner. The choice follows the direction from the point where the thumb went down, and only after it has moved `42px`, so no wedge opens under the thumb.

- **Slide and release** on a wedge to pick it. A wedge with options shows them in place, ready to tap.
- **Release without moving** keeps the dial open for tapping.
- **Rest `180ms` on Size or Spacing, then circle** to change the value live, clockwise for more. The dial fades so the page can be seen.
- **Slide level on text** to change the spacing instead. On a whole dial this lane is the seam between two wedges, `12°` to each side of level. Elsewhere it is only a side without wedges, up to `30°`. The way to every wedge keeps `18°` free of it. Small marks on the hub show where a lane is.
- **The hub** names what is chosen. A tap on it goes back or closes.
- **All text of a style** (`/style`): in Style, the style in use reads "All Body", "All Quote" and so on.

| Dial | Wedges and options |
| :--- | :--- |
| **Text** | **Style** (six styles) · **Size** (Smaller, Bigger, Lighter, Bolder, Reset) · **Spacing** (Lines, Letters and Reset for a word; Lines, Words and Letters for more) · **Align** (Left, Center, Right, Justify, Angle) · **Fill** · **Effects** (Bold, Italic, Drop cap, Clear) |
| **Picture** | **Fit** (Fill frame, Whole, Move inside, Bigger, Smaller, Reset) · **Wrap** (Beside, Above and below, on fixed pages also Outline) · **Layer** (In text, Behind, In front, Fade, Blur, Blend) · **Fill** · **Frame** (Square, Rounded or Circle, whichever two are not in use, Line, Angle, Snap, Soft edge) · **Swap** (From phone, From address, Describe, Remove) |
| **Shape** | **Fill** · **Wrap** · **Layer** (without Blur) · **Frame** · **Shape** (Box, Circle, Line, Describe, Remove) |
| **Large words** (`/clip`, `/punch`) | **Words** · **Fill** · **Move** (Up, Down) · **Remove** |
| **Page** | **Picture** · **Shape** (Box, Circle, Line) · **Fill** · **Columns** · **Grid** · **Layout** (opens the sheet with small drawings of all five) |

**Access**: The dial is a `menu` of `menuitem` / `menuitemradio` wedges, and live values are `slider`s. Arrow keys move, `Enter` picks, `Escape` goes back and then closes, and focus returns to where it was. Reduced motion is respected.

### 6.2 The Fill Panel
Fill opens a panel in the lower part of the screen, above the Mote Bar, with what is being filled still in view.

- **Layers**: A strip of chips, bottom layer first, and `+` for a new one. **Lower**, **Higher** and **Remove** act on the chosen layer.
- **Kinds**: **Color** (ten swatches), **Gradient** (six ready pairs, or two swatches and a turn of `45°`), **Texture** (drawn by the app, nothing is downloaded) and **Photo** (from the note, the phone or an address). A choice replaces the chosen layer. A texture is see-through, so it goes on top of a color or photo instead.
- **Opacity**: Shows live and is saved on letting go. New layers over pictures and behind the page start see-through.
- **Done**, `Escape` or a tap on the page closes it.

### 6.3 The Angle Strip
**Angle** on the dial (Align for text, Frame for pictures and shapes) or beside Cut, Copy and Paste opens a low strip above the Mote Bar, with what is being turned in view above it.

- **Ruler**: Drag it sideways with one thumb, `5px` for a degree. The angle stands in the middle, to a tenth of a degree below `10°`. Long ticks and numbers stand every `15°`, where it settles lightly. It shows live and is saved on letting go.
- **Frame | Words** for a paragraph and **Frame | Picture** for a picture say what turns. Marked words, shapes and pictures from edge to edge have only one angle. For a picture, the handles go along with the switch.
- **On a phone held sideways** the strip fills the width between the buttons at the sides, most of it for the ruler. The page moves up when what is turned would be under the strip, and back when it closes.
- **Reset** makes that part straight. **Done**, `Escape` or a tap on the page closes the strip.
- The ruler stands above the buttons, and on a phone held sideways in one line with them. It is a `slider` with a spoken value. Arrow keys turn by `1°`, with `Shift` by `15°`.

### 6.4 The Mote Bar
A `56px` bar at the bottom, plus the safe area, with three words and no icons:

```
┌──────────────────────┬──────────────────────┬──────────────────────┐
│         Undo         │        Pages         │         Add          │
└──────────────────────┴──────────────────────┴──────────────────────┘
```

- **Undo**: Tap to undo, hold to redo.
- **Pages**: A sheet with the view (Scrolling or Pages), columns and guides. On fixed pages the word is followed by the page in view (`2 / 5`), and the sheet starts with small copies of all pages to go to, **Add page** (after the section in view, with the same look) and **Join to the one before**. Columns apply to the section of the active page, and the sheet says for which pages that is. **Layout** (section 4.6) and **Save as PDF** (section 9) stand above the choices, and first of all on a phone held sideways. Fixed pages also have **Page numbers** (section 4.7), and dark pages **Paper in the PDF**.
- **Add**: A sheet with Picture, Text, Page (on fixed pages), Layout, Shape, Photo text (`/clip`), Cut-out text (`/punch`) and Show title.

### Haptic Vocabulary (`navigator.vibrate` on Web / `VibrationEffect` on Native Android)
| Interaction | Pattern |
| :--- | :--- |
| Moving across wedges, one step of a live value or of spacing | `4ms` |
| Picture snaps to a new place, an angle settles on a multiple of `15°`, alignment snaps, a dial level opens, Undo | `8ms` |
| Live value or spacing takes over | `12ms` |
| Dial opens, word selected, Redo by holding | `14ms` |
| Sentence selected | `18ms` |
| Paragraph selected | `25ms` |
| Snapping turned on or off | `[12, 40, 12]ms` |

### Responsive Viewport & Android Frame Preview
- **Unified Top Bar**: Consolidates Meditation controls (`Stillness`, `Drift`, `DSP On`) on the left and Atmospheric controls (`Solar Pill + Angle`, `Day | Night | Solar`, `Full / Phone`, `Menu`) on the right. On phones the bar is `48px` tall and holds `Stillness`, `Drift`, `Day | Night | Solar` and `Menu`, each at least `44px` tall and whole down to `360px` wide. The sun position and sound are in the Menu there.
- **Phone Frame Simulator**: Desktop users can toggle `Full / Phone` to preview the live workspace inside a `390×812px` rounded Android bezel (`rounded-[44px]`, top camera pill) with all interactions intact.

---

## 7. Surface Tension Typography (Water Ripple Physics)

Tapping open canvas space emits radial hydrodynamic waves across the surface where prose blocks behave like rigid cedar leaves floating on water—shifting strictly in `(X, Y)` coordinate space so vector font edges remain razor-sharp.

### 7.1 Mathematical Constants & Wave Equation
- **Wavefront Speed**: $v = 350\text{ px/sec}$
- **Ripple Lifespan**: $T_{\max} = 2.5\text{ s}$ (pruned automatically every `1s`)
- **Wave Ring Thickness**: $w = 60\text{ px}$
- **Inner Micro-Tracking Zone**: $R_{\text{inner}} = 80\text{ px}$
- **Outer Swell Zone**: $R_{\text{swell}} = 280\text{ px}$
- **Displacement Bounds**: $d_{\min} = 1.5\text{ px}$, $d_{\max} = 4.5\text{ px}$, clamped total vector magnitude $\le 6.0\text{ px}$.

For each active ripple $r$ at elapsed time $t = (\text{now} - r.\text{startTime}) / 1000$:

1. **Critically Damped Decay**:
   $$D(t) = e^{-2.2t} \cdot r.\text{amplitude}$$

2. **Inner Zone Micro-Glyph Tracking Expansion** ($d < 80\text{px}$ and $t < 0.8\text{s}$):
   $$\Delta\text{tracking} += \left(1 - \frac{d}{80}\right) \cdot 0.04\text{em} \cdot D(t)$$

3. **Swell Zone Rigid-Body Drift** ($|d - v t| < 60\text{px}$ and $d \le 280\text{px}$):
   $$P = \cos\!\left(\frac{|d - v t|}{60} \cdot \frac{\pi}{2}\right), \quad \rho = \max\!\left(0, 1 - \frac{d}{280}\right)$$
   $$I = P \cdot \rho \cdot D(t), \quad \Delta r = \bigl(1.5 + 3.0\rho\bigr) \cdot I$$
   $$\Delta x += \cos(\theta)\cdot\Delta r, \quad \Delta y += \sin(\theta)\cdot\Delta r$$

### 7.2 Visual Caustics & Typing Guardrail
- **Canvas Rendering**: Draws expanding primary caustic rings (line width $3.5 \cdot D(t)$), trailing inner swell rings ($R - 25\text{px}$), and subtle initial impulse pools ($t < 0.4\text{s}$), tinted warm gold in Daylight and ice-blue in Night.
- **Active Typing Suppression**: Every keystroke sets `isTyping = true` for `450ms` (debounced). While `isTyping` is true, `calculateRippleImpact` immediately returns zero displacement so fast typing never jitters or distorts layout.

---

## 8. Procedural Audio & Meditation Architecture (DSP)

Mote includes a **zero-sample procedural Web Audio synthesis engine** (zero external MP3/WAV assets) initialized lazily on first user gesture.

### 8.1 Solar-Reactive Musical Scales & Timbres
MIDI-accurate pitch engine ($f = 440 \cdot 2^{(\text{midi} - 69)/12}$, where $A4 = 440\text{ Hz}$ and $C4 \approx 261.63\text{ Hz}$):

| Solar Phase | Musical Scale | Base Octave | LPF Cutoff | Oscillator Wave | Binaural Carrier ($f_0$) |
| :--- | :--- | :---: | :---: | :---: | :---: |
| **Daylight / Golden Hour** | **F Lydian** (`F, G, A, B, C, D, E`) | `3` | `650 Hz` | `triangle` | `136.1 Hz` *(Om)* |
| **Dusk / Sunrise** | **D Dorian** (`D, E, F, G, A, B, C`) | `3` | `450 Hz` | `sine` | `108.0 Hz` |
| **Night** | **A Aeolian Pentatonic** (`A, C, D, E, G`) | `2` | `280 Hz` | `sine` | `96.0 Hz` |

### 8.2 Signal Graph

```
[Osc Left (f0)] ────▶ [StereoPanner (-1)] ──┐
                                            ├──▶ [droneGain] ──▶ [LPF Q=2.0] ──┐
[Osc Right (f0+Δf)] ─▶ [StereoPanner (+1)] ─┘                                  │
                                                                               ├──▶ [masterGain (0.7)] ──▶ Destination
[Pink Noise 5s Loop] ─▶ [Bandpass Q=1.8] ──────▶ [windGain] ───────────────────┤
                                                                               │
[Transient Voices: Rhodes / Marimba / Droplet / Granular Chimes] ──────────────┘
```

### 8.3 Stillness Mode (Stress Relief & Somatic Awareness)
- **Binaural Entrainment**: Phase-locked stereo oscillators separated by $\Delta f = 6.0\text{ Hz}$ (**Theta** wave entrainment; drone gain `0.22`, wind base gain `0.12`).
- **Breath-Coupled LFO**: A `5.5s` sinusoidal breath cycle computes `breathRatio` $\in [0, 1]$, driving:
  - Visual `. mote` breathing ring (`scale(0.8 + 0.4 * breathRatio)` + glow) and `inhale · expansion` / `exhale · release` prompt.
  - Drone LPF modulation (`200 Hz → 650 Hz`, smoothing $\tau = 0.08\text{s}$).
  - Pink-noise breath wind bandpass (`250 Hz → 600 Hz`) and amplitude (`0.04 → 0.16`).
- **Neutral Top-Down Somatic Scan**: Cycles every `18s` with smooth opacity/vertical fades (`1.2s`) using non-presuppositional language:
  1. *"Notice how your body feels, starting from your head, moving down to your neck, jaw, and shoulders."*
  2. *"Acknowledging how it feels as you scan from your shoulders to your back and hips, legs, calves, and feet."*
  3. *"Observe your body resting as a whole, simply noticing the rhythm of your breath moving in and out."*
- **Water Release**: Submitting a stressful thought spawns individual character particles (`Newsreader italic`) that detach from the center, drift upward with slight random horizontal velocity and golden shimmer dots over `2.8s`, emit a `1.2`-amplitude water ripple, and trigger a staggered harmonic triangle-wave chime (`528, 660, 792, 1056 Hz`, `70ms` spacing, `1.2s` exponential decay).
- **Layout Protection**: Activating Stillness or Drift dynamically shifts `<main>` top padding (`pt-64 sm:pt-60`) so meditation overlays never collide with `/clip` titles or prose.

### 8.4 Drift Mode (Open-Monitoring Brainstorming)
- **Binaural Entrainment**: $\Delta f = 10.5\text{ Hz}$ (**Upper Alpha** entrainment; drone gain `0.18`, wind gain `0.04`).
- **Silencing the Inner Critic (Fogged Ink)**: All paragraphs prior to the active final paragraph dim to `opacity: 0.20`, keeping forward momentum without self-editing friction.
- **Floating Word Buoys**: Users drop free-floating thought fragments onto the water canvas (`Float` input); buoys drift with gentle velocity vectors (`vx, vy`), softly rebound off canvas bounds (`× -0.9`), and bob sinusoidally on the water surface.

### 8.5 Modal Physical Modeling Keystrokes & Sprint Ducking
- **Sprint Detector**: Tracks rolling typing velocity (`keystrokeRate` up to `10 keys/sec`) and computes a dynamic ducking multiplier `duckFactor = max(0.35, 1 - (rate / 10) * 0.65)` that shortens decay and softens gain during rapid sprints.
- **Vowels (`a, e, i, o, u, y`) → Warm Rhodes / FM Bell**: Dual oscillators (`sine` fundamental + `triangle` bell overtone at $2.756 \times f$, mapped to `A3, C4, E4, G4, G3, A4`), gain `0.14 × duck`, decay `0.35s × duck`.
- **Consonants (`b–z`) → Wooden Marimba Click**: `sine` pitch-drop strike ($f \rightarrow 0.7f$ over `60ms`, pitched `200–470 Hz` by character code mod 7) routed through a resonant `bandpass` filter ($1.5f$, $Q = 4.0$), gain `0.16 × duck`, decay `0.09s × duck`.
- **Space / Punctuation → Soft Hydro Drop**: Upward-sweeping sine bubble (`420–680 Hz → 1.7×` over `80ms`, `220ms` decay).

---

## 9. Local-First Persistence, Sample Library & Export

- **Client Storage**: Documents autosave reactively to `localStorage` under key `mote_documents` (`Array<{ id, title, content, updatedAt }>`).
- **Photos**: Pictures from the phone are kept in IndexedDB (`mote` / `photos`), at most `2400px` on the long side, and a note refers to them as `photo:<id>`. They never leave the device. Photos in no note are removed at startup once they are a day old, so Undo stays safe. A missing photo shows an empty frame with "Choose picture".
- **Hints**: The names of the hints that were shown are kept in `localStorage` under `mote_hints`.
- **Seeded Editorial Library**: Ships with 3 showcase documents demonstrating Mote's capabilities out of the box:
  1. *The Architecture of Silence* — demonstrates `Z -1` full-bleed backdrop (`dim:35, blur:4, blend:mult`), `/scrim radial`, `/clip SILENCE`, and surface tension prose.
  2. *Solar Chronometry & Spatial Depth* — demonstrates `Z +0.5` depth split, `/scrim bottom`, `/blend screen`, and `/punch LIGHT & SHADOW`.
  3. *Procedural Solitude* — demonstrates minimal backdrop-free meditation writing with `/clip DRIFT`.
- **Document & Publishing Actions (`Menu`)**:
  - Switch documents or create `+ New Document` that arranges itself (`/page fixed, auto`).
  - **Export Markdown (`.md`)**: Downloads sanitized filename preserving all inline spatial directives. The marks of layouts (section 4.2) are left out, here and in the text copy. Photos are not included: the file keeps their `photo:` names, and a message says "Photos stay on this device".
  - **Export Plain Text (`.txt`)**: Downloads raw text copy.
  - **Print / PDF Layout**, also **Save as PDF** in the Pages sheet: Opens the browser's print dialog, which saves PDFs too.
    - **Fixed pages** print as they are: a copy of every page, laid out at its real size, on paper of `5.5 × 8.25 in` without margins. Lines, pictures and fills are the same as on the screen. Handles, grid lines and empty places for pictures are left out.
    - **The scrolling page** prints as text on the printer's own paper. No picture is cut by the end of a sheet: a taller one is cropped to `220mm`.
    - Dark pages print on light paper, unless Pages sheet → **Paper in the PDF** says "Dark, as shown". The choice lasts until the app is closed.
    - Printing first ends typing and waits for the type and pictures, at most `6s`. The file gets the name of the note. Afterwards everything is as before, also Raw Edit. `Ctrl/Cmd+P` prints the same pages. Some phones never say that printing is over, so a touch, a key, or coming back to the page ends it too, and at the latest `5` minutes.
    - Where the browser does not answer, as in an embedded preview, a message says so and what to do instead.

---

## 10. Technical Architecture & Data Flow

### 10.1 Technology Stack
- **Frontend**: React `19.0`, TypeScript `7.0`, Vite `8.3`
- **Styling**: Tailwind CSS v4 (`@tailwindcss/vite`, CSS-first `@import "tailwindcss"`)
- **Animation**: Motion (`motion/react` v12) + `requestAnimationFrame` 2D Canvas
- **Audio**: Native Browser Web Audio API (zero audio dependencies)
- **Testing**: Node built-in test runner (`node:test` + `node:assert/strict`) executed via `tsx`

### 10.2 System Component Diagram

```
┌──────────────────────────────────────────────────────────────────────────────┐
│                       Root App State Orchestrator                            │
│  • Solar Chronometry & Palette   • LocalStorage Document Store               │
│  • Note Source & Undo History    • Ripple Queue                              │
│  • Meditation Mode & Audio Mute  • 2m–3m Idle Lifecycle Timer                │
└───────┬──────────────────┬──────────────────┬──────────────────┬─────────────┘
        │                  │                  │                  │
        ▼                  ▼                  ▼                  ▼
┌──────────────┐   ┌──────────────┐   ┌────────────────┐   ┌──────────────┐
│ Boot Engine  │   │ Unified      │   │ Spatial Canvas │   │ Procedural   │
│              │   │ TopBar +     │   │                │   │ DSP Engine   │
│ • 4-phase    │   │ Meditation   │   │ • Z -1 Backdrop│   │ (Singleton)  │
│   ". mote"   │   │ Overlays     │   │ • Z 0 Prose    │   │              │
│ • ?autostart │   │ • Stillness  │   │   - Columns    │   │ • Solar      │
│   bypass     │   │   + Release  │   │   - Drop Caps  │   │   Scales     │
└──────────────┘   │ • Drift +    │   │   - Gestures   │   │ • Binaural   │
                   │   Buoys      │   │   - Inline Edit│   │   L/R Pan    │
                   │ • Solar HUD  │   │ • Z +0.5 Split │   │ • Pink Noise │
                   │ • Docs/Export│   │ • Z +1 Overlay │   │   Breath LFO │
                   └──────────────┘   │ • /clip /punch │   │ • Modal Keys │
                                      └───────┬────────┘   └──────────────┘
                                              │
                     ┌────────────────────────┴────────────────────────┐
                     ▼                                                 ▼
            ┌─────────────────┐                               ┌─────────────────┐
            │ Hydrodynamic    │                               │ Mote Bar        │
            │ Canvas Layer    │                               │ (56px)          │
            │ (pointer-none)  │                               │ • Undo / Redo   │
            │ • Wave Caustics │                               │ • Pages sheet   │
            │ • Drift Buoys   │                               │ • Add sheet     │
            │ • Release Text  │                               │ • Haptic Engine │
            └─────────────────┘                               └─────────────────┘
```

### 10.3 Core Domain Modules (Pure Logic vs. UI)
Pure computational logic is decoupled from React components for deterministic unit testing and portability to Kotlin/Swift/C++:
- **Solar Chronometry Module**: `calculateSolarAngle`, `getSolarPhase`, `getAtmosphericPalette`
- **Ripple Physics Module**: `calculateRippleImpact`, `pruneExpiredRipples`
- **Spatial Markdown Parser Module**: `parseImageDirective`, `parseMoteMarkdown`
- **Clipboard Module**: `copyWords`, `readWords`
- **Gesture Boundary Selection Module**: `getWordAtOffset`, `getSentenceAtOffset`, `getParagraphAtOffset`
- **Note Model Module**: `parseNote`, `joinNote`, `applyOp`, `reconcile`, plus `attrs`, `richText`, `styles`, `pictures`, `fills` and `noteHistory`
- **Page Layout Module**: `rectFor`, `placeFor`, `pictureLayout`, `dialShape`, `slideTo`, `wedgeAt`, `turnDelta`, `spacingLanes`, with dial menus as data in `dialMenus` (text) and `pictureMenus` (pictures, shapes, large words, page)
- **Fixed Pages Module**: `bandsForColumn`, `pageCount`, `pageRect`, `pagePlaceFor`, `fitPages`, `outlineFromAlpha`, `typingScale`, `zoomPages`, `rememberTurn`
- **Angles Module**: `snapAngle`, `turnedBy`, `readAngle`, `angleText`, `turnedRect`, `resizeTurned`, `reachBetween`, `roomInLine`, with `turnedOutline` and `outlineAt` for the text around a turned frame
- **Magazine Module**: `applyLayout`, `markAttrs`, `takeBackAttrs`, `estimateLines`, `foliosFor`, `pairsFor`
- **Musical Scales & Acoustic Categorizer**: `noteToFreq`, `getSolarScale`, `categorizeChar`

---

## 11. Key Product Decisions & Trade-Offs

1. **Formatted InDesign Spread as Default View**: Opening straight into formatted prose (with paragraphs that are edited in place and a one-tap `Raw Edit` switch) preserves Mote's zero-chrome editorial mood on first paint rather than exposing raw Markdown syntax.
2. **Non-Blocking Hydrodynamic Canvas**: Making the ripple `<canvas>` `pointer-events-none` and listening for background taps on the spatial container resolved a critical conflict where the water canvas previously blocked text selection and caret placement.
3. **Unified Responsive Top Bar**: Merging meditation toggles and solar/theme controls into a single bar eliminated header overlap on `390×844` mobile viewports while preserving full desktop ergonomics.
4. **Directive-Preserving In-Place Editing**: Editing formatted paragraphs reconstructs the underlying Markdown by keeping `#`, `/scrim`, `/blend`, `/clip`, `/punch`, and `![...]` directives intact at the document header while syncing updated body paragraphs seamlessly to `localStorage`.
5. **Client-Side Local-First Storage**: Using `localStorage` + instant file export honors Mote's offline, privacy-first plain-text vision with zero authentication friction.

---

## 12. Web Prototype vs. Native Android/Windows Porting Parity

| Capability | Current Web Implementation | Native Android / Windows Target (PRD) |
| :--- | :--- | :--- |
| **Solar Color Interpolation** | 5 discrete phase palettes (`daylight`, `goldenHour`, `dusk`, `sunrise`, `night`) + normalized sunbeam opacity & light angle. | Continuous perceptual **OKLab / CIELAB** interpolation per minute using GPS / timezone coordinates. |
| **Haptics** | `navigator.vibrate` patterns (`4ms` to `25ms`, `[12, 40, 12]ms`). | Native Android `VibrationEffect.Composition` (`PRIMITIVE_TICK`, `PRIMITIVE_THUD`, custom envelopes). |
| **Audio DSP Engine** | Web Audio API (`OscillatorNode`, `StereoPannerNode`, `BiquadFilterNode`, generated pink noise buffer). | Native C++ / Rust DSP core (`< 2MB` footprint) with true 24dB zero-delay feedback (ZDF) ladder filter & tube saturation waveshaper. |
| **Z `+0.5` Depth Split** | Layered title behind subject container with CSS `mix-blend-mode` and optional `cutout:` URL. | On-device AI foreground/background segmentation masking large titles directly behind photo subjects. |
| **Ripple Word Drift** | Paragraph-level rigid-body `translate3d` and tracking boost using estimated centers. | Per-word layout box tracking with critically damped spring integrators per glyph cluster. |
| **Drift Mode Backspace** | Fogged ink (`opacity: 0.20`) on older paragraphs + floating word buoys. | Optional temporary Backspace key suppression to physically disable the inner critic during sprints. |
| **Storage** | Browser `localStorage`, IndexedDB for photos + `.md`/`.txt`/Print export. | Direct local filesystem Markdown vault (`.md` folder sync compatible with Obsidian). |

---

## 13. Verification, Automated Test Suite & Known Hardening Items

### Automated Unit Test Coverage (233/233 Passing)
Run via `npm test`:
- **Solar Math (`7 tests`)**: Published sunrise/sunset times for five cities, a June day in San Francisco, time zone to coordinates, independence from the device clock zone, noon/midnight elevation bounds, phase threshold mapping, Daylight/Night/Dynamic pigment specs.
- **Ripple Physics (`4 tests`)**: Active typing suppression, radial outward swell displacement, inner-zone micro-tracking boost, expired ripple pruning.
- **Markdown & Z-Axis Parser (`11 tests`)** and **Inline Markdown (`6 tests`)**: Image shorthand, slash commands, titles, prose that round-trips without loss, bold and headings.
- **Audio Scales & Keystrokes (`3 tests`)**: `A4 = 440Hz` / `C4 ≈ 262Hz` accuracy, Daylight/Night LPF & scale specs, vowel vs. consonant vs. punctuation acoustic classification.
- **Gesture Selection (`4 tests`)**: Unicode word boundary detection, sentence punctuation boundary resolution, double-newline paragraph extraction.
- **Saved Format (`68 tests`)**: `attrs` (6), `richText` (19), `noteModel` (34), `noteHistory` (4) and `fills` (5): lossless round trips, repeated attributes, edits that change only their own lines, lookalikes that stay prose, block identity, sections, undo grouping.
- **Layout & Dial (`96 tests`)**: `styles` (7), `pictures` (8), `pageGrid` (4), `pageFlow` (21), `dialGeometry` (11), `dialMenus` (16), `pictureMenus` (15), `angles` (10), `pageTurns` (2) and `hints` (2): color contrast, picture attributes, snapping, wedge choice at every edge and against the spacing lane, circling, what each dial choice writes, room for text on fixed pages, outlines, the light snap of angles, turned frames and their corners, room for turned words, hints that show once.
- **Magazine (`34 tests`)**: `layouts` (25), `layoutMarks` (4) and `folios` (5): every layout on every kind of note keeps the words and their order and gives the same result when chosen twice. Every layout after every other gives the same as on the first note, also with changes by a person in between, which stay. Page numbers, their sides, running titles.

### Known Polish & Hardening Items for Next Iterations
1. **True Per-Word Ripple Geometry**: Measuring real DOM `Range.getClientRects()` or tokenized word spans (while preserving `contentEditable` stability) will elevate rigid-body surface-tension drift from paragraph blocks to individual floating words.
2. **True Continuous OKLab Interpolation**: Replacing discrete solar phase stops with continuous OKLab `L, a, b` blending across `-18°` to `+65°` solar elevation.
3. **Optional Backspace Lock in Drift Mode**: Adding a toggleable Backspace guard in Drift Mode to match the PRD's full "Inner Critic" suppression.
4. **Two-Finger Pinch / `Space + Cmd` Pan-Inside-Glyph**: Extending pointer drag inside `/clip` glyphs to support multi-touch pinch zoom and `Space + Cmd/Ctrl` precision panning.
5. **Real Phone Pass**: Android's own long-press menu, the on-screen keyboard, two-finger gestures and twists, clipboard permission and haptics can only be checked on a real phone, as can iPhone Safari, including fixed pages there. The same goes for the paper size of Android's "Save as PDF" and for printing on iPhone.
