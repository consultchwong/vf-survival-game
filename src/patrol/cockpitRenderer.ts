import { clamp, projectPitchLadderPoint, sampleTerrainHeight } from './math';
import { PALETTE } from './palette';
import { STAGE_SPECS } from './stages';
import { HudTelemetry, StageId, StageSpec } from './types';

// Crisp 3x5 pixel bitmap font (15 bits per glyph, row-major MSB first)
const FONT_3X5: Record<string, number> = {
  '0': 0b111_101_101_101_111,
  '1': 0b010_110_010_010_111,
  '2': 0b111_001_111_100_111,
  '3': 0b111_001_111_001_111,
  '4': 0b101_101_111_001_001,
  '5': 0b111_100_111_001_111,
  '6': 0b111_100_111_101_111,
  '7': 0b111_001_001_010_010,
  '8': 0b111_101_111_101_111,
  '9': 0b111_101_111_001_111,
  'A': 0b010_101_111_101_101,
  'B': 0b110_101_110_101_110,
  'C': 0b111_100_100_100_111,
  'D': 0b110_101_101_101_110,
  'E': 0b111_100_110_100_111,
  'F': 0b111_100_110_100_100,
  'G': 0b111_100_101_101_111,
  'H': 0b101_101_111_101_101,
  'I': 0b111_010_010_010_111,
  'J': 0b001_001_001_101_111,
  'K': 0b101_101_110_101_101,
  'L': 0b100_100_100_100_111,
  'M': 0b101_111_111_101_101,
  'N': 0b111_101_101_101_101,
  'O': 0b111_101_101_101_111,
  'P': 0b111_101_111_100_100,
  'Q': 0b111_101_101_111_001,
  'R': 0b111_101_110_101_101,
  'S': 0b111_100_111_001_111,
  'T': 0b111_010_010_010_010,
  'U': 0b101_101_101_101_111,
  'V': 0b101_101_101_101_010,
  'W': 0b101_101_111_111_101,
  'X': 0b101_101_010_101_101,
  'Y': 0b101_101_010_010_010,
  'Z': 0b111_001_010_100_111,
  '-': 0b000_000_111_000_000,
  '+': 0b000_010_111_010_000,
  ':': 0b000_010_000_010_000,
  '.': 0b000_000_000_000_010,
  '/': 0b001_001_010_100_100,
  '!': 0b010_010_010_000_010,
  ' ': 0b000_000_000_000_000,
};

function drawPixelText(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  color: string,
  align: 'left' | 'center' | 'right' = 'left'
): void {
  const s = text.toUpperCase();
  const totalW = s.length * 4 - 1;
  let startX = Math.round(x);
  if (align === 'center') startX = Math.round(x - totalW / 2);
  else if (align === 'right') startX = Math.round(x - totalW);
  const startY = Math.round(y);

  ctx.fillStyle = color;
  for (let i = 0; i < s.length; i++) {
    const glyph = FONT_3X5[s[i]] ?? 0;
    const gx = startX + i * 4;
    for (let row = 0; row < 5; row++) {
      for (let col = 0; col < 3; col++) {
        const bit = (glyph >> ((4 - row) * 3 + (2 - col))) & 1;
        if (bit) {
          ctx.fillRect(gx + col, startY + row, 1, 1);
        }
      }
    }
  }
}

function drawPixelTextShadowed(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  color: string,
  align: 'left' | 'center' | 'right' = 'left'
): void {
  drawPixelText(ctx, text, x + 1, y + 1, '#14111c', align);
  drawPixelText(ctx, text, x, y + 1, '#14111c', align);
  drawPixelText(ctx, text, x, y, color, align);
}

function drawPixelLine(
  ctx: CanvasRenderingContext2D,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  color: string
): void {
  let ix0 = Math.round(x0);
  let iy0 = Math.round(y0);
  const ix1 = Math.round(x1);
  const iy1 = Math.round(y1);
  const dx = Math.abs(ix1 - ix0);
  const dy = Math.abs(iy1 - iy0);
  const sx = ix0 < ix1 ? 1 : -1;
  const sy = iy0 < iy1 ? 1 : -1;
  let err = dx - dy;

  ctx.fillStyle = color;
  while (true) {
    ctx.fillRect(ix0, iy0, 1, 1);
    if (ix0 === ix1 && iy0 === iy1) break;
    const e2 = 2 * err;
    if (e2 > -dy) {
      err -= dy;
      ix0 += sx;
    }
    if (e2 < dx) {
      err += dx;
      iy0 += sy;
    }
  }
}

function drawPixelCircleOutline(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  r: number,
  color: string
): void {
  const icx = Math.round(cx);
  const icy = Math.round(cy);
  const ir = Math.round(r);
  let x = ir;
  let y = 0;
  let err = 1 - x;
  ctx.fillStyle = color;
  while (x >= y) {
    ctx.fillRect(icx + x, icy + y, 1, 1);
    ctx.fillRect(icx + y, icy + x, 1, 1);
    ctx.fillRect(icx - y, icy + x, 1, 1);
    ctx.fillRect(icx - x, icy + y, 1, 1);
    ctx.fillRect(icx - x, icy - y, 1, 1);
    ctx.fillRect(icx - y, icy - x, 1, 1);
    ctx.fillRect(icx + y, icy - x, 1, 1);
    ctx.fillRect(icx + x, icy - y, 1, 1);
    y++;
    if (err < 0) {
      err += 2 * y + 1;
    } else {
      x--;
      err += 2 * (y - x) + 1;
    }
  }
}

function fillPixelCircle(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  r: number,
  color: string
): void {
  const icx = Math.round(cx);
  const icy = Math.round(cy);
  const ir = Math.round(r);
  ctx.fillStyle = color;
  for (let dy = -ir; dy <= ir; dy++) {
    const dx = Math.floor(Math.sqrt(ir * ir - dy * dy));
    ctx.fillRect(icx - dx, icy + dy, dx * 2 + 1, 1);
  }
}

