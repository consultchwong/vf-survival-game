# VF: Survival — Multi-Portal Deployment & Store Media Guide

This guide covers automated builds (`.github/workflows/game-release.yml`), one-click promotional media generation (`.github/workflows/generate-media.yml`), GitHub Pages monetization behavior, and exact submission checklists for **CrazyGames**, **BountyBoard**, **Y8**, **GamePix**, and **Yandex Games**.

---

## 1. Automated Builds & Artifacts (`.github/workflows/game-release.yml`)

Pushing to `main` / `master` (or manually triggering **Build Game Release & Deploy** in the GitHub **Actions** tab) validates TypeScript (`npm run lint`), runs unit/balance/anti-cheat tests (`npm test`), and builds six isolated portal ZIPs:

| Artifact Name | Build Command | Output Dir | Portal Target & Injected SDK |
| :--- | :--- | :--- | :--- |
| `game-portal-release` | `npm run build` | `dist/` | **GitHub Pages / Standalone** (Zero external SDK by default; optional AdSense / Sponsor link) |
| `crazygames-release` | `npm run build:crazygames` | `dist-cg/` | **CrazyGames** (`crazygames-sdk-v3.js`) |
| `bountyboard-release` | `npm run build:bountyboard` | `dist-bb/` | **BountyBoard Arcade** (`bountyboard.gg/arcade-sdk/v1.js`) |
| `y8-release` | `npm run build:y8` | `dist-y8/` | **Y8 Games** (`cdn.y8.com/minimal-sdk/2-0/y8.min.js`) |
| `gamepix-release` | `npm run build:gamepix` | `dist-gp/` | **GamePix** (`gamepix.sdk.js`) |
| `yandex-release` | `npm run build:yandex` | `dist-ya/` | **Yandex Games** (`/sdk.js`) |

---

## 2. GitHub Pages Setup & Rewarded Ad Behavior (No AdSense Account Needed)

1. In your GitHub repository, open **Settings → Pages** and set **Build and deployment → Source** to **GitHub Actions**.
2. Every push to `main` automatically deploys `dist/` to `https://<your-username>.github.io/<repo-name>/`.
3. **AdSense is completely optional:**
   - If you **do not** set `VITE_ADSENSE_CLIENT_ID` (left blank / unconfigured), `vite.config.ts` skips injecting Google AdSense completely and `StandaloneAdapter` routes straight to the built-in 5-second **Supply Drop Claim Modal** (`CLAIM`), so Credits, Overdrive, Overcharge, Valkyrie Swap, and 100% Revive all work out of the box without any account or API key.
   - If you later set `VITE_AD_DIRECT_URL` (plus optional `VITE_AD_SPONSOR_NAME` / `VITE_AD_CTA_LABEL`), a clickable sponsor card appears inside the Supply Drop modal.
   - If you later add `VITE_ADSENSE_CLIENT_ID` (`ca-pub-...`) and AdSense fill is blocked or unavailable in a player's browser, `StandaloneAdapter` automatically falls back to the 5-second Supply Drop claim modal within 1.5s without locking the UI.

---

## 3. One-Click Store Media Pack Generator (`.github/workflows/generate-media.yml`)

Open the GitHub **Actions** tab → **Generate Platform Media Pack (All Portals)** → **Run workflow**, and choose `all` (or any single portal: `crazygames`, `bountyboard`, `y8`, `gamepix`, `yandex`, `social`).

The workflow launches headless Chromium with WebGL2 SwiftShader, captures high-resolution covers (`?lang=en` branded & `?clean=1` text-free), records real multi-mode Valkyrie combat (`Fighter` / `Gerwalk` / `Battroid`, `GU-11` / `Laser` / `5-Way Plasma`, **Itano Circus** missiles, **Cockpit HUD**), trims initial load frames so videos start immediately on live action, and uploads ready-to-upload portal packs containing the matching game `.zip` + exact media files + `SUBMISSION_GUIDE.txt`.

### Exact Media Specifications Packaged Per Platform

| Platform Artifact | Covers / Icons | Screenshots | Videos |
| :--- | :--- | :--- | :--- |
| **`crazygames-media-pack`** | `1920×1080` (16:9)<br>`800×1200` (2:3)<br>`800×800` (1:1) | 3 × `1920×1080` PNG | Landscape `1920×1080` MP4 (0.5s cover + 16.5s muted gameplay)<br>Portrait `800×1200` MP4 (0.5s cover + 16.5s muted gameplay) |
| **`bountyboard-media-pack`** | `1920×1080` JPG & `1280×720` PNG (16:9) | 3 × `1920×1080` PNG | `1280×720` 16:9 muted MP4 preview |
| **`y8-media-pack`** | `1920×1080` Landscape Promo<br>`1080×1920` Portrait Promo<br>`760×570` Card Promo (≤2 MB) | 3 × `760×570` (4:3, ≤2 MB)<br>3 × `1280×720` (16:9, ≤5 MB) | `1280×720` (16:9, ≥15s MP4)<br>`960×720` (4:3, ≥15s MP4) — starts straight on gameplay |
| **`gamepix-media-pack`** | **Zero-text clean art** (`?clean=1`):<br>`250×250`, `100×100`, `512×512` PNG icons<br>`1360×850` & `1920×1080` JPG covers | 3 × `1280×720` PNG | — |
| **`yandex-media-pack`** | `512×512` maskable-safe PNG icon<br>`800×470` PNG catalog cover<br>`1560×520` JPG collections hero | 3 × `1280×720` Desktop PNG<br>2 × `720×1280` Mobile PNG | Horizontal `1280×720` MP4 (≤28s)<br>Vertical `720×1280` MP4 (≤28s) |

---

## 4. Portal Upload & QA Checklists

1. **CrazyGames:** Upload `crazygames-release.zip` + the 3 covers + 2 silent MP4 videos from `crazygames-media-pack`. Verify `gameplayStart`/`gameplayStop`, Pause, and Rewarded Ads in the **CrazyGames QA Tool**. Set optional `VITE_CG_LEADERBOARD_KEY` / `CRAZYGAMES_TOKEN` secrets if using encrypted score upload or CLI deploys.
2. **BountyBoard Arcade:** Upload `bountyboard-release.zip` (or use your GitHub Pages HTTPS URL), attach the 16:9 cover & screenshots, and paste the ready-made 100+ word description from `SUBMISSION_GUIDE.txt`.
3. **Y8 Games:** Set `VITE_Y8_APP_ID` (and optional `VITE_Y8_LEADERBOARD_TABLE`), rebuild/download `y8-release.zip` from `y8-media-pack`, and upload the `760×570`, `1280×720`, `1920×1080`, `1080×1920` images and `≥15s` MP4s in the Y8 Media tab.
4. **GamePix:** Upload `gamepix-release.zip` (or link GitHub Pages URL) and use only the text-free `gamepix-icon-*` and `gamepix-cover-*` files from `gamepix-media-pack`.
5. **Yandex Games:** Upload `yandex-release.zip` (keep optional `VITE_YANDEX_LEADERBOARD` aligned with your Yandex Console leaderboard technical ID), plus the `512×512` icon, `800×470` cover, `1560×520` hero, Desktop & Mobile screenshots, and promo MP4s from `yandex-media-pack`.
