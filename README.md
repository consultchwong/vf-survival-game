# VF: Survival (`超時空戰機: 生存`)

A retro pixel-art 3D transforming **Valkyrie aerial combat survival** game powered by WebGL2 raymarched terrain, Canvas 2D cockpit HUD, and Web Audio synthesis. Thread knife-edge through a razor-tight canyon slit, dynamically transform mid-flight between **Fighter**, **Gerwalk**, and **Battroid**, and unleash curving **Itano Circus** micro-missile salvos across five escalating biomes!

---

## English · Game Overview & Submission Metadata

* **Game Title**: `VF: Survival` (`超時空戰機: 生存`)
* **Genre**: Arcade / 3D Variable-Fighter Aerial Combat / Endless Survival
* **Supported Languages**: **English (`en`, default)**, **Traditional Chinese (`zh-TW`)**, **Japanese (`ja`)** — instant runtime switching from Title, HUD, and Pause menus.
* **Short Tagline**: Bank knife-edge through a razor canyon slit, transform between Fighter, Gerwalk & Battroid mid-dogfight, and unleash Itano Circus missile salvos!
* **Description**: Take flight in **VF: Survival**, a fast-paced retro pixel-art 3D mecha combat game inspired by classic variable-fighter dogfights. Launch straight out of a dramatic 10-second canyon slit flythrough into open aerial battlegrounds, seamlessly shifting between high-speed **Fighter**, hovering **Gerwalk VTOL**, and heavy-firepower **Battroid** modes. Switch on the fly between the rapid **GU-11** rotary cannon, 4-target piercing **Beam Laser**, and **5-Way Plasma** AoE bursts, or engage multi-target Lock-On to fire curving **Itano Circus** micro-missile barrages while barrel-rolling (`E`) through incoming enemy volleys. Clear Stage 1 (`Red Canyon Citadel`) with the **VF-1S Skull** to open the Hangar and unlock **VF-1J Crimson** and **VF-19 Blaze** across five rotating biomes (`Red Canyon`, `South Ataria Sea`, `Arctic Glacier`, `Macross Neon City`, and `Orbital Asteroid Belt`) with endless survival scaling.
* **Keywords / Tags**: `arcade`, `shooter`, `flight`, `mecha`, `valkyrie`, `macross`, `pixel art`, `3d`, `survival`, `webgl`, `boss fight`, `action`

### How to Play & Controls

| Control / Input | Action | Touch / Mobile |
| :--- | :--- | :--- |
| **`W A S D` / Arrow Keys / Mouse** | Flight pitch, climb, dive & steering | Left Virtual Stick |
| **`Shift`** | Afterburner speed boost | — |
| **`Q` / `Ctrl`** | Air brake (near-stationary hover in Battroid) | — |
| **`E`** | Barrel Roll dodge (invulnerability frames) | `EVADE` |
| **`Space` / `J` / Left-Click** | Fire active primary weapon (`GU-11` / `Laser` / `Plasma`) | `FIRE` |
| **`K` / Right-Click** | Fire Itano Circus homing micro-missile salvo | `MSL` |
| **`T`** | Transform mode (`Fighter` → `Gerwalk` → `Battroid`) | `MODE` |
| **`F` or `4` / `5` / `6`** | Cycle or select weapon (`GU-11` / `Beam Laser` / `5-Way Plasma`) | `WPN` |
| **`L` · `Tab` / `X`** | Toggle Auto-Track Lock-On / Cycle target | `LOCK` |
| **`V` / `C` or `1` / `2` / `3`** | Cycle camera (`Top` / `Chase` / `Cockpit HUD`) | `CAM` |
| **`P` or `Esc` · `M` · `R`** | Pause / Mute Audio / Restart Sortie | Top HUD buttons |

### Core Features & Monetization Architecture

* **Three Variable Modes & Balanced Weapon Triangle**:
  * **Fighter** (`max speed`, wide pursuit) vs **Gerwalk** (`VTOL strafe & air-brake`) vs **Battroid** (`hover lock-on`, `-50%` missile reload, `+15%` weapon damage).
  * **GU-11 Rapid** shreds agile Regult/Glaug squads; **Beam Laser** pierces 4 targets & armored Nosjad/Cruisers; **5-Way Plasma** clears swarms with 18u AoE blasts.
* **5 Rewarded Placements + Safe GitHub Pages Fallback**:
  1. **Hangar Supply Credits (`credits`)**: `+350 CR` (session-capped & cooldown-protected).
  2. **Overdrive Valkyrie (`overdrive`)**: `+15%` speed/turn & `125 Max HP` (`300 CR` or Rewarded Ad).
  3. **Overcharge Weapon (`overcharge`)**: `+25%` damage & `+2` micro-missiles (`300 CR` or Rewarded Ad).
  4. **Stage-Clear Valkyrie Swap (`swap`)**: Unlock **VF-1J** & **VF-19** after clearing Stage 1.
  5. **100% Sortie Revive (`revive`)**: One full-armor emergency revive with 3s shield per stage.
  * **Zero-Config GitHub Pages Support**: If you do not configure a Google AdSense account (`VITE_ADSENSE_CLIENT_ID` left empty), GitHub Pages skips AdSense automatically and uses the built-in 5-second **Supply Drop Claim Modal** (plus optional `VITE_AD_DIRECT_URL` sponsor link if set).

