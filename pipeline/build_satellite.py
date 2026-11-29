"""True-colour Sentinel-2 image of Salzburg, for the fog-of-war map's satellite view.

1. Find the Sentinel-2 L2A scenes for one date and one satellite over the region in
   the Earth Search STAC (the AWS open-data copy of ESA's product: same processing
   baseline, stored as cloud-optimised GeoTIFFs, so only the region is downloaded and
   no account is needed).
2. Read bands B04/B03/B02 (10 m) and the scene classification (SCL, 20 m) inside the
   region from each MGRS tile and mosaic them (all one datatake, so no seams).
3. Turn digital numbers into surface reflectance with the scale and offset in the
   STAC metadata, then one fixed stretch for every pixel: clip at --max-reflectance,
   gamma, a little more saturation. Prints the cloud, shadow and snow cover in the
   region from SCL.
4. Cut 512 px Web Mercator tiles (z8 to --max-zoom; MapLibre overzooms beyond), as
   WebP, into app/public/data/satellite-<region>.pmtiles.

The band mosaic is cached in data/raw/sentinel2/; --refresh reads it again.

Data: Contains modified Copernicus Sentinel data 2026, processed by ESA.

Usage:
  uv run build_satellite.py                                   # 16 Oct 2026, Sentinel-2A
  uv run build_satellite.py --preview out.png                 # also a small PNG to check by eye
  uv run build_satellite.py --date 2026-10-13 --max-reflectance 0.22
"""

from __future__ import annotations

import argparse
import io
import json
import math
import urllib.parse
import urllib.request
from pathlib import Path

import numpy as np
import rasterio
from PIL import Image
from pmtiles.tile import Compression, TileType, zxy_to_tileid
from pmtiles.writer import Writer
from rasterio.merge import merge
from rasterio.transform import from_bounds as transform_from_bounds
from rasterio.warp import Resampling, reproject, transform_bounds
from rasterio.windows import Window, from_bounds

import _env  # noqa: F401  (before rasterio)
from build_paths import lonlat_bbox_tiles
from build_water import PROCESSED, RAW
from dem_to_bands import APP_DATA, load_regions

STAC = "https://earth-search.aws.element84.com/v1/search"
BANDS = ("red", "green", "blue")  # B04, B03, B02
TILE = 512
MIN_ZOOM = 8
# SCL classes: 3 cloud shadow, 8/9 cloud (medium/high probability), 10 thin cirrus, 11 snow
SCL_CLOUD = (3, 8, 9, 10)
SCL_SNOW = 11
ATTRIBUTION = "Contains modified Copernicus Sentinel data 2026, processed by ESA"
GDAL_ENV = {"GDAL_DISABLE_READDIR_ON_OPEN": "EMPTY_DIR", "GDAL_HTTP_MAX_RETRY": "4"}


def find_scenes(bbox, date: str, platform: str) -> list[dict]:
    """The newest version of each MGRS tile from one satellite on one day, in the UTM
    zone of the region's centre. Tiles overlap by ~10 km, so neighbouring-zone tiles
    that only touch the edge aren't needed, and one zone mosaics without reprojecting."""
    zone = int((bbox[0] + bbox[2]) / 2 + 180) // 6 + 1
    query = urllib.parse.urlencode(
        {
            "collections": "sentinel-2-l2a",
            "bbox": ",".join(map(str, bbox)),
            "datetime": f"{date}T00:00:00Z/{date}T23:59:59Z",
            "limit": 100,
        }
    )
    with urllib.request.urlopen(f"{STAC}?{query}", timeout=60) as r:
        items = json.load(r)["features"]
    newest: dict[str, dict] = {}
    for it in items:
        p = it["properties"]
        if p["platform"] != platform or p["mgrs:utm_zone"] != zone:
            continue
        tile = f"{p['mgrs:utm_zone']}{p['mgrs:latitude_band']}{p['mgrs:grid_square']}"
        # ids end in _<n>_L2A; a higher n is a reprocessed version of the same scene
        if tile not in newest or it["id"] > newest[tile]["id"]:
            newest[tile] = it
    if not newest:
        raise SystemExit(f"No {platform} scenes over {bbox} on {date}")
    return [newest[t] for t in sorted(newest)]


