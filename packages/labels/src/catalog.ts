import type {
  FastenerCatalog,
  FastenerStandard,
  HardwareKind,
  SizeSeries,
} from "./types.js";

const LENGTHLESS = new Set<HardwareKind>([
  "nut",
  "washer",
  "spring_washer",
  "ring",
]);

function cleanDinAlias(alias: string): string | undefined {
  const match = alias.match(/^DIN\s+(\d+[A-Za-z]*)(?:\s+([A-Za-z]+))?$/i);
  if (!match) {
    return undefined;
  }
  const extra = match[2];
  if (!extra || extra.length === 1) {
    return extra ? `DIN ${match[1]} ${extra.toUpperCase()}` : `DIN ${match[1]}`;
  }
  return `DIN ${match[1]}`;
}

function extractDin(designation: string, aliases: string[]): string | undefined {
  if (/^DIN\s/i.test(designation)) {
    return designation;
  }
  return aliases.map(cleanDinAlias).find((value): value is string => Boolean(value));
}

function extractIso(designation: string, aliases: string[]): string | undefined {
  if (/^ISO\s/i.test(designation)) {
    return designation;
  }
  return aliases.find((alias) => /^ISO\s/i.test(alias));
}

function dinFirstDesignation(designation: string, aliases: string[]): string {
  return extractDin(designation, aliases) ?? designation;
}

function dinFirstTitle(designation: string, aliases: string[]): string {
  const din = extractDin(designation, aliases);
  const iso = extractIso(designation, aliases);
  if (din && iso && din !== iso) {
    return `${din} / ${iso}`;
  }
  return din ?? iso ?? designation;
}

function std(
  id: string,
  designation: string,
  _title: string,
  description: string,
  kind: HardwareKind,
  extra: {
    series?: SizeSeries;
    catalog?: FastenerCatalog;
    needsLength?: boolean;
    aliases?: string[];
    keywords?: string[];
    metricSizes?: string[];
    imperialSizes?: string[];
  } = {},
): FastenerStandard {
  const aliases = extra.aliases ?? [];
  const catalog = extra.catalog ?? "din-iso";
  const common = catalog === "common";
  return {
    id,
    designation: common ? designation : dinFirstDesignation(designation, aliases),
    title: common ? designation : dinFirstTitle(designation, aliases),
    din: common ? undefined : extractDin(designation, aliases),
    iso: common ? undefined : extractIso(designation, aliases),
    description,
    kind,
    series: extra.series ?? "metric",
    catalog,
    needsLength: extra.needsLength ?? !LENGTHLESS.has(kind),
    aliases,
    keywords: extra.keywords ?? [],
    metricSizes: extra.metricSizes,
    imperialSizes: extra.imperialSizes,
  };
}