function drawStrokeBox(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  color: string
): void {
  const ix = Math.round(x);
  const iy = Math.round(y);
  const iw = Math.round(w);
  const ih = Math.round(h);
  ctx.fillStyle = color;
  ctx.fillRect(ix, iy, iw, 1);
  ctx.fillRect(ix, iy + ih - 1, iw, 1);
  ctx.fillRect(ix, iy, 1, ih);
  ctx.fillRect(ix + iw - 1, iy, 1, ih);
}

function drawCornerBrackets(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  halfSize: number,
  arm: number,
  color: string
): void {
  const x0 = Math.round(cx - halfSize);
  const x1 = Math.round(cx + halfSize);
  const y0 = Math.round(cy - halfSize);
  const y1 = Math.round(cy + halfSize);
  ctx.fillStyle = color;
  // Top-left
  ctx.fillRect(x0, y0, arm, 1);
  ctx.fillRect(x0, y0, 1, arm);
  // Top-right
  ctx.fillRect(x1 - arm + 1, y0, arm, 1);
  ctx.fillRect(x1, y0, 1, arm);
  // Bottom-left
  ctx.fillRect(x0, y1, arm, 1);
  ctx.fillRect(x0, y1 - arm + 1, 1, arm);
  // Bottom-right
  ctx.fillRect(x1 - arm + 1, y1, arm, 1);
  ctx.fillRect(x1, y1 - arm + 1, 1, arm);
}

export class CockpitRenderer {
  private radarCanvas: HTMLCanvasElement;
  private radarCtx: CanvasRenderingContext2D;
  private sweepAngle = 0;

  constructor() {
    this.radarCanvas = document.createElement('canvas');
    this.radarCanvas.width = 64;
    this.radarCanvas.height = 64;
    this.radarCtx = this.radarCanvas.getContext('2d')!;
    this.radarCtx.imageSmoothingEnabled = false;
    this.radarCtx.fillStyle = '#0c1810';
    this.radarCtx.fillRect(0, 0, 64, 64);
  }

  render(
    canvas: HTMLCanvasElement,
    width: number,
    height: number,
    hud: HudTelemetry,
    timeSec: number,
    heightData: Float32Array | null,
    stageId: StageId,
    showCombatOverlay: boolean
  ): void {
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.imageSmoothingEnabled = false;
    ctx.clearRect(0, 0, width, height);

    const stage = STAGE_SPECS[stageId];
    const panelHeight = Math.round(height * 0.28);
    const cockpitClipBottom =
      hud.cockpitAmount > 0.05 ? height - Math.round(hud.cockpitAmount * panelHeight) : height;

    // 1. Target Lock-on Reticles, Predictive Lead Pips, Attack Telegraphs & Edge Chevrons (ALL cameras when playing)
    if (showCombatOverlay) {
      this.drawEnemyMarkers(ctx, width, cockpitClipBottom, hud, timeSec);
    }

    // 2. Always-On Tactical Enemy Radar in Chase & Top-Down views (yields smoothly to Cockpit console radar)
    if (showCombatOverlay && hud.cockpitAmount <= 0.45) {
      const radarSize = clamp(Math.round(height * 0.24), 52, 74);
      const rx = width - radarSize - 8;
      const ry = height - radarSize - 22;
      if (rx > 4 && ry > 20) {
        ctx.save();
        ctx.globalAlpha = clamp(1 - hud.cockpitAmount / 0.45, 0, 1) * 0.94;
        this.drawTacticalRadar(ctx, rx, ry, radarSize, hud, timeSec, heightData, stage, true);
        ctx.restore();
      }
    }

    // 2b. Hit-Confirmation Crosshair Flash & Combo Multiplier Badge
    if (showCombatOverlay && hud.hitConfirmTimer > 0) {
      const cx = Math.round(width * 0.5);
      const cy = Math.round(cockpitClipBottom * 0.46);
      const hitCol = hud.hitConfirmTimer > 0.08 ? '#fff2cc' : '#ffba42';
      drawPixelLine(ctx, cx - 7, cy - 7, cx - 3, cy - 3, hitCol);
      drawPixelLine(ctx, cx + 7, cy - 7, cx + 3, cy - 3, hitCol);
      drawPixelLine(ctx, cx - 7, cy + 7, cx - 3, cy + 3, hitCol);
      drawPixelLine(ctx, cx + 7, cy + 7, cx + 3, cy + 3, hitCol);
    }

    if (showCombatOverlay && hud.comboCount >= 2 && hud.cockpitAmount < 0.45) {
      const mul = Math.min(3.0, 1.0 + (hud.comboCount - 1) * 0.25).toFixed(2).replace(/\.00$/, '');
      drawPixelTextShadowed(ctx, `COMBO X${mul}`, width - 8, 22, '#ffba42', 'right');
    }

    // 3. Player Damage Border Flash
    if (hud.damageFlash > 0.04) {
      ctx.save();
      ctx.globalAlpha = clamp(hud.damageFlash * 0.65, 0, 0.65);
      drawStrokeBox(ctx, 1, 1, width - 2, height - 2, PALETTE.hudRed);
      drawStrokeBox(ctx, 2, 2, width - 4, height - 4, PALETTE.hudRed);
      ctx.restore();
    }

    if (hud.cockpitAmount <= 0.02 || !showCombatOverlay) return;

    const alpha = clamp((hud.cockpitAmount - 0.05) / 0.9, 0, 1);
    ctx.save();
    ctx.globalAlpha = alpha;

    const panelTopBase = height - panelHeight;
    const slideY = Math.round((1 - hud.cockpitAmount) * (panelHeight + 20));
    const panelTop = panelTopBase + slideY;

    // 3. Minimal Canopy Frame (low-obscuration pixel arch)
    this.drawCanopyFrame(ctx, width, panelTop);

    // 4. Collimated Green HUD (above console)
    if (hud.cockpitAmount > 0.35) {
      ctx.save();
      ctx.beginPath();
      ctx.rect(0, 0, width, panelTop);
      ctx.clip();
      this.drawHud(ctx, width, height, panelTop, hud, timeSec);
      ctx.restore();
    }

    // 5. Working Bottom Pixel Instrument Console
    this.drawInstrumentPanel(ctx, width, height, panelTop, panelHeight, hud, timeSec, heightData, stage);

    ctx.restore();
  }

