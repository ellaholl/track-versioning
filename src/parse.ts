import type { Chain, Clip, Device, Note, Parameter, SetModel, Track, TrackKind, Unit } from "./model.ts";
import { descendants, find, numberOf, parseXml, valueOf, type Element } from "./xml.ts";

const TRACK_KINDS: Record<string, TrackKind> = {
  AudioTrack: "audio",
  MidiTrack: "midi",
  GroupTrack: "group",
  ReturnTrack: "return",
};

const DEVICE_NAMES: Record<string, string> = {
  Eq8: "EQ Eight",
  FilterEQ3: "EQ Three",
  InstrumentVector: "Wavetable",
  OriginalSimpler: "Simpler",
  MultiSampler: "Sampler",
  UltraAnalog: "Analog",
  StringStudio: "Tension",
  LoungeLizard: "Electric",
  Compressor2: "Compressor",
  GlueCompressor: "Glue Compressor",
  AutoFilter2: "Auto Filter",
  AutoPan2: "Auto Pan",
  StereoGain: "Utility",
  MidiArpeggiator: "Arpeggiator",
  InstrumentGroupDevice: "Instrument Rack",
  AudioEffectGroupDevice: "Audio Effect Rack",
  MidiEffectGroupDevice: "MIDI Effect Rack",
  DrumGroupDevice: "Drum Rack",
};

/** Live marks "before the song starts" with this time. */
const BEFORE_START = -63072000;

export class SetParseError extends Error {
  override name = "SetParseError";
}

/** Turns a Live Set's XML into a model. Unknown elements are ignored, never fatal. */
export function parseSet(xml: string): SetModel {
  const root = parseXml(xml).find((element) => element.tag === "Ableton");
  const set = find(root, "LiveSet");
  if (!root || !set) throw new SetParseError("This file doesn't contain a Live Set.");

  // Live 11 and earlier call the main track "MasterTrack".
  const main = find(set, "MainTrack") ?? find(set, "MasterTrack");
  const mainMixer = find(main, "DeviceChain/Mixer");
  // Live packs the time signature into one number: 201 is 4/4.
  const signature = numberOf(mainMixer, "TimeSignature/Manual", 201);
  const scenes = (find(set, "Scenes")?.children ?? [])
    .filter((element) => element.tag === "Scene")
    .map((element) => ({ id: idOf(element), name: valueOf(element, "Name") ?? "" }));
  const sceneIds = scenes.map((scene) => scene.id);

  const tracks = (find(set, "Tracks")?.children ?? []).flatMap((element) => {
    const kind = TRACK_KINDS[element.tag];
    return kind ? [parseTrack(element, kind, sceneIds)] : [];
  });
  if (main) tracks.push({ ...parseTrack(main, "main", sceneIds), id: "main", name: "Main" });

  return {
    liveVersion: root.attributes["Creator"],
    tempo: numberOf(mainMixer, "Tempo/Manual", 120),
    timeSignature: { numerator: (signature % 99) + 1, denominator: 2 ** Math.floor(signature / 99) },
    tracks,
    scenes,
    locators: (find(set, "Locators/Locators")?.children ?? []).map((element) => ({
      id: idOf(element),
      name: valueOf(element, "Name") ?? "",
      time: numberOf(element, "Time"),
    })),
  };
}

function parseTrack(element: Element, kind: TrackKind, sceneIds: string[]): Track {
  const automation = readAutomation(element);
  const mixer = find(element, "DeviceChain/Mixer");
  const mixerParameters: Parameter[] = [];
  for (const [tag, label, unit] of [
    ["Volume", "Volume", "gain"],
    ["Pan", "Pan", "pan"],
    ["Speaker", "Track on", "switch"],
  ] as const) {
    const parameter = find(mixer, tag);
    if (parameter) mixerParameters.push(makeParameter(parameter, tag, label, unit, automation));
  }
  (find(mixer, "Sends")?.children ?? []).forEach((holder, index) => {
    const send = find(holder, "Send");
    const letter = String.fromCharCode(65 + index);
    if (send) mixerParameters.push(makeParameter(send, `Send/${idOf(holder)}`, `Send ${letter}`, "gain", automation));
  });

  const groupId = valueOf(element, "TrackGroupId");
  return {
    id: idOf(element),
    kind,
    name: valueOf(element, "Name/EffectiveName") ?? "",
    userName: valueOf(element, "Name/UserName") ?? "",
    color: valueOf(element, "Color") ?? valueOf(element, "ColorIndex") ?? "",
    groupId: groupId === "-1" ? undefined : groupId,
    mixer: mixerParameters,
    devices: parseDevices(find(element, "DeviceChain/DeviceChain/Devices"), automation),
    clips: parseClips(element, sceneIds),
  };
}

