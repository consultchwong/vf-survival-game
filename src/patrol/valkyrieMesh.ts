import { ValkyrieId } from './types';

export interface MeshGeometryData {
  positions: Float32Array;
  normals: Float32Array;
  colors: Float32Array;
  emissive: Float32Array;
  vertexCount: number;
}

type RGB = [number, number, number];

function hexRgb(hex: string): RGB {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => v / 255) as RGB;
}

class MeshBuilder {
  private pos: number[] = [];
  private norm: number[] = [];
  private col: number[] = [];
  private emi: number[] = [];

  tri(a: number[], b: number[], c: number[], color: RGB, emissive = 0): void {
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
    const vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    let nx = uy * vz - uz * vy;
    let ny = uz * vx - ux * vz;
    let nz = ux * vy - uy * vx;
    const len = Math.hypot(nx, ny, nz) || 1;
    nx /= len; ny /= len; nz /= len;

    for (const p of [a, b, c]) {
      this.pos.push(p[0], p[1], p[2]);
      this.norm.push(nx, ny, nz);
      this.col.push(color[0], color[1], color[2]);
      this.emi.push(emissive);
    }
  }

  quad(a: number[], b: number[], c: number[], d: number[], color: RGB, emissive = 0): void {
    this.tri(a, b, c, color, emissive);
    this.tri(a, c, d, color, emissive);
  }

  symTri(a: number[], b: number[], c: number[], color: RGB, colorM: RGB = color, emissive = 0): void {
    this.tri(a, b, c, color, emissive);
    this.tri([-a[0], a[1], a[2]], [-c[0], c[1], c[2]], [-b[0], b[1], b[2]], colorM, emissive);
  }

  symQuad(a: number[], b: number[], c: number[], d: number[], color: RGB, colorM: RGB = color, emissive = 0): void {
    this.quad(a, b, c, d, color, emissive);
    this.quad([-a[0], a[1], a[2]], [-d[0], d[1], d[2]], [-c[0], c[1], c[2]], [-b[0], b[1], b[2]], colorM, emissive);
  }

  box(cx: number, cy: number, cz: number, sx: number, sy: number, sz: number, color: RGB, emissive = 0): void {
    const x0 = cx - sx, x1 = cx + sx;
    const y0 = cy - sy, y1 = cy + sy;
    const z0 = cz - sz, z1 = cz + sz;
    this.quad([x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0], color, emissive); // top
    this.quad([x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], color, emissive); // bottom
    this.quad([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], color, emissive); // front
    this.quad([x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0], color, emissive); // back
    this.quad([x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], color, emissive); // right
    this.quad([x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], color, emissive); // left
  }

  /** Airtight tapered 6-sided armor prism between zBack (z0) and zFront (z1 > z0) */
  taper(
    cx0: number, cy0: number, z0: number, sx0: number, sy0: number,
    cx1: number, cy1: number, z1: number, sx1: number, sy1: number,
    colMain: RGB,
    colShade: RGB = colMain,
    colTrim: RGB = colShade,
    emissive = 0
  ): void {
    const aL = cx0 - sx0, aR = cx0 + sx0, aB = cy0 - sy0, aT = cy0 + sy0;
    const bL = cx1 - sx1, bR = cx1 + sx1, bB = cy1 - sy1, bT = cy1 + sy1;
    this.quad([bL, bT, z1], [bR, bT, z1], [aR, aT, z0], [aL, aT, z0], colMain, emissive); // top
    this.quad([aL, aB, z0], [aR, aB, z0], [bR, bB, z1], [bL, bB, z1], colShade, emissive); // bottom
    this.quad([bL, bB, z1], [bR, bB, z1], [bR, bT, z1], [bL, bT, z1], colTrim, emissive); // front
    this.quad([aR, aB, z0], [aL, aB, z0], [aL, aT, z0], [aR, aT, z0], colTrim, emissive); // back
    this.quad([bR, bB, z1], [aR, aB, z0], [aR, aT, z0], [bR, bT, z1], colShade, emissive); // right
    this.quad([aL, aB, z0], [bL, bB, z1], [bL, bT, z1], [aL, aT, z0], colShade, emissive); // left
  }

  build(): MeshGeometryData {
    return {
      positions: new Float32Array(this.pos),
      normals: new Float32Array(this.norm),
      colors: new Float32Array(this.col),
      emissive: new Float32Array(this.emi),
      vertexCount: this.pos.length / 3,
    };
  }
}

export interface ValkyriePartMeshes {
  torso: MeshGeometryData;
  wings: MeshGeometryData;
  tailPack: MeshGeometryData;
  leftThigh: MeshGeometryData;
  rightThigh: MeshGeometryData;
  leftShin: MeshGeometryData;
  rightShin: MeshGeometryData;
  leftArm: MeshGeometryData;
  rightArm: MeshGeometryData;
  gunpod: MeshGeometryData;
  battroidHead: MeshGeometryData;
  plume: MeshGeometryData;
}

