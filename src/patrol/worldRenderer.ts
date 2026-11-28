import {
  addVec3,
  computeAircraftBasis,
  distSqVec3,
  lerpVec3,
  localOffset,
  makePerspectiveMatrix,
  makeViewMatrix,
  multiplyMat4,
  normalizeVec3,
  rotateAroundForward,
  rotateAroundRight,
  rotateAroundUp,
  scaleVec3,
} from './math';
import { GeneratedWorldTextures, STAGE_SPECS } from './stages';
import { EnemyKind, StageId, SurvivalState, TrailParticle, ValkyrieId, Vec3 } from './types';
import {
  buildMissileMesh,
  buildValkyrieParts,
  buildZentradiMeshes,
  MeshGeometryData,
} from './valkyrieMesh';
import { computeValkyrieMuzzles, computeValkyriePose } from './valkyriePose';

const FULLSCREEN_VS = `#version 300 es
precision highp float;
const vec2 POS[3] = vec2[3](vec2(-1.0, -1.0), vec2(3.0, -1.0), vec2(-1.0, 3.0));
out vec2 vUV;
void main() {
  vec2 p = POS[gl_VertexID];
  vUV = p * 0.5 + 0.5;
  gl_Position = vec4(p, 0.0, 1.0);
}
`;

const WORLD_RAYMARCH_FS = `#version 300 es
precision highp float;

in vec2 vUV;
layout(location = 0) out vec4 outColor;

uniform sampler2D uTerrainTex;
uniform sampler2D uCloudTex;

uniform int uStageMode; // 0=ataria, 1=space, 2=city, 3=canyon, 4=glacier
uniform vec3 uCamPos;
uniform vec3 uCamForward;
uniform vec3 uCamRight;
uniform vec3 uCamUp;
uniform float uTanHalfFovY;
uniform float uAspect;
uniform mat4 uViewProj;

uniform float uTime;
uniform float uTileSize;
uniform float uSeaLevel;
uniform float uMaxHeight;
uniform float uCloudBaseY;
uniform float uCloudTopY;
uniform vec3 uSunDir;

uniform vec3 uJetPos;
uniform float uJetAgl;
uniform vec3 uJetForward;
uniform vec4 uScorches[10];
uniform vec4 uExplosions[6];

float bayer4(ivec2 p) {
  int x = p.x & 3;
  int y = p.y & 3;
  int idx = y * 4 + x;
  float m = 0.0;
  if (idx == 0) m = 0.0;
  else if (idx == 1) m = 8.0;
  else if (idx == 2) m = 2.0;
  else if (idx == 3) m = 10.0;
  else if (idx == 4) m = 12.0;
  else if (idx == 5) m = 4.0;
  else if (idx == 6) m = 14.0;
  else if (idx == 7) m = 6.0;
  else if (idx == 8) m = 3.0;
  else if (idx == 9) m = 11.0;
  else if (idx == 10) m = 1.0;
  else if (idx == 11) m = 9.0;
  else if (idx == 12) m = 15.0;
  else if (idx == 13) m = 7.0;
  else if (idx == 14) m = 13.0;
  else m = 5.0;
  return (m / 16.0) - 0.5;
}

float decodeHeight(vec4 tex) {
  return (tex.r * 255.0 * 256.0 + tex.g * 255.0) / 65535.0 * uMaxHeight;
}

vec4 sampleTerrain(vec2 xz) {
  return texture(uTerrainTex, xz / uTileSize);
}

vec3 terrainNormal(vec2 xz) {
  float eps = uTileSize / 512.0;
  float hL = decodeHeight(sampleTerrain(xz - vec2(eps, 0.0)));
  float hR = decodeHeight(sampleTerrain(xz + vec2(eps, 0.0)));
  float hD = decodeHeight(sampleTerrain(xz - vec2(0.0, eps)));
  float hU = decodeHeight(sampleTerrain(xz + vec2(0.0, eps)));
  return normalize(vec3(hL - hR, 2.0 * eps, hD - hU));
}

float hash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

// Stage-aware sky rendering
vec3 computeSky(vec3 rd, float bayer) {
  float sunDot = dot(rd, uSunDir);
  float sunAlign = clamp(dot(normalize(vec2(rd.x, rd.z) + 1e-4), normalize(vec2(uSunDir.x, uSunDir.z))), -1.0, 1.0);
  float warmSide = sunAlign * 0.5 + 0.5;

  if (uStageMode == 1) {
    // SPACE ORBITAL STAGE: Starfield + glowing Earth atmosphere arc below!
    vec3 spCol = vec3(0.035, 0.042, 0.095);
    // Crisp starfield projected onto sky dome
    vec2 starCell = floor(vec2(atan(rd.z, rd.x) * 60.0, rd.y * 120.0));
    float st = hash21(starCell);
    if (st > 0.986 && rd.y > -0.15) {
      spCol = st > 0.995 ? vec3(0.95, 0.96, 1.0) : vec3(0.55, 0.72, 0.92);
    }
    // Curved glowing Earth horizon arc below rd.y < -0.05
    float earthLimb = -0.10 - 0.06 * (rd.x * rd.x + rd.z * rd.z * 0.25);
    float dEarth = rd.y - earthLimb;
    if (dEarth < 0.0) {
      float depth = clamp(-dEarth * 4.5 + bayer * 0.18, 0.0, 1.0);
      vec3 cAtmos = vec3(0.32, 0.80, 0.96);
      vec3 cOcean = vec3(0.08, 0.22, 0.48);
      vec3 cDeep  = vec3(0.04, 0.10, 0.26);
      if (depth < 0.18) spCol = cAtmos;
      else if (depth < 0.55) spCol = cOcean;
      else spCol = cDeep;
      // Cloud swirls over Earth surface
      float sw = sin(rd.x * 16.0 + uTime * 0.05) * cos(rd.z * 14.0);
      if (depth > 0.12 && sw + bayer * 0.35 > 0.48) spCol = vec3(0.84, 0.90, 0.96);
    } else if (dEarth + bayer * 0.03 < 0.055) {
      spCol = vec3(0.24, 0.62, 0.88);
    }
    if (sunDot > 0.9965) spCol = vec3(1.0, 0.96, 0.86);
    else if (sunDot + bayer * 0.01 > 0.98) spCol = vec3(0.95, 0.72, 0.45);
    return spCol;
  }

  if (uStageMode == 2) {
    // MACROSS CITY: Magenta-purple twilight skyline
    vec3 cZenith = vec3(0.11, 0.08, 0.22);
    vec3 cUpper  = vec3(0.26, 0.13, 0.34);
    vec3 cMid    = vec3(0.54, 0.19, 0.42);
    vec3 cGlow   = vec3(0.88, 0.34, 0.48);
    float elev = clamp(rd.y, 0.0, 1.0);
    float bandF = pow(elev, 0.55) * 3.0 + bayer * 0.92;
    int idx = int(clamp(floor(bandF), 0.0, 3.0));
    vec3 sky = cGlow;
    if (idx == 1) sky = cMid;
    else if (idx == 2) sky = cUpper;
    else if (idx >= 3) sky = cZenith;
    if (sunDot > 0.997) sky = vec3(1.0, 0.88, 0.76);
    return sky;
  }

  if (uStageMode == 3) {
    // RED CANYON FORTRESS: Amber-rust desert sunset & high cirrus dust streaks
    vec3 cZenith = vec3(0.20, 0.12, 0.20);
    vec3 cUpper  = vec3(0.46, 0.22, 0.22);
    vec3 cMid    = vec3(0.78, 0.41, 0.25);
    vec3 cGold   = vec3(0.98, 0.72, 0.38);
    float elev = clamp(rd.y, 0.0, 1.0);
    float bandF = pow(elev, 0.50) * 3.0 + bayer * 0.92;
    int idx = int(clamp(floor(bandF), 0.0, 3.0));
    vec3 sky = mix(cMid, cGold, warmSide * 0.85);
    if (idx == 1) sky = cMid;
    else if (idx == 2) sky = cUpper;
    else if (idx >= 3) sky = cZenith;
    if (sunDot > 0.9968) sky = vec3(1.0, 0.95, 0.78);
    else if (sunDot + bayer * 0.01 > 0.978) sky = cGold;
    return sky;
  }

  if (uStageMode == 4) {
    // POLAR GLACIER: Deep arctic indigo sky + shimmering emerald aurora ribbons
    vec3 cZenith = vec3(0.06, 0.09, 0.20);
    vec3 cUpper  = vec3(0.11, 0.20, 0.36);
    vec3 cMid    = vec3(0.20, 0.38, 0.54);
    vec3 cHoriz  = vec3(0.46, 0.74, 0.84);
    float elev = clamp(rd.y, 0.0, 1.0);
    float bandF = pow(elev, 0.52) * 3.0 + bayer * 0.92;
    int idx = int(clamp(floor(bandF), 0.0, 3.0));
    vec3 sky = cHoriz;
    if (idx == 1) sky = cMid;
    else if (idx == 2) sky = cUpper;
    else if (idx >= 3) sky = cZenith;
    if (rd.y > 0.10) {
      vec2 ap = rd.xz / (rd.y + 0.35);
      float ribbon = sin(ap.x * 2.2 + sin(ap.y * 1.5 + uTime * 0.22) * 1.35) * 0.5 + 0.5;
      float ribbon2 = cos(ap.y * 1.8 - ap.x * 0.9 - uTime * 0.16) * 0.5 + 0.5;
      float aurEnv = smoothstep(0.10, 0.28, rd.y) * smoothstep(0.76, 0.34, rd.y);
      float aur = ribbon * ribbon2 * aurEnv;
      if (aur + bayer * 0.24 > 0.42) {
        sky = mix(sky, vec3(0.30, 0.94, 0.72), 0.70 * aurEnv);
      }
    }
    if (sunDot > 0.9965) sky = vec3(0.95, 0.98, 1.0);
    return sky;
  }

  // SOUTH ATARIA SEA: Pacific sunset sky
  vec3 cZenith = vec3(0.157, 0.137, 0.259);
  vec3 cUpper  = vec3(0.302, 0.235, 0.361);
  vec3 cMid    = vec3(0.549, 0.345, 0.388);
  vec3 cPeach  = vec3(0.851, 0.545, 0.424);
  vec3 cGold   = vec3(0.961, 0.749, 0.471);
  vec3 cLilac  = vec3(0.549, 0.455, 0.620);

  vec3 c0 = mix(cLilac, cGold, smoothstep(0.15, 0.92, warmSide));
  vec3 c1 = mix(vec3(0.45, 0.36, 0.53), cPeach, smoothstep(0.18, 0.88, warmSide));
  vec3 c2 = mix(cUpper, cMid, smoothstep(0.25, 0.85, warmSide));

  float elev = clamp(rd.y, 0.0, 1.0);
  float bandF = pow(elev, 0.52) * 4.0 + bayer * 0.92;
  int idx = int(clamp(floor(bandF), 0.0, 4.0));
  vec3 sky = c0;
  if (idx == 1) sky = c1;
  else if (idx == 2) sky = c2;
  else if (idx == 3) sky = cUpper;
  else if (idx >= 4) sky = cZenith;

  if (rd.y > 0.08) {
    vec2 sp = rd.xz / (rd.y + 0.18);
    float w1 = sin(sp.x * 2.1 + sp.y * 0.7 + uTime * 0.01) * cos(sp.y * 3.4 - sp.x * 0.8);
    float cirrus = w1 * 0.5 + 0.5;
    float fade = smoothstep(0.08, 0.24, rd.y) * smoothstep(0.85, 0.32, rd.y);
    if (cirrus * fade + bayer * 0.24 > 0.64) {
      sky = mix(c2, cPeach, warmSide * 0.85);
    }
  }

  if (sunDot > 0.9972) sky = vec3(1.0, 0.949, 0.800);
  else if (sunDot > 0.9942) sky = vec3(1.0, 0.678, 0.298);
  else if (sunDot + bayer * 0.008 > 0.975) sky = cGold;
  return sky;
}

vec3 computeHorizonHaze(vec3 rd, float bayer) {
  if (uStageMode == 2) {
    return bayer > 0.0 ? vec3(0.68, 0.24, 0.45) : vec3(0.42, 0.16, 0.36);
  }
  if (uStageMode == 3) {
    return bayer > 0.0 ? vec3(0.90, 0.58, 0.35) : vec3(0.68, 0.38, 0.28);
  }
  if (uStageMode == 4) {
    return bayer > 0.0 ? vec3(0.46, 0.74, 0.84) : vec3(0.24, 0.42, 0.62);
  }
  float sunAlign = clamp(dot(normalize(vec2(rd.x, rd.z) + 1e-4), normalize(vec2(uSunDir.x, uSunDir.z))), -1.0, 1.0);
  float warmSide = sunAlign * 0.5 + 0.5;
  vec3 cGold = vec3(0.961, 0.749, 0.471);
  vec3 cPeach = vec3(0.851, 0.545, 0.424);
  vec3 cLilac = vec3(0.549, 0.455, 0.620);
  float w = warmSide + bayer * 0.18;
  if (w > 0.66) return cGold;
  if (w > 0.36) return cPeach;
  return cLilac;
}

bool traceCloudSlab(vec3 ro, vec3 rd, float maxDist, float bayer, out vec3 cloudCol, out float cloudT) {
  cloudCol = vec3(0.0);
  cloudT = 1e9;
  if ((uStageMode != 0 && uStageMode != 3 && uStageMode != 4) || abs(rd.y) < 0.004) return false;

  float t0 = (uCloudBaseY - ro.y) / rd.y;
  float t1 = (uCloudTopY - ro.y) / rd.y;
  float tMin = max(0.0, min(t0, t1));
  float tMax = min(maxDist, max(t0, t1));
  if (tMax <= tMin) return false;

  vec2 drift = vec2(uTime * 2.5, uTime * 1.1);
  for (int i = 0; i < 4; i++) {
    float f = (float(i) + 0.5) / 4.0;
    float t = mix(tMin, tMax, f);
    if (t > 1300.0) break;
    vec3 p = ro + rd * t;
    vec2 uv = (p.xz + drift) / (uTileSize * 0.75);
    vec2 cTex = texture(uCloudTex, uv).rg;
    float hNorm = (p.y - uCloudBaseY) / (uCloudTopY - uCloudBaseY);
    float dome = 1.0 - abs(hNorm * 2.0 - 1.0);
    float puff = cTex.r * (0.45 + 0.75 * dome);

    if (puff + bayer * 0.18 > 0.36) {
      cloudT = t;
      vec3 cLit = uStageMode == 4 ? vec3(0.86, 0.96, 1.0) : (uStageMode == 3 ? vec3(0.98, 0.80, 0.56) : vec3(0.969, 0.796, 0.659));
      vec3 cMid = uStageMode == 4 ? vec3(0.54, 0.72, 0.86) : (uStageMode == 3 ? vec3(0.82, 0.52, 0.38) : vec3(0.788, 0.533, 0.510));
      vec3 cShadow = uStageMode == 4 ? vec3(0.28, 0.38, 0.58) : vec3(0.431, 0.337, 0.471);
      float shade = hNorm * 0.78 + (1.0 - cTex.g) * 0.32 + bayer * 0.16;
      if (shade > 0.68) cloudCol = cLit;
      else if (shade > 0.38) cloudCol = cMid;
      else cloudCol = cShadow;
      float fog = smoothstep(420.0, 1400.0, t);
      if (fog + bayer * 0.16 > 0.55) cloudCol = computeHorizonHaze(rd, bayer);
      return true;
    }
  }
  return false;
}

void main() {
  vec2 ndc = vUV * 2.0 - 1.0;
  vec3 rd = normalize(
    uCamForward +
    ndc.x * uAspect * uTanHalfFovY * uCamRight +
    ndc.y * uTanHalfFovY * uCamUp
  );
  float bayer = bayer4(ivec2(gl_FragCoord.xy));

  if (uStageMode == 1) {
    // Space stage: pure starfield + Earth horizon (3D asteroids & fortress drawn in mesh pass!)
    outColor = vec4(computeSky(rd, bayer), 1.0);
    gl_FragDepth = 0.99995;
    return;
  }

  const float MAX_DIST = 1520.0;
  float hitDist = MAX_DIST;
  vec3 hitPos = uCamPos + rd * MAX_DIST;
  bool hitTerrain = false;

  float tStart = 2.0;
  if (uCamPos.y > uMaxHeight + 2.0) {
    if (rd.y < -0.002) {
      tStart = max(2.0, (uMaxHeight + 1.0 - uCamPos.y) / rd.y);
    } else {
      tStart = MAX_DIST + 1.0;
    }
  }

  if (tStart < MAX_DIST) {
    float t = tStart;
    float prevT = t;
    for (int i = 0; i < 60; i++) {
      vec3 p = uCamPos + rd * t;
      vec4 tex = sampleTerrain(p.xz);
      float h = decodeHeight(tex);
      float surfY = max(h, uSeaLevel);
      if (p.y <= surfY) {
        float lo = prevT;
        float hi = t;
        for (int r = 0; r < 5; r++) {
          float mid = 0.5 * (lo + hi);
          vec3 mp = uCamPos + rd * mid;
          float mh = max(decodeHeight(sampleTerrain(mp.xz)), uSeaLevel);
          if (mp.y <= mh) hi = mid;
          else lo = mid;
        }
        hitDist = hi;
        hitPos = uCamPos + rd * hitDist;
        hitTerrain = true;
        break;
      }
      prevT = t;
      float clearance = p.y - surfY;
      float stepLen = max(2.0, max(clearance * 0.42, t * 0.028));
      t += stepLen;
      if (t >= MAX_DIST || (p.y > uMaxHeight + 5.0 && rd.y >= 0.0)) break;
    }
  }

  vec3 cloudCol;
  float cloudDist;
  bool hitCloud = traceCloudSlab(uCamPos, rd, hitTerrain ? hitDist : MAX_DIST, bayer, cloudCol, cloudDist);
  if (hitCloud && cloudDist < hitDist) {
    outColor = vec4(cloudCol, 1.0);
    vec4 clipPos = uViewProj * vec4(uCamPos + rd * cloudDist, 1.0);
    gl_FragDepth = clamp((clipPos.z / clipPos.w) * 0.5 + 0.5, 0.0, 0.9999);
    return;
  }

  if (!hitTerrain) {
    outColor = vec4(computeSky(rd, bayer), 1.0);
    gl_FragDepth = 0.99995;
    return;
  }

  vec4 tex = sampleTerrain(hitPos.xz);
  float h = decodeHeight(tex);
  float bakedSun = tex.b;
  vec3 col;

  if (uStageMode == 2) {
    // MACROSS CITY: Neon perspective street grid + glowing skyscraper windows
    if (h <= uSeaLevel + 0.5) {
      vec2 grid = abs(fract(hitPos.xz / 32.0) - 0.5);
      bool neonLine = grid.x < 0.05 || grid.y < 0.05;
      bool centerLine = abs(fract(hitPos.xz.x / 128.0) - 0.5) < 0.02 || abs(fract(hitPos.xz.y / 128.0) - 0.5) < 0.02;
      col = centerLine ? vec3(0.24, 0.85, 0.95) : (neonLine ? vec3(0.68, 0.22, 0.62) : vec3(0.08, 0.06, 0.14));
    } else {
      vec3 norm = terrainNormal(hitPos.xz);
      float ndl = clamp(dot(norm, uSunDir), 0.0, 1.0);
      vec3 wallBase = ndl * bakedSun > 0.25 ? vec3(0.28, 0.22, 0.38) : vec3(0.14, 0.11, 0.22);
      // Glowing pixel skyscraper windows on vertical walls
      float winY = fract(hitPos.y * 0.35);
      float winX = fract((hitPos.x + hitPos.z) * 0.18);
      float winRnd = hash21(floor(vec2(hitPos.x + hitPos.z, hitPos.y * 2.0) * 0.35));
      if (norm.y < 0.8 && winY > 0.35 && winX > 0.35 && winRnd > 0.42) {
        wallBase = winRnd > 0.78 ? vec3(0.40, 0.92, 0.98) : (winRnd > 0.58 ? vec3(1.0, 0.76, 0.35) : vec3(0.92, 0.42, 0.68));
      } else if (norm.y > 0.85) {
        wallBase = vec3(0.22, 0.18, 0.32);
      }
      col = wallBase;
    }
  } else if (uStageMode == 3) {
    // RED CANYON FORTRESS: High-contrast sand dunes, riverbed tracks & sandstone rock strata for crisp speed cues!
    vec3 norm = terrainNormal(hitPos.xz);
    float alt = h - uSeaLevel;
    float strata = fract(h * 0.22 + tex.a * 0.18);
    vec3 cSandLight = vec3(0.91, 0.65, 0.39);
    vec3 cSandDark  = vec3(0.70, 0.43, 0.25);
    vec3 cRiverBed  = vec3(0.54, 0.31, 0.22);
    vec3 cTerracotta = vec3(0.76, 0.34, 0.23);
    vec3 cOchre = vec3(0.92, 0.54, 0.28);
    vec3 cCap = vec3(0.58, 0.30, 0.27);
    vec3 cShadow = vec3(0.28, 0.15, 0.23);

    vec3 albedo;
    if (alt < 12.0 && norm.y > 0.78) {
      float duneNoise = texture(uCloudTex, hitPos.xz * 0.0045).r;
      float ripple = sin(hitPos.z * 0.14 + sin(hitPos.x * 0.045) * 3.4 + duneNoise * 4.0) * 0.5 + 0.5;
      float pebble = hash21(floor(hitPos.xz * 0.42));
      if (alt < 5.5 && duneNoise + ripple * 0.25 > 0.74) {
        albedo = cRiverBed;
      } else {
        albedo = (ripple * 0.65 + duneNoise * 0.35 + pebble * 0.25 + bayer * 0.18) > 0.68 ? cSandLight : cSandDark;
      }
    } else if (norm.y > 0.86 && alt > 42.0) {
      float capNoise = hash21(floor(hitPos.xz * 0.25));
      albedo = capNoise > 0.55 ? cCap * 1.12 : cCap;
    } else {
      float ribBand = sin((hitPos.x + hitPos.z) * 0.12) * 0.12;
      float sVal = strata + ribBand;
      if (sVal > 0.72) albedo = cSandLight;
      else if (sVal > 0.40) albedo = cOchre;
      else albedo = cTerracotta;
    }

    float lum = clamp(dot(norm, uSunDir), 0.0, 1.0) * bakedSun + bayer * 0.14;
    if (lum > 0.34) col = albedo * vec3(1.15, 1.0, 0.84);
    else if (lum > 0.12) col = mix(albedo * 0.80, cShadow, 0.22);
    else col = mix(albedo * 0.52, cShadow, 0.50);
  } else if (uStageMode == 4) {
    // POLAR GLACIER FORTRESS: Dark icy arctic sea with ice floes + jagged cyan/snow glacier peaks
    vec3 cShadowIce = vec3(0.14, 0.18, 0.32);
    if (h < uSeaLevel) {
      float depth = uSeaLevel - h;
      float floe = texture(uCloudTex, hitPos.xz * 0.008).r;
      if (depth < 2.2 || floe + bayer * 0.18 > 0.62) {
        col = vec3(0.76, 0.90, 0.96); // Floating pack ice shelf
      } else {
        col = depth < 6.0 ? vec3(0.14, 0.42, 0.56) : vec3(0.06, 0.16, 0.30);
      }
      if (bakedSun + bayer * 0.15 < 0.42) col = mix(col, cShadowIce, 0.52);
    } else {
      vec3 norm = terrainNormal(hitPos.xz);
      float alt = h - uSeaLevel;
      vec3 cSnow = vec3(0.92, 0.97, 1.0);
      vec3 cGlacier = vec3(0.36, 0.76, 0.86);
      vec3 cSlate = vec3(0.24, 0.34, 0.48);
      vec3 albedo;
      if (norm.y > 0.76 || alt > 26.0) albedo = cSnow;
      else if (alt > 8.0) albedo = cGlacier;
      else albedo = cSlate;

      float lum = clamp(dot(norm, uSunDir), 0.0, 1.0) * bakedSun + bayer * 0.14;
      if (lum > 0.36) col = albedo * vec3(1.06, 1.08, 1.12);
      else if (lum > 0.15) col = mix(albedo * 0.78, cShadowIce, 0.24);
      else col = mix(albedo * 0.48, cShadowIce, 0.58);
    }
  } else {
    // SOUTH ATARIA SEA: Sunset Pacific Ocean, coral reefs & volcanic islands
    vec3 cShadowViolet = vec3(0.176, 0.141, 0.231);
    if (h < uSeaLevel) {
      float depth = uSeaLevel - h;
      vec3 wShallow = vec3(0.28, 0.68, 0.64);
      vec3 wMid     = vec3(0.14, 0.36, 0.46);
      vec3 wDeep    = vec3(0.09, 0.19, 0.34);

      float dNorm = clamp(depth / 12.0 + bayer * 0.12, 0.0, 1.0);
      if (dNorm < 0.25) col = wShallow;
      else if (dNorm < 0.58) col = wMid;
      else col = wDeep;

      if (bakedSun + bayer * 0.15 < 0.45) col = mix(col, cShadowViolet, 0.48);

      float rippleA = texture(uCloudTex, hitPos.xz * 0.012 + vec2(uTime * 0.03, uTime * 0.015)).a;
      float rippleB = texture(uCloudTex, hitPos.xz * 0.025 - vec2(uTime * 0.02, uTime * 0.04)).a;
      vec3 wNorm = normalize(vec3((rippleA - 0.5) * 0.26, 1.0, (rippleB - 0.5) * 0.26));

      float fresnel = pow(1.0 - clamp(-rd.y, 0.0, 1.0), 3.0);
      if (fresnel + bayer * 0.22 > 0.46) {
        vec3 refl = reflect(rd, wNorm);
        col = mix(col, computeSky(vec3(refl.x, max(0.03, refl.y), refl.z), bayer), 0.72);
      }
      vec3 reflDir = reflect(rd, wNorm);
      float spec = pow(max(dot(reflDir, uSunDir), 0.0), 38.0);
      if (bakedSun > 0.35 && spec + bayer * 0.18 > 0.42) {
        col = spec > 0.72 ? vec3(1.0, 0.949, 0.800) : vec3(1.0, 0.72, 0.38);
      }
      float shoreDist = depth - (rippleA - 0.5) * 0.8 + sin(uTime * 2.2 + hitPos.x * 0.12) * 0.28;
      if (shoreDist < 1.35 && shoreDist + bayer * 0.45 < 1.05) {
        col = vec3(0.922, 0.882, 0.847);
      }
    } else {
      vec3 norm = terrainNormal(hitPos.xz);
      float alt = h - uSeaLevel;
      vec3 cSand = vec3(0.84, 0.71, 0.52);
      vec3 cJungle = vec3(0.24, 0.46, 0.30);
      vec3 cLush = vec3(0.45, 0.58, 0.32);
      vec3 cRock = vec3(0.46, 0.38, 0.48);
      float nNoise = hash21(floor(hitPos.xz * 0.45));
      vec3 albedo;
      if (alt < 2.2 && norm.y > 0.84) albedo = cSand;
      else if (norm.y < 0.72 || alt > 24.0) albedo = cRock;
      else albedo = nNoise > 0.45 ? cJungle : cLush;

      float lum = clamp(dot(norm, uSunDir), 0.0, 1.0) * bakedSun + bayer * 0.14;
      if (lum > 0.35) col = albedo * vec3(1.12, 0.98, 0.84);
      else if (lum > 0.14) col = mix(albedo * 0.78, cShadowViolet, 0.22);
      else col = mix(albedo * 0.45, cShadowViolet, 0.58);
    }
  }

  // Scorch marks & water foam rings
  for (int i = 0; i < 10; i++) {
    vec4 sc = uScorches[i];
    if (sc.z < 0.0) continue;
    float d = length(hitPos.xz - sc.xy);
    if (sc.w > 0.5) {
      float ringR = 3.0 + sc.z * 9.0;
      if (abs(d - ringR) < 2.2 && sc.z < 6.0 && (1.0 - sc.z / 6.0) + bayer * 0.3 > 0.25) {
        col = vec3(0.92, 0.88, 0.85);
      }
    } else if (d < 8.0 && (1.0 - smoothstep(3.5, 8.0, d)) + bayer * 0.25 > 0.35) {
      col = mix(col, vec3(0.10, 0.08, 0.11), 0.85);
    }
  }

  float fogT = smoothstep(380.0, 1450.0, hitDist);
  if (fogT + bayer * 0.18 > 0.52) {
    col = mix(col, computeHorizonHaze(rd, bayer), clamp(fogT * 1.15, 0.0, 1.0));
  }

  outColor = vec4(clamp(col, 0.0, 1.0), 1.0);
  vec4 clipPos = uViewProj * vec4(hitPos, 1.0);
  gl_FragDepth = clamp((clipPos.z / clipPos.w) * 0.5 + 0.5, 0.0, 0.9999);
}
`;

