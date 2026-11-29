import maplibregl from "maplibre-gl";
import { Layer, type LayerProps } from "react-map-gl/maplibre";
import { Protocol } from "pmtiles";

// Lets MapLibre read the self-hosted .pmtiles files with HTTP range requests
maplibregl.addProtocol("pmtiles", new Protocol().tile);

/** URL of a file in app/public/data/ (built by pipeline/) */
export const dataUrl = (file: string) => `${import.meta.env.BASE_URL}data/${file}`;

const pmtilesUrl = (file: string) =>
  `pmtiles://${new URL(dataUrl(file), window.location.href).href}`;

export const WATER_PMTILES = pmtilesUrl("water.pmtiles");
/** Footpaths and trails, Salzburg only (pipeline/build_paths.py) */
export const PATHS_PMTILES = pmtilesUrl("paths.pmtiles");
/** Sentinel-2 true-colour raster tiles, Salzburg only (pipeline/build_satellite.py) */
export const SATELLITE_PMTILES = pmtilesUrl("satellite-salzburg.pmtiles");

/**
 * A source's layers; `prefix` keeps ids unique when one style is reused per region.
 * A plain function, not a component: <Source> only passes its id to <Layer>s that
 * are its direct children.
 */
export const layerElements = (layers: LayerProps[], prefix?: string) =>
  layers.map((l) => <Layer key={l.id} {...l} id={prefix ? `${prefix}-${l.id}` : l.id} />);