  private drawEnemyMarkers(
    ctx: CanvasRenderingContext2D,
    w: number,
    safeBottom: number,
    hud: HudTelemetry,
    timeSec: number
  ): void {
    const blink = Math.floor(timeSec * 12) % 2 === 0;
    const padX = 14;
    const padTop = 18;
    const padBot = Math.max(padTop + 20, safeBottom - 18);

    // Subtle boresight reticle in Chase Cam when aim lock is active so aim reference is unmistakable
    if (hud.cockpitAmount < 0.3 && hud.topAmount < 0.3 && hud.aimLockActive) {
      const rx = Math.round(w * 0.5);
      const ry = Math.round(safeBottom * 0.46);
      const r = 11;
      ctx.fillStyle = '#38f2ff';
      ctx.fillRect(rx - r, ry, 4, 1);
      ctx.fillRect(rx + r - 3, ry, 4, 1);
      ctx.fillRect(rx, ry - r, 1, 4);
      ctx.fillRect(rx, ry + r - 3, 1, 4);
    }

    for (const m of hud.markers) {
      const onScreen =
        m.inFront &&
        m.screenX >= padX &&
        m.screenX <= w - padX &&
        m.screenY >= padTop &&
        m.screenY <= padBot;

      const isBoss = m.kind === 'cruiser' || m.kind === 'dreadnought';
      if (onScreen) {
        const sx = Math.round(m.screenX);
        const sy = Math.round(m.screenY);
        const boxHalf = isBoss ? 12 : 7;

        if (m.aimLocked) {
          // Primary Aim-Lock / Lockdown Reticle + Distance & Lead Intercept Pip!
          const lockCol = m.telegraphing && blink ? PALETTE.hudRed : '#38f2ff';
          drawCornerBrackets(ctx, sx, sy, boxHalf + 4, 4, lockCol);
          drawStrokeBox(ctx, sx - boxHalf - 1, sy - boxHalf - 1, (boxHalf + 1) * 2 + 1, (boxHalf + 1) * 2 + 1, '#14111c');
          drawPixelTextShadowed(ctx, `LCK ${m.distance}M`, sx, sy - boxHalf - 11, lockCol, 'center');

          // Draw predictive lead pip if in front of camera
          if (m.leadInFront) {
            const lx = Math.round(clamp(m.leadX, padX, w - padX));
            const ly = Math.round(clamp(m.leadY, padTop, padBot));
            const distLead = Math.hypot(lx - sx, ly - sy);
            if (distLead > 3 && distLead < 90) {
              const steps = Math.max(2, Math.floor(distLead / 4));
              ctx.fillStyle = '#38f2ff';
              for (let s = 1; s < steps; s++) {
                const t = s / steps;
                ctx.fillRect(Math.round(sx + (lx - sx) * t), Math.round(sy + (ly - sy) * t), 1, 1);
              }
            }
            // Lead diamond crosshair with dark contrast center
            drawPixelLine(ctx, lx, ly - 4, lx + 4, ly, '#fff2cc');
            drawPixelLine(ctx, lx + 4, ly, lx, ly + 4, '#fff2cc');
            drawPixelLine(ctx, lx, ly + 4, lx - 4, ly, '#fff2cc');
            drawPixelLine(ctx, lx - 4, ly, lx, ly - 4, '#fff2cc');
            ctx.fillStyle = '#14111c';
            ctx.fillRect(lx - 1, ly - 1, 3, 3);
            ctx.fillStyle = '#38f2ff';
            ctx.fillRect(lx, ly, 1, 1);
          }
        } else if (m.telegraphing) {
          // Flashing red/yellow Attack Token telegraph box + ! warning
          const col = blink ? PALETTE.hudRed : PALETTE.hudAmber;
          drawStrokeBox(ctx, sx - boxHalf - 2, sy - boxHalf - 2, (boxHalf + 2) * 2 + 1, (boxHalf + 2) * 2 + 1, col);
          drawCornerBrackets(ctx, sx, sy, boxHalf + 5, 3, col);
          drawPixelTextShadowed(ctx, '!', sx, sy - boxHalf - 9, col, 'center');
        } else if (m.locked) {
          // Itano Circus Locked Diamond
          const col = PALETTE.hudGreen;
          const r = boxHalf + 2;
          drawPixelLine(ctx, sx, sy - r, sx + r, sy, col);
          drawPixelLine(ctx, sx + r, sy, sx, sy + r, col);
          drawPixelLine(ctx, sx, sy + r, sx - r, sy, col);
          drawPixelLine(ctx, sx - r, sy, sx, sy - r, col);
          drawPixelTextShadowed(ctx, 'MSL', sx, sy - r - 6, col, 'center');
        } else {
          // Standard target reticle
          const col = m.kind === 'dreadnought' ? '#d896ff' : isBoss ? PALETTE.hudAmber : '#ff8c5a';
          drawCornerBrackets(ctx, sx, sy, boxHalf, 3, col);
        }

        // Compact HP bar for damaged units, locked target, or Boss
        if (m.hpRatio < 0.99 || isBoss || m.aimLocked) {
          const bw = isBoss ? 22 : 14;
          const bx = sx - Math.floor(bw / 2);
          const by = sy + boxHalf + (m.aimLocked ? 6 : 4);
          ctx.fillStyle = '#14111c';
          ctx.fillRect(bx - 1, by - 1, bw + 2, 3);
          ctx.fillStyle = m.hpRatio > 0.4 ? (m.aimLocked ? '#38f2ff' : PALETTE.hudAmber) : PALETTE.hudRed;
          ctx.fillRect(bx, by, Math.max(1, Math.round(bw * m.hpRatio)), 1);
        }
      } else if (m.aimLocked) {
        // Prominent off-screen directional pointer for the Aim-Locked target!
        const ex = clamp(Math.round(m.screenX), 14, w - 14);
        const ey = clamp(Math.round(m.screenY), 22, padBot - 4);
        drawStrokeBox(ctx, ex - 6, ey - 6, 13, 13, '#14111c');
        drawCornerBrackets(ctx, ex, ey, 5, 2, '#38f2ff');
        ctx.fillStyle = '#fff2cc';
        ctx.fillRect(ex - 1, ey - 1, 3, 3);
        const lblAlign = ex < 44 ? 'left' : ex > w - 44 ? 'right' : 'center';
        const lblY = ey < 32 ? ey + 8 : ey - 11;
        drawPixelTextShadowed(ctx, `LCK ${m.distance}M`, ex, lblY, '#38f2ff', lblAlign);
      } else if (m.telegraphing || isBoss || m.distance < 420) {
        // Edge directional pip for off-screen threat
        const ex = clamp(m.screenX, 10, w - 10);
        const ey = clamp(m.screenY, 22, padBot);
        const col = m.telegraphing ? (blink ? PALETTE.hudRed : PALETTE.hudAmber) : isBoss ? PALETTE.hudAmber : '#ff6b57';
        ctx.fillStyle = '#14111c';
        ctx.fillRect(Math.round(ex) - 2, Math.round(ey) - 2, 5, 5);
        ctx.fillStyle = col;
        ctx.fillRect(Math.round(ex) - 1, Math.round(ey) - 1, 3, 3);
      }
    }
  }

