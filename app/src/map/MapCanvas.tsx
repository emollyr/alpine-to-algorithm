import { useRef } from "react";
import maplibregl from "maplibre-gl";
import Map, {
  AttributionControl,
  Layer,
  Source,
  type LayerProps,
  type MapEvent,
  type MapRef,
} from "react-map-gl/maplibre";
import { Protocol } from "pmtiles";
import "maplibre-gl/dist/maplibre-gl.css";
import { chapters } from "@/content/chapters";
import { baseStyle } from "./style";
import {
  ATTRIBUTION,
  BAND_REGIONS,
  bandLayers,
  waterLayers,
  worldBandLayers,
  worldWaterLayers,
} from "./layers";
import { PlaceMarkers } from "./PlaceMarkers";
import { useScrollCamera } from "./useScrollCamera";

// Lets MapLibre read the self-hosted water.pmtiles with HTTP range requests
maplibregl.addProtocol("pmtiles", new Protocol().tile);

const data = (file: string) => `${import.meta.env.BASE_URL}data/${file}`;
const WATER_PMTILES = `pmtiles://${new URL(data("water.pmtiles"), window.location.href).href}`;

/**
 * A source's layers; `prefix` keeps ids unique when one style is reused per region.
 * A plain function, not a component: <Source> only passes its id to <Layer>s that
 * are its direct children.
 */
const layerElements = (layers: LayerProps[], prefix?: string) =>
  layers.map((l) => <Layer key={l.id} {...l} id={prefix ? `${prefix}-${l.id}` : l.id} />);

/**
 * The map is decoration (the chapter panel carries the content), so hide the
 * canvas from screen readers but keep the credits control reachable: the
 * data licences require the attribution to stay available.
 */
function hideCanvas(e: MapEvent) {
  e.target.getCanvasContainer().setAttribute("aria-hidden", "true");
}

/**
 * Compact credits expand when sources load and normally collapse on drag, which
 * never happens here (the map isn't interactive): collapse them whenever the map
 * settles instead, i.e. after loading and after each move.
 */
function collapseCredits(e: MapEvent) {
  e.target
    .getContainer()
    .querySelector(".maplibregl-compact-show")
    ?.classList.remove("maplibregl-compact-show");
}

export function MapCanvas() {
  const mapRef = useRef<MapRef>(null);
  const first = chapters[0].camera;
  const snapCamera = useScrollCamera(mapRef);

  return (
    <div className="map-layer">
      <Map
        ref={mapRef}
        mapStyle={baseStyle}
        initialViewState={{
          longitude: first.center[0],
          latitude: first.center[1],
          zoom: first.zoom,
        }}
        maxPitch={0}
        // The scroll bar is the only control: no panning, zooming or rotating by hand
        interactive={false}
        onLoad={(e) => {
          hideCanvas(e);
          snapCamera();
        }}
        onIdle={collapseCredits}
        attributionControl={false}
        style={{ width: "100%", height: "100%" }}
      >
        {/* An (i) button; the credits for every data source expand from it */}
        <AttributionControl compact position="bottom-right" />

        {/* Painted in order: world terrain, world rivers, regional terrain, OSM water */}
        <Source
          id="world-bands"
          type="geojson"
          data={data("world-bands.geojson")}
          attribution={ATTRIBUTION.etopo}
        >
          {layerElements(worldBandLayers)}
        </Source>
        <Source
          id="world-water"
          type="geojson"
          data={data("world-water.geojson")}
          attribution={ATTRIBUTION.naturalEarth}
        >
          {layerElements(worldWaterLayers)}
        </Source>
        {BAND_REGIONS.map((region) => (
          <Source
            key={region}
            id={`bands-${region}`}
            type="geojson"
            data={data(`bands-${region}.geojson`)}
            attribution={ATTRIBUTION.copernicus}
          >
            {layerElements(bandLayers, region)}
          </Source>
        ))}
        <Source
          id="water"
          type="vector"
          url={WATER_PMTILES}
          attribution={ATTRIBUTION.osm}
        >
          {layerElements(waterLayers)}
        </Source>

        <PlaceMarkers />
      </Map>
      <div className="paper-grain" />
    </div>
  );
}
