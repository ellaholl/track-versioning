import { clipStatus, compareNotes, matchClips } from "../../src/diff.ts";
import { noteName } from "../../src/format.ts";
import type { Clip, SetModel, Track } from "../../src/model.ts";

type Status = "same" | "moved" | "changed" | "added" | "removed";
type PlacedClip = Clip & { position: number };

export function svg(tag: string, attributes: Record<string, string | number>, ...children: (Node | string)[]): SVGElement {
  const element = document.createElementNS("http://www.w3.org/2000/svg", tag);
  for (const [name, value] of Object.entries(attributes)) element.setAttribute(name, String(value));
  element.append(...children);
  return element;
}

const arrangementClips = (track: Track | undefined): PlacedClip[] =>
  (track?.clips ?? []).filter((clip): clip is PlacedClip => typeof clip.position === "number");

export function songLength(...sets: SetModel[]): number {
  return Math.max(16, ...sets.flatMap((set) => set.tracks.flatMap((track) => arrangementClips(track).map((clip) => clip.position + clip.length))));
}

export interface View {
  beats: number;
  barLength: number;
  /** Drawing width in pixels, so labels stay readable on a phone. */
  width: number;
  tempoChanged: boolean;
}

/** The track before and after, on the same timeline, with each clip colored by what happened to it. */
export function drawTimeline(before: Track | undefined, after: Track | undefined, view: View): SVGElement | undefined {
  const { beats, barLength, width, tempoChanged } = view;
  const [old, now] = [arrangementClips(before), arrangementClips(after)];
  const clips = matchClips(old, now);
  const status = new Map<Clip, Status>();
  for (const clip of clips.added) status.set(clip, "added");
  for (const clip of clips.removed) status.set(clip, "removed");
  for (const [current, previous] of clips.matched) {
    const result = clipStatus(previous, current, tempoChanged);
    status.set(current, result);
    status.set(previous, result);
  }
  if ([...status.values()].every((value) => value === "same")) return undefined;

  const scale = width / beats;
  const lane = (list: PlacedClip[], y: number): SVGElement[] =>
    list.map((clip) => {
      const w = Math.max(3, clip.length * scale - 2);
      const box = svg("g", { class: `clip ${status.get(clip) ?? "same"}` });
      box.append(svg("rect", { x: clip.position * scale + 1, y, width: w, height: 26, rx: 3 }));
      const name = clip.name || clip.sample || "";
      const letters = Math.floor((w - 12) / 8);
      if (name && letters >= 3) {
        box.append(svg("text", { x: clip.position * scale + 9, y: y + 17 }, name.length > letters ? `${name.slice(0, letters - 1)}…` : name));
      }
      return box;
    });

  const bars = Math.ceil(beats / barLength);
  const step = [1, 2, 4, 8, 16, 32, 64, 128].find((size) => (bars / size) * 48 <= width) ?? 256;
  const grid: SVGElement[] = [];
  for (let bar = 0; bar < bars; bar += step) {
    const x = bar * barLength * scale;
    grid.push(svg("line", { class: "grid", x1: x, x2: x, y1: 14, y2: 78 }), svg("text", { class: "bar", x: x + 4, y: 10 }, String(bar + 1)));
  }
  return svg(
    "svg",
    { viewBox: `0 0 ${width} 80`, role: "img", "aria-label": "This track's clips before (top) and after (bottom). The list describes each change." },
    ...grid,
    ...lane(old, 18),
    ...lane(now, 50),
  );
}

export interface ClipNotes {
  title: string;
  drawing: SVGElement;
}

/** A small piano roll for each MIDI clip whose notes changed. */
export function drawNoteChanges(before: Track | undefined, after: Track | undefined, width: number): ClipNotes[] {
  if (!before || !after) return [];
  return [...matchClips(before.clips, after.clips).matched].flatMap(([now, old]) => {
    const { added, removed, edited } = compareNotes(old.notes, now.notes);
    if (added.length + removed.length + edited.size === 0) return [];
    const all = [...now.notes, ...removed];
    const pitches = all.map((note) => note.pitch);
    const [low, high] = [Math.min(...pitches), Math.max(...pitches)];
    const beats = Math.max(old.length, now.length, 1);
    const row = Math.min(14, 150 / (high - low + 1));
    const height = row * (high - low + 1) + 4;
    const notes = all.map((note) => {
      const kind: Status = added.includes(note) ? "added" : removed.includes(note) ? "removed" : edited.has(note) ? "changed" : "same";
      const rect = svg("rect", {
        class: `note ${kind}`,
        x: (note.time / beats) * width,
        y: (high - note.pitch) * row + 2,
        width: Math.max(4, (note.duration / beats) * width - 3),
        height: Math.max(2, row - 2),
        rx: 2,
      });
      rect.append(svg("title", {}, `${noteName(note.pitch)}${kind === "same" ? "" : `, ${kind}`}`));
      return rect;
    });
    return [
      {
        title: `Notes in ${now.name ? `“${now.name}”` : "the MIDI clip"}, ${noteName(low)} to ${noteName(high)}`,
        drawing: svg("svg", { viewBox: `0 0 ${width} ${height}`, class: "roll", role: "img", "aria-label": "Notes added, removed and edited in this clip" }, ...notes),
      },
    ];
  });
}
