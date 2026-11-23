"""Turn a DEM into stacked elevation-band polygons for the papercut map.

Each feature is the area at or above one elevation threshold, so features nest
like cut sheets of paper. Edges come from marching squares (sub-pixel), so they
are smooth rather than following pixel boundaries.
Properties: elev (m), t (0-1 within this DEM's range), kind ("land"|"sea").

Each band's outline is also written as a line feature (property edge: true),
minus the stretch along the DEM's cut edge, so the map can draw the papercut
edge and shadow without a dark border round the whole region.

Usage:
  # A region from regions.json, Copernicus DEM GLO-30 (needs internet, no account)
  uv run dem_to_bands.py --region salzburg

  # Any bbox
  uv run dem_to_bands.py --bbox 12.8 47.6 13.3 47.95 --out bands.geojson

  # Or a local GeoTIFF
  uv run dem_to_bands.py --dem my_dem.tif --interval 60 --out bands.geojson

  # Rebuild only the edge lines of an existing region file (no download)
  uv run dem_to_bands.py --region salzburg --refresh-edges
"""

from __future__ import annotations

import _env  # noqa: F401  (must precede rasterio)

# isort: split
import argparse
import json
import math
from pathlib import Path

import contourpy
import numpy as np
import rasterio
from scipy.ndimage import gaussian_filter
from shapely import set_precision
from shapely.geometry import MultiPolygon, Polygon, box, mapping, shape
from shapely.ops import unary_union

HERE = Path(__file__).parent
APP_DATA = HERE.parent / "app" / "public" / "data"
COPERNICUS_BASE = "https://copernicus-dem-30m.s3.amazonaws.com"
DEFAULT_INTERVAL = 50.0  # metres between bands
DEFAULT_SIGMA = 2.0  # gaussian smoothing, pixels
DEFAULT_SIMPLIFY = 0.0002  # degrees (~20 m)
# Outline within this distance of the DEM's cut edge is dropped (degrees; ~3 GLO-30
# pixels, enough to cover the half-pixel inset of the contours plus simplification)
EDGE_PAD = 0.001


def load_regions() -> dict[str, dict]:
    regions = json.loads((HERE / "regions.json").read_text())
    return {k: v for k, v in regions.items() if not k.startswith("_")}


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
    data, transform = merge(srcs, bounds=bbox, nodata=np.nan, dtype="float32")
    for s in srcs:
        s.close()
    return data[0].astype("float32"), transform


def read_local(path: str):
    with rasterio.open(path) as src:
        arr = src.read(1).astype("float32")
        if src.nodata is not None and not np.isnan(src.nodata):
            arr[arr == src.nodata] = np.nan
        return arr, src.transform


def _rings_to_polygons(points_list, offsets_list, transform) -> list[Polygon]:
    """contourpy OuterOffset output (pixel col/row) -> shapely polygons (lon/lat)."""
    a, b, c, d, e, f = transform.a, transform.b, transform.c, transform.d, transform.e, transform.f
    polys = []
    for pts, offs in zip(points_list, offsets_list, strict=True):
        # contourpy x/y are column/row indices of pixel centres
        col, row = pts[:, 0] + 0.5, pts[:, 1] + 0.5
        lon = a * col + b * row + c
        lat = d * col + e * row + f
        xy = np.column_stack([lon, lat])
        outer, *holes = [xy[offs[i] : offs[i + 1]] for i in range(len(offs) - 1)]
        if len(outer) < 4:  # degenerate outline; its holes must not become outlines
            continue
        polys.append(Polygon(outer, [h for h in holes if len(h) >= 4]))
    return polys


def valid_mask(dem, min_elev=None):
    """Pixels that belong to some band: finite, and >= min_elev if given
    (e.g. sea at 0 m in Copernicus becomes no-data)."""
    valid = np.isfinite(dem)
    if min_elev is not None:
        valid &= dem >= min_elev
    return valid


def build_bands(
    dem, transform, levels, sigma=DEFAULT_SIGMA, simplify=DEFAULT_SIMPLIFY, min_area=0.0, min_elev=None
):
    """Nested 'area >= level' polygons for each level, smooth-edged."""
    valid = valid_mask(dem, min_elev)
    if not valid.any():
        raise SystemExit("DEM has no valid pixels.")
    zmin, zmax = float(dem[valid].min()), float(dem[valid].max())
    levels = sorted(lv for lv in levels if lv <= zmax)
    # No-data sits just below the lowest band, so edges there still interpolate smoothly
    floor = min(levels[0], zmin) - 1.0
    z = np.where(valid, dem, floor)
    if sigma > 0:
        z = gaussian_filter(z, sigma)
    z[~valid] = floor  # keep no-data out of every band after smoothing too
    span = max(zmax - zmin, 1.0)
    precision = max(simplify / 10, 1e-6)

    gen = contourpy.contour_generator(z=z, fill_type=contourpy.FillType.OuterOffset)
    top = max(float(z.max()), levels[-1]) + 1.0  # smoothing can lower peaks below the top level
    features = []
    for thr in levels:
        points, offsets = gen.filled(thr, top)
        polys = _rings_to_polygons(points, offsets, transform)
        if not polys:
            continue
        geom = unary_union([p.buffer(0) for p in polys]).simplify(simplify, preserve_topology=True)
        parts = [p for p in getattr(geom, "geoms", [geom]) if isinstance(p, Polygon) and p.area >= min_area]
        if not parts:
            continue
        geom = set_precision(MultiPolygon(parts) if len(parts) > 1 else parts[0], precision)
        if geom.is_empty:
            continue
        features.append(
            {
                "type": "Feature",
                "properties": {
                    "elev": thr,
                    "t": round(min(max((thr - zmin) / span, 0), 1), 3),
                    "kind": "sea" if thr < 0 else "land",
                },
                "geometry": mapping(geom),
            }
        )
    return {"type": "FeatureCollection", "features": features}


