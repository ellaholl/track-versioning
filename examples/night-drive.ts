import { buildSet, type ClipSpec, type SetSpec } from "./build-set.ts";

type Notes = NonNullable<ClipSpec["notes"]>;

const bassline: Notes = [33, 33, 45, 33, 36, 36, 48, 31].map((pitch, i) => [pitch, i * 2, 1.5, 100]);
const melody: Notes = [
  [69, 0, 1, 96], [72, 1, 1, 90], [76, 2, 2, 104], [74, 4, 1, 92], [72, 5, 1, 88], [69, 6, 2, 98],
  [67, 8, 1, 90], [69, 9, 1, 92], [72, 10, 2, 100], [71, 12, 2, 90], [67, 14, 2, 86],
];
const beat: Notes = Array.from({ length: 16 }, (_, i) => [i % 4 === 2 ? 38 : i % 2 === 0 ? 36 : 42, i, 0.25, 100]);
const chords: Notes = [57, 60, 64, 55, 59, 62].map((pitch, i) => [pitch, i < 3 ? 0 : 8, 8, 70]);

const clip = (id: number, bar: number, bars: number, name: string, notes: Notes): ClipSpec => ({
  id, at: (bar - 1) * 4, length: bars * 4, name, notes,
});

const before: SetSpec = {
  tempo: 118,
  locators: [{ id: 0, name: "Verse", time: 16 }, { id: 1, name: "Chorus", time: 48 }],
  tracks: [
    {
      id: 1, name: "Drums", volume: 0.9,
      devices: [{ id: 0, type: "DrumGroupDevice", name: "Dusty Kit" }],
      clips: [clip(0, 5, 4, "Beat", beat), clip(1, 9, 4, "Beat", beat), clip(2, 13, 4, "Beat", beat)],
    },
    {
      id: 2, name: "Bass",
      devices: [
        { id: 0, type: "Operator" },
        { id: 1, type: "AutoFilter2", parameters: { Filter_Frequency: [420, 20000] } },
      ],
      clips: [clip(0, 5, 4, "Bassline", bassline), clip(1, 9, 4, "Bassline", bassline), clip(2, 13, 4, "Bassline", bassline)],
    },
    { id: 3, name: "Lead", devices: [{ id: 0, type: "InstrumentVector" }], clips: [clip(0, 9, 4, "Hook", melody)] },
    { id: 4, name: "Old Pad", devices: [{ id: 0, type: "Drift" }], clips: [clip(0, 1, 4, "Chords", chords)] },
  ],
};

const after: SetSpec = {
  tempo: 122,
  noise: 5,
  locators: [{ id: 0, name: "Verse", time: 16 }, { id: 1, name: "Chorus", time: 48 }, { id: 2, name: "Outro", time: 64 }],
  tracks: [
    {
      id: 1, name: "Drums", volume: 1.13,
      devices: [{ id: 0, type: "DrumGroupDevice", name: "Dusty Kit" }, { id: 1, type: "GlueCompressor" }],
      clips: [clip(0, 5, 4, "Beat", beat), clip(1, 9, 4, "Beat", beat), clip(2, 13, 4, "Beat", beat), clip(3, 17, 4, "Beat", beat)],
    },
    {
      id: 2, name: "Bass",
      devices: [
        { id: 0, type: "Operator" },
        { id: 1, type: "AutoFilter2", parameters: { Filter_Frequency: [1250, 20000] } },
      ],
      clips: [clip(0, 5, 4, "Bassline", bassline), clip(1, 9, 4, "Bassline", bassline), clip(2, 13, 4, "Bassline", bassline)],
    },
    {
      id: 3, name: "Lead",
      devices: [{ id: 0, type: "InstrumentVector" }, { id: 1, type: "Reverb" }],
      clips: [clip(0, 13, 4, "Hook", [...melody.slice(0, 9), [76, 12, 1, 100], [79, 13, 3, 108]])],
    },
    { id: 5, name: "Strings", devices: [{ id: 0, type: "InstrumentVector" }], clips: [clip(0, 13, 8, "Swell", chords)] },
  ],
};

/** Two versions of a made-up song, so anyone can try the site without owning Live. */
export const nightDrive = { before: buildSet(before), after: buildSet(after) };
