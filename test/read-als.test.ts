import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { gzipSync } from "node:zlib";
import { afterEach, beforeEach, expect, test } from "vitest";
import { AlsReadError, readAlsXml, readCreator } from "../src/index.ts";

const XML = '<?xml version="1.0" encoding="UTF-8"?>\n<Ableton MajorVersion="5" Creator="Ableton Live 12.2"><LiveSet /></Ableton>';
let folder: string;

beforeEach(async () => {
  folder = await mkdtemp(join(tmpdir(), "live-set-history-"));
});
afterEach(async () => {
  await rm(folder, { recursive: true });
});

async function save(contents: Buffer): Promise<string> {
  const path = join(folder, "song.als");
  await writeFile(path, contents);
  return path;
}

test("unzips a Set and leaves the file untouched", async () => {
  const original = gzipSync(XML);
  const path = await save(original);
  const xml = await readAlsXml(path);
  expect(xml).toBe(XML);
  expect(readCreator(xml)).toBe("Ableton Live 12.2");
  expect(await readFile(path)).toEqual(original);
});

test("rejects a file that is not gzipped", async () => {
  await expect(readAlsXml(await save(Buffer.from("hello")))).rejects.toThrow(AlsReadError);
});

test("rejects gzipped XML that is not a Set", async () => {
  await expect(readAlsXml(await save(gzipSync("<Other />")))).rejects.toThrow("not a Live Set");
});
