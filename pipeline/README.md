# Pipeline

Offline data processing. Everything the map shows is built here and written to
`../app/public/data/`. Raw downloads go in `../data/raw/` and intermediates in
`../data/processed/` (both gitignored).

Setup: `uv sync`. Scripts import `_env.py`, which stops another PROJ install
(e.g. PostGIS setting `PROJ_LIB`) from breaking rasterio.

## Outputs

| File | Script | Source |
|------|--------|--------|
| `bands-<region>.geojson` | `uv run dem_to_bands.py --region <region>` | Copernicus DEM GLO-30 (streamed from AWS, no account) |
| `world-bands.geojson` | `uv run world_bands.py` | NOAA ETOPO 2022 60″ (download once, see the script's docstring) |
| `water.pmtiles` | `uv run build_water.py` | OpenStreetMap via the latest Protomaps build, cut with the `pmtiles` CLI |
| `world-water.geojson` | `uv run build_water.py` | Natural Earth 1:50m rivers + lakes |
| `paths.pmtiles` | `uv run build_paths.py` (after `build_water.py`) | OpenStreetMap footpaths and trails for Salzburg, from the same Protomaps extract |
| `fog-salzburg.geojson` (gitignored, built in CI) | `uv run owntracks_ingest.py` | OwnTracks Recorder API, filtered by `privacy.yaml` |

Project-page charts (SVG, in `../app/src/assets/projects/`) come from
`uv run --group dev project_charts.py`: the seabird figures, re-drawn from published
tables and from `../data/raw/SkuaData/SkuaDietSumm.csv`, plus the toy HME explainer for
the honours thesis page (no input data). Add `--preview DIR` to also
write PNGs for checking by eye.

The JULES groundwater figures (PNG, in `../app/src/assets/projects/jules/`) come from
`Rscript pipeline/jules_figures.R`, run from the repository root, using the CSVs in
`../data/raw/jules-slides/Rwork/groundwater_csv_tif/`. The script's header lists the
errors in the original 2024 scripts that it corrects. `--preview` prints the fitted
cycles and cluster summaries without writing any files.

Regions (bbox, band interval, smoothing) are listed in `regions.json`. After
changing one, re-run `dem_to_bands.py --region <name>` and `build_water.py`.

Band files hold each band twice: the polygon (the map's fill) and its outline as a
line (`edge: true`, the map's papercut edge and shadow), minus the stretch along the
region's cut edge, so no dark border is drawn round the region.
`dem_to_bands.py --region <name> --refresh-edges` rebuilds just the lines from the
existing file, without downloading the DEM again.

`build_water.py` needs the `pmtiles` CLI on PATH or in `../data/raw/tools/`
(https://github.com/protomaps/go-pmtiles/releases). `--skip-extract` reuses the
last extract in `../data/processed/`. `build_paths.py` cuts the footpaths for the
fog-of-war map out of that same extract, so run `build_water.py` first.

## Checking by eye

```bash
uv run --group dev preview_bands.py ../app/public/data/bands-salzburg.geojson out.png
uv run --group dev preview_bands.py ../app/public/data/bands-salzburg.geojson out.png --bbox 13.0 47.75 13.1 47.85
```

## Testing offline

`uv run synthetic_dem.py --out fake.tif` makes a fake mountain DEM;
`uv run dem_to_bands.py --dem fake.tif --out bands.geojson` turns it into bands.

## OwnTracks (fog-of-war map)

The "Exploring Salzburg" project page shows Salzburg covered in fog, except where I have
been. The rules for what is published are in `privacy.yaml`; the reasoning is in
`../docs/adr/0002-gps-publication.md`.

| Script | Does |
|--------|------|
| `owntracks_client.py` | Reads location history from the OwnTracks Recorder API, one month per request, asking only for position, time, accuracy, speed and motion. Finished months are cached in `../data/raw/owntracks/` |
| `osm_graph.py` | Downloads the OpenStreetMap path network for the region (Overpass, through osmnx) and caches it as a compact `../data/raw/osm/salzburg-foot.npz`. Routes between two points on it |
| `owntracks_ingest.py` | Turns the history into `../app/public/data/fog-salzburg.geojson`: the fog and the explored area, nothing else |

### Settings

The Recorder settings (`OWNTRACKS_URL`, `OWNTRACKS_USER`, `OWNTRACKS_DEVICE`,
`OWNTRACKS_PASSWORD`) come from the environment or from `../.env` (copy `../.env.example`;
`.env` is gitignored). In CI they are repository secrets. Without them the script writes
an all-fog placeholder, and the page says there is no data yet.

### Running

```bash
uv run owntracks_ingest.py                                    # fetch (cached months reused) and write
uv run owntracks_ingest.py --refresh                          # fetch every month again
uv run --group dev owntracks_ingest.py --preview out.png      # also draw a PNG
uv run owntracks_ingest.py --debug                            # also write review layers (below)
uv run osm_graph.py                                           # just download the path network
uv run --group dev pytest                                     # tests (no network needed)
```

The first run downloads the path network, which takes about 25 minutes and a lot of
memory. Overpass also limits heavy users: if downloads start failing straight away with
"connection reset", wait an hour. Later runs load the cached network in seconds.
`uv run osm_graph.py --refresh` downloads it again.

### How the explored area is built

1. Drop fixes from the last 2 days, fixes less accurate than 100 m, and anything outside
   the region.
2. Join fixes less than 300 m apart with straight lines.
3. Route longer jumps, up to 30 km and 6 hours, along the path network. The network is
   footpaths, trails and every road except motorways. Each fix joins the nearest point on
   the nearest path. A route is kept if it could be covered in the time between the fixes:
   walking 8 km/h, cycling 30, transit 160. Transit routes must also stay within 1.6 times
   the straight line.
4. Join jumps that can't be routed with a straight line, so consecutive fixes are always
   connected. These are mostly trains and motorways.
5. Add the hand corrections (below). Buffer everything by 120 m, smooth it and subtract it
   from the region.
6. If `timeline` is on, build the area up again one day at a time (local time) and keep
   each day's newly explored piece, tagged with its date only, for the page's date slider.
   Hand-drawn edits count from the first day.

All the numbers are in `privacy.yaml`.

**Known gap:** osmnx's walking network leaves out ways tagged as cycleways. Many shared
foot and cycle paths in Salzburg are tagged that way, so a route can follow a parallel
street instead of the path you walked. Including cycleways, railways and motorways would
mean downloading the network again with a different osmnx filter in `osm_graph.py`.

### Reviewing and correcting in ArcGIS Pro (or QGIS)

1. Run `uv run owntracks_ingest.py --debug`, then add `../data/processed/fog-debug.gpkg` to
   a map (Map → Add Data). Its layers have no timestamps:
   - `gps_paths`: fixes joined into paths
   - `routes`: gaps routed along the network, with `mode` (walk, cycle or transit)
   - `straight`: gaps joined with a straight line because routing failed
   - `rejected_gaps`: why routing failed for those (`reason`)
   - `explored`: the result
2. Make a layer to draw in. In the Catalog pane, right-click the project geodatabase →
   New → Feature Class. Pick **Polyline** for routes or **Polygon** for areas, and add a
   **Text** field called `edit`. Any coordinate system works.
3. Draw. Edit → Create, click along the route, double-click (or F2) to finish. Set `edit`
   in the Attributes pane:
   - `add`: clear fog along a line (buffered like a path) or over a whole area.
   - `no-fill`: an area where routed gaps are removed, for example a route that went over
     the wrong ridge. Real GPS inside it still counts.

   Then Edit → Save.
4. Export with the **Features To JSON** tool, ticking *Output to GeoJSON* and
   *Project to WGS_1984*, to a file in this folder named `fog_edits*.geojson`. Every file
   matching that name is read, so lines and areas can be kept separately, for example
   `fog_edits.geojson` and `fog_edits_areas.geojson`. Commit them: they hold geometry only.
5. Run `owntracks_ingest.py` again.

Without ArcGIS, [geojson.io](https://geojson.io) works too. Draw a feature, give it an
`edit` property, and save as GeoJSON. It's a public website, so whatever you draw is sent
to it.
