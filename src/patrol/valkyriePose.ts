import {
  addVec3,
  clamp,
  computeAircraftBasis,
  lerp,
  localOffset,
  rotateAroundForward,
  rotateAroundRight,
  rotateAroundUp,
  scaleVec3,
} from './math';
import { TransformMode, Vec3 } from './types';

export interface ValkyriePoseInput {
  time: number;
  transformValue: number; // 0 = Fighter, 1 = Gerwalk, 2 = Battroid
  transformMode: TransformMode;
  turnRate: number;       // rad/s (+ right, - left)
  pitch: number;          // rad (+ climb, - dive)
  bank: number;           // rad (+ right bank, - left bank)
  speed: number;
  afterburner: boolean;
  brake: boolean;
  gLoad: number;
  primaryCooldown: number;
  barrelRollTimer: number;
}

export interface LegPose {
  hipX: number;
  hipY: number;
  hipZ: number;
  hipYaw: number;
  hipPitch: number;
  hipRoll: number;
  shinYaw: number;
  shinPitch: number;
  shinRoll: number;
}

export interface ArmPose {
  posX: number;
  posY: number;
  posZ: number;
  yaw: number;
  pitch: number;
  roll: number;
  scale: number;
}

export interface ValkyriePose {
  gBlend: number;
  bBlend: number;

  // Dynamic airframe lead-roll & AoA / VTOL pitch flare
  airframeRollBoost: number;
  airframePitchBoost: number;

  // Cohesive upper-body motion (Gerwalk/Battroid twist & forward dash lean + hover float)
  bodyBobY: number;
  upperYaw: number;
  upperPitch: number;
  upperRoll: number;

  // Torso cockpit fold
  torsoPitch: number;
  torsoY: number;

  // Wings (Fighter/Gerwalk sweep & flex -> Battroid V-dihedral backpack blades)
  wingPosY: number;
  wingPosZ: number;
  wingPitch: number;
  wingRoll: number;
  wingScaleX: number;
  wingScaleZ: number;

  // Dorsal thruster pack & twin tails
  tailPosY: number;
  tailPosZ: number;
  tailPitch: number;
  tailYaw: number;
  tailRoll: number;

  // Articulated legs & thrust-vectoring nozzles
  leftLeg: LegPose;
  rightLeg: LegPose;

  // Articulated arms & weapons
  armsVisible: boolean;
  showBellyGun: boolean;
  showHandGun: boolean;
  leftArm: ArmPose;
  rightArm: ArmPose;
  gunYaw: number;
  gunPitch: number;
  gunRecoilZ: number;

  // Battroid head tracking
  headVisible: boolean;
  headScale: number;
  headPosY: number;
  headPosZ: number;
  headYaw: number;
  headPitch: number;

  // Thruster plumes
  abScale: number;
  abWidth: number;
}

export interface ValkyrieMuzzles {
  airframeBasis: { right: Vec3; up: Vec3; forward: Vec3 };
  basePos: Vec3;
  upperBasis: { right: Vec3; up: Vec3; forward: Vec3 };
  primaryMuzzle: Vec3;
  secondaryMuzzles: Vec3[];
  barrelDir: Vec3;
}

