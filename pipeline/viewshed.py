"""What I could see from my walks: the "seen" tier of the fog-of-war map.

A cumulative route viewshed (as in landscape planning's "seen area" maps) with distance
zones: from each walking point, rays are cast over a 30 m terrain model; every cell
whose ground is in sight is "seen", graded by the distance it was seen from (US Forest
Service scenery distance zones: foreground, middleground, background).

Terrain (built once, cached in data/raw/terrain/):
  - Copernicus GLO-30 (a surface model: it includes treetops and some buildings)
  - OpenStreetMap buildings (Protomaps) burned in as blockers at their height
  - ESA WorldCover 10 m, to put the eye at ground level among trees and buildings and
    to skip points deep in forest (where you only see trees)

Used by owntracks_ingest.py; `uv run viewshed.py` just builds the terrain cache.
Data: Copernicus DEM (c) DLR/Airbus, ESA WorldCover (CC BY 4.0), (c) OpenStreetMap contributors.
"""

from __future__ import annotations

import _env  # noqa: F401  (must precede rasterio)

# isort: split
import gzip
import json
import math
import sys
import urllib.request
from dataclasses import dataclass
from pathlib import Path

import numpy as np
import rasterio
import shapely
from rasterio.features import rasterize, shapes, sieve
from rasterio.transform import Affine, from_origin
from rasterio.warp import Resampling, reproject
from scipy.ndimage import binary_erosion, grey_opening
from shapely.geometry import Polygon, shape

HERE = Path(__file__).resolve().parent
TERRAIN_DIR = HERE.parent / "data" / "raw" / "terrain"
UTM_33N = "EPSG:32633"
EARTH_R = 6_371_000.0
CELL_M = 30.0
WORLDCOVER = (
    "https://esa-worldcover.s3.eu-central-1.amazonaws.com/v200/2021/map/"
    "ESA_WorldCover_10m_2021_v200_{tile}_Map.tif"
)
TREES, BUILT_UP = 10, 50  # WorldCover classes
OBJECT_MAX_M = 30.0  # the eye is lowered at most this far (tallest trees/buildings)
PROTOMAPS_BUILDS = "https://build-metadata.protomaps.dev/builds.json"
# Protomaps answers 403 to urllib's default User-Agent, so send our own
HTTP_HEADERS = {"User-Agent": "eportfolio-pipeline/1.0"}
HTTP_TIMEOUT_S = 60  # a stalled request fails the terrain build instead of hanging the deploy
BUILDING_ZOOM = 13
TERRAIN_PARAMS = ("forest_radius_m", "ground_window_m", "building_default_m")


@dataclass
class Terrain:
    """30 m grid in UTM 33N, row 0 = north."""

    surface: np.ndarray  # what blocks the view and what is seen: DSM + buildings (m)
    eye_base: np.ndarray  # ground under the observer: the DSM lowered among trees/buildings (m)
    deep_forest: np.ndarray  # bool: tree cover all round (within forest_radius_m)
    transform: Affine

    @property
    def cell(self) -> float:
        return self.transform.a

    def rc(self, x: float, y: float) -> tuple[int, int]:
        c, r = ~self.transform @ (x, y)
        return int(r), int(c)

    def inside(self, r: int, c: int) -> bool:
        return 0 <= r < self.surface.shape[0] and 0 <= c < self.surface.shape[1]


# ---------------------------------------------------------------- terrain building


def utm_grid(bbox, to_utm, cell: float = CELL_M) -> tuple[Affine, tuple[int, int]]:
    """A cell-aligned UTM grid covering a lon/lat bbox."""
    min_lon, min_lat, max_lon, max_lat = bbox
    xs, ys = to_utm.transform([min_lon, min_lon, max_lon, max_lon], [min_lat, max_lat, min_lat, max_lat])
    x0, x1 = math.floor(min(xs) / cell) * cell, math.ceil(max(xs) / cell) * cell
    y0, y1 = math.floor(min(ys) / cell) * cell, math.ceil(max(ys) / cell) * cell
    return from_origin(x0, y1, cell, cell), (round((y1 - y0) / cell), round((x1 - x0) / cell))