  private drawCanopyFrame(ctx: CanvasRenderingContext2D, w: number, panelTop: number): void {
    // Ultra-slim minimal canopy arch so visibility stays open for dogfighting
    ctx.fillStyle = PALETTE.outlineDark;
    ctx.fillRect(0, 0, w, 2);
    for (let i = 0; i < 16; i++) {
      ctx.fillRect(0, i * 2, Math.max(2, 13 - i), 2);
      ctx.fillRect(w - Math.max(2, 13 - i), i * 2, Math.max(2, 13 - i), 2);
    }
    ctx.fillStyle = '#252734';
    ctx.fillRect(0, 0, 2, panelTop);
    ctx.fillRect(w - 2, 0, 2, panelTop);
  }

  private drawHud(
    ctx: CanvasRenderingContext2D,
    w: number,
    h: number,
    panelTop: number,
    hud: HudTelemetry,
    timeSec: number
  ): void {
    const cx = Math.round(w * 0.5);
    const cy = Math.round(Math.min(h * 0.46, panelTop * 0.62));
    const green = PALETTE.hudGreen;
    const dim = '#57d46c';

    // Forward Lock-on Cone Ring
    drawPixelCircleOutline(ctx, cx, cy, 34, dim);

    // Center gun cross / Valkyrie datum (-v-)
    drawPixelLine(ctx, cx - 8, cy, cx - 3, cy, green);
    drawPixelLine(ctx, cx - 3, cy, cx - 1, cy + 2, green);
    drawPixelLine(ctx, cx - 1, cy + 2, cx + 1, cy + 2, green);
    drawPixelLine(ctx, cx + 1, cy + 2, cx + 3, cy, green);
    drawPixelLine(ctx, cx + 3, cy, cx + 8, cy, green);

    // Pitch ladder projected onto real WebGL2 horizon
    const degList = [-15, -10, -5, 0, 5, 10, 15];
    for (const deg of degList) {
      const ladderRad = (deg * Math.PI) / 180;
      const proj = projectPitchLadderPoint(
        ladderRad,
        hud.pitchRad,
        hud.rollRad,
        hud.fovDeg,
        w,
        h
      );

      if (proj.cy < 28 || proj.cy > panelTop - 10 || proj.cx < 44 || proj.cx > w - 44) {
        continue;
      }

      const cosA = Math.cos(proj.angleRad);
      const sinA = Math.sin(proj.angleRad);
      const gap = deg === 0 ? 15 : 11;
      const span = deg === 0 ? 52 : 26;

      const rotPt = (lx: number, ly: number): [number, number] => [
        proj.cx + lx * cosA - ly * sinA,
        proj.cy + lx * sinA + ly * cosA,
      ];

      if (deg === 0) {
        const [l0x, l0y] = rotPt(-span, 0);
        const [l1x, l1y] = rotPt(-gap, 0);
        const [r0x, r0y] = rotPt(gap, 0);
        const [r1x, r1y] = rotPt(span, 0);
        drawPixelLine(ctx, l0x, l0y, l1x, l1y, green);
        drawPixelLine(ctx, r0x, r0y, r1x, r1y, green);
      } else {
        const tickDir = deg > 0 ? 3 : -3;
        const [l0x, l0y] = rotPt(-span, 0);
        const [l1x, l1y] = rotPt(-gap, 0);
        const [r0x, r0y] = rotPt(gap, 0);
        const [r1x, r1y] = rotPt(span, 0);
        drawPixelLine(ctx, l0x, l0y, l1x, l1y, dim);
        drawPixelLine(ctx, r0x, r0y, r1x, r1y, dim);
        const [ltX, ltY] = rotPt(-span, tickDir);
        const [rtX, rtY] = rotPt(span, tickDir);
        drawPixelLine(ctx, l0x, l0y, ltX, ltY, dim);
        drawPixelLine(ctx, r1x, r1y, rtX, rtY, dim);
      }
    }

    // Heading Tape at top center
    const tapeY = 14;
    const tapeHalfW = 70;
    const pxPerDeg = 2.0;
    drawPixelLine(ctx, cx - tapeHalfW, tapeY + 7, cx + tapeHalfW, tapeY + 7, dim);
    drawPixelLine(ctx, cx, tapeY + 8, cx - 2, tapeY + 11, green);
    drawPixelLine(ctx, cx, tapeY + 8, cx + 2, tapeY + 11, green);

    const hdg = hud.headingDeg;
    const minDeg = Math.floor((hdg - 32) / 5) * 5;
    const maxDeg = Math.ceil((hdg + 32) / 5) * 5;
    for (let d = minDeg; d <= maxDeg; d += 5) {
      const diff = d - hdg;
      const tx = Math.round(cx + diff * pxPerDeg);
      if (tx < cx - tapeHalfW || tx > cx + tapeHalfW) continue;
      const major = ((d % 10) + 10) % 10 === 0;
      ctx.fillStyle = green;
      ctx.fillRect(tx, major ? tapeY + 3 : tapeY + 5, 1, major ? 4 : 2);
      if (major) {
        const normD = ((d % 360) + 360) % 360;
        const label =
          normD === 0 ? 'N' : normD === 90 ? 'E' : normD === 180 ? 'S' : normD === 270 ? 'W' : String(Math.floor(normD / 10)).padStart(2, '0');
        drawPixelText(ctx, label, tx, tapeY - 4, green, 'center');
      }
    }
    drawStrokeBox(ctx, cx - 10, tapeY + 12, 21, 9, green);
    drawPixelText(ctx, String(hdg).padStart(3, '0'), cx, tapeY + 14, green, 'center');

    // Left Airspeed + Mode + G Box
    const spdX = Math.max(16, cx - 106);
    drawPixelText(ctx, 'IAS', spdX, cy - 13, dim, 'left');
    drawStrokeBox(ctx, spdX, cy - 6, 28, 10, green);
    drawPixelText(ctx, String(hud.airspeedKts), spdX + 25, cy - 4, green, 'right');

    const modeTag = hud.transformMode === 'fighter' ? 'FTR' : hud.transformMode === 'gerwalk' ? 'GWK' : 'BTR';
    drawPixelText(ctx, `${modeTag} G${hud.gLoad.toFixed(1)}`, spdX, cy + 8, green, 'left');
    if (hud.afterburner) {
      drawPixelText(ctx, 'AB ON', spdX, cy + 16, PALETTE.hudAmber, 'left');
    } else if (hud.invulnActive) {
      drawPixelText(ctx, 'EVADE', spdX, cy + 16, '#7dd3fc', 'left');
    }

    // Right Altitude + Weapon + Micro-Missile Salvo
    const altX = Math.min(w - 48, cx + 78);
    drawPixelText(ctx, 'ALT', altX + 32, cy - 13, dim, 'right');
    drawStrokeBox(ctx, altX, cy - 6, 32, 10, green);
    drawPixelText(ctx, String(hud.altitudeFt), altX + 29, cy - 4, green, 'right');

    const wpnTag = hud.weapon === 'gu11' ? 'GU11' : hud.weapon === 'laser' ? 'LASR' : 'PLSM';
    drawPixelText(ctx, `${wpnTag} LCK${hud.lockedCount}`, altX + 32, cy + 8, green, 'right');
    drawPixelText(
      ctx,
      hud.missileReady ? `MSL ${hud.salvoCount} RDY` : `MSL CHG`,
      altX + 32,
      cy + 16,
      hud.missileReady ? green : PALETTE.hudAmber,
      'right'
    );

    // Center Tactical Warnings
    const blink = Math.floor(timeSec * 8) % 2 === 0;
    if (hud.incomingWarning && blink) {
      drawStrokeBox(ctx, cx - 24, cy + 28, 48, 11, PALETTE.hudRed);
      drawPixelText(ctx, 'EVADE [E]', cx, cy + 31, PALETTE.hudRed, 'center');
    } else if (hud.pullUpWarning && blink) {
      drawStrokeBox(ctx, cx - 22, cy + 28, 44, 11, PALETTE.hudRed);
      drawPixelText(ctx, 'PULL UP', cx, cy + 31, PALETTE.hudRed, 'center');
    } else if (hud.lowAltWarning && blink) {
      drawPixelText(ctx, 'LOW ALT', cx, cy + 31, PALETTE.hudAmber, 'center');
    }
  }

