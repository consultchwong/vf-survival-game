import { StageSpec, Vec3 } from './types';

export function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

export function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

export function easeInOutCubic(t: number): number {
  const x = clamp(t, 0, 1);
  return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
}

export function damp(current: number, target: number, lambda: number, dt: number): number {
  return lerp(current, target, 1 - Math.exp(-lambda * dt));
}

export function wrapAngle(a: number): number {
  let r = a % (Math.PI * 2);
  if (r > Math.PI) r -= Math.PI * 2;
  if (r < -Math.PI) r += Math.PI * 2;
  return r;
}

export function wrapPositiveAngle(a: number): number {
  const twoPi = Math.PI * 2;
  return ((a % twoPi) + twoPi) % twoPi;
}

export function normalizeVec3(v: Vec3): Vec3 {
  const len = Math.hypot(v.x, v.y, v.z);
  if (len < 1e-8) return { x: 0, y: 1, z: 0 };
  return { x: v.x / len, y: v.y / len, z: v.z / len };
}

export function addVec3(a: Vec3, b: Vec3): Vec3 {
  return { x: a.x + b.x, y: a.y + b.y, z: a.z + b.z };
}

export function subVec3(a: Vec3, b: Vec3): Vec3 {
  return { x: a.x - b.x, y: a.y - b.y, z: a.z - b.z };
}

export function scaleVec3(v: Vec3, s: number): Vec3 {
  return { x: v.x * s, y: v.y * s, z: v.z * s };
}

export function dotVec3(a: Vec3, b: Vec3): number {
  return a.x * b.x + a.y * b.y + a.z * b.z;
}

export function crossVec3(a: Vec3, b: Vec3): Vec3 {
  return {
    x: a.y * b.z - a.z * b.y,
    y: a.z * b.x - a.x * b.z,
    z: a.x * b.y - a.y * b.x,
  };
}

export function lerpVec3(a: Vec3, b: Vec3, t: number): Vec3 {
  return {
    x: lerp(a.x, b.x, t),
    y: lerp(a.y, b.y, t),
    z: lerp(a.z, b.z, t),
  };
}

export function distSqVec3(a: Vec3, b: Vec3): number {
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  const dz = a.z - b.z;
  return dx * dx + dy * dy + dz * dz;
}

export function computeAircraftBasis(yaw: number, pitch: number, roll: number): {
  forward: Vec3;
  right: Vec3;
  up: Vec3;
} {
  const sy = Math.sin(yaw);
  const cy = Math.cos(yaw);
  const sp = Math.sin(pitch);
  const cp = Math.cos(pitch);
  const sr = Math.sin(roll);
  const cr = Math.cos(roll);

  const forward: Vec3 = {
    x: sy * cp,
    y: sp,
    z: -cy * cp,
  };

  const right0: Vec3 = {
    x: cy,
    y: 0,
    z: sy,
  };

  const up0: Vec3 = {
    x: -sy * sp,
    y: cp,
    z: cy * sp,
  };

  const right: Vec3 = {
    x: right0.x * cr - up0.x * sr,
    y: right0.y * cr - up0.y * sr,
    z: right0.z * cr - up0.z * sr,
  };

  const up: Vec3 = {
    x: up0.x * cr + right0.x * sr,
    y: up0.y * cr + right0.y * sr,
    z: up0.z * cr + right0.z * sr,
  };

  return { forward, right, up };
}

export function rotateAroundRight(
  basis: { right: Vec3; up: Vec3; forward: Vec3 },
  angleRad: number
): { right: Vec3; up: Vec3; forward: Vec3 } {
  const c = Math.cos(angleRad);
  const s = Math.sin(angleRad);
  const newUp = normalizeVec3(addVec3(scaleVec3(basis.up, c), scaleVec3(basis.forward, s)));
  const newForward = normalizeVec3(crossVec3(newUp, basis.right));
  return { right: basis.right, up: newUp, forward: newForward };
}

export function rotateAroundForward(
  basis: { right: Vec3; up: Vec3; forward: Vec3 },
  angleRad: number
): { right: Vec3; up: Vec3; forward: Vec3 } {
  const c = Math.cos(angleRad);
  const s = Math.sin(angleRad);
  const newRight = normalizeVec3(addVec3(scaleVec3(basis.right, c), scaleVec3(basis.up, s)));
  const newUp = normalizeVec3(crossVec3(newRight, basis.forward));
  return { right: newRight, up: newUp, forward: basis.forward };
}

export function rotateAroundUp(
  basis: { right: Vec3; up: Vec3; forward: Vec3 },
  angleRad: number
): { right: Vec3; up: Vec3; forward: Vec3 } {
  const c = Math.cos(angleRad);
  const s = Math.sin(angleRad);
  const newForward = normalizeVec3(addVec3(scaleVec3(basis.forward, c), scaleVec3(basis.right, s)));
  const newRight = normalizeVec3(crossVec3(newForward, basis.up));
  return { right: newRight, up: basis.up, forward: newForward };
}

export function localOffset(
  basis: { right: Vec3; up: Vec3; forward: Vec3 },
  lx: number,
  ly: number,
  lz: number
): Vec3 {
  return addVec3(
    scaleVec3(basis.right, lx),
    addVec3(scaleVec3(basis.up, ly), scaleVec3(basis.forward, lz))
  );
}

export function makePerspectiveMatrix(fovDeg: number, aspect: number, near: number, far: number): Float32Array {
  const f = 1 / Math.tan((fovDeg * Math.PI) / 360);
  const nf = 1 / (near - far);
  const out = new Float32Array(16);
  out[0] = f / aspect;
  out[5] = f;
  out[10] = (far + near) * nf;
  out[11] = -1;
  out[14] = 2 * far * near * nf;
  return out;
}

