/* Optional: this project's own parts for the preset engine (tier 2: preset plus one swapped part).
 * Register a part here and name it in config.json "parts"; the rest of the engine is untouched.
 * Each part gets `api` (api.G is the live state, api.B the board model; api.CFG, api.L, api.center, api.cellAt,
 * api.adjacent, api.neighbour, api.movable, api.trySwap, api.kindAt, api.runLen, api.later, api.fx ...).
 * A board part (swap, match, gravity, specials) must be pure on the board it is given: the solver calls it on clones.
 *
 * window.PRESET_PARTS = {
 *   input: {
 *     // the recording's game only takes two taps (no drag): tap a piece, then a neighbour
 *     tapTwo: {
 *       down: function (x, y, api) {
 *         const G = api.G, i = api.cellAt(x, y);
 *         if (i < 0 || !api.movable(i)) return void (G.sel = -1);
 *         if (G.sel >= 0 && api.adjacent(G.sel, i)) return api.trySwap(G.sel, i);
 *         G.sel = G.sel === i ? -1 : i;
 *       },
 *       hint: function (api) {
 *         const h = api.G.hint;
 *         return h ? { from: api.center(h.a), to: api.center(h.b) } : null;
 *       },
 *     },
 *   },
 * };
 */
window.PRESET_PARTS = window.PRESET_PARTS || {};
