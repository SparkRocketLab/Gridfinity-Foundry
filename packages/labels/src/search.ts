import { FASTENER_STANDARDS } from "./catalog.js";
import type { FastenerCatalog, FastenerStandard } from "./types.js";

const SYNONYMS: Array<[RegExp, string[]]> = [
  [/\ballen\b/, ["socket", "hexagon socket"]],
  [/\btorx\b/, ["hexalobular", "torx"]],
  [/\bphil+ips\b/, ["phillips", "cross-recessed", "cross recessed"]],
  [/\bcsk\b/, ["countersunk"]],
  [/\bhexagn\b/, ["hexagon"]],
  [/\bhex nut\b/, ["hexagon", "nut"]],
  [/\bnyloc\b/, ["nylon", "non-metallic", "prevailing"]],
  [/\bgrub\b/, ["set screw"]],
  [/\bcirclip\b/, ["retaining ring"]],
  [/\bdeck\b/, ["deck"]],
  [/\bdrywall\b/, ["drywall"]],
  [/\bconfirmat\b/, ["confirmat"]],
  [/\bheat[\s-]*set\b/, ["heat-set", "insert"]],
  [/\bt[\s-]?nut\b/, ["t-nut", "tee nut"]],
  [/\btapcon\b/, ["concrete"]],
];

function normalize(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function expandQuery(raw: string): string {
  let query = ` ${normalize(raw)} `;
  for (const [pattern, extras] of SYNONYMS) {
    if (pattern.test(query)) {
      query += ` ${extras.join(" ")} `;
    }
  }
  return query.trim();
}

function levenshtein(a: string, b: string): number {
  if (a === b) {
    return 0;
  }
  if (a.length === 0) {
    return b.length;
  }
  if (b.length === 0) {
    return a.length;
  }
  const row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i += 1) {
    let prev = i - 1;
    row[0] = i;
    for (let j = 1; j <= b.length; j += 1) {
      const current = row[j]!;
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      row[j] = Math.min(row[j]! + 1, row[j - 1]! + 1, prev + cost);
      prev = current;
    }
  }
  return row[b.length]!;
}

function haystack(row: FastenerStandard): string {
  return normalize(
    [
      row.id,
      row.designation,
      row.title,
      row.description,
      row.kind,
      row.aliases.join(" "),
      row.keywords.join(" "),
    ].join(" "),
  );
}

function tokenMatch(hay: string, token: string): boolean {
  if (hay.includes(token)) {
    return true;
  }
  if (token.length < 4) {
    return false;
  }
  return hay.split(" ").some((word) => {
    if (Math.abs(word.length - token.length) > 2) {
      return false;
    }
    return levenshtein(word, token) <= 1;
  });
}

export function searchStandards(
  query: string,
  catalog?: FastenerCatalog,
): FastenerStandard[] {
  const pool = catalog
    ? FASTENER_STANDARDS.filter((row) => row.catalog === catalog)
    : FASTENER_STANDARDS;
  const expanded = expandQuery(query);
  if (!expanded) {
    if (catalog) {
      return pool;
    }
    const common = pool.filter((row) => row.catalog === "common");
    const dinIso = pool.filter((row) => row.catalog !== "common");
    return [...common, ...dinIso];
  }
  const tokens = expanded.split(" ").filter(Boolean);
  const scored = pool.map((row) => {
    const hay = haystack(row);
    let score = 0;
    for (const token of tokens) {
      if (!tokenMatch(hay, token)) {
        continue;
      }
      score += hay.includes(token) ? 3 : 1;
      if (normalize(row.designation).includes(token) || row.aliases.some((alias) => normalize(alias).includes(token))) {
        score += 8;
      }
    }
    return { row, score };
  }).filter((entry) => entry.score > 0);
  scored.sort((a, b) => b.score - a.score || a.row.title.localeCompare(b.row.title));
  return scored.map((entry) => entry.row);
}