interface ValkyriePalette {
  main: RGB;
  panel: RGB;
  trim: RGB;
  stripe: RGB;
  accent: RGB;
  footDark: RGB;
  canopy: RGB;
  visor: RGB;
}

function getLiveryColors(id: ValkyrieId): ValkyriePalette {
  if (id === 'vf1j') {
    return {
      main: hexRgb('#f2eff0'),
      panel: hexRgb('#b8c2d0'),
      trim: hexRgb('#20232d'),
      stripe: hexRgb('#ffbe3b'), // Gold-amber ace stripe
      accent: hexRgb('#d92e3a'), // Crimson red primary trim
      footDark: hexRgb('#252732'),
      canopy: hexRgb('#49d8ec'),
      visor: hexRgb('#5af0a0'),
    };
  }
  if (id === 'vf19') {
    return {
      main: hexRgb('#375580'), // Cobalt prototype
      panel: hexRgb('#7490b3'),
      trim: hexRgb('#1a1f2b'),
      stripe: hexRgb('#f2eee6'),
      accent: hexRgb('#f28c28'), // Blaze orange V-stripes
      footDark: hexRgb('#202430'),
      canopy: hexRgb('#ffbe4f'),
      visor: hexRgb('#62f5a8'),
    };
  }
  // Hero Valkyrie (aligned to reference: crisp cool white, blue-grey armor shade, matte slate-black, crimson V-stripes, emerald canopy/visor)
  return {
    main: hexRgb('#f0f3f7'),
    panel: hexRgb('#9ab0c7'),
    trim: hexRgb('#1c202a'),
    stripe: hexRgb('#d8dde6'),
    accent: hexRgb('#e02d38'), // Vivid crimson V-stripes & insignia
    footDark: hexRgb('#232630'),
    canopy: hexRgb('#40d682'), // Emerald-green canopy
    visor: hexRgb('#5ef29a'),
  };
}

