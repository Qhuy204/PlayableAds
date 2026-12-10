/**
 * Maps simulation events to the analytics names in the brief. Records locally only: nothing is
 * sent anywhere (connect `sink` to a network's own analytics if and where it is permitted).
 * No personal data: tool, attempt, failure count, rarity, durations and state only.
 */
import type { SimEvent, Sim } from '../game/sim.ts';

export interface AnalyticsEvent { name: string; t: number; props: Record<string, string | number> }

const TOOL_EVENT: Record<string, string> = {
  hammer: 'hammer_selected', axe: 'axe_selected', bomb: 'bomb_selected', wand: 'magic_wand_selected',
  feather: 'feather_selected', ice: 'ice_cube_selected',
};

export class Analytics {
  readonly log: AnalyticsEvent[] = [];
  sink: (e: AnalyticsEvent) => void = () => {};
  private lastProgressStep = -1;

  track(name: string, sim: Sim, props: Record<string, string | number> = {}): void {
    const e = {
      name, t: Math.round(sim.time * 1000) / 1000,
      props: { attempt: sim.session.attemptCount + 1, failureCount: sim.session.failureCount, state: sim.state, sessionSec: Math.round(sim.time * 10) / 10, ...props },
    };
    this.log.push(e);
    this.sink(e);
  }

  consume(ev: SimEvent, sim: Sim): void {
    switch (ev.type) {
      case 'first_interaction': this.track('first_interaction', sim); break;
      case 'tool_selected':
        this.lastProgressStep = -1;
        this.track('tool_selected', sim, { tool: ev.tool });
        this.track(TOOL_EVENT[ev.tool], sim, { tool: ev.tool });
        break;
      case 'interaction_started': this.track('interaction_started', sim, { tool: ev.tool }); break;
      case 'interaction_progress': {
        // One event per discrete step, and per 25% of a continuous hold.
        const step = ev.step > 0 ? ev.step : Math.floor(ev.progress * 4);
        if (step !== this.lastProgressStep) { this.lastProgressStep = step; this.track('interaction_progress', sim, { tool: ev.tool, progress: Math.round(ev.progress * 100) }); }
        break;
      }
      case 'interaction_completed': this.track('interaction_completed', sim, { tool: ev.tool, interactionSec: Math.round(ev.durationSec * 100) / 100 }); break;
      case 'hatch_success':
        this.track('hatch_success', sim, { tool: ev.tool, rarity: ev.rarity });
        this.track(`${ev.rarity}_character_unlocked`, sim, { character: ev.character, rarity: ev.rarity });
        break;
      case 'hatch_failure':
        this.track('hatch_failure', sim, { tool: ev.tool });
        this.track(ev.failureCount >= 2 ? 'second_failure' : 'first_failure', sim, { tool: ev.tool });
        break;
      case 'replay_clicked': this.track('replay_clicked', sim); break;
      case 'character_interaction': this.track('character_interaction', sim, { kind: ev.kind }); break;
      case 'end_card_view': this.track('end_card_view', sim, { reason: ev.reason }); break;
      case 'install_clicked': this.track('install_clicked', sim, { from: ev.from }); break;
      case 'store_redirect_requested': this.track('store_redirect_requested', sim); break;
      default: break;
    }
  }
}
