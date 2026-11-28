# VF: Survival / 超時空戰機: 生存

> Retro pixel-art transforming Valkyrie aerial combat survival game built with WebGL2 voxel/raymarched terrain, Canvas 2D cockpit HUD, and multi-portal HTML5 SDK packaging.

---

## 1. Game Overview (EN / 繁體中文)

### English
- **Title:** VF: Survival
- **Genre:** Arcade / 3D Rail-Free Aerial Combat / Endless Survival
- **Tagline:**
  > Bank knife-edge through a razor-tight canyon slit, transform between **Fighter**, **Gerwalk**, and **Battroid** mid-dogfight, and unleash Itano Circus missile salvos against escalating Zentradi waves!
- **Key Features:**
  - **10-Second Canyon Hook Intro:** Starts directly with a live 10s high-speed canyon slit knife-edge flythrough before bursting into an open desert basin, transforming to Battroid hover facing incoming bogies.
  - **Three-Stage Variable Transformation (`T`):**
    - **Fighter:** High cruise speed, agile roll/turn, long-range intercepts.
    - **Gerwalk:** Balanced VTOL air-brake flare and strafe precision.
    - **Battroid:** Vertical hover stability and maximum firepower output.
  - **Stage-Gated Endless Survival & Valkyrie Progression:**
    - **Stage 01 (`Red Canyon Citadel`)** locks sorties to **VF-1S Skull** to showcase core dogfighting.
    - Clearing Stage 01 unlocks the Hangar and enables rewarded ad / credit unlocks for **VF-1J Crimson** and **VF-19 Blaze** across **5 rotating biomes** (`Red Canyon`, `South Ataria Sea`, `Arctic Glacier`, `Macross Neon City`, `Orbital Asteroid Belt`) with endless difficulty scaling (`∞`).
  - **Three Purpose-Built Weapons & Itano Circus:**
    - `[4]` **GU-11 Rapid:** High-velocity anti-light rotary cannon.
    - `[5]` **Beam Laser:** Armor-piercing rail beam that pierces up to 4 targets.
    - `[6]` **5-Way Plasma:** Wide-arc explosive AoE fan for swarm control.
    - `[K]` / **Right-Click:** Multi-target **Itano Circus** homing micro-missile salvo with optional **Lock-On (`L`)** and target cycling (`Tab` / `X`).
  - **Multilingual UI (`EN` / `繁中` / `日本語`):** Defaults to English with instant runtime switching.

### 繁體中文 (Traditional Chinese)
- **遊戲名稱：** 超時空戰機: 生存 (VF: Survival)
- **遊戲類型：** 街機射擊 / 變形戰機空戰 / 無盡生存 (Endless Survival)
- **簡介：**
  > 側翼刀鋒穿越極窄赤砂峽谷隙縫，衝出遼闊盆地隨即變形迎戰蜂擁而上的傑特拉帝機群！自由切換 **戰機 (Fighter)**、**半機人 (Gerwalk)** 與 **機人 (Battroid)** 三段形態，發射板野馬戲團追蹤微飛彈突破無盡關卡！
- **核心特色：**
  - **10 秒峽谷出擊 Hook 動畫：** 開局直接進入高張力峽谷刀鋒側飛演出，穿過狹窄石縫後變形浮空迎敵，一鍵出擊。
  - **三段即時變形 (`T`)：** 戰機高速突進、半機人靈活懸停煞車、機人高火力輸出。
  - **過版制無盡生存與機體解鎖：** 第一關鎖定隊長機 **VF-1S 骷髏**；過關後開啟機庫與獎勵解鎖，可換乘 **VF-1J 紅蓮**、**VF-19 烈焰** 征戰五大循環戰場。
  - **三種差異化主武裝與板野微飛彈：** 速射機砲對輕甲、貫通雷射破重甲、五向電漿範圍爆破，搭配鎖定追蹤齊射微飛彈與無敵桶滾閃避 (`E`)。

---

## 2. Controls / 操作指南

