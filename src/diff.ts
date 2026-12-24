import { barLength, barPosition, formatValue, noteName, plural, round } from "./format.ts";
import type { Chain, Clip, Device, Note, Parameter, SetModel, Track } from "./model.ts";

export type ChangeKind = "added" | "removed" | "moved" | "changed";

export interface Change {
  kind: ChangeKind;
  area: "song" | "track" | "mixer" | "device" | "clip";
  /** What changed, such as "Auto Filter: Frequency". */
  subject: string;
  /** The full plain-language line. */
  text: string;
  from?: string;
  to?: string;
}

export interface ChangeGroup {
  title: string;
  kind: ChangeKind;
  /** Track ids in the older and newer Set, for showing the track itself. */
  before?: string;
  after?: string;
  changes: Change[];
}

export interface SetDiff {
  groups: ChangeGroup[];
  summary: string;
  /** True when the two Sets seem to be different songs rather than two versions of one. */
  unrelated: boolean;
}

export function diffSets(before: SetModel, after: SetModel): SetDiff {
  const groups: ChangeGroup[] = [];
  const song = diffSong(before, after);
  if (song.length > 0) groups.push({ title: "Song", kind: "changed", changes: song });

  const tracks = pair(before.tracks, after.tracks, [
    (a, b) => a.id === b.id && a.kind === b.kind,
    (a, b) => a.kind === b.kind && a.userName !== "" && a.userName === b.userName,
  ]);
  const moved = movedItems(tracks.matched, before.tracks, after.tracks);
  const context: Context = { before, after };

  // Follow the newer Set's track order, then list what was removed.
  for (const track of after.tracks) {
    const old = tracks.matched.get(track);
    if (!old) {
      groups.push({
        title: track.name,
        kind: "added",
        after: track.id,
        changes: [change("added", "track", track.name, `${kindName(track)} added${contents(track)}`)],
      });
      continue;
    }
    const changes = diffTrack(old, track, moved.has(track), context);
    if (changes.length > 0) {
      groups.push({ title: track.name, kind: "changed", before: old.id, after: track.id, changes });
    }
  }
  for (const track of tracks.removed) {
    groups.push({
      title: track.name,
      kind: "removed",
      before: track.id,
      changes: [change("removed", "track", track.name, `${kindName(track)} removed${contents(track)}`)],
    });
  }

  return { groups, summary: summarize(groups), unrelated: seemUnrelated(before, tracks.matched) };
}

interface Context {
  before: SetModel;
  after: SetModel;
}

function diffSong(before: SetModel, after: SetModel): Change[] {
  const changes: Change[] = [];
  if (!same(before.tempo, after.tempo)) {
    changes.push(valueChange("song", "Tempo", `${round(before.tempo)} BPM`, `${round(after.tempo)} BPM`));
  }
  const [oldSignature, newSignature] = [before, after].map(
    ({ timeSignature }) => `${timeSignature.numerator}/${timeSignature.denominator}`,
  );
  if (oldSignature !== newSignature) {
    changes.push(valueChange("song", "Time signature", oldSignature ?? "", newSignature ?? ""));
  }

  const locators = pair(before.locators, after.locators, [(a, b) => a.id === b.id, (a, b) => a.name === b.name]);
  for (const locator of locators.added) {
    const where = barPosition(locator.time, after.timeSignature);
    changes.push(change("added", "song", "Marker", `Marker “${locator.name}” added at ${where}`));
  }
  for (const locator of locators.removed) {
    changes.push(change("removed", "song", "Marker", `Marker “${locator.name}” removed`));
  }
  for (const [now, old] of locators.matched) {
    if (now.name !== old.name) changes.push(valueChange("song", "Marker", `“${old.name}”`, `“${now.name}”`));
    if (!same(now.time, old.time)) {
      const [from, to] = [barPosition(old.time, before.timeSignature), barPosition(now.time, after.timeSignature)];
      changes.push({ ...valueChange("song", `Marker “${now.name}”`, from, to), kind: "moved" });
    }
  }

  const scenes = pair(before.scenes, after.scenes, [(a, b) => a.id === b.id]);
  if (scenes.added.length > 0) changes.push(change("added", "song", "Scenes", `${plural(scenes.added.length, "scene")} added`));
  if (scenes.removed.length > 0) {
    changes.push(change("removed", "song", "Scenes", `${plural(scenes.removed.length, "scene")} removed`));
  }
  for (const [now, old] of scenes.matched) {
    if (now.name !== old.name) changes.push(valueChange("song", "Scene", `“${old.name}”`, `“${now.name}”`));
  }
  return changes;
}

