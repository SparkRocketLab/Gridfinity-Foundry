import { FASTENER_STANDARDS } from "./catalog.js";
import type { FastenerCatalog, FastenerStandard, HardwareKind } from "./types.js";

/** Query slang → extra tokens so acronyms hit catalog copy/keywords. */
const SYNONYMS: Array<[RegExp, string[]]> = [
  // Cap / socket family
  [/\bshcs\b/, ["socket", "head", "cap", "screw", "allen", "hexagon", "socket"]],
  [/\bshc\b/, ["socket", "head", "cap", "screw", "allen"]],
  [/\bsocket head\b/, ["socket", "cap", "allen"]],
  [/\bsocket cap\b/, ["socket", "head", "cap", "allen"]],
  [/\bcap screw\b/, ["socket", "head", "cap", "allen"]],
  [/\ballen\b/, ["socket", "hexagon", "socket", "cap"]],
  [/\ballen[\s-]?bolts?\b/, ["socket", "head", "cap", "screw"]],
  [/\ballen[\s-]?screws?\b/, ["socket", "head", "cap", "screw"]],
  [/\bbhcs\b/, ["button", "head", "socket", "allen"]],
  [/\bbutton head\b/, ["button", "socket", "allen"]],
  [/\bbutton socket\b/, ["button", "head", "allen"]],
  [/\bfhcs\b/, ["countersunk", "flat", "head", "socket", "allen", "csk"]],
  [/\bflat head cap\b/, ["countersunk", "socket", "allen", "csk"]],
  [/\bsocket flat\b/, ["countersunk", "socket", "allen", "csk"]],
  [/\bsocket csk\b/, ["countersunk", "socket", "allen"]],
  [/\ballen flat\b/, ["countersunk", "socket", "allen", "csk"]],
  [/\blhcs\b/, ["low", "head", "socket", "cap", "allen"]],
  [/\blow[\s-]?head\b/, ["low", "head", "socket"]],
  [/\blow profile socket\b/, ["low", "head", "socket"]],
  [/\bshoulder[\s-]?(bolt|screw)s?\b/, ["shoulder", "stripper", "socket"]],
  [/\bstripper[\s-]?bolts?\b/, ["shoulder", "stripper"]],

  // Hex head / machine
  [/\bhhcs\b/, ["hexagon", "head", "bolt", "screw"]],
  [/\bhex head cap\b/, ["hexagon", "head", "bolt"]],
  [/\bhex[\s-]?bolts?\b/, ["hexagon", "head", "bolt"]],
  [/\bhex[\s-]?caps?\b/, ["hexagon", "head", "bolt"]],
  [/\bhex[\s-]?screws?\b/, ["hexagon", "head", "screw"]],
  [/\bfully threaded hex\b/, ["hexagon", "head", "screw", "full"]],
  [/\bfull thread hex\b/, ["hexagon", "head", "screw", "full"]],
  [/\bpartial thread\b/, ["hexagon", "head", "bolt", "partial"]],
  [/\bhalf thread\b/, ["hexagon", "head", "bolt", "partial"]],
  [/\bflange bolts?\b/, ["flange", "hexagon", "bolt"]],
  [/\bflanged hex\b/, ["flange", "hexagon", "bolt"]],
  [/\bcarriage\b/, ["carriage", "cup", "square", "neck"]],
  [/\bcoach[\s-]?bolts?\b/, ["carriage", "cup", "square", "neck"]],
  [/\bcup square\b/, ["carriage", "cup", "square", "neck"]],

  // Head styles / drives
  [/\bflatheads?\b/, ["countersunk", "flat", "head", "csk"]],
  [/\bflat[\s-]?heads?\b/, ["countersunk", "flat", "head", "csk"]],
  [/\boval[\s-]?heads?\b/, ["raised", "countersunk", "oval"]],
  [/\braised csk\b/, ["raised", "countersunk", "oval"]],
  [/\bmachine[\s-]?screws?\b/, ["pan", "cheese", "countersunk", "machine"]],
  [/\bcheese[\s-]?heads?\b/, ["cheese", "fillister"]],
  [/\bfillister\b/, ["cheese", "fillister"]],
  [/\bpan[\s-]?heads?\b/, ["pan", "head"]],
  [/\bphil+ips\b/, ["phillips", "cross-recessed", "cross", "recessed"]],
  [/\bpozi(?:driv)?\b/, ["pozidriv", "cross-recessed", "cross", "recessed"]],
  [/\bslotted\b/, ["slotted"]],
  [/\brobertson\b/, ["robertson", "square", "drive"]],
  [/\bsquare drive\b/, ["robertson", "square", "drive"]],
  [/\btorx\b/, ["torx", "hexalobular", "star"]],
  [/\btx\b/, ["torx", "hexalobular"]],
  [/\bstar drive\b/, ["torx", "hexalobular", "star"]],
  [/\b6[\s-]?lobe\b/, ["torx", "hexalobular"]],
  [/\bhexalobular\b/, ["torx", "hexalobular"]],
  [/\bcsk\b/, ["countersunk"]],

  // Set / grub
  [/\bset[\s-]?screws?\b/, ["set", "grub", "allen"]],
  [/\bsetscrews?\b/, ["set", "grub", "allen"]],
  [/\bgrub\b/, ["set", "grub", "allen"]],
  [/\bsss\b/, ["set", "grub", "allen"]],
  [/\bcup point\b/, ["cup", "point", "set"]],
  [/\bcone point\b/, ["cone", "point", "set"]],
  [/\bdog point\b/, ["dog", "point", "set"]],
  [/\bflat point\b/, ["flat", "point", "set"]],

  // Nuts
  [/\bhex[\s-]?nuts?\b/, ["hexagon", "nut"]],
  [/\bplain[\s-]?nuts?\b/, ["hexagon", "nut"]],
  [/\bnyloc?k?\b/, ["nyloc", "nylon", "non-metallic", "prevailing"]],
  [/\bnylon[\s-]?nuts?\b/, ["nyloc", "nylon", "prevailing"]],
  [/\blocknuts?\b/, ["nyloc", "prevailing", "locknut"]],
  [/\bjam[\s-]?nuts?\b/, ["jam", "thin", "nut"]],
  [/\bthin[\s-]?nuts?\b/, ["thin", "jam", "nut"]],
  [/\bhalf[\s-]?nuts?\b/, ["thin", "jam", "nut"]],
  [/\bflange[\s-]?nuts?\b/, ["flange", "nut"]],
  [/\bserrated flange\b/, ["flange", "nut"]],
  [/\bacorn[\s-]?nuts?\b/, ["acorn", "cap", "dome", "nut"]],
  [/\bcap[\s-]?nuts?\b/, ["acorn", "cap", "dome", "nut"]],
  [/\bdome[\s-]?nuts?\b/, ["acorn", "cap", "dome", "nut"]],
  [/\bwing[\s-]?nuts?\b/, ["wing", "butterfly"]],
  [/\bbutterfly[\s-]?nuts?\b/, ["wing", "butterfly"]],
  [/\bcastle[\s-]?nuts?\b/, ["castle", "castellated"]],
  [/\bcastellated\b/, ["castle", "castellated"]],
  [/\bcoupling[\s-]?nuts?\b/, ["coupling", "long", "nut"]],
  [/\blong[\s-]?nuts?\b/, ["coupling", "long", "nut"]],
  [/\bjoiner[\s-]?nuts?\b/, ["coupling", "long", "nut"]],
  [/\bweld[\s-]?nuts?\b/, ["weld", "nut"]],
  [/\bt[\s-]?nuts?\b/, ["t-nut", "tee", "nut"]],
  [/\btee[\s-]?nuts?\b/, ["t-nut", "tee", "nut"]],
  [/\bhammer[\s-]?nuts?\b/, ["t-nut", "hammer", "extrusion"]],
  [/\bdrop[\s-]?in\b/, ["t-nut", "drop-in", "extrusion"]],
  [/\brivnuts?\b/, ["rivet", "nut", "nutsert"]],
  [/\bnutserts?\b/, ["rivet", "nut", "nutsert"]],
  [/\brivet[\s-]?nuts?\b/, ["rivet", "nut", "nutsert"]],

  // Washers / rings / pins
  [/\bflat[\s-]?washers?\b/, ["plain", "washer", "flat"]],
  [/\bplain[\s-]?washers?\b/, ["plain", "washer", "flat"]],
  [/\bfender[\s-]?washers?\b/, ["fender", "large", "washer"]],
  [/\bmudguard[\s-]?washers?\b/, ["fender", "large", "washer"]],
  [/\brepair[\s-]?washers?\b/, ["fender", "large", "washer"]],
  [/\block[\s-]?washers?\b/, ["spring", "lock", "split", "washer"]],
  [/\bsplit[\s-]?washers?\b/, ["spring", "lock", "split", "washer"]],
  [/\bspring[\s-]?washers?\b/, ["spring", "lock", "split", "washer"]],
  [/\bhelical[\s-]?washers?\b/, ["spring", "lock", "washer"]],
  [/\bstar[\s-]?washers?\b/, ["star", "tooth", "toothed", "washer"]],
  [/\btooth(?:ed)?[\s-]?washers?\b/, ["star", "tooth", "toothed", "washer"]],
  [/\bexternal tooth\b/, ["star", "tooth", "external", "washer"]],
  [/\binternal tooth\b/, ["star", "tooth", "internal", "washer"]],
  [/\bbelleville\b/, ["belleville", "disc", "spring"]],
  [/\bdisc[\s-]?springs?\b/, ["belleville", "disc", "spring"]],
  [/\bcirclips?\b/, ["circlip", "retaining", "ring", "snap"]],
  [/\bsnap[\s-]?rings?\b/, ["circlip", "retaining", "ring", "snap"]],
  [/\bretaining[\s-]?rings?\b/, ["circlip", "retaining", "ring"]],
  [/\be[\s-]?clips?\b/, ["circlip", "retaining", "ring"]],
  [/\bdowel[\s-]?pins?\b/, ["dowel", "parallel", "pin"]],
  [/\bparallel[\s-]?pins?\b/, ["dowel", "parallel", "pin"]],
  [/\broll[\s-]?pins?\b/, ["roll", "spring", "pin", "coiled"]],
  [/\bspring[\s-]?pins?\b/, ["roll", "spring", "pin"]],
  [/\bslotted[\s-]?pins?\b/, ["slotted", "spring", "pin"]],
  [/\bclevis[\s-]?pins?\b/, ["clevis", "pin"]],

  // Wood / tapping / specialty
  [/\bsheet[\s-]?metal[\s-]?screws?\b/, ["tapping", "sheet", "metal", "self-tapping"]],
  [/\bsms\b/, ["tapping", "sheet", "metal", "self-tapping"]],
  [/\bself[\s-]?taps?(?:ping)?\b/, ["tapping", "self-tapping"]],
  [/\bself[\s-]?drilling\b/, ["self-drilling", "tek", "drilling"]],
  [/\btek[\s-]?screws?\b/, ["self-drilling", "tek"]],
  [/\bteks?\b/, ["self-drilling", "tek"]],
  [/\bwood[\s-]?screws?\b/, ["wood", "screw"]],
  [/\blag[\s-]?(?:screws?|bolts?)\b/, ["lag", "wood"]],
  [/\bdrywall\b/, ["drywall", "bugle"]],
  [/\bbugle[\s-]?heads?\b/, ["drywall", "bugle"]],
  [/\bdeck\b/, ["deck"]],
  [/\bconstruction[\s-]?screws?\b/, ["construction", "chipboard"]],
  [/\bspax\b/, ["construction", "spax"]],
  [/\bconfirmat\b/, ["confirmat"]],
  [/\beuro[\s-]?screws?\b/, ["euro", "cabinet", "hinge"]],
  [/\bpocket[\s-]?holes?\b/, ["pocket", "kreg"]],
  [/\bkreg\b/, ["pocket", "kreg"]],
  [/\btapcon\b/, ["concrete", "masonry", "tapcon"]],
  [/\bconcrete[\s-]?screws?\b/, ["concrete", "masonry"]],
  [/\bmasonry[\s-]?screws?\b/, ["concrete", "masonry"]],
  [/\bheat[\s-]*set\b/, ["heat-set", "insert", "brass"]],
  [/\bthreaded[\s-]?inserts?\b/, ["heat-set", "insert", "brass"]],
  [/\bbrass[\s-]?inserts?\b/, ["heat-set", "insert", "brass"]],
  [/\beye[\s-]?bolts?\b/, ["eye", "eyebolt", "lifting"]],
  [/\blifting[\s-]?eyes?\b/, ["eye", "eyebolt", "lifting"]],

  // Typos / misc retained
  [/\bhexagn\b/, ["hexagon"]],
];

