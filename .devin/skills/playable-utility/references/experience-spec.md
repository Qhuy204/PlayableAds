# Experience spec and state machine

The experience is data plus a fixed machine. A variant (new copy, new skins, another language, a
different length) is a new spec, not new code. This is also the boundary for generated content: an
agent or a marketer edits the spec; the machine, the adapter and the packaging stay fixed.

## The spec

One typed object, in `src/spec.ts`, validated at build time. Adapt the fields to the archetype;
keep the split between what is fixed and what varies.

```ts
export interface UtilitySpec {
  id: string;                       // 'shimeji-drag-v1': used in file names and reports
  app: { name: string; icon: string; storeIos: string; storeAndroid: string };
  locale: string;                   // 'en', 'vi', ...
  copy: {
    hook: string;                   // one line on the waiting screen, 5 words or fewer
    hint: string;                   // 'Drag me!'
    result: string;                 // may use {choice}: 'Your {choice} is ready'
    cta: string;                    // 'Install', 'Get the app'
    replay: string;
  };
  theme: { bg: string; accent: string; text: string; font?: string };
  /** The things the viewer chooses between: wallpapers, pets, themes, filters. */
  options: Array<{ id: string; label: string; asset: string; premium?: boolean }>;
  flow: {
    interactionsToFinish: number;   // goal ending, usually 3 to 5
    timeCapSec: number;             // after the first touch, usually 25
    idleEndSec: number;             // no input at all, usually 10
    hintDelaySec: number;           // usually 2.5
    resultHoldSec: number;          // usually 1.5
  };
  audio: { music?: string; sfx: Record<string, string>; musicVolume: number };
}
```

Rules for the spec:

- Every word on screen comes from `copy` or an option's `label`. No text in images.
- Every tunable number lives in `flow` or the archetype's own block. No magic numbers in code.
- `premium: true` marks an option the free app does not include. Show it with a lock, or leave it
  out. Never present it as free.
- Store links are required for a shippable build. Without them, build `preview` only.
- Validate with a schema (zod or a hand-written check) and fail the build on an unknown key, a
  missing asset or an empty string.

## The machine

```text
boot --assets ready--> wait --first touch--> try --goal | time cap--> result --hold--> endcard
                        |                     |                                         |
                        +-- idleEndSec -------+-- idleEndSec (after a touch: result) ---+--> Replay -> wait
```

| State     | Clock         | Shows                                         | Leaves when                                              | Adapter call            |
| --------- | ------------- | --------------------------------------------- | -------------------------------------------------------- | ----------------------- |
| `boot`    | stopped       | nothing, or a still first frame               | assets decoded                                           | `whenReady(start)`      |
| `wait`    | held          | the scene alive, the hint loop, `copy.hook`   | first gameplay `pointerdown`; or `idleEndSec` -> endcard | `interaction()` on touch |
| `try`     | running       | the feature; a small install button           | goal reached, `timeCapSec`, or `idleEndSec` without input | `interaction()` per touch |
| `result`  | running       | the viewer's choice, `copy.result`            | `resultHoldSec`                                          | none                    |
| `endcard` | running       | result, icon, name, install button, Replay    | Replay                                                   | `finish()` on entry; `install()`; `retry()` |

- An untouched viewer skips `result`: there is nothing of theirs to show. The end card then uses
  the hook line and a default image, with no stats.
- Idle after at least one touch goes through `result` with what they did so far.
- Replay returns to `wait` with everything reset, and waits for a touch again.
- `pause` can arrive in any state. It freezes the clock and every animation; `resume` continues
  from the same frame.

## What an agent may change

| May change (the spec)                                  | Must not change                                  |
| ------------------------------------------------------ | ------------------------------------------------ |
| copy, locale, colors, fonts                            | the adapter and how it is called                 |
| which options appear, their order and art              | the three endings and the wait-for-touch rule    |
| counts and timings inside the ranges above             | store navigation, audio unlock, pause handling   |
| end-card layout among the provided variants            | packaging, the head tag, the QA hook             |
| which archetype template is used                       | anything that adds a network request or storage  |

A change outside the left column is a code change: it needs the adapter self-test, the static
check and browser QA again.
