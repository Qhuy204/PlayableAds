/**
 * The game rules as a strongly typed finite state machine. Pure TypeScript: no DOM, no three.js,
 * no timers. It runs the same in the browser and in Node (tools/play.mjs).
 *
 * The view turns pointer input into the abstract gestures below (tap on the egg, swipe, drop,
 * hold, rub stroke), calls `tick(dt)` every frame, and drains `events` to animate and to log
 * analytics. Every timing and outcome comes from config/tools.ts.
 */
import { GAME, TOOL_ORDER, TOOL_RULES, type CharacterId, type Rarity, type ToolId } from '../config/tools.ts';
import { BEHAVIOR } from '../config/behavior.ts';

export type IdleStage = 0 | 1 | 2 | 3 | 4 | 5;

export type State =
  | 'BOOT' | 'ASSET_LOADING' | 'INITIAL' | 'TOOL_SELECTION' | 'TOOL_SELECTED' | 'INTERACTION'
  | 'OUTCOME_RESOLVING' | 'HATCH_SUCCESS' | 'HATCH_FAILURE' | 'CHARACTER_REVEAL' | 'CHARACTER_INTERACTION'
  | 'FIRST_FAILURE_END_CARD' | 'REPLAY_RESET' | 'FINAL_END_CARD' | 'STORE_REDIRECT';

export type EndReason = 'success' | 'second_failure' | 'idle' | 'timeout';

export type SimEvent =
  | { type: 'state'; from: State; to: State }
  | { type: 'first_interaction' }
  | { type: 'tool_selected'; tool: ToolId }
  | { type: 'interaction_started'; tool: ToolId }
  | { type: 'interaction_progress'; tool: ToolId; progress: number; step: number }
  | { type: 'interaction_completed'; tool: ToolId; durationSec: number }
  | { type: 'hatch_success'; tool: ToolId; character: CharacterId; rarity: Rarity }
  | { type: 'hatch_failure'; tool: ToolId; failureCount: number }
  | { type: 'replay_clicked'; failureCount: number }
  | { type: 'end_card_view'; reason: EndReason | 'first_failure' }
  | { type: 'install_clicked'; from: State }
  | { type: 'store_redirect_requested' }
  | { type: 'character_interaction'; kind: 'tap' | 'drag' }
  | { type: 'rejected'; what: string };

export interface Session {
  failureCount: number;
  attemptCount: number;
  selectedTool: ToolId | null;
  previousFailedTools: ToolId[];
  currentCharacter: CharacterId | null;
  currentRarity: Rarity | null;
  interactionProgress: number;
  firstInteractionRecorded: boolean;
  outcomeResolved: boolean;
  storeRedirectTriggered: boolean;
}

/** What input each state accepts. Anything else is ignored (and reported as 'rejected'). */
const ACCEPTS: Record<State, ReadonlySet<string>> = {
  BOOT: new Set(), ASSET_LOADING: new Set(),
  INITIAL: new Set(['select']),
  TOOL_SELECTION: new Set(['select']),
  TOOL_SELECTED: new Set(['select', 'gesture']),
  INTERACTION: new Set(['select', 'gesture']),
  OUTCOME_RESOLVING: new Set(), HATCH_SUCCESS: new Set(), HATCH_FAILURE: new Set(), CHARACTER_REVEAL: new Set(),
  CHARACTER_INTERACTION: new Set(['cta', 'character']),
  FIRST_FAILURE_END_CARD: new Set(['replay']),
  REPLAY_RESET: new Set(),
  // TRY AGAIN on the final card replays for real; only the install button opens the store.
  FINAL_END_CARD: new Set(['cta', 'replay']),
  STORE_REDIRECT: new Set(),
};

export class Sim {
  state: State = 'BOOT';
  session: Session = {
    failureCount: 0, attemptCount: 0, selectedTool: null, previousFailedTools: [], currentCharacter: null,
    currentRarity: null, interactionProgress: 0, firstInteractionRecorded: false, outcomeResolved: false,
    storeRedirectTriggered: false,
  };
  endReason: EndReason | null = null;
  /** Seconds since boot, since entering the current state, since the last valid gesture. */
  time = 0;
  stateTime = 0;
  sinceGesture = 0;
  /** Play time since the first touch (the session cap counts this). */
  playTime = 0;
  /** Whether an untouched viewer reaches the idle end card (config/behavior.ts: off by default and
   *  never on AppLovin, whose timers start at the first interaction). Off: the attract mode loops. */
  idleEnds = BEHAVIOR.idleEndCard;
  /** Untouched time in the opening: drives the hint escalation and the idle end card. A touch on
   *  the stage that picks no tool (pokePlayable) holds it at the nudge stage. */
  idleClock = 0;
  events: SimEvent[] = [];
  /** Hold mechanic: whether the viewer is holding on the egg now. */
  holding = false;
  /** Count of valid gestures this attempt (taps, strokes...). */
  steps = 0;
  private lastSelectAt = -1e9;
  private lastTapAt = -1e9;
  private interactionStartedAt = 0;
  private validThisAttempt = false;

