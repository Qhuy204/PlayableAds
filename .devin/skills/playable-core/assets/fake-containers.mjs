/**
 * Stand-ins for ad-network containers, for local QA.
 *
 * A fake container proves the wiring (which call is made, when the ad starts and pauses).
 * It does not prove that a network accepts the build: run the network's own preview tool too.
 *
 * Playwright:
 *   import { fakeContainerScript, EXTERNAL_STUBS } from '.../fake-containers.mjs';
 *   await context.addInitScript({ content: fakeContainerScript('unity') });
 *   for (const [url, body] of Object.entries(EXTERNAL_STUBS))
 *     await context.route(url, (r) => r.fulfill({ contentType: 'text/javascript', body }));
 *   ...
 *   const calls = await page.evaluate(() => window.__adCalls);
 *   await page.evaluate(() => window.__adFake.setViewable(false));
 *
 * Every fake records the calls it receives in window.__adCalls (array of strings).
 */

export const EXITAPI_URL = 'https://tpc.googlesyndication.com/pagead/gadgets/html5/api/exitapi.js';
export const TIKTOK_SDK_URL =
  'https://sf16-muse-va.ibytedtos.com/obj/union-fe-nc-i18n/playable/sdk/playable-sdk.js';

const BASE = `window.__adCalls = window.__adCalls || []; window.__adFake = window.__adFake || {};\n`;

const FB = `window.FbPlayableAd = { onCTAClick: function () { window.__adCalls.push('FbPlayableAd.onCTAClick'); } };\n`;

const EXIT_STUB = `window.ExitApi = { exit: function () { window.__adCalls.push('ExitApi.exit'); } };\n`;

const TIKTOK_STUB = `window.openAppStore = function () { window.__adCalls.push('openAppStore'); };\n`;

/** The two scripts a build may load from the network. Serve these bodies instead, so QA stays offline. */
export const EXTERNAL_STUBS = {
  [EXITAPI_URL]: BASE + EXIT_STUB,
  [TIKTOK_SDK_URL]: BASE + TIKTOK_STUB,
};

function mraid(readyDelay, viewableDelay) {
  return `
(function () {
  var listeners = {}, state = 'loading', viewable = false;
  function fire(name, a, b) { (listeners[name] || []).slice().forEach(function (h) { h(a, b); }); }
  window.mraid = {
    getVersion: function () { return '3.0'; },
    getState: function () { return state; },
    getPlacementType: function () { return 'interstitial'; },
    isViewable: function () { return viewable; },
    getMaxSize: function () { return { width: window.innerWidth || 0, height: window.innerHeight || 0 }; },
    addEventListener: function (name, h) { (listeners[name] = listeners[name] || []).push(h); },
    removeEventListener: function (name, h) {
      listeners[name] = (listeners[name] || []).filter(function (x) { return x !== h; });
    },
    open: function (url) { window.__adCalls.push('mraid.open'); window.__adFake.openUrl = url; },
    close: function () { window.__adCalls.push('mraid.close'); },
    expand: function () {}, useCustomClose: function () {}
  };
  window.__adFake.setViewable = function (v) {
    viewable = !!v; fire('viewableChange', viewable); fire('exposureChange', viewable ? 100 : 0);
  };
  setTimeout(function () { state = 'default'; fire('ready'); }, ${readyDelay});
  setTimeout(function () { window.__adFake.setViewable(true); }, ${viewableDelay});
})();
`;
}

function mintegral(viewableDelay) {
  return `
(function () {
  function call(name, alt) {
    var f = window[name] || window[alt];
    if (typeof f === 'function') f();
  }
  window.gameReady = function () {
    window.__adCalls.push('gameReady');
    setTimeout(function () { call('gameStart', 'mintGameStart'); }, ${viewableDelay});
  };
  window.install = function () { window.__adCalls.push('install'); };
  window.gameEnd = function () { window.__adCalls.push('gameEnd'); };
  window.gameRetry = function () { window.__adCalls.push('gameRetry'); };
  window.__adFake.setViewable = function (v) {
    if (v) call('gameStart', 'mintGameStart'); else call('gameClose', 'mintGameClose');
  };
})();
`;
}

const OPEN_STUB = `window.open = function (url) { window.__adCalls.push('window.open'); window.__adFake.openUrl = url; return null; };\n`;

/**
 * @param {'preview'|'meta'|'moloco'|'google'|'tiktok'|'applovin'|'unity'|'mraid'|'mintegral'} network
 * @param {{ readyDelay?: number, viewableDelay?: number, inlineExternal?: boolean }} [opts]
 *   readyDelay / viewableDelay: ms before the fake MRAID container reports ready and viewable
 *   (viewableDelay is also the Mintegral gameStart delay). inlineExternal: define ExitApi /
 *   openAppStore in the init script itself instead of through EXTERNAL_STUBS routing.
 * @returns {string} JavaScript source to run before the page's own scripts
 */
export function fakeContainerScript(network, opts = {}) {
  const readyDelay = opts.readyDelay ?? 600;
  const viewableDelay = opts.viewableDelay ?? 2500;
  // Every fake stubs window.open, so a stray call is recorded instead of opening a tab.
  const base = BASE + OPEN_STUB;
  switch (network) {
    case 'preview':
      return base;
    case 'meta':
    case 'moloco':
      return base + FB;
    case 'google':
      return base + (opts.inlineExternal ? EXIT_STUB : '');
    case 'tiktok':
      return base + (opts.inlineExternal ? TIKTOK_STUB : '');
    case 'applovin':
    case 'unity':
    case 'mraid':
      return base + mraid(readyDelay, viewableDelay);
    case 'mintegral':
      return base + mintegral(viewableDelay);
    default:
      throw new Error(`fake-containers: unknown network "${network}"`);
  }
}
