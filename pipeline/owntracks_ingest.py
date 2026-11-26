"""OwnTracks history -> the fog-of-war map for the "Exploring Salzburg" project.

Applies privacy.yaml (see docs/adr/0002-gps-publication.md) and writes
../app/public/data/fog-<region>.geojson with two features:

  kind=fog       the region's bbox minus everything explored (MapLibre fills this)
  kind=explored  the explored area, with area_km2 and the build date

No points, times or counts are written. The file is gitignored: CI builds it
fresh before each deploy.

Usage:
  uv run owntracks_ingest.py                       # fetch (cached months reused) and write
  uv run owntracks_ingest.py --refresh             # re-fetch every month
  uv run --group dev owntracks_ingest.py --preview out.png
  uv run owntracks_ingest.py --debug                # + review layers (GeoPackage) for ArcGIS/QGIS

Gaps between fixes (the phone logs sparsely) are filled by routing along
OpenStreetMap paths, trails, roads and railways (osm_graph.py), within the
plausibility limits in privacy.yaml. Corrections drawn by hand live in
fog_edits*.geojson: edit=add (lines/areas to clear) and edit=no-fill (areas where
routed gaps are clipped away).

Without OwnTracks settings (e.g. a pull-request build) it writes an all-fog
placeholder and exits successfully; the page then says there is no data yet.
"""

from __future__ import annotations

import _env  # noqa: F401  (must precede pyproj)

# isort: split
import argparse
import json
import math
import sys
from collections import Counter
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from pathlib import Path
from zoneinfo import ZoneInfo

import shapely
import yaml
from pyproj import Transformer
from shapely.geometry import LineString, MultiPolygon, Point, Polygon, box, mapping

import owntracks_client

HERE = Path(__file__).resolve().parent
OUT_DIR = HERE.parent / "app" / "public" / "data"
POLICY_FILE = HERE / "privacy.yaml"
REGIONS_FILE = HERE / "regions.json"
EDITS_GLOB = "fog_edits*.geojson"  # hand corrections, see load_edits()
DEBUG_FILE = HERE.parent / "data" / "processed" / "fog-debug.gpkg"
UTM_33N = "EPSG:32633"  # metres, covers Salzburg
TO_UTM = Transformer.from_crs("EPSG:4326", UTM_33N, always_xy=True)
TO_WGS84 = Transformer.from_crs(UTM_33N, "EPSG:4326", always_xy=True)


def reproject(geom, transformer: Transformer):
    return shapely.transform(geom, lambda x, y: transformer.transform(x, y), interleaved=False)


@dataclass(frozen=True)
class Fix:
    """One GPS fix, projected to metres."""

    t: int
    x: float
    y: float
    vel: float | None = None  # km/h, as reported by the phone
    motion: tuple[str, ...] = ()


def load_policy(path: Path = POLICY_FILE) -> dict:
    policy = yaml.safe_load(path.read_text(encoding="utf-8"))
    if policy.get("policy") != "explored-area-only":
        sys.exit(f"{path.name}: policy is {policy.get('policy')!r}; refusing to publish anything")
    return policy


def region_bbox(name: str) -> tuple[float, float, float, float]:
    return tuple(json.loads(REGIONS_FILE.read_text(encoding="utf-8"))[name]["bbox"])


def to_fixes(rows: list[dict], policy: dict, bbox, now: datetime) -> list[Fix]:
    """Apply the time delay, accuracy, region and exclusion-zone rules; project to metres."""
    fog = policy["fog"]
    cutoff = (now - timedelta(days=policy["time_delay_days"] or 0)).timestamp()
    zones = [
        (Point(TO_UTM.transform(z["lon"], z["lat"])), z["radius_m"])
        for z in policy.get("exclusion_zones") or []
    ]
    min_lon, min_lat, max_lon, max_lat = bbox
    fixes = []
    for r in rows:
        if r["tst"] > cutoff or r.get("acc", 0) > fog["max_accuracy_m"]:
            continue
        if not (min_lon <= r["lon"] <= max_lon and min_lat <= r["lat"] <= max_lat):
            continue
        x, y = TO_UTM.transform(r["lon"], r["lat"])
        if any(c.distance(Point(x, y)) <= rad for c, rad in zones):
            continue
        fixes.append(Fix(r["tst"], x, y, r.get("vel"), tuple(r.get("motionactivities") or ())))
    return sorted(fixes, key=lambda f: f.t)