  constructor() {
    this.go('ASSET_LOADING');
  }

  /** The view calls this once assets are decoded and the first frame is ready. */
  ready(): void {
    if (this.state === 'ASSET_LOADING') this.go('INITIAL');
  }

  private emit(e: SimEvent): void { this.events.push(e); }

  private go(to: State): void {
    const from = this.state;
    if (from === to) return;
    this.state = to;
    this.stateTime = 0;
    this.emit({ type: 'state', from, to });
  }

  private accepts(kind: string): boolean {
    if (ACCEPTS[this.state].has(kind)) return true;
    this.emit({ type: 'rejected', what: `${kind}@${this.state}` });
    return false;
  }

  private markFirstInteraction(): void {
    if (this.session.firstInteractionRecorded) return;
    this.session.firstInteractionRecorded = true;
    this.emit({ type: 'first_interaction' });
  }

  /** Tools the viewer can still pick. */
  available(id: ToolId): boolean {
    return !(GAME.lockFailedTools && this.session.previousFailedTools.includes(id));
  }

  get rule() { return this.session.selectedTool ? TOOL_RULES[this.session.selectedTool] : null; }

  /** Show the glove: right after a pick until the first valid gesture, then after inactivity. */
  get hintVisible(): boolean {
    if (this.state === 'INITIAL' && !this.session.firstInteractionRecorded) return this.idleClock >= BEHAVIOR.firstHintSec;
    if (this.state === 'INITIAL' || this.state === 'TOOL_SELECTION') return this.time > 0.4 && this.sinceGesture > 0.4;
    if (this.state !== 'INTERACTION' && this.state !== 'TOOL_SELECTED') return false;
    return !this.validThisAttempt || this.sinceGesture > BEHAVIOR.gameplayIdleSec;
  }

  /** How hard the untouched opening pushes (config/behavior.ts timings):
   *  0 nothing yet; 1 the glove points at a tool; 2 the egg wobbles; 3 the tool glows, text nudge;
   *  4 the egg shakes and glows; 5 a silhouette shows inside. Stages stack without playing a move. */
  get idleStage(): IdleStage {
    if (this.state !== 'INITIAL' || this.session.firstInteractionRecorded) return 0;
    const c = this.idleClock, b = BEHAVIOR;
    return c >= b.teaseSec ? 5 : c >= b.shakeSec ? 4 : c >= b.enhancedHintSec ? 3 : c >= b.wobbleSec ? 2 : c >= b.firstHintSec ? 1 : 0;
  }

  // ------------------------------------------------------------------------- input

  /** A touch on the stage before any tool is picked: the viewer is trying, so the idle end card
   *  backs off, and the text nudge (which says what to do) shows at once. */
  pokePlayable(): void {
    if (this.state !== 'INITIAL' || this.session.firstInteractionRecorded) return;
    this.idleClock = BEHAVIOR.enhancedHintSec;
  }

  selectTool(id: ToolId): boolean {
    if (!this.accepts('select')) return false;
    if (!TOOL_ORDER.includes(id) || !this.available(id)) { this.emit({ type: 'rejected', what: `locked:${id}` }); return false; }
    if (this.time - this.lastSelectAt < GAME.toolSwitchDebounceSec) { this.emit({ type: 'rejected', what: 'debounce' }); return false; }
    // Switching is allowed only before the first valid gesture of this attempt.
    if (this.validThisAttempt) { this.emit({ type: 'rejected', what: 'switch-after-start' }); return false; }
    if (this.session.selectedTool === id && this.state !== 'INITIAL' && this.state !== 'TOOL_SELECTION') return false;
    this.markFirstInteraction();
    this.lastSelectAt = this.time;
    this.session.selectedTool = id;
    this.session.interactionProgress = 0;
    this.steps = 0;
    this.holding = false;
    this.sinceGesture = 0;
    this.emit({ type: 'tool_selected', tool: id });
    if (this.state === 'TOOL_SELECTED') this.stateTime = 0;
    this.go('TOOL_SELECTED');
    return true;
  }

