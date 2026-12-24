import { existsSync } from "node:fs";
import { join } from "node:path";
import { readAlsXml, readCreator } from "../src/index.ts";
import { FIXTURES } from "./fixture-list.ts";
import { findPrivateInfo } from "./private-info.ts";

// Usage: npm run fixtures:check -- [folder]
const folder = process.argv[2] ?? "fixtures";
let problems = 0;

for (const name of Object.keys(FIXTURES)) {
  const path = join(folder, `${name}.als`);
  if (!existsSync(path)) {
    problems++;
    console.log(`MISSING  ${name}`);
    continue;
  }
  try {
    const xml = await readAlsXml(path);
    const found = findPrivateInfo(xml);
    if (found.length > 0) problems++;
    console.log(`${found.length > 0 ? "PRIVATE" : "OK     "}  ${name}  (${readCreator(xml) ?? "unknown Live version"})`);
    for (const text of found) console.log(`           ${text}`);
  } catch (error) {
    problems++;
    console.log(`BAD      ${name}  ${error instanceof Error ? error.message : String(error)}`);
  }
}

console.log(problems === 0 ? "\nAll fixtures are ready to publish." : `\n${problems} fixture(s) need attention.`);
process.exitCode = problems === 0 ? 0 : 1;
