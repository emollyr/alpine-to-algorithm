import type { ExpressionSpecification } from "maplibre-gl";
import type { LayerProps } from "react-map-gl/maplibre";
import rampJson from "./elevation-ramp.json";

type Stop = [m: number, color: string];

/**
 * Colour by absolute elevation (metres), so the coarse world bands and the
 * detailed regional bands match where they meet. Land and sea have separate
 * ramps that don't blend across the coastline. Defined once in
 * elevation-ramp.json, which pipeline/preview_bands.py reads too.
 */
const SEA_RAMP = rampJson.sea as Stop[];
const LAND_RAMP = rampJson.land as Stop[];
/** Map background (also --deep-sea in tokens.css, for the page behind the map) */
export const DEEP_SEA = SEA_RAMP[0][1];
/** Continental shelf: the colour of lakes, rivers and OSM sea drawn on top */
const WATER = SEA_RAMP[SEA_RAMP.length - 1][1];
const RIVER = "#4b6a80";
const PAPER_EDGE = "rgba(230,220,192,0.35)";

const ramp = (stops: Stop[]) =>
  [
    "interpolate",
    ["linear"],
    ["get", "elev"],
    ...stops.flat(),
  ] as ExpressionSpecification;

const colorByElev: ExpressionSpecification = [
  "case",
  ["<", ["get", "elev"], 0],
  ramp(SEA_RAMP),
  ramp(LAND_RAMP),
];

/** Regional detail fades in over the coarse world bands between these zooms. */
const DETAIL_FADE: [number, number] = [6, 7.5];
const fadeIn = (max = 1) =>
  [
    "interpolate",
    ["linear"],
    ["zoom"],
    DETAIL_FADE[0],
    0,
    DETAIL_FADE[1],
    max,
  ] as ExpressionSpecification;
const fadeOut = (max = 1) =>
  [
    "interpolate",
    ["linear"],
    ["zoom"],
    DETAIL_FADE[0],
    max,
    DETAIL_FADE[1] + 0.5,
    0,
  ] as ExpressionSpecification;

/**
 * One band file per region, each made by `pipeline/dem_to_bands.py --region <id>`
 * (Copernicus DEM GLO-30). Regions are listed in pipeline/regions.json.
 */
export const BAND_REGIONS = ["capetown", "salzburg", "brittany"] as const;

export const ATTRIBUTION = {
  copernicus:
    "Copernicus DEM © DLR e.V. 2010-2014 and © Airbus Defence and Space GmbH 2014-2018, provided under COPERNICUS by the EU and ESA",
  etopo: "ETOPO 2022 (NOAA NCEI)",
  osm: "© OpenStreetMap contributors",
  naturalEarth: "Natural Earth",
};

/** Coarse land + sea-depth bands along the whole route (pipeline/world_bands.py). */
export const worldBandLayers: LayerProps[] = [
  { id: "world-fill", type: "fill", paint: { "fill-color": colorByElev } },
  {
    id: "world-edge",
    type: "line",
    paint: { "line-color": "rgba(10,15,20,0.45)", "line-width": 0.6 },
  },
];

/**
 * dem_to_bands.py writes each band twice: the polygon (fill) and its outline as a
 * line with `edge: true`, minus the stretch along the region's cut edge. Drawing
 * the edge and shadow from those lines avoids a dark border round the region.
 */
const isEdge: ExpressionSpecification = ["==", ["get", "edge"], true];
const isBand: ExpressionSpecification = ["!=", ["get", "edge"], true];

/**
 * Papercut stack for a region. Features are nested (each = area at or above a
 * threshold), so painting them in order with an edge + offset shadow reads as cut paper.
 * Ids are prefixed with the region id when rendered.
 */
export const bandLayers: LayerProps[] = [
  {
    id: "bands-fill",
    type: "fill",
    filter: isBand,
    paint: {
      "fill-color": colorByElev,
      "fill-opacity": fadeIn(),
      "fill-antialias": true,
    },
  },
  {
    // soft drop shadow, offset down-right like light from the top-left
    id: "bands-shadow",
    type: "line",
    filter: isEdge,
    paint: {
      "line-color": "rgba(0,0,0,0.35)",
      "line-width": 2.5,
      "line-blur": 2.5,
      "line-translate": [1.5, 1.5],
      "line-opacity": fadeIn(),
    },
    layout: { "line-join": "round" },
  },
  {
    id: "bands-edge",
    type: "line",
    filter: isEdge,
    paint: {
      "line-color": "rgba(20,35,25,0.55)",
      "line-width": 0.6,
      "line-opacity": fadeIn(),
    },
  },
];

/** Natural Earth rivers and lakes for the zoomed-out flight (pipeline/build_water.py). */
export const worldWaterLayers: LayerProps[] = [
  {
    id: "world-lakes",
    type: "fill",
    filter: ["==", ["get", "kind"], "lake"],
    paint: { "fill-color": WATER, "fill-opacity": fadeOut() },
  },
  {
    id: "world-rivers",
    type: "line",
    filter: ["==", ["get", "kind"], "river"],
    paint: {
      "line-color": RIVER,
      "line-width": ["interpolate", ["linear"], ["zoom"], 2, 0.4, 7, 1.4],
      "line-opacity": fadeOut(0.9),
    },
    layout: { "line-join": "round", "line-cap": "round" },
  },
];

const isPolygon: ExpressionSpecification = ["==", ["geometry-type"], "Polygon"];
const isLine: ExpressionSpecification = ["==", ["geometry-type"], "LineString"];
const kindIs = (...kinds: string[]) =>
  ["match", ["get", "kind"], kinds, true, false] as ExpressionSpecification;

/**
 * OpenStreetMap water (water.pmtiles, layer "water"): sea, lakes and river areas
 * cut out of the terrain, plus river/canal/stream lines.
 */
export const waterLayers: LayerProps[] = [
  {
    id: "water-fill",
    type: "fill",
    "source-layer": "water",
    filter: isPolygon,
    paint: { "fill-color": WATER, "fill-opacity": fadeIn() },
  },
  {
    // a pale cut edge, as if the water were a hole in the paper stack
    id: "water-edge",
    type: "line",
    "source-layer": "water",
    filter: isPolygon,
    minzoom: 8,
    paint: {
      "line-color": PAPER_EDGE,
      "line-width": ["interpolate", ["linear"], ["zoom"], 8, 0.4, 13, 1.2],
      "line-opacity": fadeIn(),
    },
  },
  {
    id: "waterways",
    type: "line",
    "source-layer": "water",
    filter: ["all", isLine, kindIs("river", "canal", "stream")],
    minzoom: 7,
    paint: {
      "line-color": RIVER,
      "line-width": [
        "interpolate",
        ["linear"],
        ["zoom"],
        8,
        ["match", ["get", "kind"], "river", 0.8, 0.3],
        13,
        ["match", ["get", "kind"], "river", 3, "canal", 1.6, 0.9],
      ],
      "line-opacity": fadeIn(),
    },
    layout: { "line-join": "round", "line-cap": "round" },
  },
];
