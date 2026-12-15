/**
 * Every tunable lives here: palette, camera, lighting, geometry sizes, quality tiers.
 * Scene units are meters-ish; the egg is 2.6 tall.
 */

export const PALETTE = {
  deepPurple: 0x5421a8,
  royalPurple: 0x7838d8,
  lavender: 0xb998ff,
  pastelPink: 0xf5b8e8,
  cream: 0xfff3df,
  gold: 0xffd34d,
  warmGold: 0xf2a92b,
  skyBlue: 0x658bea,
  magicPink: 0xff72de,
  stone: 0xaaa2cc,
  stoneDark: 0x7f76ad,
  floor: 0x8c6fd6,
  leaf: 0x58b86a,
  leafDark: 0x2f8f57,
} as const;

export const CONFIG = {
  camera: {
    fov: 38,
    near: 0.1,
    far: 90,
    /** Elevation of the view direction above the horizon, degrees. */
    elevation: 6.5,
    target: { x: 0, y: 1.84, z: 0 },
    /** Portrait: fraction of the screen width the pedestal should span. */
    pedestalWidthFit: 0.84,
    /** Minimum world half-height visible at the target plane (keeps UI room). */
    minHalfHeight: 3.35,
    /** Where the egg center sits on screen, fraction from the top. */
    eggScreenY: 0.45,
    /** Landscape: where the egg center sits, fraction from the left. */
    landscapeEggX: 0.36,
  },
  egg: {
    height: 2.6,
    width: 1.8,
    depthScale: 0.975,
    /** Asymmetry of the profile: >0 makes the lower half wider. */
    asymmetry: 0.15,
    radialSegments: 64,
    profileSegments: 44,
    /** Star emblem: height of its center above the egg's base, in egg heights. */
    starHeight: 0.42,
    starOuter: 0.44,
    starInnerRatio: 0.44,
    starGlow: 1.6,
    marble: {
      size: 1024, freq: 0.8, warp: 1.5, seed: [3.1, 0.4, 7.7] as [number, number, number],
      cream: 0xf7ecef, lavender: 0xcd9cf4, purple: 0xa766ee, deep: 0x7d3fd8, pink: 0xf5b2e6,
    },
    rim: { color: 0xe9a0ff, intensity: 0.42, power: 2.8 },
    /** Fracture: seed count (= major fragments in M6) and HDR glow of the crack core. */
    crack: { seeds: 14, glow: 3.2, warp: 0.075, thickness: 0.045, bowl: 0.34 },
    idle: { breathe: 0.012, bounce: 0.035, yaw: 0.16, wobbleDeg: 5.5, wobbleEvery: [2.2, 4.2] as [number, number] },
  },
  pedestal: {
    radius: 1.66,
    innerRadius: 1.26,
    height: 0.62,
    blocks: 14,
    blockGap: 0.075,
    ringRadius: 1.08,
    topY: 0.62,
    /** Height of the egg base in the nest. */
    seatY: 0.54,
  },
  environment: {
    archZ: -3.4,
    columnX: 2.45,
    columnHeight: 3.7,
    floorRadius: 34,
    fog: { color: 0x8f98ec, near: 16, far: 42 },
    sky: { top: 0x2a4cc6, mid: 0x5a86f0, low: 0xb6b0f6 },
  },
  lighting: {
    exposure: 0.86,
    key: { color: 0xfff0d5, intensity: 2.6, pos: [-4.5, 7.5, 6.5] as const },
    fill: { sky: 0xa6b4ff, ground: 0x5a3aa4, intensity: 0.45 },
    rim: { color: 0xffd79a, intensity: 2.2, pos: [2.4, 5.5, -6] as const },
    rim2: { color: 0xff9be6, intensity: 1.4, pos: [-3.2, 3.2, -5] as const },
    ringGlow: { color: 0xffb54a, intensity: 1.3, distance: 3.4 },
    envIntensity: 0.28,
  },
  bloom: { strength: 0.8, radius: 0, threshold: 3.6, mipFactors: [1.0, 0.7, 0.3, 0.08, 0.0] },
  quality: {
    high: { pixelRatio: 2, bloom: true, dof: true, shadows: true, shadowMap: 1024, particles: 1, marbleSize: 1024, slimeRes: 44, dofPasses: 4, dofScale: 1 / 3 },
    medium: { pixelRatio: 1.5, bloom: true, dof: true, shadows: true, shadowMap: 512, particles: 0.6, marbleSize: 512, slimeRes: 36, dofPasses: 2, dofScale: 1 / 4 },
    low: { pixelRatio: 1, bloom: false, dof: false, shadows: false, shadowMap: 0, particles: 0.3, marbleSize: 512, slimeRes: 28, dofPasses: 0, dofScale: 1 / 4 },
    /** Phones never go above this tier: high keeps the GPU at full load, heats the device and
     *  then thermal throttling makes it lag (seen on an iPhone 15 Pro Max). */
    mobileMaxTier: 'medium' as QualityTier,
    /** Render-pixel ceiling per tier (drawing-buffer px); the pixel ratio shrinks to fit. */
    maxPixels: { high: 2_400_000, medium: 950_000, low: 600_000 } as Record<QualityTier, number>,
    /** Adaptive quality: mean of (rendered-frame interval / pacer target) over a window. */
    downgradeAboveRatio: 1.25,
    upgradeBelowRatio: 1.06,
    /** No upgrade for this long after a downgrade. */
    upgradeBlockSec: 20,
    windowSec: 2,
  },
  /** Frame pacing. The display may refresh at 120 Hz (ProMotion) but the ad never needs more than
   *  60; when nothing moves fast (no touch, no tween running) the idle scene drops to 30 fps. */
  fps: { active: 60, calm: 30, calmAfterInputSec: 2.5 },
  sparkles: { near: 70, far: 90 },
  /** Background depth of field: blur buffer scale and spread in buffer texels. */
  dof: { scale: 1 / 3, spread: 0.9 },
  /** Near floor (sharp) fades out with distance; the far floor lives in the blurred background. */
  floor: { nearOpacity: 0.5, farOpacity: 0.66, fadeStart: 3.2, fadeEnd: 8 },
} as const;

/** Layer for everything drawn in the blurred background pass (sky, arch, reflections). */
export const LAYER_BG = 1;

export type QualityTier = 'high' | 'medium' | 'low';
