# Track Versioning

See what changed between two versions of a song made in Ableton Live. Choose two saved Live Sets (`.als` files) and get a plain-language list, with each track's clips and notes drawn before and after:

```text
Song
- Tempo: 118 BPM → 122 BPM
Bass
- Auto Filter › Filter Frequency: 420 Hz → 1.25 kHz
Lead
- Clip “Hook” moved from bar 9 to bar 13
```

The site runs entirely in your browser. Your files are never uploaded, and the page's security policy blocks it from sending data anywhere. It only reads `.als` files and never changes them.

## What it compares

- **Song:** tempo, time signature, markers, scenes
- **Tracks:** added, removed, renamed, reordered, regrouped, color, volume, pan, sends, mute
- **Devices:** added, removed, reordered, turned on or off, knob values, and devices inside racks
- **Clips:** added, removed, moved, renamed, resized, looped, and which MIDI notes changed
- **Automation:** added, edited or removed

## Limits

- Third-party plugins only show that their settings changed, because Live stores those in a private format.
- Some built-in device settings aren't knobs and aren't compared yet.
- It isn't checked against Live 10 or 11 yet. Live's file format is undocumented, so please report anything that looks wrong.

## Development

Needs Node 24 or later.

```sh
npm install
npm run site:dev    # the site, at a local address
npm test
npm run typecheck
npm run lint
```

`src/parse.ts` turns a Set's XML into a model, `src/diff.ts` compares two models, and `web/` draws the result. Every kind of change has a test that makes that one change and expects exactly one line.

Saving snapshots, restoring old versions and a command-line tool are planned but not built.

## Trademarks

This is an independent project. It is not affiliated, associated, authorized, endorsed by, or in any way officially connected with Ableton AG. Ableton and Live are trademarks of Ableton AG.
