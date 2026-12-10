/* Optional: this project's own parts for the preset engine (tier 2: preset plus one swapped part).
 * Register a part here and name it in config.json "parts"; the rest of the engine is untouched.
 * Each part gets `api` (api.G is the live state; api.CFG, api.at, api.place, api.addEnemy, api.damage, api.finish ...).
 *
 * window.PRESET_PARTS = {
 *   move: {
 *     // enemies stop for 0.6 s at every 300 px of path, as the recording's do
 *     stopAndGo: function (e, dt, api) {
 *       e.wait = (e.wait || 0) - dt;
 *       if (e.wait > 0) { e.vx = e.vy = 0; return; }
 *       const before = e.d;
 *       e.d += e.E.speed * dt;
 *       if (Math.floor(e.d / 300) > Math.floor(before / 300)) e.wait = 0.6;
 *       api.place(e);
 *       e.vx = e.tx * e.E.speed; e.vy = e.ty * e.E.speed;
 *     },
 *   },
 * };
 */
window.PRESET_PARTS = window.PRESET_PARTS || {};
