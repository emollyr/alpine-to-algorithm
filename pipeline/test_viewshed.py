"""Line of sight, observers and seen zones (viewshed.py), on synthetic terrain.

No network access. Run: uv run --group dev pytest
"""

import json

import numpy as np
import pytest
from rasterio.transform import from_origin
from shapely.geometry import box

import owntracks_ingest as ing
import viewshed as vs_mod
from owntracks_ingest import Fix

CELL = 30.0
T0 = 1_793_000_000


@pytest.fixture
def vs():
    return {
        "observer_m": 1.7,
        "refraction_k": 0.13,
        "max_m": 3000,
        "spacing_m": 150,
        "zones_m": [800, 2000],
        "forest_radius_m": 30,
        "ground_window_m": 60,
        "building_default_m": 12,
        "min_patch_km2": 0.01,
        "dwell": {"radius_m": 100, "minutes": 90, "min_days": 2},
    }


FOG = {"max_jump_m": 300, "gap_fill": {"max_kmh": {"walk": 8}}}


def seen(surface, r, c, max_m=3000, k=0.13, eye=1.7):
    idx, _ = vs_mod.viewshed(surface, r, c, surface[r, c] + eye, CELL, max_m, k)
    out = np.zeros(surface.size, bool)
    out[idx] = True
    return out.reshape(surface.shape)


def test_flat_ground_is_seen_all_round_up_to_max():
    flat = np.zeros((101, 101), "float32")
    s = seen(flat, 50, 50, max_m=900)
    assert s[50, 50 + 30] and s[50 - 30, 50] and s[50 + 21, 50 + 21]  # 900 m E, N, ~890 m SE
    assert not s[50, 50 + 31] and not s[0, 0]  # beyond max_m


def test_a_wall_hides_the_ground_behind_it_but_not_a_taller_hill():
    t = np.zeros((21, 121), "float32")
    t[:, 20] = 20  # a 20 m wall 300 m east of the observer at column 10
    t[:, 100] = 250  # a hill further on, above the wall's sightline (0.061 x 2.7 km = 165 m)
    s = seen(t, 10, 10)
    assert s[10, 20]  # the wall itself
    assert not s[10, 25] and not s[10, 60]  # ground behind it
    assert s[10, 100]


def test_curvature_hides_low_ground_far_away():
    flat = np.zeros((3, 801), "float32")
    flat[1, 790] = 5  # a 5 m bump 23.7 km away is below the horizon (~38 m drop)
    assert not seen(flat, 1, 0, max_m=24000)[1, 790]
    assert seen(flat, 1, 0, max_m=24000, k=1.0)[1, 790]  # k=1: no curvature


def terrain(surface, eye_base=None, deep_forest=None):
    return vs_mod.Terrain(
        surface,
        surface if eye_base is None else eye_base,
        np.zeros(surface.shape, bool) if deep_forest is None else deep_forest,
        from_origin(0, surface.shape[0] * CELL, CELL, CELL),
    )


def test_lake_shore_sees_across_the_water_but_a_street_does_not(vs):
    """Same spot, same view east over a lake; in town, buildings all round block it."""
    n = 101
    dem = np.full((n, n), 400, "float32")
    lc = np.full((n * 3, n * 3), 30, "uint8")  # grassland
    lc[:, 150:] = 80  # water east of the middle
    tr = from_origin(0, n * CELL, CELL, CELL)
    open_shore = vs_mod.build_terrain(dem, lc, [], tr, vs)
    # buildings: blocks all round the observer at (50, 48), streets between them
    blocks = [
        (box(x * CELL, y * CELL, (x + 1) * CELL, (y + 1) * CELL), 15.0)
        for x in range(40, 58)
        for y in range(40, 61)
        if (x, n - 1 - y) != (48, 50) and (x % 3 or (n - 1 - y) % 3)
    ]
    town = vs_mod.build_terrain(dem, np.where(lc == 30, 50, lc).astype("uint8"), blocks, tr, vs)
    eye = (48 * CELL + 15, (n - 1 - 50) * CELL + 15, 0)
    shore_area = (vs_mod.first_seen(open_shore, [eye], vs)[-1] < vs_mod.NEVER).sum()
    town_area = (vs_mod.first_seen(town, [eye], vs)[-1] < vs_mod.NEVER).sum()
    assert shore_area > 5000  # most of the 101 x 101 grid
    assert town_area < shore_area / 10


