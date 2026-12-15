/** Every on-screen line. `*text*` marks the emphasized part (coloured). */
import { CREATIVE } from './creative.ts';
import type { ToolId } from '../world/Tools.ts';

export const COPY = {
  headline: ['Can you hatch', 'this egg?'] as [string, string],
  chooseTool: 'Choose your *tool!*',
  idleNudge: 'Tap a tool!',
  idleTease: 'Who is inside?',
  instruction: {
    hammer: 'Keep *tapping!*',
    axe: 'Swipe to *chop!*',
    bomb: 'Drag the bomb *to the egg!*',
    wand: 'Hold to *cast magic!*',
    feather: '*Tickle* the egg!',
    ice: 'Drag the ice *to the egg!*',
  } satisfies Record<ToolId, string>,
  result: {
    hammer: 'You hatched it!',
    wand: 'Rare character *unlocked!*',
    feather: 'Secret character *unlocked!*',
    axe: 'Oops! Too *powerful!*',
    bomb: 'That was a *bad idea!*',
    ice: 'Too cold *to hatch!*',
  } satisfies Record<ToolId, string>,
  rarity: { common: 'COMMON', rare: 'RARE', secret: 'SECRET' },
  charName: CREATIVE.mode === 'shimeji' ? CREATIVE.names : { tabby: 'Brown Tabby Cat', husky: 'Husky', penguin: 'Penguin Noel' },
  discoverMore: 'Discover more *characters!*',
  success: { title: 'YOU HATCHED IT!', rare: 'RARE CHARACTER UNLOCKED!', secret: 'SECRET CHARACTER UNLOCKED!', sub: 'Discover more characters!', cta: 'INSTALL NOW' },
  fail1: { title: 'HATCH FAILED!', sub: 'Wrong tool! *Try another one!*', cta: 'TRY AGAIN' },
  fail2: { title: 'SO CLOSE!', sub: "Can you discover what's inside?", line: 'More eggs. More characters. More surprises.', cta: 'INSTALL NOW' },
};

/** "Swipe to *chop!*" -> safe HTML with the emphasized span. */
export function richText(s: string): string {
  const esc = s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  return esc.replace(/\*([^*]+)\*/g, '<em>$1</em>');
}