/** Maps each automated parameter's target id to a fingerprint of its automation line. */
function readAutomation(track: Element): Map<string, string> {
  const result = new Map<string, string>();
  for (const envelope of find(track, "AutomationEnvelopes/Envelopes")?.children ?? []) {
    const target = valueOf(envelope, "EnvelopeTarget/PointeeId");
    const events = find(envelope, "Automation/Events")?.children ?? [];
    // A single event before the start is Live's placeholder, not something the user drew.
    if (target === undefined || !events.some((event) => Number(event.attributes["Time"]) > BEFORE_START)) continue;
    result.set(
      target,
      fingerprint(events.map(({ attributes }) => JSON.stringify({ ...attributes, Id: undefined })).join()),
    );
  }
  return result;
}

function parseDevices(list: Element | undefined, automation: Map<string, string>): Device[] {
  return (list?.children ?? []).map((element) => {
    const isPlugin = /^(Au|Vst3?)?PluginDevice$/.test(element.tag);
    const samples = [...descendants(element, isNestedChain)]
      .filter((child) => child.tag === "SampleRef")
      .map(sampleName)
      .filter((name) => name !== undefined);
    return {
      id: idOf(element),
      type: element.tag,
      name: deviceName(element, isPlugin),
      parameters: parseParameters(element, automation),
      samples,
      pluginState: isPlugin ? pluginState(element) : undefined,
      chains: (find(element, "Branches")?.children ?? []).map((branch) => parseChain(branch, automation)),
    };
  });
}

function parseChain(element: Element, automation: Map<string, string>): Chain {
  const inner = find(element, "DeviceChain")?.children.find((child) => find(child, "Devices"));
  return {
    id: idOf(element),
    name: valueOf(element, "Name/EffectiveName") ?? "",
    parameters: ["Volume", "Pan"].flatMap((tag) => {
      const parameter = find(element, `MixerDevice/${tag}`);
      return parameter ? [makeParameter(parameter, tag, tag, tag === "Pan" ? "pan" : "gain", automation)] : [];
    }),
    devices: parseDevices(find(inner, "Devices"), automation),
  };
}

function isNestedChain(element: Element): boolean {
  return element.tag === "Branches" || element.tag === "ReturnBranches" || element.tag === "Devices";
}

/** Every automatable setting in Live is an element with a <Manual> child, whatever the device. */
function parseParameters(device: Element, automation: Map<string, string>): Parameter[] {
  const result: Parameter[] = [];
  const visit = (element: Element, path: string[], name: string | undefined): void => {
    const counts = new Map<string, number>();
    for (const child of element.children) {
      if (isNestedChain(child)) continue;
      const seen = counts.get(child.tag) ?? 0;
      counts.set(child.tag, seen + 1);
      const segment = seen === 0 ? child.tag : `${child.tag}#${seen}`;
      const childPath = [...path, segment];
      const childName = nonEmpty(valueOf(child, "ParameterName")) ?? nonEmpty(valueOf(child, "Name")) ?? name;
      if (find(child, "Manual")) {
        const label = childName ?? readableLabel(childPath);
        result.push(makeParameter(child, childPath.join("/"), label, unitFor(child, label), automation));
      } else {
        visit(child, childPath, childName);
      }
    }
  };
  visit(device, [], undefined);
  return result;
}

function makeParameter(
  element: Element,
  path: string,
  label: string,
  unit: Unit,
  automation: Map<string, string>,
): Parameter {
  const raw = valueOf(element, "Manual") ?? "";
  const number = Number(raw);
  const value = raw === "true" || raw === "false" ? raw === "true" : raw !== "" && Number.isFinite(number) ? number : raw;
  const target = find(element, "AutomationTarget")?.attributes["Id"];
  return { path, label, value, unit, automation: target === undefined ? undefined : automation.get(target) };
}

function unitFor(element: Element, label: string): Unit {
  const raw = valueOf(element, "Manual");
  if (raw === "true" || raw === "false") return "switch";
  const max = numberOf(element, "MidiControllerRange/Max");
  // Some older devices store frequency on a 0-135 scale, so only call it Hz when the range fits.
  if (/freq/i.test(label) && max > 1000) return "hertz";
  if (/dry ?wet/i.test(label) && max === 1) return "percent";
  return "none";
}