def warp_to(src_arr, src_transform, src_crs, transform, shape_, resampling, dtype="float32"):
    out = np.zeros(shape_, dtype=dtype)
    reproject(
        src_arr,
        out,
        src_transform=src_transform,
        src_crs=src_crs,
        dst_transform=transform,
        dst_crs=UTM_33N,
        resampling=resampling,
    )
    return out


def worldcover(bbox, transform: Affine, shape_) -> np.ndarray:
    """WorldCover classes on a grid (nearest), read straight from the cloud-optimised tiles."""
    out = np.zeros(shape_, dtype="uint8")
    min_lon, min_lat, max_lon, max_lat = bbox
    for lat in range(math.floor(min_lat / 3) * 3, math.floor(max_lat / 3) * 3 + 1, 3):
        for lon in range(math.floor(min_lon / 3) * 3, math.floor(max_lon / 3) * 3 + 1, 3):
            tile = f"{'N' if lat >= 0 else 'S'}{abs(lat):02d}{'E' if lon >= 0 else 'W'}{abs(lon):03d}"
            with rasterio.open(f"/vsicurl/{WORLDCOVER.format(tile=tile)}") as src:
                part = np.zeros(shape_, dtype="uint8")
                reproject(
                    rasterio.band(src, 1),
                    part,
                    dst_transform=transform,
                    dst_crs=UTM_33N,
                    resampling=Resampling.nearest,
                )
                out = np.where(part > 0, part, out)
    return out


def remote_pmtiles(url: str):
    """get_bytes(offset, length) over HTTP range requests (for pmtiles.reader.Reader)."""

    def get_bytes(offset: int, length: int) -> bytes:
        req = urllib.request.Request(
            url, headers={**HTTP_HEADERS, "Range": f"bytes={offset}-{offset + length - 1}"}
        )
        with urllib.request.urlopen(req, timeout=HTTP_TIMEOUT_S) as resp:
            return resp.read()

    return get_bytes


def buildings(bbox, to_utm, default_m: float) -> list[tuple[Polygon, float]]:
    """OSM building footprints (UTM) with heights, from the Protomaps `buildings` layer at
    z13 (merged into blocks of similar height there). Reads the local extract that
    build_water.py makes, or the latest Protomaps build over HTTP."""
    import mapbox_vector_tile as mvt
    from pmtiles.reader import MmapSource, Reader

    from build_paths import lonlat_bbox_tiles
    from build_water import PROCESSED

    local = PROCESSED / "protomaps-extract.pmtiles"
    f = None
    if local.exists():
        f = open(local, "rb")  # noqa: SIM115  (closed below)
        reader = Reader(MmapSource(f))
    else:
        req = urllib.request.Request(PROTOMAPS_BUILDS, headers=HTTP_HEADERS)
        with urllib.request.urlopen(req, timeout=HTTP_TIMEOUT_S) as resp:
            latest = max(b["key"] for b in json.load(resp))
        print(f"buildings from Protomaps {latest} over HTTP (slow)", file=sys.stderr)
        reader = Reader(remote_pmtiles(f"https://build.protomaps.com/{latest}"))
    z = BUILDING_ZOOM
    n = 2**z
    x0, y0, x1, y1 = lonlat_bbox_tiles(bbox, z)
    out = []
    try:
        for x in range(x0, x1 + 1):
            for y in range(y0, y1 + 1):
                data = reader.get(z, x, y)
                if not data:
                    continue
                layer = mvt.decode(gzip.decompress(data), default_options={"y_coord_down": True}).get(
                    "buildings"
                )
                if not layer:
                    continue
                ext = layer.get("extent", 4096)

                def to_utm_xy(c, x=x, y=y, ext=ext):  # tile pixels -> lon/lat -> UTM
                    lon = (x + c[:, 0] / ext) / n * 360 - 180
                    lat = np.degrees(np.arctan(np.sinh(np.pi * (1 - 2 * (y + c[:, 1] / ext) / n))))
                    return np.column_stack(to_utm.transform(lon, lat))

                for ft in layer["features"]:
                    g = shape(ft["geometry"])
                    if g.is_empty or not g.geom_type.endswith("Polygon"):
                        continue
                    h = ft["properties"].get("height") or default_m
                    out.append((shapely.transform(g, to_utm_xy), float(h)))
    finally:
        if f:
            f.close()
    return out


