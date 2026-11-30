import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';

const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');

const BASE_URL = (process.env.TRAILER_URL || 'http://127.0.0.1:4173/').replace(/\?.*$/, '');
const OUTPUT_DIR = path.resolve(process.cwd(), 'media-output');
const RAW_DIR = path.join(OUTPUT_DIR, 'raw');
const PLATFORM = (process.env.MEDIA_PLATFORM || 'all').trim().toLowerCase();

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const LAUNCH_ARGS = [
  '--no-sandbox',
  '--disable-dev-shm-usage',
  '--enable-webgl',
  '--ignore-gpu-blocklist',
  '--use-gl=angle',
  '--use-angle=swiftshader',
];

function wantsPlatform(...names) {
  if (PLATFORM === 'all') return true;
  return names.includes(PLATFORM);
}

async function openReadyPage(browser, width, height, url, videoDir = null) {
  const ctxCreatedAt = Date.now();
  const options = {
    viewport: { width, height },
    deviceScaleFactor: 1,
  };
  if (videoDir) {
    options.recordVideo = { dir: videoDir, size: { width, height } };
  }
  const context = await browser.newContext(options);
  const page = await context.newPage();
  await page.addInitScript(() => {
    try {
      localStorage.setItem('vf_survival_locale', 'en');
    } catch {
      // ignore
    }
  });
  await page.goto(url, { waitUntil: 'domcontentloaded' });

  // Wait until terrain worker finishes and state enters title or playing
  await page.waitForFunction(
    () => {
      const s = document.body?.dataset?.state;
      return s === 'title' || s === 'playing';
    },
    null,
    { timeout: 45000 }
  );
  const readyOffsetSec = Math.max(0.2, (Date.now() - ctxCreatedAt) / 1000 + 0.15);
  return { context, page, readyOffsetSec };
}

async function waitIntroElapsed(page, targetSec) {
  await page.waitForFunction(
    (t) => parseFloat(document.body?.dataset?.introElapsed || '0') >= t,
    targetSec,
    { timeout: 45000 }
  );
}

/**
 * Capture crisp static title covers (both branded VF: Survival covers and GamePix-compliant text-free artwork).
 */
async function captureCovers(browser) {
  // 1. Landscape Hero Battroid + Swarm (1920x1080) - Branded
  if (wantsPlatform('crazygames', 'bountyboard', 'y8', 'yandex')) {
    const { context, page } = await openReadyPage(browser, 1920, 1080, `${BASE_URL}?lang=en`);
    await waitIntroElapsed(page, 8.2);
    await sleep(300);
    await page.screenshot({ path: path.join(RAW_DIR, 'cover-landscape-1920x1080.png') });
    await context.close();
    console.log('Captured branded cover-landscape-1920x1080.png');
  }

  // 2. Portrait Canyon Knife-Edge Slit (800x1200) - Branded
  if (wantsPlatform('crazygames', 'y8')) {
    const { context, page } = await openReadyPage(browser, 800, 1200, `${BASE_URL}?lang=en`);
    await waitIntroElapsed(page, 2.3);
    await sleep(200);
    await page.screenshot({ path: path.join(RAW_DIR, 'cover-portrait-800x1200.png') });
    await context.close();
    console.log('Captured branded cover-portrait-800x1200.png');
  }

  // 3. Square Battroid Standoff (800x800) - Branded
  if (wantsPlatform('crazygames')) {
    const { context, page } = await openReadyPage(browser, 800, 800, `${BASE_URL}?lang=en`);
    await waitIntroElapsed(page, 8.2);
    await sleep(250);
    await page.screenshot({ path: path.join(RAW_DIR, 'cover-square-800x800.png') });
    await context.close();
    console.log('Captured branded cover-square-800x800.png');
  }

  // 4. Clean Text-Free Key Art (GamePix NO-TEXT compliance & Yandex 512x512 Maskable Icon)
  if (wantsPlatform('gamepix', 'yandex')) {
    const { context, page } = await openReadyPage(browser, 1920, 1080, `${BASE_URL}?lang=en&clean=1`);
    await waitIntroElapsed(page, 8.2);
    await sleep(250);
    await page.screenshot({ path: path.join(RAW_DIR, 'clean-landscape-1920x1080.png') });
    await context.close();

    const sq = await openReadyPage(browser, 800, 800, `${BASE_URL}?lang=en&clean=1`);
    await waitIntroElapsed(sq.page, 8.2);
    await sleep(250);
    await sq.page.screenshot({ path: path.join(RAW_DIR, 'clean-square-800x800.png') });
    await sq.context.close();
    console.log('Captured clean no-text artwork (1920x1080 & 800x800)');
  }
}