| Action / 操作 | Keyboard & Mouse / 鍵盤滑鼠 | Touch / 手機觸控 |
| :--- | :--- | :--- |
| **Flight & Altitude / 飛行與升降** | `W A S D` / Arrow Keys / Mouse | Left Virtual Stick / 左側虛擬搖桿 |
| **Afterburner / 後燃器加速** | `Shift` | — |
| **Air Brake / 減速煞車** | `Q` / `Ctrl` | — |
| **Barrel Roll (i-frames) / 閃避桶滾** | `E` | `EVADE` / `閃避` |
| **Primary Fire / 主武裝射擊** | `Space` / `J` / Left-Click | `FIRE` / `射擊` |
| **Itano Micro-Missiles / 追蹤微飛彈** | `K` / Right-Click | `MSL` / `微飛彈` |
| **Transform Mode / 三段變形** | `T` | `MODE` / `變形` |
| **Switch Weapon / 切換武裝** | `F` or `4` / `5` / `6` | `WPN` / `武裝` |
| **Aim Lock & Cycle Target / 鎖定目標** | `L` (toggle), `Tab` / `X` (cycle) | `LOCK` / `鎖定` |
| **Camera View / 切換視角** | `V` / `C` or `1` / `2` / `3` | `CAM` / `視角` |
| **Pause / Audio / Restart** | `P` or `Esc` · `M` · `R` | Top HUD buttons |

---

## 3. Local Development & Testing

```bash
# Install dependencies
npm install --legacy-peer-deps

# Start local dev server (http://localhost:3000)
npm run dev

# Run TypeScript check
npm run lint

# Run unit, game-balance & security/anti-cheat tests
npm test
```

### Portal-Specific Builds (`VITE_PORTAL` Isolation)

Each portal build writes to its own output directory, uses relative `./` asset paths, and injects **only** that platform's official SDK `<script>` via `vite.config.ts`:

| Command | Output Dir | Portal Target | Injected SDK / Monetization |
| :--- | :--- | :--- | :--- |
| `npm run build` | `dist/` | GitHub Pages / Standalone | Google AdSense H5 Games (`VITE_ADSENSE_CLIENT_ID`) + Direct Ad Link (`VITE_AD_DIRECT_URL`) |
| `npm run build:crazygames` | `dist-cg/` | CrazyGames (SDK v3) | `https://sdk.crazygames.com/crazygames-sdk-v3.js` |
| `npm run build:bountyboard` | `dist-bb/` | BountyBoard Arcade | `https://www.bountyboard.gg/arcade-sdk/v1.js` |
| `npm run build:y8` | `dist-y8/` | Y8 Games (Minimal SDK v2) | `https://cdn.y8.com/minimal-sdk/2-0/y8.min.js` |
| `npm run build:gamepix` | `dist-gp/` | GamePix (SDK v3) | `https://integration.gamepix.com/sdk/v3/gamepix.sdk.js` |
| `npm run build:yandex` | `dist-ya/` | Yandex Games (SDK v2) | `/sdk.js` |

---

## 4. Multi-Portal CI/CD, Monetization & Deployment (`.github/workflows/game-release.yml`)

All five rewarded "View Ad" placements (**+350 Credits**, **Overdrive +15%**, **Overcharge +25%**, **VF-1J / VF-19 Swap Unlock**, and **100% Sortie Revive**) plus optional Game Over retry interstitials route automatically through the active platform's native monetization SDK, pause Web Audio cleanly during ad playback, block early-dismissal reward exploits, and fall back to the supply modal only when native ad fill is absent.

Pushing to `main` / `master` (or manually triggering **Build Game Release & Deploy** in the GitHub **Actions** tab) runs `npm run lint`, executes `npm test`, builds all 6 platform bundles, and uploads ready-to-submit ZIP artifacts:

