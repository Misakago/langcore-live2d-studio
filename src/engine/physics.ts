import {
  createDefaultParams,
  type ParamValues,
  type PhysicsConfig,
  type PhysicsExternalForce,
} from '../types/live2d.ts';
import { MultiPendulumChain, softClamp } from './bezierWarp.ts';

// Time constant (s) of the low-pass applied to clamped drive signals. ~3/4 of a 30 Hz tracker
// frame: long enough to spread a held pose update over its sample period at any render rate,
// short enough to sit well above the chains' 0.5-2.6 Hz modes.
const DRIVE_LOWPASS_TAU = 0.025;

/**
 * WebGL2 Coupled Pendulum Physics Engine
 *
 * Implements 11 coupled damped spring-pendulum chains plus a 2D bust spring:
 * - 1-stage front bangs chain
 * - 2-stage side hair chain (mid + trailing tips)
 * - 2-stage back hair chain (mid + trailing tips)
 * - 1-stage ahoge spring chain
 * - 1-stage articulated head ear / headgear spring
 * - 2D "Eye Jelly" X/Y wobble oscillator (two 1-stage chains for iris highlights)
 * - 1-stage high-frequency outer eyelash micro-wiggle
 * - 1-stage heavy skirt cloth pendulum
 * - 2-stage light dangling ribbon & accessory pendulum
 * - 3-stage articulated tail coupled S-wave pendulum
 * - Smooth shoulder/sleeve arm follow-through
 * - 2D under-damped bust spring (drives the renderer's local chest mesh-deform field)
 */
export class Live2DPhysicsEngine {
  private hairFrontChain = new MultiPendulumChain([
    { length: 0.8, reaction: 0.95, damping: 6.4, stiffness: 52, scale: 1.0 },
  ]);

  private hairSideChain = new MultiPendulumChain([
    { length: 0.95, reaction: 1.0, damping: 5.5, stiffness: 46, scale: 0.85 },
    { length: 1.25, reaction: 1.15, damping: 4.4, stiffness: 36, scale: 1.15 },
  ]);

  // Cheek/temple-supported per-side side-hair chains: hanging side gets full outward swing,
  // raised side smoothly cushions toward the cheek instead of hitting a sudden clip wall.
  private hairSideLChain = new MultiPendulumChain(
    [
      { length: 0.95, reaction: 1.0, damping: 5.5, stiffness: 46, scale: 0.85 },
      { length: 1.25, reaction: 1.15, damping: 4.4, stiffness: 36, scale: 1.15 },
    ],
    { outwardSign: 1, inwardKnee: 0.16, inwardSpan: 0.14, approachStart: 0.45 }
  );

  private hairSideRChain = new MultiPendulumChain(
    [
      { length: 0.95, reaction: 1.0, damping: 5.5, stiffness: 46, scale: 0.85 },
      { length: 1.25, reaction: 1.15, damping: 4.4, stiffness: 36, scale: 1.15 },
    ],
    { outwardSign: -1, inwardKnee: 0.16, inwardSpan: 0.14, approachStart: 0.45 }
  );

  private hairBackChain = new MultiPendulumChain([
    { length: 1.15, reaction: 0.92, damping: 5.0, stiffness: 38, scale: 0.85 },
    { length: 1.45, reaction: 1.1, damping: 4.0, stiffness: 30, scale: 1.15 },
  ]);

  private ahogeChain = new MultiPendulumChain([
    { length: 0.65, reaction: 1.45, damping: 3.6, stiffness: 68, scale: 1.15 },
  ]);

  private catEarChain = new MultiPendulumChain([
    { length: 0.6, reaction: 1.25, damping: 5.4, stiffness: 88, scale: 1.0 },
  ]);

  private eyeJellyXChain = new MultiPendulumChain([
    { length: 0.55, reaction: 1.35, damping: 4.2, stiffness: 95, scale: 1.0 },
  ]);

  private eyeJellyYChain = new MultiPendulumChain([
    { length: 0.55, reaction: 1.45, damping: 4.0, stiffness: 98, scale: 1.0 },
  ]);

  private lashWiggleChain = new MultiPendulumChain([
    { length: 0.45, reaction: 1.5, damping: 5.8, stiffness: 120, scale: 1.0 },
  ]);

  private skirtChain = new MultiPendulumChain([
    { length: 1.45, reaction: 0.95, damping: 4.3, stiffness: 32, scale: 1.05 },
  ]);

  private ribbonChain = new MultiPendulumChain([
    { length: 1.1, reaction: 1.15, damping: 3.8, stiffness: 34, scale: 0.85 },
    { length: 1.4, reaction: 1.35, damping: 3.1, stiffness: 26, scale: 1.2 },
  ]);