export function computeValkyriePose(input: ValkyriePoseInput): ValkyriePose {
  const tf = clamp(input.transformValue, 0, 2);
  const gBlend = Math.min(1, tf);
  const bBlend = Math.max(0, tf - 1);
  const gerwalkBlend = gBlend * (1 - bBlend);

  const turnNorm = clamp(input.turnRate / 1.35, -1.25, 1.25);
  const bankNorm = clamp(input.bank / 0.9, -1.15, 1.15);
  const climbNorm = clamp(input.pitch / 0.72, -1.1, 1.1);
  const speedNorm = clamp(input.speed / 160, 0, 1.15);
  const abFactor = input.afterburner ? 1 : 0;
  const brakeFactor = input.brake && !input.afterburner ? 1 : 0;
  const thrustDrive = abFactor - brakeFactor * 0.85; // -0.85 brake .. 0 cruise .. +1.0 afterburner
  const gFactor = clamp((input.gLoad - 1.0) / 5.0, 0, 1);

  // Organic hover/flight oscillations
  const hoverWave = Math.sin(input.time * 3.2);
  const altWave = Math.sin(input.time * 2.3 + 1.1);
  const fighterGlide = Math.sin(input.time * 1.9);
  const buffet = abFactor * 0.018 * Math.sin(input.time * 34) + gFactor * 0.015 * Math.cos(input.time * 28);
  const recoilPulse = input.primaryCooldown > 0 ? clamp(input.primaryCooldown / 0.22, 0, 1) : 0;

  // Lively airframe roll & AoA pitch flare in Fighter & Gerwalk!
  const airframeRollBoost =
    (1 - gBlend) * (turnNorm * 0.28 + fighterGlide * 0.03) +
    gerwalkBlend * (turnNorm * 0.16 + hoverWave * 0.035);
  const airframePitchBoost =
    (1 - gBlend) * (climbNorm * 0.09 + gFactor * 0.055 - brakeFactor * 0.05) +
    gerwalkBlend * (brakeFactor * 0.18 - abFactor * 0.13 + climbNorm * 0.08);

  // Whole-airframe floating heave (lively airflow ripple in Fighter, weightless thruster hover in Gerwalk/Battroid)
  const bodyBobY =
    lerp(0.05, 0.18, gBlend) * hoverWave +
    bBlend * 0.08 * hoverWave +
    buffet * 0.6;

  // Cohesive upper torso twist & dash lean across Gerwalk + Battroid
  const upperYaw =
    bBlend * (turnNorm * 0.26) +
    gerwalkBlend * (turnNorm * 0.15);
  const upperPitch =
    bBlend * (thrustDrive * 0.24 - climbNorm * 0.11 + hoverWave * 0.03) +
    gerwalkBlend * (thrustDrive * 0.11 - climbNorm * 0.08);
  const upperRoll =
    bBlend * (turnNorm * 0.15 + bankNorm * 0.06) +
    gerwalkBlend * (turnNorm * 0.14);

  // Cockpit nose fold
  const torsoPitch = bBlend * 1.40 - gerwalkBlend * (climbNorm * 0.07) + buffet;
  const torsoY = bBlend * 0.62;

  // Variable-geometry wings: dramatic sweep at speed/AB, spread wide on brake, and stylish V-dihedral backpack blades in Battroid!
  const fighterSweep = (1 - bBlend) * (abFactor * 0.16 + speedNorm * 0.07 - brakeFactor * 0.11);
  const wingScaleX = lerp(1.0 - fighterSweep, 0.42 + brakeFactor * 0.06 + Math.abs(turnNorm) * 0.04, bBlend);
  const wingScaleZ = lerp(1.0 + abFactor * 0.06, 0.68, bBlend);
  const wingPitch =
    bBlend * (1.20 - thrustDrive * 0.12 + hoverWave * 0.03) +
    (1 - bBlend) * (climbNorm * 0.08 - gFactor * 0.05);
  const wingRoll =
    -turnNorm * 0.13 * (1 - bBlend) +
    bBlend * (-turnNorm * 0.10);
  const wingPosY = lerp(0.16, 0.96, bBlend);
  const wingPosZ = lerp(-0.35 - fighterSweep * 0.65, -0.96, bBlend);

  // Dorsal tail pack: active ruddervators in Fighter/Gerwalk, thruster flare follow-through in Battroid
  const tailPitch =
    gBlend * 0.18 -
    bBlend * (0.26 + thrustDrive * 0.12) +
    (1 - bBlend) * (climbNorm * 0.22 - thrustDrive * 0.08);
  const tailYaw = turnNorm * lerp(0.18, 0.08, bBlend);
  const tailRoll = -turnNorm * lerp(0.14, 0.05, bBlend);
  const tailPosY = lerp(0.24, 0.56, gBlend) + bBlend * 0.38;
  const tailPosZ = lerp(-1.35, -0.78, gBlend) + bBlend * 0.04;

  // Dynamic leg kinematics & Fighter 2D thrust-vectoring nozzles (-1 = left, +1 = right)
  const buildLegPose = (side: -1 | 1): LegPose => {
    const isLeft = side === -1;

    const insideTurn = clamp(side * turnNorm, -1.2, 1.2);
    const outsideTurn = Math.max(0, -insideTurn);
    const insideLift = Math.max(0, insideTurn);

    // Stronger Gerwalk VTOL thruster stride & Battroid hover kick
    const gStride = gerwalkBlend * (isLeft ? hoverWave * 0.14 : -hoverWave * 0.14);
    const bHoverKick = bBlend * ((isLeft ? altWave : -altWave) * 0.09);
    const bDashStride = bBlend * thrustDrive * (isLeft ? 0.16 : -0.16);

    const hipX =
      side * (lerp(0.54, 0.88, gBlend) - bBlend * 0.24 + gerwalkBlend * Math.abs(turnNorm) * 0.08 + bBlend * outsideTurn * 0.11);
    const hipY = lerp(-0.18, -0.28, gBlend) - bBlend * 0.68 + bBlend * insideLift * 0.13 + gerwalkBlend * insideLift * 0.08;
    const hipZ = lerp(-0.35, -0.40, gBlend) + bBlend * 0.26;

    const legYaw =
      -side * (gBlend * 0.28 - bBlend * 0.14) +
      gerwalkBlend * (turnNorm * 0.24 + insideLift * side * 0.08) +
      bBlend * (turnNorm * 0.22 + insideLift * side * 0.09);

    const baseHipPitch = gBlend * -0.82 + bBlend * -0.58 + bBlend * (isLeft ? 0.16 : -0.16);
    const dynamicHipPitch =
      (gerwalkBlend * 0.34 + bBlend * 0.36) * thrustDrive -
      insideLift * (gerwalkBlend * 0.34 + bBlend * 0.40) +
      outsideTurn * (gerwalkBlend * 0.18 + bBlend * 0.20) -
      climbNorm * (gerwalkBlend * 0.18 + bBlend * 0.16) +
      gStride +
      bHoverKick +
      bDashStride;

    // Keep Fighter thighs flush (hipPitch === 0 when gBlend === 0) while Gerwalk/Battroid swing dynamically
    const hipPitch = gBlend * (baseHipPitch + dynamicHipPitch);

    const hipRoll =
      side * (gBlend * 0.14 - bBlend * 0.04) -
      turnNorm * (gerwalkBlend * 0.18 + bBlend * 0.15);

    // Thrust-vectoring nozzle gimbal in Fighter + dynamic knee articulation in Gerwalk/Battroid!
    const fighterVectorPitch = (1 - gBlend) * (climbNorm * 0.16 - thrustDrive * 0.06);
    const fighterVectorYaw = (1 - gBlend) * (turnNorm * 0.14);

    const baseShinPitch = gBlend * -1.92 + bBlend * 0.26 + bBlend * (isLeft ? 0.14 : -0.14);
    const dynamicShinPitch =
      insideLift * (gerwalkBlend * 0.32 + bBlend * 0.58) -
      outsideTurn * (gerwalkBlend * 0.12 + bBlend * 0.15) +
      thrustDrive * (gerwalkBlend * 0.34 + bBlend * 0.26) -
      climbNorm * (gerwalkBlend * 0.12 + bBlend * 0.14) -
      bHoverKick * 0.7;

    const shinYaw = legYaw * 0.74 + bBlend * turnNorm * 0.08 + fighterVectorYaw;
    const shinPitch = gBlend * (baseShinPitch + dynamicShinPitch) + fighterVectorPitch;
    const shinRoll = hipRoll * 0.5;

    return {
      hipX,
      hipY,
      hipZ,
      hipYaw: legYaw,
      hipPitch,
      hipRoll,
      shinYaw,
      shinPitch,
      shinRoll,
    };
  };

  // Arm & shield/gunpod dynamics (active across both Gerwalk & Battroid!)
  const armsVisible = tf > 0.08;
  const armScale = Math.min(1, tf * 1.4);
  const shY = lerp(-0.42, 0.76, bBlend) + hoverWave * 0.05 * gBlend;
  const shZ = lerp(0.28, 0.14, bBlend);

  const leftTurnGuard = clamp(-turnNorm, 0, 1.2);
  const leftTurnBalance = clamp(turnNorm, 0, 1.2);
  const leftArm: ArmPose = {
    posX: -(lerp(1.16, 1.36, bBlend) + bBlend * leftTurnBalance * 0.10),
    posY: shY + bBlend * (leftTurnGuard * 0.08 + brakeFactor * 0.06),
    posZ: shZ + bBlend * (leftTurnGuard * 0.14 - leftTurnBalance * 0.08),
    yaw: -(gBlend * 0.22 + bBlend * 0.44) + turnNorm * (gerwalkBlend * 0.28 + bBlend * 0.32),
    pitch:
      -(bBlend * (leftTurnGuard * 0.36 + thrustDrive * 0.16 + recoilPulse * 0.06)) +
      leftTurnBalance * (bBlend * 0.24) -
      climbNorm * (gerwalkBlend * 0.24 + bBlend * 0.16) +
      hoverWave * 0.05 * gBlend,
    roll: -(gBlend * 0.30 + bBlend * 0.24 + leftTurnBalance * 0.18 - leftTurnGuard * 0.14),
    scale: armScale,
  };

  const rightTurnLead = clamp(turnNorm, 0, 1.2);
  const rightTurnTrail = clamp(-turnNorm, 0, 1.2);
  const rightArm: ArmPose = {
    posX: lerp(1.18, 1.48, bBlend) + bBlend * rightTurnLead * 0.08,
    posY: shY + bBlend * (rightTurnLead * 0.06),
    posZ: shZ + bBlend * (rightTurnLead * 0.12 - rightTurnTrail * 0.08) - recoilPulse * 0.12 * gBlend,
    yaw: gBlend * 0.22 + bBlend * 0.28 + turnNorm * (gerwalkBlend * 0.42 + bBlend * 0.36),
    pitch:
      -climbNorm * (gerwalkBlend * 0.34 + bBlend * 0.24) -
      rightTurnLead * (bBlend * 0.20) +
      rightTurnTrail * (bBlend * 0.22) -
      thrustDrive * (gerwalkBlend * 0.14 + bBlend * 0.14) +
      recoilPulse * 0.16 -
      hoverWave * 0.04 * gBlend,
    roll: gBlend * 0.28 + bBlend * 0.22 + rightTurnLead * 0.16 - rightTurnTrail * 0.10,
    scale: armScale,
  };

  const gunYaw = -bBlend * 0.10 + turnNorm * lerp(0.14, 0.18, bBlend);
  const gunPitch = -climbNorm * 0.10 + recoilPulse * 0.10;
  const gunRecoilZ = -recoilPulse * 0.26;

  // Battroid Head tracking
  const headVisible = bBlend > 0.15;
  const headYaw = bBlend * (turnNorm * 0.44);
  const headPitch = bBlend * (-climbNorm * 0.22 + thrustDrive * 0.08);

  const abScale = input.afterburner
    ? 1.32 + 0.26 * Math.sin(input.time * 42)
    : input.brake
      ? 0.22 + 0.04 * Math.sin(input.time * 24)
      : 0.38 + 0.05 * Math.sin(input.time * 24);
  const abWidth = input.afterburner ? 1.10 : input.brake ? 0.56 : 0.70;

  return {
    gBlend,
    bBlend,
    airframeRollBoost,
    airframePitchBoost,
    bodyBobY,
    upperYaw,
    upperPitch,
    upperRoll,
    torsoPitch,
    torsoY,
    wingPosY,
    wingPosZ,
    wingPitch,
    wingRoll,
    wingScaleX,
    wingScaleZ,
    tailPosY,
    tailPosZ,
    tailPitch,
    tailYaw,
    tailRoll,
    leftLeg: buildLegPose(-1),
    rightLeg: buildLegPose(1),
    armsVisible,
    showBellyGun: tf < 0.35,
    showHandGun: tf >= 0.35,
    leftArm,
    rightArm,
    gunYaw,
    gunPitch,
    gunRecoilZ,
    headVisible,
    headScale: bBlend,
    headPosY: lerp(0.18, 1.24, bBlend),
    headPosZ: 0.16,
    headYaw,
    headPitch,
    abScale,
    abWidth,
  };
}

