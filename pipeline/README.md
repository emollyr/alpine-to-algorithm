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
| `satellite-salzburg.pmtiles` | `uv run build_satellite.py` | Sentinel-2A L2A, 16 Oct 2026 (Earth Search STAC on AWS, no account); see below |
| `fog-salzburg.geojson` (gitignored, built in CI) | `uv run owntracks_ingest.py` | OwnTracks Recorder API, filtered by `privacy.yaml` |

Project-page charts (SVG, in `../app/src/assets/projects/`) come from
`uv run --group dev project_charts.py`: the seabird figures, re-drawn from the observer data in
`../data/raw/Tristan/3islandsdata.csv` and from `../data/raw/SkuaData/SkuaDietSumm.csv`, plus the toy HME explainer for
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

## Satellite view (`build_satellite.py`)

The fog-of-war map's Satellite switch shows a true-colour Sentinel-2 image under the fog.

- **Scene:** Sentinel-2A, 16 Oct 2026, 10:10 UTC, relative orbit 22, MGRS tiles 33TUN and
  33UUP. Chosen from the scene classification (SCL) inside the region: 0.8% and 1.8% cloud
  and shadow, none over the city or Untersberg. The Sentinel-2B pass that morning covers
  only part of the region, and 13 Oct is the clear fallback (`--date 2026-10-13`).
- **Source:** ESA's L2A product (baseline 05.13) as cloud-optimised GeoTIFFs on AWS, found
  through the Earth Search STAC. Only the region is read; the 10 m mosaic is cached in
  `../data/raw/sentinel2/` (`--refresh` downloads again, about 3 min).
- **Colour:** B04/B03/B02 to surface reflectance, DN × 0.0001. ESA's L2A has a +1000
  DN offset since baseline 04.00, but Earth Search has already removed it from the pixels
  (`earthsearch:boa_offset_applied`), even though `raster:bands` still lists −0.1, so it is
  not subtracted again. The cache keeps raw DNs, tagged with the scale and offset used.
  Then one fixed stretch for every pixel: reflectance 0 to
  `--max-reflectance` (0.25), gamma `--gamma` (1.4) and saturation `--saturation` (1.15).
  No per-tile percentiles, so tiles and scenes match.
- **Tiles:** 512 px Web Mercator, z8 to `--max-zoom` (13, about 6 m per pixel), WebP at
  `--quality` (75). MapLibre overzooms beyond z13.

`--preview out.png` also writes a small PNG of the region to check the colours.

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
7. If `viewshed` is on, add what I could see from where I walked (below).

All the numbers are in `privacy.yaml`.

### What I could see (`viewshed.py`)

A summit shows far more than a street, so ground in sight of my walks gets a lighter fog.
This is a cumulative route viewshed, the "seen area" analysis of landscape planning (US
Forest Service Scenery Management System), with fuzzy distance zones (Fisher 1994;
Ogburn 2006).

1. **Terrain**, built once into `data/raw/terrain/salzburg-utm30.npz` (`uv run viewshed.py`,
   about 100 MB of downloads, 1.5 min) on a 30 m UTM grid:
   - Copernicus GLO-30. It is a *surface* model: it includes treetops and some buildings.
   - OpenStreetMap buildings (Protomaps `buildings` layer, z13, from the extract that
     `build_water.py` makes, else over HTTP) are burned in as blockers at their height
     (12 m if untagged).
   - ESA WorldCover 10 m (2021). Where a cell has trees or buildings, the eye is put at
     ground level: a morphological opening of the surface model (60 m window), lowered
     at most 30 m. Elsewhere (meadows, rock, summits) the surface itself is the ground.
2. **Viewpoints:** walking fixes (no `automotive`/`cycling` motion, within 8 km/h) plus a
   point every 150 m between walked fixes. Not routed gaps or transport. Dropped:
   - points deep in forest (only tree cover within 30 m), where you see trees;
   - habitual places: stays of 90 min or more at the same spot on 2 or more days (home,
     work). A long summit lunch, once, still counts;
   - repeats in the same 30 m cell.
3. **Line of sight** from 1.7 m above the ground: rays every 1/667 rad out to 20 km
   (haze), a cell is seen if its ground rises above everything nearer on the ray (R2
   algorithm, Franklin & Ray 1994). Distant ground drops for the Earth's curvature less
   refraction (k = 0.13). About 90 ms per viewpoint (cost grows with the square of the distance).
4. **Zones** by the nearest distance a cell was seen from: foreground up to 800 m,
   middleground to 6.5 km, background to 20 km (the Forest Service's ½ and 4 miles).
   Patches and holes under 0.1 km² are removed (sieve), then the zones are polygonised,
   smoothed and the explored area cut out. On the page they are fog at 0.35, 0.5 and
   0.65 opacity (unseen fog is 0.95).

Limits: a 30 m model blurs narrow streets and gorges; buildings in OSM at z13 are merged
into blocks; vegetation outside forest (hedges, single trees) doesn't block; weather is
ignored. The `--debug` GeoPackage has `observers` and `seen` layers to check it.

**On the date slider** each cell keeps, per zone, the first day it was seen within that
distance (patches under the minimum mapping unit merged into their neighbours, as
above). So a place goes fog → background → middleground → foreground as closer views
come, and is cleared on the day it's explored. The file holds the map through time as
`kind=tl` pieces, each with a `state` and the dates it holds it (`from`, `to`), so on any
day every place is in exactly one piece. They go in their own file,
`fog-<region>-timeline.geojson`, which the page fetches in the background once the map has drawn, and
switches on and off by MapLibre feature state (a filter change would re-tile the whole
source on every step, which was very laggy). The explored area goes on the same 30 m grid
(by the day each part was first explored), and the pieces are built from the finest
partition (cells with the same three first-seen dates and explored date), simplified
together as one coverage (`shapely.coverage_simplify`, `slider_simplify_m`). So pieces
that meet on a given day share their edges and the fill has no seams. (Cutting the smooth
explored outlines out of grid pieces instead left slivers a few metres wide, which
MapLibre failed to fill when zoomed out.) On the slider, explored edges therefore follow
the grid, smoothed; today's map keeps the exact outline. Coordinates are rounded point by
point and repaired only where invalid, so shared edges stay identical.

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
   - `observers` and `seen`: viewpoints and the seen zones (see above)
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