  private tailChain = new MultiPendulumChain([
    { length: 1.05, reaction: 0.9, damping: 3.4, stiffness: 28, scale: 0.85 },
    { length: 1.35, reaction: 1.15, damping: 2.8, stiffness: 22, scale: 1.05 },
    { length: 1.65, reaction: 1.35, damping: 2.3, stiffness: 17, scale: 1.2 },
  ]);

  // Bust 2D spring state (normalized offsets; +Y = sag down in canvas space)
  private bustX = 0;
  private bustVX = 0;
  private bustY = 0;
  private bustVY = 0;
  private prevBodyY = 0;
  private prevBreath = 0.5;

  // Independent manual ear-twitch oscillators & tail auto-wag/burst oscillators
  private earTwitchL = 0;
  private earTwitchVL = 0;
  private earTwitchTimerL = 0;
  private earTwitchAmpL = 0;
  private earTwitchR = 0;
  private earTwitchVR = 0;
  private earTwitchTimerR = 0;
  private earTwitchAmpR = 0;
  private tailWagPhase = 0;
  private tailWagBurstRemaining = 0;
  private tailWagBurstPhase = 0;
  private tailWagBurstAmp = 0;

  private prevAngleX = 0;
  private prevAngleY = 0;
  private prevAngleZ = 0;
  private prevBodyX = 0;
  private prevBodyZ = 0;
  private prevPosX = 0;
  private prevPosY = 0;
  private prevPosZ = 0;
  private prevGazeX = 0;
  private prevGazeY = 0;
  private prevEyeOpen = 1;
  private prevInitialized = false;
  // Low-passed drive signals filter out asynchronous 30 Hz tracker spikes frame-rate independently.
  private smoothVx = 0;
  private smoothVy = 0;
  private smoothVz = 0;
  private smoothVbx = 0;
  private smoothVbz = 0;
  private vpxLp = 0;
  private vpyLp = 0;
  private vpzLp = 0;
  private bustFxLp = 0;
  private bustFyLp = 0;

  private elapsed = 0;
  private blinkTimer = 2.4;
  private blinkPhase = -1;
  private stageScratch = new Float32Array(4);
  private outParams: ParamValues = createDefaultParams();

  public reset(): void {
    this.hairFrontChain.reset();
    this.hairSideChain.reset();
    this.hairSideLChain.reset();
    this.hairSideRChain.reset();
    this.hairBackChain.reset();
    this.ahogeChain.reset();
    this.catEarChain.reset();
    this.eyeJellyXChain.reset();
    this.eyeJellyYChain.reset();
    this.lashWiggleChain.reset();
    this.skirtChain.reset();
    this.ribbonChain.reset();
    this.tailChain.reset();
    this.bustX = 0;
    this.bustVX = 0;
    this.bustY = 0;
    this.bustVY = 0;
    this.earTwitchL = 0;
    this.earTwitchVL = 0;
    this.earTwitchTimerL = 0;
    this.earTwitchAmpL = 0;
    this.earTwitchR = 0;
    this.earTwitchVR = 0;
    this.earTwitchTimerR = 0;
    this.earTwitchAmpR = 0;
    this.tailWagPhase = 0;
    this.tailWagBurstRemaining = 0;
    this.tailWagBurstPhase = 0;
    this.tailWagBurstAmp = 0;
    this.smoothVx = 0;
    this.smoothVy = 0;
    this.smoothVz = 0;
    this.smoothVbx = 0;
    this.smoothVbz = 0;
    this.vpxLp = this.vpyLp = this.vpzLp = this.bustFxLp = this.bustFyLp = 0;
    this.prevInitialized = false;
    this.blinkPhase = -1;
    this.blinkTimer = 2.2;
  }

  /** Fires an independent snappy double-flick ear twitch on the left, right, or both ears. */
  public triggerEarTwitch(side: 'L' | 'R' | 'both', strength = 1): void {
    const amp = Number.isFinite(strength) ? Math.max(0.25, Math.min(1.5, strength)) : 1;
    if (side === 'L' || side === 'both') {
      this.earTwitchTimerL = 0.0001;
      this.earTwitchAmpL = amp;
    }
    if (side === 'R' || side === 'both') {
      this.earTwitchTimerR = 0.0001;
      this.earTwitchAmpR = amp;
    }
  }

  /** Fires a playful one-shot multi-swish tail wag burst directly into the 3-stage tail chain. */
  public triggerTailWag(strength = 1): void {
    const amp = Number.isFinite(strength) ? Math.max(0.3, Math.min(1.5, strength)) : 1;
    this.tailWagBurstRemaining = 0.95;
    this.tailWagBurstPhase = 0;
    this.tailWagBurstAmp = amp;
  }