const MESH_VS = `#version 300 es
precision highp float;

layout(location = 0) in vec3 aPos;
layout(location = 1) in vec3 aNormal;
layout(location = 2) in vec3 aColor;
layout(location = 3) in float aEmissive;

uniform mat4 uViewProj;
uniform vec3 uObjPos;
uniform vec3 uObjRight;
uniform vec3 uObjUp;
uniform vec3 uObjForward;
uniform vec3 uObjScale;

out vec3 vNormal;
out vec3 vColor;
out float vEmissive;

void main() {
  vec3 sp = aPos * uObjScale;
  vec3 worldPos = uObjPos + uObjRight * sp.x + uObjUp * sp.y + uObjForward * sp.z;
  vNormal = normalize(uObjRight * aNormal.x + uObjUp * aNormal.y + uObjForward * aNormal.z);
  vColor = aColor;
  vEmissive = aEmissive;
  gl_Position = uViewProj * vec4(worldPos, 1.0);
}
`;

const MESH_FS = `#version 300 es
precision highp float;

in vec3 vNormal;
in vec3 vColor;
in float vEmissive;

uniform vec3 uSunDir;
uniform float uTime;
uniform float uHitFlash;

layout(location = 0) out vec4 outColor;
layout(location = 1) out vec4 outMask;

void main() {
  vec3 col = vColor;
  if (vEmissive < 0.5) {
    float ndl = dot(normalize(vNormal), uSunDir);
    if (ndl > 0.25) col = vColor * vec3(1.16, 1.04, 0.92);
    else if (ndl > -0.18) col = vColor * 0.82;
    else col = mix(vColor * 0.52, vec3(0.20, 0.16, 0.28), 0.35);
  } else {
    float flick = 0.92 + 0.08 * sin(uTime * 48.0 + gl_FragCoord.y);
    col = vColor * flick;
  }
  col = mix(col, vec3(1.0, 0.95, 0.85), clamp(uHitFlash, 0.0, 1.0));
  outColor = vec4(clamp(col, 0.0, 1.0), 1.0);
  outMask = vec4(1.0, 0.0, 0.0, 1.0);
}
`;

