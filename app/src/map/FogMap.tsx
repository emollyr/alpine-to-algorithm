import { useEffect, useRef, useState } from "react";
import Map, {
  AttributionControl,
  NavigationControl,
  Source,
  type MapRef,
} from "react-map-gl/maplibre";
import type { FeatureCollection } from "geojson";
import "maplibre-gl/dist/maplibre-gl.css";
import { chapters } from "@/content/chapters";
import { formatDate } from "@/lib/dates";
import { baseStyle } from "./style";
import {
  ATTRIBUTION,
  bandLayers,
  fogLayers,
  pathLayers,
  pieceOnDay,
  timelineLayers,
  waterLayers,
} from "./layers";
import { dataUrl, layerElements, PATHS_PMTILES, WATER_PMTILES } from "./sources";

/** pipeline/regions.json "salzburg": the terrain, and the fog, end here */
const SALZBURG_BBOX: [number, number, number, number] = [12.55, 47.45, 13.6, 48.1];

interface FogData extends FeatureCollection {
  /** "no-data" when the pipeline ran without OwnTracks access (e.g. a pull-request build) */
  status?: "ok" | "no-data";
  /** Explored (and seen) area after each day (or week), oldest first; absent if the timeline is off */
  timeline?: { day: string; area_km2: number; seen_km2?: number }[];
}

/** How long each day shows while playing (49 days ≈ 6 s) */
const PLAY_STEP_MS = 120;

/**
 * The timeline with an extra first step: the day before I arrived, with nothing
 * explored, so the slider and playback start from an all-fog map.
 */
