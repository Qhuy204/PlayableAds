/* Optional: this project's own parts for the preset engine (tier 2: preset plus one swapped part).
 * Register a part (or an item kind) here and name it in config.json; the rest of the engine is untouched.
 * Each part gets `api` (api.G is the live state; api.CFG, api.proj, api.zOf, api.setCount, api.finish ...).
 *
 * window.PRESET_PARTS = {
 *   // tap the left or right half instead of dragging (the recording's runner switches lanes on a tap)
 *   input: {
 *     tapLanes: {
 *       down: function (x, y, api) { api.G.tu = x < api.CFG.world.w / 2 ? -0.5 : 0.5; },
 *       move: function () {},
 *       up: function () {},
 *       hint: function (api) { const n = api.nextItem(); return n ? { side: Math.sign(api.KINDS[n.kind].steer(n).betterU), amount: 1 } : null; },
 *     },
 *   },
 *   // a new obstacle: a magnet that pulls the crowd to one side (kinds: steer, pass, draw, optional init)
 *   kinds: { magnet: { steer: ..., pass: ..., draw: ... } },
 * };
 */
window.PRESET_PARTS = window.PRESET_PARTS || {};
