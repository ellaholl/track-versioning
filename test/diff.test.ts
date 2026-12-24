import { expect, test } from "vitest";
import { diffSets, parseSet } from "../src/index.ts";
import { buildSet, type ClipSpec, type SetSpec, type TrackSpec } from "../examples/build-set.ts";

const riff: ClipSpec = { id: 0, at: 0, length: 4, notes: [[60, 0, 1, 100], [64, 1, 1, 100]] };
const bass: TrackSpec = {
  id: 1,
  name: "Bass",
  devices: [
    { id: 0, type: "Operator" },
    { id: 1, type: "AutoFilter2", parameters: { Filter_Frequency: [400, 20000], DryWet: [1, 1] } },
  ],
  clips: [riff],
};
const lead: TrackSpec = { id: 2, name: "Lead", devices: [{ id: 0, type: "Operator" }] };
const vocals: TrackSpec = { id: 3, kind: "Audio", clips: [{ id: 0, at: 0, length: 8, sample: "C:\\songs\\vox.wav" }] };
const base: SetSpec = { tracks: [bass, lead, vocals], scenes: [{ id: 0 }, { id: 1 }] };

function changes(before: SetSpec, after: SetSpec): string[] {
  const { groups } = diffSets(parseSet(buildSet(before)), parseSet(buildSet(after)));
  return groups.flatMap((group) => group.changes.map((change) => `${group.title} | ${change.text}`));
}

const withBass = (edit: Partial<TrackSpec>): SetSpec => ({ ...base, tracks: [{ ...bass, ...edit }, lead, vocals] });
const withRiff = (edit: Partial<ClipSpec>): SetSpec => withBass({ clips: [{ ...riff, ...edit }] });

test("reports nothing for things Live rewrites on every save", () => {
  expect(changes(base, { ...base, noise: 7 })).toEqual([]);
});

// Each row makes one change and must produce exactly one line.
test.each<[string, SetSpec, string]>([
  ["tempo", { ...base, tempo: 128 }, "Song | Tempo: 120 BPM → 128 BPM"],
  ["time signature", { ...base, signature: 200 }, "Song | Time signature: 4/4 → 3/4"],
  ["marker", { ...base, locators: [{ id: 0, name: "Drop", time: 16 }] }, "Song | Marker “Drop” added at bar 5"],
  ["scene", { ...base, scenes: [{ id: 0 }, { id: 5 }, { id: 1 }] }, "Song | 1 scene added"],
  ["track renamed", withBass({ name: "Sub" }), "Sub | Renamed: “Bass” → “Sub”"],
  ["track color", withBass({ color: 9 }), "Bass | Track color changed"],
  ["track added", { ...base, tracks: [...base.tracks, { id: 9, name: "Pad" }] }, "Pad | MIDI track added"],
  ["track removed", { ...base, tracks: [bass, vocals] }, "Lead | MIDI track removed (Operator)"],
  ["track moved", { ...base, tracks: [lead, vocals, bass] }, "Bass | Moved to a different place in the track order"],
  ["volume", withBass({ volume: 0.5 }), "Bass | Volume: 0 dB → -6 dB"],
  ["pan", withBass({ pan: -0.5 }), "Bass | Pan: center → 25L"],
  ["mute", withBass({ on: false }), "Bass | Muted"],
  ["automation", withBass({ volumeAutomation: [[-63072000, 1], [4, 0.5]] }), "Bass | Volume: automation added"],
  ["clip moved", withRiff({ at: 8 }), "Bass | MIDI clip moved from bar 1 to bar 3"],
  ["clip renamed", withRiff({ name: "Hook" }), "Bass | Clip “Hook” at bar 1 › name: “” → “Hook”"],
  ["clip length", withRiff({ length: 8 }), "Bass | MIDI clip at bar 1 › length: 1 bar → 2 bars"],
  ["clip removed", withBass({ clips: [] }), "Bass | MIDI clip removed from bar 1"],
  ["note added", withRiff({ notes: [...(riff.notes ?? []), [67, 2, 1, 100]] }), "Bass | MIDI clip at bar 1: 1 note added (G3)"],
  ["note edited", withRiff({ notes: [[60, 0, 1, 50], [64, 1, 1, 100]] }), "Bass | MIDI clip at bar 1: 1 note edited (C3)"],
])("finds exactly one change: %s", (_, after, expected) => {
  expect(changes(base, after)).toEqual([expected]);
});

