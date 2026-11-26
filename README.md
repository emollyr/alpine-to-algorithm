# Molly Ryan: ePortfolio

An interactive, scrollytelling ePortfolio for the Copernicus Master in Digital Earth
(GeoData Science & AI4EO): Cape Town → Salzburg → Brittany.

The home page plays the journey like a film. Scrolling flies a full-screen papercut
terrain map from place to place. A side panel carries every chapter's text, highlighting
the current one, and a timeline along the bottom shows where you are. A top menu leads to
the other pages: Projects, Notes, Hikes and About (with Tracks to come).

## Pages

| Path | Page |
|------|------|
| `/` | Journey: map film, chapter panel, draggable timeline. Opens on the chapter whose dates include today; `/#salzburg` jumps to a chapter |
| `/projects`, `/projects/<slug>` | Projects, one MDX file each. `/projects/salzburg-exploration` is the fog-of-war map (below) |
| `/notes`, `/hikes`, `/tracks` | Placeholders for now |
| `/about` | Bio, CV, LinkedIn, publications |

See [ADR 0004](docs/adr/0004-site-structure.md) for routing, content and hosting decisions.

## How the Journey works

- **The map** (`app/src/map/`): MapLibre, always top-down, not interactive; the
  scroll bar is the only control. Layers from bottom to top:
  1. world terrain and sea depth (shown in flight)
  2. world rivers and lakes
  3. detailed terrain at each place (fades in when zoomed in)
  4. OpenStreetMap sea, lakes and rivers
- **The scroll** (`app/src/story/`, `app/src/map/useScrollCamera.ts`): an invisible track
  (`story/track.ts`) sets the page length. Each chapter has a reading stretch where the camera
  rests. Between those, each journey is three moves (`app/src/lib/camera.ts`): zoom straight
  out over the start, pan across while zoomed out, then zoom straight down onto the
  destination. Longer journeys get more scroll.
- **Panel and timeline** (`story/ChapterPanel.tsx`, `story/Timeline.tsx`) follow the film by
  writing CSS variables from the store, so scrolling doesn't re-render React.
- **Content** (`app/src/content/chapters.ts`): chapter text, dates, links and where the
  camera stops.
- **Colours**: by absolute elevation, defined once in `app/src/map/elevation-ramp.json`.

## Layout

| Path | Purpose |
|------|---------|
| `app/` | The website (Vite + React + TypeScript + MapLibre). Static output, no server |
| `app/src/content/` | Chapters, profile (About page) and MDX collections (`projects/`) |
| `app/build/` | Build plugins: frontmatter validation, one HTML file per route, sitemap |
| `app/public/data/` | Map data built by the pipeline: terrain bands (GeoJSON), water and footpaths (PMTiles). `fog-salzburg.geojson` is built at deploy time and gitignored |
| `pipeline/` | Offline Python processing: terrain bands, water extraction, GPS sanitising (fog-of-war map, run in CI) |
| `data/raw/` | Downloads and source data, including the OwnTracks history and the routing network. **Gitignored, never deployed** |
| `data/processed/` | Pipeline intermediates (gitignored) |
| `docs/adr/` | Architecture decision records |

## Principle

The app only consumes static, already-processed assets. Anything heavy or
sensitive happens in `pipeline/`, never in the browser. The site needs no API keys or tile
services. The only credentials are the OwnTracks Recorder's, used by the pipeline (in
`.env` locally, repository secrets in CI), never shipped to the browser.

## Getting started

```bash
cd app
npm install
npm run dev        # http://localhost:5173
npm run lint
npm run typecheck
npm test
npm run build
npm run preview    # serve the build
```

CI runs lint, typecheck, tests, the pipeline tests and the build on every push. To publish
on GitHub Pages: in the repo settings set Pages > Source to "GitHub Actions" and add the
repository variable `DEPLOY_PAGES` = `true`. Every green push to `main` then deploys, and so
does a scheduled run every 6 hours, which rebuilds the fog-of-war map. (Pages on a private
repo needs GitHub Pro, which is free with the GitHub Student Developer Pack.)