const PARTICLE_VS = `#version 300 es
precision highp float;
layout(location = 0) in vec2 aQuad;
layout(location = 1) in vec3 aWorldPos;
layout(location = 2) in float aSize;
layout(location = 3) in vec4 aColor;
uniform mat4 uViewProj;
uniform vec3 uCamRight;
uniform vec3 uCamUp;
out vec2 vQuad;
out vec4 vColor;
void main() {
  vec3 worldPos = aWorldPos + (uCamRight * aQuad.x + uCamUp * aQuad.y) * aSize;
  vQuad = aQuad;
  vColor = aColor;
  gl_Position = uViewProj * vec4(worldPos, 1.0);
}
`;

const PARTICLE_FS = `#version 300 es
precision highp float;
in vec2 vQuad;
in vec4 vColor;
layout(location = 0) out vec4 outColor;
void main() {
  if (length(vQuad) > 0.5) discard;
  outColor = vec4(vColor.rgb, 1.0);
}
`;

const TRAIL_VS = `#version 300 es
precision highp float;
layout(location = 0) in vec3 aPos;
layout(location = 1) in vec3 aColor;
uniform mat4 uViewProj;
out vec3 vColor;
void main() {
  vColor = aColor;
  gl_Position = uViewProj * vec4(aPos, 1.0);
}
`;