/** "Bands.3/ParameterA/Freq" becomes "Band 4 Freq"; "MacroControls.0" becomes "Macro 1". */
function readableLabel(path: string[]): string {
  return path
    .filter((segment) => segment !== "ParameterA")
    .slice(-3)
    .map((segment) =>
      segment
        .replace(/#\d+$/, "")
        .replace(/^MacroControls\.(\d+)$/, (_, index: string) => `Macro ${Number(index) + 1}`)
        .replace(/^Bands\.(\d+)$/, (_, index: string) => `Band ${Number(index) + 1}`)
        .replace(/_/g, " ")
        .replace(/([a-z\d])([A-Z])/g, "$1 $2"),
    )
    .join(" ");
}

function deviceName(element: Element, isPlugin: boolean): string {
  const custom = nonEmpty(valueOf(element, "UserName"));
  if (custom) return custom;
  if (isPlugin) {
    for (const child of descendants(element, isNestedChain)) {
      if (/PluginInfo$/.test(child.tag)) {
        return nonEmpty(valueOf(child, "PlugName")) ?? nonEmpty(valueOf(child, "Name")) ?? "Plugin";
      }
    }
    return "Plugin";
  }
  return DEVICE_NAMES[element.tag] ?? (element.tag.startsWith("MxDevice") ? "Max device" : readableLabel([element.tag]));
}

function pluginState(element: Element): string {
  const parts: string[] = [];
  for (const child of descendants(element, isNestedChain)) {
    if (/^(Buffer|ProcessorState|ControllerState)$/.test(child.tag)) parts.push(child.text.replace(/\s+/g, ""));
  }
  return fingerprint(parts.join("|"));
}

function parseClips(track: Element, sceneIds: string[]): Clip[] {
  const sequencer = find(track, "DeviceChain/MainSequencer");
  if (!sequencer) return [];
  const clips: Clip[] = [];
  for (const timeline of ["ClipTimeable", "Sample"]) {
    for (const element of find(sequencer, `${timeline}/ArrangerAutomation/Events`)?.children ?? []) {
      const clip = parseClip(element, "arrangement", Number(element.attributes["Time"] ?? 0));
      if (clip) clips.push(clip);
    }
  }
  // Slots line up with scenes, so naming the scene keeps clips in place when a scene is inserted.
  (find(sequencer, "ClipSlotList")?.children ?? []).forEach((slot, index) => {
    const element = find(slot, "ClipSlot/Value")?.children[0];
    const clip = element && parseClip(element, "session", sceneIds[index] ?? `slot-${index}`);
    if (clip) clips.push(clip);
  });
  return clips;
}

function parseClip(element: Element, view: Clip["view"], position: number | string): Clip | undefined {
  const kind = element.tag === "MidiClip" ? "midi" : element.tag === "AudioClip" ? "audio" : undefined;
  if (!kind) return undefined;
  const loopStart = numberOf(element, "Loop/LoopStart");
  const loopEnd = numberOf(element, "Loop/LoopEnd");
  return {
    id: idOf(element),
    kind,
    name: valueOf(element, "Name") ?? "",
    color: valueOf(element, "Color") ?? valueOf(element, "ColorIndex") ?? "",
    view,
    position,
    length: numberOf(element, "CurrentEnd") - numberOf(element, "CurrentStart"),
    loop: [valueOf(element, "Loop/LoopOn") ?? "", loopStart, loopEnd, numberOf(element, "Loop/StartRelative")].join(),
    muted: valueOf(element, "Disabled") === "true",
    warped: valueOf(element, "IsWarped") !== "false",
    sample: kind === "audio" ? sampleName(find(element, "SampleRef")) : undefined,
    notes: kind === "midi" ? parseNotes(element) : [],
  };
}

function parseNotes(clip: Element): Note[] {
  const notes = (find(clip, "Notes/KeyTracks")?.children ?? []).flatMap((keyTrack) =>
    (find(keyTrack, "Notes")?.children ?? []).map((note) => ({
      pitch: numberOf(keyTrack, "MidiKey"),
      time: Number(note.attributes["Time"]),
      duration: Number(note.attributes["Duration"]),
      velocity: Number(note.attributes["Velocity"]),
      muted: note.attributes["IsEnabled"] === "false",
    })),
  );
  return notes.sort((a, b) => a.time - b.time || a.pitch - b.pitch);
}

function sampleName(reference: Element | undefined): string | undefined {
  const path = valueOf(reference, "FileRef/Path") ?? valueOf(reference, "FileRef/RelativePath");
  return nonEmpty(path?.split(/[\\/]/).at(-1));
}

function idOf(element: Element): string {
  return element.attributes["Id"] ?? "";
}

function nonEmpty(value: string | undefined): string | undefined {
  return value === "" ? undefined : value;
}

/** FNV-1a. Only used to notice that something changed, so it needn't be cryptographic. */
function fingerprint(text: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) hash = Math.imul(hash ^ text.charCodeAt(i), 0x01000193);
  return `${text.length}:${(hash >>> 0).toString(16)}`;
}
