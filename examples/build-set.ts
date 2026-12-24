/**
 * Builds small stand-in Sets containing only the elements the parser reads. They are for tests and for
 * the site's example song. Live didn't save them and won't open them.
 */
export interface ClipSpec {
  id: number;
  at: number;
  length: number;
  name?: string;
  color?: number;
  sample?: string;
  warped?: boolean;
  /** [pitch, time, duration, velocity] */
  notes?: [number, number, number, number][];
}

export interface DeviceSpec {
  id: number;
  type: string;
  name?: string;
  on?: boolean;
  /** Each key is an element name; [value, max] when the range matters. */
  parameters?: Record<string, number | [number, number]>;
  chains?: { id: number; name: string; devices: DeviceSpec[] }[];
  plugin?: { name: string; state: string };
}

export interface TrackSpec {
  id: number;
  kind?: "Midi" | "Audio" | "Return" | "Group";
  name?: string;
  autoName?: string;
  color?: number;
  group?: number;
  volume?: number;
  pan?: number;
  on?: boolean;
  devices?: DeviceSpec[];
  clips?: ClipSpec[];
  /** Session clips, one per scene. */
  slots?: (ClipSpec | undefined)[];
  volumeAutomation?: [number, number][];
}

export interface SetSpec {
  tempo?: number;
  signature?: number;
  tracks: TrackSpec[];
  scenes?: { id: number; name?: string }[];
  locators?: { id: number; name: string; time: number }[];
  /** Things Live rewrites on every save, which must never show up in a diff. */
  noise?: number;
}

export function buildSet({ tempo = 120, signature = 201, tracks, scenes = [], locators = [], noise = 0 }: SetSpec): string {
  return `<?xml version="1.0" encoding="UTF-8"?>
<Ableton MajorVersion="5" MinorVersion="12.0_12402" Creator="Ableton Live 12.4.3"><LiveSet>
<NextPointeeId Value="${20000 + noise}" /><SessionScrollPos X="${noise}" Y="0" /><HighlightedTrackIndex Value="${noise}" />
<Tracks>${tracks.map((track) => buildTrack(track, noise)).join("\n")}</Tracks>
<MainTrack><Name><EffectiveName Value="Main" /><UserName Value="" /></Name><DeviceChain><Mixer>
${manual("Tempo", tempo, noise + 1, 200)}${manual("TimeSignature", signature, noise + 2)}${manual("Volume", 1, noise + 3)}
</Mixer><DeviceChain><Devices /></DeviceChain></DeviceChain></MainTrack>
<Scenes>${scenes.map(({ id, name = "" }) => `<Scene Id="${id}"><Name Value="${escape(name)}" /></Scene>`).join("")}</Scenes>
<Locators><Locators>${locators
    .map(({ id, name, time }) => `<Locator Id="${id}"><Time Value="${time}" /><Name Value="${escape(name)}" /></Locator>`)
    .join("")}</Locators></Locators>
</LiveSet></Ableton>`;
}

function buildTrack(track: TrackSpec, noise: number): string {
  const { id, kind = "Midi", name = "", autoName = `${id}-${kind}`, color = 1, group = -1 } = track;
  const volumeTarget = 1000 * id + noise;
  const clips = (track.clips ?? []).map(buildClip).join("");
  const timeline = `<ArrangerAutomation><Events>${clips}</Events></ArrangerAutomation>`;
  const slots = (track.slots ?? [])
    .map((slot, i) => `<ClipSlot Id="${i}"><ClipSlot><Value>${slot ? buildClip(slot) : ""}</Value></ClipSlot></ClipSlot>`)
    .join("");
  const envelope = track.volumeAutomation
    ? `<AutomationEnvelope Id="0"><EnvelopeTarget><PointeeId Value="${volumeTarget}" /></EnvelopeTarget><Automation><Events>${track.volumeAutomation
        .map(([time, value], i) => `<FloatEvent Id="${i + noise}" Time="${time}" Value="${value}" />`)
        .join("")}</Events></Automation></AutomationEnvelope>`
    : "";
  return `<${kind}Track Id="${id}"><LomId Value="${noise}" />
<Name><EffectiveName Value="${escape(name || autoName)}" /><UserName Value="${escape(name)}" /></Name><Color Value="${color}" />
<AutomationEnvelopes><Envelopes>${envelope}</Envelopes></AutomationEnvelopes><TrackGroupId Value="${group}" /><TrackUnfolded Value="${noise % 2 === 0}" />
<DeviceChain><Mixer>${manual("Speaker", track.on ?? true, volumeTarget + 1)}${manual("Pan", track.pan ?? 0, volumeTarget + 2)}${manual("Volume", track.volume ?? 1, volumeTarget)}</Mixer>
<MainSequencer><ClipSlotList>${slots}</ClipSlotList>${kind === "Audio" ? `<Sample>${timeline}</Sample>` : `<ClipTimeable>${timeline}</ClipTimeable>`}</MainSequencer>
<DeviceChain><Devices>${(track.devices ?? []).map(buildDevice).join("")}</Devices></DeviceChain></DeviceChain></${kind}Track>`;
}