type IntentBoost = {
  pattern: RegExp;
  ids?: string[];
  kinds?: HardwareKind[];
  /** All of these normalized fragments must appear in the haystack. */
  requireAll?: string[];
  /** Any of these normalized fragments may appear in the haystack. */
  requireAny?: string[];
  weight: number;
};

/**
 * Strong ranking intents for slang/acronyms so generic "screw"/"head"
 * hits (deck, drywall, pocket-hole) do not outrank the real family.
 */
const INTENT_BOOSTS: IntentBoost[] = [
  {
    pattern:
      /\b(shcs|shc|socket head cap|socket cap|cap screw|allen bolt|allen screw|socket head)\b/,
    ids: ["iso-4762"],
    weight: 120,
  },
  {
    pattern:
      /\b(shcs|shc|socket head cap|socket cap|cap screw|allen bolt|allen screw|socket head)\b/,
    ids: ["din-7984", "iso-12474"],
    weight: 45,
  },
  {
    pattern: /\b(bhcs|button head|button socket|button head cap)\b/,
    kinds: ["button"],
    weight: 110,
  },
  {
    pattern: /\b(fhcs|flat head cap|socket flat|socket csk|allen flat)\b/,
    ids: ["iso-10642", "din-7991"],
    weight: 110,
  },
  {
    pattern: /\b(lhcs|low[\s-]?head|low profile socket)\b/,
    ids: ["din-7984"],
    weight: 110,
  },
  {
    pattern: /\b(shoulder[\s-]?(bolt|screw)|stripper[\s-]?bolt)\b/,
    ids: ["iso-7379"],
    weight: 110,
  },
  {
    pattern: /\b(hhcs|hex head cap|hex[\s-]?bolt|hex[\s-]?cap)\b/,
    ids: ["iso-4014", "iso-4017", "din-931", "din-933"],
    kinds: ["hex_bolt", "hex_screw"],
    weight: 90,
  },
  {
    pattern: /\b(fully threaded hex|full thread hex|hex[\s-]?screw)\b/,
    ids: ["iso-4017", "din-933"],
    weight: 100,
  },
  {
    pattern: /\b(partial thread|half thread)\b/,
    ids: ["iso-4014", "din-931"],
    weight: 100,
  },
  {
    pattern: /\b(carriage|coach[\s-]?bolt|cup square)\b/,
    kinds: ["carriage"],
    weight: 100,
  },
  {
    pattern: /\b(set[\s-]?screw|setscrew|grub|sss)\b/,
    kinds: ["set"],
    weight: 120,
  },
  {
    pattern: /\b(nyloc?k?|nylon[\s-]?nut)\b/,
    requireAny: ["nyloc", "nylon", "non metallic", "prevailing"],
    kinds: ["nut"],
    weight: 100,
  },
  {
    pattern: /\b(jam[\s-]?nut|thin[\s-]?nut|half[\s-]?nut)\b/,
    ids: ["iso-4035", "din-439"],
    weight: 100,
  },
  {
    pattern: /\b(acorn[\s-]?nut|cap[\s-]?nut|dome[\s-]?nut)\b/,
    requireAny: ["acorn", "dome", "cap nut"],
    kinds: ["nut"],
    weight: 90,
  },
  {
    pattern: /\b(wing[\s-]?nut|butterfly[\s-]?nut)\b/,
    kinds: ["wing"],
    weight: 100,
  },
  {
    pattern: /\b(fender[\s-]?washer|mudguard[\s-]?washer|repair[\s-]?washer)\b/,
    requireAny: ["fender", "large series", "9021", "7093"],
    weight: 110,
  },
  {
    pattern: /\b(flat[\s-]?washer|plain[\s-]?washer)\b/,
    ids: ["iso-7089", "din-125", "din-125a", "din-126"],
    weight: 80,
  },
  {
    pattern: /\b(lock[\s-]?washer|split[\s-]?washer|spring[\s-]?washer|helical[\s-]?washer)\b/,
    kinds: ["spring_washer"],
    weight: 100,
  },
  {
    pattern: /\b(star[\s-]?washer|tooth(?:ed)?[\s-]?washer)\b/,
    requireAny: ["star", "tooth", "toothed", "6797", "6798"],
    weight: 100,
  },
  {
    pattern: /\b(belleville|disc[\s-]?spring)\b/,
    ids: ["din-2093"],
    weight: 110,
  },
  {
    pattern: /\b(circlip|snap[\s-]?ring|retaining[\s-]?ring|e[\s-]?clip)\b/,
    kinds: ["ring"],
    weight: 100,
  },
  {
    pattern: /\b(dowel[\s-]?pin|parallel[\s-]?pin)\b/,
    requireAny: ["dowel", "parallel"],
    kinds: ["pin"],
    weight: 100,
  },
  {
    pattern: /\b(roll[\s-]?pin|spring[\s-]?pin|slotted[\s-]?pin)\b/,
    requireAny: ["roll", "spring pin", "coiled", "slotted spring"],
    kinds: ["pin"],
    weight: 100,
  },
  {
    pattern: /\b(sheet[\s-]?metal[\s-]?screw|sms|self[\s-]?tap)\b/,
    kinds: ["tapping"],
    weight: 90,
  },
  {
    pattern: /\b(self[\s-]?drilling|tek)\b/,
    requireAny: ["self-drilling", "tek", "drilling", "7504"],
    weight: 100,
  },
  {
    pattern: /\b(lag[\s-]?(screw|bolt))\b/,
    ids: ["din-571"],
    weight: 100,
  },
  {
    pattern: /\b(rivnut|nutsert|rivet[\s-]?nut)\b/,
    ids: ["common-rivet-nut"],
    weight: 120,
  },
  {
    pattern: /\b(heat[\s-]*set|threaded[\s-]?insert|brass[\s-]?insert)\b/,
    ids: ["common-heat-set"],
    weight: 120,
  },
  {
    pattern: /\b(t[\s-]?nut|tee[\s-]?nut)\b/,
    ids: ["common-t-nut", "common-extrusion-t-nut", "din-508"],
    weight: 90,
  },
  {
    pattern: /\b(eye[\s-]?bolt|lifting[\s-]?eye)\b/,
    kinds: ["eye"],
    weight: 100,
  },
];

