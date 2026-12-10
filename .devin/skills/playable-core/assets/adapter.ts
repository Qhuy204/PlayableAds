/**
 * Playable network adapter: the only place a playable talks to an ad network.
 *
 * Copy this file into the playable project (src/ad/adapter.ts). It has no dependencies and uses
 * only erasable TypeScript syntax, so Node >= 22.18 can run it directly (see scripts/selftest-adapter.mjs).
 *
 * One build per network. The exporter writes the network into <head>, before any other script:
 *   <script>window.__PLAYABLE_NETWORK__="meta"</script>
 * scripts/check-playable.mjs reads that tag to confirm a file is the build it claims to be.
 * Tests may pass createAdapter({ network }) instead.
 *
 * Contracts and their verification status: ../references/networks.md
 */

export type Network =
  | 'preview'
  | 'meta'
  | 'moloco'
  | 'google'
  | 'tiktok'
  | 'applovin'
  | 'unity'
  | 'mraid'
  | 'mintegral';

export const NETWORKS: readonly Network[] = [
  'preview',
  'meta',
  'moloco',
  'google',
  'tiktok',
  'applovin',
  'unity',
  'mraid',
  'mintegral',
];

export interface StoreUrls {
  ios: string;
  android: string;
}

export interface AdapterOptions {
  /** Defaults to window.__PLAYABLE_NETWORK__, then 'preview'. */
  network?: Network;
  /** Passed to mraid.open() on MRAID networks and opened in a new tab in 'preview'. */
  store: StoreUrls;
  /** Stop the loop, tweens and audio. Called when the container or the page hides the ad. */
  onPause?: () => void;
  onResume?: () => void;
  /** Optional trace of adapter events, for QA. Never send it anywhere. */
  log?: (event: string, detail?: unknown) => void;
}

export interface PlayableAdapter {
  readonly network: Network;
  readonly started: boolean;
  readonly paused: boolean;
  /**
   * Call once, after assets are decoded and the first frame can be drawn.
   * `start` runs when the container allows the ad to run: at once on Meta, Moloco, Google,
   * TikTok and preview; after MRAID ready + viewable on AppLovin, Unity and generic MRAID;
   * after gameStart() on Mintegral. Nothing may move or make sound before `start`.
   */
  whenReady(start: () => void): void;
  /** Call on every real gameplay touch. Never for the mute button or a CTA. */
  interaction(): void;
  /**
   * The only store exit. Call it from a user tap, never from a timer.
   * Returns false when the tap was held (first-tap guard) or no container API was found.
   */
  install(): boolean;
  /** Call when the end card is shown. Safe to call more than once per round. */
  finish(): void;
  /** Call when the viewer taps Replay. */
  retry(): void;
}

interface Mraid {
  getState(): string;
  isViewable(): boolean;
  addEventListener(event: string, handler: (...args: unknown[]) => void): void;
  open(url: string): void;
}

interface Host {
  __PLAYABLE_NETWORK__?: string;
  navigator?: { userAgent?: string; maxTouchPoints?: number };
  open?: (url: string, target?: string) => unknown;
  mraid?: Mraid;
  FbPlayableAd?: { onCTAClick(): void };
  ExitApi?: { exit(): void };
  openAppStore?: () => void;
  install?: () => void;
  gameReady?: () => void;
  gameEnd?: () => void;
  gameRetry?: () => void;
  gameStart?: () => void;
  gameClose?: () => void;
  mintGameStart?: () => void;
  mintGameClose?: () => void;
}

/** AppLovin and Unity document that the viewer's first tap must not open the store. */
const FIRST_TAP_GUARD: readonly Network[] = ['applovin', 'unity', 'mraid'];
const INSTALL_DEBOUNCE_MS = 500;

function resolveNetwork(host: Host, explicit?: Network): Network {
  const raw = explicit ?? host.__PLAYABLE_NETWORK__ ?? 'preview';
  if (!NETWORKS.includes(raw as Network)) {
    // Fail at build/QA time: a typo must not ship as a silent 'preview' build.
    throw new Error(`playable adapter: unknown network "${raw}"`);
  }
  return raw as Network;
}

