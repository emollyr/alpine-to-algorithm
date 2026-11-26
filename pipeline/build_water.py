"""Water (sea, lakes, rivers, streams) for the map, from OpenStreetMap.

1. Cut the regions in regions.json out of the latest Protomaps planet build
   with the `pmtiles` CLI (https://github.com/protomaps/go-pmtiles/releases).
2. Keep only the useful parts of the `water` layer and write
   app/public/data/water.pmtiles (served statically, read with HTTP ranges).
3. Clip Natural Earth 1:50m rivers + lakes to WORLD_EXTENT ->
   app/public/data/world-water.geojson (shown while zoomed out in flight).

Data: (c) OpenStreetMap contributors (ODbL); Natural Earth (public domain).

Usage:
  uv run build_water.py                    # downloads what it needs
  uv run build_water.py --skip-extract     # reuse data/processed/protomaps-extract.pmtiles
"""

from __future__ import annotations

import argparse
import gzip
import json
import shutil
import subprocess
import urllib.request
from pathlib import Path

import mapbox_vector_tile as mvt
from pmtiles.reader import MmapSource, Reader, all_tiles
from pmtiles.tile import Compression, TileType, zxy_to_tileid
from pmtiles.writer import Writer
from shapely.geometry import box, mapping, shape

from dem_to_bands import APP_DATA, HERE, load_regions
from world_bands import WORLD_EXTENT

RAW = HERE.parent / "data" / "raw"
PROCESSED = HERE.parent / "data" / "processed"
BUILDS = "https://build-metadata.protomaps.dev/builds.json"
NE_BASE = "https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson"

KEEP_POLYGONS = {"ocean", "water", "lake", "canal", "dock", "river"}
KEEP_LINES = {"river", "canal", "stream"}
MAXZOOM = 13


def find_pmtiles_cli() -> str:
    for c in (shutil.which("pmtiles"), RAW / "tools" / "pmtiles.exe", RAW / "tools" / "pmtiles"):
        if c and Path(c).exists():
            return str(c)
    raise SystemExit(
        "pmtiles CLI not found: put it on PATH or in data/raw/tools/ "
        "(https://github.com/protomaps/go-pmtiles/releases)"
    )


def extract(out: Path):
    feats = [
        {"type": "Feature", "properties": {"name": name}, "geometry": mapping(box(*r["bbox"]))}
        for name, r in load_regions().items()
    ]
    region_file = PROCESSED / "regions.geojson"
    region_file.write_text(json.dumps({"type": "FeatureCollection", "features": feats}))

    with urllib.request.urlopen(BUILDS) as resp:
        latest = max(b["key"] for b in json.load(resp))  # keys are YYYYMMDD.pmtiles
    print("Protomaps build", latest)
    subprocess.run(
        [
            find_pmtiles_cli(),
            "extract",
            f"https://build.protomaps.com/{latest}",
            str(out),
            f"--region={region_file}",
            f"--maxzoom={MAXZOOM}",
        ],
        check=True,
    )


def keep(feature) -> bool:
    kind = feature["properties"].get("kind")
    gtype = feature["geometry"]["type"]
    if gtype.endswith("Polygon"):
        return kind in KEEP_POLYGONS
    if gtype.endswith("LineString"):
        return kind in KEEP_LINES
    return False  # label points


def filter_tiles(
    src: Path,
    dst: Path,
    layer: str = "water",
    keep=keep,
    props: tuple[str, ...] = ("kind", "name", "min_zoom"),
    min_zoom: int = 0,
    tile_filter=None,
    out_layer: str | None = None,
):
    """Copy one layer of a Protomaps extract into its own PMTiles file, keeping only the
    features `keep` accepts and the properties in `props` (also used by build_paths.py).

    tile_filter(z, x, y) can skip tiles; out_layer renames the layer in the output."""
    out_layer = out_layer or layer
    opts = {"y_coord_down": True}
    with open(src, "rb") as f_in, open(dst, "wb") as f_out:
        reader = Reader(MmapSource(f_in))
        header = reader.header()
        writer = Writer(f_out)
        n_in = n_out = 0
        for (z, x, y), data in all_tiles(reader.get_bytes):
            n_in += 1
            if z < min_zoom or (tile_filter and not tile_filter(z, x, y)):
                continue
            layers = mvt.decode(gzip.decompress(data), default_options=opts)
            source = layers.get(layer)
            if not source:
                continue
            feats = [
                {
                    "geometry": shape(ft["geometry"]),
                    "properties": {k: v for k, v in ft["properties"].items() if k in props},
                }
                for ft in source["features"]
                if keep(ft)
            ]
            if not feats:
                continue
            tile = mvt.encode(
                [{"name": out_layer, "features": feats}],
                default_options={
                    **opts,
                    "extents": source.get("extent", 4096),
                    "on_invalid_geometry": mvt.encoder.on_invalid_geometry_make_valid,
                },
            )
            writer.write_tile(zxy_to_tileid(z, x, y), gzip.compress(tile))
            n_out += 1

        bounds = {
            k: header[k]
            for k in (
                "min_lon_e7",
                "min_lat_e7",
                "max_lon_e7",
                "max_lat_e7",
                "center_zoom",
                "center_lon_e7",
                "center_lat_e7",
            )
        }
        writer.finalize(
            {
                "tile_type": TileType.MVT,
                "tile_compression": Compression.GZIP,
                "min_zoom": max(header["min_zoom"], min_zoom),
                "max_zoom": header["max_zoom"],
                **bounds,
            },
            {
                "name": out_layer,
                "attribution": "© OpenStreetMap contributors",
                "vector_layers": [
                    {"id": out_layer, "fields": {p: "String" for p in props if p != "min_zoom"}}
                ],
            },
        )
    print(f"{dst.name}: {n_out}/{n_in} tiles kept, {dst.stat().st_size / 1024:.0f} kB")


def natural_earth(out: Path):
    extent = box(*WORLD_EXTENT)
    feats = []
    for name in ("ne_50m_rivers_lake_centerlines", "ne_50m_lakes"):
        path = RAW / "naturalearth" / f"{name}.geojson"
        if not path.exists():
            path.parent.mkdir(parents=True, exist_ok=True)
            urllib.request.urlretrieve(f"{NE_BASE}/{name}.geojson", path)
        for ft in json.loads(path.read_text(encoding="utf-8"))["features"]:
            if not ft.get("geometry"):
                continue
            g = shape(ft["geometry"]).intersection(extent)
            if g.is_empty:
                continue
            kind = "lake" if "lakes" in name else "river"
            feats.append(
                {
                    "type": "Feature",
                    "properties": {"kind": kind, "scalerank": ft["properties"].get("scalerank")},
                    "geometry": mapping(g.simplify(0.01, preserve_topology=True)),
                }
            )
    out.write_text(json.dumps({"type": "FeatureCollection", "features": feats}, separators=(",", ":")))
    print(f"world-water.geojson: {len(feats)} features, {out.stat().st_size / 1024:.0f} kB")


def main():
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("--skip-extract", action="store_true")
    a = p.parse_args()
    PROCESSED.mkdir(parents=True, exist_ok=True)
    raw_extract = PROCESSED / "protomaps-extract.pmtiles"
    if not a.skip_extract or not raw_extract.exists():
        extract(raw_extract)
    filter_tiles(raw_extract, APP_DATA / "water.pmtiles")
    natural_earth(APP_DATA / "world-water.geojson")


if __name__ == "__main__":
    main()
