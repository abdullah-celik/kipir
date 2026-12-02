# Dance Game: Project Outline

*Name: **Kıpır** (Turkish for "lively, fidgety"). Repo: `kipir`*

A browser-based dance game that uses any device's camera to track your body and score how well you copy a routine. Game first; a teaching product may come later if the game works well.

## 1. Decisions so far

| Topic | Decision |
|---|---|
| Goal | Side project, non-profit |
| Builder | Solo developer (with Claude's help) |
| First form | **Game** (scoring and fun) to prove the tech and the fun; teaching features come later |
| Platform | Web app (phone, tablet, laptop browser) |
| Stack | TypeScript + Vite, canvas rendering |
| Pose tracking | MediaPipe Pose Landmarker (on-device, in-browser) |
| Play modes | Solo and local 2-player (two people in the same camera frame) |
| Routines | Generic dances from openly licensed videos, plus traditional Turkish dances (e.g. **halay**) |
| Music | Openly licensed or royalty-free tracks (see §6 on why "original songs" is not an option) |
| Coach | Animated skeleton or avatar driven by the routine's pose data (no dancer video shown) |
| Visual style | Per routine: **neon arcade** for generic tracks; **neon arcade + Turkish folk** (kilim or tile patterns, warm accents) for traditional routines |
| Orientation | Adaptive: portrait and landscape for solo; 2-player switches to landscape |
| Languages | English + Turkish from the start |
| Reference dances | Taken from online videos with open licenses (pose data extracted; see §5) |
| Hosting | GitHub repo + GitHub Pages (HTTPS, needed for camera access) |

## 2. Core game loop

1. Pick a routine (song + choreography) and a mode (solo or 2-player).
2. Calibration: stand back until your whole body is in frame (2-player: both players).
3. Countdown, then the music starts. A reference dancer (a video or skeleton "coach") shows the moves; upcoming moves are previewed.
4. Each beat or move: compare the player's pose to the reference and rate it **Perfect / Good / OK / Miss**.
5. Combo multiplier, live score, simple effects.
6. Results screen: score, star rating, accuracy per move, and in 2-player mode a winner.

## 3. Feature scope

### MVP (v0.1): "Does it feel good?"
- Camera access, skeleton overlay, mirror view
- One routine with one royalty-free track
- Solo mode with scoring and a results screen
- Works on a mid-range phone at at least 20 fps

### v0.2: "Is it a game?"
- Local 2-player (MediaPipe tracks up to 2 poses; assign left and right player)
- Routine select menu; 3–5 routines, including one halay
- Local high scores (localStorage)
- Difficulty: Easy (key poses only) / Normal (every beat)

### v0.3: "Content pipeline"
- **Routine extractor tool:** load a video, pull poses out frame by frame, mark the BPM and beat offset, trim, and export as JSON
- Record-your-own routine via webcam
- More routines (generic and traditional)

### Later: path toward teaching
- Practice mode: slow speed, looped phrases, hold-until-matched
- Feedback on each limb ("raise your left arm")
- Progress tracking; teacher upload and share links

## 4. Technical architecture

```
src/
  camera/      getUserMedia, mirroring, resolution handling
  pose/        MediaPipe wrapper, smoothing, multi-person tracking
  routine/     routine format, loader, beat timeline
  scoring/     pose comparison, timing windows, combo
  audio/       Web Audio playback, sync clock (audio = master clock)
  render/      canvas: camera feed, skeletons, coach, HUD, effects
  screens/     menu, calibration, game, results
  tools/       routine extractor (dev-only page)
public/
  routines/    <id>/routine.json, audio, coach video or thumbnail
```

**Routine format (draft):**
```json
{
  "id": "halay-basic",
  "title": "Halay (Basic)",
  "bpm": 100,
  "offsetMs": 1200,
  "audio": "halay.mp3",
  "license": { "audio": "CC BY 4.0 – Artist", "choreo": "Traditional" },
  "moves": [
    { "beat": 4, "durationBeats": 2, "pose": [[x, y, visibility], "...33 landmarks"], "weight": 1 }
  ]
}
```

**Scoring approach:**
- Compare **joint angles** (elbows, shoulders, hips, knees), not raw positions, so different body sizes and distances from the camera don't matter.
- Weight the limbs that matter for each move (halay = legs, shoulders and arm-linking posture).
- Timing window: take the best match within ±150–250 ms of the beat.
- Smooth the landmarks (One Euro filter) to reduce jitter.

**Key risks to test early:**
- Phone performance (try the lite vs full model)
- Audio/video latency, which needs a calibration offset
- 2-player: keeping track of who is who when players cross over (assign by left/right position)
- Footwork-heavy dances like halay: legs are tracked less reliably than arms, so they need forgiving scoring

## 5. Content plan

**Generic routines:**
- Sources: videos with open licenses only: Creative Commons (CC BY / CC0) on Wikimedia Commons, YouTube's "Creative Commons" filter, Pexels/Pixabay (free licenses), or **recording our own**.
- Keep the source and license of every video in `routine.json`.

**Traditional Turkish dances:**
- Folk dance steps like halay, horon, zeybek and Kolbastı-style moves are traditional, so the steps themselves are generally free to use.
- A specific *video* or *recording* of them is still owned by whoever made it. Use CC-licensed videos, or record a friend or yourself doing the steps (the cleanest option).
- Candidates: Halay (basic step pattern, easy, good first one), Horon (fast, energetic), Zeybek (slow, dramatic, good for "hold the pose" moves).

## 6. Music and licensing

**Can we use the original songs because it's non-profit?** Unfortunately no. Copyright applies whether or not you make money; "non-profit" is not an exemption, and publicly sharing a game with copyrighted songs can still get it taken down. (General info, not legal advice.)

**Plan:**
1. **Royalty-free or CC-licensed tracks** for generic routines (Free Music Archive, Pixabay Music, ccMixter, Incompetech; check each license, prefer CC0 or CC BY).
2. **Traditional folk melodies:** many traditional Turkish tunes are old enough that the *composition* is public domain, but each *recording* is protected. Use CC-licensed recordings, or ask a local musician or friend to record one (davul + zurna for halay is iconic).
3. Optional **"bring your own MP3"** mode: the player loads a file locally and nothing is redistributed. Good for personal fun, but choreography won't sync perfectly unless the BPM matches.

## 7. Milestones (side-project pace)

| Milestone | Outcome | Est. |
|---|---|---|
| M0 Setup | Vite + TS repo, camera and MediaPipe skeleton on screen, deployed to a free host (GitHub Pages, Netlify or Vercel) | ~1 weekend |
| M1 Core loop | One routine, audio sync, scoring, results (= MVP) | 1–2 weeks |
| M2 Playtest | Test on 3+ phones and with 5+ friends; tune scoring (tooling done: settings, timing analysis, reports; see PLAYTEST.md) | 1 week |
| M3 2-player + menu | Local versus mode, routine select, high scores (done: 3 routines incl. halay, phone-first coach view) | 1–2 weeks |
| M4 Content tool | Routine extractor; add halay plus 2–3 generic routines (tool done: Routine Studio; content still to collect) | 2 weeks |
| M5 Polish | Effects, sounds, onboarding, PWA install | ongoing |
| Decision point | Is it fun? Do people replay it? Then decide whether to add teaching features | — |

## 8. Success criteria for the game phase
- Tracking holds at at least 20 fps on a mid-range phone
- Players agree that the score "feels fair"
- Friends play it more than once without being asked
- Halay routine is recognisable and fun in 2-player mode

## 9. Settled design decisions

**Coach: animated skeleton**
- The routine's pose data drives a glowing stick figure or simple avatar, mirrored so it faces the player.
- A preview strip shows the next 2–3 moves as small pose icons.
- Since the source dancer's video is never shown, the game ships only pose data, which keeps files small.

**Visual style: chosen per routine**
- Each `routine.json` gets a `"theme": "neon" | "folk-neon"` field.
- `neon`: dark background, magenta, cyan and lime glow, beat-pulsing grid.
- `folk-neon`: the same arcade base with kilim or tile pattern borders, a warm red, gold and turquoise palette, and folk motifs in rating pop-ups.

**Orientation: adaptive**
- Portrait (solo): coach on top, camera and skeleton below.
- Landscape (solo): coach beside the camera.
- 2-player: requires landscape; shows a "rotate your device" prompt in portrait.

**Languages: English + Turkish**
- All UI text lives in `src/i18n/{en,tr}.json` from day one.
- Default language comes from the browser, with a toggle in settings.
- Routine titles get both languages (`"title": { "en": "...", "tr": "..." }`).

**Reference dances: from online videos**
- Only use videos whose license allows reuse: CC0 or CC BY (Wikimedia Commons, YouTube's "Creative Commons" filter, Pexels/Pixabay).
- Use the routine extractor tool (v0.3) to pull poses out of each video. Only the extracted pose data ships with the game.
- Credit every source in `routine.json` (`license.choreoSource`, URL, author) and on a Credits screen.
- Until the extractor exists, the MVP routine will be extracted with a one-off script, or built by hand from key poses.

**Hosting: GitHub + GitHub Pages**
- Deploy the Vite build through GitHub Actions to Pages, which serves over HTTPS (required for camera access).

**Name: "Kıpır"**
- Turkish for "lively, fidgety". Replaces the working title "Dance Just", which was too close to Ubisoft's trademarked "Just Dance".
- Shown as "Kıpır"; written `kipir` in the repo name, URLs and code.
- Avoid copying Just Dance's look and terms too (e.g. its rating words or "coach" branding in marketing). Keep the identity our own: neon arcade + Turkish folk.

## 10. Remaining open questions
- [x] Final public name: Kıpır
- [ ] Which specific generic tracks and halay recordings to use (to find during M1 and M4)
