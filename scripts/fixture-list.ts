/** Every fixture is base.als plus exactly one change. Later diff tests assert that change and nothing else. */
export const FIXTURES = {
  base: "The starting song",
  "01-no-change": "Nothing; saved straight away",
  "02-view-only": "Only zoom, scroll and selection",
  "03-tempo": "Tempo 120 to 128",
  "04-track-renamed": "Bass renamed to Sub",
  "05-track-added": "One MIDI track added",
  "06-track-deleted": "Lead track deleted",
  "07-device-added": "Reverb added to Lead",
  "08-knob-turned": "Auto Filter frequency changed on Bass",
  "09-clip-moved": "Bass clip moved from bar 1 to bar 3",
  "10-note-added": "One note added to the Bass clip",
} as const;
