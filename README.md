# DevPix — ASCII Portraits

Turn any portrait into a **living, breathing ASCII artwork** rendered in real time on a `<canvas>`. It blinks, follows your cursor with its eyes, reacts to light ripples, and moves hair strands in the wind — all wrapped in a minimal monochrome studio workspace.

**100% client-side.** No frameworks, no build step, no server, and your photo never leaves your computer.

---

## Features

- **Minimal Monochrome Studio UI**: Pure `#000000` dark theme (with a `Paper` light mode), crisp typography, and an interactive 3D stippled tetrahedron on the landing canvas.
- **Instant Demo Mode**: Click **Launch demo** to test the live engine with a built-in procedural portrait (pre-calibrated for blinking, eye tracking, breathing, and wind physics).
- **Live Look Controls**:
  - 6 color themes: `Obsidian`, `Paper`, `Monochrome`, `Phosphor`, `Amber`, `Glacier`
  - Glyph ramp presets: `Classic`, `Fine`, `Blocks`, `Binary`, `Minimal`, or your own **Custom** character sequence
  - Real-time sliders for cell size, local contrast, backdrop cutoff, edge feathering, bloom, film grain, vignette, and atmospheric fog
- **Motion & Physics**:
  - Natural blinking and cursor-tracking eye gaze
  - Breathing motion and strand-level hair wind with an interactive **2D Wind Direction dial**
  - Adjustable reveal duration, cursor spotlight, click ripples, and ambient dust
- **Personalization & Calibration**:
  - Guided **3-Point Calibration** (`Left Eye → Right Eye → Chin`) with live crosshairs and original-photo peek
  - Editable **Studio Name** and optional **Canvas Signature Watermark** (bottom-left or bottom-right, baked into PNG exports)
- **Zero-Setup Export**:
  - Download a high-resolution **PNG snapshot** (`S`)
  - Export a standalone **`my-portrait.js`** directly from the browser (no terminal required)
  - Copy the raw settings JSON to your clipboard

---

## Quick Start

1. Open **`index.html`** directly in Chrome, Edge, Firefox, or Safari.
2. Click **Upload photo** (or drag and drop any JPG, PNG, or WebP onto the page), or click **Launch demo**.
3. Press **`C`** (or click **Calibrate**) and click:
   - The center of the **left eye**
   - The center of the **right eye**
   - The **bottom of the chin**
4. Adjust the look, motion, and watermark in the **Inspector** panel on the right.

---

## Make It Permanent (Auto-Load Your Portrait)

You can save your portrait so opening `index.html` loads it straight away in two ways:

### Option A — From the Browser (Recommended)
1. Open the **Personalize** tab in the Inspector.
2. Click **Download my-portrait.js**.
3. Place the downloaded `my-portrait.js` in the same folder as `index.html`.

### Option B — Using Node.js CLI
If you already have a photo file in this folder:
```bash
node tools/embed-photo.js my-photo.jpg
```
This generates **`my-portrait.js`** using the settings from `portrait.js` (or preserves your existing settings in `my-portrait.js`).

> Keep `my-portrait.js` and your personal photos out of version control if you don't want them published publicly.

---

## Keyboard Shortcuts

| Key | Action |
|---|---|
| `Space` | Play / Pause animation |
| `C` | Start 3-point eye & chin calibration |
| `D` | Toggle geometry & original photo overlay |
| `T` | Toggle Dark / Paper theme |
| `R` | Replay the opening decode reveal |
| `S` | Export current frame as PNG |
| `H` | Hide UI / Zen mode |
| `?` | Open shortcuts overlay |
| `Esc` | Cancel calibration / close modal / exit Zen mode |
| `Click` | Send a ripple across the portrait |

---

## Tips for Best Results

- **Background**: Plain white/light backdrops or transparent PNG cutouts separate cleanly. Adjust **Backdrop Cutoff** in the Inspector for off-white backgrounds.
- **Lighting**: Even lighting with clear contrast between face and hair produces the sharpest ASCII rendering.
- **Framing**: Head-and-shoulders portraits sized around **700–1200 px** wide give the best balance of detail and performance.

---

## Project Structure

| File | Description |
|---|---|
| `index.html` | Landing view, studio workspace, and inspector markup |
| `style.css` | Monochrome design system, responsive layout, and dark/paper themes |
| `animated-ascii.js` | ASCII renderer, 3D landing prism, animation physics, calibration, and exports |
| `portrait.js` | Default portrait calibration settings (no image embedded) |
| `my-portrait.js` | Optional local file with your embedded photo + settings |
| `tools/embed-photo.js` | Optional Node.js script to bundle a photo into `my-portrait.js` |

---

## License

[MIT](LICENSE) — free to use, modify, and share.
