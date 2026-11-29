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
  worldcover: "ESA WorldCover 2021 (CC BY 4.0)",
  naturalEarth: "Natural Earth",
  sentinel2:
    "Contains modified Copernicus Sentinel data 2026 (Sentinel-2A, 16 Oct 2026), processed by ESA",
};

/** The same layers, shown or hidden (a hidden layer loads no tiles) */
export const withVisibility = (layers: LayerProps[], visible: boolean): LayerProps[] =>
  layers.map(
    (l) =>
      ({
        ...l,
        layout: { ...l.layout, visibility: visible ? "visible" : "none" },
      }) as LayerProps,
  );

/**
 * Sentinel-2 true colour (pipeline/build_satellite.py → satellite-<region>.pmtiles),
 * the satellite view's basemap under the fog. Slightly muted so the fog's edges and
 * the site's palette still read over it.
 */
export const satelliteLayers: LayerProps[] = [
  {
    id: "satellite",
    type: "raster",
    paint: {
      "raster-saturation": -0.1,
      "raster-resampling": "linear",
      "raster-fade-duration": 150,
    },
  },
];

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

/** Unexplored land on the fog-of-war map: the page's own dark, so the fog runs into it */
const FOG = DEEP_SEA;
const kindOf = (kind: string): ExpressionSpecification => ["==", ["get", "kind"], kind];
const byZoom = (z10: number, z15: number) =>
  [
    "interpolate",
    ["exponential", 2],
    ["zoom"],
    10,
    z10,
    15,
    z15,
  ] as ExpressionSpecification;

/**
 * How much fog is left (pipeline/owntracks_ingest.py → fog-<region>.geojson): nearly
 * opaque where I've seen nothing, thinner over ground I could see from my walks, the
 * more so the closer I saw it from (pipeline/viewshed.py), like haze.
 */
const FOG_OPACITY: ExpressionSpecification = [
  "match",
  ["coalesce", ["get", "zone"], ["get", "state"]],
  "fore",
  0.35,
  "middle",
  0.5,
  "back",
  0.65,
  0.95,
];

/** 0 for features with feature state "hidden" (see FogMap), else `opacity` */
const unlessHidden = (
  opacity: ExpressionSpecification | number,
): ExpressionSpecification => [
  "case",
  ["boolean", ["feature-state", "hidden"], false],
  0,
  opacity,
];

/**
 * Fog of war, today's map: one fill over the never-seen fog and the seen zones, plus a
 * wide blurred line of the fog colour along the explored area's edge so the fog thins
 * out instead of stopping at a hard line.
 *
 * While the date slider is in use these are hidden by feature state, not by hiding the
 * layers: a hidden layer has no tiles, so showing it again leaves a frame or two with
 * no fog at all. Feature state flips in the same frame as the slider's pieces.
 */
export const fogLayers: LayerProps[] = [
  {
    id: "fog-fill",
    type: "fill",
    filter: ["any", kindOf("fog"), kindOf("seen")],
    paint: {
      "fill-color": FOG,
      "fill-opacity": unlessHidden(FOG_OPACITY),
      "fill-antialias": false,
    },
  },
  {
    id: "fog-feather",
    type: "line",
    filter: kindOf("explored"),
    layout: { "line-join": "round" },
    paint: {
      "line-color": FOG,
      "line-opacity": unlessHidden(0.85),
      // ~40 px at z15 is ~130 m: half of it reaches into the 120 m cleared corridor
      "line-width": byZoom(2, 40),
      "line-blur": byZoom(2, 40),
    },
  },
];

/**
 * The date slider (fog-<region>-timeline.geojson): pieces of the map through time,
 * each with a state (fog, or a seen zone) and the dates it holds it. On any day each
 * place is in exactly one piece, and they fit together exactly, so the fill has no
 * seams. Which pieces show is a feature state ("on"), set per day by FogMap: changing
 * it only repaints, where changing a filter would re-tile the whole source each step.
 */
export const timelineLayers: LayerProps[] = [
  {
    id: "fog-timeline",
    type: "fill",
    paint: {
      "fill-color": FOG,
      "fill-opacity": [
        "case",
        ["boolean", ["feature-state", "on"], false],
        FOG_OPACITY,
        0,
      ],
      "fill-antialias": false,
    },
  },
];

/** Whether a timeline piece is in force on `day` (YYYY-MM-DD): from <= day < to */
export function pieceOnDay(
  p: { from?: string; to?: string } | null,
  day: string,
): boolean {
  return (
    !!p && (p.from === undefined || p.from <= day) && (p.to === undefined || p.to > day)
  );
}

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

const PATH = "rgba(58,40,24,0.8)"; // dark brown ink, like a hiking map
const detailIs = (...kinds: string[]) =>
  ["match", ["get", "kind_detail"], kinds, true, false] as ExpressionSpecification;
const pathWidth = (z12: number, z16: number) =>
  ["interpolate", ["linear"], ["zoom"], 12, z12, 16, z16] as ExpressionSpecification;

/**
 * OpenStreetMap footpaths and trails (pipeline/build_paths.py → paths.pmtiles, layer
 * "paths") for the fog-of-war map: drawn under the fog, so they show clearly where
 * I've explored and only faintly elsewhere.
 */
export const pathLayers: LayerProps[] = [
  {
    // hiking trails and farm/forest tracks: dashed
    id: "paths-trail",
    type: "line",
    "source-layer": "paths",
    filter: detailIs("path", "track", "bridleway"),
    paint: {
      "line-color": PATH,
      "line-width": pathWidth(0.5, 1.6),
      "line-dasharray": [3, 2],
    },
  },
  {
    // paved footways, pedestrian streets and cycleways: thin solid
    id: "paths-footway",
    type: "line",
    "source-layer": "paths",
    filter: detailIs("footway", "pedestrian", "cycleway"),
    paint: { "line-color": PATH, "line-width": pathWidth(0.4, 1.3) },
    layout: { "line-join": "round", "line-cap": "round" },
  },
  {
    id: "paths-steps",
    type: "line",
    "source-layer": "paths",
    filter: detailIs("steps"),
    minzoom: 14,
    paint: {
      "line-color": PATH,
      "line-width": pathWidth(1.5, 3),
      "line-dasharray": [0.4, 0.6],
    },
  },
];
