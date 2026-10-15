import type { ExpressionSpecification } from "maplibre-gl";

/**
 * Elevation ramp, valley -> summit, sampled from the visual reference.
 * Keep in sync with --ramp-* in styles/tokens.css (MapLibre can't read CSS vars).
 */
export const RAMP: [t: number, color: string][] = [
  [0.0, "#1c3524"], // valley forest
  [0.18, "#2c5233"],
  [0.36, "#4a7a47"], // moss
  [0.52, "#8db388"], // pale sage
  [0.64, "#e6dcc0"], // cream
  [0.76, "#d9a45a"], // ochre
  [0.88, "#d4772e"], // orange
  [1.0, "#8a4a2b"], // burnt summit
];

const colorByT: ExpressionSpecification = [
  "interpolate",
  ["linear"],
  ["get", "t"],
  ...RAMP.flat(),
] as ExpressionSpecification;

export const BANDS_SOURCE_ID = "terrain-bands";

/**
 * Papercut stack. Features are nested (each = area at or above a threshold),
 * so painting them in order with an edge + offset shadow reads as cut paper.
 */
export const bandLayers = [
  {
    id: "bands-fill",
    type: "fill" as const,
    paint: { "fill-color": colorByT, "fill-antialias": true },
  },
  {
    // soft drop shadow, offset down-right like light from the top-left
    id: "bands-shadow",
    type: "line" as const,
    paint: {
      "line-color": "rgba(0,0,0,0.35)",
      "line-width": 2.5,
      "line-blur": 2.5,
      "line-translate": [1.5, 1.5] as [number, number],
    },
    layout: { "line-join": "round" as const },
  },
  {
    id: "bands-edge",
    type: "line" as const,
    paint: { "line-color": "rgba(20,35,25,0.55)", "line-width": 0.6 },
  },
];
