"""Turn a DEM into stacked elevation-band polygons for the papercut map.

Each feature is the area at or above one elevation threshold, so features nest
like cut sheets of paper. Properties: elev (m), t (0-1 within this DEM's range).

Usage:
  # Download Copernicus DEM GLO-30 tiles for a bbox (needs internet, no account)
  uv run dem_to_bands.py --bbox 12.8 47.6 13.3 47.95 --interval 60 \
      --out ../app/public/data/bands-salzburg.geojson

  # Or use a local GeoTIFF
  uv run dem_to_bands.py --dem my_dem.tif --interval 60 --out bands.geojson
"""
from __future__ import annotations

import argparse
import json
import math
from pathlib import Path

import numpy as np
import rasterio
from rasterio.features import shapes
from scipy.ndimage import gaussian_filter
from shapely import set_precision
from shapely.geometry import mapping, shape
from shapely.ops import unary_union

COPERNICUS_BASE = "https://copernicus-dem-30m.s3.amazonaws.com"


def tile_name(lat: int, lon: int) -> str:
    ns = "N" if lat >= 0 else "S"
    ew = "E" if lon >= 0 else "W"
    return f"Copernicus_DSM_COG_10_{ns}{abs(lat):02d}_00_{ew}{abs(lon):03d}_00_DEM"


def fetch_dem(bbox: tuple[float, float, float, float]):
    """Read the bbox from Copernicus GLO-30 cloud-optimised GeoTIFFs."""
    from rasterio.merge import merge

    minx, miny, maxx, maxy = bbox
    srcs = []
    for lat in range(math.floor(miny), math.floor(maxy) + 1):
        for lon in range(math.floor(minx), math.floor(maxx) + 1):
            name = tile_name(lat, lon)
            url = f"/vsicurl/{COPERNICUS_BASE}/{name}/{name}.tif"
            try:
                srcs.append(rasterio.open(url))
            except rasterio.errors.RasterioIOError:
                print(f"skip {name} (missing tile, probably open ocean)")
    if not srcs:
        raise SystemExit("No DEM tiles found for this bbox.")
    data, transform = merge(srcs, bounds=bbox)
    for s in srcs:
        s.close()
    return data[0].astype("float32"), transform


def read_local(path: str):
    with rasterio.open(path) as src:
        arr = src.read(1).astype("float32")
        if src.nodata is not None:
            arr[arr == src.nodata] = np.nan
        return arr, src.transform


def build_bands(dem, transform, interval, sigma, simplify, min_area):
    filled = np.where(np.isfinite(dem), dem, np.nanmin(dem))
    z = gaussian_filter(filled, sigma) if sigma > 0 else filled
    zmin, zmax = float(z.min()), float(z.max())
    span = max(zmax - zmin, 1.0)
    features = []
    for k in range(math.floor(zmin / interval), math.floor(zmax / interval) + 1):
        thr = k * interval
        mask = z >= thr
        if not mask.any():
            continue
        polys = [shape(g) for g, _ in shapes(mask.astype("uint8"), mask=mask, transform=transform)]
        geom = unary_union(polys).simplify(simplify, preserve_topology=True)
        parts = [p for p in getattr(geom, "geoms", [geom]) if p.area >= min_area]
        if not parts:
            continue
        geom = set_precision(unary_union(parts), 1e-5)
        features.append(
            {
                "type": "Feature",
                "properties": {
                    "elev": thr,
                    "t": round(min(max((thr - zmin) / span, 0), 1), 3),
                },
                "geometry": mapping(geom),
            }
        )
    return {"type": "FeatureCollection", "features": features}


def main():
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("--bbox", nargs=4, type=float, metavar=("MINLON", "MINLAT", "MAXLON", "MAXLAT"))
    p.add_argument("--dem", help="local GeoTIFF instead of downloading")
    p.add_argument("--interval", type=float, default=60, help="metres between bands")
    p.add_argument("--sigma", type=float, default=2.0, help="gaussian smoothing, in pixels")
    p.add_argument("--simplify", type=float, default=0.0003, help="degrees")
    p.add_argument("--out", required=True)
    a = p.parse_args()

    if a.dem:
        dem, transform = read_local(a.dem)
    elif a.bbox:
        dem, transform = fetch_dem(tuple(a.bbox))
    else:
        p.error("give --bbox or --dem")

    pixel = abs(transform.a)
    fc = build_bands(dem, transform, a.interval, a.sigma, a.simplify, min_area=(pixel * 4) ** 2)
    out = Path(a.out)
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(json.dumps(fc, separators=(",", ":")))
    print(f"{len(fc['features'])} bands -> {out} ({out.stat().st_size / 1024:.0f} kB)")


if __name__ == "__main__":
    main()