  private drawInstrumentPanel(
    ctx: CanvasRenderingContext2D,
    w: number,
    h: number,
    panelTop: number,
    panelH: number,
    hud: HudTelemetry,
    timeSec: number,
    heightData: Float32Array | null,
    stage: StageSpec
  ): void {
    // Console Frame & Glareshield
    ctx.fillStyle = PALETTE.panelBg;
    ctx.fillRect(0, panelTop, w, h - panelTop);
    ctx.fillStyle = PALETTE.panelDark;
    ctx.fillRect(0, panelTop, w, 11);
    ctx.fillStyle = PALETTE.panelBezel;
    ctx.fillRect(0, panelTop + 2, w, 8);
    ctx.fillStyle = PALETTE.panelLight;
    ctx.fillRect(0, panelTop + 1, w, 1);

    // Warning & Status Lamps Strip
    const cx = Math.round(w * 0.5);
    const lamps: Array<{ label: string; active: boolean; color: string }> = [
      { label: 'INCOMING', active: hud.incomingWarning, color: PALETTE.hudRed },
      { label: 'LOW ALT', active: hud.lowAltWarning || hud.pullUpWarning, color: PALETTE.hudAmber },
      { label: 'AB', active: hud.afterburner, color: PALETTE.hudAmber },
      { label: 'EVADE', active: hud.invulnActive, color: '#38bdf8' },
    ];
    const lampStart = cx - 90;
    lamps.forEach((lamp, i) => {
      const lx = lampStart + i * 46;
      const ly = panelTop + 1;
      ctx.fillStyle = lamp.active ? '#2b1318' : '#12131a';
      ctx.fillRect(lx, ly, 42, 9);
      drawStrokeBox(ctx, lx, ly, 42, 9, PALETTE.panelLight);
      drawPixelText(
        ctx,
        lamp.label,
        lx + 21,
        ly + 2,
        lamp.active ? lamp.color : '#586075',
        'center'
      );
    });

    const bodyTop = panelTop + 13;
    const dialAreaH = Math.max(36, panelH - 13);
    const midY = bodyTop + Math.round(dialAreaH * 0.5);
    const dialR = clamp(Math.floor(dialAreaH * 0.42), 14, 22);

    // Left Console: Armor HP Indicator + Throttle Bar + Altitude Bar
    const leftX = Math.max(12, cx - 155);
    this.drawArmorAndBars(ctx, leftX, bodyTop + 2, dialAreaH - 4, hud);

    // Center Console: Artificial Horizon (ADI) + Heading Indicator (HSI) + Mode/Weapon Status Box
    const adiX = cx - 40;
    const hsiX = cx + 40;
    this.drawArtificialHorizon(ctx, adiX, midY, dialR, hud.pitchRad, hud.rollRad);
    this.drawHeadingDial(ctx, hsiX, midY, dialR, hud.headingDeg);

    // Mini Status Column between ADI & HSI (Mode + Weapon + Salvo Pips)
    drawStrokeBox(ctx, cx - 16, midY - dialR + 2, 32, dialR * 2 - 4, PALETTE.panelLight);
    ctx.fillStyle = '#0f1218';
    ctx.fillRect(cx - 15, midY - dialR + 3, 30, dialR * 2 - 6);
    const mStr = hud.transformMode === 'fighter' ? 'FTR' : hud.transformMode === 'gerwalk' ? 'GWK' : 'BTR';
    const wStr = hud.weapon === 'gu11' ? 'GU11' : hud.weapon === 'laser' ? 'LASR' : 'PLSM';
    drawPixelText(ctx, mStr, cx, midY - 11, '#f5bf78', 'center');
    drawPixelText(ctx, wStr, cx, midY - 3, PALETTE.hudGreen, 'center');
    // Micro-missile salvo charge pips
    const pipW = 24;
    ctx.fillStyle = '#1d222e';
    ctx.fillRect(cx - 12, midY + 6, pipW, 4);
    ctx.fillStyle = hud.missileReady ? PALETTE.hudGreen : PALETTE.hudAmber;
    ctx.fillRect(cx - 12, midY + 6, Math.round(pipW * hud.missileCooldownFrac), 4);
    drawPixelText(ctx, `M${hud.salvoCount}`, cx, midY + 12, PALETTE.panelText, 'center');

    // Right Console: Live Tactical Scan Radar
    const radarSize = clamp(dialAreaH - 4, 34, 62);
    const radarX = Math.min(w - radarSize - 12, hsiX + dialR + 18);
    if (radarX + radarSize <= w - 4) {
      this.drawTacticalRadar(
        ctx,
        radarX,
        bodyTop + Math.round((dialAreaH - radarSize) / 2),
        radarSize,
        hud,
        timeSec,
        heightData,
        stage,
        false
      );
    }
  }

