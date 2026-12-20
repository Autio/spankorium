# 💋 THE SPANKORIUM — 3D Soft-Body Physics & Berlin Club Party Arcade

Real-time **180 Hz coupled soft-body gluteal, bust & pouch physics** paired with **8 evolving German Dungeon, 303 Acid, Dark EBM, Panorama Dub & Hardgroove techno loops**, a **3D neon Hall of Fame stage wall**, **3D virtual arena implements (Whip, 28-tail Leather Flogger, Club Paddle, Velvet-Gloved Hand)**, and a **60 FPS Webcam Dough-Cam controller** with body/face-ignoring bounding-box computer vision.

Zero build step. Zero backend. Pure ES modules + Three.js (~530 KB total).

---

## Branches

| Branch | Purpose |
| --- | --- |
| `main` | **Spanko's Birthday Party Kiosk Edition** — boots straight into Immersive Mode with auto-starting upside-down Dough-Cam (`flipY: true`) for a tilted table camera over pullataikina dough. |
| `public-launch` | **Public / Viral Web Edition** — instant mouse/touch play without an upfront webcam permission popup, normal webcam orientation (`↕` 1-click flip), **📸 Share Score Card** PNG generator + clipboard challenge text, Open Graph / Twitter Card social meta tags, and mobile touch polish. |

---

## Run Locally

Serve the folder with any static HTTP server:

```bash
npx serve . -p 4173
```

Then open `http://localhost:4173`.

---

## Deploy Online (HTTPS Required for Webcam Dough-Cam)

Because this is a pure static site with no build step, you can publish `public-launch` in seconds:

- **Cloudflare Pages**: `npx wrangler pages deploy . --project-name=spankorium`
- **Vercel**: `npx vercel --prod`
- **Netlify**: `npx netlify deploy --prod --dir=.`
- **GitHub Pages**: Push to GitHub and enable **Settings → Pages → Deploy from branch (`public-launch` / `/ (root)`)**.

---

## Controls & Hotkeys

- **Spank / Swipe**: Slow tap = `GENTLE` (cyan), crisp smack = `FIRM` (amber), fast sweep = `SPANKO!` (hot pink). Avoid rare **Red `✕`** traps (`-450`).
- **Idle Start**: Spank hard anywhere on the main arena (or slap the dough on camera) to kick off a `3 → 2 → 1 → SPANKO!!` round!
- **`W`**: Cycle 3D implement (**⚡ Whip** → **🔥 Flog** → **🏓 Paddle** → **🖐️ Hand**)
- **`C`**: Toggle / calibrate **🎥 Dough-Cam** (with live `🙂 FACE`, `🚫 BODY`, `🖐️ HAND`, `🔥 FLOGGER`, `⚡ WHIP`, `🏓 PADDLE` bounding boxes)
- **`L`**: Open **🏆 Hall of Fame** modal
- **`M` / `N`**: Mute/unmute music · Next club track (`1`–`8`)
- **`F` / `I` / `Esc`**: Toggle Immersive Action Mode vs Studio Controls