For the fog-of-war map, also add the repository secrets `OWNTRACKS_URL`, `OWNTRACKS_USER`,
`OWNTRACKS_DEVICE` and `OWNTRACKS_PASSWORD` (Settings > Secrets and variables > Actions).
Without them the page shows the map fully fogged with "no data yet".

The map data is already in `app/public/data/`. To rebuild it, or to add a place,
see [pipeline/README.md](pipeline/README.md):

```bash
cd pipeline
uv sync
uv run dem_to_bands.py --region salzburg   # terrain for one place (regions.json)
uv run world_bands.py                      # world terrain (needs the ETOPO download)
uv run build_water.py                      # sea, lakes and rivers
uv run build_paths.py                      # footpaths for the fog-of-war map
uv run owntracks_ingest.py                 # the fog-of-war map (needs .env, see below)
uvx ruff check . && uvx ruff format --check .
```

## Fog-of-war map

`/projects/salzburg-exploration` shows Salzburg covered in fog, except where I have been.
It's built from my phone's location history:

1. The phone logs to a self-hosted [OwnTracks](https://owntracks.org/) Recorder.
2. `pipeline/owntracks_ingest.py` reads the history from the Recorder's API.
3. Gaps between sparse fixes are routed along OpenStreetMap paths and roads, or joined with
   a straight line where there's no route (trains, motorways).
4. Everything is buffered by 120 m. Ground in sight of my walks (a viewshed over the
   terrain, `pipeline/viewshed.py`) gets a lighter fog, thinner the closer I saw it from.
5. Only the resulting fog and explored-area polygons are published: no points, no times,
   and nothing from the last 2 days. A date slider (play ▶, or drag) shows the map
   growing day by day. For that, each piece carries the dates it was first seen and
   first explored, and nothing more. The `timeline` block in `pipeline/privacy.yaml` turns it
   off or makes it weekly; it's on trial, see ADR 0002.
6. CI rebuilds the map every 6 hours.

- **Setup:** to run it locally, copy `.env.example` to `.env` and fill in the Recorder
  settings.
- **Rules:** what is published is set in `pipeline/privacy.yaml` and explained in
  [ADR 0002](docs/adr/0002-gps-publication.md).
- **Details:** how it works, and how to correct it by hand in ArcGIS Pro, are in
  [pipeline/README.md](pipeline/README.md#owntracks-fog-of-war-map).
- **Page:** the map component is `app/src/map/FogMap.tsx`.

## Adding content

- **Project:** add `app/src/content/projects/<slug>.mdx` with frontmatter `title`, `date`
  (YYYY-MM-DD), `summary`, optional `tags`, `chapter` (a Journey chapter id, which adds a
  link there) and `links`. Bad frontmatter fails the build with the file name.
- **About page:** edit `app/src/content/profile.ts`. Put the CV at `app/public/cv.pdf`.

## Adding a chapter or place

1. Add the chapter to `app/src/content/chapters.ts` (camera centre and zoom).
2. If its camera isn't inside an existing region in `pipeline/regions.json`, add a region
   there, then run `dem_to_bands.py --region <name>` and `build_water.py`.
3. Add the region id to `BAND_REGIONS` in `app/src/map/layers.ts`.

## Data credits

Copernicus DEM GLO-30 (© DLR e.V. 2010-2014 and © Airbus Defence and Space GmbH
2014-2018, provided under COPERNICUS by the EU and ESA) · NOAA NCEI ETOPO 2022 ·
© OpenStreetMap contributors (ODbL), via Protomaps and Overpass (OSMnx) · Natural Earth ·
ESA WorldCover 2021 (CC BY 4.0).
These are shown in the map's ⓘ control.
