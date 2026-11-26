import { useEffect, useState } from "react";
import Map, {
  AttributionControl,
  NavigationControl,
  Source,
} from "react-map-gl/maplibre";
import type { FeatureCollection } from "geojson";
import "maplibre-gl/dist/maplibre-gl.css";
import { chapters } from "@/content/chapters";
import { formatDate } from "@/lib/dates";
import { baseStyle } from "./style";
import { ATTRIBUTION, bandLayers, fogLayers, pathLayers, waterLayers } from "./layers";
import { dataUrl, layerElements, PATHS_PMTILES, WATER_PMTILES } from "./sources";

/** pipeline/regions.json "salzburg": the terrain, and the fog, end here */
const SALZBURG_BBOX: [number, number, number, number] = [12.55, 47.45, 13.6, 48.1];

interface FogData extends FeatureCollection {
  /** "no-data" when the pipeline ran without OwnTracks access (e.g. a pull-request build) */
  status?: "ok" | "no-data";
}

type Load =
  { state: "loading" } | { state: "missing" } | { state: "ready"; data: FogData };

/**
 * Fog-of-war map of Salzburg: everywhere I haven't been yet is covered. Built from
 * my phone's location history by pipeline/owntracks_ingest.py; only the explored
 * area is published (docs/adr/0002-gps-publication.md). Interactive: ctrl/⌘ + scroll
 * or two fingers to zoom, so the page still scrolls past it.
 */
export function FogMap() {
  const [load, setLoad] = useState<Load>({ state: "loading" });
  const camera = chapters.find((c) => c.id === "salzburg")!.camera;

  useEffect(() => {
    let cancelled = false;
    fetch(dataUrl("fog-salzburg.geojson"))
      .then((r) => (r.ok ? (r.json() as Promise<FogData>) : Promise.reject(r.status)))
      .then(
        (data) => !cancelled && setLoad({ state: "ready", data }),
        () => !cancelled && setLoad({ state: "missing" }),
      );
    return () => {
      cancelled = true;
    };
  }, []);

  const explored =
    load.state === "ready"
      ? load.data.features.find((f) => f.properties?.kind === "explored")?.properties
      : undefined;

  return (
    <figure className="figure fog-map">
      <div
        className="fog-map-canvas"
        role="region"
        aria-label="Interactive map of Salzburg: the parts I have explored are clear, the rest is fogged"
      >
        <Map
          mapStyle={baseStyle}
          initialViewState={{
            longitude: camera.center[0],
            latitude: camera.center[1],
            zoom: camera.zoom + 0.5,
          }}
          minZoom={9}
          maxZoom={16}
          maxBounds={SALZBURG_BBOX}
          maxPitch={0}
          dragRotate={false}
          cooperativeGestures
          attributionControl={false}
          style={{ width: "100%", height: "100%" }}
        >
          <NavigationControl position="top-right" showCompass={false} />
          <AttributionControl compact position="bottom-right" />
          <Source
            id="bands-salzburg"
            type="geojson"
            data={dataUrl("bands-salzburg.geojson")}
            attribution={ATTRIBUTION.copernicus}
          >
            {layerElements(bandLayers, "salzburg")}
          </Source>
          <Source
            id="water"
            type="vector"
            url={WATER_PMTILES}
            attribution={ATTRIBUTION.osm}
          >
            {layerElements(waterLayers)}
          </Source>
          <Source
            id="paths"
            type="vector"
            url={PATHS_PMTILES}
            attribution={ATTRIBUTION.osm}
          >
            {layerElements(pathLayers)}
          </Source>
          {load.state === "ready" && (
            <Source id="fog" type="geojson" data={load.data}>
              {layerElements(fogLayers)}
            </Source>
          )}
        </Map>
        <div className="paper-grain" />
      </div>
      <figcaption>
        {load.state === "loading" && "Loading the map…"}
        {load.state === "missing" && "The exploration data isn't available yet."}
        {load.state === "ready" &&
          (explored
            ? `About ${explored.area_km2} km² explored so far (updated ${formatDate(explored.updated)}). ` +
              "Use ctrl/⌘ + scroll or two fingers to zoom."
            : "No exploring recorded yet: it's all still fog.")}
      </figcaption>
    </figure>
  );
}