/**
 * Computes exact world-space weapon muzzle & emitter coordinates matching WorldRenderer transforms,
 * so GU-11, Beam Laser, Spread Plasma, and muzzle flashes originate straight out of the gunpod/head/wings!
 */
export function computeValkyrieMuzzles(
  pos: Vec3,
  yaw: number,
  pitch: number,
  rollVisual: number,
  pose: ValkyriePose
): ValkyrieMuzzles {
  const jetBasis = computeAircraftBasis(yaw, pitch, rollVisual);
  const airframeBasis = rotateAroundForward(
    rotateAroundRight(jetBasis, pose.airframePitchBoost),
    pose.airframeRollBoost
  );
  const basePos = addVec3(pos, localOffset(airframeBasis, 0, pose.bodyBobY, 0));
  const upperBasis = rotateAroundForward(
    rotateAroundRight(rotateAroundUp(airframeBasis, pose.upperYaw), pose.upperPitch),
    pose.upperRoll
  );

  // Belly gunpod muzzle (Fighter mode)
  const bellyGunPos = addVec3(basePos, localOffset(airframeBasis, 0, -0.46, 0.35));
  const bellyMuzzle = addVec3(bellyGunPos, scaleVec3(airframeBasis.forward, 2.52));

  if (!pose.showHandGun || !pose.armsVisible) {
    // Fighter mode: primary is belly gunpod barrel tip, secondary are wing-root hardpoints
    const wingBasis = rotateAroundForward(rotateAroundRight(upperBasis, pose.wingPitch), pose.wingRoll);
    const wingPos = addVec3(basePos, localOffset(upperBasis, 0, pose.wingPosY, pose.wingPosZ));
    const leftHardpoint = addVec3(wingPos, localOffset(wingBasis, -1.55 * pose.wingScaleX, -0.05, 1.15));
    const rightHardpoint = addVec3(wingPos, localOffset(wingBasis, 1.55 * pose.wingScaleX, -0.05, 1.15));
    return {
      airframeBasis,
      basePos,
      upperBasis,
      primaryMuzzle: bellyMuzzle,
      secondaryMuzzles: [leftHardpoint, rightHardpoint],
      barrelDir: airframeBasis.forward,
    };
  }

  // Gerwalk / Battroid mode: compute exact animated right-arm GU-11 gunpod barrel tip!
  const ra = pose.rightArm;
  const rArmPos = addVec3(basePos, localOffset(upperBasis, ra.posX, ra.posY, ra.posZ));
  const rArmBasis = rotateAroundForward(
    rotateAroundRight(rotateAroundUp(upperBasis, ra.yaw), ra.pitch),
    ra.roll
  );
  const handPos = addVec3(
    rArmPos,
    localOffset(rArmBasis, 0.04 * ra.scale, -0.96 * ra.scale, (1.24 + pose.gunRecoilZ) * ra.scale)
  );
  const gunBasis = rotateAroundRight(rotateAroundUp(rArmBasis, pose.gunYaw), pose.gunPitch);
  const handGunMuzzle = addVec3(handPos, scaleVec3(gunBasis.forward, 2.54 * ra.scale));

  // Secondary muzzles: twin Battroid head lasers (when visible) or left shield-arm emitter
  const secondaryMuzzles: Vec3[] = [];
  if (pose.headVisible) {
    const headPos = addVec3(basePos, localOffset(upperBasis, 0, pose.headPosY, pose.headPosZ));
    const headBasis = rotateAroundRight(rotateAroundUp(upperBasis, pose.headYaw), pose.headPitch);
    const hs = pose.headScale;
    secondaryMuzzles.push(
      addVec3(headPos, localOffset(headBasis, -0.30 * hs, 0.54 * hs, 0.44 * hs)),
      addVec3(headPos, localOffset(headBasis, 0.30 * hs, 0.54 * hs, 0.44 * hs))
    );
  } else {
    const la = pose.leftArm;
    const lArmPos = addVec3(basePos, localOffset(upperBasis, la.posX, la.posY, la.posZ));
    const lArmBasis = rotateAroundForward(
      rotateAroundRight(rotateAroundUp(upperBasis, la.yaw), la.pitch),
      la.roll
    );
    secondaryMuzzles.push(addVec3(lArmPos, localOffset(lArmBasis, -0.15 * la.scale, -0.90 * la.scale, 1.55 * la.scale)));
  }

  return {
    airframeBasis,
    basePos,
    upperBasis,
    primaryMuzzle: handGunMuzzle,
    secondaryMuzzles,
    barrelDir: gunBasis.forward,
  };
}
