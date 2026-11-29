# 0003: Basemap data and the pinned "film" scroll

Status: accepted

## Data

All map data is pre-built by `pipeline/` and served as static files from `app/public/data/`.

- **Regional terrain:** Copernicus DEM GLO-30, cut into nested elevation bands per region
  (`pipeline/regions.json`). Every region uses the same source, so they look consistent.
- **World terrain for the flights:** NOAA ETOPO 2022 (60″, land + bathymetry), banded at fixed
  levels. Regional bands fade in over it between zoom 6 and 7.5.
- **Water:** OpenStreetMap water (sea, lakes, rivers, streams) from the Protomaps daily planet
  build, extracted to the regions and filtered to the `water` layer → `water.pmtiles`, read
  with HTTP range requests through the `pmtiles` protocol. Natural Earth rivers and lakes
  cover the zoomed-out flight.
- **Footpaths** (fog-of-war map only): the `roads` layer's paths, tracks, steps and
  cycleways for Salzburg, cut from the same Protomaps extract into `paths.pmtiles`
  (`pipeline/build_paths.py`). They are drawn under the fog, so trails show clearly where
  explored and faintly elsewhere.
- **Satellite view** (fog-of-war map only, behind a Map / Satellite switch): Sentinel-2A
  L2A true colour (B4/B3/B2, 10 m) from 16 Oct 2026, cloud-free over the region, as WebP
  raster tiles in `satellite-salzburg.pmtiles` (`pipeline/build_satellite.py`). Read from
  the AWS open-data copy (Earth Search STAC), not the Copernicus Data Space: it is the
  same ESA product and processing baseline, but stored as cloud-optimised GeoTIFFs, so
  only the region is downloaded and no account or keys are needed, as for the DEM. One
  date, one satellite, one UTM zone and one fixed stretch, so the mosaic has no seams.
- **Colour** is by absolute elevation (`LAND_RAMP` / `SEA_RAMP` in `app/src/map/layers.ts`),
  so the world and regional layers match where they meet.
- Band edges come from marching squares (contourpy), not pixel boundaries.

Credits (shown in the map's ⓘ control): Copernicus DEM (DLR / Airbus, provided under
COPERNICUS by the EU and ESA), "Contains modified Copernicus Sentinel data 2026", NOAA NCEI
ETOPO 2022, © OpenStreetMap contributors (ODbL), Natural Earth.

## Scroll

The map is pinned full-screen; the page is a tall invisible track the reader scrubs through.
Each chapter has a dwell span (camera rests, card shown); between spans the camera flies
(`cameraAt`). Leg scroll length grows with the log of distance (`legLengths`). Cards sit in a
fixed layer and fade with distance from their stop (`cardOpacity`). The camera never zooms in
so far that the leg's start or destination leaves the view.
