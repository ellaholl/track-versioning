import { readFile } from "node:fs/promises";
import { promisify } from "node:util";
import { gunzip } from "node:zlib";

const gunzipAsync = promisify(gunzip);

/** Stops a corrupt or hostile file from filling memory. Large real Sets are well below this. */
const MAX_XML_BYTES = 1024 ** 3;

export class AlsReadError extends Error {
  override name = "AlsReadError";
}

/** Reads a Live Set (.als, which is gzipped XML) and returns its XML. Never writes to the file. */
export async function readAlsXml(path: string): Promise<string> {
  const compressed = await readFile(path);
  let xml: string;
  try {
    xml = (await gunzipAsync(compressed, { maxOutputLength: MAX_XML_BYTES })).toString("utf8");
  } catch (cause) {
    throw new AlsReadError(`${path} is not a readable Live Set: could not unzip it`, { cause });
  }
  if (!/<Ableton[\s>]/.test(xml.slice(0, 4096))) {
    throw new AlsReadError(`${path} is not a Live Set: no <Ableton> element found`);
  }
  return xml;
}

/** The Live version that saved the Set, for example "Ableton Live 12.2", if recorded. */
export function readCreator(xml: string): string | undefined {
  return /<Ableton\b[^>]*\sCreator="([^"]*)"/.exec(xml)?.[1];
}
