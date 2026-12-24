import type { Parameter, SetModel } from "./model.ts";

const NOTE_NAMES = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];

/** Live calls MIDI note 60 "C3". */
export function noteName(pitch: number): string {
  return `${NOTE_NAMES[pitch % 12] ?? "?"}${Math.floor(pitch / 12) - 2}`;
}

export function round(value: number, digits = 2): string {
  return String(Number(value.toFixed(digits)));
}

export function plural(count: number, noun: string): string {
  return `${count} ${noun}${count === 1 ? "" : "s"}`;
}

export function barPosition(beats: number, { numerator, denominator }: SetModel["timeSignature"]): string {
  const beatLength = 4 / denominator;
  const total = beats / beatLength;
  const bar = Math.floor(total / numerator + 1e-9);
  const beat = total - bar * numerator;
  return beat < 1e-6 ? `bar ${bar + 1}` : `bar ${bar + 1}, beat ${round(beat + 1)}`;
}

export function barLength(beats: number, { numerator, denominator }: SetModel["timeSignature"]): string {
  const bars = beats / ((numerator * 4) / denominator);
  return Number.isInteger(Number(bars.toFixed(6))) ? plural(Math.round(bars), "bar") : `${round(beats)} beats`;
}

export function formatValue({ value, unit }: Parameter): string {
  if (typeof value === "boolean") return value ? "on" : "off";
  if (typeof value === "string") return value;
  switch (unit) {
    case "gain": {
      const decibels = 20 * Math.log10(value);
      return decibels <= -69.9 ? "silent" : `${round(decibels, 1)} dB`;
    }
    case "pan": {
      const amount = Math.round(Math.abs(value) * 50);
      return amount === 0 ? "center" : `${amount}${value < 0 ? "L" : "R"}`;
    }
    case "percent":
      return `${round(value * 100, 1)}%`;
    case "hertz":
      return value >= 1000 ? `${round(value / 1000)} kHz` : `${round(value, 1)} Hz`;
    default:
      return round(value, Math.abs(value) < 1 ? 3 : 2);
  }
}