  private stepEarTwitch(
    dt: number,
    angle: number,
    vel: number,
    timer: number,
    amp: number
  ): [number, number, number] {
    let drive = 0;
    let nextTimer = timer;
    if (timer > 0) {
      if (timer < 0.065) {
        drive = 220 * amp;
      } else if (timer < 0.135) {
        drive = -175 * amp;
      } else if (timer < 0.195) {
        drive = 115 * amp;
      }
      nextTimer = timer + dt;
      if (nextTimer >= 0.22) nextTimer = 0;
    }
    if (nextTimer === 0 && Math.abs(angle) < 1e-4 && Math.abs(vel) < 1e-4) {
      return [0, 0, 0];
    }
    const earKnee = 1.5;
    const earOver = angle > earKnee ? angle - earKnee : angle < -earKnee ? angle + earKnee : 0;
    let limitForce = 0;
    let damp = 8.8;
    if (earOver !== 0) {
      const u = Math.min(1, Math.abs(earOver) / 0.7);
      const effK = 165 * 4.5 * u;
      limitForce = -earOver * effK;
      const crit = 2 * Math.sqrt(165 + effK);
      damp = Math.max(damp, crit - Math.max(0, 2 * Math.sqrt(165) - damp) * (1 - u));
    }
    const accel = -165 * angle + drive + limitForce;
    const nextVel = (vel + accel * dt) * Math.exp(-damp * dt);
    const nextAngle = Math.max(-2.6, Math.min(2.6, angle + nextVel * dt));
    return [nextAngle, nextVel, nextTimer];
  }

