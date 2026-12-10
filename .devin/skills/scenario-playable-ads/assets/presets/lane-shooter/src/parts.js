/* Optional: this project's own parts for the preset engine (tier 2: preset plus one swapped part).
 * Register a part (or an item kind) here and name it in config.json; the rest of the engine is untouched.
 * Each part gets `api` (api.G is the live state; api.CFG, api.proj, api.boost, api.maxU, api.setCount, api.firePower,
 * api.spawnEnemy, api.damage, api.explode, api.finish, api.nextItem, api.steerNext ...).
 *
 * window.PRESET_PARTS = {
 *   // tap the left or right half to switch lanes instead of dragging (the recording's squad hops between lanes)
 *   input: {
 *     tapLanes: {
 *       down: function (x, y, api) { api.G.tu = x < api.CFG.world.w / 2 ? -0.5 : 0.5; },
 *       move: function () {},
 *       up: function () {},
 *       hint: function (api) { const s = api.steerNext(); return s ? { side: Math.sign(s.betterU - api.G.u), amount: 1 } : null; },
 *     },
 *   },
 *   // a new road item: a turret that shoots back (kinds: init, steer, hitTest, hit, pass, draw, optional update)
 *   kinds: { turret: { init: ..., steer: ..., hitTest: ..., hit: ..., pass: ..., draw: ... } },
 * };
 */
window.PRESET_PARTS = window.PRESET_PARTS || {};