def read_window(href: str, bbox) -> tuple[np.ndarray, rasterio.Affine, rasterio.crs.CRS] | None:
    """The part of a COG inside a lon/lat bbox (all bands), or None if it misses."""
    with rasterio.open(href) as src:
        b = transform_bounds("EPSG:4326", src.crs, *bbox)
        win = from_bounds(*b, src.transform).round_offsets().round_lengths()
        win = win.intersection(Window(0, 0, src.width, src.height))
        if win.width < 1 or win.height < 1:
            return None
        return src.read(window=win), src.window_transform(win), src.crs


def dn_to_reflectance(item: dict) -> tuple[float, float]:
    """(scale, offset) turning this item's digital numbers into surface reflectance.

    Since processing baseline 04.00 ESA's L2A DNs carry a +1000 offset
    (BOA_ADD_OFFSET). Earth Search removes it from the pixels already when
    `earthsearch:boa_offset_applied` is true, but still lists offset -0.1 in
    raster:bands, so applying that again would subtract it twice."""
    rb = item["assets"]["red"]["raster:bands"][0]
    scale = rb.get("scale", 1e-4)
    offset = 0.0 if item["properties"].get("earthsearch:boa_offset_applied") else rb.get("offset", 0.0)
    return scale, offset


def mosaic_scenes(scenes: list[dict], bbox, out: Path) -> None:
    """Mosaic the region's red/green/blue digital numbers and SCL (resampled to 10 m)
    from every scene into one 4-band uint16 GeoTIFF, tagged with the DN-to-reflectance
    scale and offset."""
    conversions = {dn_to_reflectance(it) for it in scenes}
    if len(conversions) > 1:
        raise SystemExit(f"Scenes need different DN conversions {conversions}; mosaic them separately")
    (
        scale,
        offset,
    ) = conversions.pop()
    parts = []
    for it in scenes:
        print(f"  reading {it['id']} (cloud {it['properties']['eo:cloud_cover']:.1f}% of the tile)")
        bands = []
        for name in BANDS:
            got = read_window(it["assets"][name]["href"], bbox)
            if got is None:
                break
            arr, transform, crs = got
            bands.append(arr[0])
        else:
            scl, scl_t, _ = read_window(it["assets"]["scl"]["href"], bbox)
            scl10 = np.zeros(bands[0].shape, np.uint16)
            reproject(
                scl[0],
                scl10,
                src_transform=scl_t,
                src_crs=crs,
                dst_transform=transform,
                dst_crs=crs,
                resampling=Resampling.nearest,
            )
            mem = rasterio.io.MemoryFile()
            with mem.open(
                driver="GTiff",
                count=4,
                dtype="uint16",
                nodata=0,
                crs=crs,
                transform=transform,
                width=bands[0].shape[1],
                height=bands[0].shape[0],
            ) as dst:
                dst.write(np.stack([*bands, scl10]))
            parts.append(mem)
    if not parts:
        raise SystemExit("None of the scenes overlap the region")
    datasets = [p.open() for p in parts]
    if len({d.crs.to_epsg() for d in datasets}) > 1:
        raise SystemExit("Scenes are in different UTM zones; reproject before mosaicking")
    data, transform = merge(datasets, nodata=0)
    out.parent.mkdir(parents=True, exist_ok=True)
    with rasterio.open(
        out,
        "w",
        driver="GTiff",
        count=4,
        dtype="uint16",
        nodata=0,
        crs=datasets[0].crs,
        transform=transform,
        width=data.shape[2],
        height=data.shape[1],
        compress="deflate",
        tiled=True,
    ) as dst:
        dst.write(data)
        dst.update_tags(dn_scale=scale, dn_offset=offset, scenes=",".join(s["id"] for s in scenes))
    print(f"  mosaic {data.shape[2]} x {data.shape[1]} px -> {out}")


