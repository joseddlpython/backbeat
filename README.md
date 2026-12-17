# Backbeat

Listens to an acoustic guitar, works out the tempo, and plays a simple bass drum and snare part in the genre you pick. For solo performers.

## Run

    npm start

Open http://localhost:5190 in Chrome or Safari and allow the microphone. There is nothing to install.

1. Pick a beat and how to start the drums. **Basic** (bass drum on 1 and 3, snare on 2 and 4) is the default and suits most songs.
   - **Strumming**: start on beat 1 and hold a steady tempo. The drums join after about 6 to 10 seconds. Does not suit every strumming style.
   - **Voice count**: say "1 … 2 … 1, 2, 3, 4" (or six even counts). The drums enter on the next 1.
   - **Taps**: knock four even beats on the guitar. The drums enter on the next 1.
   - **Type tempo**: type a number from 40 to 220 and press **Start**. One bar of clicks counts you in. Does not use the microphone.
   - In a waltz, count or knock two bars of three: "1, 2, 3, 1, 2, 3".
2. Press **Listen** (or **Start**) and go.
3. If the drums feel half or double speed, press **Double time** or **Half time**. If the bar is in the wrong place, press **This is 1** on beat 1.

Foot pedals that act as a keyboard (Bluetooth page turners) work: Right, Page Down or Space starts and stops; Left, Page Up or 1 marks beat 1; T taps the tempo.

To change the drums, open **Settings** and press a sound to hear it. Bass drum: Natural, Tight, Full, Punchy or Deep. Snare: Natural, Tight, Crisp, Fat or Brushed. **Bass drum ring** makes any bass drum shorter or longer.

## Try it without a guitar

http://localhost:5190/?demo=96 plays a simulated strum at 96 BPM through the same detection.

## Put it on a phone

    npm run publish-app

This uploads the committed source and the built app to GitHub, and GitHub Pages serves the app. Open the link in Safari, then Share > Add to Home Screen. After the first visit it works offline. An installed app picks up a new version the next time it opens online.

To host it elsewhere, run `npm run build` and upload the `dist` folder to any https host.

## Test

    npm test

## Known limits

- Tested on simulated strumming and one real recording so far.
- Beat 1 is judged from the first strum, where chords change, and where the pulse falls. Beat 1 can still be wrong after a long lead-in; use **This is 1**.
- Songs below about 70 or above 140 BPM may be heard at double or half speed.
- Fast bass-strum (around 138 BPM) is heard at half speed with beat 1 in the wrong place. Tap the tempo for those.
- Counts are recognised by rhythm, not words. Talking or noodling after pressing Listen can occasionally pass for a count.
- **Follow my tempo** needs a pickup through an audio interface, or headphones. With an open microphone it hears its own drums.
- Works on an iPhone. Use a cable to the PA: phone speakers have little bass and Bluetooth adds delay.
