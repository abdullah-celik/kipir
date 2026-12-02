# Kıpır: M2 playtest guide

**Goal:** find out whether the scoring feels fair on real phones and real people, then tune it.
**Target:** 3+ different phones and 5+ testers.

Game link: https://abdullah-celik.github.io/kipir/

## Message to send testers

> Hey! I'm making a dance game that runs in the browser. Could you try one round (about 1.5 minutes)?
>
> 1. Open https://abdullah-celik.github.io/kipir/ on your phone (Chrome or Safari).
> 2. Prop the phone up against something, landscape is best, and step back until your whole body is visible.
> 3. Press **Start camera**, wait for "Ready!", then **Play** and copy the stick figure.
> 4. On the results screen, tap **Copy playtest report** and paste it to me, plus one sentence about what felt fair or unfair.
>
> Nothing is recorded or uploaded; the camera is only used on your phone.

## What to watch for (when you're in the room)

- **Setup:** Do they get "Ready!" without help? How far back do they need to stand?
- **Understanding:** Do they understand they should mirror the stick figure? Do they look at the upcoming-moves strip?
- **Fairness:** Do they complain "I did it, but it said MISS"? Which moves?
- **Timing:** Do ratings feel late? (The results screen measures this; see below.)
- **Fun:** Do they smile or laugh? Do they ask to go again without being asked?
- **Performance:** FPS (top-left). Below ~15 means tracking will feel laggy.

## Things to test per device

| Test | How |
|---|---|
| Lite vs Full model | ⚙ Settings → Model. Note FPS and whether scores improve. |
| Timing offset | After a round, the results screen suggests an offset if hits were consistently late or early. Apply it and replay: does it feel better? |
| Difficulty | Try Easy / Normal / Hard. Is Normal right for a first-timer? |
| Limb colours | ⚙ → "Colour my limbs". Does it help, or is it distracting? |
| 2 players | Two people side by side, landscape. Does it keep P1/P2 straight? |
| Portrait vs landscape | Solo in both orientations. |
| Debug info | ⚙ → "Show debug info" shows the live match % for the current move: good for finding moves that are impossible to score. |

## Reading a report

```
P1: 6120 pts · 3/5 stars · 72% · perfect 30 / great 18 / ok 9 / miss 11 · max combo 22 · timing +120 ms
```

- **timing +120 ms:** the player hit poses 120 ms after the beat on average. If this is similar across testers on the same phone, it's device lag, and the default offset should move toward it.
- **Lots of misses on one tester only:** probably setup (too close, poor light, part of the body out of frame).
- **Lots of misses for everyone:** scoring is too strict, or some moves are hard to track. Use debug info to find which ones.
- **FPS avg/min:** if min < 12, consider making Lite the only option on that kind of device.

## Tuning knobs (in the code)

| What | Where |
|---|---|
| Angle tolerance and timing window per difficulty | `src/scoring/difficulty.ts` |
| Rating thresholds (perfect/great/ok) | `src/scoring/judge.ts` |
| Leg vs arm weight | `src/routine/types.ts` (`DEFAULT_WEIGHTS`) |
| Pose shapes | `src/routine/poses.ts` |
| Default timing offset | `src/main.ts` (`offsetMs`) |
| Smoothing (jitter vs lag) | `src/pose/smoothing.ts` |

## Results log

| Date | Tester | Device | Model / FPS | Difficulty | Score / stars | Timing | Notes |
|---|---|---|---|---|---|---|---|
| | | | | | | | |