def stretch(
    dn: np.ndarray, scale: float, offset: float, max_refl: float, gamma: float, saturation: float
) -> np.ndarray:
    """Digital numbers (3, h, w) -> RGB uint8, the same curve for every pixel.
    DN 0 (no data) stays 0."""
    valid = dn[0] > 0
    refl = dn.astype(np.float32) * scale + offset
    x = np.clip(refl / max_refl, 0, 1) ** (1 / gamma)
    grey = x.mean(axis=0, keepdims=True)
    x = np.clip(grey + (x - grey) * saturation, 0, 1)
    rgb = np.round(x * 254 + 1).astype(np.uint8)  # 1..255, so 0 is only no data
    rgb[:, ~valid] = 0
    return rgb


def report_scl(scl: np.ndarray) -> None:
    valid = scl[scl > 0]
    cloud = np.isin(valid, SCL_CLOUD).mean() * 100
    snow = (valid == SCL_SNOW).mean() * 100
    print(f"  in the region: cloud and shadow {cloud:.1f}%, snow {snow:.1f}%")


def tile_bounds_3857(z: int, x: int, y: int) -> tuple[float, float, float, float]:
    half = 20037508.342789244
    size = 2 * half / 2**z
    return -half + x * size, half - (y + 1) * size, -half + (x + 1) * size, half - y * size


def encode_zoom(rgb, src_t, src_crs, bbox, z: int, quality: int) -> dict[int, bytes]:
    """All of one zoom level's tiles as WebP, by tile id: one warp of the whole region
    onto the zoom's tile grid, then cut into 512 px tiles."""
    x0, y0, x1, y1 = lonlat_bbox_tiles(bbox, z)
    nx, ny = x1 - x0 + 1, y1 - y0 + 1
    left, _, _, top = tile_bounds_3857(z, x0, y0)
    _, bottom, right, _ = tile_bounds_3857(z, x1, y1)
    dst_t = transform_from_bounds(left, bottom, right, top, nx * TILE, ny * TILE)
    canvas = np.zeros((3, ny * TILE, nx * TILE), np.uint8)
    for b in range(3):
        reproject(
            rgb[b],
            canvas[b],
            src_transform=src_t,
            src_crs=src_crs,
            src_nodata=0,
            dst_transform=dst_t,
            dst_crs="EPSG:3857",
            dst_nodata=0,
            # average when shrinking (smooth, no aliasing), bilinear near full resolution
            resampling=Resampling.bilinear if z >= 12 else Resampling.average,
        )
    tiles = {}
    for i in range(nx):
        for j in range(ny):
            t = canvas[:, j * TILE : (j + 1) * TILE, i * TILE : (i + 1) * TILE]
            alpha = t.max(axis=0) > 0
            if not alpha.any():
                continue
            if alpha.all():
                img = Image.fromarray(np.moveaxis(t, 0, -1))
            else:  # region edge: transparent outside the image
                img = Image.fromarray(np.moveaxis(np.vstack([t, alpha[None] * np.uint8(255)]), 0, -1))
            buf = io.BytesIO()
            img.save(buf, "WEBP", quality=quality, method=4)
            tiles[zxy_to_tileid(z, x0 + i, y0 + j)] = buf.getvalue()
    print(f"  z{z}: {len(tiles)} tiles")
    return tiles


