# Deadman's Circuit (v8)

A hardcore asymmetric 3D bomb defusal web game for **1–4 players**, built with **Three.js PBR**, **Supabase Realtime (Broadcast + Presence)**, **Dynamic Per-Round Seeded Rules**, an interactive **2-Page Book Field Manual**, **Automatic Random Role Rotation**, and **PWA Installable App** support.

---

## Deploying to GitHub Pages (Free + Installable App)

1. Create a new **Public** repository on GitHub (e.g. `deadmans-circuit`).
2. Extract `deadmans-circuit.zip` and upload all files & folders (`index.html`, `styles.css`, `manifest.webmanifest`, `sw.js`, all `.js` and `.png` files) directly to the root of your repository.
3. Open **Settings → Pages**:
   - **Source:** Deploy from a branch
   - **Branch:** `main` / `/ (root)`
   - Click **Save**.
4. Wait ~60 seconds and visit `https://<your-username>.github.io/<repo-name>/`.

### Installing as an App (Android / iOS / Desktop)
* **Android Chrome / Edge:** Tap the **⬇ Install App** button inside the lobby (or browser menu → *Install app*).
* **iOS Safari:** Tap **Share → Add to Home Screen**.
* **Windows / macOS Chrome or Edge:** Click the install icon in the address bar.
* Once installed, Solo Practice and Voice Co-op work **fully offline** via the Service Worker cache.

---

## Multiplayer Modes & Automatic Role Rotation

### 1. Voice Co-op (Zero Backend, Works Offline)
1. Hop on Discord, WhatsApp, or a phone call with 1–3 friends.
2. Select **Voice Co-op** and enter the exact same **Squad Roster** (2–4 callsigns separated by commas, e.g. `VIPER, GHOST, ECHO`), **Base Seed**, and **Difficulty**.
3. Each player selects their own name in **Who Are You?**.
4. Roles (**Defuser** + **Experts 1–3**) are **randomly assigned** and **automatically rotate every round** when you tap **Next Round**, ensuring nobody gets stuck as Defuser twice in a row.

### 2. Supabase Live Lobby (Real-Time Sync)
1. Create a free project at [supabase.com](https://supabase.com). No database tables or SQL needed — Realtime Broadcast & Presence work out of the box.
2. Copy your **Project URL** and **anon / publishable key** from *Project Settings → API*.
3. Either paste them in the **Supabase Live** tab inside the game, or hardcode them once in `config.js` so friends join rooms in 1 click via `?room=CODE`.
4. When the Host clicks **Deploy Round** or **Next Round (Rotate Roles)**, roles are shuffled automatically and synced to all connected players.

---

## Controls
* **Drag** to orbit the 3D ordnance briefcase · **Scroll / Pinch** to zoom.
* **Keys `1–6` or Bottom Face Dock:** Snap camera to Front, Top HUD, Left Wall (Batteries/Port), Right Wall (Serial/Indicator), Detail Zoom, or Back Face (Thermal Vent).
* **Key `M`:** Toggle Field Manual drawer (Solo Practice).
* **Arrow Keys `← / →` or Swipe:** Flip pages in the 2-Page Field Manual.
