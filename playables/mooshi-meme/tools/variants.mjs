/**
 * The ten meme playables. Each hatches one meme per success tool (hammer, wand, feather): three
 * memes picked at random from the pool, with a fixed seed so the ten builds are reproducible.
 * Re-roll by changing SEED; the picks are printed by `node tools/variants.mjs`.
 */

/** Green-screen clips. Crop is the padded subject envelope across the loop: x, y, width, height.
 *  size (vh) and bottom (%) balance each clip's visual weight and seat its feet on the pedestal. */
export const MEMES = {
  'scream-marmot': { title: 'AHHHHH!!!', subtitle: 'Screaming marmot', crop: [.25, .26, .43, .53], size: 29.5, bottom: 38.5 },
  'cat-clapping': { title: 'Bravo!', subtitle: 'Clapping cat', crop: [.01, .20, .83, .67], size: 30, bottom: 37.5 },
  'empty-bowl': { title: 'Feed me!', subtitle: 'Cat with an empty bowl', crop: [.16, .32, .71, .51], size: 27, bottom: 38 },
  'kitten-squad': { title: 'So fancy!', subtitle: 'Kitten squad', crop: [.01, .40, .99, .39], size: 24, bottom: 39 },
  'cat-dance-crew': { title: 'Dance time!', subtitle: 'Cat dance crew', crop: [0, .31, 1, .50], size: 24.5, bottom: 39 },
  'dancing-dog': { title: 'Woof woof!', subtitle: 'Dancing dog', crop: [.27, .36, .43, .32], size: 26, bottom: 39 },
};

export const TOOLS = ['hammer', 'wand', 'feather'];
const SEED = 20261214;
const COUNT = 10;

/** mulberry32: small seeded PRNG. */
function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Ten variants v01..v10, no two with the same set of three memes. */
export function variants() {
  const rand = rng(SEED);
  const keys = Object.keys(MEMES);
  const seen = new Set();
  const out = [];
  while (out.length < COUNT) {
    const pool = [...keys];
    for (let i = pool.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [pool[i], pool[j]] = [pool[j], pool[i]]; }
    const pick = pool.slice(0, TOOLS.length);
    const set = [...pick].sort().join('+');
    if (seen.has(set)) continue;
    seen.add(set);
    const id = `v${String(out.length + 1).padStart(2, '0')}`;
    out.push({ id, memes: Object.fromEntries(TOOLS.map((t, i) => [t, pick[i]])) });
  }
  return out;
}

if (process.argv[1] && import.meta.url.endsWith(process.argv[1].replace(/\\/g, '/').split('/').pop())) {
  for (const v of variants()) console.log(v.id, TOOLS.map((t) => `${t}=${v.memes[t]}`).join('  '));
}
