export type BuildPlatePreset = {
  id: string;
  label: string;
  widthMm: number;
  depthMm: number;
};

export const BUILD_PLATE_CUSTOM_ID = "custom";

/** Common printer beds used to autofill split size. */
export const BUILD_PLATE_PRESETS: readonly BuildPlatePreset[] = [
  {
    id: "bambu-a1-mini",
    label: "Bambu Lab A1 mini",
    widthMm: 180,
    depthMm: 180,
  },
  {
    id: "bambu-x1c",
    label: "Bambu Lab X1C / P1S / A1",
    widthMm: 256,
    depthMm: 256,
  },
  {
    id: "bambu-h2s",
    label: "Bambu Lab H2S",
    widthMm: 340,
    depthMm: 320,
  },
  {
    id: "bambu-h2d",
    label: "Bambu Lab H2D",
    widthMm: 350,
    depthMm: 320,
  },
  {
    id: "prusa-mk4",
    label: "Prusa MK4 / MK4S",
    widthMm: 250,
    depthMm: 210,
  },
  {
    id: "prusa-core-one",
    label: "Prusa CORE One / CORE One+",
    widthMm: 250,
    depthMm: 220,
  },
  {
    id: "prusa-core-one-l",
    label: "Prusa CORE One L / CORE One L+",
    widthMm: 300,
    depthMm: 300,
  },
  {
    id: "prusa-xl",
    label: "Prusa XL / XL+",
    widthMm: 360,
    depthMm: 360,
  },
];

export function matchBuildPlatePreset(
  widthMm: number,
  depthMm: number,
): string {
  const found = BUILD_PLATE_PRESETS.find(
    (preset) => preset.widthMm === widthMm && preset.depthMm === depthMm,
  );
  return found?.id ?? BUILD_PLATE_CUSTOM_ID;
}
