import { diffSets, type SetDiff } from "../../src/diff.ts";
import type { SetModel } from "../../src/model.ts";
import { parseSet } from "../../src/parse.ts";

/** Each source is a dropped .als file, or XML text for the example song. */
export interface CompareRequest {
  before: File | string;
  after: File | string;
}

export type CompareResponse =
  | { ok: true; before: SetModel; after: SetModel; diff: SetDiff }
  | { ok: false; message: string };

async function readSet(source: File | string): Promise<SetModel> {
  if (typeof source === "string") return parseSet(source);
  let xml: string;
  try {
    xml = await new Response(source.stream().pipeThrough(new DecompressionStream("gzip"))).text();
  } catch {
    throw new Error(`“${source.name}” isn't a Live Set. Choose a file that ends in .als.`);
  }
  try {
    return parseSet(xml);
  } catch {
    throw new Error(`“${source.name}” couldn't be read as a Live Set.`);
  }
}

addEventListener("message", (event: MessageEvent<CompareRequest>) => {
  void (async () => {
    let response: CompareResponse;
    try {
      const [before, after] = await Promise.all([readSet(event.data.before), readSet(event.data.after)]);
      response = { ok: true, before, after, diff: diffSets(before, after) };
    } catch (error) {
      response = { ok: false, message: error instanceof Error ? error.message : String(error) };
    }
    postMessage(response);
  })();
});
