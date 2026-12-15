import { VIDEO_HATCH } from './video.ts';
import type { CreativeConfig } from './creative-types.ts';

const clip = { key: 'main', ...VIDEO_HATCH };

export const CREATIVE: CreativeConfig = {
  mode: 'video',
  id: 'mooshi-kitten-dance',
  hint: 'wand',
  clips: { hammer: clip, wand: clip, feather: clip },
};
