import { XMLParser } from "fast-xml-parser";

/** One XML element. Order is kept because device and track order carries meaning. */
export interface Element {
  tag: string;
  attributes: Readonly<Record<string, string>>;
  children: Element[];
  text: string;
}

type RawNode = Record<string, unknown>;

const parser = new XMLParser({
  preserveOrder: true,
  ignoreAttributes: false,
  attributeNamePrefix: "",
  parseAttributeValue: false,
  parseTagValue: false,
});

export function parseXml(xml: string): Element[] {
  return convert(parser.parse(xml) as RawNode[]).children;
}

function convert(nodes: RawNode[]): { children: Element[]; text: string } {
  const children: Element[] = [];
  let text = "";
  for (const node of nodes) {
    const tag = Object.keys(node).find((key) => key !== ":@");
    if (tag === undefined) continue;
    if (tag === "#text") {
      text += String(node[tag]);
      continue;
    }
    const inner = convert(node[tag] as RawNode[]);
    children.push({ tag, attributes: (node[":@"] ?? {}) as Record<string, string>, ...inner });
  }
  return { children, text };
}

/** Follows a path such as "Name/UserName" through the first matching child at each step. */
export function find(element: Element | undefined, path: string): Element | undefined {
  let current = element;
  for (const tag of path.split("/")) current = current?.children.find((child) => child.tag === tag);
  return current;
}

/** Live stores nearly every setting as <Tag Value="..." />. */
export function valueOf(element: Element | undefined, path: string): string | undefined {
  return find(element, path)?.attributes["Value"];
}

export function numberOf(element: Element | undefined, path: string, fallback = 0): number {
  const value = Number(valueOf(element, path) ?? Number.NaN);
  return Number.isFinite(value) ? value : fallback;
}

export function* descendants(element: Element, skip?: (element: Element) => boolean): Generator<Element> {
  for (const child of element.children) {
    if (skip?.(child)) continue;
    yield child;
    yield* descendants(child, skip);
  }
}
