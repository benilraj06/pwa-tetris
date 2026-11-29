# BLOCKFALL

A retro falling-block puzzle game, built as an installable, offline-capable PWA. No build step, no dependencies.

**Play:** https://benilraj06.github.io/pwa-tetris/

## Features
- Plays on phones, tablets and desktops in portrait or landscape, with notch/safe-area support
- Touch: on-screen D-pad and A/B buttons, plus gestures on the board (drag to move, drag down for soft drop, flick down for hard drop, flick up to hold, tap to rotate)
- Keyboard and gamepad (standard mapping) support
- 7-bag randomizer, wall kicks, ghost piece, hold, 5-piece preview, lock delay, combos, levels
- Two themes: **NEON** (colour arcade with CRT scanlines) and **LCD** (old black-and-white handheld screen, with a different 8-bit fill pattern for each piece). Switch from the menu, the toolbar button or the T key; your choice is saved
- Chiptune sound effects and an original music loop (Web Audio, no audio files)
- Works offline through a service worker, installs to the home screen, keeps the screen awake while playing, saves the hi-score locally

## Controls
| Action | Keyboard | Gamepad |
|---|---|---|
| Move | ← → / A D | D-pad / left stick |
| Soft drop | ↓ / S | D-pad down |
| Hard drop | Space | D-pad up |
| Rotate ↻ | ↑ / X / W | A |
| Rotate ↺ | Z / Ctrl | B |
| Hold | C / Shift | X / Y / LB / RB |
| Pause | P / Esc | Start |
| Mute | M | |
| Theme | T | |

## Deploy
GitHub Pages serves the repository root from the `main` branch (Settings → Pages → Deploy from a branch → `main` / `/ (root)`).
When you release changes, bump `VERSION` in `sw.js` so installed clients pick them up.

## Run locally
```bash
python3 -m http.server 8000
```
