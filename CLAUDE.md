# Backbeat

Browser app: guitar in, bass drum and snare out. Plain ES modules, no build step, no dependencies.

- `src/tempo.js`: tempo and beat detection. No browser APIs, so Node can test it.
- `src/chords.js`: how much the harmony changes between two moments, used by `findOne` in `tempo.js` to place beat 1.
- `src/count-in.js`: hears a spoken or tapped count by its rhythm, and returns the tempo and next beat 1.
- `src/transport.js`: which drum step plays when. Also pure. Times are when a beat is heard; `app.js` subtracts latency.
- `src/patterns.js`: genres. Add one by adding a line; strings must fill exactly one bar (tested).
- `src/sounds.js`: the bass drum and snare sounds, as settings applied to the recorded hits. Add one by adding an entry; match its loudness with `gain`.
- `src/drums.js`: recorded kit from `samples/` (public domain) plus a synthesised one. `tools/build_kit.py` rebuilds the samples; slot lengths must match in both. `src/mic-worklet.js`: microphone capture. `src/app.js`: screen and wiring.
- `src/demo.js`: simulated strumming, used by tests and `?demo=BPM`.

- `build.py`: makes `dist/` for upload. `sw.js` is its offline template and is not used in development. `publish.sh` puts the result on the gh-pages branch.

Rules:
- Run `npm test` after touching detection or timing. `VERBOSE=1 npm test` prints the measured errors.
- A half or double tempo error is tolerable (one button fixes it). A 2/3 or 3/2 error is not: the drums clash.
- The user's hands are on a guitar. Anything needed mid-song must work from a foot pedal key.
