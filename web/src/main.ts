import type { ChangeGroup, SetDiff } from "../../src/diff.ts";
import type { SetModel } from "../../src/model.ts";
import { nightDrive } from "../../examples/night-drive.ts";
import { drawNoteChanges, drawTimeline, songLength, type View } from "./draw.ts";
import type { CompareRequest, CompareResponse } from "./worker.ts";
import "./style.css";

type Side = "before" | "after";

const files: Partial<Record<Side, File>> = {};
let worker: Worker | undefined;

const element = (id: string): HTMLElement => {
  const found = document.getElementById(id);
  if (!found) throw new Error(`Missing #${id}`);
  return found;
};
const results = element("results");
const status = element("status");

function html(tag: string, className: string, ...children: (Node | string)[]): HTMLElement {
  const node = document.createElement(tag);
  if (className) node.className = className;
  node.append(...children);
  return node;
}

function choose(side: Side, list: File[]): void {
  const [first, second] = list;
  if (!first) return;
  if (second) {
    // Two files at once: the one saved earlier is the older version.
    const [older, newer] = first.lastModified <= second.lastModified ? [first, second] : [second, first];
    files.before = older;
    files.after = newer;
  } else {
    files[side] = first;
  }
  showFiles();
  if (files.before && files.after) compare({ before: files.before, after: files.after });
}

function showFiles(): void {
  for (const side of ["before", "after"] as const) {
    element(`${side}-name`).textContent = files[side]?.name ?? "Drop an .als file, or click to choose";
    element(`${side}-zone`).classList.toggle("filled", files[side] !== undefined);
  }
  element("swap").hidden = !(files.before && files.after);
}

function compare(request: CompareRequest, isExample = false): void {
  // Starting over replaces a comparison that is still running.
  worker?.terminate();
  worker = new Worker(new URL("./worker.ts", import.meta.url), { type: "module" });
  results.replaceChildren();
  status.className = "status";
  status.textContent = "Comparing…";
  worker.addEventListener("message", (event: MessageEvent<CompareResponse>) => {
    const response = event.data;
    if (!response.ok) {
      fail(response.message);
      return;
    }
    status.textContent = "";
    show(response.before, response.after, response.diff, isExample);
  });
  worker.addEventListener("error", () => {
    fail("These files couldn't be compared. They may be too large for this browser.");
  });
  worker.postMessage(request);
}

function fail(message: string): void {
  status.className = "status error";
  status.textContent = message;
}

function show(before: SetModel, after: SetModel, diff: SetDiff, isExample: boolean): void {
  const heading = html("h2", "", diff.summary);
  heading.tabIndex = -1;
  const top = html("div", "results-top", heading);
  if (diff.groups.length > 0) {
    const copy = html("button", "quiet", "Copy as text") as HTMLButtonElement;
    copy.type = "button";
    copy.addEventListener("click", () => {
      navigator.clipboard.writeText(asText(diff)).then(
        () => (copy.textContent = "Copied"),
        () => (copy.textContent = "Couldn't copy"),
      );
    });
    top.append(copy);
  }
  results.append(top);
  if (isExample) results.append(html("p", "aside", "This is “Night Drive”, a made-up song, so you can see how it works without a file of your own."));
  if (diff.unrelated) {
    results.append(html("p", "aside warning", "These look like two different songs, so the changes below may not mean much."));
  }
  if (diff.groups.length === 0) {
    results.append(html("p", "aside", "Nothing this tool checks is different. Zooming, scrolling and other view changes are left out on purpose."));
  }
  const view: View = {
    beats: songLength(before, after),
    barLength: (after.timeSignature.numerator * 4) / after.timeSignature.denominator,
    width: Math.max(260, results.clientWidth - 100),
    tempoChanged: before.tempo !== after.tempo,
  };
  results.append(...diff.groups.map((group) => showGroup(group, before, after, view)));
  heading.focus({ preventScroll: true });
}

function showGroup(group: ChangeGroup, before: SetModel, after: SetModel, view: View): HTMLElement {
  const old = before.tracks.find((track) => group.before !== undefined && track.id === group.before);
  const now = after.tracks.find((track) => group.after !== undefined && track.id === group.after);
  const title = html("h3", "", group.title);
  if (group.kind !== "changed") title.append(" ", html("span", `tag ${group.kind}`, group.kind));
  const card = html("section", "track", title);

  const timeline = drawTimeline(old, now, view);
  if (timeline) {
    card.append(html("div", "timeline", html("div", "lanes", html("span", "", "Before"), html("span", "", "After")), timeline));
  }
  card.append(
    html(
      "ul",
      "changes",
      ...group.changes.map((change) => {
        const line = html("li", change.kind);
        if (change.from !== undefined && change.to !== undefined && change.kind === "changed") {
          line.append(`${change.subject}: `, html("span", "values", html("s", "", change.from), " → ", html("b", "", change.to)));
        } else {
          line.append(change.text);
        }
        return line;
      }),
    ),
  );
  for (const { title: caption, drawing } of drawNoteChanges(old, now, view.width)) {
    card.append(html("figure", "", html("figcaption", "", caption), drawing));
  }
  return card;
}

function asText(diff: SetDiff): string {
  return [diff.summary, ...diff.groups.map((group) => [`\n${group.title}`, ...group.changes.map(({ text }) => `- ${text}`)].join("\n"))].join("\n");
}

for (const side of ["before", "after"] as const) {
  const input = element(`${side}-file`) as HTMLInputElement;
  input.addEventListener("change", () => {
    choose(side, [...(input.files ?? [])]);
    input.value = "";
  });
  const zone = element(`${side}-zone`);
  zone.addEventListener("dragover", () => { zone.classList.add("over"); });
  zone.addEventListener("dragleave", () => { zone.classList.remove("over"); });
  zone.addEventListener("drop", (event) => {
    zone.classList.remove("over");
    choose(side, [...(event.dataTransfer?.files ?? [])]);
  });
}
// Without this, a file dropped beside a box would replace the page.
for (const type of ["dragover", "drop"]) addEventListener(type, (event) => { event.preventDefault(); });

element("swap").addEventListener("click", () => {
  const { before, after } = files;
  if (!before || !after) return;
  files.before = after;
  files.after = before;
  showFiles();
  compare({ before: after, after: before });
});
element("example").addEventListener("click", () => {
  delete files.before;
  delete files.after;
  showFiles();
  compare(nightDrive, true);
});

// When embedded in another page, report the height so the frame can fit without scrolling.
if (window.parent !== window) {
  new ResizeObserver(() => {
    window.parent.postMessage({ type: "track-versioning-height", height: document.body.offsetHeight }, "*");
  }).observe(document.body);
}