const TRAIL_FS = `#version 300 es
precision highp float;
in vec3 vColor;
layout(location = 0) out vec4 outColor;
void main() {
  outColor = vec4(vColor, 1.0);
}
`;

const COMPOSITE_FS = `#version 300 es
precision highp float;
in vec2 vUV;
out vec4 outColor;
uniform sampler2D uColorTex;
uniform sampler2D uMaskTex;
uniform vec2 uTexelSize;
void main() {
  vec3 col = texture(uColorTex, vUV).rgb;
  float mask = texture(uMaskTex, vUV).r;
  if (mask < 0.5) {
    float n1 = texture(uMaskTex, vUV + vec2(uTexelSize.x, 0.0)).r;
    float n2 = texture(uMaskTex, vUV - vec2(uTexelSize.x, 0.0)).r;
    float n3 = texture(uMaskTex, vUV + vec2(0.0, uTexelSize.y)).r;
    float n4 = texture(uMaskTex, vUV - vec2(0.0, uTexelSize.y)).r;
    if (max(max(n1, n2), max(n3, n4)) > 0.5) {
      col = vec3(0.078, 0.067, 0.110);
    }
  }
  outColor = vec4(col, 1.0);
}
`;

function compileShader(gl: WebGL2RenderingContext, type: number, src: string): WebGLShader {
  const sh = gl.createShader(type)!;
  gl.shaderSource(sh, src);
  gl.compileShader(sh);
  if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
    throw new Error(`Shader compile error: ${gl.getShaderInfoLog(sh)}`);
  }
  return sh;
}

function linkProgram(gl: WebGL2RenderingContext, vsSrc: string, fsSrc: string): WebGLProgram {
  const vs = compileShader(gl, gl.VERTEX_SHADER, vsSrc);
  const fs = compileShader(gl, gl.FRAGMENT_SHADER, fsSrc);
  const prog = gl.createProgram()!;
  gl.attachShader(prog, vs);
  gl.attachShader(prog, fs);
  gl.linkProgram(prog);
  gl.deleteShader(vs);
  gl.deleteShader(fs);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
    throw new Error(`Program link error: ${gl.getProgramInfoLog(prog)}`);
  }
  return prog;
}

interface GLMeshHandle {
  vao: WebGLVertexArrayObject;
  vertexCount: number;
}

function uploadMesh(gl: WebGL2RenderingContext, data: MeshGeometryData): GLMeshHandle {
  const vao = gl.createVertexArray()!;
  gl.bindVertexArray(vao);
  const bindAttr = (loc: number, arr: Float32Array, size: number) => {
    const buf = gl.createBuffer()!;
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, arr, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, size, gl.FLOAT, false, 0, 0);
  };
  bindAttr(0, data.positions, 3);
  bindAttr(1, data.normals, 3);
  bindAttr(2, data.colors, 3);
  bindAttr(3, data.emissive, 1);
  gl.bindVertexArray(null);
  return { vao, vertexCount: data.vertexCount };
}