function diffTrack(before: Track, after: Track, moved: boolean, context: Context): Change[] {
  const changes: Change[] = [];
  // Live renames unnamed tracks by itself (“1-MIDI” becomes “1-Operator”), so only names the user typed count.
  if (before.userName !== after.userName) changes.push(valueChange("track", "Renamed", `“${before.name}”`, `“${after.name}”`));
  if (moved) changes.push(change("moved", "track", "Order", "Moved to a different place in the track order"));
  if (before.color !== after.color) changes.push(change("changed", "track", "Color", "Track color changed"));
  if (before.groupId !== after.groupId) {
    const group = context.after.tracks.find((track) => track.id === after.groupId);
    changes.push(change("moved", "track", "Group", group ? `Moved into the group “${group.name}”` : "Moved out of its group"));
  }
  changes.push(...diffParameters(before.mixer, after.mixer, "mixer", ""));
  changes.push(...diffDevices(before.devices, after.devices, ""));
  changes.push(...diffClips(before.clips, after.clips, context));
  return changes;
}

function diffDevices(before: Device[], after: Device[], prefix: string): Change[] {
  const changes: Change[] = [];
  const devices = pair(before, after, [
    (a, b) => a.type === b.type && a.id === b.id,
    (a, b) => a.type === b.type && a.name === b.name,
  ]);
  const moved = movedItems(devices.matched, before, after);
  for (const device of after) {
    const subject = `${prefix}${device.name}`;
    const old = devices.matched.get(device);
    if (!old) {
      changes.push(change("added", "device", subject, `${subject} added`));
      continue;
    }
    if (old.name !== device.name) changes.push(valueChange("device", `${prefix}Device`, `“${old.name}”`, `“${device.name}”`));
    if (moved.has(device)) changes.push(change("moved", "device", subject, `${subject} moved in the device chain`));
    changes.push(...diffParameters(old.parameters, device.parameters, "device", `${subject} › `));
    if (old.samples.join("\n") !== device.samples.join("\n")) {
      changes.push(
        old.samples.length === 1 && device.samples.length === 1
          ? valueChange("device", `${subject} › sample`, old.samples[0] ?? "", device.samples[0] ?? "")
          : change("changed", "device", subject, `${subject}: samples changed`),
      );
    }
    if (old.pluginState !== device.pluginState) {
      changes.push(change("changed", "device", subject, `${subject}: plugin settings changed`));
    }
    changes.push(...diffChains(old.chains, device.chains, `${subject} › `));
  }
  for (const device of devices.removed) {
    changes.push(change("removed", "device", `${prefix}${device.name}`, `${prefix}${device.name} removed`));
  }
  return changes;
}

function diffChains(before: Chain[], after: Chain[], prefix: string): Change[] {
  const chains = pair(before, after, [(a, b) => a.id === b.id]);
  return [
    ...chains.added.map((chain) => change("added", "device", prefix, `${prefix}chain “${chain.name}” added`)),
    ...chains.removed.map((chain) => change("removed", "device", prefix, `${prefix}chain “${chain.name}” removed`)),
    ...[...chains.matched].flatMap(([now, old]) => {
      const inner = after.length > 1 ? `${prefix}${now.name} › ` : prefix;
      return [
        ...diffParameters(old.parameters, now.parameters, "device", inner),
        ...diffDevices(old.devices, now.devices, inner),
      ];
    }),
  ];
}

function diffParameters(before: Parameter[], after: Parameter[], area: Change["area"], prefix: string): Change[] {
  const old = new Map(before.map((parameter) => [parameter.path, parameter]));
  return after.flatMap((parameter) => {
    const previous = old.get(parameter.path);
    // A setting present in only one file comes from a different Live version, not from the user.
    if (!previous) return [];
    const changes: Change[] = [];
    const subject = `${prefix}${parameter.label}`;
    if (!same(previous.value, parameter.value)) {
      const [from, to] = [formatValue(previous), formatValue(parameter)];
      if (parameter.path === "Speaker") {
        changes.push(change("changed", area, "Mute", parameter.value === true ? "Unmuted" : "Muted"));
      } else if (parameter.path === "On") {
        const device = prefix.replace(/ › $/, "");
        changes.push(change("changed", area, device, `${device} turned ${to}`));
      } else if (from !== to) {
        changes.push(valueChange(area, subject, from, to));
      }
    }
    if (previous.automation !== parameter.automation) {
      const [kind, verb] =
        previous.automation === undefined
          ? (["added", "added"] as const)
          : parameter.automation === undefined
            ? (["removed", "removed"] as const)
            : (["changed", "edited"] as const);
      changes.push(change(kind, area, subject, `${subject}: automation ${verb}`));
    }
    return changes;
  });
}

