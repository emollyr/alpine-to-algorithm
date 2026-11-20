import type { StyleSpecification } from "maplibre-gl";
import { DEEP_SEA } from "./layers";

/**
 * Minimal offline style: a deep-sea background. Terrain and water sources are
 * added as react-map-gl <Source>s in MapCanvas. Everything is self-hosted
 * static data from pipeline/; no API keys.
 */
export const baseStyle: StyleSpecification = {
  version: 8,
  sources: {},
  layers: [
    { id: "background", type: "background", paint: { "background-color": DEEP_SEA } },
  ],
};