def write_tiles(rgb_path: Path, bbox, out: Path, max_zoom: int, quality: int) -> None:
    with rasterio.open(rgb_path) as src:
        rgb = src.read()
        src_t, src_crs = src.transform, src.crs
    tiles: dict[int, bytes] = {}
    for z in range(MIN_ZOOM, max_zoom + 1):
        tiles |= encode_zoom(rgb, src_t, src_crs, bbox, z, quality)
    n = len(tiles)
    with open(out, "wb") as f:
        writer = Writer(f)
        for tile_id in sorted(tiles):
            writer.write_tile(tile_id, tiles[tile_id])
        e7 = lambda v: round(v * 1e7)  # noqa: E731
        writer.finalize(
            {
                "tile_type": TileType.WEBP,
                "tile_compression": Compression.NONE,
                "min_zoom": MIN_ZOOM,
                "max_zoom": max_zoom,
                "min_lon_e7": e7(bbox[0]),
                "min_lat_e7": e7(bbox[1]),
                "max_lon_e7": e7(bbox[2]),
                "max_lat_e7": e7(bbox[3]),
                "center_zoom": MIN_ZOOM + 3,
                "center_lon_e7": e7((bbox[0] + bbox[2]) / 2),
                "center_lat_e7": e7((bbox[1] + bbox[3]) / 2),
            },
            {"name": out.stem, "attribution": ATTRIBUTION, "tileSize": TILE},
        )
    print(f"{out.name}: {n} tiles, {out.stat().st_size / 1e6:.1f} MB")


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--region", default="salzburg")
    ap.add_argument("--date", default="2026-10-16")
    ap.add_argument("--platform", default="sentinel-2a")
    ap.add_argument(
        "--max-reflectance", type=float, default=0.25, help="surface reflectance shown as full brightness"
    )
    ap.add_argument("--gamma", type=float, default=1.4)
    ap.add_argument("--saturation", type=float, default=1.15)
    ap.add_argument("--max-zoom", type=int, default=13)
    ap.add_argument("--quality", type=int, default=75, help="WebP quality")
    ap.add_argument("--refresh", action="store_true", help="download the bands again")
    ap.add_argument("--preview", type=Path, help="also write a small PNG of the whole region")
    a = ap.parse_args()

    bbox = load_regions()[a.region]["bbox"]
    sat = a.platform.replace("sentinel-", "S").upper()
    mosaic = RAW / "sentinel2" / f"{sat}_{a.date.replace('-', '')}_{a.region}.tif"
    with rasterio.Env(**GDAL_ENV):
        if a.refresh or not mosaic.exists():
            scenes = find_scenes(bbox, a.date, a.platform)
            print(f"{len(scenes)} {a.platform} scenes on {a.date}: {', '.join(s['id'] for s in scenes)}")
            mosaic_scenes(scenes, bbox, mosaic)

    with rasterio.open(mosaic) as src:
        data = src.read()
        profile = src.profile
        tags = src.tags()
    if "dn_scale" not in tags:
        raise SystemExit(f"{mosaic} is from an older version of this script: run with --refresh")
    scale, offset = float(tags["dn_scale"]), float(tags["dn_offset"])
    report_scl(data[3])
    valid = data[0] > 0
    medians = [round(float(np.median(b[valid])) * scale + offset, 3) for b in data[:3]]
    print(f"  median reflectance R/G/B: {medians}")  # vegetated Alps: roughly 0.03-0.08
    rgb = stretch(data[:3], scale, offset, a.max_reflectance, a.gamma, a.saturation)
    rgb_path = PROCESSED / f"satellite-{a.region}-rgb.tif"
    profile.update(count=3, dtype="uint8", nodata=0, compress="deflate")
    with rasterio.open(rgb_path, "w", **profile) as dst:
        dst.write(rgb)

    if a.preview:
        step = max(1, math.ceil(max(rgb.shape[1:]) / 1600))
        Image.fromarray(np.moveaxis(rgb[:, ::step, ::step], 0, -1)).save(a.preview)
        print(f"  preview -> {a.preview}")

    write_tiles(rgb_path, bbox, APP_DATA / f"satellite-{a.region}.pmtiles", a.max_zoom, a.quality)


if __name__ == "__main__":
    main()
