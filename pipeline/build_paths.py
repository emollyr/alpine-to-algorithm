"""Footpaths and trails for the fog-of-war map, from OpenStreetMap.

Reuses the Protomaps extract that build_water.py downloads
(data/processed/protomaps-extract.pmtiles) and keeps only the `roads` layer's
paths (footways, paths, tracks, steps, cycleways, pedestrian streets, bridleways)
in the regions below, at zoom 12-13. MapLibre overzooms the z13 tiles when the map
is zoomed in further. Writes app/public/data/paths.pmtiles.

Data: (c) OpenStreetMap contributors (ODbL).

Usage:
  uv run build_paths.py     # needs the extract: run build_water.py first if it's missing
"""

from __future__ import annotations

import math

from build_water import PROCESSED, filter_tiles
from dem_to_bands import APP_DATA, load_regions

REGIONS = ("salzburg",)  # only the fog-of-war map shows paths
KINDS = {"path", "track", "footway", "steps", "cycleway", "pedestrian", "bridleway"}
MIN_ZOOM = 12


def lonlat_bbox_tiles(bbox, z: int) -> tuple[int, int, int, int]:
    """Tile x/y range covering a lon/lat bbox at zoom z (XYZ, y down)."""

    def tile(lon, lat):
        n = 2**z
        x = int((lon + 180) / 360 * n)
        y = int((1 - math.asinh(math.tan(math.radians(lat))) / math.pi) / 2 * n)
        return x, y

    min_lon, min_lat, max_lon, max_lat = bbox
    x0, y1 = tile(min_lon, min_lat)
    x1, y0 = tile(max_lon, max_lat)
    return x0, y0, x1, y1


def main():
    src = PROCESSED / "protomaps-extract.pmtiles"
    if not src.exists():
        raise SystemExit(f"{src} not found: run `uv run build_water.py` first")
    regions = load_regions()
    boxes = [regions[r]["bbox"] for r in REGIONS]

    def keep(feature) -> bool:
        p = feature["properties"]
        return (
            p.get("kind") == "path"
            and p.get("kind_detail") in KINDS
            and feature["geometry"]["type"].endswith("LineString")
        )

    def in_regions(z: int, x: int, y: int) -> bool:
        for bbox in boxes:
            x0, y0, x1, y1 = lonlat_bbox_tiles(bbox, z)
            if x0 <= x <= x1 and y0 <= y <= y1:
                return True
        return False

    filter_tiles(
        src,
        APP_DATA / "paths.pmtiles",
        layer="roads",
        keep=keep,
        props=("kind_detail",),
        min_zoom=MIN_ZOOM,
        tile_filter=in_regions,
        out_layer="paths",
    )


if __name__ == "__main__":
    main()
