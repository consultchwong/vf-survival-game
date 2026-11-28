import { normalizeVec3 } from './math';
import { StageId, StageSpec, ValkyrieId, ValkyrieSpec } from './types';

export const VALKYRIE_SPECS: Record<ValkyrieId, ValkyrieSpec> = {
  vf1s: {
    id: 'vf1s',
    code: 'VF-1S',
    name: '骷髏隊長機',
    tagline: '均衡指揮官機 · 5～6連微飛彈',
    speedMul: 1.0,
    turnMul: 1.0,
    baseSalvo: 5,
    maxSalvo: 6,
    defaultWeapon: 'gu11',
    accentHex: '#f5bf78',
  },
  vf1j: {
    id: 'vf1j',
    code: 'VF-1J',
    name: '紅蓮王牌機',
    tagline: '最高轉向機動 1.22× · 預設光束雷射',
    speedMul: 1.04,
    turnMul: 1.22,
    baseSalvo: 4,
    maxSalvo: 5,
    defaultWeapon: 'laser',
    accentHex: '#ef5350',
  },
  vf19: {
    id: 'vf19',
    code: 'VF-19',
    name: '烈焰先鋒',
    tagline: '前掠翼極速 1.18× · 6～7連微飛彈',
    speedMul: 1.18,
    turnMul: 1.08,
    baseSalvo: 6,
    maxSalvo: 7,
    defaultWeapon: 'gu11',
    accentHex: '#38bdf8',
  },
};

export const CAMPAIGN_STAGE_ORDER: readonly StageId[] = ['canyon', 'ataria', 'glacier', 'city', 'space'];

export function getStageForNumber(stageNum: number): StageId {
  const idx = Math.max(0, Math.floor(stageNum) - 1) % CAMPAIGN_STAGE_ORDER.length;
  return CAMPAIGN_STAGE_ORDER[idx];
}

export const STAGE_SPECS: Record<StageId, StageSpec> = {
  ataria: {
    id: 'ataria',
    name: '南亞塔莉亞海 · SDF-1',
    subtitle: '太平洋夕陽海面、火山環礁與水上 SDF-1 要塞',
    seaLevel: 30,
    maxHeight: 92,
    tileSize: 2048,
    gridSize: 512,
    cloudBaseY: 84,
    cloudTopY: 104,
    sunDir: normalizeVec3({ x: -0.88, y: 0.16, z: 0.44 }),
    landmarkPos: { x: 960, y: 31, z: 680 },
  },
  space: {
    id: 'space',
    name: '宇宙軌道戰場',
    subtitle: '深空星海、地球大氣弧線與立體小行星帶',
    seaLevel: 0,
    maxHeight: 92,
    tileSize: 2048,
    gridSize: 512,
    cloudBaseY: 200,
    cloudTopY: 220,
    sunDir: normalizeVec3({ x: -0.82, y: 0.25, z: 0.51 }),
    landmarkPos: { x: 960, y: 112, z: 640 },
  },
  city: {
    id: 'city',
    name: '超時空都市',
    subtitle: '紫紅暮色天際線、發光摩天大樓與霓虹街區',
    seaLevel: 16,
    maxHeight: 96,
    tileSize: 2048,
    gridSize: 512,
    cloudBaseY: 108,
    cloudTopY: 126,
    sunDir: normalizeVec3({ x: -0.85, y: 0.20, z: 0.48 }),
    landmarkPos: { x: 960, y: 18, z: 660 },
  },
  canyon: {
    id: 'canyon',
    name: '赤砂峽谷要塞',
    subtitle: '層岩紅砂大峽谷、夕照沙塵與邊境防線要塞',
    seaLevel: 14,
    maxHeight: 110,
    tileSize: 2048,
    gridSize: 512,
    cloudBaseY: 126,
    cloudTopY: 144,
    sunDir: normalizeVec3({ x: -0.84, y: 0.22, z: 0.49 }),
    landmarkPos: { x: 960, y: 20, z: 660 },
  },
  glacier: {
    id: 'glacier',
    name: '極地冰原要塞',
    subtitle: '極光寒空、翡翠冰川峰巒與極凍海域基地',
    seaLevel: 26,
    maxHeight: 108,
    tileSize: 2048,
    gridSize: 512,
    cloudBaseY: 112,
    cloudTopY: 132,
    sunDir: normalizeVec3({ x: -0.78, y: 0.24, z: 0.58 }),
    landmarkPos: { x: 960, y: 28, z: 660 },
  },
};