/** Tokens that match almost every screw/bolt row — keep them weak. */
const WEAK_TOKENS = new Set([
  "screw",
  "screws",
  "bolt",
  "bolts",
  "head",
  "heads",
  "hex",
  "hexagon",
  "socket",
  "nut",
  "nuts",
  "washer",
  "washers",
  "pin",
  "pins",
  "ring",
  "rings",
]);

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
      row.din ?? "",
      row.iso ?? "",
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

function rowMatchesIntent(
  intent: IntentBoost,
  row: FastenerStandard,
  hay: string,
): boolean {
  if (intent.ids && !intent.ids.includes(row.id)) {
    return false;
  }
  if (intent.kinds && !intent.kinds.includes(row.kind)) {
    return false;
  }
  if (
    intent.requireAll &&
    !intent.requireAll.every((part) => hay.includes(normalize(part)))
  ) {
    return false;
  }
  if (
    intent.requireAny &&
    !intent.requireAny.some((part) => hay.includes(normalize(part)))
  ) {
    return false;
  }
  return Boolean(intent.ids || intent.kinds || intent.requireAll || intent.requireAny);
}

function intentBoost(rawQuery: string, row: FastenerStandard, hay: string): number {
  const padded = ` ${normalize(rawQuery)} `;
  let total = 0;
  for (const intent of INTENT_BOOSTS) {
    if (!intent.pattern.test(padded)) {
      continue;
    }
    if (rowMatchesIntent(intent, row, hay)) {
      total += intent.weight;
    }
  }
  return total;
}