/** Pairs up clips, preferring ones that stayed put, then ones that moved unchanged. */
export function matchClips(before: Clip[], after: Clip[]): { matched: Map<Clip, Clip>; added: Clip[]; removed: Clip[] } {
  const sameKind = (a: Clip, b: Clip): boolean => a.kind === b.kind && a.view === b.view;
  return pair(before, after, [
    (a, b) => sameKind(a, b) && a.position === b.position && content(a) === content(b),
    (a, b) => sameKind(a, b) && a.position === b.position,
    (a, b) => sameKind(a, b) && content(a) === content(b),
    // Session clips all have the id 0, so ids only help in the Arrangement.
    (a, b) => sameKind(a, b) && a.view === "arrangement" && a.id === b.id,
  ]);
}

export function clipStatus(before: Clip, after: Clip, tempoChanged: boolean): "same" | "moved" | "changed" {
  // An unwarped recording's length in beats follows the tempo, so a tempo change isn't an edit to it.
  const old = tempoChanged && !after.warped ? { ...before, length: after.length, loop: after.loop } : before;
  if (content(old) !== content(after) || before.muted !== after.muted || before.color !== after.color) return "changed";
  return before.position === after.position ? "same" : "moved";
}

function diffClips(before: Clip[], after: Clip[], context: Context): Change[] {
  const clips = matchClips(before, after);
  const changes: Change[] = [];
  for (const clip of after) {
    const old = clips.matched.get(clip);
    const where = place(clip, context.after);
    if (!old) {
      changes.push(change("added", "clip", clipName(clip), `${clipName(clip)} added at ${where}`));
      continue;
    }
    const subject = `${clipName(clip)} at ${where}`;
    if (old.position !== clip.position) {
      const from = place(old, context.before);
      changes.push({ ...valueChange("clip", clipName(clip), from, where), kind: "moved", text: `${clipName(clip)} moved from ${from} to ${where}` });
    }
    if (old.name !== clip.name) changes.push(valueChange("clip", `${subject} › name`, `“${old.name}”`, `“${clip.name}”`));
    if (old.sample !== clip.sample) changes.push(valueChange("clip", `${subject} › sample`, old.sample ?? "none", clip.sample ?? "none"));
    if (old.muted !== clip.muted) changes.push(change("changed", "clip", subject, `${subject} ${clip.muted ? "turned off" : "turned on"}`));
    if (old.color !== clip.color) changes.push(change("changed", "clip", subject, `${subject}: color changed`));
    // An unwarped recording's length in beats follows the tempo, so a tempo change isn't an edit to it.
    const followsTempo = !clip.warped && !same(context.before.tempo, context.after.tempo);
    if (!followsTempo && !same(old.length, clip.length)) {
      const [from, to] = [barLength(old.length, context.before.timeSignature), barLength(clip.length, context.after.timeSignature)];
      changes.push(valueChange("clip", `${subject} › length`, from, to));
    } else if (!followsTempo && old.loop !== clip.loop) {
      changes.push(change("changed", "clip", subject, `${subject}: loop changed`));
    }
    changes.push(...diffNotes(old.notes, clip.notes, subject));
  }
  for (const clip of clips.removed) {
    changes.push(change("removed", "clip", clipName(clip), `${clipName(clip)} removed from ${place(clip, context.before)}`));
  }
  return changes;
}

export interface NoteDiff {
  added: Note[];
  removed: Note[];
  /** Newer note to older note, where only its length, velocity or on/off state changed. */
  edited: Map<Note, Note>;
}

export function compareNotes(before: Note[], after: Note[]): NoteDiff {
  const notes = pair(before, after, [
    (a, b) => a.pitch === b.pitch && same(a.time, b.time) && sameNote(a, b),
    (a, b) => a.pitch === b.pitch && same(a.time, b.time),
  ]);
  return {
    added: notes.added,
    removed: notes.removed,
    edited: new Map([...notes.matched].filter(([now, old]) => !sameNote(old, now))),
  };
}

function diffNotes(before: Note[], after: Note[], subject: string): Change[] {
  const { added, removed, edited } = compareNotes(before, after);
  const names = (notes: Note[]): string =>
    notes.length > 4 ? "" : ` (${[...new Set(notes.map(({ pitch }) => noteName(pitch)))].join(", ")})`;
  const changes: Change[] = [];
  if (added.length > 0) changes.push(change("added", "clip", subject, `${subject}: ${plural(added.length, "note")} added${names(added)}`));
  if (removed.length > 0) {
    changes.push(change("removed", "clip", subject, `${subject}: ${plural(removed.length, "note")} removed${names(removed)}`));
  }
  if (edited.size > 0) {
    const notes = [...edited.keys()];
    changes.push(change("changed", "clip", subject, `${subject}: ${plural(notes.length, "note")} edited${names(notes)}`));
  }
  return changes;
}

