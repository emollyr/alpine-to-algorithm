# Alpine to Algorithm

An interactive, scrollytelling ePortfolio for the Copernicus Master in Digital Earth
(GeoData Science & AI4EO): Cape Town → Salzburg → Brittany.

Scrolling plays the journey like a film. A full-screen papercut terrain map flies
from place to place, and each chapter's card fades in when the camera arrives.

## How it works

- **The map** (`app/src/map/`): MapLibre, always top-down, not interactive; the
  scroll bar is the only control. Layers from bottom to top:
  1. world terrain and sea depth (shown in flight)
  2. world rivers and lakes
  3. detailed terrain at each place (fades in when zoomed in)
  4. OpenStreetMap sea, lakes and rivers
- **The scroll** (`app/src/story/`, `app/src/map/useScrollCamera.ts`): an invisible track sets
  the page length. Each chapter has a reading stretch where the camera rests. Between those,
  the camera flies along the great circle, zooming out for long journeys
  (`app/src/lib/camera.ts`). Longer journeys get more scroll.
- **Content** (`app/src/content/chapters.ts`): chapter text and where the camera stops.
- **Colours**: by absolute elevation, defined once in `app/src/map/elevation-ramp.json`.

## Layout

| Path | Purpose |
|------|---------|
| `app/` | The website (Vite + React + TypeScript + MapLibre). Static output, no server |
| `app/public/data/` | Map data built by the pipeline: terrain bands (GeoJSON) and water (PMTiles) |
| `pipeline/` | Offline Python processing: terrain bands, water extraction, later GPS sanitising |
| `data/raw/` | Downloads and source data. **Gitignored, never deployed** (OwnTracks files live here) |
| `data/processed/` | Pipeline intermediates (gitignored) |
| `docs/adr/` | Architecture decision records |

## Principle

The app only consumes static, already-processed assets. Anything heavy or
sensitive happens in `pipeline/`, never in the browser. No API keys or tile services.

## Getting started

```bash
cd app
npm install
npm run dev        # http://localhost:5173
npm run lint
npm run typecheck
npm test
npm run build
```

The map data is already in `app/public/data/`. To rebuild it, or to add a place,
see [pipeline/README.md](pipeline/README.md):

```bash
cd pipeline
uv sync
uv run dem_to_bands.py --region salzburg   # terrain for one place (regions.json)
uv run world_bands.py                      # world terrain (needs the ETOPO download)
uv run build_water.py                      # sea, lakes and rivers
uvx ruff check . && uvx ruff format --check .
```

## Adding a chapter or place

1. Add the chapter to `app/src/content/chapters.ts` (camera centre and zoom).
2. If its camera isn't inside an existing region in `pipeline/regions.json`, add a region
   there, then run `dem_to_bands.py --region <name>` and `build_water.py`.
3. Add the region id to `BAND_REGIONS` in `app/src/map/layers.ts`.

## Data credits

Copernicus DEM GLO-30 (© DLR e.V. 2010-2014 and © Airbus Defence and Space GmbH
2014-2018, provided under COPERNICUS by the EU and ESA) · NOAA NCEI ETOPO 2022 ·
© OpenStreetMap contributors (ODbL), via Protomaps · Natural Earth.
These are shown in the map's ⓘ control.