def test_eye_is_lowered_among_trees_but_not_on_an_open_summit(vs):
    n = 30
    dem = np.full((n, n), 500, "float32")
    dem[5:8, 5:8] = 525  # a 25 m copse (trees)
    dem[20, 20] = 540  # a sharp summit on open rock
    lc = np.full((n * 3, n * 3), 60, "uint8")  # bare rock
    lc[15:24, 15:24] = 10  # the copse
    t = vs_mod.build_terrain(dem, lc, [], from_origin(0, n * CELL, CELL, CELL), vs)
    assert t.eye_base[6, 6] == 500  # down to the ground under the trees
    assert t.eye_base[20, 20] == 540  # the summit keeps its height


def test_deep_forest_only_where_trees_go_all_round(vs):
    n = 20
    lc = np.full((n * 3, n * 3), 10, "uint8")
    lc[:, 45:] = 30  # a meadow on the east side
    t = vs_mod.build_terrain(np.zeros((n, n), "float32"), lc, [], from_origin(0, n * CELL, CELL, CELL), vs)
    assert t.deep_forest[10, 5]  # well inside the forest
    assert not t.deep_forest[10, 14]  # forest edge, looking out over the meadow
    assert not t.deep_forest[10, 18]  # the meadow


def fix(t, x, y, motion=(), vel=None):
    return Fix(t, x, y, vel, tuple(motion))


def test_observers_are_walking_points_with_points_between(vs):
    fixes = [fix(T0 + i * 120, 1000 + i * 250, 1000) for i in range(3)]  # 250 m / 2 min = 7.5 km/h
    pts = vs_mod.observer_points(fixes, FOG, vs, None, str)
    assert len(pts) == 5  # 3 fixes + 1 point in each stretch


def test_transport_and_cycling_are_not_viewpoints(vs):
    fixes = [
        fix(T0, 0, 0, motion=["automotive"]),
        fix(T0 + 60, 200, 0, motion=["cycling"]),
        fix(T0 + 120, 400, 0, vel=40),
        fix(T0 + 3600, 5000, 0),
    ]
    assert vs_mod.observer_points(fixes, FOG, vs, None, str) == [(5000, 0, T0 + 3600)]


