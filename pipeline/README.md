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
last extract in `../data/processed/`.

## Checking by eye

```bash
uv run --group dev preview_bands.py ../app/public/data/bands-salzburg.geojson out.png
uv run --group dev preview_bands.py ../app/public/data/bands-salzburg.geojson out.png --bbox 13.0 47.75 13.1 47.85
```

## Testing offline

`uv run synthetic_dem.py --out fake.tif` makes a fake mountain DEM;
`uv run dem_to_bands.py --dem fake.tif --out bands.geojson` turns it into bands.

## OwnTracks (fog-of-war map)

`owntracks_ingest.py` reads location history through `owntracks_client.py` and writes only
the explored area and its fog (rules: `privacy.yaml`, decision: `docs/adr/0002-gps-publication.md`).
It needs `OWNTRACKS_*` settings in the environment or `../.env` (copy `../.env.example`);
without them it writes an all-fog placeholder. Finished months are cached in
`../data/raw/owntracks/`; `--refresh` fetches them again.

Gaps between fixes are routed along OpenStreetMap (`osm_graph.py`). The first run
downloads the region's `foot` network (paths, trails and roads) from Overpass into
`../data/raw/osm/`, which takes several minutes. `uv run osm_graph.py --refresh` downloads
them again. Plausibility limits are in `privacy.yaml` under `gap_fill`.

```bash
uv run owntracks_ingest.py
uv run --group dev owntracks_ingest.py --preview out.png
uv run owntracks_ingest.py --debug     # review layers -> ../data/processed/fog-debug.gpkg
uv run --group dev pytest
```

**Reviewing and correcting in ArcGIS Pro (or QGIS):**
1. Run with `--debug` and add `fog-debug.gpkg` to a map. It has these layers:
   - `gps_paths`
   - `routes` (with `mode`: walk, cycle or transit)
   - `rejected_gaps` (with `reason`)
   - `explored`
2. Draw corrections in a line or polygon layer with a text field `edit`:
   - `add`: clear fog along a line (buffered like a path) or over an area.
   - `no-fill`: remove routed gaps inside the area. Real GPS there still counts.
3. Export it with **Features To JSON**, ticking *Output to GeoJSON* and *Project to WGS_1984*,
   and save it over `fog_edits.geojson`. The file is committed; it holds geometry only.