function buildAsteroidMesh(): MeshGeometryData {
  const pos: number[] = [];
  const norm: number[] = [];
  const col: number[] = [];
  const emi: number[] = [];
  // Octahedral low-poly asteroid rock
  const pts = [
    [0, 5.5, 0], [5.2, 0.5, 0], [0, -0.5, 5.4], [-5.0, 0.2, 0], [0, 0.4, -5.0], [0, -5.2, 0],
  ];
  const faces = [
    [0, 2, 1], [0, 1, 4], [0, 4, 3], [0, 3, 2],
    [5, 1, 2], [5, 4, 1], [5, 3, 4], [5, 2, 3],
  ];
  for (const [ia, ib, ic] of faces) {
    const a = pts[ia], b = pts[ib], c = pts[ic];
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
    const vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const len = Math.hypot(nx, ny, nz) || 1;
    for (const p of [a, b, c]) {
      pos.push(p[0], p[1], p[2]);
      norm.push(nx / len, ny / len, nz / len);
      col.push(0.46, 0.43, 0.52);
      emi.push(0);
    }
  }
  return {
    positions: new Float32Array(pos),
    normals: new Float32Array(norm),
    colors: new Float32Array(col),
    emissive: new Float32Array(emi),
    vertexCount: pos.length / 3,
  };
}

export class WorldRenderer {
  private gl: WebGL2RenderingContext;
  public readonly isSoftwareRenderer: boolean;
  private width = 604;
  private height = 340;

  private worldProg: WebGLProgram;
  private meshProg: WebGLProgram;
  private particleProg: WebGLProgram;
  private trailProg: WebGLProgram;
  private compositeProg: WebGLProgram;
  private emptyVao: WebGLVertexArrayObject;

  private currentStageId: StageId = 'ataria';
  private currentValkyrieId: ValkyrieId | null = null;
  private valkMeshes!: Record<keyof ReturnType<typeof buildValkyrieParts>, GLMeshHandle>;

  private missileMesh: GLMeshHandle;
  private asteroidMesh: GLMeshHandle;
  private enemyMeshes: Record<EnemyKind | 'sdf1', GLMeshHandle>;

  private particleVao: WebGLVertexArrayObject;
  private particleInstanceBuf: WebGLBuffer;
  private particleInstanceData = new Float32Array(1200 * 8);

  private trailVao: WebGLVertexArrayObject;
  private trailBuf: WebGLBuffer;
  private trailHistory: Array<{ l: Vec3; r: Vec3 }> = [];
  private trailVerts = new Float32Array(160 * 2 * 6);

  private terrainTex: WebGLTexture | null = null;
  private cloudTex: WebGLTexture | null = null;

  private fbo: WebGLFramebuffer;
  private colorTex: WebGLTexture;
  private maskTex: WebGLTexture;
  private depthRb: WebGLRenderbuffer;

  private spaceAsteroids: Array<{ pos: Vec3; scale: number; spin: number }> = [];