  public update(
    dtRaw: number,
    input: ParamValues,
    config: PhysicsConfig,
    allowAutoBlink: boolean,
    externalForce?: PhysicsExternalForce
  ): ParamValues {
    const dt = Math.min(Math.max(dtRaw, 0.001), 0.05);
    this.elapsed += dt;

    const out = this.outParams;
    Object.assign(out, input);

    // 1. Natural Breathing cycle
    if (config.breathEnabled) {
      const wave = 0.5 + 0.5 * Math.sin(this.elapsed * 1.82 * config.breathSpeed);
      out.ParamBreath = Math.min(1, Math.max(0, wave * Math.min(1.4, config.breathAmp)));
    }

    // 2. Optional emissive ear / headgear glow pulse (stays off when glow slider is at 0)
    if (config.ledPulse && out.ParamCatEarGlow > 0.01) {
      const pulse = 0.16 * Math.sin(this.elapsed * 2.4) + 0.06 * Math.sin(this.elapsed * 5.3);
      out.ParamCatEarGlow = Math.max(0.05, Math.min(1.5, out.ParamCatEarGlow + pulse));
    }

    // 3. Natural Asymmetric Anime Auto-Blink (occasional double-blink!)
    if (config.autoBlink && allowAutoBlink) {
      if (this.blinkPhase < 0) {
        this.blinkTimer -= dt;
        if (this.blinkTimer <= 0) {
          this.blinkPhase = 0;
          const isDoubleBlink = Math.random() < 0.16;
          const jitter = 0.65 + Math.random() * 0.7;
          this.blinkTimer = isDoubleBlink ? 0.28 : Math.max(1.2, config.blinkInterval * jitter);
        }
      } else {
        const blinkDuration = 0.19;
        this.blinkPhase += dt / blinkDuration;
        if (this.blinkPhase >= 1) {
          this.blinkPhase = -1;
        } else {
          const p = this.blinkPhase;
          const closedAmount =
            p < 0.36
              ? Math.sin((p / 0.36) * (Math.PI / 2))
              : Math.cos(((p - 0.36) / 0.64) * (Math.PI / 2));
          const mult = Math.max(0, 1 - closedAmount);
          out.ParamEyeLOpen *= mult;
          out.ParamEyeROpen *= mult;
        }
      }
    }

    // 4. Multi-Stage Coupled Pendulum Physics Simulation
    if (config.enabled) {
      const avgEyeOpen = (out.ParamEyeLOpen + out.ParamEyeROpen) * 0.5;
      const curPosX = Number.isFinite(out.ParamBodyPosX) ? out.ParamBodyPosX : 0;
      const curPosY = Number.isFinite(out.ParamBodyPosY) ? out.ParamBodyPosY : 0;
      const curPosZ = Number.isFinite(out.ParamBodyPosZ) ? out.ParamBodyPosZ : 0;
      if (!this.prevInitialized) {
        this.prevAngleX = out.ParamAngleX;
        this.prevAngleY = out.ParamAngleY;
        this.prevAngleZ = out.ParamAngleZ;
        this.prevBodyX = out.ParamBodyAngleX;
        this.prevBodyZ = out.ParamBodyAngleZ;
        this.prevBodyY = out.ParamBodyAngleY;
        this.prevPosX = curPosX;
        this.prevPosY = curPosY;
        this.prevPosZ = curPosZ;
        this.prevBreath = out.ParamBreath;
        this.prevGazeX = out.ParamEyeBallX;
        this.prevGazeY = out.ParamEyeBallY;
        this.prevEyeOpen = avgEyeOpen;
        this.prevInitialized = true;
        this.smoothVx = this.smoothVy = this.smoothVz = this.smoothVbx = this.smoothVbz = 0;
        this.vpxLp = this.vpyLp = this.vpzLp = this.bustFxLp = this.bustFyLp = 0;
      }
      // Tracker poses arrive held (~30 Hz), so the frame that carries an update spikes to Δ/dt.
      // Low-pass with a fixed time constant before clamping so drive & soft-limits stay frame-rate independent.
      const lp = 1 - Math.exp(-dt / DRIVE_LOWPASS_TAU);
      this.smoothVx += ((out.ParamAngleX - this.prevAngleX) / dt - this.smoothVx) * lp;
      this.smoothVy += ((out.ParamAngleY - this.prevAngleY) / dt - this.smoothVy) * lp;
      this.smoothVz += ((out.ParamAngleZ - this.prevAngleZ) / dt - this.smoothVz) * lp;
      this.smoothVbx += ((out.ParamBodyAngleX - this.prevBodyX) / dt - this.smoothVbx) * lp;
      this.smoothVbz += ((out.ParamBodyAngleZ - this.prevBodyZ) / dt - this.smoothVbz) * lp;
      const vx = this.smoothVx;
      const vy = this.smoothVy;
      const vz = this.smoothVz;
      const vbx = this.smoothVbx;
      const vbz = this.smoothVbz;
      this.vpxLp += ((curPosX - this.prevPosX) / dt - this.vpxLp) * lp;
      this.vpyLp += ((curPosY - this.prevPosY) / dt - this.vpyLp) * lp;
      this.vpzLp += ((curPosZ - this.prevPosZ) / dt - this.vpzLp) * lp;
      const vpx = softClamp(this.vpxLp, 8, 0.68);
      const vpy = softClamp(this.vpyLp, 8, 0.68);
      const vpz = softClamp(this.vpzLp, 8, 0.68);
      const vgx = (out.ParamEyeBallX - this.prevGazeX) / dt;
      const vgy = (out.ParamEyeBallY - this.prevGazeY) / dt;
      const vEyeOpen = (avgEyeOpen - this.prevEyeOpen) / dt;

      const kMult = config.hairStiffness;
      const dMult = config.hairDamping;
      const clothMult = config.clothIntensity;
      const jellyMult = config.eyeJellyIntensity;

      // Ambient subtle studio breeze so hair & ribbons never look completely frozen
      const breeze1 = Math.sin(this.elapsed * 1.45) * 0.042 + Math.sin(this.elapsed * 2.7) * 0.014;
      const breeze2 = Math.sin(this.elapsed * 1.2 + 0.8) * 0.05;

      // Optional real-device gravity & linear shake contribution (gyro mode)
      const extGravX =
        externalForce && Number.isFinite(externalForce.gravityX)
          ? Math.max(-1.2, Math.min(1.2, externalForce.gravityX))
          : 0;
      const extGravY =
        externalForce && Number.isFinite(externalForce.gravityY)
          ? Math.max(-1.2, Math.min(1.2, externalForce.gravityY))
          : 0;
      const extImpX =
        externalForce && Number.isFinite(externalForce.impulseX)
          ? Math.max(-1.5, Math.min(1.5, externalForce.impulseX))
          : 0;
      const extImpY =
        externalForce && Number.isFinite(externalForce.impulseY)
          ? Math.max(-1.5, Math.min(1.5, externalForce.impulseY))
          : 0;

      // Static gravity in the rolled head/body frame (+AngleZ / +BodyAngleZ rotate clockwise
      // in +Y-down canvas space, so world gravity (0, +1) projects onto +X — matching stepBust).
      const headGravityTilt =
        (out.ParamAngleZ / 30) * 0.72 + (out.ParamBodyAngleZ / 15) * 0.35 + extGravX * 0.72;
      const hairImpulse = (-vx * 0.015 - vz * 0.022 - vbz * 0.028) * 14 - vpx * 7.5 - extImpX * 13;

      // Front Bangs
      this.hairFrontChain.stepInto(
        dt,
        headGravityTilt * 0.68 + breeze1 * 0.75,
        hairImpulse * 0.85,
        kMult,
        dMult,
        this.stageScratch
      );
      out.ParamHairFront = this.stageScratch[0];

      // Side Hair 2-Stage Coupled Chain (mid -> tips cascading lag)
      this.hairSideChain.stepInto(
        dt,
        headGravityTilt + breeze1,
        hairImpulse * 1.15,
        kMult,
        dMult,
        this.stageScratch
      );
      out.ParamHairSide1 = this.stageScratch[0];
      out.ParamHairSide2 = this.stageScratch[1];

      // Per-side cheek-supported side-hair chains (L = screen-right +1, R = screen-left -1)
      const sideGravityL = headGravityTilt < 0 ? headGravityTilt * 0.2 : headGravityTilt;
      this.hairSideLChain.stepInto(
        dt,
        sideGravityL + breeze1,
        hairImpulse * 1.15,
        kMult,
        dMult,
        this.stageScratch
      );
      out.ParamHairSideL1 = this.stageScratch[0];
      out.ParamHairSideL2 = this.stageScratch[1];

      const sideGravityR = headGravityTilt > 0 ? headGravityTilt * 0.2 : headGravityTilt;
      this.hairSideRChain.stepInto(
        dt,
        sideGravityR + breeze1,
        hairImpulse * 1.15,
        kMult,
        dMult,
        this.stageScratch
      );
      out.ParamHairSideR1 = this.stageScratch[0];
      out.ParamHairSideR2 = this.stageScratch[1];

      // Back Hair 2-Stage Coupled Chain
      this.hairBackChain.stepInto(
        dt,
        headGravityTilt * 0.92 - (out.ParamAngleX / 30) * 0.25 + breeze2,
        hairImpulse * 0.95,
        kMult,
        dMult,
        this.stageScratch
      );
      out.ParamHairBack1 = this.stageScratch[0];
      out.ParamHairBack2 = this.stageScratch[1];

      // Bouncy Ahoge reacts delightfully to nods, head rolls, breathing & happy/starry emotions!
      const happyPerk = ((out.ParamEyeLSmile + out.ParamEyeRSmile) * 0.5) * 0.2 + out.ParamEyeStarry * 0.28;
      const ahogeImpulse =
        (-vx * 0.021 - vz * 0.032 + vy * 0.02) * 16 -
        vpx * 8.5 +
        vpy * 6.0 +
        vpz * 3.0 -
        extImpX * 14 +
        extImpY * 12;
      this.ahogeChain.stepInto(
        dt,
        headGravityTilt * 0.85 + breeze1 * 1.6 + happyPerk,
        ahogeImpulse,
        kMult,
        dMult,
        this.stageScratch
      );
      out.ParamAhoge = this.stageScratch[0];

      // Articulated Head Ears / Headgear Fins
      const earImpulse =
        ((-vy * 0.036 + Math.abs(vz) * 0.014) * 20 + vpy * 7.5 + vpz * 3.8 + extImpY * 14) * config.earBounce;
      const earTarget = (out.ParamBreath - 0.5) * 0.14 * config.earBounce + extGravY * 0.16 * config.earBounce;
      this.catEarChain.stepInto(dt, earTarget, earImpulse, kMult, dMult, this.stageScratch);
      out.ParamCatEarBounce = this.stageScratch[0];

      // Eye Jelly 2D Liquid Wobble (driven by gaze flicks, head movement, and blink bounce!)
      const jellyImpulseX = ((-vgx * 0.95 - vx * 0.016 - vz * 0.018) * 18 - vpx * 5.0 - extImpX * 12) * jellyMult;
      const jellyImpulseY =
        ((-vgy * 0.95 + vy * 0.018 + vEyeOpen * 0.55) * 18 + vpy * 4.5 + vpz * 2.2 + extImpY * 12) * jellyMult;
      this.eyeJellyXChain.stepInto(dt, 0, jellyImpulseX, 1.0, 0.85, this.stageScratch);
      out.ParamEyeJellyX = this.stageScratch[0];
      this.eyeJellyYChain.stepInto(dt, 0, jellyImpulseY, 1.0, 0.85, this.stageScratch);
      out.ParamEyeJellyY = this.stageScratch[0];

      // Outer Eyelash Tip Micro-Wiggle (reacts crisply to blinks & head snaps)
      const lashImpulse = (vEyeOpen * 0.72 - vz * 0.018) * 16 * jellyMult;
      this.lashWiggleChain.stepInto(dt, 0, lashImpulse, 1.0, 1.0, this.stageScratch);
      out.ParamLashWiggle = this.stageScratch[0];

      // Pleated Skirt Heavy Cloth Sway (driven by body turn, lean, and head follow-through)
      const bodyGravityTilt =
        (out.ParamBodyAngleZ / 12) * 0.52 + (-out.ParamBodyAngleX / 15) * 0.25 + extGravX * 0.68;
      const clothImpulse = ((-vbx * 0.042 - vbz * 0.055 - vx * 0.008) * 18 - vpx * 9.5 - extImpX * 16) * clothMult;
      this.skirtChain.stepInto(
        dt,
        (bodyGravityTilt + breeze2 * 0.65) * clothMult,
        clothImpulse,
        kMult * 0.9,
        dMult,
        this.stageScratch
      );
      out.ParamSkirtSway = this.stageScratch[0];

      // Dangling Ribbons & Accessories 2-Stage Chain
      this.ribbonChain.stepInto(
        dt,
        (bodyGravityTilt * 1.15 + breeze1 * 1.25) * clothMult,
        clothImpulse * 1.32,
        kMult * 0.85,
        dMult * 0.92,
        this.stageScratch
      );
      out.ParamRibbonSway = this.stageScratch[1];

      // Independent manual ear-twitch springs (L & R can twitch separately even while head is still!)
      const [nextEarL, nextEarVL, nextTimerL] = this.stepEarTwitch(
        dt,
        this.earTwitchL,
        this.earTwitchVL,
        this.earTwitchTimerL,
        this.earTwitchAmpL
      );
      this.earTwitchL = nextEarL;
      this.earTwitchVL = nextEarVL;
      this.earTwitchTimerL = nextTimerL;
      out.ParamEarTwitchL = nextEarL === 0 ? 0 : 1.2 * Math.tanh(nextEarL / 1.2);

      const [nextEarR, nextEarVR, nextTimerR] = this.stepEarTwitch(
        dt,
        this.earTwitchR,
        this.earTwitchVR,
        this.earTwitchTimerR,
        this.earTwitchAmpR
      );
      this.earTwitchR = nextEarR;
      this.earTwitchVR = nextEarVR;
      this.earTwitchTimerR = nextTimerR;
      out.ParamEarTwitchR = nextEarR === 0 ? 0 : 1.2 * Math.tanh(nextEarR / 1.2);

      // 3-Stage Articulated Tail S-Wave Pendulum (BodyAngleX/Z + breath + manual wag / one-shot wag burst)
      const tailWave =
        Math.sin(this.elapsed * 1.35) * 0.14 +
        Math.sin(this.elapsed * 0.68 + 1.1) * 0.06 +
        (out.ParamBreath - 0.5) * 0.12;
      const manualWag = Number.isFinite(out.ParamTailWag)
        ? Math.max(0, Math.min(1, out.ParamTailWag))
        : 0;
      let manualWagTarget = 0;
      let manualWagImpulse = 0;
      if (manualWag > 0.002) {
        this.tailWagPhase += dt * (2.4 + manualWag * 2.4);
        manualWagTarget =
          (Math.sin(this.tailWagPhase) + 0.14 * Math.sin(2 * this.tailWagPhase + 0.45)) *
          manualWag *
          0.95;
        manualWagImpulse = Math.cos(this.tailWagPhase) * manualWag * 12.0;
      }
      let burstEnv = 0;
      let burstTarget = 0;
      let burstImpulse = 0;
      if (this.tailWagBurstRemaining > 0) {
        burstEnv = Math.sin((this.tailWagBurstRemaining / 0.95) * Math.PI);
        this.tailWagBurstPhase += dt * 7.0;
        burstTarget = Math.sin(this.tailWagBurstPhase) * burstEnv * this.tailWagBurstAmp * 1.15;
        burstImpulse = Math.cos(this.tailWagBurstPhase) * burstEnv * this.tailWagBurstAmp * 11.0;
        this.tailWagBurstRemaining = Math.max(0, this.tailWagBurstRemaining - dt);
      }
      const activeWag = Math.min(1, Math.max(manualWag, burstEnv * this.tailWagBurstAmp));
      const tailGravityTarget =
        ((out.ParamBodyAngleZ / 12) * 0.48 + (-out.ParamBodyAngleX / 15) * 0.25 + extGravX * 0.65) * clothMult +
        tailWave * (0.65 + 0.35 * clothMult) +
        manualWagTarget +
        burstTarget;
      const tailImpulse =
        ((-vbx * 0.048 - vbz * 0.052) * 16 - vpx * 8.5 - extImpX * 14) * clothMult +
        manualWagImpulse +
        burstImpulse;
      this.tailChain.stepInto(
        dt,
        tailGravityTarget,
        tailImpulse,
        kMult * (0.78 + activeWag * 0.72),
        dMult * (0.82 - activeWag * 0.14),
        this.stageScratch
      );
      out.ParamTailSway = this.stageScratch[2];

      this.stepBust(dt, out, config, vx, vy, vbx, vbz, vpx, vpy, vpz, extGravX, extGravY, extImpX, extImpY);
    } else {
      // Drop the spring state too, so re-enabling starts from rest instead of a frozen jolt.
      this.bustX = this.bustVX = this.bustY = this.bustVY = 0;
      this.earTwitchL = this.earTwitchVL = this.earTwitchTimerL = 0;
      this.earTwitchR = this.earTwitchVR = this.earTwitchTimerR = 0;
      this.tailWagBurstRemaining = 0;
      this.smoothVx = this.smoothVy = this.smoothVz = this.smoothVbx = this.smoothVbz = 0;
      this.vpxLp = this.vpyLp = this.vpzLp = this.bustFxLp = this.bustFyLp = 0;
      out.ParamEarTwitchL = 0;
      out.ParamEarTwitchR = 0;
      out.ParamHairSideL1 = 0;
      out.ParamHairSideL2 = 0;
      out.ParamHairSideR1 = 0;
      out.ParamHairSideR2 = 0;
      out.ParamBustX = 0;
      out.ParamBustY = 0;
    }

    this.prevAngleX = out.ParamAngleX;
    this.prevAngleY = out.ParamAngleY;
    this.prevAngleZ = out.ParamAngleZ;
    this.prevBodyX = out.ParamBodyAngleX;
    this.prevBodyZ = out.ParamBodyAngleZ;
    this.prevBodyY = out.ParamBodyAngleY;
    this.prevPosX = Number.isFinite(out.ParamBodyPosX) ? out.ParamBodyPosX : 0;
    this.prevPosY = Number.isFinite(out.ParamBodyPosY) ? out.ParamBodyPosY : 0;
    this.prevPosZ = Number.isFinite(out.ParamBodyPosZ) ? out.ParamBodyPosZ : 0;
    this.prevBreath = out.ParamBreath;
    this.prevGazeX = out.ParamEyeBallX;
    this.prevGazeY = out.ParamEyeBallY;
    this.prevEyeOpen = (out.ParamEyeLOpen + out.ParamEyeROpen) * 0.5;

    return out;
  }

