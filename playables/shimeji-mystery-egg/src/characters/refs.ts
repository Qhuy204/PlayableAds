/** Reference turnaround cut-outs (from art-gen sheets, see tools/prep_refs.py) with their
 * content bounding boxes, for silhouette fitting and triplanar texture projection. */
import tabbyFront from '../assets/chars/tabby-front.webp';
import tabbySide from '../assets/chars/tabby-side.webp';
import tabbyBack from '../assets/chars/tabby-back.webp';
import huskyFront from '../assets/chars/husky-front.webp';
import huskySide from '../assets/chars/husky-side.webp';
import huskyBack from '../assets/chars/husky-back.webp';
import penguinFront from '../assets/chars/penguin-front.webp';
import penguinSide from '../assets/chars/penguin-side.webp';
import penguinBack from '../assets/chars/penguin-back.webp';
import refsJson from '../assets/chars/refs.json';

export interface ViewRef { w: number; h: number; x0: number; x1: number; y0: number; y1: number }
export type RefViews = Record<'front' | 'side' | 'back', ViewRef>;

export const REFS = refsJson as unknown as Record<'tabby' | 'husky' | 'penguin', RefViews>;
export const REF_IMG = {
  tabby: { front: tabbyFront, side: tabbySide, back: tabbyBack },
  husky: { front: huskyFront, side: huskySide, back: huskyBack },
  penguin: { front: penguinFront, side: penguinSide, back: penguinBack },
} as const;