@dataclass(frozen=True)
class Gap:
    """Two consecutive fixes too far apart to join with a straight line."""

    a: tuple[float, float]
    b: tuple[float, float]
    dt: int
    mode: str  # walk | cycle | transit
    t: int = 0  # when it started (unix time); only used for the timeline

    @property
    def straight_m(self) -> float:
        return math.hypot(self.b[0] - self.a[0], self.b[1] - self.a[1])


def gap_mode(a: Fix, b: Fix, speed_kmh: float, gf: dict) -> str:
    motions = set(a.motion) | set(b.motion)
    if "automotive" in motions or speed_kmh > gf["transit_above_kmh"]:
        return "transit"
    if "cycling" in motions or speed_kmh > gf["cycle_above_kmh"]:
        return "cycle"
    return "walk"


def link(
    fixes: list[Fix], fog: dict, starts: list[int] | None = None
) -> tuple[list[list[tuple[float, float]]], list[Gap]]:
    """Join consecutive fixes into paths; record the jumps between them as gaps to route.

    Fixes closer than max_jump_m are joined with a straight line. A longer jump ends the
    path and becomes a Gap if it is plausible to fill (within gap_fill.max_m and
    max_hours); anything longer (a flight, days apart) is just a break. Fixes with a
    motion in exclude_motion or a reported speed above max_speed_kmh are dropped, and
    paths shorter than min_path_fixes are too (their gaps still connect them).

    If `starts` is given, each kept path's start time is appended to it (for the timeline).
    """
    gf = fog["gap_fill"]
    excluded = set(fog.get("exclude_motion") or ())
    paths: list[list[tuple[float, float]]] = []
    gaps: list[Gap] = []
    current: list[Fix] = []
    prev: Fix | None = None

    def flush():
        if len(current) >= fog.get("min_path_fixes", 1):
            paths.append([(f.x, f.y) for f in current])
            if starts is not None:
                starts.append(current[0].t)
        current.clear()

    for f in fixes:
        if excluded & set(f.motion) or (f.vel is not None and f.vel > fog["max_speed_kmh"]):
            flush()
            prev = None
            continue
        if prev is not None:
            dt = f.t - prev.t
            dist = math.hypot(f.x - prev.x, f.y - prev.y)
            if dist > fog["max_jump_m"]:
                flush()
                speed = dist / dt * 3.6 if dt > 0 else math.inf
                if (
                    gf.get("enabled", True)
                    and dist <= gf["max_m"]
                    and 0 < dt <= gf["max_hours"] * 3600
                    and speed <= fog["max_speed_kmh"]
                ):
                    mode = gap_mode(prev, f, speed, gf)
                    gaps.append(Gap((prev.x, prev.y), (f.x, f.y), dt, mode, prev.t))
        current.append(f)
        prev = f
    flush()
    return paths, gaps


# Buses use the same roads as walkers; see osm_graph.py
GRAPH_FOR_MODE = {"walk": "foot", "cycle": "foot", "transit": "foot"}