test("device changes: knob, bypass, added, removed and reordered", () => {
  const [operator, filter] = bass.devices ?? [];
  if (!operator || !filter) throw new Error("fixture changed");
  const devices = (list: TrackSpec["devices"]): string[] => changes(base, withBass({ devices: list ?? [] }));
  expect(devices([operator, { ...filter, parameters: { Filter_Frequency: [2500, 20000], DryWet: [0.5, 1] } }])).toEqual([
    "Bass | Auto Filter › Filter Frequency: 400 Hz → 2.5 kHz",
    "Bass | Auto Filter › Dry Wet: 100% → 50%",
  ]);
  expect(devices([operator, { ...filter, on: false }])).toEqual(["Bass | Auto Filter turned off"]);
  expect(devices([operator, filter, { id: 2, type: "Reverb" }])).toEqual(["Bass | Reverb added"]);
  expect(devices([operator])).toEqual(["Bass | Auto Filter removed"]);
  expect(devices([filter, operator])).toHaveLength(1);
});

test("looks inside racks", () => {
  const rack = (volume: number, extra: boolean): SetSpec =>
    withBass({
      devices: [
        {
          id: 0,
          type: "InstrumentGroupDevice",
          name: "Layers",
          chains: [
            {
              id: 0,
              name: "Low",
              devices: [
                { id: 0, type: "Operator", parameters: { Volume: volume } },
                ...(extra ? [{ id: 1, type: "Reverb" }] : []),
              ],
            },
          ],
        },
      ],
    });
  expect(changes(rack(1, false), rack(2, true))).toEqual([
    "Bass | Layers › Operator › Volume: 1 → 2",
    "Bass | Layers › Reverb added",
  ]);
});

test("third-party plugins only say that settings changed", () => {
  const plugin = (state: string): SetSpec =>
    withBass({ devices: [{ id: 0, type: "PluginDevice", plugin: { name: "Serum", state } }] });
  expect(changes(plugin("AAFF"), plugin("AAFE"))).toEqual(["Bass | Serum: plugin settings changed"]);
  expect(changes(plugin("AA FF"), plugin("AAFF"))).toEqual([]);
});

test("inserting a scene doesn't make Session clips look moved", () => {
  const session = (scenes: number[], slots: TrackSpec["slots"]): SetSpec => ({
    tracks: [{ id: 1, name: "Bass", slots: slots ?? [] }],
    scenes: scenes.map((id) => ({ id })),
  });
  expect(changes(session([0, 1], [riff, riff]), session([0, 7, 1], [riff, undefined, riff]))).toEqual(["Song | 1 scene added"]);
});

test("an unwarped recording doesn't look trimmed when the tempo changes", () => {
  const recording = (tempo: number, length: number): SetSpec => ({
    tempo,
    tracks: [{ id: 1, name: "Vox", kind: "Audio", clips: [{ id: 0, at: 0, length, sample: "vox.wav", warped: false }] }],
  });
  expect(changes(recording(120, 8), recording(60, 4))).toEqual(["Song | Tempo: 120 BPM → 60 BPM"]);
});

test("ignores the name Live gives a track by itself", () => {
  const named = (autoName: string): SetSpec => ({ tracks: [{ id: 1, autoName }] });
  expect(changes(named("1-MIDI"), named("1-Operator"))).toEqual([]);
});

test("warns when the two files look like different songs", () => {
  const song = (names: string[]): SetSpec => ({ tracks: names.map((name, i) => ({ id: i, name })) });
  const unrelated = (a: string[], b: string[]): boolean =>
    diffSets(parseSet(buildSet(song(a))), parseSet(buildSet(song(b)))).unrelated;
  expect(unrelated(["Bass", "Drums", "Keys"], ["Vox", "Strings", "Horn"])).toBe(true);
  expect(unrelated(["Bass", "Drums", "Keys"], ["Sub", "Drums", "Keys"])).toBe(false);
});

test("rejects XML that isn't a Set", () => {
  expect(() => parseSet("<Ableton />")).toThrow("doesn't contain a Live Set");
});