---

## 繁體中文 · 遊戲簡介與平台上架資訊

* **遊戲名稱**：超時空戰機: 生存（`VF: Survival`）
* **遊戲類型**：復古像素 3D 變形戰機空戰／無盡生存射擊
* **支援語系**：**English（預設英文）**、**繁體中文**、**日本語**（標題畫面、戰鬥 HUD 與暫停選單皆可即時切換）。
* **核心特色**：
  * **10 秒峽谷隙縫 Hook 開場**：開局戰機以刀鋒側飛貼地衝過極窄赤砂峽谷隙縫，衝出遼闊盆地隨即變形機人上下浮空迎戰蜂擁而上的傑特拉帝機群。
  * **三段即時變形 (`T`) 與差異化武裝 (`4/5/6`)**：戰機高速追擊、半機人 VTOL 靈活懸停煞車、機人高火力防禦；搭配速射機砲（對輕甲）、貫通雷射（破重甲貫穿 4 敵）、五向電漿（範圍爆破）與板野馬戲團追蹤微飛彈（`K`／右鍵）及桶滾無敵閃避（`E`）。
  * **五大循環戰場與商業化機制**：首關鎖定 **VF-1S 骷髏**，通關後開啟機庫並可解鎖 **VF-1J 紅蓮**、**VF-19 烈焰** 征戰無盡關卡；整合 5 大獎勵節點（+350 軍費、機體過載、武裝超頻、過關換機、100% 復活），在未設定 AdSense 帳號的 GitHub Pages 環境會自動跳過 AdSense 並啟用內建 5 秒補給領取視窗。

---

## 简体中文 · 游戏简介与平台上架信息

* **游戏名称**：超时空战机: 生存（`VF: Survival`）
* **游戏类型**：复古像素 3D 变形战机空战／无尽生存射击
* **支持语言**：**English（默认英文）**、**繁体中文**、**日本語**（支持游戏内实时切换）。
* **核心特色**：
  * **10 秒峡谷狭缝开局演出**：战机侧翼刀锋穿越极窄赤砂石缝，冲出盆地后瞬间变形人形机甲悬停迎击海量敌机群。
  * **三段实时变形与武器克制**：**Fighter / Gerwalk / Battroid** 三态自由切换，结合速射机炮、贯通激光、五向等离子与板野马戏团追踪微导弹，迎战五大循环战场与巨型巡洋舰 Boss。
  * **多平台商业化与无账号兜底**：原生对接 CrazyGames、BountyBoard、Y8、GamePix、Yandex 激励广告与排行榜；GitHub Pages 若未配置 AdSense 账号则自动跳过并沿用内置 5 秒补给领取弹窗。

---

## Technical Architecture & Local Scripts

* **Rendering & Engine**: WebGL2 raymarched voxel terrain (`worldRenderer.ts`), Canvas 2D vector/pixel cockpit (`cockpitRenderer.ts`), simulation-balanced wave combat (`survival.ts`), Web Audio synth (`audio.ts`), signed localStorage & claim anti-cheat (`integrity.ts`).
* **Multi-Portal SDK Adapters**: `src/sdk/` (`platform.ts`, `standalone.ts`, `crazygames.ts`, `bountyboard.ts`, `y8.ts`, `gamepix.ts`, `yandex.ts`) with build-time `VITE_PORTAL` isolation in `vite.config.ts`.

```bash
# Install dependencies
npm install --legacy-peer-deps

# Start local dev server (http://localhost:3000)
npm run dev

# Type-check & run unit, balance, security & SDK tests
npm run lint
npm test

# Build portal-specific bundles
npm run build              # dist/     (GitHub Pages / Standalone)
npm run build:crazygames   # dist-cg/  (CrazyGames SDK v3)
npm run build:bountyboard  # dist-bb/  (BountyBoard Arcade SDK)
npm run build:y8           # dist-y8/  (Y8 Minimal SDK v2)
npm run build:gamepix      # dist-gp/  (GamePix SDK v3)
npm run build:yandex       # dist-ya/  (Yandex Games SDK v2)
```

### Automated Packaging & Store Media Pipeline

* **Build & Deploy Workflow (`.github/workflows/game-release.yml`)**: Automatically builds & uploads all 6 portal ZIP artifacts and deploys `dist/` to GitHub Pages when Pages workflow source is enabled.
* **Platform Media Pack Workflow (`.github/workflows/generate-media.yml`)**: Trigger manually from **Actions → Generate Platform Media Pack (All Portals)** to render & package compliant covers, clean no-text GamePix icons, Yandex 512×512 maskable icons, screenshots, and trimmed muted gameplay MP4s for **CrazyGames**, **BountyBoard**, **Y8**, **GamePix**, **Yandex Games**, and **Social Shorts** (`scripts/record-media.mjs`).
* See **[DEPLOY_GUIDE.md](./DEPLOY_GUIDE.md)** for full portal setup steps, optional repository variables/secrets, and exact submission checklists.