def fill_gaps(
    gaps: list[Gap], routers: dict, gf: dict, times: list[int] | None = None
) -> tuple[list[tuple[str, LineString]], list[tuple[Gap, str]]]:
    """Route each gap on the OSM network; keep only plausible routes.

    The test is time: a route is kept if it could be covered at the mode's max_kmh in
    the time between the two fixes. Mountain trails zig-zag far from the straight line,
    so walking and cycling have no detour limit by default. Transit does (max_detour),
    since at train speeds almost any route would pass the time test.

    If `times` is given, each kept route's start time is appended to it.
    """
    routes, rejected = [], []
    for g in gaps:
        router = routers.get(GRAPH_FOR_MODE[g.mode])
        reach = gf["max_kmh"][g.mode] / 3.6 * g.dt  # furthest you could get in the time
        detour = (gf.get("max_detour") or {}).get(g.mode)
        limit = reach
        if detour:
            limit = min(limit, max(detour * g.straight_m, g.straight_m + gf["detour_slack_m"]))
        # The search stops at the limit, so a route that is too long comes back as "no route"
        line = router.route(g.a, g.b, max_m=limit) if router else None
        if line is None:
            rejected.append((g, "no route" if router else "no graph"))
            continue
        if detour and line.length > max(detour * g.straight_m, g.straight_m + gf["detour_slack_m"]):
            rejected.append((g, "detour"))  # the snapping legs at either end can tip it over
        elif line.length / g.dt * 3.6 > gf["max_kmh"][g.mode]:
            rejected.append((g, "too fast"))
        else:
            routes.append((g.mode, line))
            if times is not None:
                times.append(g.t)
    return routes, rejected


def straight_fallback(
    rejected: list[tuple[Gap, str]], gf: dict, times: list[int] | None = None
) -> list[tuple[str, LineString]]:
    """Join gaps that couldn't be routed with a straight line, so consecutive fixes are
    always connected. Mostly trains and motorways, which the path network doesn't
    have but which run fairly straight. Only gaps whose straight-line speed fits the
    mode are joined (all gaps from link() already do)."""
    if not gf.get("straight_fallback", True):
        return []
    joined = [g for g, _ in rejected if g.straight_m / g.dt * 3.6 <= gf["max_kmh"][g.mode]]
    if times is not None:
        times.extend(g.t for g in joined)
    return [(g.mode, LineString([g.a, g.b])) for g in joined]


def load_edits(files: Path | list[Path] | None = None) -> tuple[list, list, object]:
    """Molly's corrections, in metres. By default every pipeline/fog_edits*.geojson
    (WGS84): ArcGIS keeps lines and areas in separate layers, so they can be exported
    to separate files, e.g. fog_edits.geojson and fog_edits_areas.geojson.

    Returns (lines to add, areas to add, union of no-fill areas).
    """
    if files is None:
        files = sorted(HERE.glob(EDITS_GLOB))
    elif isinstance(files, Path):
        files = [files]
    add_lines, add_areas, no_fill = [], [], []
    for path in files:
        fc = json.loads(path.read_text(encoding="utf-8"))
        for feat in fc.get("features", []):
            if not feat.get("geometry"):
                continue
            geom = reproject(shapely.geometry.shape(feat["geometry"]), TO_UTM)
            edit = (feat.get("properties") or {}).get("edit")
            if edit == "add":
                (add_areas if geom.geom_type in ("Polygon", "MultiPolygon") else add_lines).append(geom)
            elif edit == "no-fill":
                no_fill.append(geom)
            else:
                print(
                    f"{path.name}: ignoring a feature with edit={edit!r} (use 'add' or 'no-fill')",
                    file=sys.stderr,
                )
    return add_lines, add_areas, shapely.union_all(no_fill) if no_fill else Polygon()


def path_geoms(paths: list[list[tuple[float, float]]]) -> list:
    return [LineString(p) if len(p) > 1 else Point(p[0]) for p in paths]


def fill_small_holes(geom, min_area: float):
    """Remove interior rings (fog islands) smaller than min_area."""
    polys = geom.geoms if isinstance(geom, MultiPolygon) else [geom]
    kept = [
        Polygon(p.exterior, [r for r in p.interiors if Polygon(r).area >= min_area])
        for p in polys
        if not p.is_empty
    ]
    return MultiPolygon(kept) if kept else Polygon()