  constructor(canvas: HTMLCanvasElement) {
    const gl = canvas.getContext('webgl2', {
      alpha: false,
      antialias: false,
      depth: true,
      powerPreference: 'high-performance',
      preserveDrawingBuffer: false,
    });
    if (!gl) throw new Error('WebGL2 is required for Patrol.');
    this.gl = gl;

    const dbg = gl.getExtension('WEBGL_debug_renderer_info');
    const rendererStr = dbg ? String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) || '') : '';
    this.isSoftwareRenderer = /SwiftShader|llvmpipe|Software|Mesa/i.test(rendererStr);

    this.worldProg = linkProgram(gl, FULLSCREEN_VS, WORLD_RAYMARCH_FS);
    this.meshProg = linkProgram(gl, MESH_VS, MESH_FS);
    this.particleProg = linkProgram(gl, PARTICLE_VS, PARTICLE_FS);
    this.trailProg = linkProgram(gl, TRAIL_VS, TRAIL_FS);
    this.compositeProg = linkProgram(gl, FULLSCREEN_VS, COMPOSITE_FS);

    this.emptyVao = gl.createVertexArray()!;
    this.setValkyrieModel('vf1s');
    this.missileMesh = uploadMesh(gl, buildMissileMesh());
    this.asteroidMesh = uploadMesh(gl, buildAsteroidMesh());

    const zMeshes = buildZentradiMeshes();
    this.enemyMeshes = {
      regult: uploadMesh(gl, zMeshes.regult),
      glaug: uploadMesh(gl, zMeshes.glaug),
      queadluun: uploadMesh(gl, zMeshes.queadluun),
      artillery: uploadMesh(gl, zMeshes.artillery),
      cruiser: uploadMesh(gl, zMeshes.cruiser),
      nosjad: uploadMesh(gl, zMeshes.nosjad),
      dreadnought: uploadMesh(gl, zMeshes.dreadnought),
      sdf1: uploadMesh(gl, zMeshes.sdf1),
    };

    // Deterministic orbital asteroid belt
    for (let i = 0; i < 28; i++) {
      const ang = (i / 28) * Math.PI * 2;
      const rad = 220 + (i % 5) * 95;
      this.spaceAsteroids.push({
        pos: {
          x: 960 + Math.cos(ang) * rad,
          y: 75 + ((i * 29) % 85),
          z: 640 + Math.sin(ang) * rad,
        },
        scale: 1.3 + (i % 4) * 0.7,
        spin: (i % 7) * 0.4,
      });
    }

    this.particleVao = gl.createVertexArray()!;
    gl.bindVertexArray(this.particleVao);
    const quadBuf = gl.createBuffer()!;
    gl.bindBuffer(gl.ARRAY_BUFFER, quadBuf);
    gl.bufferData(
      gl.ARRAY_BUFFER,
      new Float32Array([-0.5, -0.5, 0.5, -0.5, 0.5, 0.5, -0.5, -0.5, 0.5, 0.5, -0.5, 0.5]),
      gl.STATIC_DRAW
    );
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);

    this.particleInstanceBuf = gl.createBuffer()!;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.particleInstanceBuf);
    gl.bufferData(gl.ARRAY_BUFFER, this.particleInstanceData.byteLength, gl.DYNAMIC_DRAW);
    const stride = 8 * 4;
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 3, gl.FLOAT, false, stride, 0);
    gl.vertexAttribDivisor(1, 1);
    gl.enableVertexAttribArray(2);
    gl.vertexAttribPointer(2, 1, gl.FLOAT, false, stride, 3 * 4);
    gl.vertexAttribDivisor(2, 1);
    gl.enableVertexAttribArray(3);
    gl.vertexAttribPointer(3, 4, gl.FLOAT, false, stride, 4 * 4);
    gl.vertexAttribDivisor(3, 1);
    gl.bindVertexArray(null);

    this.trailVao = gl.createVertexArray()!;
    gl.bindVertexArray(this.trailVao);
    this.trailBuf = gl.createBuffer()!;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.trailBuf);
    gl.bufferData(gl.ARRAY_BUFFER, this.trailVerts.byteLength, gl.DYNAMIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 6 * 4, 0);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 6 * 4, 3 * 4);
    gl.bindVertexArray(null);

    this.fbo = gl.createFramebuffer()!;
    this.colorTex = gl.createTexture()!;
    this.maskTex = gl.createTexture()!;
    this.depthRb = gl.createRenderbuffer()!;
    this.resize(this.width, this.height);
  }

  setValkyrieModel(id: ValkyrieId): void {
    if (this.currentValkyrieId === id) return;
    this.currentValkyrieId = id;
    const parts = buildValkyrieParts(id);
    this.valkMeshes = {
      torso: uploadMesh(this.gl, parts.torso),
      wings: uploadMesh(this.gl, parts.wings),
      tailPack: uploadMesh(this.gl, parts.tailPack),
      leftThigh: uploadMesh(this.gl, parts.leftThigh),
      rightThigh: uploadMesh(this.gl, parts.rightThigh),
      leftShin: uploadMesh(this.gl, parts.leftShin),
      rightShin: uploadMesh(this.gl, parts.rightShin),
      leftArm: uploadMesh(this.gl, parts.leftArm),
      rightArm: uploadMesh(this.gl, parts.rightArm),
      gunpod: uploadMesh(this.gl, parts.gunpod),
      battroidHead: uploadMesh(this.gl, parts.battroidHead),
      plume: uploadMesh(this.gl, parts.plume),
    };
  }

  clearTrails(): void {
    this.trailHistory = [];
  }

  uploadWorldTextures(world: GeneratedWorldTextures): void {
    this.currentStageId = world.stageId;
    const gl = this.gl;
    if (!this.terrainTex) this.terrainTex = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, this.terrainTex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, world.gridSize, world.gridSize, 0, gl.RGBA, gl.UNSIGNED_BYTE, world.terrainRGBA);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.REPEAT);

    if (!this.cloudTex) this.cloudTex = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, this.cloudTex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, world.cloudGridSize, world.cloudGridSize, 0, gl.RGBA, gl.UNSIGNED_BYTE, world.cloudRGBA);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.REPEAT);
  }

  resize(width: number, height: number): void {
    const w = Math.max(160, Math.round(width));
    const h = Math.max(120, Math.round(height));
    this.width = w;
    this.height = h;
    const gl = this.gl;
    gl.canvas.width = w;
    gl.canvas.height = h;

    for (const tex of [this.colorTex, this.maskTex]) {
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    }
    gl.bindRenderbuffer(gl.RENDERBUFFER, this.depthRb);
    gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, w, h);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.colorTex, 0);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT1, gl.TEXTURE_2D, this.maskTex, 0);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, this.depthRb);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }

  render(state: SurvivalState, particles: TrailParticle[]): void {
    if (!this.terrainTex || !this.cloudTex) return;
    if (this.currentValkyrieId !== state.valkyrie) {
      this.setValkyrieModel(state.valkyrie);
    }

    const sSpec = STAGE_SPECS[state.stage];
    const gl = this.gl;
    const w = this.width;
    const h = this.height;
    const aspect = w / h;

    let camPos = state.camera.pos;
    if (state.cameraShake > 0.005) {
      const mag = state.cameraShake * state.cameraShake * 0.9;
      camPos = {
        x: camPos.x + (Math.random() - 0.5) * mag,
        y: camPos.y + (Math.random() - 0.5) * mag,
        z: camPos.z + (Math.random() - 0.5) * mag,
      };
    }

    const proj = makePerspectiveMatrix(state.camera.fovDeg, aspect, 0.5, 2400);
    const view = makeViewMatrix(camPos, state.camera.right, state.camera.up, state.camera.forward);
    const viewProj = multiplyMat4(proj, view);
    const tanHalfFovY = Math.tan((state.camera.fovDeg * Math.PI) / 360);

    // Pass 1: Stage Raymarcher
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.fbo);
    gl.viewport(0, 0, w, h);
    gl.drawBuffers([gl.COLOR_ATTACHMENT0, gl.COLOR_ATTACHMENT1]);
    gl.clearColor(0, 0, 0, 1);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

    gl.drawBuffers([gl.COLOR_ATTACHMENT0, gl.NONE]);
    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.ALWAYS);
    gl.depthMask(true);

    gl.useProgram(this.worldProg);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.terrainTex);
    gl.uniform1i(gl.getUniformLocation(this.worldProg, 'uTerrainTex'), 0);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, this.cloudTex);
    gl.uniform1i(gl.getUniformLocation(this.worldProg, 'uCloudTex'), 1);

    const stageIdx =
      this.currentStageId === 'space'
        ? 1
        : this.currentStageId === 'city'
          ? 2
          : this.currentStageId === 'canyon'
            ? 3
            : this.currentStageId === 'glacier'
              ? 4
              : 0;
    gl.uniform1i(gl.getUniformLocation(this.worldProg, 'uStageMode'), stageIdx);
    gl.uniform3f(gl.getUniformLocation(this.worldProg, 'uCamPos'), camPos.x, camPos.y, camPos.z);
    gl.uniform3f(gl.getUniformLocation(this.worldProg, 'uCamForward'), state.camera.forward.x, state.camera.forward.y, state.camera.forward.z);
    gl.uniform3f(gl.getUniformLocation(this.worldProg, 'uCamRight'), state.camera.right.x, state.camera.right.y, state.camera.right.z);
    gl.uniform3f(gl.getUniformLocation(this.worldProg, 'uCamUp'), state.camera.up.x, state.camera.up.y, state.camera.up.z);
    gl.uniform1f(gl.getUniformLocation(this.worldProg, 'uTanHalfFovY'), tanHalfFovY);
    gl.uniform1f(gl.getUniformLocation(this.worldProg, 'uAspect'), aspect);
    gl.uniformMatrix4fv(gl.getUniformLocation(this.worldProg, 'uViewProj'), false, viewProj);

    gl.uniform1f(gl.getUniformLocation(this.worldProg, 'uTime'), state.time);
    gl.uniform1f(gl.getUniformLocation(this.worldProg, 'uTileSize'), sSpec.tileSize);
    gl.uniform1f(gl.getUniformLocation(this.worldProg, 'uSeaLevel'), sSpec.seaLevel);
    gl.uniform1f(gl.getUniformLocation(this.worldProg, 'uMaxHeight'), sSpec.maxHeight);
    gl.uniform1f(gl.getUniformLocation(this.worldProg, 'uCloudBaseY'), sSpec.cloudBaseY);
    gl.uniform1f(gl.getUniformLocation(this.worldProg, 'uCloudTopY'), sSpec.cloudTopY);
    gl.uniform3f(gl.getUniformLocation(this.worldProg, 'uSunDir'), sSpec.sunDir.x, sSpec.sunDir.y, sSpec.sunDir.z);

    // Compute live Valkyrie pose & barrel muzzles once per frame so weapons, flashes, and 3D mesh stay 100% locked!
    const pose = computeValkyriePose({
      time: state.time,
      transformValue: state.transformValue,
      transformMode: state.transformMode,
      turnRate: state.turnRate,
      pitch: state.pitch,
      bank: state.bank,
      speed: state.speed,
      afterburner: state.afterburner,
      brake: state.brake,
      gLoad: state.gLoad,
      primaryCooldown: state.primaryCooldown,
      barrelRollTimer: state.barrelRollTimer,
    });
    const muzzles = computeValkyrieMuzzles(state.pos, state.yaw, state.pitch, state.rollVisual, pose);
    const jetBasis = muzzles.airframeBasis;

    gl.uniform3f(gl.getUniformLocation(this.worldProg, 'uJetPos'), state.pos.x, state.pos.y, state.pos.z);
    gl.uniform1f(gl.getUniformLocation(this.worldProg, 'uJetAgl'), state.agl);
    gl.uniform3f(gl.getUniformLocation(this.worldProg, 'uJetForward'), jetBasis.forward.x, jetBasis.forward.y, jetBasis.forward.z);

    const scorchArr = new Float32Array(10 * 4);
    for (let i = 0; i < 10; i++) {
      const sc = state.scorches[i];
      if (sc) {
        scorchArr[i * 4] = sc.x;
        scorchArr[i * 4 + 1] = sc.z;
        scorchArr[i * 4 + 2] = sc.age;
        scorchArr[i * 4 + 3] = sc.isWater ? 1 : 0;
      } else {
        scorchArr[i * 4 + 2] = -1;
      }
    }
    gl.uniform4fv(gl.getUniformLocation(this.worldProg, 'uScorches'), scorchArr);
    gl.bindVertexArray(this.emptyVao);
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    // Pass 2a: Billboards (Muzzle Flares + Gunpod-Linked Beams/Projectiles + Particles + Explosion Flashes)
    gl.depthFunc(gl.LESS);
    let instanceCount = 0;
    const pData = this.particleInstanceData;

    const pushBillboard = (pos: Vec3, size: number, r: number, g: number, b: number) => {
      if (instanceCount >= 1190) return;
      const idx = instanceCount * 8;
      pData[idx] = pos.x; pData[idx + 1] = pos.y; pData[idx + 2] = pos.z;
      pData[idx + 3] = size;
      pData[idx + 4] = r; pData[idx + 5] = g; pData[idx + 6] = b; pData[idx + 7] = 1.0;
      instanceCount++;
    };

    // Weapon-linked muzzle flash directly at gunpod / emitter barrel tip
    if (state.muzzleFlashTimer > 0 && state.camera.cockpitAmount < 0.85) {
      const flashFrac = Math.min(1, state.muzzleFlashTimer / 0.16);
      const flashSz = (state.weapon === 'laser' ? 3.8 : state.weapon === 'plasma' ? 3.2 : 2.3) * flashFrac;
      if (state.weapon === 'laser') {
        pushBillboard(muzzles.primaryMuzzle, flashSz, 0.45, 0.95, 1.0);
        pushBillboard(muzzles.primaryMuzzle, flashSz * 0.58, 1.0, 1.0, 1.0);
        if (state.transformMode === 'battroid' && muzzles.secondaryMuzzles[0]) {
          pushBillboard(muzzles.secondaryMuzzles[0], flashSz * 0.82, 0.45, 0.95, 1.0);
        }
      } else if (state.weapon === 'plasma') {
        pushBillboard(muzzles.primaryMuzzle, flashSz, 0.96, 0.45, 1.0);
        pushBillboard(muzzles.primaryMuzzle, flashSz * 0.5, 1.0, 0.95, 1.0);
      } else {
        pushBillboard(muzzles.primaryMuzzle, flashSz, 1.0, 0.90, 0.42);
      }
    }

    // Player projectiles (GU-11 Rapid Tracers, Long Piercing Beam Laser Lance, 5-Way Plasma AoE Orbs)
    for (const pr of state.playerProjectiles) {
      if (pr.weapon === 'gu11') {
        pushBillboard(pr.pos, 1.55, 1.0, 0.92, 0.42);
        pushBillboard(lerpVec3(pr.prevPos, pr.pos, 0.45), 1.05, 1.0, 0.72, 0.24);
      } else if (pr.weapon === 'laser') {
        // Anchor laser beam tail directly onto live gunpod/head muzzle during discharge, then streak a 110u lance!
        const dir = normalizeVec3(pr.vel);
        let liveOrigin = muzzles.primaryMuzzle;
        if (pr.muzzleSlot === 1 && muzzles.secondaryMuzzles[0]) {
          liveOrigin = muzzles.secondaryMuzzles[0];
        } else if (pr.muzzleSlot === 2 && muzzles.secondaryMuzzles[1]) {
          liveOrigin = muzzles.secondaryMuzzles[1];
        }
        const tailPos = pr.age < 0.22 ? liveOrigin : addVec3(pr.pos, scaleVec3(dir, -110));
        const segs = 18;
        for (let s = 0; s <= segs; s++) {
          const t = s / segs;
          const bp = lerpVec3(tailPos, pr.pos, t);
          const outerSz = 2.6 - 0.6 * (1 - t);
          pushBillboard(bp, outerSz, 0.20, 0.92, 1.0);
          pushBillboard(bp, outerSz * 0.54, 0.96, 1.0, 1.0);
        }
      } else {
        // Spread Plasma: vibrant magenta-violet outer halo + white-hot orb
        pushBillboard(pr.pos, 3.6, 0.98, 0.36, 1.0);
        pushBillboard(pr.pos, 2.0, 1.0, 0.94, 1.0);
        pushBillboard(lerpVec3(pr.prevPos, pr.pos, 0.5), 2.1, 0.78, 0.26, 0.95);
      }
    }

    // Enemy plasma shots
    for (const ep of state.enemyProjectiles) {
      pushBillboard(ep.pos, 2.3, 1.0, 0.25, 0.25);
      pushBillboard(ep.pos, 1.2, 1.0, 0.90, 0.45);
    }

    // Explosion flashes
    for (const ex of state.explosions) {
      if (ex.age < 0.28) {
        pushBillboard(ex.pos, 14.0 * ex.scale * (1.0 - ex.age / 0.28), 1.0, 0.95, 0.80);
      }
    }

    // Smoke / flame / spray particles
    const maxP = Math.min(particles.length, 1180 - instanceCount);
    for (let i = 0; i < maxP; i++) {
      const p = particles[i];
      const life = Math.min(1, p.age / p.maxAge);
      let sz = p.size;
      let r = 1, g = 1, b = 1;
      if (p.kind === 1) {
        sz = p.size * (0.7 + life * 1.1);
        const sh = Math.max(0.28, 0.85 - life * 0.55);
        r = sh; g = sh * 0.94; b = sh * 0.98;
      } else if (p.kind === 2) {
        sz = p.size * (1.0 - life * 0.5);
        r = 1.0; g = life < 0.4 ? 0.92 : 0.52; b = life < 0.4 ? 0.65 : 0.18;
      } else if (p.kind === 3) {
        sz = p.size * (0.8 + life * 1.5);
        if (life < 0.25) { r = 1.0; g = 0.94; b = 0.65; }
        else if (life < 0.6) { r = 1.0; g = 0.48; b = 0.15; }
        else { r = 0.68; g = 0.20; b = 0.16; }
      } else if (p.kind === 5) {
        sz = p.size * (1.0 - life);
        r = 0.55; g = 0.96; b = 1.0;
      } else {
        sz = p.size * (0.8 + life * 0.9);
        r = 0.88; g = 0.93; b = 0.92;
      }
      pushBillboard({ x: p.x, y: p.y, z: p.z }, sz, r, g, b);
    }

    if (instanceCount > 0) {
      gl.depthMask(false);
      gl.useProgram(this.particleProg);
      gl.uniformMatrix4fv(gl.getUniformLocation(this.particleProg, 'uViewProj'), false, viewProj);
      gl.uniform3f(gl.getUniformLocation(this.particleProg, 'uCamRight'), state.camera.right.x, state.camera.right.y, state.camera.right.z);
      gl.uniform3f(gl.getUniformLocation(this.particleProg, 'uCamUp'), state.camera.up.x, state.camera.up.y, state.camera.up.z);
      gl.bindVertexArray(this.particleVao);
      gl.bindBuffer(gl.ARRAY_BUFFER, this.particleInstanceBuf);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, pData.subarray(0, instanceCount * 8));
      gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, instanceCount);
      gl.depthMask(true);
    }

    // Wingtip vapour trails (active in fast Fighter/early Gerwalk flight; cleared cleanly on Battroid flare)
    if (state.transformValue < 0.85) {
      if (state.speed > 55.0) {
        const leftTip = addVec3(state.pos, addVec3(scaleVec3(jetBasis.right, -4.6), scaleVec3(jetBasis.forward, -2.0)));
        const rightTip = addVec3(state.pos, addVec3(scaleVec3(jetBasis.right, 4.6), scaleVec3(jetBasis.forward, -2.0)));
        const lastSample = this.trailHistory[this.trailHistory.length - 1];
        const movedEnough =
          !lastSample ||
          (leftTip.x - lastSample.l.x) ** 2 +
            (leftTip.y - lastSample.l.y) ** 2 +
            (leftTip.z - lastSample.l.z) ** 2 >
            0.008;
        if (movedEnough) {
          this.trailHistory.push({ l: leftTip, r: rightTip });
          if (this.trailHistory.length > 36) this.trailHistory.shift();
        }
      }
    } else {
      this.trailHistory.length = 0;
    }

    if (state.camera.cockpitAmount < 0.85 && this.trailHistory.length >= 2) {
      let vIdx = 0;
      for (let i = 0; i < this.trailHistory.length - 1; i++) {
        const a = this.trailHistory[i], b = this.trailHistory[i + 1];
        const t = i / (this.trailHistory.length - 1);
        const colV = 0.65 + 0.32 * t;
        this.trailVerts[vIdx++] = a.l.x; this.trailVerts[vIdx++] = a.l.y; this.trailVerts[vIdx++] = a.l.z;
        this.trailVerts[vIdx++] = colV; this.trailVerts[vIdx++] = colV; this.trailVerts[vIdx++] = 1.0;
        this.trailVerts[vIdx++] = b.l.x; this.trailVerts[vIdx++] = b.l.y; this.trailVerts[vIdx++] = b.l.z;
        this.trailVerts[vIdx++] = colV; this.trailVerts[vIdx++] = colV; this.trailVerts[vIdx++] = 1.0;

        this.trailVerts[vIdx++] = a.r.x; this.trailVerts[vIdx++] = a.r.y; this.trailVerts[vIdx++] = a.r.z;
        this.trailVerts[vIdx++] = colV; this.trailVerts[vIdx++] = colV; this.trailVerts[vIdx++] = 1.0;
        this.trailVerts[vIdx++] = b.r.x; this.trailVerts[vIdx++] = b.r.y; this.trailVerts[vIdx++] = b.r.z;
        this.trailVerts[vIdx++] = colV; this.trailVerts[vIdx++] = colV; this.trailVerts[vIdx++] = 1.0;
      }
      gl.depthMask(false);
      gl.useProgram(this.trailProg);
      gl.uniformMatrix4fv(gl.getUniformLocation(this.trailProg, 'uViewProj'), false, viewProj);
      gl.bindVertexArray(this.trailVao);
      gl.bindBuffer(gl.ARRAY_BUFFER, this.trailBuf);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.trailVerts.subarray(0, vIdx));
      gl.drawArrays(gl.LINES, 0, vIdx / 6);
      gl.depthMask(true);
    }

    // Pass 2b: 3D Meshes (Landmark SDF-1, Asteroids, Articulated Valkyrie, 5 Zentradi Enemies, Missiles)
    gl.drawBuffers([gl.COLOR_ATTACHMENT0, gl.COLOR_ATTACHMENT1]);
    gl.enable(gl.CULL_FACE);
    gl.cullFace(gl.FRONT);
    gl.useProgram(this.meshProg);
    gl.uniformMatrix4fv(gl.getUniformLocation(this.meshProg, 'uViewProj'), false, viewProj);
    gl.uniform3f(gl.getUniformLocation(this.meshProg, 'uSunDir'), sSpec.sunDir.x, sSpec.sunDir.y, sSpec.sunDir.z);
    gl.uniform1f(gl.getUniformLocation(this.meshProg, 'uTime'), state.time);

    const locPos = gl.getUniformLocation(this.meshProg, 'uObjPos');
    const locRight = gl.getUniformLocation(this.meshProg, 'uObjRight');
    const locUp = gl.getUniformLocation(this.meshProg, 'uObjUp');
    const locFwd = gl.getUniformLocation(this.meshProg, 'uObjForward');
    const locScale = gl.getUniformLocation(this.meshProg, 'uObjScale');
    const locFlash = gl.getUniformLocation(this.meshProg, 'uHitFlash');

    const drawMesh = (
      mesh: GLMeshHandle,
      pos: Vec3,
      right: Vec3,
      up: Vec3,
      forward: Vec3,
      sx = 1, sy = 1, sz = 1,
      hitFlash = 0
    ) => {
      gl.uniform3f(locPos, pos.x, pos.y, pos.z);
      gl.uniform3f(locRight, right.x, right.y, right.z);
      gl.uniform3f(locUp, up.x, up.y, up.z);
      gl.uniform3f(locFwd, forward.x, forward.y, forward.z);
      gl.uniform3f(locScale, sx, sy, sz);
      gl.uniform1f(locFlash, hitFlash);
      gl.bindVertexArray(mesh.vao);
      gl.drawArrays(gl.TRIANGLES, 0, mesh.vertexCount);
    };

    // 1. SDF-1 / Orbital Fortress Landmark
    const lmBasis = computeAircraftBasis(0.4, 0, 0);
    drawMesh(this.enemyMeshes.sdf1, sSpec.landmarkPos, lmBasis.right, lmBasis.up, lmBasis.forward, 2.2, 2.2, 2.2);

    // 2. Space Stage Asteroids
    if (this.currentStageId === 'space') {
      for (const ast of this.spaceAsteroids) {
        const ab = computeAircraftBasis(ast.spin + state.time * 0.08, ast.spin * 0.5, ast.spin);
        drawMesh(this.asteroidMesh, ast.pos, ab.right, ab.up, ab.forward, ast.scale, ast.scale, ast.scale);
      }
    }

    // 3. Articulated 3-Mode Valkyrie with Dynamic Flight & Turn Pose (Fighter -> Gerwalk -> Battroid)
    if (state.camera.cockpitAmount < 0.85) {
      const valkFlash = state.invulnTimer > 0 && Math.floor(state.time * 24) % 2 === 0 ? 0.55 : state.damageFlash * 0.7;
      const basePos = muzzles.basePos;
      const upperBasis = muzzles.upperBasis;

      // Torso: folds forward & twists cohesively into turns/dash in Gerwalk/Battroid
      const torsoBasis = rotateAroundRight(upperBasis, pose.torsoPitch);
      const torsoPos = addVec3(basePos, localOffset(upperBasis, 0, pose.torsoY, 0));
      drawMesh(this.valkMeshes.torso, torsoPos, torsoBasis.right, torsoBasis.up, torsoBasis.forward, 1, 1, 1, valkFlash);

      // Main Wings: variable sweep & G-flex in Fighter, dynamic flare behind Battroid upper backpack
      const wingBasis = rotateAroundForward(rotateAroundRight(upperBasis, pose.wingPitch), pose.wingRoll);
      const wingPos = addVec3(basePos, localOffset(upperBasis, 0, pose.wingPosY, pose.wingPosZ));
      drawMesh(
        this.valkMeshes.wings,
        wingPos,
        wingBasis.right,
        wingBasis.up,
        wingBasis.forward,
        pose.wingScaleX,
        1,
        pose.wingScaleZ,
        valkFlash
      );

      // Dorsal Twin-Thruster Pack & Outward-Canted Tails (active ruddervators + backpack follow-through)
      const tailBasis = rotateAroundForward(
        rotateAroundRight(rotateAroundUp(upperBasis, pose.tailYaw), pose.tailPitch),
        pose.tailRoll
      );
      const tailPos = addVec3(basePos, localOffset(upperBasis, 0, pose.tailPosY, pose.tailPosZ));
      drawMesh(this.valkMeshes.tailPack, tailPos, tailBasis.right, tailBasis.up, tailBasis.forward, 1, 1, 1, valkFlash);

      // Articulated Reverse-Jointed Legs (inside-leg banking knee tuck, outside extension, dash trail)
      const legs = [
        { side: -1 as const, pose: pose.leftLeg, thighMesh: this.valkMeshes.leftThigh, shinMesh: this.valkMeshes.leftShin },
        { side: 1 as const, pose: pose.rightLeg, thighMesh: this.valkMeshes.rightThigh, shinMesh: this.valkMeshes.rightShin },
      ];
      for (const leg of legs) {
        const lp = leg.pose;
        const hipPos = addVec3(basePos, localOffset(jetBasis, lp.hipX, lp.hipY, lp.hipZ));
        const thighBasis = rotateAroundForward(
          rotateAroundRight(rotateAroundUp(jetBasis, lp.hipYaw), lp.hipPitch),
          lp.hipRoll
        );
        drawMesh(leg.thighMesh, hipPos, thighBasis.right, thighBasis.up, thighBasis.forward, 1, 1, 1, valkFlash);

        const kneePos = addVec3(hipPos, scaleVec3(thighBasis.forward, -1.56));
        const shinBasis = rotateAroundForward(
          rotateAroundRight(rotateAroundUp(jetBasis, lp.shinYaw), lp.shinPitch),
          lp.shinRoll
        );
        drawMesh(leg.shinMesh, kneePos, shinBasis.right, shinBasis.up, shinBasis.forward, 1, 1, 1, valkFlash);

        const nozzlePos = addVec3(kneePos, scaleVec3(shinBasis.forward, -1.92));
        drawMesh(
          this.valkMeshes.plume,
          nozzlePos,
          shinBasis.right,
          shinBasis.up,
          shinBasis.forward,
          pose.abWidth,
          pose.abWidth,
          pose.abScale
        );
      }

      // Belly GU-11 Gunpod in Fighter mode
      if (pose.showBellyGun) {
        const bellyGunPos = addVec3(basePos, localOffset(jetBasis, 0, -0.46, 0.35));
        drawMesh(this.valkMeshes.gunpod, bellyGunPos, jetBasis.right, jetBasis.up, jetBasis.forward, 1, 1, 1, valkFlash);
      }

      // Dynamic Arms (Left Kite Shield counter-guard + Right GU-11 Gunpod tracking & recoil)
      if (pose.armsVisible) {
        const la = pose.leftArm;
        const lArmPos = addVec3(basePos, localOffset(upperBasis, la.posX, la.posY, la.posZ));
        const lArmBasis = rotateAroundForward(
          rotateAroundRight(rotateAroundUp(upperBasis, la.yaw), la.pitch),
          la.roll
        );
        drawMesh(
          this.valkMeshes.leftArm,
          lArmPos,
          lArmBasis.right,
          lArmBasis.up,
          lArmBasis.forward,
          la.scale,
          la.scale,
          la.scale,
          valkFlash
        );

        const ra = pose.rightArm;
        const rArmPos = addVec3(basePos, localOffset(upperBasis, ra.posX, ra.posY, ra.posZ));
        const rArmBasis = rotateAroundForward(
          rotateAroundRight(rotateAroundUp(upperBasis, ra.yaw), ra.pitch),
          ra.roll
        );
        drawMesh(
          this.valkMeshes.rightArm,
          rArmPos,
          rArmBasis.right,
          rArmBasis.up,
          rArmBasis.forward,
          ra.scale,
          ra.scale,
          ra.scale,
          valkFlash
        );

        if (pose.showHandGun) {
          const handPos = addVec3(rArmPos, localOffset(rArmBasis, 0.04 * ra.scale, -0.96 * ra.scale, (1.24 + pose.gunRecoilZ) * ra.scale));
          const gunBasis = rotateAroundRight(rotateAroundUp(rArmBasis, pose.gunYaw), pose.gunPitch);
          drawMesh(
            this.valkMeshes.gunpod,
            handPos,
            gunBasis.right,
            gunBasis.up,
            gunBasis.forward,
            ra.scale,
            ra.scale,
            ra.scale,
            valkFlash
          );
        }
      }

      // VF-25-Style Battroid Head Turret (tracks actively into turns & climbs)
      if (pose.headVisible) {
        const headPos = addVec3(basePos, localOffset(upperBasis, 0, pose.headPosY, pose.headPosZ));
        const headBasis = rotateAroundRight(rotateAroundUp(upperBasis, pose.headYaw), pose.headPitch);
        drawMesh(
          this.valkMeshes.battroidHead,
          headPos,
          headBasis.right,
          headBasis.up,
          headBasis.forward,
          pose.headScale,
          pose.headScale,
          pose.headScale,
          valkFlash
        );
      }
    }

    // 4. 7 Zentradi Enemy Archetypes
    for (const e of state.enemies) {
      if (!e.alive) continue;
      const eb = computeAircraftBasis(e.yaw, e.pitch, e.bank);
      const mesh = this.enemyMeshes[e.kind];
      const sc = e.kind === 'dreadnought' ? 1.38 : e.kind === 'cruiser' ? 1.28 : e.kind === 'artillery' ? 1.62 : 1.50;
      drawMesh(mesh, e.pos, eb.right, eb.up, eb.forward, sc, sc, sc, e.hitFlash);
    }

    // 5. Flying Itano Circus Micro-Missiles
    for (const m of state.missiles) {
      const mb = computeAircraftBasis(m.yaw, m.pitch, 0);
      drawMesh(this.missileMesh, m.pos, mb.right, mb.up, mb.forward, 1.3, 1.3, 1.3);
    }

    gl.disable(gl.CULL_FACE);

    // Pass 3: 1-Pixel Dark Outline Composite
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, w, h);
    gl.disable(gl.DEPTH_TEST);
    gl.useProgram(this.compositeProg);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.colorTex);
    gl.uniform1i(gl.getUniformLocation(this.compositeProg, 'uColorTex'), 0);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, this.maskTex);
    gl.uniform1i(gl.getUniformLocation(this.compositeProg, 'uMaskTex'), 1);
    gl.uniform2f(gl.getUniformLocation(this.compositeProg, 'uTexelSize'), 1 / w, 1 / h);
    gl.bindVertexArray(this.emptyVao);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  dispose(): void {
    const gl = this.gl;
    gl.deleteProgram(this.worldProg);
    gl.deleteProgram(this.meshProg);
    gl.deleteProgram(this.particleProg);
    gl.deleteProgram(this.trailProg);
    gl.deleteProgram(this.compositeProg);
  }
}
