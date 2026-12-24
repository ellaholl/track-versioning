const PATTERNS = [
  // Home folders on macOS, Windows and Linux: these contain the account name.
  /(?:\/Users\/|\/home\/|[A-Za-z]:[\\/]Users[\\/])[^"<>\r\n]+/g,
  // External drives, whose names are chosen by the owner.
  /\/Volumes\/[^"<>\r\n]+/g,
  /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g,
];

/** Finds text in a Set's XML that could identify the person who saved it. */
export function findPrivateInfo(xml: string): string[] {
  return [...new Set(PATTERNS.flatMap((pattern) => xml.match(pattern) ?? []))].sort();
}