export function buildValkyrieParts(id: ValkyrieId): ValkyriePartMeshes {
  const pal = getLiveryColors(id);
  const gunBlack = hexRgb('#1a1d24');
  const gunSteel = hexRgb('#495060');
  const nozzleGlow = hexRgb('#ff9c3b');
  const plumeOuter = hexRgb('#ff7c24');
  const plumeInner = hexRgb('#fff7e0');

  // 1. Torso / Sleek Chined Nosecone + Emerald Canopy + V-Stripe Chest Armor (origin = chest center [0,0,0])
  const torso = new MeshBuilder();
  // Razor-sharp chined needle nosecone (z: 3.15 -> 6.15)
  const tip = [0, -0.05, 6.15];
  const rT = [0, 0.30, 3.25], rR = [0.46, 0.0, 3.25], rB = [0, -0.22, 3.25], rL = [-0.46, 0.0, 3.25];
  torso.tri(tip, rR, rT, pal.main);
  torso.tri(tip, rB, rR, pal.panel);
  torso.tri(tip, rL, rB, pal.panel);
  torso.tri(tip, rT, rL, pal.main);
  // Crisp nose anti-glare collar & sleek chine strakes
  torso.taper(0, 0.04, 2.35, 0.56, 0.28, 0, 0.02, 3.30, 0.40, 0.20, pal.main, pal.panel, pal.trim);
  torso.taper(0, 0.24, 2.85, 0.22, 0.08, 0, 0.14, 4.10, 0.12, 0.04, pal.trim, pal.trim, pal.trim);
  // Nose side crimson trim marks
  torso.symQuad([0.43, 0.06, 3.55], [0.22, 0.04, 4.65], [0.22, -0.06, 4.55], [0.43, -0.04, 3.45], pal.accent);

  // Faceted Emerald-Green Canopy with Matte-Black Surround (forms central dark chest cowl in Battroid!)
  const cF = [0, 0.34, 3.20], cP = [0, 0.84, 2.05], cR = [0, 0.46, 0.88];
  const cSR = [0.31, 0.40, 2.05], cSL = [-0.31, 0.40, 2.05];
  torso.tri(cF, cSR, cP, pal.canopy, 0.32);
  torso.tri(cF, cP, cSL, pal.canopy, 0.32);
  torso.tri(cP, cSR, cR, pal.canopy, 0.26);
  torso.tri(cP, cR, cSL, pal.canopy, 0.26);
  // Black canopy collar + center cockpit armor frame
  torso.taper(0, 0.35, 0.72, 0.42, 0.14, 0, 0.30, 2.45, 0.36, 0.11, pal.trim, pal.trim, pal.trim);

  // Sculpted Forward Fuselage & V-Chest Armor Plate
  torso.taper(0, 0.02, -0.45, 0.82, 0.34, 0, 0.05, 2.35, 0.62, 0.28, pal.main, pal.panel, pal.trim);
  // Wide sculpted LERX / shoulder strakes sweeping back
  torso.symQuad([0.55, 0.24, 2.45], [1.14, 0.12, 1.05], [1.10, 0.06, -0.55], [0.68, 0.22, -0.55], pal.main, pal.main);
  torso.symQuad([1.14, 0.12, 1.05], [0.55, 0.24, 2.45], [0.50, -0.10, 2.25], [1.05, -0.12, -0.55], pal.panel, pal.panel);
  // Iconic Crimson-Red V-Stripes (sweeping diagonally from outer shoulders inward toward cockpit spine!)
  torso.symQuad([0.96, 0.22, 0.35], [1.10, 0.22, 0.72], [0.46, 0.36, 2.10], [0.36, 0.36, 1.80], pal.accent, pal.accent);
  // Dorsal/Chest upper V-collar armor bevels (highly visible in Battroid!)
  torso.symQuad([0.36, 0.39, 1.45], [0.92, 0.36, 0.20], [0.85, 0.34, -0.25], [0.32, 0.36, 0.65], pal.main, pal.main);
  torso.symQuad([0.42, 0.42, 1.25], [0.88, 0.39, 0.22], [0.76, 0.39, 0.05], [0.36, 0.40, 0.92], pal.accent, pal.accent);

  // Sleek tapered waist, armored hip side-skirts & rear waist verniers (sharper Battroid silhouette!)
  torso.taper(0, -0.02, -1.25, 0.46, 0.26, 0, 0.02, -0.45, 0.66, 0.30, pal.panel, pal.trim, pal.trim);
  torso.taper(0, -0.10, -1.48, 0.34, 0.22, 0, -0.06, -0.85, 0.46, 0.26, pal.trim, pal.trim, pal.trim);
  // Sculpted angular hip side-armor skirts
  torso.symQuad([0.44, 0.14, -0.62], [0.84, 0.02, -0.92], [0.78, -0.10, -1.44], [0.36, -0.06, -1.32], pal.main, pal.main);
  torso.symQuad([0.84, 0.02, -0.92], [0.44, 0.14, -0.62], [0.40, -0.16, -0.72], [0.76, -0.18, -1.38], pal.panel, pal.panel);
  torso.symQuad([0.62, 0.08, -0.82], [0.82, 0.02, -0.98], [0.78, -0.04, -1.28], [0.58, 0.02, -1.16], pal.accent, pal.accent);
  // Twin rear waist vernier thrusters
  for (const sx of [-0.26, 0.26]) {
    torso.box(sx, 0.22, -1.10, 0.12, 0.10, 0.26, pal.trim);
    torso.box(sx, 0.22, -1.24, 0.07, 0.06, 0.06, nozzleGlow, 0.9);
  }

  // 2. Variable-Geometry Sculpted Swept Wings (pivot at [0, 0.16, -0.35])
  const wings = new MeshBuilder();
  if (id === 'vf19') {
    // Forward-swept prototype wings + canards
    const wRF = [0.78, 0.02, 0.95], wRB = [0.86, 0.0, -1.55];
    const wTF = [4.85, -0.04, 2.35], wTB = [4.85, -0.04, 0.95];
    wings.symQuad(wRF, wTF, wTB, wRB, pal.main, pal.main);
    wings.symQuad(wRB, wTB, [4.85, -0.14, 0.95], [0.86, -0.12, -1.55], pal.panel, pal.panel);
    wings.symQuad([3.4, 0.04, 1.8], [4.85, -0.02, 2.35], [4.85, -0.02, 1.1], [3.4, 0.04, 0.75], pal.accent);
    wings.symQuad([0.65, 0.05, 2.6], [1.95, 0.05, 2.1], [1.95, 0.05, 1.6], [0.65, 0.05, 1.9], pal.accent);
  } else {
    // Sleek VF-25-inspired compound swept delta wings with tapered leading strakes, crimson accents & roundels
    const rF = [0.82, 0.04, 1.35], rM = [1.85, 0.01, 0.45], rB = [0.95, 0.0, -1.85];
    const tF = [4.95, -0.08, -1.35], tB = [4.95, -0.08, -2.28];
    wings.symQuad(rF, rM, [1.85, -0.01, -1.75], rB, pal.main, pal.main);
    wings.symQuad(rM, tF, tB, [1.85, -0.01, -1.75], pal.main, pal.main);
    // Underside cool blue-grey panel
    wings.symQuad(rB, [1.85, -0.10, -1.75], [1.85, -0.10, 0.45], [0.82, -0.08, 1.35], pal.panel, pal.panel);
    wings.symQuad([1.85, -0.10, -1.75], tB, [4.95, -0.15, -1.35], [1.85, -0.10, 0.45], pal.panel, pal.panel);
    // Crisp dark slate leading-edge stripe & crimson wingtip strake
    wings.symQuad([1.05, 0.05, 1.08], [4.85, -0.06, -1.38], [4.85, -0.06, -1.62], [1.05, 0.05, 0.72], pal.trim);
    wings.symQuad([4.45, -0.05, -1.32], [4.95, -0.07, -1.35], [4.95, -0.07, -2.28], [4.45, -0.05, -2.18], pal.trim);
    // Crimson wing strake & UN Spacy wing roundel
    wings.symQuad([1.02, 0.05, 0.55], [2.45, 0.02, -0.45], [2.45, 0.02, -0.82], [1.02, 0.05, 0.12], pal.accent);
    wings.symQuad([3.45, 0.01, -0.92], [3.95, -0.01, -1.16], [3.95, -0.01, -1.58], [3.45, 0.01, -1.42], pal.accent);
  }

  // 3. Dorsal Twin-Thruster Backpack + Canted Twin Vertical Tails + Stabilators (pivot at [0, 0.25, -1.35])
  const tailPack = new MeshBuilder();
  // Twin sculpted dorsal pods (reference Fighter/Battroid twin dorsal housings)
  for (const sx of [-0.48, 0.48]) {
    tailPack.taper(sx, 0.16, -1.42, 0.27, 0.20, sx, 0.20, 0.22, 0.22, 0.16, pal.main, pal.panel, pal.main);
    tailPack.box(sx, 0.22, -1.44, 0.18, 0.14, 0.12, pal.trim); // Dark thruster intake/vent
    tailPack.box(sx, 0.36, -0.22, 0.14, 0.04, 0.22, pal.accent); // Crisp crimson dorsal pod stripe
  }
  tailPack.box(0, 0.16, -0.45, 0.32, 0.16, 0.65, pal.panel);
  // Outward-canted swept twin vertical tail fins (white body + black leading edge + crimson tip)
  tailPack.symQuad([0.58, 0.22, -0.04], [1.28, 1.48, -1.08], [1.28, 1.48, -1.96], [0.58, 0.22, -1.62], pal.main, pal.main);
  tailPack.symQuad([0.58, 0.24, -0.02], [1.28, 1.48, -1.08], [1.18, 1.35, -1.32], [0.58, 0.24, -0.35], pal.trim);
  tailPack.symQuad([1.06, 1.12, -0.84], [1.28, 1.48, -1.08], [1.28, 1.48, -1.96], [1.06, 1.12, -1.82], pal.accent);
  // Sleek rear horizontal/ventral stabilizer fins
  tailPack.symQuad([0.64, -0.04, -0.95], [1.92, -0.10, -1.72], [1.92, -0.10, -2.26], [0.64, -0.04, -1.90], pal.main, pal.main);
  tailPack.symQuad([1.62, -0.07, -1.55], [1.92, -0.09, -1.72], [1.92, -0.09, -2.26], [1.62, -0.07, -2.12], pal.accent);

  // 4. Sculpted Tapered Thighs (pivot at hip [0,0,0], extends along -Z to knee at [0,0,-1.60])
  const buildThigh = (side: -1 | 1): MeshGeometryData => {
    const th = new MeshBuilder();
    // Sleek tapered armored thigh housing
    th.taper(0, 0.0, -1.60, 0.26, 0.26, 0, 0.02, 0.0, 0.34, 0.30, pal.main, pal.panel, pal.main);
    th.box(-side * 0.22, 0, -0.82, 0.09, 0.22, 0.72, pal.trim); // Inner dark mechanical frame
    th.box(0, 0.26, -0.22, 0.28, 0.06, 0.14, pal.accent); // Hip/intake crimson accent collar
    return th.build();
  };

  // 5. Sleek Tapered Shins + Outer Stabilizer Fins + Split Dual-Claw Boots (pivot at knee [0,0,0], extends along -Z)
  const buildShin = (side: -1 | 1): MeshGeometryData => {
    const sh = new MeshBuilder();
    // Sculpted knee armor cowl + crimson trim
    sh.taper(0, 0.14, -0.35, 0.26, 0.22, 0, 0.22, 0.05, 0.20, 0.14, pal.panel, pal.trim, pal.main);
    sh.box(0, 0.22, -0.16, 0.22, 0.06, 0.08, pal.accent);
    // Main tapered anime shin leg armor (flared upper calf tapering cleanly toward ankle!)
    sh.taper(0, -0.02, -1.86, 0.24, 0.22, 0, 0.04, -0.22, 0.35, 0.32, pal.main, pal.panel, pal.panel);
    // Sleek vertical black calf spine stripe & crimson collar
    sh.taper(0, 0.25, -1.78, 0.10, 0.05, 0, 0.33, -0.35, 0.15, 0.05, pal.trim, pal.trim, pal.trim);
    sh.box(0, 0.02, -0.52, 0.35, 0.30, 0.06, pal.accent);
    // Distinctive outer triangular ankle/calf stabilizer fin (prominent in Fighter, Gerwalk & Battroid!)
    sh.quad(
      [side * 0.28, 0.08, -0.78], [side * 0.78, -0.04, -1.60],
      [side * 0.78, -0.10, -1.98], [side * 0.26, 0.02, -1.82],
      pal.main
    );
    sh.quad(
      [side * 0.28, 0.02, -0.78], [side * 0.26, -0.04, -1.82],
      [side * 0.78, -0.14, -1.98], [side * 0.78, -0.08, -1.60],
      pal.panel
    );
    // Recessed engine exhaust core
    sh.box(0, 0, -1.90, 0.18, 0.18, 0.10, nozzleGlow, 1.0);
    // Sleek dark slate split dual-prong thruster boot (high-heel + long angled toe claw!)
    sh.taper(0, 0.32, -2.38, 0.16, 0.14, 0, 0.12, -1.84, 0.22, 0.18, pal.footDark, pal.trim, pal.footDark);
    sh.taper(0, -0.22, -2.28, 0.18, 0.14, 0, -0.10, -1.84, 0.22, 0.18, pal.footDark, pal.trim, pal.footDark);
    return sh.build();
  };

  // 6. Sculpted Winged Shoulder Pauldrons, Articulated Arms & Sleek Left-Arm Kite Shield!
  const buildArm = (side: -1 | 1): MeshGeometryData => {
    const arm = new MeshBuilder();
    // Multi-tiered beveled mecha shoulder pauldron + flared outer shoulder winglet
    arm.taper(0, 0.10, -0.42, 0.36, 0.30, 0, 0.10, 0.42, 0.34, 0.28, pal.main, pal.panel, pal.main);
    arm.taper(side * 0.28, 0.28, -0.34, 0.14, 0.16, side * 0.46, 0.46, 0.24, 0.10, 0.12, pal.main, pal.panel, pal.accent);
    arm.box(side * 0.22, 0.40, 0.02, 0.22, 0.06, 0.32, pal.accent);
    arm.box(0, 0.16, 0.38, 0.22, 0.14, 0.06, pal.trim); // Front shoulder vent
    // Slim mechanical upper arm + dark double-hinge elbow joint
    arm.box(0, -0.54, -0.04, 0.13, 0.36, 0.14, pal.trim);
    arm.box(0, -0.54, 0.04, 0.15, 0.24, 0.12, pal.panel);
    arm.box(0, -0.94, 0.02, 0.14, 0.14, 0.18, pal.trim);
    // Sleek beveled forearm gauntlet + glowing wrist sensor
    arm.taper(0, -0.96, 1.36, 0.14, 0.16, 0, -0.96, 0.12, 0.21, 0.21, pal.main, pal.panel, pal.main);
    arm.box(side * 0.12, -0.82, 0.72, 0.04, 0.05, 0.42, pal.accent);
    arm.box(0, -0.96, 1.44, 0.12, 0.12, 0.12, pal.trim); // Hand fist

    // Iconic VF-25 Tapered Kite Shield mounted prominently on LEFT forearm (side === -1)!
    if (side === -1) {
      arm.taper(-0.36, -0.82, -0.02, 0.09, 0.46, -0.30, -0.82, 1.88, 0.05, 0.14, pal.main, pal.panel, pal.main);
      arm.taper(-0.36, -0.82, -0.62, 0.06, 0.14, -0.36, -0.82, -0.02, 0.09, 0.46, pal.panel, pal.panel, pal.main);
      arm.box(-0.44, -0.82, 0.62, 0.04, 0.08, 0.68, pal.trim);
      arm.box(-0.42, -0.82, 1.48, 0.04, 0.12, 0.24, pal.accent);
      arm.box(-0.43, -0.82, 0.15, 0.04, 0.10, 0.18, pal.visor, 0.85); // Shield emerald energy sensor
    }
    return arm.build();
  };

  // 7. Sleek Matte-Black & Steel GU-11 55mm Heavy Gunpod (pivot at grip [0,0,0], barrel pointing +Z)
  const gunpod = new MeshBuilder();
  gunpod.taper(0, 0, -0.82, 0.11, 0.16, 0, 0, 1.72, 0.14, 0.18, gunBlack, gunSteel, gunBlack);
  gunpod.box(0, 0.15, 0.72, 0.08, 0.06, 1.05, gunSteel);
  gunpod.box(0, 0, 2.20, 0.07, 0.07, 0.56, gunBlack);
  gunpod.box(0, 0.16, 1.70, 0.05, 0.05, 0.20, pal.visor, 0.9); // Glowing barrel energy core
  gunpod.box(0, -0.14, 1.25, 0.06, 0.05, 0.42, pal.accent);

  // 8. Stylish VF-25-Style Battroid Head (Sleek Cheek Armor + Emerald Visor + Swept-Back Twin Head Lasers!)
  const head = new MeshBuilder();
  head.taper(0, 0.32, -0.38, 0.26, 0.28, 0, 0.30, 0.36, 0.30, 0.30, pal.main, pal.panel, pal.main);
  // Angular side cheek guards & dark neck collar
  head.symQuad([0.28, 0.18, 0.32], [0.34, 0.30, 0.05], [0.28, 0.34, -0.35], [0.24, 0.14, -0.20], pal.panel, pal.panel);
  head.box(0, 0.02, 0.0, 0.22, 0.08, 0.24, pal.trim);
  // Dark face mask + glowing emerald wrap-around visor
  head.box(0, 0.22, 0.34, 0.24, 0.16, 0.06, pal.trim);
  head.box(0, 0.29, 0.37, 0.23, 0.10, 0.06, pal.visor, 1.0);
  // Crimson V-crest & central head sensor
  head.box(0, 0.62, 0.0, 0.10, 0.09, 0.38, pal.main);
  head.box(0, 0.66, 0.26, 0.09, 0.08, 0.18, pal.accent, 0.55);
  // Twin swept-back crisp white blade antennae + forward laser barrels
  for (const sx of [-0.30, 0.30]) {
    head.box(sx, 0.48, -0.02, 0.08, 0.13, 0.16, pal.main);
    head.taper(sx * 1.18, 1.18, -0.58, 0.04, 0.14, sx, 0.54, 0.08, 0.05, 0.10, pal.main, pal.panel, pal.main);
    head.box(sx, 0.54, 0.24, 0.035, 0.035, 0.30, gunSteel);
    head.box(sx, 0.54, 0.40, 0.03, 0.03, 0.06, pal.visor, 0.9);
  }

  // 9. Sleek Multi-Facet Afterburner Plume
  const plume = new MeshBuilder();
  const segs = 6;
  for (let i = 0; i < segs; i++) {
    const a0 = (i / segs) * Math.PI * 2;
    const a1 = ((i + 1) / segs) * Math.PI * 2;
    plume.tri(
      [0, 0, -3.0],
      [Math.cos(a1) * 0.20, Math.sin(a1) * 0.20, 0.0],
      [Math.cos(a0) * 0.20, Math.sin(a0) * 0.20, 0.0],
      plumeOuter,
      1.0
    );
    plume.tri(
      [0, 0, -1.8],
      [Math.cos(a1) * 0.11, Math.sin(a1) * 0.11, 0.02],
      [Math.cos(a0) * 0.11, Math.sin(a0) * 0.11, 0.02],
      plumeInner,
      1.0
    );
  }

  return {
    torso: torso.build(),
    wings: wings.build(),
    tailPack: tailPack.build(),
    leftThigh: buildThigh(-1),
    rightThigh: buildThigh(1),
    leftShin: buildShin(-1),
    rightShin: buildShin(1),
    leftArm: buildArm(-1),
    rightArm: buildArm(1),
    gunpod: gunpod.build(),
    battroidHead: head.build(),
    plume: plume.build(),
  };
}