/** Public ISO/DIN fastener designations used in workshop labeling. */
export const FASTENER_STANDARDS: FastenerStandard[] = [
  std("iso-1207", "ISO 1207", "ISO 1207 / DIN 84", "Slotted cheese head screws", "cheese", { aliases: ["DIN 84"], keywords: ["slotted"] }),
  std("iso-1479", "ISO 1479", "ISO 1479 / DIN 7976", "Hexagon head tapping screws", "tapping", { series: "tapping", aliases: ["DIN 7976"], keywords: ["sheet metal", "self-tapping"] }),
  std("iso-1580", "ISO 1580", "ISO 1580 / DIN 85", "Slotted pan head screws", "pan", { aliases: ["DIN 85"], keywords: ["slotted"] }),
  std("iso-2009", "ISO 2009", "ISO 2009 / DIN 963", "Slotted countersunk flat head screws", "countersunk", { aliases: ["DIN 963"], keywords: ["slotted", "csk"] }),
  std("iso-2010", "ISO 2010", "ISO 2010 / DIN 964", "Slotted raised countersunk head screws", "countersunk", { aliases: ["DIN 964"], keywords: ["slotted", "oval"] }),
  std("iso-2338", "ISO 2338", "ISO 2338 / DIN 7", "Parallel pins, unhardened steel", "pin", { series: "pin", aliases: ["DIN 7"], keywords: ["dowel"] }),
  std("iso-2339", "ISO 2339", "ISO 2339 / DIN 1", "Taper pins, unhardened", "pin", { series: "pin", aliases: ["DIN 1"] }),
  std("iso-2341", "ISO 2341", "ISO 2341 / DIN 1443", "Clevis pins with head", "pin", { series: "pin", aliases: ["DIN 1443"] }),
  std("iso-4014", "ISO 4014", "ISO 4014 / DIN 931", "Hexagon head bolts, partial thread", "hex_bolt", { aliases: ["DIN 931"], keywords: ["hex bolt", "hhcs", "hex head", "partial thread"] }),
  std("iso-4017", "ISO 4017", "ISO 4017 / DIN 933", "Hexagon head screws, full thread", "hex_screw", { aliases: ["DIN 933"], keywords: ["hex screw", "hhcs", "hex head", "full thread"] }),
  std("iso-4032", "ISO 4032", "ISO 4032 / DIN 934", "Hexagon regular nuts (style 1)", "nut", { aliases: ["DIN 934"], keywords: ["hex nut", "plain nut"] }),
  std("iso-4033", "ISO 4033", "ISO 4033 / DIN 982", "Hexagon high nuts (style 2)", "nut", { aliases: ["DIN 982"] }),
  std("iso-4035", "ISO 4035", "ISO 4035 / DIN 439", "Hexagon thin nuts (style 0)", "nut", { aliases: ["DIN 439"], keywords: ["jam nut", "thin nut", "half nut"] }),
  std("iso-4161", "ISO 4161", "ISO 4161 / DIN 6923", "Hexagon nuts with flange", "nut", { aliases: ["DIN 6923"], keywords: ["flange nut"] }),
  std("iso-4162", "ISO 4162", "ISO 4162 / DIN 6921", "Hexagon flange bolts", "hex_bolt", { aliases: ["DIN 6921"], keywords: ["flange", "flange bolt"] }),
  std("iso-4762", "ISO 4762", "ISO 4762 / DIN 912", "Hexagon socket head cap screws", "socket", { aliases: ["DIN 912"], keywords: ["allen", "cap screw", "socket cap", "shcs", "socket head", "socket head cap screw", "allen bolt", "allen screw"] }),
  std("iso-4766", "ISO 4766", "ISO 4766", "Slotted set screws with flat point", "set", { aliases: ["DIN 551"], keywords: ["grub", "set screw", "setscrew", "sss"] }),
  std("iso-7040", "ISO 7040", "ISO 7040 / DIN 985", "Prevailing-torque hex nuts with non-metallic insert", "nut", { aliases: ["DIN 985"], keywords: ["nyloc", "nylon"] }),
  std("iso-7041", "ISO 7041", "ISO 7041", "Prevailing-torque high hex nuts with non-metallic insert", "nut", { keywords: ["nyloc"] }),
  std("iso-7042", "ISO 7042", "ISO 7042 / DIN 980", "Prevailing-torque all-metal high hex nuts", "nut", { aliases: ["DIN 980"] }),
  std("iso-7045", "ISO 7045", "ISO 7045 / DIN 7985", "Pan head screws with cross recess", "pan", { aliases: ["DIN 7985"], keywords: ["phillips", "cross-recessed"] }),
  std("iso-7046", "ISO 7046", "ISO 7046 / DIN 965", "Countersunk flat head screws with cross recess", "countersunk", { aliases: ["DIN 965"], keywords: ["phillips", "cross-recessed", "csk"] }),
  std("iso-7047", "ISO 7047", "ISO 7047 / DIN 966", "Raised countersunk head screws with cross recess", "countersunk", { aliases: ["DIN 966"], keywords: ["phillips", "cross-recessed", "oval"] }),
  std("iso-7049", "ISO 7049", "ISO 7049 / DIN 7981", "Cross-recessed pan head tapping screws", "tapping", { series: "tapping", aliases: ["DIN 7981"], keywords: ["phillips", "sheet metal"] }),
  std("iso-7050", "ISO 7050", "ISO 7050 / DIN 7982", "Cross-recessed countersunk tapping screws", "tapping", { series: "tapping", aliases: ["DIN 7982"], keywords: ["phillips", "csk"] }),
  std("iso-7051", "ISO 7051", "ISO 7051 / DIN 7983", "Cross-recessed raised countersunk tapping screws", "tapping", { series: "tapping", aliases: ["DIN 7983"], keywords: ["phillips"] }),
  std("iso-7053", "ISO 7053", "ISO 7053", "Hexagon washer head tapping screws", "tapping", { series: "tapping", aliases: ["DIN 7976"] }),
  std("iso-7089", "ISO 7089", "ISO 7089 / DIN 125", "Plain washers, normal series, grade A", "washer", { aliases: ["DIN 125"], keywords: ["flat washer"] }),
  std("iso-7090", "ISO 7090", "ISO 7090 / DIN 125", "Plain washers, chamfered, normal series", "washer", { aliases: ["DIN 125 A"] }),
  std("iso-7091", "ISO 7091", "ISO 7091 / DIN 126", "Plain washers, normal series, grade C", "washer", { aliases: ["DIN 126"] }),
  std("iso-7092", "ISO 7092", "ISO 7092 / DIN 433", "Plain washers, small series", "washer", { aliases: ["DIN 433"] }),
  std("iso-7093", "ISO 7093", "ISO 7093 / DIN 9021", "Plain washers, large series", "washer", { aliases: ["DIN 9021"], keywords: ["fender"] }),
  std("iso-7094", "ISO 7094", "ISO 7094 / DIN 440", "Plain washers, extra large series", "washer", { aliases: ["DIN 440"] }),
  std("iso-7379", "ISO 7379", "ISO 7379 / DIN 6912", "Hexagon socket head shoulder screws", "socket", { aliases: ["DIN 6912"], keywords: ["shoulder", "stripper", "shoulder bolt", "shoulder screw", "stripper bolt"] }),
  std("iso-7380", "ISO 7380", "ISO 7380 / DIN 7380", "Hexagon socket button head screws", "button", { aliases: ["DIN 7380"], keywords: ["allen", "button head", "bhcs", "button head cap screw"] }),
  std("iso-7719", "ISO 7719", "ISO 7719 / DIN 980", "Prevailing-torque all-metal regular hex nuts", "nut", { aliases: ["DIN 980"] }),
  std("iso-7720", "ISO 7720", "ISO 7720", "Prevailing-torque all-metal high hex nuts with slots", "nut"),
  std("iso-8673", "ISO 8673", "ISO 8673", "Hexagon regular nuts, fine pitch thread", "nut", { aliases: ["DIN 934 fine"] }),
  std("iso-8674", "ISO 8674", "ISO 8674", "Hexagon high nuts, fine pitch thread", "nut"),
  std("iso-8675", "ISO 8675", "ISO 8675", "Hexagon thin nuts, fine pitch thread", "nut"),
  std("iso-8676", "ISO 8676", "ISO 8676 / DIN 961", "Hexagon head screws, fine pitch thread", "hex_screw", { aliases: ["DIN 961"] }),
  std("iso-8678", "ISO 8678", "ISO 8678 / DIN 603", "Cup head square neck bolts", "carriage", { aliases: ["DIN 603"], keywords: ["carriage bolt", "coach bolt", "cup square"] }),
  std("iso-8734", "ISO 8734", "ISO 8734 / DIN 6325", "Hardened parallel pins (dowel pins)", "pin", { series: "pin", aliases: ["DIN 6325", "DIN 7"], keywords: ["dowel"] }),
  std("iso-8735", "ISO 8735", "ISO 8735 / DIN 7978", "Parallel pins with internal thread, hardened", "pin", { series: "pin", aliases: ["DIN 7978"] }),
  std("iso-8736", "ISO 8736", "ISO 8736 / DIN 7977", "Taper pins with internal thread", "pin", { series: "pin", aliases: ["DIN 7977"] }),
  std("iso-8737", "ISO 8737", "ISO 8737", "Taper pins with external thread", "pin", { series: "pin" }),
  std("iso-8738", "ISO 8738", "ISO 8738 / DIN 1440", "Plain washers for clevis pins", "washer", { aliases: ["DIN 1440"] }),
  std("iso-8740", "ISO 8740", "ISO 8740 / DIN 1473", "Parallel grooved pins with chamfer", "pin", { series: "pin", aliases: ["DIN 1473"] }),
  std("iso-8741", "ISO 8741", "ISO 8741 / DIN 1474", "Reverse-taper grooved pins", "pin", { series: "pin", aliases: ["DIN 1474"] }),
  std("iso-8744", "ISO 8744", "ISO 8744 / DIN 1471", "Taper grooved pins, full length", "pin", { series: "pin", aliases: ["DIN 1471"] }),
  std("iso-8745", "ISO 8745", "ISO 8745 / DIN 1472", "Taper grooved pins, half length", "pin", { series: "pin", aliases: ["DIN 1472"] }),
  std("iso-8746", "ISO 8746", "ISO 8746 / DIN 1476", "Round head grooved pins", "pin", { series: "pin", aliases: ["DIN 1476"] }),
  std("iso-8747", "ISO 8747", "ISO 8747 / DIN 1477", "Countersunk grooved pins", "pin", { series: "pin", aliases: ["DIN 1477"] }),
  std("iso-8748", "ISO 8748", "ISO 8748 / DIN 7344", "Coiled spring pins, heavy duty", "pin", { series: "pin", aliases: ["DIN 7344"], keywords: ["roll pin"] }),
  std("iso-8750", "ISO 8750", "ISO 8750 / DIN 7343", "Coiled spring pins, standard duty", "pin", { series: "pin", aliases: ["DIN 7343"], keywords: ["roll pin"] }),
  std("iso-8751", "ISO 8751", "ISO 8751", "Coiled spring pins, light duty", "pin", { series: "pin", keywords: ["roll pin"] }),
  std("iso-8752", "ISO 8752", "ISO 8752 / DIN 1481", "Slotted spring pins, heavy duty", "pin", { series: "pin", aliases: ["DIN 1481"], keywords: ["roll pin", "spring pin"] }),
  std("iso-8765", "ISO 8765", "ISO 8765 / DIN 960", "Hexagon head bolts, fine pitch thread", "hex_bolt", { aliases: ["DIN 960"] }),
  std("iso-10511", "ISO 10511", "ISO 10511", "Prevailing-torque thin hex nuts with non-metallic insert", "nut", { aliases: ["DIN 985 thin"], keywords: ["nyloc"] }),
  std("iso-10512", "ISO 10512", "ISO 10512", "Prevailing-torque hex nuts, fine pitch, non-metallic insert", "nut", { keywords: ["nyloc"] }),
  std("iso-10513", "ISO 10513", "ISO 10513", "Prevailing-torque high hex nuts, fine pitch, all metal", "nut"),
  std("iso-10642", "ISO 10642", "ISO 10642 / DIN 7991", "Hexagon socket countersunk head screws", "countersunk", { aliases: ["DIN 7991"], keywords: ["allen", "csk", "flat head", "fhcs", "flat head cap screw", "socket csk"] }),
  std("iso-10664", "ISO 10664", "ISO 10664", "Hexalobular internal driving feature (Torx)", "socket", { keywords: ["torx", "hexalobular", "star drive", "tx"] }),
  std("iso-12474", "ISO 12474", "ISO 12474 / DIN 912", "Socket head cap screws, fine pitch thread", "socket", { aliases: ["DIN 912 fine"], keywords: ["allen", "shcs", "socket head", "fine pitch"] }),
  std("iso-13337", "ISO 13337", "ISO 13337 / DIN 7346", "Slotted spring pins, light duty", "pin", { series: "pin", aliases: ["DIN 7346"] }),
  std("iso-14579", "ISO 14579", "ISO 14579", "Hexalobular socket cheese head screws", "cheese", { keywords: ["torx", "hexalobular"] }),
  std("iso-14580", "ISO 14580", "ISO 14580", "Hexalobular socket cheese head screws", "cheese", { keywords: ["torx", "hexalobular"] }),
  std("iso-14581", "ISO 14581", "ISO 14581", "Hexalobular socket countersunk flat head screws", "countersunk", { keywords: ["torx", "hexalobular", "csk"] }),
  std("iso-14582", "ISO 14582", "ISO 14582", "Hexalobular socket raised countersunk head screws", "countersunk", { keywords: ["torx", "hexalobular"] }),
  std("iso-14583", "ISO 14583", "ISO 14583 / DIN 7985", "Hexalobular socket pan head screws", "pan", { aliases: ["DIN 7996"], keywords: ["torx", "hexalobular"] }),
  std("iso-14584", "ISO 14584", "ISO 14584", "Hexalobular socket raised countersunk head screws", "countersunk", { keywords: ["torx", "hexalobular"] }),
  std("iso-14587", "ISO 14587", "ISO 14587", "Hexalobular socket raised countersunk tapping screws", "tapping", { series: "tapping", keywords: ["torx", "hexalobular"] }),
  std("iso-15480", "ISO 15480", "ISO 15480 / DIN 7504", "Hexagon washer head drilling screws", "tapping", { series: "tapping", aliases: ["DIN 7504 K"], keywords: ["self-drilling", "tek"] }),
  std("iso-15481", "ISO 15481", "ISO 15481 / DIN 7504", "Cross-recessed pan head drilling screws", "tapping", { series: "tapping", aliases: ["DIN 7504 N"], keywords: ["self-drilling", "phillips"] }),
  std("iso-15482", "ISO 15482", "ISO 15482 / DIN 7504", "Cross-recessed countersunk drilling screws", "tapping", { series: "tapping", aliases: ["DIN 7504 O"], keywords: ["self-drilling", "csk"] }),
  std("iso-15483", "ISO 15483", "ISO 15483 / DIN 7504", "Cross-recessed raised countersunk drilling screws", "tapping", { series: "tapping", keywords: ["self-drilling"] }),
  std("iso-21670", "ISO 21670", "ISO 21670 / DIN 929", "Hexagon weld nuts with flange", "nut", { aliases: ["DIN 929"], keywords: ["weld nut"] }),
  std("din-93", "DIN 93", "DIN 93", "Tab washers with long tab", "washer"),
  std("din-95", "DIN 95", "DIN 95", "Slotted raised countersunk wood screws", "wood", { series: "wood", keywords: ["oval", "slotted"] }),
  std("din-96", "DIN 96", "DIN 96", "Slotted round head wood screws", "wood", { series: "wood", keywords: ["slotted"] }),
  std("din-97", "DIN 97", "DIN 97", "Slotted countersunk wood screws", "wood", { series: "wood", keywords: ["csk", "slotted"] }),
  std("din-127", "DIN 127", "DIN 127", "Spring lock washers", "spring_washer", { keywords: ["split lock"] }),
  std("din-128", "DIN 128", "DIN 128", "Curved spring lock washers", "spring_washer"),
  std("din-186", "DIN 186", "DIN 186", "T-head bolts with square neck", "hex_bolt", { keywords: ["t-slot"] }),
  std("din-261", "DIN 261", "DIN 261", "T-head bolts", "hex_bolt", { keywords: ["t-slot"] }),
  std("din-315", "DIN 315", "DIN 315", "Wing nuts with rounded wings", "wing", { needsLength: false, keywords: ["butterfly"] }),
  std("din-316", "DIN 316", "DIN 316", "Wing screws with rounded wings", "wing", { keywords: ["butterfly"] }),
  std("din-404", "DIN 404", "DIN 404", "Slotted capstan screws", "cheese", { keywords: ["slotted"] }),
  std("din-431", "DIN 431", "DIN 431", "Pipe nuts, Whitworth pipe thread", "nut"),
  std("din-432", "DIN 432", "DIN 432", "Locking tab washers", "washer"),
  std("din-434", "DIN 434", "DIN 434", "Square taper washers for U-sections", "washer"),
  std("din-435", "DIN 435", "DIN 435", "Square taper washers for I-sections", "washer"),
  std("din-436", "DIN 436", "DIN 436", "Square washers for timber construction", "washer"),
  std("din-444", "DIN 444", "DIN 444", "Eye bolts", "eye", { keywords: ["eyebolt"] }),
  std("din-462", "DIN 462", "DIN 462", "Internal tab washers for slotted round nuts", "washer"),
  std("din-463", "DIN 463", "DIN 463", "Washers with two tabs", "washer"),
  std("din-464", "DIN 464", "DIN 464", "Knurled thumb screws, high type", "thumb"),
  std("din-466", "DIN 466", "DIN 466", "Knurled nuts, high type", "thumb", { needsLength: false }),
  std("din-467", "DIN 467", "DIN 467", "Knurled nuts, low type", "thumb", { needsLength: false }),
  std("din-471", "DIN 471", "DIN 471", "Retaining rings for shafts", "ring", { series: "pin", keywords: ["circlip", "external"] }),
  std("din-472", "DIN 472", "DIN 472", "Retaining rings for bores", "ring", { series: "pin", keywords: ["circlip", "internal"] }),
  std("din-478", "DIN 478", "DIN 478", "Square head bolts with collar", "hex_bolt"),
  std("din-508", "DIN 508", "DIN 508", "T-slot nuts", "nut", { keywords: ["t-nut", "t-slot"] }),
  std("din-546", "DIN 546", "DIN 546", "Slotted round nuts", "nut"),
  std("din-551", "DIN 551", "DIN 551", "Slotted set screws with flat point", "set", { keywords: ["grub", "set screw", "setscrew", "sss"] }),
  std("din-553", "DIN 553", "DIN 553", "Slotted set screws with cone point", "set", { keywords: ["grub", "set screw", "setscrew", "sss"] }),
  std("din-557", "DIN 557", "DIN 557", "Square nuts, product grade C", "nut"),
  std("din-562", "DIN 562", "DIN 562", "Square thin nuts", "nut"),
  std("din-571", "DIN 571", "DIN 571", "Hexagon head wood screws", "wood", { series: "wood", keywords: ["lag"] }),
  std("din-580", "DIN 580", "DIN 580", "Lifting eye bolts", "eye", { keywords: ["eyebolt", "hoist"] }),
  std("din-582", "DIN 582", "DIN 582", "Lifting eye nuts", "eye", { needsLength: false }),
  std("din-603", "DIN 603", "DIN 603", "Cup head square neck bolts", "carriage", { keywords: ["carriage"] }),
  std("din-604", "DIN 604", "DIN 604", "Flat countersunk head nib bolts", "countersunk"),
  std("din-605", "DIN 605", "DIN 605", "Flat countersunk square neck bolts", "carriage"),
  std("din-607", "DIN 607", "DIN 607", "Cup head nib bolts", "carriage"),
  std("din-609", "DIN 609", "DIN 609", "Hexagon fit bolts with long thread", "hex_bolt"),
  std("din-610", "DIN 610", "DIN 610", "Hexagon fit bolts with short thread", "hex_bolt"),
  std("din-653", "DIN 653", "DIN 653", "Knurled thumb screws, low type", "thumb"),
  std("din-787", "DIN 787", "DIN 787", "T-slot bolts", "hex_bolt", { keywords: ["t-slot"] }),
  std("din-913", "DIN 913", "DIN 913 / ISO 4026", "Hexagon socket set screws with flat point", "set", { aliases: ["ISO 4026"], keywords: ["allen", "grub", "set screw", "setscrew", "sss", "flat point"] }),
  std("din-914", "DIN 914", "DIN 914 / ISO 4027", "Hexagon socket set screws with cone point", "set", { aliases: ["ISO 4027"], keywords: ["allen", "grub", "set screw", "setscrew", "sss", "cone point"] }),
  std("din-915", "DIN 915", "DIN 915 / ISO 4028", "Hexagon socket set screws with dog point", "set", { aliases: ["ISO 4028"], keywords: ["allen", "grub", "set screw", "setscrew", "sss", "dog point"] }),
  std("din-916", "DIN 916", "DIN 916 / ISO 4029", "Hexagon socket set screws with cup point", "set", { aliases: ["ISO 4029"], keywords: ["allen", "grub", "set screw", "setscrew", "sss", "cup point"] }),
  std("din-917", "DIN 917", "DIN 917", "Hexagon cap nuts, low type", "nut", { keywords: ["acorn", "dome", "cap nut"] }),
  std("din-928", "DIN 928", "DIN 928", "Square weld nuts", "nut", { keywords: ["weld"] }),
  std("din-933", "DIN 933", "DIN 933", "Hexagon head screws, full thread", "hex_screw"),
  std("din-934", "DIN 934", "DIN 934", "Hexagon nuts", "nut", { keywords: ["hex nut"] }),
  std("din-935", "DIN 935", "DIN 935", "Castle nuts", "nut", { keywords: ["castellated"] }),
  std("din-936", "DIN 936", "DIN 936", "Hexagon lock nuts", "nut"),
  std("din-937", "DIN 937", "DIN 937", "Low castle nuts", "nut"),
  std("din-979", "DIN 979", "DIN 979", "Hexagon thin slotted and castle nuts", "nut"),
  std("din-981", "DIN 981", "DIN 981", "Bearing locknuts", "nut", { keywords: ["locknut"] }),
  std("din-985", "DIN 985", "DIN 985", "Prevailing-torque hex nuts with nylon insert", "nut", { keywords: ["nyloc", "nylock", "nylon nut", "locknut"] }),
  std("din-986", "DIN 986", "DIN 986", "Domed cap nuts with non-metallic insert", "nut", { keywords: ["acorn", "nyloc"] }),
  std("din-988", "DIN 988", "DIN 988", "Shim rings and supporting rings", "ring"),
  std("din-1479", "DIN 1479", "DIN 1479", "Hexagon turnbuckles", "other"),
  std("din-1587", "DIN 1587", "DIN 1587", "Hexagon cap nuts, high type", "nut", { keywords: ["acorn", "dome", "cap nut"] }),
  std("din-1816", "DIN 1816", "DIN 1816", "Round nuts with set-pin holes, fine thread", "nut"),
  std("din-2093", "DIN 2093", "DIN 2093", "Disc springs", "spring_washer", { keywords: ["belleville"] }),
  std("din-2510", "DIN 2510", "DIN 2510", "Bolted connections with reduced shank", "hex_bolt"),
  std("din-6330", "DIN 6330", "DIN 6330", "Hexagon nuts, height 1.5 d", "nut"),
  std("din-6331", "DIN 6331", "DIN 6331", "Hexagon collar nuts, height 1.5 d", "nut"),
  std("din-6334", "DIN 6334", "DIN 6334", "Hexagon coupling nuts", "nut", { keywords: ["long nut"] }),
  std("din-6340", "DIN 6340", "DIN 6340", "Washers for clamping devices", "washer"),
  std("din-6796", "DIN 6796", "DIN 6796", "Conical spring washers", "spring_washer"),
  std("din-6797", "DIN 6797", "DIN 6797", "Toothed lock washers", "spring_washer", { keywords: ["star washer"] }),
  std("din-6798", "DIN 6798", "DIN 6798", "Serrated lock washers", "spring_washer"),
  std("din-6914", "DIN 6914", "DIN 6914", "HV hexagon bolts for steel structures", "hex_bolt", { keywords: ["structural"] }),
  std("din-6915", "DIN 6915", "DIN 6915", "HV hexagon nuts for steel structures", "nut", { keywords: ["structural"] }),
  std("din-6916", "DIN 6916", "DIN 6916", "HV washers for steel structures", "washer", { keywords: ["structural"] }),
  std("din-6921", "DIN 6921", "DIN 6921", "Hexagon flange bolts", "hex_bolt", { keywords: ["flange"] }),
  std("din-6923", "DIN 6923", "DIN 6923", "Hexagon flange nuts", "nut", { keywords: ["flange nut"] }),
  std("din-6925", "DIN 6925", "DIN 6925", "All-metal prevailing-torque hex nuts", "nut"),
  std("din-6926", "DIN 6926", "DIN 6926", "Flange nuts with non-metallic insert", "nut", { keywords: ["nyloc", "flange"] }),
  std("din-6927", "DIN 6927", "DIN 6927", "All-metal flange nuts", "nut"),
  std("din-7343", "DIN 7343", "DIN 7343", "Coiled spring pins", "pin", { series: "pin", keywords: ["roll pin"] }),
  std("din-7344", "DIN 7344", "DIN 7344", "Heavy-duty coiled spring pins", "pin", { series: "pin" }),
  std("din-7349", "DIN 7349", "DIN 7349", "Heavy washers for clamping sleeves", "washer"),
  std("din-7603", "DIN 7603", "DIN 7603", "Sealing rings", "ring", { keywords: ["crush washer"] }),
  std("din-7965", "DIN 7965", "DIN 7965", "Screwed inserts (screw plugs)", "other"),
  std("din-7968", "DIN 7968", "DIN 7968", "Hexagon fit bolts for steel structures", "hex_bolt"),
  std("din-7969", "DIN 7969", "DIN 7969", "Slotted countersunk bolts for steel structures", "countersunk"),
  std("din-7980", "DIN 7980", "DIN 7980", "Spring lock washers with square ends", "spring_washer"),
  std("din-7984", "DIN 7984", "DIN 7984", "Low-head socket cap screws", "socket", { keywords: ["allen", "low head", "lhcs", "low-head socket", "socket cap"] }),
  std("din-7990", "DIN 7990", "DIN 7990", "Hexagon head bolts for steel structures", "hex_bolt"),
  std("din-7991", "DIN 7991", "DIN 7991", "Hexagon socket countersunk head screws", "countersunk", { keywords: ["allen", "csk", "fhcs", "flat head"] }),
  std("din-7997", "DIN 7997", "DIN 7997", "Cross-recessed countersunk wood screws", "wood", { series: "wood", keywords: ["phillips", "csk"] }),
  std("din-7999", "DIN 7999", "DIN 7999", "High-strength hexagon fit bolts for steel structures", "hex_bolt"),
  std("din-9021", "DIN 9021", "DIN 9021", "Large-series plain washers", "washer", { keywords: ["fender"] }),
  std("din-70852", "DIN 70852", "DIN 70852", "Groove nuts", "nut"),
  std("din-80701", "DIN 80701", "DIN 80701", "Wing nuts", "wing", { needsLength: false }),
  std("din-80705", "DIN 80705", "DIN 80705", "Thin nuts with small widths across flats", "nut"),
  std("common-deck-tx", "TX deck screw", "TX deck screw", "Torx deck and outdoor wood screws", "wood", {
    catalog: "common",
    series: "wood",
    metricSizes: ["3.5", "4", "4.2", "4.5", "4.8", "5", "6"],
    imperialSizes: ["#6", "#8", "#10"],
    keywords: ["deck", "torx", "tx", "outdoor", "bugle", "composite"],
  }),
  std("common-construction", "Construction screw", "Construction screw", "TX chipboard and construction screws", "wood", {
    catalog: "common",
    series: "wood",
    metricSizes: ["3.5", "4", "4.2", "4.5", "4.8", "5", "6"],
    imperialSizes: ["#6", "#8", "#10"],
    keywords: ["construction", "chipboard", "spax", "torx", "tx", "particle"],
  }),
  std("common-drywall", "Drywall screw", "Drywall screw", "Coarse-thread bugle-head drywall screws", "wood", {
    catalog: "common",
    series: "wood",
    metricSizes: ["3.5"],
    imperialSizes: ["#6", "#8"],
    keywords: ["drywall", "gypsum", "bugle", "coarse"],
  }),
  std("common-confirmat", "Confirmat screw", "Confirmat screw", "Furniture confirmat screws for particleboard and MDF", "wood", {
    catalog: "common",
    series: "wood",
    metricSizes: ["5", "6", "7"],
    imperialSizes: [],
    keywords: ["confirmat", "furniture", "mdf", "particleboard"],
  }),
  std("common-euro", "Euro screw", "Euro screw", "32 mm cabinet hinge and slide screws", "pan", {
    catalog: "common",
    series: "wood",
    metricSizes: ["5", "6.3"],
    imperialSizes: [],
    keywords: ["euro", "cabinet", "hinge", "32mm"],
  }),
  std("common-pocket-hole", "Pocket-hole screw", "Pocket-hole screw", "Washer-head pocket-hole screws", "pan", {
    catalog: "common",
    series: "wood",
    metricSizes: ["3.5", "4.5"],
    imperialSizes: ["#6", "#8"],
    keywords: ["pocket", "kreg", "pocket-hole", "washer head"],
  }),
  std("common-concrete", "Concrete screw", "Concrete screw", "Self-tapping masonry and concrete screws", "tapping", {
    catalog: "common",
    series: "tapping",
    metricSizes: ["5", "6", "8", "10"],
    imperialSizes: ["3/16", "1/4"],
    keywords: ["concrete", "masonry", "tapcon", "anchor"],
  }),
  std("common-heat-set", "Heat-set insert", "Heat-set insert", "Brass heat-set threaded inserts for plastic", "other", {
    catalog: "common",
    metricSizes: ["M2", "M2.5", "M3", "M4", "M5", "M6", "M8"],
    imperialSizes: [],
    keywords: ["heat-set", "heat set", "insert", "brass", "threaded insert"],
  }),
  std("common-t-nut", "Pronged T-nut", "Pronged T-nut", "Pronged T-nuts for wood", "nut", {
    catalog: "common",
    metricSizes: ["M3", "M4", "M5", "M6", "M8", "M10"],
    imperialSizes: ["#8", "#10", "1/4", "5/16", "3/8"],
    keywords: ["t-nut", "tee nut", "pronged", "wood insert"],
  }),
  std("common-extrusion-t-nut", "Extrusion T-nut", "Extrusion T-nut", "Drop-in and hammer T-nuts for aluminum extrusion", "nut", {
    catalog: "common",
    metricSizes: ["M3", "M4", "M5", "M6", "M8"],
    imperialSizes: [],
    keywords: ["t-nut", "extrusion", "2020", "4040", "drop-in", "hammer nut"],
  }),
  std("common-rivet-nut", "Rivet nut", "Rivet nut", "Rivet nuts and nutserts", "nut", {
    catalog: "common",
    metricSizes: ["M3", "M4", "M5", "M6", "M8", "M10"],
    imperialSizes: ["#8", "#10", "1/4"],
    keywords: ["rivet nut", "nutsert", "rivnut", "rivnuts"],
  }),
  std("common-wall-plug", "Wall plug", "Wall plug", "Plastic wall plugs and masonry anchors", "other", {
    catalog: "common",
    series: "wood",
    metricSizes: ["5", "6", "8", "10", "12"],
    imperialSizes: ["#8", "#10", "1/4"],
    keywords: ["wall plug", "anchor", "rawlplug", "fischer", "dowel"],
  }),
];

const byId = new Map(FASTENER_STANDARDS.map((row) => [row.id, row]));

export function standardById(id: string): FastenerStandard | undefined {
  return byId.get(id);
}
