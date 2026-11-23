"""Render a bands GeoJSON to PNG for checking by eye, in the map's colours.

Usage:
  uv run --group dev preview_bands.py ../app/public/data/bands-salzburg.geojson out.png
  uv run --group dev preview_bands.py bands.geojson out.png --bbox 13.0 47.75 13.1 47.85
"""

import argparse
import json
from pathlib import Path

import matplotlib.pyplot as plt
import numpy as np
from matplotlib.colors import to_rgb
from matplotlib.patches import PathPatch
from matplotlib.path import Path as MPath
from shapely.geometry import shape

RAMP_FILE = Path(__file__).parent.parent / "app" / "src" / "map" / "elevation-ramp.json"


def load_ramps() -> dict[str, tuple[list[float], np.ndarray]]:
    ramps = json.loads(RAMP_FILE.read_text())
    return {
        name: ([m for m, _ in stops], np.array([to_rgb(c) for _, c in stops]))
        for name, stops in ramps.items()
        if not name.startswith("_")
    }


def colour(elev: float, ramps) -> tuple[float, float, float]:
    xs, rgb = ramps["sea" if elev < 0 else "land"]
    return tuple(np.interp(elev, xs, rgb[:, i]) for i in range(3))


def patch(poly, **kw) -> PathPatch:
    verts, codes = [], []
    for ring in [poly.exterior, *poly.interiors]:
        c = np.asarray(ring.coords)
        verts += c.tolist()
        codes += [MPath.MOVETO] + [MPath.LINETO] * (len(c) - 2) + [MPath.CLOSEPOLY]
    return PathPatch(MPath(verts, codes), **kw)


def main():
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("bands")
    p.add_argument("out")
    p.add_argument("--bbox", nargs=4, type=float, metavar=("MINLON", "MINLAT", "MAXLON", "MAXLAT"))
    a = p.parse_args()

    plt.switch_backend("Agg")
    ramps = load_ramps()
    with open(a.bands, encoding="utf-8") as f:
        fc = json.load(f)

    _, ax = plt.subplots(figsize=(9, 9))
    ax.set_facecolor(colour(-1e9, ramps))
    for feat in fc["features"]:
        if feat["properties"].get("edge"):  # outline lines; the polygons carry the shape
            continue
        g = shape(feat["geometry"])
        fill = colour(feat["properties"]["elev"], ramps)
        for poly in getattr(g, "geoms", [g]):
            ax.add_patch(patch(poly, fc=fill, ec=(0, 0, 0, 0.45), lw=0.3))
    ax.autoscale_view()
    if a.bbox:
        ax.set_xlim(a.bbox[0], a.bbox[2])
        ax.set_ylim(a.bbox[1], a.bbox[3])
    ax.set_aspect(1 / np.cos(np.radians(np.mean(ax.get_ylim()))))
    plt.savefig(a.out, dpi=110, bbox_inches="tight")
    print("wrote", a.out)


if __name__ == "__main__":
    main()