def buffered(lines: list, fog: dict):
    """Union of every line buffered by buffer_m. Lines are simplified by 5 m first and
    buffered one by one: buffering them as one collection was ~100x slower."""
    if not lines:
        return Polygon()
    return shapely.union_all(shapely.buffer(shapely.simplify(list(lines), 5), fog["buffer_m"]))


def finish(area, fog: dict):
    """Smooth, simplify and clear small fog islands."""
    if area.is_empty:
        return Polygon()
    if fog.get("smooth_m"):
        area = area.buffer(fog["smooth_m"]).buffer(-fog["smooth_m"])
    area = area.simplify(fog["simplify_m"])
    return fill_small_holes(area, fog["min_hole_m2"])


def explored_area(lines: list, fog: dict, areas: list = ()):
    """Buffered, smoothed union of all paths and routes (metres), plus any drawn areas."""
    if not lines and not areas:
        return Polygon()
    return finish(shapely.union_all([buffered(lines, fog), *areas]), fog)


def day_of(t: int, tz: str, step: str = "day") -> str:
    """Local date of a unix time as YYYY-MM-DD; with step="week", that week's Monday."""
    d = datetime.fromtimestamp(t, ZoneInfo(tz)).date()
    if step == "week":
        d -= timedelta(days=d.weekday())
    return d.isoformat()


def timeline(timed: list[tuple[int | None, object]], fog: dict, areas: list, tl: dict):
    """Split the explored area by when each part was first explored.

    `timed` is (start time, line) for every path and route; lines without a time
    (hand-drawn edits) count from the first day, as do drawn areas. Returns
    ([(day, piece first explored that day, explored area so far in m²)], final area).
    The pieces don't overlap and together make exactly the final area, which matches
    explored_area() on the same lines to within a fraction of a percent (building it day
    by day rounds slightly differently), so the page uses it as the explored area.
    """
    by_day: dict[str, list] = {}
    for t, line in timed:
        if t is not None:
            by_day.setdefault(day_of(t, tl["timezone"], tl["step"]), []).append(line)
    if not by_day:
        return [], Polygon()
    days = sorted(by_day)
    by_day[days[0]] += [line for t, line in timed if t is None]
    raw = shapely.union_all(list(areas)) if areas else Polygon()
    seen = Polygon()
    out = []
    for d in days:
        raw = shapely.union(raw, buffered(by_day[d], fog))
        so_far = finish(raw, fog)
        piece = so_far.difference(seen)
        seen = shapely.union(seen, so_far)
        if piece.area > 1:
            out.append((d, piece, so_far.area))
    final = so_far
    return [(d, p.intersection(final), a) for d, p, a in out], final


def to_wgs84(geom, dp: int):
    return shapely.set_precision(reproject(geom, TO_WGS84), 10**-dp)


def fog_collection(explored, bbox, dp: int, status: str = "ok", days=()) -> dict:
    """GeoJSON for the page. Only geometry, area and the build date, plus (if the
    timeline is on) the date each part was first explored: no times of day or counts.

    `days` is timeline() output. Each day's piece becomes a kind=cleared feature with a
    `day`, and the top-level `timeline` lists the explored area after each day.
    """
    region = reproject(box(*bbox), TO_UTM)
    explored = explored.intersection(region)
    fog = region.difference(explored)
    features = [{"type": "Feature", "properties": {"kind": "fog"}, "geometry": mapping(to_wgs84(fog, dp))}]
    if not explored.is_empty:
        features.append(
            {
                "type": "Feature",
                "properties": {
                    "kind": "explored",
                    "area_km2": round(explored.area / 1e6, 1),
                    "updated": datetime.now(UTC).date().isoformat(),
                },
                "geometry": mapping(to_wgs84(explored, dp)),
            }
        )
    steps = []
    for day, piece, area in days:
        piece = piece.intersection(region)
        if not piece.is_empty:
            geom = to_wgs84(piece, dp)
            features.append(
                {"type": "Feature", "properties": {"kind": "cleared", "day": day}, "geometry": mapping(geom)}
            )
        steps.append({"day": day, "area_km2": round(area / 1e6, 1)})
    fc = {"type": "FeatureCollection", "status": status, "features": features}
    if steps:
        fc["timeline"] = steps
    return fc


