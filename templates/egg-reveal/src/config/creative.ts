/**
 * Creative configuration — the ONLY file to edit when making a new playable from this template.
 *
 * Mode 1: Shimeji sprites (default below)
 *   Replace the sprite folders in src/assets/pets/{tabby,husky,penguin}/ and update `names` + `hint`.
 *
 * Mode 2: Green-screen video (1 shared video OR 3 videos — one per winning tool)
 *   Drop .mp4 file(s) into src/assets/video/, import them, and export:
 *     import clip from '../assets/video/my-clip.mp4';
 *     const main = { key: 'main', data: clip, title: 'Surprise!', subtitle: 'My character', crop: [0, 0, 1, 1], size: 28, bottom: 39 };
 *     export const CREATIVE: CreativeConfig = {
 *       mode: 'video', id: 'my-creative', hint: 'hammer',
 *       clips: { hammer: main, wand: main, feather: main },
 *     };
 */
import { PET_FRAMES } from '../assets/pets/index.ts';
import type { CreativeConfig } from './creative-types.ts';

export const CREATIVE: CreativeConfig = {
  mode: 'shimeji',
  id: 'egg-reveal-template',
  hint: typeof __SHIMEJI_VARIANT__ === 'undefined' ? 'hammer' : __SHIMEJI_VARIANT__.hint,
  names: typeof __SHIMEJI_VARIANT__ === 'undefined'
    ? { tabby: 'Brown Tabby Cat', husky: 'Husky', penguin: 'Penguin Noel' }
    : __SHIMEJI_VARIANT__.names,
  frames: PET_FRAMES,
};