export function searchStandards(
  query: string,
  catalog?: FastenerCatalog,
): FastenerStandard[] {
  const pool = catalog
    ? FASTENER_STANDARDS.filter((row) => row.catalog === catalog)
    : FASTENER_STANDARDS;
  const normalizedRaw = normalize(query);
  const expanded = expandQuery(query);
  if (!expanded) {
    if (catalog) {
      return pool;
    }
    const common = pool.filter((row) => row.catalog === "common");
    const dinIso = pool.filter((row) => row.catalog !== "common");
    return [...common, ...dinIso];
  }
  const tokens = [...new Set(expanded.split(" ").filter(Boolean))];
  const scored = pool
    .map((row) => {
      const hay = haystack(row);
      let score = intentBoost(query, row, hay);
      let strongHits = 0;
      for (const token of tokens) {
        if (!tokenMatch(hay, token)) {
          continue;
        }
        const weak = WEAK_TOKENS.has(token);
        score += weak ? 1 : hay.includes(token) ? 5 : 2;
        if (!weak) {
          strongHits += 1;
        }
        if (
          normalize(row.designation).includes(token) ||
          normalize(row.id).includes(token) ||
          row.aliases.some((alias) => normalize(alias).includes(token))
        ) {
          score += 10;
        }
        if (row.keywords.some((keyword) => normalize(keyword).includes(token))) {
          score += 6;
        }
      }
      // Prefer rows that match distinctive tokens, not only "screw"/"head".
      score += strongHits * 4;
      // Small bonus when the full normalized phrase sits in the haystack.
      if (normalizedRaw.length >= 6 && hay.includes(normalizedRaw)) {
        score += 25;
      }
      return { row, score };
    })
    .filter((entry) => entry.score > 0);
  scored.sort((a, b) => b.score - a.score || a.row.title.localeCompare(b.row.title));
  return scored.map((entry) => entry.row);
}
