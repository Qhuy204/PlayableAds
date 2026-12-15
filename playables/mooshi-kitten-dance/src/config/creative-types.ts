import type { CharacterId } from '../characters/Character.ts';

export type SuccessTool = 'hammer' | 'wand' | 'feather';
export type PetFramesMap = Record<string, Record<number, string>>;

export interface VideoClipConfig {
  /** Unique clip key within this creative (e.g. 'main' or 'scream-marmot'). */
  key: string;
  /** The mp4, base64-encoded into the bundle by esbuild. */
  data: string;
  title: string;
  subtitle: string;
  /** Normalized green-screen subject envelope [x, y, width, height]. Defaults to [0, 0, 1, 1]. */
  crop?: [number, number, number, number];
  /** Target portrait height in vh (default 28). */
  size?: number;
  /** Vertical pedestal anchor in % from bottom (default 39). */
  bottom?: number;
}

export type CreativeConfig =
  | {
      mode: 'shimeji';
      id: string;
      hint: SuccessTool;
      names: Record<CharacterId, string>;
      frames: PetFramesMap;
    }
  | {
      mode: 'video';
      id: string;
      hint: SuccessTool;
      clips: Record<SuccessTool, VideoClipConfig>;
    };