  private drawArmorAndBars(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    h: number,
    hud: HudTelemetry
  ): void {
    const w = 96;
    ctx.fillStyle = '#11131b';
    ctx.fillRect(x, y, w, h);
    drawStrokeBox(ctx, x, y, w, h, PALETTE.panelLight);

    // Armor Integrity Lamps & Bar
    const hpRatio = clamp(hud.hp / Math.max(1, hud.maxHp), 0, 1);
    const hpColor = hpRatio > 0.5 ? PALETTE.hudGreen : hpRatio > 0.25 ? PALETTE.hudAmber : PALETTE.hudRed;
    drawPixelText(ctx, `ARMOR ${hud.hp}`, x + 5, y + 4, hpColor, 'left');

    const segCount = 10;
    const segW = 7;
    const litSegs = Math.ceil(hpRatio * segCount);
    for (let i = 0; i < segCount; i++) {
      ctx.fillStyle = i < litSegs ? hpColor : '#222633';
      ctx.fillRect(x + 5 + i * 8, y + 11, segW, 5);
    }

    // Throttle Bar & Altitude Bar below armor
    const barY = y + 20;
    const barH = Math.max(12, h - 29);

    // Throttle bar
    drawPixelText(ctx, 'THR', x + 5, barY, '#8b93a8', 'left');
    ctx.fillStyle = '#1a1e29';
    ctx.fillRect(x + 22, barY, 54, 5);
    ctx.fillStyle = hud.afterburner ? PALETTE.hudAmber : PALETTE.hudGreen;
    ctx.fillRect(x + 22, barY, Math.round(54 * clamp(hud.throttle, 0, 1)), 5);
    drawPixelText(ctx, hud.afterburner ? 'AB' : 'ML', x + 80, barY, hud.afterburner ? PALETTE.hudAmber : '#8b93a8', 'left');

    // Altitude bar
    if (barH >= 14) {
      const altBarY = barY + 9;
      const altNorm = clamp(hud.altitudeFt / 9000, 0, 1);
      drawPixelText(ctx, 'ALT', x + 5, altBarY, '#8b93a8', 'left');
      ctx.fillStyle = '#1a1e29';
      ctx.fillRect(x + 22, altBarY, 54, 5);
      ctx.fillStyle = '#38bdf8';
      ctx.fillRect(x + 22, altBarY, Math.round(54 * altNorm), 5);
      drawPixelText(ctx, `${Math.round(hud.altitudeFt / 100)}`, x + 80, altBarY, PALETTE.panelText, 'left');
    }

    // Kills / Score footer if room
    if (h >= 46) {
      drawPixelText(ctx, `W${hud.wave} K${hud.kills}`, x + 5, y + h - 7, '#f5bf78', 'left');
    }
  }