  private progress(step: number): void {
    const tool = this.session.selectedTool!;
    if (!this.validThisAttempt) {
      this.validThisAttempt = true;
      this.interactionStartedAt = this.time;
      this.emit({ type: 'interaction_started', tool });
    }
    this.sinceGesture = 0;
    this.emit({ type: 'interaction_progress', tool, progress: this.session.interactionProgress, step });
    if (this.session.interactionProgress >= 1) this.complete();
  }

  private gestureOk(m: string): boolean {
    if (!this.accepts('gesture')) return false;
    // A gesture during the fly-in (a quick drag straight out of the slot) starts the interaction.
    if (this.state === 'TOOL_SELECTED') this.go('INTERACTION');
    if (this.rule?.mechanic !== m) { this.emit({ type: 'rejected', what: `mechanic:${m}` }); return false; }
    return true;
  }

  /** A tap; `onEgg` from the view's hit test. */
  tap(onEgg: boolean): void {
    if (!this.gestureOk('tap')) return;
    if (!onEgg) { this.emit({ type: 'rejected', what: 'tap-miss' }); return; }
    if (this.time - this.lastTapAt < GAME.tapMinGapSec) { this.emit({ type: 'rejected', what: 'tap-too-fast' }); return; }
    this.lastTapAt = this.time;
    this.steps++;
    this.session.interactionProgress = Math.min(1, this.steps / this.rule!.required);
    this.progress(this.steps);
  }

  /** A completed swipe, in viewport heights (+dy is down). `nearEgg`: started on or above the egg. */
  swipe(dxVh: number, dyVh: number, nearEgg: boolean): void {
    if (!this.gestureOk('swipe')) return;
    // Any direction chops: down, sideways or diagonal. Only a short flick is ignored.
    const valid = nearEgg && Math.hypot(dxVh, dyVh) >= GAME.swipeMinVh;
    if (!valid) { this.emit({ type: 'rejected', what: 'swipe-weak' }); return; }
    this.steps++;
    this.session.interactionProgress = Math.min(1, this.steps / this.rule!.required);
    this.progress(this.steps);
  }

  /** A drag released; `onEgg`: dropped inside the egg's target area. A miss is not a failure. */
  drop(onEgg: boolean): void {
    if (!this.gestureOk('drag')) return;
    if (!onEgg) { this.emit({ type: 'rejected', what: 'drop-miss' }); return; }
    this.steps++;
    this.session.interactionProgress = 1;
    this.progress(this.steps);
  }

  hold(down: boolean, onEgg = true): void {
    if (!down) { this.holding = false; return; }
    if (!this.gestureOk('hold')) return;
    if (!onEgg) { this.emit({ type: 'rejected', what: 'hold-miss' }); return; }
    this.holding = true;
    this.sinceGesture = 0;
    if (!this.validThisAttempt) {
      this.validThisAttempt = true;
      this.interactionStartedAt = this.time;
      this.emit({ type: 'interaction_started', tool: this.session.selectedTool! });
    }
  }

  /** One rub stroke across the egg, length in viewport heights. Tiny jitter does not count. */
  rubStroke(lenVh: number): void {
    if (!this.gestureOk('rub')) return;
    if (lenVh < GAME.rubStrokeMinVh) { this.emit({ type: 'rejected', what: 'rub-jitter' }); return; }
    this.steps++;
    this.session.interactionProgress = Math.min(1, this.steps / this.rule!.required);
    this.progress(this.steps);
  }

  /** A finger is on the screen right now (dragging a tool). Not a gesture — no rules progress,
   *  no analytics — it only proves the player is still active for the inactivity timeout. */
  poke(): void { this.sinceGesture = 0; }

  replay(): void {
    if (!this.accepts('replay')) return;
    this.emit({ type: 'replay_clicked', failureCount: this.session.failureCount });
    this.go('REPLAY_RESET');
  }

  /** The install or continue button. The only path to the store, and it fires once. */
  cta(): boolean {
    if (!this.accepts('cta')) return false;
    if (this.session.storeRedirectTriggered) { this.emit({ type: 'rejected', what: 'cta-repeat' }); return false; }
    this.session.storeRedirectTriggered = true;
    this.emit({ type: 'install_clicked', from: this.state });
    this.emit({ type: 'store_redirect_requested' });
    this.go('STORE_REDIRECT');
    return true;
  }

