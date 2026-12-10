/**
 * The DOM layer: copy, progress, hints, banner, buttons, end card, fallback.
 * It reads the simulation; it never changes it.
 */
import type { Sim } from './sim.ts';
import type { Spec } from './spec.ts';

const el = <T extends HTMLElement>(id: string): T => {
  const node = document.getElementById(id);
  if (!node) throw new Error(`#${id} missing`);
  return node as T;
};

export class Hud {
  headline = el('headline');
  progress = el('progress');
  pcount = el('pcount');
  hint = el('hint');
  hintLabel = el('hintLabel');
  nudge = el('nudge');
  banner = el('banner');
  resultline = el('resultline');
  pill = el<HTMLButtonElement>('pill');
  mute = el<HTMLButtonElement>('mute');
  endcard = el('endcard');
  ecName = el('ecName');
  ecLine = el('ecLine');
  cta = el<HTMLButtonElement>('cta');
  replay = el<HTMLButtonElement>('replay');
  fallback = el('fallback');
  fbHook = el('fbHook');
  fbCta = el<HTMLButtonElement>('fbCta');
  private starsShown = -1;

  constructor(private spec: Spec) {
    this.headline.textContent = spec.copy.hook;
    this.hintLabel.textContent = spec.copy.hintDrag;
    this.pill.textContent = spec.copy.cta;
    this.cta.textContent = spec.copy.cta;
    this.replay.textContent = spec.copy.replay;
    this.ecName.textContent = spec.app.name;
    this.fbHook.textContent = spec.copy.hook;
    this.fbCta.textContent = spec.copy.cta;
  }

  /** Per-frame DOM sync. Cheap: text writes only when the number changes. */
  sync(s: Sim): void {
    if (s.stars !== this.starsShown) {
      this.starsShown = s.stars;
      this.pcount.textContent = `${s.stars}/${this.spec.flow.starsToGoal}`;
      this.progress.classList.remove('pop');
      void this.progress.offsetWidth;
      this.progress.classList.add('pop');
    }
    this.progress.hidden = s.phase === 'wait' || s.phase === 'endcard';
    this.headline.classList.toggle('faded', s.phase !== 'wait');
    this.hint.classList.toggle('faded', s.phase !== 'wait');
  }

  /** Point the in-play nudge, or hide it. dir -1 left, +1 right, 0 hide. */
  setNudge(dir: -1 | 0 | 1): void {
    this.nudge.hidden = dir === 0;
    if (dir !== 0) {
      this.nudge.classList.toggle('left', dir === -1);
      this.nudge.classList.toggle('right', dir === 1);
    }
  }

  showBanner(text: string): void {
    this.banner.textContent = text;
    this.banner.hidden = false;
  }

  hideBanner(): void {
    this.banner.hidden = true;
  }

  showResult(text: string): void {
    this.resultline.textContent = text;
    this.resultline.hidden = false;
  }

  hideResult(): void {
    this.resultline.hidden = true;
  }

  showEndcard(s: Sim): void {
    const spec = this.spec;
    if (s.outcome === 'idle') {
      this.ecLine.textContent = spec.copy.endIdle;
    } else {
      this.ecLine.textContent = spec.copy.endStats.replace('{n}', String(s.stars)).replace('{goal}', String(spec.flow.starsToGoal));
    }
    this.endcard.hidden = false;
  }

  hideEndcard(): void {
    this.endcard.hidden = true;
  }

  setMuted(muted: boolean): void {
    this.mute.classList.toggle('is-muted', muted);
  }

  /** The no-WebGL path: the canvas never existed, so the fallback is the whole ad. */
  showFallback(): void {
    this.fallback.hidden = false;
    this.hint.classList.add('faded');
    this.headline.classList.add('faded');
    this.pill.hidden = true;
  }

  centerOf(node: HTMLElement): { x: number; y: number } {
    const r = node.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  }

  reset(): void {
    this.starsShown = -1;
    this.hideBanner();
    this.hideResult();
    this.hideEndcard();
    this.setNudge(0);
    this.headline.classList.remove('faded');
    this.hint.classList.remove('faded');
  }
}
