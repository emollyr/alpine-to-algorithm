# 0001: Stack and boundaries

Status: accepted (draft)

- Vite + React + TypeScript for the app. Static output, no server.
- MapLibre GL JS via react-map-gl/maplibre. No keyed tile providers.
- Scrollama drives chapter changes; camera moves are fixed presets.
- Chapters are typed data (`app/src/content/chapters.ts`), not hard-coded JSX.
- Python pipeline in `pipeline/`. The browser never parses raw GPS.
- Open: GPS publication policy (see 0002 when decided), MDX for long-form
  content, tile hosting (PMTiles on static storage is the leading option).