  private drawArtificialHorizon(
    ctx: CanvasRenderingContext2D,
    cx: number,
    cy: number,
    r: number,
    pitchRad: number,
    rollRad: number
  ): void {
    fillPixelCircle(ctx, cx, cy, r, '#101218');
    const cosR = Math.cos(-rollRad);
    const sinR = Math.sin(-rollRad);
    const pitchShift = clamp(pitchRad * r * 1.35, -r + 2, r - 2);

    for (let dy = -r + 2; dy <= r - 2; dy++) {
      const span = Math.floor(Math.sqrt((r - 1) * (r - 1) - dy * dy));
      for (let dx = -span; dx <= span; dx++) {
        const ry = dx * sinR + dy * cosR - pitchShift;
        ctx.fillStyle = ry < 0 ? '#2b557c' : '#5e3c2d';
        ctx.fillRect(cx + dx, cy + dy, 1, 1);
      }
    }

    const hx0 = cx - (r - 3) * cosR;
    const hy0 = cy - (r - 3) * sinR + pitchShift * cosR;
    const hx1 = cx + (r - 3) * cosR;
    const hy1 = cy + (r - 3) * sinR + pitchShift * cosR;
    drawPixelLine(ctx, hx0, hy0, hx1, hy1, '#f4eadc');

    drawPixelLine(ctx, cx - 6, cy, cx - 2, cy, PALETTE.hudAmber);
    drawPixelLine(ctx, cx - 2, cy, cx, cy + 2, PALETTE.hudAmber);
    drawPixelLine(ctx, cx, cy + 2, cx + 2, cy, PALETTE.hudAmber);
    drawPixelLine(ctx, cx + 2, cy, cx + 6, cy, PALETTE.hudAmber);

    drawPixelCircleOutline(ctx, cx, cy, r, PALETTE.panelLight);
  }

  private drawHeadingDial(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number, headingDeg: number): void {
    fillPixelCircle(ctx, cx, cy, r, '#101218');
    drawPixelCircleOutline(ctx, cx, cy, r, PALETTE.panelLight);

    const hRad = (headingDeg * Math.PI) / 180;
    const dirs: Array<[string, number]> = [
      ['N', 0],
      ['E', Math.PI * 0.5],
      ['S', Math.PI],
      ['W', Math.PI * 1.5],
    ];
    for (const [lbl, ang] of dirs) {
      const rel = ang - hRad - Math.PI * 0.5;
      const lx = Math.round(cx + Math.cos(rel) * (r - 5));
      const ly = Math.round(cy + Math.sin(rel) * (r - 5));
      drawPixelText(ctx, lbl, lx, ly - 2, lbl === 'N' ? PALETTE.hudAmber : '#a7b0c4', 'center');
    }

    ctx.fillStyle = PALETTE.hudAmber;
    ctx.fillRect(cx, cy - r + 1, 1, 3);
    drawPixelLine(ctx, cx - 4, cy - 1, cx + 4, cy - 1, '#f0ece1');
    drawPixelLine(ctx, cx, cy - 4, cx, cy + 3, '#f0ece1');
    drawPixelText(ctx, String(headingDeg).padStart(3, '0'), cx, cy + 5, PALETTE.panelText, 'center');
  }