def preview(fc: dict, out: str, routes: list[tuple[str, LineString]] = ()) -> None:
    import matplotlib.pyplot as plt

    from preview_bands import patch

    plt.switch_backend("Agg")
    _, ax = plt.subplots(figsize=(9, 9))
    ax.set_facecolor("#2f5d3a")
    for feat in fc["features"]:
        geom = shapely.geometry.shape(feat["geometry"])
        if feat["properties"]["kind"] == "cleared":
            continue  # timeline pieces: the explored outline already covers them
        for poly in getattr(geom, "geoms", [geom]):
            if feat["properties"]["kind"] == "fog":
                ax.add_patch(patch(poly, facecolor="#e6dcc0", alpha=0.9, edgecolor="none"))
            else:
                ax.add_patch(patch(poly, facecolor="none", edgecolor="#d4772e", linewidth=0.6))
    colours = {"walk": "#1f5fbf", "cycle": "#7a3fbf", "transit": "#bf1f5f"}
    for mode, line in routes:
        for part in getattr(line, "geoms", [line]):
            xs, ys = reproject(part, TO_WGS84).xy
            ax.plot(xs, ys, color=colours[mode], linewidth=0.5)
    explored = [f for f in fc["features"] if f["properties"]["kind"] == "explored"]
    if explored:
        minx, miny, maxx, maxy = shapely.geometry.shape(explored[0]["geometry"]).bounds
        pad = 0.01
        ax.set_xlim(minx - pad, maxx + pad)
        ax.set_ylim(miny - pad, maxy + pad)
    else:
        ax.autoscale()
    ax.set_aspect(1 / math.cos(math.radians(47.8)))
    plt.savefig(out, dpi=200, bbox_inches="tight")
    print(f"preview -> {out}", file=sys.stderr)


def write_debug(out: Path, paths, routes, rejected, explored, straight=()) -> None:
    """Review layers for ArcGIS Pro / QGIS (UTM 33N). No timestamps."""
    import geopandas as gpd

    out.parent.mkdir(parents=True, exist_ok=True)
    out.unlink(missing_ok=True)
    layers = {
        "gps_paths": gpd.GeoDataFrame(geometry=path_geoms(paths), crs=UTM_33N),
        "routes": gpd.GeoDataFrame(
            {"mode": [m for m, _ in routes], "length_m": [round(r.length) for _, r in routes]},
            geometry=[r for _, r in routes],
            crs=UTM_33N,
        ),
        "rejected_gaps": gpd.GeoDataFrame(
            {
                "mode": [g.mode for g, _ in rejected],
                "reason": [why for _, why in rejected],
                "straight_m": [round(g.straight_m) for g, _ in rejected],
            },
            geometry=[LineString([g.a, g.b]) for g, _ in rejected],
            crs=UTM_33N,
        ),
        "straight": gpd.GeoDataFrame(
            {"mode": [m for m, _ in straight]}, geometry=[s for _, s in straight], crs=UTM_33N
        ),
        "explored": gpd.GeoDataFrame(geometry=[explored], crs=UTM_33N),
    }
    for name, gdf in layers.items():
        if len(gdf):
            gdf.to_file(out, layer=name, driver="GPKG")
    print(f"debug layers -> {out}", file=sys.stderr)


def load_routers(region: str) -> dict:
    """Routers for each OSM graph; empty (no gap filling) if they can't be loaded."""
    import osm_graph

    routers = {}
    for kind in osm_graph.KINDS:
        try:
            routers[kind] = osm_graph.load_router(kind, region)
        except Exception as e:  # Overpass down, etc.: publish what can be filled
            print(f"WARNING: no OSM {kind} graph ({type(e).__name__}); its gaps stay fogged", file=sys.stderr)
    return routers