export function buildMissileMesh(): MeshGeometryData {
  const m = new MeshBuilder();
  m.box(0, 0, 0, 0.11, 0.11, 0.75, hexRgb('#eae6df'));
  m.box(0, 0, 0.8, 0.08, 0.08, 0.2, hexRgb('#d63838'));
  m.box(0, 0, -0.75, 0.24, 0.04, 0.22, hexRgb('#25242c'));
  return m.build();
}

// 7 Zentradi Enemy Meshes + SDF-1 Fortress Landmark
export function buildZentradiMeshes(): {
  regult: MeshGeometryData;
  glaug: MeshGeometryData;
  queadluun: MeshGeometryData;
  artillery: MeshGeometryData;
  cruiser: MeshGeometryData;
  nosjad: MeshGeometryData;
  dreadnought: MeshGeometryData;
  sdf1: MeshGeometryData;
} {
  // 1. Regult (Blue-White Egg Battlepod)
  const regult = new MeshBuilder();
  regult.box(0, 0.4, 0, 1.35, 1.35, 1.6, hexRgb('#4c78a8'));
  regult.box(0, 0.5, 0.4, 1.05, 0.95, 1.4, hexRgb('#d8dde6'));
  regult.box(0, 0.6, 1.65, 0.35, 0.35, 0.2, hexRgb('#ff4f42'), 1.0); // Red eye sensor
  regult.box(-0.7, 1.85, 0.8, 0.14, 0.14, 1.2, hexRgb('#2b303c')); // Top cannons
  regult.box(0.7, 1.85, 0.8, 0.14, 0.14, 1.2, hexRgb('#2b303c'));
  regult.box(-1.1, -1.3, -0.3, 0.35, 1.1, 0.55, hexRgb('#374f6e')); // Legs
  regult.box(1.1, -1.3, -0.3, 0.35, 1.1, 0.55, hexRgb('#374f6e'));

  // 2. Glaug (Purple-Gold Officer Battlepod)
  const glaug = new MeshBuilder();
  glaug.box(0, 0.2, 0, 1.5, 1.0, 2.2, hexRgb('#694585'));
  glaug.box(0, 0.45, 1.2, 1.1, 0.7, 1.3, hexRgb('#e0b34c'));
  glaug.box(0, 0.4, 2.3, 0.4, 0.3, 0.2, hexRgb('#ff5747'), 1.0);
  glaug.box(0, 1.5, -0.2, 0.32, 0.32, 2.6, hexRgb('#2b2538')); // Long dorsal cannon
  glaug.symQuad([1.4, 0.2, 0.6], [3.2, 0.7, -0.8], [3.2, 0.3, -1.8], [1.4, -0.1, -1.3], hexRgb('#875ba8'));
  glaug.box(-1.2, -1.4, -0.5, 0.38, 1.2, 0.65, hexRgb('#492f5e'));
  glaug.box(1.2, -1.4, -0.5, 0.38, 1.2, 0.65, hexRgb('#492f5e'));

  // 3. Queadluun-Rau (Red-Cyan High-Speed Power Armor)
  const qrau = new MeshBuilder();
  qrau.box(0, 0.3, 0.2, 1.1, 1.3, 1.4, hexRgb('#cf3840'));
  qrau.box(0, 1.75, 0.3, 0.55, 0.55, 0.6, hexRgb('#cf3840'));
  qrau.box(0, 1.75, 0.85, 0.38, 0.2, 0.15, hexRgb('#5ce6ff'), 1.0); // Cyan visor
  qrau.box(-1.4, 0.7, -1.2, 0.75, 1.25, 1.6, hexRgb('#3ca4b8'));
  qrau.box(1.4, 0.7, -1.2, 0.75, 1.25, 1.6, hexRgb('#3ca4b8'));
  qrau.box(-1.4, 0.7, -2.85, 0.45, 0.65, 0.2, hexRgb('#ff9c38'), 1.0);
  qrau.box(1.4, 0.7, -2.85, 0.45, 0.65, 0.2, hexRgb('#ff9c38'), 1.0);
  qrau.box(-0.75, -1.3, 0.2, 0.38, 1.1, 0.5, hexRgb('#a82830'));
  qrau.box(0.75, -1.3, 0.2, 0.38, 1.1, 0.5, hexRgb('#a82830'));

  // 4. Artillery Pod (Heavy Olive-Amber Armored Pod)
  const art = new MeshBuilder();
  art.box(0, 0.4, 0, 1.9, 1.35, 2.0, hexRgb('#5c6b42'));
  art.box(0, 0.8, 0.4, 1.5, 0.9, 1.5, hexRgb('#d4933b'));
  art.box(0, 0.5, 2.0, 0.5, 0.4, 0.2, hexRgb('#ffba42'), 1.0);
  art.box(-0.85, 1.9, 1.2, 0.28, 0.28, 2.1, hexRgb('#323828'));
  art.box(0.85, 1.9, 1.2, 0.28, 0.28, 2.1, hexRgb('#323828'));
  art.box(-1.3, -1.3, -0.3, 0.5, 1.1, 0.7, hexRgb('#414c2e'));
  art.box(1.3, -1.3, -0.3, 0.5, 1.1, 0.7, hexRgb('#414c2e'));

  // 5. Zentradi Cruiser (Colossal Emerald-Green Flagship Boss)
  const cruiser = new MeshBuilder();
  cruiser.box(0, 0, 0, 4.8, 3.6, 18.0, hexRgb('#2e6b54'));
  cruiser.box(0, 1.2, 12.0, 3.6, 2.6, 9.0, hexRgb('#3e8569'));
  cruiser.box(0, 0.5, 22.0, 2.2, 1.8, 4.0, hexRgb('#69b896'));
  cruiser.box(0, 4.2, -4.0, 2.4, 2.2, 4.5, hexRgb('#235240'));
  cruiser.box(0, 4.6, 0.6, 1.8, 0.7, 0.3, hexRgb('#ff5c47'), 1.0);
  cruiser.box(-5.8, -0.4, 4.0, 1.6, 1.8, 6.0, hexRgb('#1f4536'));
  cruiser.box(5.8, -0.4, 4.0, 1.6, 1.8, 6.0, hexRgb('#1f4536'));
  cruiser.box(-5.8, -0.4, 10.1, 0.7, 0.7, 0.3, hexRgb('#ffba42'), 1.0);
  cruiser.box(5.8, -0.4, 10.1, 0.7, 0.7, 0.3, hexRgb('#ffba42'), 1.0);
  cruiser.box(0, 0, -18.5, 3.6, 2.6, 1.0, hexRgb('#87f0c4'), 1.0);

  // 6. Nousjadeul-Ger (Angular Teal/Slate Armored Zentradi Power Suit)
  const nosjad = new MeshBuilder();
  nosjad.taper(0, 0.4, -0.8, 1.35, 1.25, 0, 0.5, 1.1, 1.15, 1.10, hexRgb('#2e6f78'), hexRgb('#1f4c54'), hexRgb('#2e6f78'));
  nosjad.box(0, 1.8, 0.2, 0.65, 0.65, 0.75, hexRgb('#499ca6'));
  nosjad.box(0, 1.85, 0.98, 0.45, 0.22, 0.16, hexRgb('#ff4f42'), 1.0); // Crimson visor
  nosjad.box(-1.55, 0.8, 0.4, 0.45, 0.55, 1.2, hexRgb('#37465c'));
  nosjad.box(1.55, 0.8, 0.4, 0.45, 0.55, 1.2, hexRgb('#37465c'));
  nosjad.box(1.2, 2.0, 1.3, 0.24, 0.24, 1.8, hexRgb('#222632')); // Shoulder plasma cannon
  nosjad.box(-1.05, 0.9, -1.6, 0.55, 0.85, 0.9, hexRgb('#263242'));
  nosjad.box(1.05, 0.9, -1.6, 0.55, 0.85, 0.9, hexRgb('#263242'));
  nosjad.box(-1.05, 0.9, -2.55, 0.35, 0.45, 0.2, hexRgb('#5ce6ff'), 1.0);
  nosjad.box(1.05, 0.9, -2.55, 0.35, 0.45, 0.2, hexRgb('#5ce6ff'), 1.0);
  nosjad.box(-0.75, -1.25, -0.1, 0.42, 1.15, 0.6, hexRgb('#1c3c44'));
  nosjad.box(0.75, -1.25, -0.1, 0.42, 1.15, 0.6, hexRgb('#1c3c44'));

  // 7. Zentradi Dreadnought (Colossal Purple-Gold Twin-Prong Flagship Boss)
  const dread = new MeshBuilder();
  dread.box(0, 0, -2.0, 5.6, 4.0, 19.0, hexRgb('#4a2d6b'));
  dread.box(0, 4.8, -6.0, 2.8, 2.6, 6.0, hexRgb('#351e50'));
  dread.box(0, 5.4, 0.1, 2.2, 0.9, 0.4, hexRgb('#ffba42'), 1.0); // Bridge visor
  dread.taper(-4.6, 0.6, 15.0, 2.2, 2.0, -4.2, 0.4, 29.0, 1.2, 1.2, hexRgb('#6e449c'), hexRgb('#4a2d6b'), hexRgb('#e0b34c'));
  dread.taper(4.6, 0.6, 15.0, 2.2, 2.0, 4.2, 0.4, 29.0, 1.2, 1.2, hexRgb('#6e449c'), hexRgb('#4a2d6b'), hexRgb('#e0b34c'));
  dread.box(0, 0.2, 17.5, 2.0, 1.8, 2.2, hexRgb('#5ce6ff'), 1.0); // Main bow reactor core
  dread.box(-7.2, -0.4, 2.0, 2.0, 2.0, 8.5, hexRgb('#d49c3b'));
  dread.box(7.2, -0.4, 2.0, 2.0, 2.0, 8.5, hexRgb('#d49c3b'));
  dread.box(-7.2, -0.4, 10.6, 0.9, 0.9, 0.3, hexRgb('#ff4f42'), 1.0);
  dread.box(7.2, -0.4, 10.6, 0.9, 0.9, 0.3, hexRgb('#ff4f42'), 1.0);
  dread.box(0, 0, -21.5, 4.4, 3.0, 1.2, hexRgb('#5ce6ff'), 1.0);

  // 8. SDF-1 Fortress Landmark
  const sdf1 = new MeshBuilder();
  sdf1.box(0, 8, 0, 7.5, 5.5, 24.0, hexRgb('#747f94'));
  sdf1.box(0, 17, -4, 4.2, 5.0, 7.0, hexRgb('#929eb3'));
  sdf1.box(0, 21, -1, 3.4, 1.2, 1.2, hexRgb('#ffba42'), 1.0);
  sdf1.box(-5.2, 11, 22, 2.6, 2.4, 18.0, hexRgb('#8d97ab'));
  sdf1.box(5.2, 11, 22, 2.6, 2.4, 18.0, hexRgb('#8d97ab'));
  sdf1.box(-5.2, 11, 40.2, 1.6, 1.6, 0.6, hexRgb('#5ce6ff'), 1.0);
  sdf1.box(5.2, 11, 40.2, 1.6, 1.6, 0.6, hexRgb('#5ce6ff'), 1.0);
  sdf1.box(-12.5, 4, 6, 4.2, 3.0, 20.0, hexRgb('#b06246'));
  sdf1.box(12.5, 4, 6, 4.2, 3.0, 20.0, hexRgb('#497a6b'));
  sdf1.box(-12.5, 7.2, 6, 3.2, 0.2, 18.0, hexRgb('#ded9d0'));
  sdf1.box(12.5, 7.2, 6, 3.2, 0.2, 18.0, hexRgb('#ded9d0'));
  sdf1.box(0, 8, -24.5, 6.2, 4.2, 1.5, hexRgb('#5ce6ff'), 1.0);

  return {
    regult: regult.build(),
    glaug: glaug.build(),
    queadluun: qrau.build(),
    artillery: art.build(),
    cruiser: cruiser.build(),
    nosjad: nosjad.build(),
    dreadnought: dread.build(),
    sdf1: sdf1.build(),
  };
}
