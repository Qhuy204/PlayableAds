#!/usr/bin/env node
/**
 * Self-test for assets/adapter.ts against assets/fake-containers.mjs. No browser, no dependencies.
 *
 *   node selftest-adapter.mjs [path/to/adapter.ts]
 *
 * Needs Node >= 22.18 (it imports the .ts file directly; Node strips the types).
 * Run it after editing the adapter or the fakes. Pass the project's own copy of the adapter
 * to test that copy instead of the skill's reference file.
 *
 * It proves the adapter's wiring against stand-ins. It does not prove a network accepts a build.
 */
import { pathToFileURL, fileURLToPath } from 'node:url';
import path from 'node:path';
import { fakeContainerScript } from '../assets/fake-containers.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const adapterPath = path.resolve(process.argv[2] ?? path.join(here, '../assets/adapter.ts'));
const { createAdapter, NETWORKS } = await import(pathToFileURL(adapterPath).href);

const STORE = { ios: 'https://apps.apple.com/app/id0000000000', android: 'https://play.google.com/store/apps/details?id=com.example.app' };
const READY = 10;
const VIEWABLE = 40;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

let failed = 0;
let passed = 0;
function check(name, ok, detail = '') {
  if (ok) passed += 1;
  else failed += 1;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok || !detail ? '' : `  (${detail})`}`);
}

/** A minimal window + document, with the fake container for `network` installed. */
function host(network, { container = true, ua = 'Mozilla/5.0 (Linux; Android 14)' } = {}) {
  const docListeners = {};
  const document = {
    visibilityState: 'visible',
    addEventListener(name, h) {
      (docListeners[name] = docListeners[name] || []).push(h);
    },
    setVisible(v) {
      this.visibilityState = v ? 'visible' : 'hidden';
      (docListeners.visibilitychange || []).forEach((h) => h());
    },
  };
  const window = { navigator: { userAgent: ua, maxTouchPoints: 5 }, innerWidth: 390, innerHeight: 844 };
  window.__adCalls = [];
  window.__adFake = {};
  if (container) {
    const src = fakeContainerScript(network, { readyDelay: READY, viewableDelay: VIEWABLE, inlineExternal: true });
    new Function('window', 'setTimeout', src)(window, setTimeout);
  } else {
    window.open = () => window.__adCalls.push('window.open');
  }
  globalThis.window = window;
  globalThis.document = document;
  return { window, document };
}

function make(network, hostOpts) {
  const h = host(network, hostOpts);
  const events = [];
  const adapter = createAdapter({
    network,
    store: STORE,
    onPause: () => events.push('pause'),
    onResume: () => events.push('resume'),
  });
  let starts = 0;
  return { ...h, adapter, events, start: () => (starts += 1), starts: () => starts, calls: () => h.window.__adCalls };
}

const CTA = {
  preview: 'window.open',
  meta: 'FbPlayableAd.onCTAClick',
  moloco: 'FbPlayableAd.onCTAClick',
  google: 'ExitApi.exit',
  tiktok: 'openAppStore',
  applovin: 'mraid.open',
  unity: 'mraid.open',
  mraid: 'mraid.open',
  mintegral: 'install',
};
const GATED = ['applovin', 'unity', 'mraid', 'mintegral'];
const GUARDED = ['applovin', 'unity', 'mraid'];

check('adapter exports every network the fakes cover', Object.keys(CTA).every((n) => NETWORKS.includes(n)) && NETWORKS.length === Object.keys(CTA).length);

for (const network of Object.keys(CTA)) {
  const t = make(network);
  t.adapter.whenReady(t.start);

  if (GATED.includes(network)) {
    check(`${network}: nothing starts before the container says viewable`, t.starts() === 0 && !t.adapter.started);
    await sleep(VIEWABLE + 30);
    check(`${network}: starts once viewable`, t.starts() === 1 && t.adapter.started, `starts=${t.starts()}`);
    t.window.__adFake.setViewable(false);
    check(`${network}: pauses when the container hides the ad`, t.adapter.paused && t.events.at(-1) === 'pause');
    t.window.__adFake.setViewable(true);
    check(`${network}: resumes when shown again`, !t.adapter.paused && t.events.at(-1) === 'resume' && t.starts() === 1);
  } else {
    check(`${network}: starts at once`, t.starts() === 1 && t.adapter.started);
  }
  if (network === 'mintegral') check('mintegral: gameReady called on whenReady', t.calls()[0] === 'gameReady');

  t.document.setVisible(false);
  check(`${network}: pauses on visibilitychange hidden`, t.adapter.paused && t.events.at(-1) === 'pause');
  t.document.setVisible(true);
  check(`${network}: resumes on visibilitychange visible`, !t.adapter.paused && t.events.at(-1) === 'resume');

  if (GUARDED.includes(network)) {
    const held = t.adapter.install();
    check(`${network}: first tap never opens the store`, held === false && !t.calls().includes(CTA[network]));
    const second = t.adapter.install();
    check(`${network}: second tap on the CTA opens the store`, second === true && t.calls().includes(CTA[network]));
    check(`${network}: mraid.open receives the Android store URL`, t.window.__adFake.openUrl === STORE.android, String(t.window.__adFake.openUrl));
  } else {
    const ok = t.adapter.install();
    check(`${network}: install() calls ${CTA[network]}`, ok === true && t.calls().includes(CTA[network]), t.calls().join(','));
  }
  const before = t.calls().filter((c) => c === CTA[network]).length;
  t.adapter.install();
  check(`${network}: a double tap fires the CTA once`, t.calls().filter((c) => c === CTA[network]).length === before);
  if (network !== 'preview') check(`${network}: never calls window.open`, !t.calls().includes('window.open'));

  t.adapter.finish();
  t.adapter.finish();
  t.adapter.retry();
  if (network === 'mintegral') {
    check('mintegral: gameEnd once per round, gameRetry on replay', t.calls().filter((c) => c === 'gameEnd').length === 1 && t.calls().includes('gameRetry'), t.calls().join(','));
  }
}

// A touch before the CTA satisfies the first-tap guard.
{
  const t = make('unity');
  t.adapter.whenReady(t.start);
  await sleep(VIEWABLE + 30);
  t.adapter.interaction();
  check('unity: after a gameplay touch the first CTA tap opens the store', t.adapter.install() === true && t.calls().includes('mraid.open'));
}

// iOS store URL.
{
  const t = make('applovin', { ua: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)' });
  t.adapter.whenReady(t.start);
  await sleep(VIEWABLE + 30);
  t.adapter.interaction();
  t.adapter.install();
  check('applovin: mraid.open receives the iOS store URL on iPhone', t.window.__adFake.openUrl === STORE.ios, String(t.window.__adFake.openUrl));
}

// MRAID container that is already ready and viewable when the ad loads.
{
  const t = make('applovin');
  await sleep(VIEWABLE + 30);
  t.adapter.whenReady(t.start);
  check('applovin: starts at once in a container that is already viewable', t.starts() === 1);
}

// A network build opened outside its container must not navigate by itself.
for (const network of ['meta', 'google', 'tiktok', 'mintegral', 'unity']) {
  const t = make(network, { container: false });
  t.adapter.whenReady(t.start);
  t.adapter.interaction();
  const ok = t.adapter.install();
  check(`${network}: outside its container install() does nothing`, ok === false && t.calls().length === 0 && t.starts() === 1, t.calls().join(','));
}

// Unknown network names fail loudly.
{
  host('preview');
  let threw = false;
  try {
    createAdapter({ network: 'facebook', store: STORE });
  } catch {
    threw = true;
  }
  check('unknown network name throws', threw);
}

// window.__PLAYABLE_NETWORK__ is used when no network is passed.
{
  const h = host('meta');
  h.window.__PLAYABLE_NETWORK__ = 'meta';
  const adapter = createAdapter({ store: STORE });
  check('network read from window.__PLAYABLE_NETWORK__', adapter.network === 'meta');
}

console.log(`\n${passed} passed, ${failed} failed  (${adapterPath})`);
process.exit(failed ? 1 : 0);
