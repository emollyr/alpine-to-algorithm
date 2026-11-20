"""Coarse land + sea-depth bands for the whole world, shown while the camera
flies between chapters (the regional bands take over when zoomed in).

Source: NOAA ETOPO 2022, 60 arc-second surface elevation (public domain). Download once:
  curl -L -o ../data/raw/etopo/ETOPO_2022_v1_60s_N90W180_surface.tif \
    https://www.ngdc.noaa.gov/mgg/global/relief/ETOPO2022/data/60s/60s_surface_elev_gtif/ETOPO_2022_v1_60s_N90W180_surface.tif

Usage:
  uv run world_bands.py
"""

from __future__ import annotations

import _env  # noqa: F401  (must precede rasterio)

# isort: split
import argparse
from pathlib import Path

import rasterio
from rasterio.enums import Resampling
from rasterio.transform import from_bounds
from rasterio.windows import from_bounds as window_from_bounds

from dem_to_bands import APP_DATA, HERE, build_bands, write_fc

DEFAULT_SRC = HERE.parent / "data" / "raw" / "etopo" / "ETOPO_2022_v1_60s_N90W180_surface.tif"
# Whole world: the intercontinental leg zooms out far enough to see most of it
WORLD_EXTENT = (-180.0, -80.0, 180.0, 84.0)
LEVELS = [-5000, -3000, -1000, -200, 0, 150, 400, 800, 1500, 2500, 3500]


def main():
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("--src", default=str(DEFAULT_SRC))
    p.add_argument("--bbox", nargs=4, type=float, default=list(WORLD_EXTENT))
    p.add_argument("--res", type=float, default=0.1, help="degrees per pixel after resampling")
    p.add_argument("--simplify", type=float, default=0.04, help="degrees")
    p.add_argument("--out", default=str(APP_DATA / "world-bands.geojson"))
    a = p.parse_args()

    minx, miny, maxx, maxy = a.bbox
    w = round((maxx - minx) / a.res)
    h = round((maxy - miny) / a.res)
    with rasterio.open(a.src) as src:
        win = window_from_bounds(minx, miny, maxx, maxy, src.transform)
        dem = src.read(1, window=win, out_shape=(h, w), resampling=Resampling.average).astype("float32")
    transform = from_bounds(minx, miny, maxx, maxy, w, h)
    print(f"ETOPO {w}x{h} at {a.res} deg, {dem.min():.0f} to {dem.max():.0f} m")

    fc = build_bands(dem, transform, LEVELS, sigma=1.0, simplify=a.simplify, min_area=(a.res * 3) ** 2)
    write_fc(fc, Path(a.out))


if __name__ == "__main__":
    main()