  /**
   * Bust physics: an under-damped 2D mass-spring hung from the rib cage.
   *
   * The chest is the moving support; the soft tissue lags behind it. Body/breath velocity is
   * fed in as a driving force (same convention as the hair chains), so steady motion yields a
   * lag offset and stopping releases a decaying ~2 Hz jiggle. Outputs are normalized offsets in
   * rest-pose canvas axes (+Y = down) consumed by the renderer's local mesh-deform field.
   */
  private stepBust(
    dt: number,
    out: ParamValues,
    config: PhysicsConfig,
    vx: number,
    vy: number,
    vbx: number,
    vbz: number,
    vpx = 0,
    vpy = 0,
    vpz = 0,
    extGravX = 0,
    extGravY = 0,
    extImpX = 0,
    extImpY = 0
  ): void {
    const intensity = Number.isFinite(config.bustIntensity) ? Math.max(0, config.bustIntensity) : 1;
    if (intensity <= 0.0001) {
      this.bustX = this.bustVX = this.bustY = this.bustVY = 0;
      out.ParamBustX = 0;
      out.ParamBustY = 0;
      return;
    }
    const soft = Number.isFinite(config.bustSoftness)
      ? Math.max(0.4, Math.min(2, config.bustSoftness))
      : 1;
    const vby = (out.ParamBodyAngleY - this.prevBodyY) / dt;
    const vBreath = (out.ParamBreath - this.prevBreath) / dt;

    const kY = 150 / (soft * soft);
    const kX = 118 / (soft * soft);
    const c = 5.2 / soft;

    // Chest rises with BodyAngleY / BodyPosY / inhale → tissue lags downward (+Y).
    let fy = vby * 2.7 + vBreath * 13 + vy * 0.3 + vpy * 18 + vpz * 11 + extImpY * 22;
    // Chest swings toward +X with BodyAngleX / BodyPosX / +roll → tissue lags toward −X.
    let fx = -vbx * 1.45 - vbz * 1.8 - vx * 0.25 - vpx * 16 - extImpX * 18;
    // Clamp tracker spikes so a single noisy frame can't fling the mesh. Low-pass first so the
    // clamp acts per unit time, not per render frame.
    const lp = 1 - Math.exp(-dt / DRIVE_LOWPASS_TAU);
    this.bustFyLp += (fy - this.bustFyLp) * lp;
    this.bustFxLp += (fx - this.bustFxLp) * lp;
    fy = this.bustFyLp;
    fx = this.bustFxLp;
    const fyMax = kY * 1.4;
    const fxMax = kX * 1.4;
    fy = softClamp(fy, fyMax, 0.7);
    fx = softClamp(fx, fxMax, 0.7);

    // Static gravity sag in the rolled body frame (local gravity gains a +X component).
    const targetX = (out.ParamBodyAngleZ / 12) * 0.22 + extGravX * 0.26;
    const targetY = extGravY * 0.16;

    // Smooth progressive cushion & directional outward air-brake replace the old hard bounce wall
    // so vigorous jumps/turns decelerate softly without a velocity-to-zero snap.
    const steps = Math.max(2, Math.ceil(dt / (1 / 240)));
    const h = dt / steps;
    const bustBrakeStart = 0.80;
    const bustBrakeEnd = 1.55;
    const bustSpringKnee = 1.05;
    const bustSpringCushion = 0.55;

    for (let i = 0; i < steps; i++) {
      // Y axis
      let limitFy = 0;
      let dampY = c;
      const absY = Math.abs(this.bustY);
      if (absY > bustBrakeStart) {
        const signY = this.bustY >= 0 ? 1 : -1;
        const p = Math.min(1, (absY - bustBrakeStart) / (bustBrakeEnd - bustBrakeStart));
        const sp = p * p * (3 - 2 * p);
        const dirW = 0.5 + 0.5 * Math.tanh((this.bustVY * signY) / 1.2);
        dampY = Math.max(dampY, c + (2.2 * Math.sqrt(kY) - c) * sp * dirW);
      }
      const overY =
        this.bustY > bustSpringKnee
          ? this.bustY - bustSpringKnee
          : this.bustY < -bustSpringKnee
            ? this.bustY + bustSpringKnee
            : 0;
      if (overY !== 0) {
        const u = Math.min(1, Math.abs(overY) / bustSpringCushion);
        const effK = kY * 6.0 * u;
        limitFy = -overY * effK;
        const crit = 2 * Math.sqrt(kY + effK);
        dampY = Math.max(dampY, crit - Math.max(0, 2 * Math.sqrt(kY) - c) * (1 - u));
      }
      this.bustVY += (fy + (targetY - this.bustY) * kY + limitFy) * h;
      this.bustVY *= Math.exp(-dampY * h);
      this.bustY += this.bustVY * h;

      // X axis
      let limitFx = 0;
      let dampX = c;
      const absX = Math.abs(this.bustX);
      if (absX > bustBrakeStart) {
        const signX = this.bustX >= 0 ? 1 : -1;
        const p = Math.min(1, (absX - bustBrakeStart) / (bustBrakeEnd - bustBrakeStart));
        const sp = p * p * (3 - 2 * p);
        const dirW = 0.5 + 0.5 * Math.tanh((this.bustVX * signX) / 1.2);
        dampX = Math.max(dampX, c + (2.2 * Math.sqrt(kX) - c) * sp * dirW);
      }
      const overX =
        this.bustX > bustSpringKnee
          ? this.bustX - bustSpringKnee
          : this.bustX < -bustSpringKnee
            ? this.bustX + bustSpringKnee
            : 0;
      if (overX !== 0) {
        const u = Math.min(1, Math.abs(overX) / bustSpringCushion);
        const effK = kX * 6.0 * u;
        limitFx = -overX * effK;
        const crit = 2 * Math.sqrt(kX + effK);
        dampX = Math.max(dampX, crit - Math.max(0, 2 * Math.sqrt(kX) - c) * (1 - u));
      }
      this.bustVX += (fx + (targetX - this.bustX) * kX + limitFx) * h;
      this.bustVX *= Math.exp(-dampX * h);
      this.bustX += this.bustVX * h;
    }
    // Extreme safety guard only against numeric overflow
    this.bustY = Math.max(-2.4, Math.min(2.4, this.bustY));
    this.bustX = Math.max(-2.4, Math.min(2.4, this.bustX));

    // Pendulum arc: a sideways swing also lifts the tissue a little.
    const yArc = this.bustY - 0.12 * this.bustX * this.bustX;
    out.ParamBustX = Math.tanh(this.bustX * intensity);
    out.ParamBustY = Math.tanh(yArc * intensity);
  }
}