def main():
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("--refresh", action="store_true", help="re-fetch months that are already cached")
    p.add_argument("--preview", metavar="PNG", help="also draw the result to a PNG (needs --group dev)")
    p.add_argument(
        "--debug",
        metavar="GPKG",
        nargs="?",
        const=str(DEBUG_FILE),
        help=f"also write review layers to a GeoPackage (default {DEBUG_FILE.relative_to(HERE.parent)})",
    )
    a = p.parse_args()

    policy = load_policy()
    fog = policy["fog"]
    bbox = region_bbox(fog["region"])
    dp = policy["coordinate_rounding_dp"]
    out = OUT_DIR / f"fog-{fog['region']}.geojson"
    routes: list[tuple[str, LineString]] = []
    straight: list[tuple[str, LineString]] = []

    cfg = owntracks_client.config()
    if cfg is None:
        print(
            "No OwnTracks settings (OWNTRACKS_* in env or .env): writing an all-fog placeholder.",
            file=sys.stderr,
        )
        fc = fog_collection(Polygon(), bbox, dp, status="no-data")
    else:
        rows = owntracks_client.load_locations(cfg, refresh=a.refresh)
        fixes = to_fixes(rows, policy, bbox, datetime.now(UTC))
        path_t, route_t, straight_t = [], [], []
        paths, gaps = link(fixes, fog, starts=path_t)
        routers = load_routers(fog["region"]) if gaps and fog["gap_fill"].get("enabled", True) else {}
        routes, rejected = fill_gaps(gaps, routers, fog["gap_fill"], times=route_t)
        straight = straight_fallback(rejected, fog["gap_fill"], times=straight_t)
        add_lines, add_areas, no_fill = load_edits()

        def clip(lines, times):  # hand-drawn no-fill areas win over anything inferred
            kept = [
                (m, r if no_fill.is_empty else r.difference(no_fill), t)
                for (m, r), t in zip(lines, times, strict=True)
            ]
            kept = [k for k in kept if not k[1].is_empty]
            return [(m, r) for m, r, _ in kept], [t for _, _, t in kept]

        routes, route_t = clip(routes, route_t)
        straight, straight_t = clip(straight, straight_t)
        timed = (
            list(zip(path_t, path_geoms(paths), strict=True))
            + list(zip(route_t, [r for _, r in routes], strict=True))
            + list(zip(straight_t, [s for _, s in straight], strict=True))
            + [(None, line) for line in add_lines]
        )
        tl = policy.get("timeline") or {}
        days = []
        if tl.get("enabled"):
            days, explored = timeline(timed, fog, add_areas, tl)
        else:
            explored = explored_area([line for _, line in timed], fog, add_areas)
        fc = fog_collection(explored, bbox, dp, days=days)

        area = next(
            (f["properties"]["area_km2"] for f in fc["features"] if f["properties"]["kind"] == "explored"), 0
        )
        print(
            f"{len(rows)} points, {len(fixes)} usable, {len(paths)} paths, {len(gaps)} gaps", file=sys.stderr
        )
        for mode in ("walk", "cycle", "transit"):
            ok = sum(m == mode for m, _ in routes)
            why = Counter(r for g, r in rejected if g.mode == mode)
            joined = sum(m == mode for m, _ in straight)
            print(
                f"  {mode:8s} {ok:4d} routed, {joined:3d} straight (routing failed: {dict(why) or 0})",
                file=sys.stderr,
            )
        print(f"{area} km2 explored", file=sys.stderr)
        if days:
            print(f"timeline: {len(days)} {tl['step']}s, {days[0][0]} to {days[-1][0]}", file=sys.stderr)
        if a.debug:
            write_debug(Path(a.debug), paths, routes, rejected, explored, straight)

    out.write_text(json.dumps(fc, separators=(",", ":")), encoding="utf-8")
    print(f"-> {out} ({out.stat().st_size // 1024} kB)", file=sys.stderr)
    if a.preview:
        preview(fc, a.preview, routes + straight)


if __name__ == "__main__":
    main()
