/**
 * Everything tunable about the Pet Fusion playable: roster, fusion table, copy, timings.
 */
export const ROSTER = ['fox', 'wizard', 'husky', 'santa', 'pom', 'berry', 'cat', 'bee'] as const;
export type RosterPet = (typeof ROSTER)[number];

/** Pet presentation data: display name + the asset file base name (src/assets/pets/<name>.webp). */
export const PETS: Record<string, { label: string; wild?: boolean }> = {
  fox: { label: 'Fox' },
  wizard: { label: 'Wizard' },
  husky: { label: 'Husky' },
  santa: { label: 'Santa' },
  pom: { label: 'Pom' },
  berry: { label: 'Berry' },
  cat: { label: 'Cat' },
  bee: { label: 'Bee' },
  foxcat: { label: 'Foxcat' },
  huskipom: { label: 'Huskipom' },
  wizardberry: { label: 'Wizberry' },
  santabee: { label: 'Santabee' },
  bunny: { label: 'Bunny', wild: true },
  capybara: { label: 'Capybara', wild: true },
  panda: { label: 'Panda', wild: true },
};

/** Featured fusions -> bespoke hybrids (key = the two roster ids sorted, joined with '+'). */
export const FUSION_TABLE: Record<string, string> = {
  'cat+fox': 'foxcat',
  'husky+pom': 'huskipom',
  'berry+wizard': 'wizardberry',
  'bee+santa': 'santabee',
};
/** Honest fallback: pairs without bespoke art hatch a wild pet the real app actually has. */
export const WILD_RESULTS = ['bunny', 'capybara', 'panda'] as const;

export const spec = {
  name: 'Mooshi: Shimeji Pets',
  playUrl: 'https://play.google.com/store/apps/details?id=com.androidapp.mooshi.ah_shimeji.my_screen_pet',
  iosUrl: '',
  slotCount: 2,
  fuseSec: 3.2, // swirl + flash + egg drop
  hatchTaps: 5,
  revealSec: 2.2,
  roamSec: 3.0, // pet wanders the home screen before endcard
  maxPlaySec: 30,
  idleEndcardSec: 10, // untouched ad -> bare endcard
  copy: {
    headline: 'Pet Fusion Lab',
    instruct: 'Pick 2 pets to FUSE a new one!',
    fuseButton: 'FUSE',
    hatchHint: 'Tap the egg!',
    alive: 'It lives on your screen!',
    endcardTagline: 'Fuse & hatch cute pets on your home screen',
    install: 'PLAY FREE',
    replay: 'Fuse again',
  },
} as const;

export type Spec = typeof spec;