export function createAdapter(options: AdapterOptions): PlayableAdapter {
  const host = window as unknown as Host;
  const network = resolveNetwork(host, options.network);
  const log = options.log ?? (() => {});
  const mraidFamily = FIRST_TAP_GUARD.includes(network);

  let started = false;
  let paused = false;
  let finished = false;
  let containerHidden = false;
  let pageHidden = false;
  let touches = 0;
  let lastInstall = -Infinity;
  let readyCalled = false;

  function syncPause(): void {
    const next = containerHidden || pageHidden;
    if (next === paused) return;
    paused = next;
    log(paused ? 'pause' : 'resume');
    if (paused) options.onPause?.();
    else options.onResume?.();
  }

  if (typeof document !== 'undefined') {
    pageHidden = document.visibilityState === 'hidden';
    document.addEventListener('visibilitychange', () => {
      pageHidden = document.visibilityState === 'hidden';
      if (started) syncPause();
    });
  }

  function storeUrl(): string {
    const ua = host.navigator?.userAgent ?? '';
    const ios =
      /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && (host.navigator?.maxTouchPoints ?? 0) > 1);
    return ios ? options.store.ios : options.store.android;
  }

  function whenReady(start: () => void): void {
    if (readyCalled) return;
    readyCalled = true;

    const begin = (): void => {
      if (started) return;
      started = true;
      log('start');
      start();
      syncPause();
    };
    const setViewable = (viewable: boolean): void => {
      containerHidden = !viewable;
      if (!started) {
        if (viewable) begin();
      } else {
        syncPause();
      }
    };

    const mraid = host.mraid;
    if (mraidFamily && mraid && typeof mraid.addEventListener === 'function') {
      const watch = (): void => {
        // MRAID 2 fires viewableChange(boolean); MRAID 3 fires exposureChange(percentage, ...).
        try {
          mraid.addEventListener('viewableChange', (v) => setViewable(Boolean(v)));
        } catch {
          /* not supported by this container */
        }
        try {
          mraid.addEventListener('exposureChange', (pct) => setViewable(Number(pct) > 0));
        } catch {
          /* not supported by this container */
        }
        let viewable = true;
        try {
          viewable = mraid.isViewable();
        } catch {
          /* assume viewable */
        }
        setViewable(viewable);
      };
      let state = 'default';
      try {
        state = mraid.getState();
      } catch {
        /* assume ready */
      }
      if (state === 'loading') mraid.addEventListener('ready', watch);
      else watch();
      return;
    }

    if (network === 'mintegral' && typeof host.gameReady === 'function') {
      // The container calls these. Both spellings are seen in the wild; see references/networks.md.
      host.gameStart = host.mintGameStart = () => setViewable(true);
      host.gameClose = host.mintGameClose = () => setViewable(false);
      containerHidden = true;
      try {
        host.gameReady();
      } catch (err) {
        log('gameReady-error', err);
        setViewable(true);
      }
      return;
    }

    begin();
  }

  function interaction(): void {
    touches += 1;
  }

  function install(): boolean {
    if (mraidFamily && touches < 1) {
      // The held tap counts as a touch, so a second tap on the CTA goes through.
      touches += 1;
      log('install-held');
      return false;
    }
    const now = Date.now();
    if (now - lastInstall < INSTALL_DEBOUNCE_MS) return false;
    lastInstall = now;

    try {
      switch (network) {
        case 'meta':
        case 'moloco':
          if (host.FbPlayableAd) {
            log('install', 'FbPlayableAd.onCTAClick');
            host.FbPlayableAd.onCTAClick();
            return true;
          }
          break;
        case 'google':
          if (host.ExitApi) {
            log('install', 'ExitApi.exit');
            host.ExitApi.exit();
            return true;
          }
          break;
        case 'tiktok':
          if (typeof host.openAppStore === 'function') {
            log('install', 'openAppStore');
            host.openAppStore();
            return true;
          }
          break;
        case 'mintegral':
          if (typeof host.install === 'function') {
            log('install', 'install');
            host.install();
            return true;
          }
          break;
        case 'applovin':
        case 'unity':
        case 'mraid':
          if (host.mraid && typeof host.mraid.open === 'function') {
            log('install', 'mraid.open');
            host.mraid.open(storeUrl());
            return true;
          }
          break;
        case 'preview':
          log('install', 'window.open');
          host.open?.(storeUrl(), '_blank');
          return true;
      }
    } catch (err) {
      log('install-error', err);
      return false;
    }
    // A network build opened outside its container. It must not navigate by itself.
    log('install-unavailable', network);
    return false;
  }

  function finish(): void {
    if (finished) return;
    finished = true;
    log('finish');
    if (network === 'mintegral') {
      try {
        host.gameEnd?.();
      } catch (err) {
        log('gameEnd-error', err);
      }
    }
  }

  function retry(): void {
    if (!finished) return;
    finished = false;
    log('retry');
    if (network === 'mintegral') {
      try {
        host.gameRetry?.();
      } catch (err) {
        log('gameRetry-error', err);
      }
    }
  }

  return {
    network,
    get started() {
      return started;
    },
    get paused() {
      return paused;
    },
    whenReady,
    interaction,
    install,
    finish,
    retry,
  };
}
