# 0001: Stack and boundaries

Status: accepted (draft)

- Vite + React + TypeScript for the app. Static output, no server.
- MapLibre GL JS via react-map-gl/maplibre. No keyed tile providers.
- Map is always top-down (pitch 0, bearing 0). Scroll position maps directly to a camera
  along a fixed route through the chapters (`app/src/lib/camera.ts`); no per-chapter flyTo.
- Chapters are typed data (`app/src/content/chapters.ts`), not hard-coded JSX.
- Python pipeline in `pipeline/`. The browser never parses raw GPS.
- Tile hosting: PMTiles on static storage, read with HTTP range requests (see 0003 for the
  basemap data and the pinned scroll).
- Open: GPS publication policy (see 0002 when decided), MDX for long-form content.
