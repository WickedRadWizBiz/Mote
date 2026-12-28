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
6. [Mobile-First Ergonomics: The "Mote Bar" & Haptic Language](#6-mobile-first-ergonomics-the-mote-bar--haptic-language)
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
- **No Unnecessary Chrome**: Navigation, solar controls, meditation modes, and document switching live in a single slim, responsive top bar (`44px` / `h-11`), while publishing ergonomics live in the `40px` docked bottom **Mote Bar**.

### 2.2 Typography & Type Scale

| Role | Font Family | Characteristics & Usage |
| :--- | :--- | :--- |
| **Editorial Prose & Display** | `Newsreader` (Variable Optical Serif, weights `200–800`, italic + regular, `opsz 6..72`) | Body prose (`19px` default, `15px–26px` range), InDesign 3-line Drop Caps (`3rem`), Z +0.5 depth titles (`6xl–7xl`), `/clip` & `/punch` masks (`5xl–7xl` bold/black), and Stillness Mode somatic whispers (italic). |
| **Structural & Slash Syntax** | `JetBrains Mono` (weights `300, 400, 500`) | Top bar micro-controls (`10px–11px`), Mote Bar readouts (`Trk +0.02 · Ld 1.65`), solar elevation degrees, Z-plane badges, and gesture status pills. |
| **UI Utility Fallback** | `Plus Jakarta Sans` (weights `300–700`) | Subtle hints, metadata captions, and fallback UI labels. |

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

Mote replaces static splash screens and file browsers with a continuous 4-phase physical motion sequence directly on the atmospheric canvas:

| Phase | Time Window | Visual & Motion Choreography |
| :--- | :--- | :--- |
| **Phase 1: Drift** | `0.0s – 1.8s` | A single soft-focus period (`•`, `blur(1.5px)`, `0.85` opacity) floats across the canvas through faint volumetric light shafts (radial glow + directional gradient angled to `palette.lightAngleDeg`). Driven by layered harmonic/Perlin drift: $x(t) = 50 + 8\sin(2.1t) + 6\cos(1.3t)$, $y(t) = 45 + 7\cos(1.8t) + 5\sin(0.9t)$. |
| **Phase 2: Reveal** | `1.8s – 3.2s` | The period settles at horizontal center (`left: 50%`), `30%` down from the top bezel (`top: 30%`). A blurred accent light beam sweeps left-to-right over `1.1s`, sequentially alpha-revealing `m`, `o`, `t`, `e` (`0.18s` stagger, `0.45s` duration, cubic-bezier `[0.16, 1, 0.3, 1]`) to form `. mote`. |
| **Phase 3: Glide** | `3.2s – 4.2s` | The letters `mote` dissolve uniformly into the canvas; the solitary `.` glides smoothly (`0.9s`, cubic-bezier `[0.25, 0.1, 0.25, 1]`) from `(50%, 30%)` to the document origin `(12%, 18%)`. |
| **Phase 4: Breathe** | `4.2s – 5.7s` | Two sister periods join to form a breathing ellipsis (`...`) undulating in a staggered sine wave (`0.15 → 0.90 → 0.15` opacity, `0.95 → 1.10 → 0.95` scale, `2.5s` cycle, `0.45s` stagger), then hands off seamlessly to the live canvas. |

### Bypass & Replay Controls
- **Immediate Skip**: Clicking/tapping anywhere or pressing `Space` / `Enter` skips immediately to the canvas.
- **Direct Autostart**: Visiting `?autostart=1` or `#autostart` bypasses the boot choreography entirely.
- **Replay**: Accessible at any time via `Menu → Replay ". mote" Boot`.

### Idle Lifecycle
Activity (`pointermove`, `pointerdown`, `keydown`) resets the idle timer (`idleTimeSec = 0`), polled every `2s`:
- **`0:00 – 2:00` (`0–119s`)**: Completely still canvas; no blinking cursor chrome.
- **`2:00 – 3:00` (`120–179s`)**: Breathing ellipsis (`...`) returns gently near the bottom center (`bottom-16`) as a 1-minute visual anchor.
- **`3:00+` (`≥ 180s`)**: Fades out completely until the canvas is touched again.

---

## 4. Z-Axis Spatial Canvas & InDesign Layering Engine

Mote separates writing from spatial publishing using a **4-Plane Z-Axis Architecture** controlled via inline Markdown directives and the Mote Bar.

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
/punch LIGHT & SHADOW
```

**Image Directive Parser Rules (`![alt :: attr1, attr2](url)`):**
- **Plane selectors**: `under` / `backdrop` / `z:-1` → `-1`; `depth` / `split` / `z:0.5` → `0.5`; `over` / `overlay` / `z:1` → `1`; omitted → `0`.
- **Modifiers**:
  - `bleed`: Full-bleed edge-to-edge coverage.
  - `dim:<0-100>`: Reduces image opacity to `(100 - dim) / 100`.
  - `blur:<px>`: Applies Gaussian `filter: blur(Npx)`.
  - `blend:<diff|mult|screen|overlay>`: Applies CSS `mix-blend-mode`.
  - `cutout:<url>`: Registers foreground subject cutout for `Z +0.5` depth splitting.
- **Directive Isolation**: When rendering the formatted editorial view, `# Title`, `/scrim`, `/blend`, `/clip`, `/punch`, and layered `![...]` lines are parsed into structured plane assets and stripped from body prose paragraphs so no raw syntax leaks into the spread.

### 4.3 Live Glyph Masking (`/clip`, `/punch`) & Pan-Inside-Glyph
- **`/clip <TEXT>` (Text Fill)**: Renders the active backdrop photograph strictly inside live letterforms via `background-clip: text`, `-webkit-text-fill-color: transparent`, and `background-size: 200%`.
- **`/punch <TEXT>` (Stencil Window)**: Renders an editorial card (`#EDE2D4` Day / `#181E29` Night) with high-contrast knocked-out typography using `mix-blend-mode: difference` against the canvas base color.
- **Pan-Inside-Glyph**: Dragging across a `/clip` heading captures the pointer and smoothly pans the internal image texture (`clipPan.x`, `clipPan.y` clamped to `0%–100%`) while the words remain stationary.

### 4.4 Threaded InDesign Columns, Baseline Grid & Drop Caps
- **Column Modes**:
  - `1-col`: Centered editorial measure (`max-w-2xl mx-auto`).
  - `2-col`: Balanced two-column spread (`md:grid-cols-2 gap-8`) automatically threading paragraphs at `Math.ceil(paragraphs.length / 2)` with a hairline vertical column divider.
  - `golden-62-38`: Asymmetric golden-ratio spread (`md:grid-cols-[62fr_38fr] gap-10`).
- **Baseline Grid Guides**: Toggleable horizontal typographic rules (`off`, `8pt` → `16px`, `12pt` → `24px`, `16pt` → `32px`) rendered behind prose as hairline linear-gradient bands (`rgba(180,120,80,0.08)` Day / `rgba(100,140,200,0.07)` Night).
- **Drop Caps**: Optional 3-line floated initial glyph (`float-left text-5xl leading-none pr-3 pt-1`, `#996C42` Day / `#A2B1C6` Night) on the first paragraph.

---

## 5. Inline Editing & Gesture Text Selection Model

Mote opens directly into the **Formatted Editorial View** (with a one-tap `Raw Edit` toggle to inspect or edit full Markdown directives directly). Prose paragraphs inside the formatted spread are directly `contentEditable` and fully selectable (`select-text`, with no blocking canvas layers).

### 5.1 Gesture Selection Contract

| User Gesture | Detection Criteria | Boundary Resolution | Visual & Tactile Feedback |
| :--- | :--- | :--- | :--- |
| **Hold on Word** | Pointer held `≥ 380ms` with movement `< 8px` (moving `> 8px` cancels hold for normal scrolling/dragging) | Caret offset resolved via `caretRangeFromPoint` (or `caretPositionFromPoint`); expands left/right across Unicode word chars `[\p{L}\p{N}_'-]/u`. | Selects word via native `Selection` API + `14ms` haptic tick + floating pill `Word selected: "<word>"` (`1.8s`). |
| **Double-Tap / Double-Click** | 2nd tap within `< 400ms` of 1st tap | Expands backward/forward from caret to nearest sentence delimiters (`.`, `!`, `?`, or `\n`), including trailing punctuation. | Selects complete sentence + `18ms` haptic + pill `Sentence selected`. |
| **Triple-Tap / Triple-Click** | 3rd tap within `< 400ms` of 2nd tap | Selects entire contents of the target `<p>` node (`range.selectNodeContents`), resets tap counter. | Selects complete paragraph + `25ms` haptic + pill `Paragraph selected`. |
| **Native Drag / Keyboard** | Standard mouse drag, touch handles, `Shift+Arrows` | Standard browser selection & clipboard (`Cmd/Ctrl+C/V/X`). | Warm editorial `::selection` highlight. |
| **Single Click & Type** | Focuses paragraph in place | Direct in-place editing; updates `proseParagraphs[pIdx]` and reconstructs the raw Markdown document while preserving all header/slash/image directives verbatim. | Triggers procedural keystroke acoustics & `localStorage` autosave. |

### 5.2 Background vs. Prose Pointer Arbitrage
- The hydrodynamic `<canvas>` uses `pointer-events: none` so it **never** intercepts text clicks, drags, or hold gestures.
- Background pointer-downs on the spatial canvas container inspect `e.target`: if the user taps an editable paragraph, `<textarea>`, `<input>`, or `<button>`, ripples are ignored; if they tap open canvas space, a radial water ripple and soft water-drop sound are emitted immediately.

---

## 6. Mobile-First Ergonomics: The "Mote Bar" & Haptic Language

Docked flush at the bottom of the viewport (`fixed bottom-0 inset-x-0 z-40 h-10`), the translucent **Mote Bar** uses **zero icons**—relying purely on tactile typographic labels and thumb scrubbing across three zones:

```
┌───────────────────┬───────────────────────────────────────┬─────────────────────────┐
│  ZONE 1: Structure│      ZONE 2: 2D Typography Pad        │  ZONE 3: Layers & Masks │
│ [1 Col] [Grid Off]│  Newsreader  Trk +0.02 · Ld 1.65 CAP  │  [Z 0] [/clip] [/punch] │
└───────────────────┴───────────────────────────────────────┴─────────────────────────┘
```

### Zone Specifications
1. **Zone 1 (Left — Structure)**:
   - **Column Toggle**: Cycles `1 Col → 2 Col → 62/38 → 1 Col` (`8ms` tactile tick).
   - **Baseline Grid Toggle**: Cycles `Grid Off → 8pt → 12pt → 16pt → Grid Off` (`25ms` heavy baseline click).
2. **Zone 2 (Center — 2D Typography Scrubber)**:
   - Pointer-captured (`setPointerCapture`, `touch-none`) interactive track with live tracking pip indicator.
   - **Horizontal Drag ($\Delta X$)**: Scrubs tracking/kerning from `-0.05em` to `+0.25em` ($\Delta X \times 0.0015$).
   - **Vertical Upward Drag ($\Delta Y$)**: Simultaneously interpolates leading (`1.20` to `2.20`, $\Delta Y \times 0.006$) and variable font weight (`200` to `800`, $\Delta Y \times 2.5$).
   - **Live Scrubber HUD**: Replaces static label with `Trk +0.04em · Ld 1.72 · Wt 480` during drag (`1.0s` fade-back on release).
   - **Double-Tap (`< 300ms`)**: Toggles 3-line InDesign Drop Caps with `[12, 40, 12]ms` double-pulse haptic confirmation.
3. **Zone 3 (Right — Layers & Masks)**:
   - **Z-Plane Cycler**: Cycles `Z -1 → Z 0 → Z +½ → Z +1` (`8ms` tick).
   - **Quick Mask Insert**: `/clip` appends `\n/clip NEW PERSPECTIVE\n`; `/punch` appends `\n/punch SILENT MONOLITH\n`.

### Haptic Vocabulary (`navigator.vibrate` on Web / `VibrationEffect` on Native Android)
| Interaction | Pattern | Tactile Metaphor |
| :--- | :--- | :--- |
| Mode switch, scrubber grab/release, Z-plane flick | `8ms` | Crisp mechanical detent tick |
| Hold-on-word selection lock | `14ms` | Soft magnetic latch |
| Double-tap sentence selection | `18ms` | Medium phrase snap |
| Baseline grid snap / Triple-tap paragraph | `25ms` | Heavy physical grid click |
| Double-tap Drop Cap toggle | `[12, 40, 12]ms` | Smooth double-pulse membrane resistance |

### Responsive Viewport & Android Frame Preview
- **Unified Top Bar (`h-11`)**: Consolidates Meditation controls (`Stillness`, `Drift`, `DSP On`) on the left and Atmospheric controls (`Solar Pill + Angle`, `Day | Night | Solar`, `Full / Phone`, `Menu`) on the right—hiding secondary desktop-only toggles (`DSP On`, `Full`) on narrow viewports so `390×844` mobile frames never wrap or collide.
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
- **Seeded Editorial Library**: Ships with 3 showcase documents demonstrating Mote's capabilities out of the box:
  1. *The Architecture of Silence* — demonstrates `Z -1` full-bleed backdrop (`dim:35, blur:4, blend:mult`), `/scrim radial`, `/clip SILENCE`, and surface tension prose.
  2. *Solar Chronometry & Spatial Depth* — demonstrates `Z +0.5` depth split, `/scrim bottom`, `/blend screen`, and `/punch LIGHT & SHADOW`.
  3. *Procedural Solitude* — demonstrates minimal backdrop-free meditation writing with `/clip DRIFT`.
- **Document & Publishing Actions (`Menu`)**:
  - Switch documents or create `+ New Document` pre-seeded with `/scrim radial` and `/clip HORIZON`.
  - **Export Markdown (`.md`)**: Downloads sanitized filename preserving all inline spatial directives.
  - **Export Plain Text (`.txt`)**: Downloads raw text copy.
  - **Print / PDF Layout**: Invokes native browser print/PDF dialog.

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
│  • Z-Plane / Columns / Grid      • Typography & Ripple Queue                 │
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
            │ Canvas Layer    │                               │ (Docked 40px)   │
            │ (pointer-none)  │                               │ • Z1: Cols/Grid │
            │ • Wave Caustics │                               │ • Z2: 2D Scrub  │
            │ • Drift Buoys   │                               │ • Z3: Z/Masks   │
            │ • Release Text  │                               │ • Haptic Engine │
            └─────────────────┘                               └─────────────────┘
```

### 10.3 Core Domain Modules (Pure Logic vs. UI)
Pure computational logic is decoupled from React components for deterministic unit testing and portability to Kotlin/Swift/C++:
- **Solar Chronometry Module**: `calculateSolarAngle`, `getSolarPhase`, `getAtmosphericPalette`
- **Ripple Physics Module**: `calculateRippleImpact`, `pruneExpiredRipples`
- **Spatial Markdown Parser Module**: `parseImageDirective`, `parseMoteMarkdown`
- **Gesture Boundary Selection Module**: `getWordAtOffset`, `getSentenceAtOffset`, `getParagraphAtOffset`
- **Musical Scales & Acoustic Categorizer**: `noteToFreq`, `getSolarScale`, `categorizeChar`

---

## 11. Key Product Decisions & Trade-Offs

1. **Formatted InDesign Spread as Default View**: Opening straight into formatted prose (with `contentEditable` paragraphs and a one-tap `Raw Edit` switch) preserves Mote's zero-chrome editorial mood on first paint rather than exposing raw Markdown syntax.
2. **Non-Blocking Hydrodynamic Canvas**: Making the ripple `<canvas>` `pointer-events-none` and listening for background taps on the spatial container resolved a critical conflict where the water canvas previously blocked text selection and caret placement.
3. **Unified Responsive Top Bar**: Merging meditation toggles and solar/theme controls into a single `44px` bar eliminated header overlap on `390×844` mobile viewports while preserving full desktop ergonomics.
4. **Directive-Preserving In-Place Editing**: Editing formatted paragraphs reconstructs the underlying Markdown by keeping `#`, `/scrim`, `/blend`, `/clip`, `/punch`, and `![...]` directives intact at the document header while syncing updated body paragraphs seamlessly to `localStorage`.
5. **Client-Side Local-First Storage**: Using `localStorage` + instant file export honors Mote's offline, privacy-first plain-text vision with zero authentication friction.

---

## 12. Web Prototype vs. Native Android/Windows Porting Parity

| Capability | Current Web Implementation | Native Android / Windows Target (PRD) |
| :--- | :--- | :--- |
| **Solar Color Interpolation** | 5 discrete phase palettes (`daylight`, `goldenHour`, `dusk`, `sunrise`, `night`) + normalized sunbeam opacity & light angle. | Continuous perceptual **OKLab / CIELAB** interpolation per minute using GPS / timezone coordinates. |
| **Haptics** | `navigator.vibrate` patterns (`8ms`, `14ms`, `18ms`, `25ms`, `[12, 40, 12]ms`). | Native Android `VibrationEffect.Composition` (`PRIMITIVE_TICK`, `PRIMITIVE_THUD`, custom envelopes). |
| **Audio DSP Engine** | Web Audio API (`OscillatorNode`, `StereoPannerNode`, `BiquadFilterNode`, generated pink noise buffer). | Native C++ / Rust DSP core (`< 2MB` footprint) with true 24dB zero-delay feedback (ZDF) ladder filter & tube saturation waveshaper. |
| **Z `+0.5` Depth Split** | Layered title behind subject container with CSS `mix-blend-mode` and optional `cutout:` URL. | On-device AI foreground/background segmentation masking large titles directly behind photo subjects. |
| **Ripple Word Drift** | Paragraph-level rigid-body `translate3d` and tracking boost using estimated centers. | Per-word layout box tracking with critically damped spring integrators per glyph cluster. |
| **Drift Mode Backspace** | Fogged ink (`opacity: 0.20`) on older paragraphs + floating word buoys. | Optional temporary Backspace key suppression to physically disable the inner critic during sprints. |
| **Storage** | Browser `localStorage` + `.md`/`.txt`/Print export. | Direct local filesystem Markdown vault (`.md` folder sync compatible with Obsidian). |

---

## 13. Verification, Automated Test Suite & Known Hardening Items

### Automated Unit Test Coverage (20/20 Passing)
Run via `npx --yes tsx --test src/utils/*.test.ts src/audio/*.test.ts`:
- **Solar Math (`7 tests`)**: Published sunrise/sunset times for five cities, a June day in San Francisco, time zone to coordinates, independence from the device clock zone, noon/midnight elevation bounds, phase threshold mapping, Daylight/Night/Dynamic pigment specs.
- **Ripple Physics (`4 tests`)**: Active typing suppression, radial outward swell displacement, inner-zone micro-tracking boost, expired ripple pruning.
- **Markdown & Z-Axis Parser (`3 tests`)**: `Z -1` backdrop shorthand (`bleed`, `dim`, `blur`, `blend`), `Z +0.5` depth cutout & `Z +1` overlay parsing, slash command extraction (`/scrim`, `/blend`, `/clip`).
- **Audio Scales & Keystrokes (`3 tests`)**: `A4 = 440Hz` / `C4 ≈ 262Hz` accuracy, Daylight/Night LPF & scale specs, vowel vs. consonant vs. punctuation acoustic classification.
- **Gesture Selection (`3 tests`)**: Unicode word boundary detection, sentence punctuation boundary resolution, double-newline paragraph extraction.

### Known Polish & Hardening Items for Next Iterations
1. **Inline Caret Preservation During `contentEditable` Typing**: React re-rendering `contentEditable` paragraphs on every keystroke can reset the caret to index `0` in certain browsers when controlled text changes. Moving inline paragraph editing to uncontrolled/ref-synced buffers (committing on blur or preserving selection offsets across renders) will make continuous typing inside formatted view rock-solid.
2. **True Per-Word Ripple Geometry**: Measuring real DOM `Range.getClientRects()` or tokenized word spans (while preserving `contentEditable` stability) will elevate rigid-body surface-tension drift from paragraph blocks to individual floating words.
3. **True Continuous OKLab Interpolation**: Replacing discrete solar phase stops with continuous OKLab `L, a, b` blending across `-18°` to `+65°` solar elevation.
4. **Optional Backspace Lock in Drift Mode**: Adding a toggleable Backspace guard in Drift Mode to match the PRD's full "Inner Critic" suppression.
5. **Two-Finger Pinch / `Space + Cmd` Pan-Inside-Glyph**: Extending pointer drag inside `/clip` glyphs to support multi-touch pinch zoom and `Space + Cmd/Ctrl` precision panning.
