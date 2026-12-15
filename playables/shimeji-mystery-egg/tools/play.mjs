#!/usr/bin/env node
/**
 * Bots for the game rules, in Node, no browser: every branch, the failure counter, replay,
 * the CTA guard, idle and cap endings, debounce and state-specific input permissions.
 *   node tools/play.mjs
 */
import { Sim } from '../src/game/sim.ts';
import { GAME, TOOL_RULES } from '../src/config/tools.ts';
import { BEHAVIOR } from '../src/config/behavior.ts';

const DT = 1 / 60;
let passed = 0, failed = 0;
const check = (name, ok, info = '') => {
  if (ok) passed++; else failed++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${info ? `  (${info})` : ''}`);
};

function boot() {
  const s = new Sim();
  s.ready();
  s.all = [];
  const tick = s.tick.bind(s);
  s.tick = (dt) => { tick(dt); s.all.push(...s.events); s.events.length = 0; };
  s.wait = (sec) => { for (let t = 0; t < sec; t += DT) s.tick(DT); };
  s.until = (state, max = 60) => { let t = 0; while (s.state !== state && t < max) { s.tick(DT); t += DT; } return s.state === state; };
  s.count = (type) => s.all.filter((e) => e.type === type).length + s.events.filter((e) => e.type === type).length;
  s.flush = () => { s.all.push(...s.events); s.events.length = 0; };
  return s;
}
const play = {
  hammer: (s) => { for (let i = 0; i < 3; i++) { s.tap(true); s.wait(0.3); } },
  axe: (s) => s.swipe(0.02, 0.2, true),
  bomb: (s) => s.drop(true),
  ice: (s) => s.drop(true),
  wand: (s) => { s.hold(true, true); s.wait(TOOL_RULES.wand.holdSec + 0.1); s.hold(false); },
  feather: (s) => { for (let i = 0; i < 5; i++) { s.rubStroke(0.12); s.wait(0.25); } },
};
const pick = (s, tool) => { s.wait(0.3); const ok = s.selectTool(tool); s.wait(GAME.toolSelectSec + 0.05); return ok; };

// 1. Hammer: common success.
{
  const s = boot();
  pick(s, 'hammer');
  const t0 = s.time;
  play.hammer(s);
  check('hammer: 3 taps resolve the outcome', s.state === 'OUTCOME_RESOLVING' || s.state === 'CHARACTER_REVEAL', s.state);
  check('hammer: reaches the success card', s.until('CHARACTER_INTERACTION', 10));
  check('hammer: common Tabby, no failure', s.session.currentCharacter === 'tabby' && s.session.currentRarity === 'common' && s.session.failureCount === 0);
  check('hammer: fast player sees the card within 5 s of picking', s.time - t0 < 5, `${(s.time - t0).toFixed(2)} s`);
  check('hammer: outcome resolved exactly once', s.count('hatch_success') === 1 && s.count('hatch_failure') === 0);
  check('success: no store redirect without a CTA tap', s.count('store_redirect_requested') === 0 && s.state === 'CHARACTER_INTERACTION');
  s.characterInteraction('tap');
  check('success: character tap is accepted', s.count('character_interaction') === 1);
  check('success: CTA opens the store once', s.cta() === true && s.state === 'STORE_REDIRECT');
  check('success: a second CTA does nothing', s.cta() === false && s.count('store_redirect_requested') === 1);
}

// 2-4. Axe fail, replay, bomb fail, final card.
{
  const s = boot();
  pick(s, 'axe');
  play.axe(s);
  check('axe: swipe fails the hatch', s.until('FIRST_FAILURE_END_CARD', 10) && s.session.failureCount === 1);
  check('axe: locked after failing', !s.available('axe'));
  check('first failure: CTA is not offered (TRY AGAIN only)', s.cta() === false);
  s.replay();
  check('replay: back to tool selection', s.until('TOOL_SELECTION', 3));
  check('replay: failureCount stays 1', s.session.failureCount === 1 && s.session.selectedTool === null && s.session.interactionProgress === 0);
  check('replay: the failed axe cannot be picked again', pick(s, 'axe') === false);
  pick(s, 'bomb');
  play.bomb(s);
  check('bomb: second failure reaches the final card', s.until('FINAL_END_CARD', 10) && s.endReason === 'second_failure' && s.session.failureCount === 2);
  check('final card: no tool pick straight from the card', s.selectTool('hammer') === false && s.state === 'FINAL_END_CARD');
  check('final card: no redirect until INSTALL NOW', s.count('store_redirect_requested') === 0);
  check('final card: INSTALL NOW redirects once', s.cta() === true && s.cta() === false && s.count('store_redirect_requested') === 1);
  check('final card: no replay after the store call', (s.replay(), s.state === 'STORE_REDIRECT'));
}

// 4a. Second failure, then TRY AGAIN: a real replay (never the store); the failed tools stay locked.
{
  const s = boot();
  pick(s, 'axe'); play.axe(s); s.until('FIRST_FAILURE_END_CARD', 10);
  s.replay(); s.until('TOOL_SELECTION', 3);
  pick(s, 'bomb'); play.bomb(s);
  check('retry2: at the final card', s.until('FINAL_END_CARD', 10) && s.endReason === 'second_failure');
  s.replay();
  check('retry2: TRY AGAIN replays', s.until('TOOL_SELECTION', 3) && s.count('store_redirect_requested') === 0);
  check('retry2: failed tools stay locked', pick(s, 'axe') === false && pick(s, 'bomb') === false);
  pick(s, 'hammer'); play.hammer(s);
  check('retry2: the third attempt can still hatch', s.until('CHARACTER_INTERACTION', 10) && s.endReason === 'success');
}

// 4b. Linger on the failure card past the session cap, then replay: the second attempt must
// get a fresh clock. Before the fix the cap fired the instant play resumed and the player was
// yanked straight to the final card.
{
  const s = boot();
  pick(s, 'axe');
  play.axe(s);
  s.until('FIRST_FAILURE_END_CARD', 10);
  s.wait(GAME.sessionCapSec + 5); // reading the card well past the cap
  s.replay();
  s.wait(GAME.replaySec + 0.2);
  check('replay after the cap: back in play, not the final card', s.state === 'TOOL_SELECTION', s.state);
  s.wait(5);
  check('replay after the cap: the second attempt gets a fresh clock', s.state !== 'FINAL_END_CARD' && s.endReason !== 'timeout', s.state);
}

// 5. Wand: rare success; releasing early decays but never fails.
{
  const s = boot();
  pick(s, 'wand');
  play.wand(s);
  check('wand: a full hold hatches the rare Husky', s.until('CHARACTER_INTERACTION', 10) && s.session.currentCharacter === 'husky' && s.session.currentRarity === 'rare');
  const r = boot();
  pick(r, 'wand');
  r.hold(true, true); r.wait(0.9); r.hold(false);
  const p1 = r.session.interactionProgress;
  r.wait(0.6);
  const p2 = r.session.interactionProgress;
  check('wand: early release decays the charge', p2 < p1 && p2 > 0 && r.state === 'INTERACTION', `${p1.toFixed(2)} -> ${p2.toFixed(2)}`);
  r.hold(true, true); r.wait(TOOL_RULES.wand.holdSec); r.hold(false);
  check('wand: resuming completes it', r.until('CHARACTER_INTERACTION', 10));
  check('wand: no failure counted', r.session.failureCount === 0);
}

// 6. Feather: secret success; jitter does not count.
{
  const s = boot();
  pick(s, 'feather');
  for (let i = 0; i < 8; i++) { s.rubStroke(0.02); s.wait(0.05); }
  check('feather: jitter strokes do not count', s.steps === 0);
  play.feather(s);
  check('feather: 5 strokes hatch the secret Penguin', s.until('CHARACTER_INTERACTION', 10) && s.session.currentCharacter === 'penguin' && s.session.currentRarity === 'secret');
}

// 7. Ice: a miss is not a failure; a drop on the egg freezes it.
{
  const s = boot();
  pick(s, 'ice');
  s.drop(false);
  s.wait(0.5);
  check('ice: drop off the egg is not a failure', s.state === 'INTERACTION' && s.session.failureCount === 0);
  play.ice(s);
  check('ice: drop on the egg fails (freeze)', s.until('FIRST_FAILURE_END_CARD', 10) && s.session.failureCount === 1);
}

// 8. Idle: by default an untouched visit never ends itself (attract mode loops; the network's close
// button is the way out). A network that opts in gets the neutral end card, never a redirect.
{
  const s = boot();
  check('idle: the idle end card is off by default', BEHAVIOR.idleEndCard === false && s.idleEnds === false);
  s.wait(BEHAVIOR.idleEndCardSec * 3);
  check('idle: untouched visit keeps playing the attract mode', s.state === 'INITIAL' && s.idleStage === 5);
  check('idle: never redirects by itself', s.count('store_redirect_requested') === 0 && s.count('first_interaction') === 0);
  const o = boot();
  o.idleEnds = true;
  o.wait(BEHAVIOR.idleEndCardSec - 0.5);
  check('idle opt-in: still waiting before the timeout', o.state === 'INITIAL');
  o.wait(1);
  check('idle opt-in: neutral end card at the timeout', o.state === 'FINAL_END_CARD' && o.endReason === 'idle' && o.count('store_redirect_requested') === 0);
}

// 8b. Idle escalation (config/behavior.ts): glove, wobble, glow + text, demo, shake, silhouette.
// A stray touch jumps to the text nudge; the first pick clears it all.
{
  const s = boot();
  const at = (t) => { s.wait(t - s.idleClock); return s.idleStage; };
  const B = BEHAVIOR;
  check('idle: nothing before the first hint', at(B.firstHintSec - 0.2) === 0 && !s.hintVisible);
  check('idle: the glove points after firstHintSec', at(B.firstHintSec + 0.1) === 1 && s.hintVisible);
  check('idle: the egg wobbles after wobbleSec', at(B.wobbleSec + 0.1) === 2);
  check('idle: glow and text after enhancedHintSec', at(B.enhancedHintSec + 0.1) === 3);
  check('idle: still pointing at 8 seconds, with no demo', at(8.1) === 3 && s.hintVisible && s.session.selectedTool === null);
  check('idle: shake and glow after shakeSec', at(B.shakeSec + 0.1) === 4);
  check('idle: silhouette after teaseSec', at(B.teaseSec + 0.1) === 5 && s.state === 'INITIAL');
  check('idle: timings rise in order', B.firstHintSec < B.wobbleSec && B.wobbleSec < B.enhancedHintSec && B.enhancedHintSec < B.shakeSec && B.shakeSec < B.teaseSec);
  s.pokePlayable();
  check('idle: a stray touch goes to the text nudge', s.idleStage === 3);
  pick(s, 'hammer');
  check('idle: the first pick clears the hint stage', s.idleStage === 0);
}

// 9-10. Rapid picks and switching.
{
  const s = boot();
  s.wait(0.3);
  const a = s.selectTool('hammer'), b = s.selectTool('axe'), c = s.selectTool('bomb');
  check('rapid picks: only the first counts', a && !b && !c && s.session.selectedTool === 'hammer');
  s.wait(0.3);
  check('switching before the first gesture is allowed', s.selectTool('feather') && s.session.selectedTool === 'feather');
  s.wait(0.3);
  s.rubStroke(0.12);
  s.wait(0.3);
  check('switching after a valid gesture is refused', s.selectTool('hammer') === false && s.session.selectedTool === 'feather');
}

// 11-16. Permissions, guards, hints, cap.
{
  const s = boot();
  pick(s, 'hammer');
  check('hint: glove shows after picking', s.hintVisible);
  s.tap(false);
  check('hammer: a tap off the egg does nothing', s.steps === 0);
  s.tap(true);
  s.tap(true);
  check('hammer: two taps inside one swing count once', s.steps === 1);
  check('hint: hidden after a valid gesture', !s.hintVisible);
  s.wait(BEHAVIOR.gameplayIdleSec + 0.1);
  check('hint: returns after inactivity', s.hintVisible);
  s.swipe(0, 0.3, true);
  check('wrong gesture for the tool is ignored', s.steps === 1);
  s.wait(0.3); s.tap(true); s.wait(0.3); s.tap(true);
  s.tap(true);
  check('input is locked while resolving', s.state === 'OUTCOME_RESOLVING' && s.steps === 3);
  check('CTA is refused during play', s.cta() === false);
}
{
  const s = boot();
  pick(s, 'axe');
  s.swipe(0.0, 0.03, true);
  s.swipe(0.02, -0.04, true);
  s.swipe(0.0, 0.3, false);
  check('axe: short flicks and far-from-egg swipes are ignored', s.steps === 0 && s.state === 'INTERACTION');
  s.swipe(0.3, 0.05, true);
  check('axe: a sideways slash chops', s.steps === 1);
}
{
  const s = boot();
  pick(s, 'hammer');
  s.wait(GAME.inactivityEndSec + 1);
  check('inactivity: a silent attempt ends honestly (timeout)', s.state === 'FINAL_END_CARD' && s.endReason === 'timeout');
}
{
  // Active play is never cut off: gestures (or a finger down, via poke) keep the session alive
  // well past the old 45 s cap; only the 120 s backstop or inactivity ends it.
  const s = boot();
  pick(s, 'hammer');
  for (let t = 0; t < 60; t += 10) { s.poke(); s.wait(10); } // finger down the whole time
  check('active play: still playing at 60 s', s.state !== 'FINAL_END_CARD', s.state);
  for (let t = 0; t < 70; t += 10) { s.poke(); s.wait(10); }
  check('backstop: even endless activity ends by 120 s', s.state === 'FINAL_END_CARD' && s.endReason === 'timeout', s.state);
}
{
  // Every scripted run above: no event ever asked for the store without a CTA.
  const s = boot();
  pick(s, 'hammer'); play.hammer(s); s.until('CHARACTER_INTERACTION', 10); s.wait(20);
  check('success card waits indefinitely without redirecting', s.state === 'CHARACTER_INTERACTION' && s.count('store_redirect_requested') === 0);
}

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
