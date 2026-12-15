import { VARIANT, VIDEO_BY_TOOL } from './video.ts';
import type { CreativeConfig, SuccessTool } from './creative-types.ts';

// One shuffled, balanced assignment for v01-v10; stable across builds and reloads.
const HINT_BY_VARIANT: readonly SuccessTool[] = [
  'hammer', 'feather', 'hammer', 'feather', 'wand', 'wand', 'wand', 'feather', 'hammer', 'wand',
];

export const CREATIVE: CreativeConfig = {
  mode: 'video',
  id: VARIANT,
  hint: HINT_BY_VARIANT[Number(VARIANT.slice(1)) - 1] ?? 'hammer',
  clips: VIDEO_BY_TOOL,
};
