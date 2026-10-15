# Pipeline

Offline data processing. Planned steps:

1. `dem_to_bands.py`: Copernicus DEM GLO-30 -> stepped elevation polygons (GeoJSON/PMTiles)
2. `owntracks_ingest.py`: OwnTracks .rec/JSON -> sanitised GeoJSON (policy TBD)
3. `build_tiles.sh`: tippecanoe / pmtiles packaging

Raw inputs go in `../data/raw/` (gitignored). Outputs go in `../data/processed/`.
