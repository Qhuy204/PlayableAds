import { PET_FRAMES } from '../assets/pets/index.ts';
import type { CreativeConfig } from './creative-types.ts';

export const CREATIVE: CreativeConfig = {
  mode: 'shimeji',
  id: 'shimeji-mystery-egg',
  hint: typeof __SHIMEJI_VARIANT__ === 'undefined' ? 'hammer' : __SHIMEJI_VARIANT__.hint,
  names: typeof __SHIMEJI_VARIANT__ === 'undefined'
    ? { tabby: 'Brown Tabby Cat', husky: 'Husky', penguin: 'Penguin Noel' }
    : __SHIMEJI_VARIANT__.names,
  frames: PET_FRAMES,
};