  characterInteraction(kind: 'tap' | 'drag'): void {
    if (!this.accepts('character')) return;
    this.emit({ type: 'character_interaction', kind });
  }

  // ------------------------------------------------------------------------- time

  private complete(): void {
    const tool = this.session.selectedTool!;
    this.emit({ type: 'interaction_completed', tool, durationSec: this.time - this.interactionStartedAt });
    this.holding = false;
    this.go('OUTCOME_RESOLVING');
  }

  private resolve(): void {
    if (this.session.outcomeResolved) return;
    this.session.outcomeResolved = true;
    const tool = this.session.selectedTool!;
    const rule = TOOL_RULES[tool];
    this.session.attemptCount++;
    if (rule.outcome === 'success') {
      this.session.currentCharacter = rule.character!;
      this.session.currentRarity = rule.rarity!;
      this.emit({ type: 'hatch_success', tool, character: rule.character!, rarity: rule.rarity! });
      this.go('HATCH_SUCCESS');
      this.go('CHARACTER_REVEAL');
    } else {
      this.session.failureCount++;
      if (!this.session.previousFailedTools.includes(tool)) this.session.previousFailedTools.push(tool);
      this.emit({ type: 'hatch_failure', tool, failureCount: this.session.failureCount });
      this.go('HATCH_FAILURE');
    }
  }

  private end(reason: EndReason): void {
    this.endReason = reason;
    this.emit({ type: 'end_card_view', reason });
    this.go(reason === 'success' ? 'CHARACTER_INTERACTION' : 'FINAL_END_CARD');
  }

  private resetAttempt(): void {
    const s = this.session;
    s.selectedTool = null;
    s.interactionProgress = 0;
    s.outcomeResolved = false;
    s.currentCharacter = null;
    s.currentRarity = null;
    this.steps = 0;
    this.holding = false;
    this.validThisAttempt = false;
    this.sinceGesture = 0;
    // The session cap guards one attempt, not the whole visit: the clock includes time spent
    // on the failure card, so without this reset a player who reads the card for a while and
    // then taps TRY AGAIN would be yanked to the final card the instant play resumes.
    this.playTime = 0;
  }

  tick(dt: number): void {
    // Clamp: a hidden tab or a stall must not skip states.
    dt = Math.min(Math.max(dt, 0), 0.1);
    this.time += dt;
    this.stateTime += dt;
    this.sinceGesture += dt;
    if (this.session.firstInteractionRecorded) this.playTime += dt;
    const st = this.state;

    if (st === 'INITIAL' && !this.session.firstInteractionRecorded) {
      this.idleClock += dt;
      if (this.idleEnds && this.idleClock >= BEHAVIOR.idleEndCardSec) { this.end('idle'); return; }
    }
    const playing = st === 'TOOL_SELECTION' || st === 'TOOL_SELECTED' || st === 'INTERACTION';
    if (playing && (this.playTime >= GAME.sessionCapSec || this.sinceGesture >= GAME.inactivityEndSec)) { this.end('timeout'); return; }

    if (st === 'TOOL_SELECTED' && this.stateTime >= GAME.toolSelectSec) this.go('INTERACTION');

    if (st === 'INTERACTION' && this.rule?.mechanic === 'hold') {
      const r = this.rule;
      const s = this.session;
      const before = s.interactionProgress;
      if (this.holding) { s.interactionProgress = Math.min(1, s.interactionProgress + dt / r.holdSec!); this.sinceGesture = 0; }
      else s.interactionProgress = Math.max(0, s.interactionProgress - dt * r.decayPerSec!);
      if (s.interactionProgress !== before) {
        this.emit({ type: 'interaction_progress', tool: s.selectedTool!, progress: s.interactionProgress, step: 0 });
        if (s.interactionProgress >= 1) this.complete();
      }
    }

    if (st === 'OUTCOME_RESOLVING' && this.stateTime >= this.rule!.resolveSec) this.resolve();
    if (st === 'CHARACTER_REVEAL' && this.stateTime >= GAME.revealSec) this.end('success');
    if (st === 'HATCH_FAILURE' && this.stateTime >= GAME.failHoldSec) {
      if (this.session.failureCount >= GAME.maxFailures) this.end('second_failure');
      else { this.emit({ type: 'end_card_view', reason: 'first_failure' }); this.go('FIRST_FAILURE_END_CARD'); }
    }
    if (st === 'REPLAY_RESET' && this.stateTime >= GAME.replaySec) { this.resetAttempt(); this.go('TOOL_SELECTION'); }
  }
}