export function getCanyonCenterX(z: number, tileSize = 2048): number {
  const v = (((z / tileSize) % 1) + 1) % 1;
  return 860 + 0.022 * tileSize * Math.sin(v * Math.PI * 4.0);
}

export function getCanyonTangentYaw(z: number, tileSize = 2048): number {
  const dz = 12;
  const x0 = getCanyonCenterX(z + dz, tileSize);
  const x1 = getCanyonCenterX(z - dz, tileSize);
  // Facing forward (-Z): yaw = atan2(dx, -dz) where deltaZ = -2*dz
  return Math.atan2(x1 - x0, 2 * dz);
}

export interface GeneratedWorldTextures {
  stageId: StageId;
  gridSize: number;
  cloudGridSize: number;
  heightData: Float32Array;
  terrainRGBA: Uint8Array;
  cloudRGBA: Uint8Array;
}

const WORKER_SCRIPT = `
self.onmessage = function(e) {
  const cfg = e.data;
  const N = cfg.gridSize;
  const CN = cfg.cloudGridSize;
  const stageId = cfg.stageId;
  const sunDir = cfg.sunDir;
  const maxHeight = cfg.maxHeight;
  const tileSize = cfg.tileSize;
  const seaLevel = cfg.seaLevel;

  function hash2(ix, iy, period, seed) {
    let x = ((ix % period) + period) % period;
    let y = ((iy % period) + period) % period;
    let n = (x * 374761393 + y * 668265263 + seed * 1442695041) | 0;
    n = (n ^ (n >>> 13)) * 1274126177;
    n = (n ^ (n >>> 16)) >>> 0;
    return n / 4294967295;
  }

  function smooth(t) {
    return t * t * (3 - 2 * t);
  }

  function periodicNoise(u, v, period, seed) {
    const gx = u * period;
    const gy = v * period;
    const x0 = Math.floor(gx);
    const y0 = Math.floor(gy);
    const fx = smooth(gx - x0);
    const fy = smooth(gy - y0);
    const a = hash2(x0, y0, period, seed);
    const b = hash2(x0 + 1, y0, period, seed);
    const c = hash2(x0, y0 + 1, period, seed);
    const d = hash2(x0 + 1, y0 + 1, period, seed);
    return a + (b - a) * fx + ((c + (d - c) * fx) - (a + (b - a) * fx)) * fy;
  }

  function periodicFbm(u, v, basePeriod, octaves, seed) {
    let sum = 0, amp = 0.5, norm = 0, p = basePeriod;
    for (let i = 0; i < octaves; i++) {
      sum += amp * periodicNoise(u, v, p, seed + i * 31);
      norm += amp;
      amp *= 0.5;
      p *= 2;
    }
    return sum / norm;
  }

  function periodicRidge(u, v, basePeriod, octaves, seed) {
    let sum = 0, amp = 0.5, norm = 0, p = basePeriod;
    for (let i = 0; i < octaves; i++) {
      let n = periodicNoise(u, v, p, seed + i * 53);
      n = 1.0 - Math.abs(n * 2.0 - 1.0);
      sum += amp * n * n;
      norm += amp;
      amp *= 0.5;
      p *= 2;
    }
    return sum / norm;
  }

  const heightData = new Float32Array(N * N);
  const terrainRGBA = new Uint8Array(N * N * 4);
  const seaNorm = seaLevel / maxHeight;

  for (let z = 0; z < N; z++) {
    const v = z / N;
    for (let x = 0; x < N; x++) {
      const u = x / N;
      let h = 0.1;

      if (stageId === 'ataria') {
        // Volcanic Pacific island chains, coral reef rings, and wide sunset ocean
        const wx = (periodicFbm(u, v, 3, 3, 17) - 0.5) * 0.14;
        const wz = (periodicFbm(u + 0.4, v + 0.7, 3, 3, 41) - 0.5) * 0.14;
        const base = periodicFbm(u + wx, v + wz, 2, 4, 101);
        const ridge = periodicRidge(u + wx, v + wz, 4, 4, 211);
        const atollRing = Math.abs(periodicFbm(u, v, 3, 3, 313) - 0.52);

        h = base * 0.52 + ridge * 0.28 - 0.14;
        // Ring-shaped coral reef shallows near sea level
        if (atollRing < 0.085) {
          h = Math.max(h, seaNorm - 0.035 + (0.085 - atollRing) * 0.55);
        }
        // Keep central bay clear for SDF-1 landmark
        const dx = Math.abs(u - 960 / tileSize);
        const dz = Math.abs(v - 680 / tileSize);
        const distBay = Math.hypot(dx, dz);
        if (distBay < 0.085) {
          h = Math.min(h, seaNorm - 0.08);
        }
      } else if (stageId === 'space') {
        // Space stage uses procedural raymarched asteroids in shader; heightfield stays low
        h = 0.02 + periodicFbm(u, v, 8, 2, 501) * 0.04;
      } else if (stageId === 'canyon') {
        // Terraced desert mesas & continuous S-curved Hero Canyon:
        // Tight razor-slit gorge (z: 1331..1966) bursting open into a vast canyon basin (z: 328..1167)!
        const warp = (periodicFbm(u, v, 2, 3, 613) - 0.5) * 0.16;
        const gorge = Math.abs(periodicFbm(u + warp, v - warp * 0.7, 2, 4, 677) - 0.5) * 2.0;
        const rawPlateau = Math.min(1.0, Math.max(0.0, (gorge - 0.16) * 1.7));
        const terraced = Math.floor(rawPlateau * 4.5) / 4.5 * 0.65 + rawPlateau * 0.35;
        const crag = periodicRidge(u, v, 5, 3, 709) * 0.18;
        h = seaNorm + 0.05 + terraced * 0.68 + crag;

        const smoothEdge = (e0, e1, val) => {
          const t = Math.max(0, Math.min(1, (val - e0) / (e1 - e0)));
          return t * t * (3 - 2 * t);
        };
        let openT = 0.0;
        if (v >= 0.55 && v <= 0.62) {
          openT = smoothEdge(0.62, 0.55, v);
        } else if (v >= 0.16 && v < 0.55) {
          openT = 1.0;
        } else if (v < 0.16 || v > 0.96) {
          const wrapV = v < 0.20 ? v + 1.0 : v;
          openT = smoothEdge(0.96, 1.12, wrapV);
        }

        const heroCenterU = 860 / tileSize + 0.022 * Math.sin(v * Math.PI * 4.0);
        const sideJut = (1.0 - openT) * 0.0008 * Math.sin(v * Math.PI * 44.0 + (u > heroCenterU ? 1.4 : 0.0));
        const du = Math.abs(u - heroCenterU);
        const baseFloorHalf = 0.0033 + (0.165 - 0.0033) * openT;
        const floorHalf = Math.max(0.0028, baseFloorHalf - sideJut);
        const wallSpan = 0.0058 + (0.056 - 0.0058) * openT;
        const wallOuter = floorHalf + wallSpan;

        if (du < floorHalf) {
          // Carved sandy riverbed with subtle micro-ripples
          h = seaNorm + 0.032 + 0.007 * periodicNoise(u, v, 24, 719);
        } else if (du < wallOuter) {
          // Razor-tight sheer sandstone walls in the slit, flaring into dramatic mesas in the wide basin
          const wallT = (du - floorHalf) / wallSpan;
          const wallSteps = Math.floor(wallT * 4.0) / 4.0 * 0.34 + wallT * 0.66;
          const spurBoost = 0.095 * Math.max(0, Math.sin(v * Math.PI * 30.0 + (u > heroCenterU ? 0.8 : 3.9)));
          const rimHeight = 0.80 + (1.0 - openT) * 0.12 + spurBoost + 0.10 * periodicRidge(u, v, 6, 2, 743);
          h = Math.max(h, seaNorm + 0.032 + wallSteps * (rimHeight - seaNorm));
        } else if (du < 0.10 && openT < 0.88) {
          // Solid towering canyon plateau flanks along the slit so there are no gaps in the crevice
          const solidPlateau = seaNorm + 0.74 + 0.12 * periodicRidge(u, v, 5, 2, 751);
          h = h * openT + Math.max(h, solidPlateau) * (1.0 - openT);
        }

        // Open fortress canyon basin right around SDF-1 landmark at (960, 660)
        const distDock = Math.hypot(u - 960 / tileSize, v - 660 / tileSize);
        if (distDock < 0.095) {
          h = Math.min(h, seaNorm + 0.04);
        }
      } else if (stageId === 'glacier') {
        // Arctic glacial peaks, ice shelves, and dark open channels
        const warp = (periodicFbm(u, v, 3, 3, 811) - 0.5) * 0.12;
        const ridge = periodicRidge(u + warp, v - warp, 3, 4, 853);
        const shelf = periodicFbm(u, v, 2, 3, 887);
        h = ridge * 0.58 + shelf * 0.36 - 0.12;
        const distBase = Math.hypot(u - 960 / tileSize, v - 660 / tileSize);
        if (distBase < 0.085) {
          h = Math.min(h, seaNorm - 0.05);
        }
      } else {
        // Macross City: neon grid avenues + stepped skyscraper city blocks
        const blocks = 16; // 16x16 city blocks per tile
        const gx = u * blocks;
        const gz = v * blocks;
        const bx = Math.floor(gx);
        const bz = Math.floor(gz);
        const fx = gx - bx;
        const fz = gz - bz;

        // Broad neon avenues along block edges
        const isStreet = fx < 0.24 || fx > 0.88 || fz < 0.24 || fz > 0.88;
        // Keep central plaza open around SDF-1 city dock
        const distPlaza = Math.hypot(u - 960 / tileSize, v - 660 / tileSize);
        if (isStreet || distPlaza < 0.09) {
          h = seaNorm;
        } else {
          const rnd = hash2(bx, bz, blocks, 777);
          const rnd2 = hash2(bx * 2 + (fx > 0.56 ? 1 : 0), bz * 2 + (fz > 0.56 ? 1 : 0), blocks * 2, 888);
          // Stepped tower heights
          const towerH = 0.24 + rnd * 0.42 + (rnd2 > 0.55 ? 0.22 : 0.0);
          h = Math.min(0.92, seaNorm + towerH * 0.72);
        }
      }

      h = Math.max(0.01, Math.min(0.98, h));
      heightData[z * N + x] = h;
    }
    if ((z & 31) === 31) {
      self.postMessage({ type: 'progress', progress: 0.05 + 0.5 * (z / N) });
    }
  }

  // Baked directional shadows + biome/building mask
  const sunStepX = sunDir.x / Math.max(0.001, Math.hypot(sunDir.x, sunDir.z));
  const sunStepZ = sunDir.z / Math.max(0.001, Math.hypot(sunDir.x, sunDir.z));
  const texelWorld = tileSize / N;
  const sunTanElev = sunDir.y / Math.max(0.001, Math.hypot(sunDir.x, sunDir.z));

  for (let z = 0; z < N; z++) {
    const v = z / N;
    for (let x = 0; x < N; x++) {
      const u = x / N;
      const idx = z * N + x;
      const h0 = heightData[idx];
      const baseAlt = Math.max(h0, seaNorm) * maxHeight;

      let maxExcess = -1.0;
      const marchSteps = stageId === 'space' ? 1 : 56;
      for (let s = 1; s <= marchSteps; s++) {
        const distTexels = s * 1.3;
        const sx = (((Math.round(x + sunStepX * distTexels)) % N) + N) % N;
        const sz = (((Math.round(z + sunStepZ * distTexels)) % N) + N) % N;
        const sh = heightData[sz * N + sx] * maxHeight;
        const rayAlt = baseAlt + distTexels * texelWorld * sunTanElev;
        const excess = sh - rayAlt;
        if (excess > maxExcess) maxExcess = excess;
      }

      let sunVis = 1.0;
      if (maxExcess > 0.0) {
        sunVis = Math.max(0.0, 1.0 - maxExcess / 6.0);
      }

      const detail = periodicNoise(u, v, 64, 919);
      const h16 = Math.round(h0 * 65535);
      const outIdx = idx * 4;
      terrainRGBA[outIdx] = (h16 >>> 8) & 255;
      terrainRGBA[outIdx + 1] = h16 & 255;
      terrainRGBA[outIdx + 2] = Math.round(sunVis * 255);
      terrainRGBA[outIdx + 3] = Math.round(detail * 255);
    }
    if ((z & 31) === 31) {
      self.postMessage({ type: 'progress', progress: 0.55 + 0.35 * (z / N) });
    }
  }

  // Cloud / water ripple / star detail texture
  const cloudRGBA = new Uint8Array(CN * CN * 4);
  for (let z = 0; z < CN; z++) {
    const v = z / CN;
    for (let x = 0; x < CN; x++) {
      const u = x / CN;
      const cBase = periodicFbm(u, v, 4, 4, 809);
      const cPuff = periodicFbm(u + 0.13, v + 0.41, 8, 3, 907);
      const rawDensity = cBase * 0.68 + cPuff * 0.32;
      const density = Math.max(0, Math.min(1, (rawDensity - 0.54) / 0.24));
      const thickness = Math.max(0, Math.min(1, density * 0.8 + (cPuff - 0.35) * 0.5));
      const ripple = periodicNoise(u, v, 32, 1013);
      const stars = hash2(x, z, CN, 1237) > 0.988 ? 1.0 : 0.0;

      const outIdx = (z * CN + x) * 4;
      cloudRGBA[outIdx] = Math.round(density * 255);
      cloudRGBA[outIdx + 1] = Math.round(thickness * 255);
      cloudRGBA[outIdx + 2] = Math.round(stars * 255);
      cloudRGBA[outIdx + 3] = Math.round(ripple * 255);
    }
  }

  self.postMessage({ type: 'progress', progress: 1.0 });
  self.postMessage(
    {
      type: 'done',
      stageId,
      gridSize: N,
      cloudGridSize: CN,
      heightData,
      terrainRGBA,
      cloudRGBA,
    },
    [heightData.buffer, terrainRGBA.buffer, cloudRGBA.buffer]
  );
};
`;

