export type InlinePart =
  | { kind: "text"; text: string }
  | { kind: "strong"; text: string }
  | { kind: "link"; text: string; href: string };

export type ReleaseBlock =
  | { kind: "heading"; level: 1 | 2 | 3; text: InlinePart[] }
  | { kind: "paragraph"; text: InlinePart[] }
  | { kind: "list"; items: InlinePart[][] };

const LINK_OR_STRONG =
  /\*\*([^*]+)\*\*|\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/g;

export function parseInline(source: string): InlinePart[] {
  const parts: InlinePart[] = [];
  let last = 0;
  for (const match of source.matchAll(LINK_OR_STRONG)) {
    const index = match.index ?? 0;
    if (index > last) {
      parts.push({ kind: "text", text: source.slice(last, index) });
    }
    if (match[1] !== undefined) {
      parts.push({ kind: "strong", text: match[1] });
    } else {
      parts.push({
        kind: "link",
        text: match[2] ?? "",
        href: match[3] ?? "",
      });
    }
    last = index + match[0].length;
  }
  if (last < source.length) {
    parts.push({ kind: "text", text: source.slice(last) });
  }
  return parts.filter((part) => part.kind !== "text" || part.text.length > 0);
}

export function parseReleaseNotes(source: string): ReleaseBlock[] {
  const lines = source.replace(/\r\n/g, "\n").split("\n");
  const blocks: ReleaseBlock[] = [];
  let paragraph: string[] = [];
  let list: string[] = [];

  const flushParagraph = () => {
    if (paragraph.length === 0) {
      return;
    }
    blocks.push({ kind: "paragraph", text: parseInline(paragraph.join(" ")) });
    paragraph = [];
  };
  const flushList = () => {
    if (list.length === 0) {
      return;
    }
    blocks.push({ kind: "list", items: list.map((item) => parseInline(item)) });
    list = [];
  };

  for (const raw of lines) {
    const line = raw.trim();
    if (!line) {
      flushParagraph();
      flushList();
      continue;
    }
    const heading = /^(#{1,3})\s+(.+)$/.exec(line);
    if (heading?.[1] && heading[2]) {
      flushParagraph();
      flushList();
      const level = heading[1].length;
      blocks.push({
        kind: "heading",
        level: level === 1 || level === 2 || level === 3 ? level : 3,
        text: parseInline(heading[2]),
      });
      continue;
    }
    if (line.startsWith("- ")) {
      flushParagraph();
      list.push(line.slice(2).trim());
      continue;
    }
    flushList();
    paragraph.push(line);
  }
  flushParagraph();
  flushList();
  return blocks;
}

export function inlineText(parts: readonly InlinePart[]): string {
  return parts.map((part) => part.text).join("");
}