def build_terrain(dem, landcover, blds, transform, vs: dict) -> Terrain:
    """Combine the pieces on one grid (all arrays already on `transform`'s grid except
    `landcover`, which is on a grid 3x finer). Pure: no downloads, so it can be tested."""
    cell = transform.a
    # Landcover at 10 m -> per 30 m cell: any trees/buildings? tree cover all round?
    fine = landcover.shape[0] // dem.shape[0]
    lc = landcover[: dem.shape[0] * fine, : dem.shape[1] * fine]
    blocks = lc.reshape(dem.shape[0], fine, dem.shape[1], fine)
    objects = ((blocks == TREES) | (blocks == BUILT_UP)).any(axis=(1, 3))
    rad = max(1, round(vs["forest_radius_m"] / (cell / fine)))
    yy, xx = np.mgrid[-rad : rad + 1, -rad : rad + 1]
    disk = xx**2 + yy**2 <= rad**2
    trees_all_round = binary_erosion(lc == TREES, structure=disk, border_value=1)
    deep_forest = trees_all_round.reshape(blocks.shape).all(axis=(1, 3))

    # Ground under the eye: among trees and buildings, a morphological opening of the
    # surface model (removes objects narrower than the window), lowered at most
    # OBJECT_MAX_M; elsewhere (meadows, rock, summits) the surface itself.
    w = 2 * max(1, round(vs["ground_window_m"] / cell)) + 1
    opened = grey_opening(dem, size=(w, w))
    eye_base = np.where(objects, np.maximum(opened, dem - OBJECT_MAX_M), dem).astype("float32")

    surface = dem.copy()
    if blds:
        blds = sorted(blds, key=lambda b: b[1])  # taller last, so they win where blocks touch
        heights = rasterize(
            ((g, h) for g, h in blds), out_shape=dem.shape, transform=transform, fill=0, dtype="float32"
        )
        surface = np.maximum(surface, np.where(heights > 0, eye_base + heights, -np.inf)).astype("float32")
    return Terrain(surface.astype("float32"), eye_base, deep_forest, transform)


def load_terrain(region: str, bbox, vs: dict, to_utm, refresh: bool = False) -> Terrain:
    """The cached terrain for a region, building it first if needed (downloads ~100 MB)."""
    path = TERRAIN_DIR / f"{region}-utm{int(CELL_M)}.npz"
    # The settings the terrain depends on: changing one in privacy.yaml rebuilds it
    params = json.dumps({k: vs[k] for k in TERRAIN_PARAMS}, sort_keys=True)
    if path.exists() and not refresh:
        z = np.load(path)
        if "params" in z and str(z["params"]) == params:
            return Terrain(z["surface"], z["eye_base"], z["deep_forest"], Affine(*z["transform"]))
        print("terrain settings changed: rebuilding", file=sys.stderr)

    from dem_to_bands import fetch_dem

    transform, shape_ = utm_grid(bbox, to_utm)
    print(f"terrain: {shape_[1]} x {shape_[0]} cells of {CELL_M:.0f} m", file=sys.stderr)
    pad = 0.02  # degrees, so the warp has data right to the edge
    dem_ll, dem_tf = fetch_dem((bbox[0] - pad, bbox[1] - pad, bbox[2] + pad, bbox[3] + pad))
    dem = warp_to(dem_ll, dem_tf, "EPSG:4326", transform, shape_, Resampling.bilinear)
    fine_tf = transform * Affine.scale(1 / 3)
    lc = worldcover(bbox, fine_tf, (shape_[0] * 3, shape_[1] * 3))
    blds = buildings(bbox, to_utm, vs["building_default_m"])
    print(f"terrain: {len(blds)} building blocks", file=sys.stderr)
    t = build_terrain(dem, lc, blds, transform, vs)
    path.parent.mkdir(parents=True, exist_ok=True)
    np.savez_compressed(
        path,
        surface=t.surface,
        eye_base=t.eye_base,
        deep_forest=t.deep_forest,
        transform=np.array(tuple(transform)[:6]),
        params=np.array(params),
    )
    return t


# ---------------------------------------------------------------- line of sight


