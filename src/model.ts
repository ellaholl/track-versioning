export interface SetModel {
  liveVersion: string | undefined;
  tempo: number;
  timeSignature: { numerator: number; denominator: number };
  tracks: Track[];
  scenes: Scene[];
  locators: Locator[];
}

export type TrackKind = "audio" | "midi" | "group" | "return" | "main";

export interface Track {
  id: string;
  kind: TrackKind;
  name: string;
  /** Empty when Live chose the name itself, as in "1-MIDI". */
  userName: string;
  color: string;
  groupId: string | undefined;
  mixer: Parameter[];
  devices: Device[];
  clips: Clip[];
}

export interface Scene {
  id: string;
  name: string;
}

export interface Locator {
  id: string;
  name: string;
  time: number;
}

export interface Device {
  id: string;
  type: string;
  name: string;
  parameters: Parameter[];
  samples: string[];
  /** Fingerprint of a third-party plugin's private settings, which can't be read. */
  pluginState: string | undefined;
  chains: Chain[];
}

export interface Chain {
  id: string;
  name: string;
  parameters: Parameter[];
  devices: Device[];
}

export type Unit = "switch" | "gain" | "pan" | "percent" | "hertz" | "none";

export interface Parameter {
  path: string;
  label: string;
  value: number | boolean | string;
  unit: Unit;
  /** Fingerprint of the automation line drawn for this parameter, if there is one. */
  automation: string | undefined;
}

export interface Note {
  pitch: number;
  time: number;
  duration: number;
  velocity: number;
  muted: boolean;
}

export interface Clip {
  id: string;
  kind: "audio" | "midi";
  name: string;
  color: string;
  view: "arrangement" | "session";
  /** Start in beats for the Arrangement, or the scene's id for the Session. */
  position: number | string;
  length: number;
  loop: string;
  muted: boolean;
  warped: boolean;
  sample: string | undefined;
  notes: Note[];
}