/** Pairs items by trying each rule in turn, strongest first. Each item is used at most once. */
function pair<T extends object>(
  before: T[],
  after: T[],
  rules: ((a: T, b: T) => boolean)[],
): { matched: Map<T, T>; added: T[]; removed: T[] } {
  const matched = new Map<T, T>();
  const unused = new Set(before);
  for (const rule of rules) {
    for (const now of after) {
      if (matched.has(now)) continue;
      for (const old of unused) {
        if (!rule(old, now)) continue;
        matched.set(now, old);
        unused.delete(old);
        break;
      }
    }
  }
  return { matched, added: after.filter((item) => !matched.has(item)), removed: [...unused] };
}

/** The smallest set of items that must have moved: everything outside the longest run still in order. */
function movedItems<T>(matched: Map<T, T>, before: T[], after: T[]): Set<T> {
  const index = new Map(before.map((item, i) => [item, i]));
  const items = after.flatMap((item) => {
    const old = matched.get(item);
    return old === undefined ? [] : [{ item, was: index.get(old) ?? 0 }];
  });
  const best = items.map(() => 1);
  const previous = items.map(() => -1);
  let end = -1;
  items.forEach(({ was }, i) => {
    for (let j = 0; j < i; j++) {
      if ((items[j]?.was ?? 0) < was && (best[j] ?? 0) + 1 > (best[i] ?? 0)) {
        best[i] = (best[j] ?? 0) + 1;
        previous[i] = j;
      }
    }
    if (end === -1 || (best[i] ?? 0) > (best[end] ?? 0)) end = i;
  });
  const moved = new Set(items.map(({ item }) => item));
  for (let i = end; i !== -1; i = previous[i] ?? -1) {
    const kept = items[i];
    if (kept) moved.delete(kept.item);
  }
  return moved;
}

function seemUnrelated(before: SetModel, matched: Map<Track, Track>): boolean {
  const own = [...matched].filter(([track]) => track.kind !== "main" && track.kind !== "return");
  const named = own.filter(([now, old]) => now.userName !== "" && old.userName !== "");
  if (before.tracks.length < 3) return false;
  return own.length === 0 || (named.length >= 3 && named.every(([now, old]) => now.userName !== old.userName));
}

function summarize(groups: ChangeGroup[]): string {
  if (groups.length === 0) return "No changes";
  const count = (kind: ChangeKind): number => groups.filter((group) => group.kind === kind && group.title !== "Song").length;
  const parts = (["added", "removed", "changed"] as const).flatMap((kind) =>
    count(kind) > 0 ? [`${plural(count(kind), "track")} ${kind}`] : [],
  );
  if (groups[0]?.title === "Song") parts.push(plural(groups[0].changes.length, "song-wide change"));
  return parts.join(", ");
}

function content(clip: Clip): string {
  return JSON.stringify([clip.name, clip.length, clip.loop, clip.sample, clip.notes]);
}

function clipName(clip: Clip): string {
  return clip.name ? `Clip “${clip.name}”` : clip.kind === "midi" ? "MIDI clip" : "Audio clip";
}

function place(clip: Clip, set: SetModel): string {
  if (typeof clip.position === "number") return barPosition(clip.position, set.timeSignature);
  const index = set.scenes.findIndex((scene) => scene.id === clip.position);
  const name = set.scenes[index]?.name;
  return name ? `scene “${name}”` : `scene ${index + 1}`;
}

function kindName(track: Track): string {
  return { audio: "Audio track", midi: "MIDI track", group: "Group", return: "Return track", main: "Main track" }[track.kind];
}

function contents(track: Track): string {
  const parts = track.devices.map((device) => device.name);
  if (track.clips.length > 0) parts.push(plural(track.clips.length, "clip"));
  return parts.length > 0 ? ` (${parts.join(", ")})` : "";
}

function sameNote(a: Note, b: Note): boolean {
  return same(a.duration, b.duration) && same(a.velocity, b.velocity) && a.muted === b.muted;
}

/** Live can write the same knob position with slightly different decimals, which isn't a change. */
function same(a: Parameter["value"], b: Parameter["value"]): boolean {
  if (typeof a !== "number" || typeof b !== "number") return a === b;
  return Math.abs(a - b) <= Math.max(1e-6, 1e-4 * Math.min(Math.abs(a), Math.abs(b)));
}

function change(kind: ChangeKind, area: Change["area"], subject: string, text: string): Change {
  return { kind, area, subject, text };
}

function valueChange(area: Change["area"], subject: string, from: string, to: string): Change {
  return { kind: "changed", area, subject, text: `${subject}: ${from} → ${to}`, from, to };
}