class Fan:
    """Ray geometry for one radius, shared by every observer (only the start moves).

    Rays every 1/(radius in cells) radians, so neighbouring rays are at most a cell
    apart at the far end. Offsets index a surface padded by `steps` cells of NaN on each
    side, so rays can run off the edge without bounds checks."""

    def __init__(self, shape_: tuple[int, int], cell: float, max_m: float, k: float):
        self.steps = steps = int(max_m / cell)
        n_rays = max(8, math.ceil(2 * math.pi * steps))
        ang = np.linspace(0, 2 * math.pi, n_rays, endpoint=False)
        s = np.arange(1, steps + 1)
        dr = np.rint(-np.outer(np.sin(ang), s)).astype(np.int64)  # rows grow southwards
        dc = np.rint(np.outer(np.cos(ang), s)).astype(np.int64)
        d = np.hypot(dr, dc) * cell
        self.n_cols = shape_[1]
        self.padded_cols = shape_[1] + 2 * steps
        self.off_padded = dr * self.padded_cols + dc
        self.off_out = dr * self.n_cols + dc
        self.dr, self.dc = dr, dc
        self.d = d.astype("float32")
        self.inv_d = (1 / d).astype("float32")
        self.drop = (d**2 * (1 - k) / (2 * EARTH_R)).astype("float32")  # curvature less refraction
        self.in_range = d <= max_m

    def pad(self, surface: np.ndarray) -> np.ndarray:
        return np.pad(surface.astype("float32"), self.steps, constant_values=np.nan).reshape(-1)

    def seen(self, padded: np.ndarray, r0: int, c0: int, eye_z: float) -> tuple[np.ndarray, np.ndarray]:
        """(flat indices into the unpadded grid of cells seen, their distance in metres)."""
        base = (r0 + self.steps) * self.padded_cols + (c0 + self.steps)
        z = padded[base + self.off_padded]
        slope = (z - self.drop - np.float32(eye_z)) * self.inv_d
        np.nan_to_num(slope, copy=False, nan=-np.inf)  # off the grid / no data: neither blocks nor shows
        horizon = np.maximum.accumulate(slope, axis=1)
        seen = slope[:, 1:] >= horizon[:, :-1]
        seen = np.concatenate([np.ones((seen.shape[0], 1), bool), seen], axis=1)
        seen &= self.in_range & np.isfinite(slope)
        return r0 * self.n_cols + c0 + self.off_out[seen], self.d[seen]


def viewshed(
    surface: np.ndarray,
    r0: int,
    c0: int,
    eye_z: float,
    cell: float,
    max_m: float,
    k: float = 0.13,
) -> tuple[np.ndarray, np.ndarray]:
    """Cells whose ground can be seen from an eye at (r0, c0), eye_z metres above sea level.

    Radial line of sight (as in the R2 algorithm, Franklin & Ray 1994): a cell along a
    ray is seen if its elevation angle is at least that of everything nearer on the
    ray. Distant cells are lowered for the Earth's curvature, less atmospheric
    refraction (coefficient k).

    Returns (flat indices of seen cells, their distance in metres).
    """
    fan = Fan(surface.shape, cell, max_m, k)
    return fan.seen(fan.pad(surface), r0, c0, eye_z)


NEVER = np.iinfo(np.int16).max  # "not seen (yet)" in first_seen()


def first_seen(t: Terrain, eyes: list[tuple[float, float, int]], vs: dict) -> np.ndarray:
    """For each distance zone limit (zones_m, then max_m), the first day each cell was
    seen within that distance: an int16 array (zones, rows, cols) of day numbers, NEVER
    where it wasn't. `eyes` are (x, y, day number)."""
    limits = [*vs["zones_m"], vs["max_m"]]
    first = np.full((len(limits), *t.surface.shape), NEVER, dtype=np.int16)
    flats = first.reshape(len(limits), -1)
    fan = Fan(t.surface.shape, t.cell, vs["max_m"], vs["refraction_k"])
    padded = fan.pad(t.surface)
    for x, y, day in eyes:
        r, c = t.rc(x, y)
        if not t.inside(r, c):
            continue
        idx, d = fan.seen(padded, r, c, float(t.eye_base[r, c]) + vs["observer_m"])
        idx = np.append(idx, r * t.surface.shape[1] + c)  # where you stand
        d = np.append(d, 0)
        for i, lim in enumerate(limits):
            sel = idx[d <= lim]
            flats[i, sel] = np.minimum(flats[i, sel], day)
    return first