export function generateStageInWorker(
  stageId: StageId,
  onProgress: (p: number) => void
): Promise<GeneratedWorldTextures> {
  const spec = STAGE_SPECS[stageId];
  return new Promise((resolve, reject) => {
    const blob = new Blob([WORKER_SCRIPT], { type: 'application/javascript' });
    const url = URL.createObjectURL(blob);
    const worker = new Worker(url);

    worker.onmessage = (e: MessageEvent) => {
      const msg = e.data;
      if (msg.type === 'progress') {
        onProgress(msg.progress);
      } else if (msg.type === 'done') {
        worker.terminate();
        URL.revokeObjectURL(url);
        resolve({
          stageId: msg.stageId,
          gridSize: msg.gridSize,
          cloudGridSize: msg.cloudGridSize,
          heightData: msg.heightData,
          terrainRGBA: msg.terrainRGBA,
          cloudRGBA: msg.cloudRGBA,
        });
      }
    };

    worker.onerror = (err) => {
      worker.terminate();
      URL.revokeObjectURL(url);
      reject(err);
    };

    worker.postMessage({
      stageId: spec.id,
      gridSize: spec.gridSize,
      cloudGridSize: 256,
      tileSize: spec.tileSize,
      seaLevel: spec.seaLevel,
      maxHeight: spec.maxHeight,
      sunDir: spec.sunDir,
    });
  });
}
