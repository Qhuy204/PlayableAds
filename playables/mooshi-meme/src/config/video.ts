/**
 * Success videos: one meme per success tool. Which memes a build carries is decided by its
 * variant (tools/variants.mjs); tools/build.mjs writes memes.gen.ts for each variant.
 */
import { CLIPS, VARIANT } from './memes.gen.ts';

export type SuccessTool = 'hammer' | 'wand' | 'feather';
export interface HatchClip {
  /** Meme id (file name in src/assets/memes). */
  key: string;
  /** The mp4, base64-encoded into the bundle. */
  data: string;
  title: string;
  subtitle: string;
  crop: [number, number, number, number];
  size: number;
  bottom: number;
}

export const VIDEO_BY_TOOL: Record<SuccessTool, HatchClip> = CLIPS;
export { VARIANT };