def test_home_is_not_a_viewpoint_but_a_long_summit_lunch_is(vs):
    day = 86400
    home = [fix(T0 + d * day + h * 3600, 0, 5) for d in (0, 1) for h in (0, 1, 2)]
    away = [fix(T0 + 12 * 3600, 3000, 0)]  # out in between, so these are two stays
    summit = [fix(T0 + 3 * day, 9000, 0), fix(T0 + 3 * day + 7200, 9000, 10)]
    fixes = sorted(home + away + summit, key=lambda f: f.t)
    pts = vs_mod.observer_points(fixes, FOG, vs, None, lambda t: t // day)
    assert sorted({x for x, _, _ in pts}) == [3000, 9000]


def test_deep_forest_points_and_repeat_cells_are_dropped(vs):
    forest = np.zeros((10, 10), bool)
    forest[0, 0] = True
    t = terrain(np.zeros((10, 10), "float32"), deep_forest=forest)
    fixes = [fix(T0, 45, 255, vel=2), fix(T0 + 3600, 50, 260, vel=2), fix(T0 + 7200, 15, 285, vel=2)]
    # (45,255) and (50,260) share cell (1, 1); (15,285) is cell (0, 0), in deep forest
    assert vs_mod.observer_points(fixes, FOG, vs, t, str) == [(45, 255, T0)]


def disc_first_seen(n=201):
    """Seen on day 0 from the middle out to 2.5 km; zones 800 m / 2 km / 3 km."""
    yy, xx = np.mgrid[0:n, 0:n]
    dist = np.hypot(yy - n // 2, xx - n // 2) * CELL
    first = np.stack([np.where(dist <= lim, 0, vs_mod.NEVER) for lim in (800, 2000, 3000)])
    return first.astype(np.int16), from_origin(0, n * CELL, CELL, CELL)


def test_zones_are_rings_and_small_patches_go(vs):
    first, tr = disc_first_seen()
    n = first.shape[1]
    first[:, 5, 5] = 3  # one lone far-away cell "seen" up close: noise
    first = vs_mod.clean_first_seen(first, tr, vs)
    z = vs_mod.seen_zones(first, tr)
    assert set(z) == {"fore", "middle", "back"}
    assert abs(z["fore"].area - np.pi * 800**2) / (np.pi * 800**2) < 0.05
    assert z["fore"].intersection(z["middle"]).area < 1 and z["middle"].intersection(z["back"]).area < 1
    assert not z["fore"].intersects(box(0, (n - 10) * CELL, 10 * CELL, n * CELL))  # the lone cell


def test_seen_output_has_only_zones():
    region = ing.reproject(box(*ing.region_bbox("salzburg")), ing.TO_UTM)
    c = region.centroid
    explored = c.buffer(500)
    seen = {"fore": c.buffer(1500), "back": c.buffer(4000).difference(c.buffer(1500))}
    fc = ing.fog_collection(explored, ing.region_bbox("salzburg"), 4, seen=seen)
    kinds = [f["properties"]["kind"] for f in fc["features"]]
    assert kinds == ["fog", "seen", "seen", "explored"]
    for f in fc["features"]:
        if f["properties"]["kind"] == "seen":
            assert set(f["properties"]) == {"kind", "zone", "area_km2"}
    fore = next(f for f in fc["features"] if f["properties"].get("zone") == "fore")
    assert fore["properties"]["area_km2"] == 6.3  # pi (1.5^2 - 0.5^2): the explored middle is cut out
    assert "tst" not in json.dumps(fc)


def test_nested_zones_seen_later_close_up():
    """A cell first seen from afar on day 2 and up close on day 5."""
    first = np.full((3, 1, 1), vs_mod.NEVER, np.int16)
    first[0] = 5  # within 800 m on day 5
    first[2] = 2  # within 15 km on day 2
    first = vs_mod.clean_first_seen(first, from_origin(0, 30, 30, 30), {"min_patch_km2": 0})
    assert first[:, 0, 0].tolist() == [5, 5, 2]  # so within 6.5 km by day 5 too


def test_state_pieces_cover_every_cell_once_on_any_day(vs):
    first, tr = disc_first_seen(61)
    first[0, 30, 30] = 4  # the middle: seen close up only on day 4 (from afar on day 0)
    first[0, 0:5, 0:5], first[1, 0:5, 0:5], first[2, 0:5, 0:5] = 3, 2, 1  # a corner seen ever closer
    first = vs_mod.clean_first_seen(first, tr, {"min_patch_km2": 0})
    pieces = vs_mod.state_pieces(first, tr)  # simplified
    states = {st for st, *_ in pieces}
    assert states == {"fog", "back", "middle", "fore"}
    for day in range(6):
        on = [g for _, a, b, g in pieces if (a is None or a <= day) and (b is None or b > day)]
        total = sum(g.area for g in on)
        assert total == pytest.approx(61 * 61 * CELL**2)  # no gaps or overlaps
    exact = vs_mod.state_pieces(first, tr, simplify_m=0)
    middle = [
        (a, b)
        for st, a, b, g in exact
        if st == "middle" and g.contains(box(30 * CELL, 30 * CELL, 31 * CELL, 31 * CELL))
    ]
    assert middle == [(0, 4)]  # middleground from day 0 until seen close up on day 4


def test_explored_ground_leaves_its_piece_on_the_day_it_was_explored(vs):
    first, tr = disc_first_seen(61)
    first[0, 30, 30] = 4  # seen close up on day 4...
    gone = np.full(first.shape[1:], vs_mod.NEVER, np.int16)
    gone[30, 30] = 3  # ...but walked on day 3
    first = vs_mod.clean_first_seen(first, tr, {"min_patch_km2": 0})
    pieces = vs_mod.state_pieces(first, tr, simplify_m=0, explored=gone, n_days=6)
    cell = box(30 * CELL, 30 * CELL, 31 * CELL, 31 * CELL)
    held = sorted((st, a, b) for st, a, b, g in pieces if g.contains(cell))
    assert held == [("fog", None, 0), ("middle", 0, 3)]  # never "fore": explored first
    for day in range(6):
        on = sum(g.area for _, a, b, g in pieces if (a is None or a <= day) and (b is None or b > day))
        assert on == pytest.approx((61 * 61 - (day >= 3)) * CELL**2)  # the explored cell is clear