  private drawTacticalRadar(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    size: number,
    hud: HudTelemetry,
    timeSec: number,
    heightData: Float32Array | null,
    stage: StageSpec,
    floatingHud: boolean
  ): void {
    const rCtx = this.radarCtx;
    const S = 64;
    const northUp = hud.topAmount > 0.5;
    const refHdgRad = northUp ? 0 : (hud.headingDeg * Math.PI) / 180;
    const rangeWorld = 640;

    // Gentle green phosphor decay
    rCtx.fillStyle = 'rgba(10, 22, 14, 0.09)';
    rCtx.fillRect(0, 0, S, S);

    // Rotating 360-degree radar sweep
    const prevAngle = this.sweepAngle;
    this.sweepAngle = (timeSec * 3.2) % (Math.PI * 2);

    const steps = 4;
    for (let s = 0; s < steps; s++) {
      let da = this.sweepAngle - prevAngle;
      if (da < 0) da += Math.PI * 2;
      const a = prevAngle + (da * (s + 0.5)) / steps;
      const worldAngle = refHdgRad + a;
      const dx = Math.sin(worldAngle);
      const dz = -Math.cos(worldAngle);

      for (let distPx = 3; distPx < S * 0.46; distPx += 1) {
        const distNorm = distPx / (S * 0.46);
        const wx = hud.posX + dx * distNorm * rangeWorld;
        const wz = hud.posZ + dz * distNorm * rangeWorld;
        const px = Math.round(S * 0.5 + Math.sin(a) * distPx);
        const py = Math.round(S * 0.5 - Math.cos(a) * distPx);
        if (px < 0 || px >= S || py < 0 || py >= S) continue;

        if (stage.id === 'space') {
          rCtx.fillStyle = distPx % 8 === 0 ? '#184228' : '#0b1a11';
        } else {
          const terrH = sampleTerrainHeight(heightData, wx, wz, stage);
          if (stage.id === 'canyon') {
            const elevNorm = clamp((terrH - stage.seaLevel) / (stage.maxHeight - stage.seaLevel), 0, 1);
            rCtx.fillStyle = elevNorm > 0.45 ? '#6d4425' : elevNorm > 0.16 ? '#3f2416' : '#1b110c';
          } else if (stage.id === 'glacier') {
            if (terrH <= stage.seaLevel + 0.5) {
              rCtx.fillStyle = '#0c192b';
            } else {
              const elevNorm = clamp((terrH - stage.seaLevel) / (stage.maxHeight - stage.seaLevel), 0, 1);
              rCtx.fillStyle = elevNorm > 0.45 ? '#489bb5' : '#205573';
            }
          } else if (terrH <= stage.seaLevel + 0.5) {
            rCtx.fillStyle = '#0c1c13';
          } else {
            const elevNorm = clamp((terrH - stage.seaLevel) / (stage.maxHeight - stage.seaLevel), 0, 1);
            rCtx.fillStyle = elevNorm > 0.45 ? '#35884f' : '#1b4d2c';
          }
        }
        rCtx.fillRect(px, py, 1, 1);
      }
    }

    if (floatingHud) {
      ctx.fillStyle = 'rgba(14, 17, 24, 0.85)';
      ctx.fillRect(x - 1, y - 1, size + 2, size + 2);
    }
    ctx.drawImage(this.radarCanvas, x, y, size, size);

    const rCx = x + Math.round(size * 0.5);
    const rCy = y + Math.round(size * 0.5);
    const radiusPx = Math.floor(size * 0.45);

    // Concentric range rings & forward FOV cone
    drawPixelCircleOutline(ctx, rCx, rCy, Math.round(radiusPx * 0.5), '#1d4f30');
    drawPixelCircleOutline(ctx, rCx, rCy, radiusPx, '#286640');

    const jetHdgRad = (hud.headingDeg * Math.PI) / 180;
    const jetRelAngle = northUp ? jetHdgRad : 0;
    const coneHalf = 0.42;
    for (const side of [-1, 1]) {
      const ca = jetRelAngle + side * coneHalf;
      drawPixelLine(
        ctx,
        rCx,
        rCy,
        rCx + Math.sin(ca) * (radiusPx - 2),
        rCy - Math.cos(ca) * (radiusPx - 2),
        '#25613d'
      );
    }

    // Sweeping beam line
    const sweepEndX = rCx + Math.sin(this.sweepAngle) * radiusPx;
    const sweepEndY = rCy - Math.cos(this.sweepAngle) * radiusPx;
    drawPixelLine(ctx, rCx, rCy, sweepEndX, sweepEndY, PALETTE.hudGreen);

    // Coordinate projection into radar frame (clamping distant targets radially onto perimeter ring)
    const cosR = Math.cos(refHdgRad);
    const sinR = Math.sin(refHdgRad);
    const toRadarXY = (wx: number, wz: number): [number, number] => {
      const dx = wx - hud.posX;
      const dz = wz - hud.posZ;
      const rightOff = dx * cosR + dz * sinR;
      const fwdOff = dx * sinR - dz * cosR;
      const rNorm = Math.hypot(rightOff, fwdOff) / rangeWorld;
      const scale = rNorm > 0.96 ? (0.96 * radiusPx) / Math.max(1e-4, rNorm * rangeWorld) : radiusPx / rangeWorld;
      return [
        Math.round(rCx + rightOff * scale),
        Math.round(rCy - fwdOff * scale),
      ];
    };

    // Plot stage landmark (SDF-1 / Citadel)
    const [lmX, lmY] = toRadarXY(hud.landmarkX, hud.landmarkZ);
    ctx.fillStyle = '#38bdf8';
    ctx.fillRect(lmX - 1, lmY - 1, 3, 3);

    // Plot all active Zentradi enemies!
    const blink = Math.floor(timeSec * 10) % 2 === 0;
    for (const m of hud.markers) {
      const [bx, by] = toRadarXY(m.worldX, m.worldZ);
      const isBoss = m.kind === 'cruiser' || m.kind === 'dreadnought';
      const sz = isBoss ? 4 : 2;
      const half = Math.floor(sz * 0.5);

      if (m.aimLocked) {
        // Sightline from player to aim-locked enemy + cyan lock diamond
        drawPixelLine(ctx, rCx, rCy, bx, by, '#1a7a8a');
        drawStrokeBox(ctx, bx - 3, by - 3, 7, 7, '#38f2ff');
      }

      const col = m.aimLocked
        ? '#38f2ff'
        : m.telegraphing
          ? blink
            ? PALETTE.hudRed
            : PALETTE.hudAmber
          : m.kind === 'dreadnought'
            ? '#d896ff'
            : m.kind === 'cruiser'
              ? PALETTE.hudAmber
              : m.locked
                ? PALETTE.hudGreen
                : '#ff5247';

      ctx.fillStyle = '#14111c';
      ctx.fillRect(bx - half - 1, by - half - 1, sz + 2, sz + 2);
      ctx.fillStyle = col;
      ctx.fillRect(bx - half, by - half, sz, sz);
    }

    // Center player aircraft icon (points along heading in North-Up, straight up in Heading-Up)
    const noseX = rCx + Math.round(Math.sin(jetRelAngle) * 3);
    const noseY = rCy - Math.round(Math.cos(jetRelAngle) * 3);
    ctx.fillStyle = '#fff2cc';
    ctx.fillRect(rCx - 1, rCy - 1, 3, 3);
    ctx.fillRect(noseX, noseY, 1, 1);

    // Outer frame + labels
    const frameCol = floatingHud ? (hud.aimLockActive ? '#38f2ff' : PALETTE.hudGreen) : PALETTE.panelLight;
    drawStrokeBox(ctx, x - 1, y - 1, size + 2, size + 2, frameCol);
    drawPixelText(ctx, northUp ? 'N-UP' : 'RDR', x + 3, y + 3, PALETTE.hudGreen, 'left');
    if (floatingHud) {
      drawPixelText(
        ctx,
        `E${hud.markers.length}`,
        x + size - 3,
        y + 3,
        hud.markers.length > 0 ? '#ff8c5a' : PALETTE.hudGreen,
        'right'
      );
      if (hud.aimLockActive) {
        const lckLabel = hud.aimLockTargetDist !== null ? `LCK ${hud.aimLockTargetDist}` : 'SCAN';
        drawPixelText(ctx, lckLabel, x + 3, y + size - 7, '#38f2ff', 'left');
      }
    }
  }
}