export function makeViewMatrix(pos: Vec3, right: Vec3, up: Vec3, forward: Vec3): Float32Array {
  const out = new Float32Array(16);
  out[0] = right.x;
  out[1] = up.x;
  out[2] = -forward.x;
  out[3] = 0;

  out[4] = right.y;
  out[5] = up.y;
  out[6] = -forward.y;
  out[7] = 0;

  out[8] = right.z;
  out[9] = up.z;
  out[10] = -forward.z;
  out[11] = 0;

  out[12] = -(right.x * pos.x + right.y * pos.y + right.z * pos.z);
  out[13] = -(up.x * pos.x + up.y * pos.y + up.z * pos.z);
  out[14] = forward.x * pos.x + forward.y * pos.y + forward.z * pos.z;
  out[15] = 1;
  return out;
}

export function multiplyMat4(a: Float32Array, b: Float32Array): Float32Array {
  const out = new Float32Array(16);
  for (let col = 0; col < 4; col++) {
    const b0 = b[col * 4];
    const b1 = b[col * 4 + 1];
    const b2 = b[col * 4 + 2];
    const b3 = b[col * 4 + 3];
    out[col * 4] = a[0] * b0 + a[4] * b1 + a[8] * b2 + a[12] * b3;
    out[col * 4 + 1] = a[1] * b0 + a[5] * b1 + a[9] * b2 + a[13] * b3;
    out[col * 4 + 2] = a[2] * b0 + a[6] * b1 + a[10] * b2 + a[14] * b3;
    out[col * 4 + 3] = a[3] * b0 + a[7] * b1 + a[11] * b2 + a[15] * b3;
  }
  return out;
}

export function sampleTerrainHeight(
  heightData: Float32Array | null,
  x: number,
  z: number,
  stage: StageSpec
): number {
  if (stage.id === 'space') {
    return 0;
  }
  if (!heightData) return stage.seaLevel;
  const n = stage.gridSize;
  const u = (((x / stage.tileSize) % 1) + 1) % 1;
  const v = (((z / stage.tileSize) % 1) + 1) % 1;
  const gx = u * n;
  const gz = v * n;
  const x0 = Math.floor(gx) % n;
  const z0 = Math.floor(gz) % n;
  const x1 = (x0 + 1) % n;
  const z1 = (z0 + 1) % n;
  const fx = gx - Math.floor(gx);
  const fz = gz - Math.floor(gz);

  const h00 = heightData[z0 * n + x0];
  const h10 = heightData[z0 * n + x1];
  const h01 = heightData[z1 * n + x0];
  const h11 = heightData[z1 * n + x1];

  const hx0 = lerp(h00, h10, fx);
  const hx1 = lerp(h01, h11, fx);
  return lerp(hx0, hx1, fz) * stage.maxHeight;
}

export function sampleSurfaceHeight(
  heightData: Float32Array | null,
  x: number,
  z: number,
  stage: StageSpec
): { height: number; isWater: boolean } {
  if (stage.id === 'space') {
    return { height: 0, isWater: false };
  }
  const groundY = sampleTerrainHeight(heightData, x, z, stage);
  if ((stage.id === 'ataria' || stage.id === 'glacier') && groundY < stage.seaLevel) {
    return { height: stage.seaLevel, isWater: true };
  }
  return { height: groundY, isWater: false };
}

export function projectPitchLadderPoint(
  ladderPitchRad: number,
  aircraftPitchRad: number,
  aircraftRollRad: number,
  fovDeg: number,
  screenWidth: number,
  screenHeight: number
): { cx: number; cy: number; pxPerRad: number; angleRad: number } {
  const halfFovY = (fovDeg * Math.PI) / 360;
  const tanHalfFovY = Math.tan(halfFovY);
  const pxPerRad = (screenHeight * 0.5) / tanHalfFovY;
  const relPitch = ladderPitchRad - aircraftPitchRad;
  const offsetPx = -Math.tan(relPitch) * pxPerRad;
  const sinR = Math.sin(aircraftRollRad);
  const cosR = Math.cos(aircraftRollRad);
  const dx = offsetPx * sinR;
  const dy = offsetPx * cosR;
  return {
    cx: screenWidth * 0.5 + dx,
    cy: screenHeight * 0.5 + dy,
    pxPerRad,
    angleRad: -aircraftRollRad,
  };
}

export function projectWorldToScreen(
  worldPos: Vec3,
  camPos: Vec3,
  camRight: Vec3,
  camUp: Vec3,
  camForward: Vec3,
  fovDeg: number,
  screenW: number,
  screenH: number
): { x: number; y: number; inFront: boolean; dist: number } {
  const rel = subVec3(worldPos, camPos);
  const dist = Math.hypot(rel.x, rel.y, rel.z);
  const cz = dotVec3(rel, camForward);
  const cx = dotVec3(rel, camRight);
  const cy = dotVec3(rel, camUp);
  if (cz <= 1.0) {
    const dirLen = Math.hypot(cx, cy) || 1;
    return {
      x: screenW * 0.5 + (cx / dirLen) * screenW * 0.6,
      y: screenH * 0.5 - (cy / dirLen) * screenH * 0.6,
      inFront: false,
      dist,
    };
  }
  const tanHalfY = Math.tan((fovDeg * Math.PI) / 360);
  const aspect = screenW / screenH;
  const ndcX = cx / (cz * tanHalfY * aspect);
  const ndcY = cy / (cz * tanHalfY);
  return {
    x: (ndcX * 0.5 + 0.5) * screenW,
    y: (-ndcY * 0.5 + 0.5) * screenH,
    inFront: ndcX >= -1.05 && ndcX <= 1.05 && ndcY >= -1.05 && ndcY <= 1.05,
    dist,
  };
}