def clean_first_seen(first: np.ndarray, transform: Affine, vs: dict) -> np.ndarray:
    """Minimum mapping unit (min_patch_km2): a sieve merges every patch smaller than that
    (a speck seen on one day, or a hole never seen) into its largest neighbour. Then
    nesting: ground seen within 800 m was also seen within 6.5 km by that day."""
    min_cells = max(1, round(vs["min_patch_km2"] * 1e6 / transform.a**2))
    out = np.stack([sieve(f, size=min_cells, connectivity=8) for f in first]).astype(np.int16)
    for i in range(1, len(out)):
        out[i] = np.minimum(out[i], out[i - 1])
    return out


# ---------------------------------------------------------------- observers


def habitual_places(
    fixes, radius_m: float, minutes: float, min_days: int, day_of
) -> list[tuple[float, float]]:
    """Places I stayed at least `minutes` on at least `min_days` different days (home,
    work, uni). Views from there are views out of a window, so they don't count. A long
    summit lunch, once, isn't one."""
    stays = []  # (x, y, day)
    i, n = 0, len(fixes)
    while i < n:
        j = i
        while j + 1 < n and math.hypot(fixes[j + 1].x - fixes[i].x, fixes[j + 1].y - fixes[i].y) <= radius_m:
            j += 1
        if fixes[j].t - fixes[i].t >= minutes * 60:
            xs = [f.x for f in fixes[i : j + 1]]
            ys = [f.y for f in fixes[i : j + 1]]
            stays.append((sum(xs) / len(xs), sum(ys) / len(ys), day_of(fixes[i].t)))
            i = j + 1
        else:
            i += 1
    places: list[tuple[float, float, set]] = []
    for x, y, day in stays:
        for px, py, days in places:
            if math.hypot(x - px, y - py) <= radius_m:
                days.add(day)
                break
        else:
            places.append((x, y, {day}))
    return [(x, y) for x, y, days in places if len(days) >= min_days]