def with_edges(fc, bounds, pad, precision=1e-6):
    """Add each band's outline as a line feature (edge: true), minus the part that
    runs along the DEM's cut edge (`bounds` grown by `pad`). Old edge lines in `fc`
    are replaced, so this can be rerun on an existing file."""
    cut = box(*bounds).exterior.buffer(pad)
    bands = [f for f in fc["features"] if not f["properties"].get("edge")]
    edges = []
    for f in bands:
        line = set_precision(shape(f["geometry"]).boundary.difference(cut), precision)
        if line.is_empty:
            continue
        edges.append({"type": "Feature", "properties": {**f["properties"], "edge": True}, "geometry": mapping(line)})
    return {"type": "FeatureCollection", "features": bands + edges}


def grid_bounds(transform, shape_):
    """lon/lat extent of the DEM grid (outer pixel edges)."""
    rows, cols = shape_
    xs = (transform.c, transform.c + transform.a * cols)
    ys = (transform.f, transform.f + transform.e * rows)
    return min(xs), min(ys), max(xs), max(ys)


def interval_levels(dem, interval, min_elev=None):
    """Every multiple of `interval` within the valid elevation range."""
    vals = dem[valid_mask(dem, min_elev)]
    lo, hi = float(vals.min()), float(vals.max())
    return [k * interval for k in range(math.floor(lo / interval), math.floor(hi / interval) + 1)]


def write_fc(fc, out: Path):
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(json.dumps(fc, separators=(",", ":")))
    n_edges = sum(1 for f in fc["features"] if f["properties"].get("edge"))
    print(f"{len(fc['features']) - n_edges} bands + {n_edges} edge lines -> {out} ({out.stat().st_size / 1024:.0f} kB)")


def main():
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    src = p.add_mutually_exclusive_group(required=True)
    src.add_argument("--region", help="name from regions.json (Copernicus download)")
    src.add_argument("--bbox", nargs=4, type=float, metavar=("MINLON", "MINLAT", "MAXLON", "MAXLAT"))
    src.add_argument("--dem", help="local GeoTIFF instead of downloading")
    p.add_argument(
        "--interval",
        type=float,
        help=f"metres between bands (default: the region's, else {DEFAULT_INTERVAL})",
    )
    p.add_argument("--levels", type=float, nargs="+", help="explicit band thresholds (overrides --interval)")
    p.add_argument(
        "--min-elev",
        type=float,
        default=0.5,
        help="pixels below this are no-data (Copernicus sea is 0 m); pass a large negative to keep all",
    )
    p.add_argument(
        "--sigma",
        type=float,
        help=f"gaussian smoothing, in pixels (default: the region's, else {DEFAULT_SIGMA})",
    )
    p.add_argument("--simplify", type=float, default=DEFAULT_SIMPLIFY, help="degrees")
    p.add_argument("--out", help="default for --region: app/public/data/bands-<region>.geojson")
    p.add_argument(
        "--refresh-edges",
        action="store_true",
        help="with --region: rebuild only the edge lines of the existing file (no download)",
    )
    a = p.parse_args()

    region: dict = {}
    if a.region:
        regions = load_regions()
        if a.region not in regions:
            p.error(f"unknown region; choose from {', '.join(regions)}")
        region = regions[a.region]
        if a.refresh_edges:
            out = Path(a.out) if a.out else APP_DATA / f"bands-{a.region}.geojson"
            fc = json.loads(out.read_text())
            write_fc(with_edges(fc, tuple(region["bbox"]), EDGE_PAD, max(a.simplify / 10, 1e-6)), out)
            return
        dem, transform = fetch_dem(tuple(region["bbox"]))
        out = Path(a.out) if a.out else APP_DATA / f"bands-{a.region}.geojson"
    else:
        if not a.out:
            p.error("--out is required with --bbox/--dem")
        dem, transform = fetch_dem(tuple(a.bbox)) if a.bbox else read_local(a.dem)
        out = Path(a.out)
    # CLI flag > region setting > default
    interval = a.interval or region.get("interval", DEFAULT_INTERVAL)
    sigma = a.sigma if a.sigma is not None else region.get("sigma", DEFAULT_SIGMA)

    levels = a.levels or interval_levels(dem, interval, a.min_elev)
    pixel = abs(transform.a)
    fc = build_bands(
        dem, transform, levels, sigma, a.simplify, min_area=(pixel * 4) ** 2, min_elev=a.min_elev
    )
    fc = with_edges(fc, grid_bounds(transform, dem.shape), EDGE_PAD, max(a.simplify / 10, 1e-6))
    write_fc(fc, out)


if __name__ == "__main__":
    main()
