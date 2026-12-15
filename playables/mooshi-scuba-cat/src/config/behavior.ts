/**
 * What the creative does for a viewer who waits instead of playing, per ad network.
 *
 * The ad network's SDK owns the close button, when it appears and any reward: nothing here delays,
 * hides or resets it. The creative only decides how it invites play: Idle Hint -> Attract Mode ->
 * Interactive Gameplay, and the viewer takes over the moment they touch a tool.
 *
 * Timings are starting points for A/B tests, not network rules. Hard rules that do apply:
 *  - AppLovin: the playable's timers start at the first interaction, so an untouched visit never
 *    ends itself (no idle end card there, whatever the setting).
 *  - Google: no sound before the first interaction (SoundFx unlocks only on a touch).
 *  - Every network: no automatic store redirect; only an install button opens the store, and a
 *    TRY AGAIN button always replays (never redirects).
 */
export type Network = 'google' | 'applovin' | 'meta' | 'tiktok' | 'unity' | 'preview';

export const NETWORK: Network = typeof __PLAYABLE_BUILD__ === 'string' ? (__PLAYABLE_BUILD__ as Network) : 'preview';

const BASE = {
  /** Untouched opening, seconds since the playable is ready. */
  firstHintSec: 2.5,      // the glove points at the tool to pick
  wobbleSec: 3,           // the egg wobbles on its own
  enhancedHintSec: 5,     // the tool glows, text nudge
  shakeSec: 12,           // the egg shakes hard and glows from inside
  teaseSec: 15,           // a character's silhouette shows through the shell
  /** Playing, then stopped: the glove comes back after this many seconds. */
  gameplayIdleSec: 4,
  /** Untouched visit ends on the neutral end card. Off by default: the attract mode keeps looping
   *  and the network's own close button handles the viewer who only waits. */
  idleEndCard: false,
  idleEndCardSec: 20,
};

const PER_NETWORK: Partial<Record<Network, Partial<typeof BASE>>> = {
  google: {},
  applovin: {},
};

export const BEHAVIOR = { ...BASE, ...PER_NETWORK[NETWORK] };
// AppLovin: never end an untouched visit, even if a test variant turns the idle end card on.
if (NETWORK === 'applovin') BEHAVIOR.idleEndCard = false;
