/* Optional: this project's own parts for the lane battle engine (tier 2: preset plus one swapped part).
 * Register a part here and name it in config.json "parts"; the rest of the engine is untouched.
 * Each part gets `api` (api.G is the live state; api.CFG, api.spawn, api.castSpell, api.hurtUnit, api.hurtTower,
 * api.play, api.finish, api.waypoint, api.laneOf, api.canDrop, api.oppMain, api.myMain, api.hint ...).
 *
 * window.PRESET_PARTS = {
 *   move: {
 *     // units hop forward in bursts, as the recording's do
 *     hop: function (u, dt, api) {
 *       u.hopT = (u.hopT || 0) + dt;
 *       const k = Math.sin(u.hopT * 8) > 0 ? 1.6 : 0.3, w = api.waypoint(u, u.tgt.x, u.tgt.y);
 *       const dx = w.x - u.x, dy = w.y - u.y, d = Math.hypot(dx, dy) || 1, sp = u.C.speed * k;
 *       u.x += (dx / d) * Math.min(d, sp * dt); u.y += (dy / d) * Math.min(d, sp * dt);
 *       u.vx = (dx / d) * sp; u.vy = (dy / d) * sp;
 *     },
 *   },
 * };
 */
window.PRESET_PARTS = window.PRESET_PARTS || {};
