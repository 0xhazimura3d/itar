# إطار — Itar

Lightweight native desktop video editor (**Tauri v2 + Svelte 5 + TypeScript + Rust/FFmpeg**) designed for template-driven short-form (`9:16` Shorts/Reels/TikTok) and long-form (`16:9` YouTube) videos built from a voiceover audio track and an `.srt` script.

## Key Capabilities

- **100% Compatible with `~/Videos/ai-videos`**: Automatically opens your existing episodes (`storyboard.json`), brand profiles (`_brand/profiles/*.json`), Arabic/English custom fonts (`_brand/fonts/`), BGM tracks, SFX, and textures.
- **Millisecond-Precision Waveform Timeline**:
  - High-resolution voiceover audio waveform extracted natively via FFmpeg.
  - Smooth cursor-anchored zoom (`Ctrl + Wheel`, slider, or `800 px/s` micro-zoom) with adaptive ruler ticks down to `10ms` and `1ms` positioning.
  - Adjacent seam rolling when dragging scene edges (`Shift + Drag` for independent resize, `Alt` to bypass magnetic snapping).
  - Visual scenes, SRT captions, voiceover waveform, and BGM/SFX tracks all aligned together.
- **Direct WYSIWYG Canvas2D Stage**:
  - Drag media directly on the preview canvas to pan (`cropX`/`cropY`), scroll wheel to zoom (`cropScale`), or switch to **Move Caption** to reposition captions directly.
  - Supports `cinematic-video` (full-bleed footage, scrims, top logo, centered Arabic captions, blurred video outro), `evidence-board` (Polaroids, archival document highlight sweeps, torn-paper karaoke captions, progress bar), and `editorial` motion cards.
- **Visual Brand & Template Studio**: Edit layout, caption style, fonts, sizes, colors, scrim opacity, logo, outro blur, and audio mix live with instant preview.
- **Hybrid Native Export**: Exact pixel-matched Canvas2D rendering piped directly over localhost into Rust-managed FFmpeg H.264 + AAC encoding with VO/BGM/SFX audio mixing (`draft`, `looks`, and `delivery` presets).

## Running & Building

```bash
# Development mode (launches native desktop app with HMR)
bun run tauri dev

# Type-check & build frontend only
bun run check && bun run build

# Build native release desktop app (.AppImage / .deb / .rpm)
bun run tauri build
```

## Keyboard Shortcuts

- `Space` — Play / Pause
- `←` / `→` — Step ±1 frame (`Shift`: ±100ms, `Alt`: ±1ms)
- `↑` / `↓` — Jump to previous / next scene
- `S` — Split scene at playhead
- `M` — Merge selected scene with next
- `N` — Toggle magnetic snapping
- `+` / `-` — Zoom timeline in / out
- `Ctrl + Wheel` — Cursor-anchored timeline zoom
- `Ctrl + Z` / `Ctrl + Shift + Z` — Undo / Redo
- `Ctrl + S` — Save `storyboard.json`
- `Delete` / `Backspace` — Delete selected scene or caption