/**
 * Drive 18s+ of exciting multi-mode Valkyrie dogfighting with Lock-On, Itano Circus missiles,
 * Fighter/Gerwalk/Battroid transformations, Barrel Roll, and Cockpit HUD view.
 */
async function driveCombatChoreography(page, shotCallbacks = []) {
  const shotMap = new Map(shotCallbacks.map((s) => [s.at, s.path]));

  await sleep(450);
  // Phase 1 (~4.8s): Fighter Canyon Charge -> Lock-On -> GU-11 tracers + Itano Circus salvo
  await page.keyboard.press('KeyL');
  await page.keyboard.down('Space');
  await page.keyboard.down('ArrowRight');
  await sleep(1100);
  await page.keyboard.up('ArrowRight');
  await page.keyboard.press('KeyK');
  await sleep(750);
  if (shotMap.has('fighter_itano')) {
    await page.screenshot({ path: shotMap.get('fighter_itano') });
  }
  await page.keyboard.down('ArrowLeft');
  await sleep(1200);
  await page.keyboard.up('ArrowLeft');
  await sleep(900);

  // Phase 2 (~4.8s): Transform -> Gerwalk VTOL strafe with 5-Way Plasma
  await page.keyboard.press('KeyT');
  await page.keyboard.press('Digit6');
  await page.keyboard.down('ArrowUp');
  await sleep(900);
  await page.keyboard.up('ArrowUp');
  await page.keyboard.press('KeyK');
  await sleep(1100);
  if (shotMap.has('gerwalk_plasma')) {
    await page.screenshot({ path: shotMap.get('gerwalk_plasma') });
  }
  await sleep(1800);

  // Phase 3 (~4.8s): Transform -> Battroid Hover + Piercing Beam Laser + Barrel Roll
  await page.keyboard.press('KeyT');
  await page.keyboard.press('Digit5');
  await page.keyboard.down('KeyQ');
  await sleep(1200);
  await page.keyboard.press('KeyK');
  await sleep(900);
  if (shotMap.has('battroid_laser')) {
    await page.screenshot({ path: shotMap.get('battroid_laser') });
  }
  await page.keyboard.up('KeyQ');
  await page.keyboard.press('KeyE');
  await sleep(1400);

  // Phase 4 (~4.4s): Cockpit HUD Lock-On Salvo -> back to Chase
  await page.keyboard.press('Digit3');
  await sleep(1400);
  await page.keyboard.press('KeyK');
  await sleep(800);
  if (shotMap.has('cockpit_hud')) {
    await page.screenshot({ path: shotMap.get('cockpit_hud') });
  }
  await page.keyboard.press('Digit2');
  await sleep(1300);
  await page.keyboard.up('Space');
}

async function recordGameplayVideo(browser, key, width, height, filename, shots = []) {
  const tempVideoDir = path.join(RAW_DIR, `tmp-${key}`);
  fs.mkdirSync(tempVideoDir, { recursive: true });

  const { context, page, readyOffsetSec } = await openReadyPage(
    browser,
    width,
    height,
    `${BASE_URL}?autostart=1&lang=en`,
    tempVideoDir
  );

  await driveCombatChoreography(page, shots);

  const video = page.video();
  await context.close();
  const recorded = await video.path();
  const outPath = path.join(RAW_DIR, filename);
  fs.copyFileSync(recorded, outPath);
  fs.rmSync(tempVideoDir, { recursive: true, force: true });
  console.log(`Recorded ${key} (${width}x${height}, trimOffset=${readyOffsetSec.toFixed(2)}s) -> ${filename}`);
  return readyOffsetSec;
}