def observer_points(fixes, fog: dict, vs: dict, t: Terrain | None, day_of) -> list[tuple[float, float, int]]:
    """Where (x, y) and when (unix time) I looked out from: walking fixes (no
    'automotive'/'cycling' motion, reported speed and speed to the next fix within walking
    speed), plus points every spacing_m along walked stretches between them. Drops
    habitual places and points deep in forest; keeps the first point in each terrain cell."""
    walk_kmh = fog["gap_fill"]["max_kmh"]["walk"]

    def walking(f) -> bool:
        return not ({"automotive", "cycling"} & set(f.motion)) and (f.vel is None or f.vel <= walk_kmh)

    pts = []
    for i, f in enumerate(fixes):
        if not walking(f):
            continue
        pts.append((f.x, f.y, f.t))
        if i + 1 < len(fixes):
            g = fixes[i + 1]
            dist = math.hypot(g.x - f.x, g.y - f.y)
            dt = g.t - f.t
            if walking(g) and dt > 0 and dist <= fog["max_jump_m"] and dist / dt * 3.6 <= walk_kmh:
                k = int(dist // vs["spacing_m"])
                pts += [
                    (f.x + (g.x - f.x) * j / (k + 1), f.y + (g.y - f.y) * j / (k + 1), f.t)
                    for j in range(1, k + 1)
                ]

    dw = vs["dwell"]
    homes = habitual_places(fixes, dw["radius_m"], dw["minutes"], dw["min_days"], day_of)
    pts = [p for p in pts if all(math.hypot(p[0] - hx, p[1] - hy) > dw["radius_m"] for hx, hy in homes)]

    if t is None:
        return pts
    out, cells = [], set()
    for x, y, when in sorted(pts, key=lambda p: p[2]):  # the first visit to a cell is kept
        r, c = t.rc(x, y)
        if not t.inside(r, c) or (r, c) in cells or t.deep_forest[r, c]:
            continue
        cells.add((r, c))
        out.append((x, y, when))
    return out


# ---------------------------------------------------------------- zones -> polygons

ZONES = ("fore", "middle", "back")


def polygons(mask: np.ndarray, transform: Affine):
    geoms = [shape(g) for g, v in shapes(mask.astype("uint8"), mask=mask, transform=transform) if v]
    return shapely.union_all(geoms) if geoms else Polygon()


def seen_zones(first: np.ndarray, transform: Affine) -> dict[str, object]:
    """The final seen area per zone (rings that don't overlap, UTM), smoothed for the
    full map. `first` is clean_first_seen() output."""
    cell = transform.a
    nested = []
    for f in first:
        g = polygons(f < NEVER, transform)
        nested.append(g.buffer(cell).buffer(-cell).simplify(cell) if not g.is_empty else g)
    for i in range(1, len(nested)):  # smoothing can nudge an inner zone out of an outer one
        nested[i] = shapely.union(nested[i], nested[i - 1])
    rings = {ZONES[0]: nested[0]}
    for i in range(1, len(nested)):
        rings[ZONES[i]] = nested[i].difference(nested[i - 1])
    return rings


def day_raster(pieces: list[tuple[object, int]], transform: Affine, shape_: tuple[int, int]) -> np.ndarray:
    """(area, day number) pieces that don't overlap -> int16 raster, NEVER elsewhere."""
    if not pieces:
        return np.full(shape_, NEVER, np.int16)
    return rasterize(pieces, out_shape=shape_, transform=transform, fill=NEVER, dtype="int16")


def state_pieces(
    first: np.ndarray,
    transform: Affine,
    simplify_m: float | None = None,
    explored: np.ndarray | None = None,
    n_days: int | None = None,
) -> list[tuple[str, int | None, int | None, object]]:
    """The map through time, for the date slider: (state, from day, to day, area).

    Every cell goes fog -> back -> middle -> fore as closer views come (a state can be
    skipped), and leaves them all on the day it is explored (`explored`, day_raster()).
    A piece is in its state from `from` (None: always) until `to` (None: still), so on
    any day each cell is in exactly one piece (or none, once explored).

    Pieces are built from the finest partition (cells with the same first-seen and
    explored days), simplified as one coverage (shapely.coverage_simplify, default one
    cell), so shared edges stay shared and pieces that meet on a given day fit without
    seams. Everything is on the one grid: cutting smooth explored outlines out of grid
    pieces left slivers a few metres wide that MapLibre fails to fill when zoomed out."""
    if explored is None:
        explored = np.full(first.shape[1:], NEVER, np.int16)
    both = np.concatenate([first, explored[None]])
    if n_days is None:
        n_days = int(both[both < NEVER].max()) + 1 if (both < NEVER).any() else 0
    n = n_days
    num = np.where(both == NEVER, n, both).astype(np.int64)  # NEVER -> n: "until never" sorts last
    fore, middle, back, gone = num
    combo = ((fore * (n + 1) + middle) * (n + 1) + back) * (n + 1) + gone
    codes, label = np.unique(combo, return_inverse=True)
    label = label.reshape(combo.shape).astype(np.int32)
    regions = [(shape(g), int(v)) for g, v in shapes(label, transform=transform)]
    geoms = shapely.coverage_simplify(
        [g for g, _ in regions],
        tolerance=transform.a if simplify_m is None else simplify_m,
        simplify_boundary=False,
    )

    def spans(code):  # (state, start, end) for one combination of days
        rest, e = divmod(int(code), n + 1)
        rest, b = divmod(rest, n + 1)
        f, m = divmod(rest, n + 1)
        return [
            ("fog", -1, min(b, e)),
            ("back", b, min(m, e)),
            ("middle", m, min(f, e)),
            ("fore", f, e),
        ]

    groups: dict[tuple, list] = {}
    for g, (_, v) in zip(geoms, regions, strict=True):
        for state, start, end in spans(codes[v]):
            if start < end and start < n:
                groups.setdefault((state, start, end), []).append(g)
    return [
        (state, None if start < 0 else start, None if end >= n else end, shapely.union_all(gs))
        for (state, start, end), gs in groups.items()
    ]


def main():
    import argparse

    from owntracks_ingest import TO_UTM, load_policy, region_bbox

    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("--refresh", action="store_true", help="rebuild even if cached")
    a = p.parse_args()
    fog = load_policy()["fog"]
    t = load_terrain(fog["region"], region_bbox(fog["region"]), fog["viewshed"], TO_UTM, refresh=a.refresh)
    print(
        f"terrain {t.surface.shape[1]} x {t.surface.shape[0]}, "
        f"{t.deep_forest.mean() * 100:.0f}% deep forest, "
        f"eye lowered {np.mean(t.surface - t.eye_base):.1f} m on average",
        file=sys.stderr,
    )


if __name__ == "__main__":
    main()
