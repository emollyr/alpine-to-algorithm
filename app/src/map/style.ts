import type { StyleSpecification } from "maplibre-gl";

/**
 * Minimal offline style: a flat valley-green background and nothing else.
 * Replace with a self-built style (Protomaps / OpenFreeMap / PMTiles) once the
 * papercut terrain pipeline exists. No API keys.
 */
export const baseStyle: StyleSpecification = {
  version: 8,
  sources: {},
  layers: [
    { id: "background", type: "background", paint: { "background-color": "#2a362c" } },
  ],
};