async function captureNativeScreenshots(browser) {
  // Full-HD 1920x1080 gameplay screenshots for CrazyGames, BountyBoard & Y8
  if (wantsPlatform('crazygames', 'bountyboard', 'y8')) {
    const { context, page } = await openReadyPage(browser, 1920, 1080, `${BASE_URL}?autostart=1&lang=en`);
    await driveCombatChoreography(page, [
      { at: 'fighter_itano', path: path.join(RAW_DIR, 'shot-1920x1080-1.png') },
      { at: 'battroid_laser', path: path.join(RAW_DIR, 'shot-1920x1080-2.png') },
      { at: 'cockpit_hud', path: path.join(RAW_DIR, 'shot-1920x1080-3.png') },
    ]);
    await context.close();
    console.log('Captured native 1920x1080 action screenshots');
  }

  // Native 760x570 (4:3) Y8 Standard Screenshots
  if (wantsPlatform('y8')) {
    const { context, page } = await openReadyPage(browser, 760, 570, `${BASE_URL}?autostart=1&lang=en`);
    await driveCombatChoreography(page, [
      { at: 'fighter_itano', path: path.join(RAW_DIR, 'shot-760x570-1.png') },
      { at: 'gerwalk_plasma', path: path.join(RAW_DIR, 'shot-760x570-2.png') },
      { at: 'battroid_laser', path: path.join(RAW_DIR, 'shot-760x570-3.png') },
    ]);
    await context.close();
    console.log('Captured native 760x570 (4:3) Y8 screenshots');
  }
}

async function main() {
  fs.mkdirSync(RAW_DIR, { recursive: true });
  const trimOffsets = {};
  const browser = await chromium.launch({ headless: true, args: LAUNCH_ARGS });

  try {
    await captureCovers(browser);

    if (wantsPlatform('crazygames', 'bountyboard', 'y8', 'gamepix', 'yandex')) {
      trimOffsets.video_16x9 = await recordGameplayVideo(
        browser,
        '16x9',
        1280,
        720,
        'gameplay-16x9-1280x720.webm',
        [
          { at: 'fighter_itano', path: path.join(RAW_DIR, 'shot-1280x720-1.png') },
          { at: 'battroid_laser', path: path.join(RAW_DIR, 'shot-1280x720-2.png') },
          { at: 'cockpit_hud', path: path.join(RAW_DIR, 'shot-1280x720-3.png') },
        ]
      );
    }

    if (wantsPlatform('y8')) {
      trimOffsets.video_4x3 = await recordGameplayVideo(
        browser,
        '4x3',
        960,
        720,
        'gameplay-4x3-960x720.webm'
      );
    }

    if (wantsPlatform('crazygames')) {
      trimOffsets.video_2x3 = await recordGameplayVideo(
        browser,
        '2x3',
        800,
        1200,
        'gameplay-2x3-800x1200.webm'
      );
    }

    if (wantsPlatform('yandex', 'social')) {
      trimOffsets.video_9x16 = await recordGameplayVideo(
        browser,
        '9x16',
        720,
        1280,
        'gameplay-9x16-720x1280.webm',
        [
          { at: 'fighter_itano', path: path.join(RAW_DIR, 'shot-720x1280-1.png') },
          { at: 'battroid_laser', path: path.join(RAW_DIR, 'shot-720x1280-2.png') },
        ]
      );
    }

    await captureNativeScreenshots(browser);

    fs.writeFileSync(path.join(RAW_DIR, 'trim-offsets.json'), JSON.stringify(trimOffsets, null, 2));
  } finally {
    await browser.close();
  }
}

main().catch((err) => {
  console.error('Platform media generation failed:', err);
  process.exit(1);
});