1. **GitHub Pages (`dist/` + `game-portal-release.zip`)**
   - In GitHub repository **Settings -> Pages**, set **Build and deployment -> Source** to **GitHub Actions**.
   - The `check_pages` step auto-detects Pages workflow mode; if enabled, `deploy-pages` publishes `dist/` automatically to `https://<owner>.github.io/<repo>/`. If not enabled yet, `deploy-pages` is safely skipped while all 6 ZIP artifacts still build cleanly.
   - **Real Ad Linkage for GitHub Pages (Variables / Secrets):**
     - **Google AdSense H5 Games Ads (`adBreak` / `adConfig`):** Set `VITE_ADSENSE_CLIENT_ID` (e.g. `ca-pub-xxxxxxxxxxxxxxxx`) to inject `adsbygoogle.js` and serve real Google rewarded video & retry interstitial ads. Set `VITE_ADSENSE_TEST_MODE=true` during QA testing.
     - **Direct Sponsor / Ad Network Link:** Set `VITE_AD_DIRECT_URL` (strictly `https://` or `http://`), plus optional `VITE_AD_SPONSOR_NAME` and `VITE_AD_CTA_LABEL`, to display a real clickable sponsor link button inside the Supply Drop View-Ad modal when AdSense fill is unavailable or unconfigured.
2. **CrazyGames (`crazygames-release.zip`)**
   - Integrates `CrazyGames.SDK` v3 (`init`, `gameplayStart`, `gameplayStop`, `happytime`, `ad.requestAd('rewarded' | 'midgame')`, and AES-GCM encrypted `user.submitScore`).
   - Optional repository secrets:
     - `VITE_CG_LEADERBOARD_KEY`: Base64 encryption key from CrazyGames Developer Portal for encrypted score submission.
     - `CRAZYGAMES_TOKEN`: Enables automatic CLI upload via `@crazygames/sdk-cli`; otherwise download `crazygames-release.zip` and upload manually in the CrazyGames portal.
3. **BountyBoard (`bountyboard-release.zip`)**
   - Integrates `window.BBArcade` (`init`, `gameLoadingFinished`, `gameplayStart`/`gameplayStop`, placement-tagged `prepareRewardedAd` + synchronous `show()` with `rewardedAd()` fallback, `submitScore`/`gameOver`, and storage shim).
4. **Y8 Games (`y8-release.zip`)**
   - Integrates Y8 Minimal SDK v2 (`init`, placement-tagged `showAd({ type: 'reward' | 'interstitial' })`, `saveLeaderboardScore`).
   - Configure repository variables/secrets:
     - `VITE_Y8_APP_ID`: Your Y8 Application ID.
     - `VITE_Y8_LEADERBOARD_TABLE` (optional): Leaderboard table name (defaults to `Leaderboard`).
5. **GamePix (`gamepix-release.zip`)**
   - Integrates `window.GamePix` (`loaded()`, `rewardAd()`, `interstitialAd()`, `updateScore()`, `happyMoment()`).
   - Download `gamepix-release.zip` and upload directly in the GamePix Developer Dashboard (or host via GitHub Pages).
6. **Yandex Games (`yandex-release.zip`)**
   - Integrates `YaGames.init()` (`features.LoadingAPI.ready()`, `features.GameplayAPI.start()`/`stop()`, `adv.showRewardedVideo()`, `adv.showFullscreenAdv()`, and optional `getLeaderboards().setLeaderboardScore()`).
   - Optional repository variable:
     - `VITE_YANDEX_LEADERBOARD` (optional): Technical leaderboard name (defaults to `highscore`).

---

## 5. Architecture & Integrity

- `src/patrol/` — WebGL2 raymarched terrain renderer (`worldRenderer.ts`), Canvas 2D HUD (`cockpitRenderer.ts`), survival engine & wave/weapon balance (`survival.ts`), procedural biomes & Valkyrie specs (`stages.ts`), Web Audio synth (`audio.ts`), HMAC-SHA256-style signed storage & ad-claim anti-cheat (`integrity.ts`), and EN / 繁體中文 / 日本語 localization (`i18n.ts`).
- `src/sdk/` — Build-isolated multi-portal SDK adapters (`platform.ts`, `crazygames.ts`, `bountyboard.ts`, `y8.ts`, `gamepix.ts`, `yandex.ts`, `standalone.ts`).
- `.github/workflows/game-release.yml` — Automated lint, unit/balance/security test verification, 6-platform ZIP packaging, and GitHub Pages / CrazyGames deployment.
