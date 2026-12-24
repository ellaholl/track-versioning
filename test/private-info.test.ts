import { expect, test } from "vitest";
import { findPrivateInfo } from "../scripts/private-info.ts";

test.each([
  ["/Users/sam/Music/base.als"],
  ["C:/Users/sam/Music/base.als"],
  ["C:\\Users\\sam\\Music\\base.als"],
  ["/Volumes/Sam Drive/base.als"],
  ["sam@example.com"],
])("flags %s", (value) => {
  expect(findPrivateInfo(`<Path Value="${value}" />`)).toEqual([value]);
});

test("ignores Live's own install paths and lists repeats once", () => {
  expect(findPrivateInfo('<Path Value="/Applications/Ableton Live 12 Suite.app/x" />')).toEqual([]);
  expect(findPrivateInfo('<A Value="/Users/sam/a" /><B Value="/Users/sam/a" />')).toEqual(["/Users/sam/a"]);
});