function withDayBefore(timeline: FogData["timeline"]): NonNullable<FogData["timeline"]> {
  if (!timeline?.length) return [];
  const [y, m, d] = timeline[0].day.split("-").map(Number);
  const before = new Date(Date.UTC(y, m - 1, d - 1)).toISOString().slice(0, 10);
  return [{ day: before, area_km2: 0 }, ...timeline];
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
  // Index into the timeline; null = today's full map (also the end of the timeline)
  const [step, setStep] = useState<number | null>(null);
  const [playing, setPlaying] = useState(false);
  const camera = chapters.find((c) => c.id === "salzburg")!.camera;
  const timeline = withDayBefore(load.state === "ready" ? load.data.timeline : undefined);
  const last = timeline.length - 1;
  const shown = step === null ? undefined : timeline[step];

  // The slider's pieces: a separate, bigger file, fetched in the background once today's
  // map has drawn (or straight away if the slider is used first), so the first press of
  // play doesn't wait for it. Until its tiles are loaded, today's map stays up.
  const mapRef = useRef<MapRef>(null);
  const [pieces, setPieces] = useState<FeatureCollection | null>(null);
  const [piecesShown, setPiecesShown] = useState(false);
  const onRef = useRef(new Set<number>());
  const hiddenRef = useRef(false);
  const [drawn, setDrawn] = useState(false); // the map has gone idle with today's fog on it

  useEffect(() => {
    const wanted = step !== null || (drawn && load.state === "ready");
    if (!wanted || pieces) return;
    let cancelled = false;
    fetch(dataUrl("fog-salzburg-timeline.geojson"))
      .then((r) =>
        r.ok ? (r.json() as Promise<FeatureCollection>) : Promise.reject(r.status),
      )
      .then(
        (data) => !cancelled && setPieces(data),
        () => {}, // no slider pieces: the slider just keeps showing today's map
      );
    return () => {
      cancelled = true;
    };
  }, [step, pieces, drawn, load.state]);

  useEffect(() => {
    const map = mapRef.current?.getMap();
    if (!map || !pieces) return;
    const loaded = (e: { sourceId?: string; isSourceLoaded?: boolean }) => {
      if (e.sourceId === "fog-timeline" && e.isSourceLoaded) setPiecesShown(true);
    };
    map.on("sourcedata", loaded);
    return () => {
      map.off("sourcedata", loaded);
    };
  }, [pieces]);

  // Switch pieces on and off for the shown day; only the ones that change are touched
  useEffect(() => {
    const map = mapRef.current?.getMap();
    if (!map || !pieces || !piecesShown || !map.getSource("fog-timeline")) return;
    const next = new Set<number>();
    if (shown) {
      for (const f of pieces.features) {
        if (pieceOnDay(f.properties as { from?: string; to?: string }, shown.day)) {
          next.add(f.id as number);
        }
      }
    }
    // today's map off while a day is shown, in the same frame as the pieces change
    const hidden = next.size > 0;
    if (load.state === "ready" && hidden !== hiddenRef.current) {
      load.data.features.forEach((_, id) =>
        map.setFeatureState({ source: "fog", id }, { hidden }),
      );
      hiddenRef.current = hidden;
    }
    for (const id of onRef.current) {
      if (!next.has(id))
        map.setFeatureState({ source: "fog-timeline", id }, { on: false });
    }
    for (const id of next) {
      if (!onRef.current.has(id))
        map.setFeatureState({ source: "fog-timeline", id }, { on: true });
    }
    onRef.current = next;
  }, [shown, pieces, piecesShown, load]);

  // Playing steps forward one day at a time and ends on the full map
  useEffect(() => {
    if (!playing) return;
    const id = window.setInterval(() => setStep((s) => (s ?? -1) + 1), PLAY_STEP_MS);
    return () => window.clearInterval(id);
  }, [playing]);
  useEffect(() => {
    if (playing && step !== null && step >= last) {
      setPlaying(false);
      setStep(null);
    }
  }, [playing, step, last]);

  const play = () => {
    if (playing) return setPlaying(false);
    if (step === null) setStep(0); // from the start
    setPlaying(true);
  };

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
  const seenKm2 =
    load.state === "ready"
      ? Math.round(
          load.data.features
            .filter((f) => f.properties?.kind === "seen")
            .reduce((sum, f) => sum + Number(f.properties?.area_km2 ?? 0), 0),
        )
      : 0;

  return (
    <figure className="figure fog-map">
      <div
        className="fog-map-canvas"
        role="region"
        aria-label="Interactive map of Salzburg: the parts I have explored are clear, the rest is fogged"
      >
        <Map
          ref={mapRef}
          onIdle={() => load.state === "ready" && setDrawn(true)}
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
            <Source
              id="fog"
              type="geojson"
              data={load.data}
              generateId
              tolerance={0} // no per-feature simplification: shared edges must stay shared
              attribution={`${ATTRIBUTION.copernicus}; ${ATTRIBUTION.worldcover}`}
            >
              {layerElements(fogLayers)}
            </Source>
          )}
          {pieces && (
            // maxzoom 12 is plenty for their 60 m outlines and keeps re-tiling cheap
            <Source
              id="fog-timeline"
              type="geojson"
              data={pieces}
              maxzoom={12}
              tolerance={0}
            >
              {layerElements(timelineLayers)}
            </Source>
          )}
        </Map>
        <div className="paper-grain" />
      </div>
      {timeline.length > 1 && (
        <div className="fog-timeline">
          <button
            type="button"
            className="fog-timeline-play"
            onClick={play}
            aria-label={playing ? "Pause" : "Play: watch the map grow day by day"}
          >
            {playing ? "❚❚" : "▶"}
          </button>
          <input
            type="range"
            min={0}
            max={last}
            value={step ?? last}
            onChange={(e) => {
              const i = Number(e.target.value);
              setPlaying(false);
              setStep(i >= last ? null : i);
            }}
            aria-label="Date"
            aria-valuetext={formatDate((shown ?? timeline[last]).day)}
          />
          <output className="fog-timeline-date">
            {formatDate((shown ?? timeline[last]).day)}
          </output>
        </div>
      )}
      <figcaption>
        {load.state === "loading" && "Loading the map…"}
        {load.state === "missing" && "The exploration data isn't available yet."}
        {load.state === "ready" &&
          (explored
            ? (shown
                ? shown.area_km2 === 0
                  ? `${formatDate(shown.day)}: before I arrived, all fog. `
                  : `About ${shown.area_km2} km² explored` +
                    (shown.seen_km2 ? ` and ${shown.seen_km2} km² seen` : "") +
                    ` by ${formatDate(shown.day)}. `
                : `About ${explored.area_km2} km² explored so far` +
                  (seenKm2 ? `, and ${seenKm2} km² more seen from the way` : "") +
                  ` (updated ${formatDate(explored.updated)}). `) +
              "Use ctrl/⌘ + scroll or two fingers to zoom."
            : "No exploring recorded yet: it's all still fog.")}
      </figcaption>
    </figure>
  );
}