function buildDevice({ id, type, name = "", on = true, parameters = {}, chains, plugin }: DeviceSpec): string {
  const settings = Object.entries(parameters)
    .map(([tag, value]) => (Array.isArray(value) ? manual(tag, value[0], 0, value[1]) : manual(tag, value, 0)))
    .join("");
  const branches = chains
    ? `<Branches>${chains
        .map(
          (chain) =>
            `<InstrumentBranch Id="${chain.id}"><Name><EffectiveName Value="${escape(chain.name)}" /></Name><DeviceChain><MidiToAudioDeviceChain Id="0"><Devices>${chain.devices
              .map(buildDevice)
              .join("")}</Devices></MidiToAudioDeviceChain></DeviceChain></InstrumentBranch>`,
        )
        .join("")}</Branches>`
    : "";
  const pluginInfo = plugin
    ? `<PluginDesc><Vst3PluginInfo Id="0"><Name Value="${escape(plugin.name)}" /><Preset><Vst3Preset Id="0"><ProcessorState>${plugin.state}</ProcessorState></Vst3Preset></Preset></Vst3PluginInfo></PluginDesc>`
    : "";
  return `<${type} Id="${id}">${manual("On", on, 0)}<UserName Value="${escape(name)}" />${settings}${pluginInfo}${branches}</${type}>`;
}

function buildClip(clip: ClipSpec): string {
  const tag = clip.sample ? "AudioClip" : "MidiClip";
  const pitches = [...new Set((clip.notes ?? []).map(([pitch]) => pitch))];
  const notes = pitches
    .map(
      (pitch, i) =>
        `<KeyTrack Id="${i}"><Notes>${(clip.notes ?? [])
          .filter((note) => note[0] === pitch)
          .map(([, time, duration, velocity]) => `<MidiNoteEvent Time="${time}" Duration="${duration}" Velocity="${velocity}" NoteId="1" />`)
          .join("")}</Notes><MidiKey Value="${pitch}" /></KeyTrack>`,
    )
    .join("");
  return `<${tag} Id="${clip.id}" Time="${clip.at}"><CurrentStart Value="${clip.at}" /><CurrentEnd Value="${clip.at + clip.length}" />
<Loop><LoopStart Value="0" /><LoopEnd Value="${clip.length}" /><StartRelative Value="0" /><LoopOn Value="true" /></Loop>
<Name Value="${escape(clip.name ?? "")}" /><Color Value="${clip.color ?? 1}" /><Disabled Value="false" /><IsWarped Value="${clip.warped ?? true}" />
${clip.sample ? `<SampleRef><FileRef><Path Value="${escape(clip.sample)}" /></FileRef></SampleRef>` : `<Notes><KeyTracks>${notes}</KeyTracks></Notes>`}</${tag}>`;
}

function manual(tag: string, value: number | boolean, target: number, max?: number): string {
  const range = max === undefined ? "" : `<MidiControllerRange><Min Value="0" /><Max Value="${max}" /></MidiControllerRange>`;
  return `<${tag}><Manual Value="${value}" />${range}<AutomationTarget Id="${target}" /></${tag}>`;
}

function escape(text: string): string {
  return text.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");
}
