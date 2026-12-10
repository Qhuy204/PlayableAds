/* Optional: this project's own parts for the survivor preset engine (tier 2: preset plus one swapped part).
 * Register a part here and name it in config.json "parts"; the rest of the engine is untouched.
 * Each part gets `api` (api.G is the live state; api.CFG, api.POLY, api.clampTo, api.addEnemy, api.spawnEdge,
 * api.hitEnemy, api.hurtHero, api.addWaves, api.startEnding, api.finish, api.openSpot ...).
 *
 * window.PRESET_PARTS = {
 *   move: {
 *     // enemies circle the hero before they close in, as the recording's bats do
 *     circleIn: function (e, dt, api) {
 *       const h = api.G.hero, dx = h.x - e.x, dy = h.y - e.y, d = Math.hypot(dx, dy) || 1;
 *       const k = d > 260 ? 0.6 : 1, side = d > 260 ? 0.8 : 0;
 *       e.vx = (dx / d * k - dy / d * side) * e.sp;
 *       e.vy = (dy / d * k + dx / d * side) * e.sp;
 *       e.x += e.vx * dt; e.y += e.vy * dt;
 *     },
 *   },
 * };
 */
window.PRESET_PARTS = window.PRESET_PARTS || {};
