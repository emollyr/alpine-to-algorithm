"""Privacy, path and gap-filling rules of owntracks_ingest.py, on synthetic data.

No network access: routing uses a small hand-built graph. Run: uv run --group dev pytest
"""

import json
from datetime import UTC, datetime

import networkx as nx
import pytest
import shapely
from shapely.geometry import LineString, Point, Polygon, box

import osm_graph
import owntracks_ingest as ing

NOW = datetime(2026, 11, 20, 12, tzinfo=UTC)
T0 = int(datetime(2026, 11, 1, 10, tzinfo=UTC).timestamp())
BBOX = (12.55, 47.45, 13.6, 48.1)
# ~111 m per 1e-3 deg of latitude: steps of 4e-4 deg are ~44 m
LAT0, LON0 = 47.80, 13.04


@pytest.fixture
def policy():
    return {
        "policy": "explored-area-only",
        "exclusion_zones": [],
        "time_delay_days": 2,
        "coordinate_rounding_dp": 4,
        "fog": {
            "region": "salzburg",
            "buffer_m": 100,
            "smooth_m": 0,
            "simplify_m": 5,
            "min_hole_m2": 5000,
            "max_accuracy_m": 100,
            "max_jump_m": 300,
            "min_path_fixes": 2,
            "max_speed_kmh": 160,
            "exclude_motion": [],
            "gap_fill": {
                "enabled": True,
                "max_m": 30000,
                "max_hours": 6,
                "max_detour": {"transit": 1.6},
                "detour_slack_m": 500,
                "cycle_above_kmh": 8,
                "transit_above_kmh": 25,
                "max_kmh": {"walk": 8, "cycle": 30, "transit": 160},
            },
        },
    }


def walk(n=10, start=T0, step_s=60, dlat=4e-4, lat0=LAT0, **extra):
    """A walk north: ~44 m per minute (2.7 km/h)."""
    return [
        {"tst": start + i * step_s, "lat": lat0 + i * dlat, "lon": LON0, "acc": 10, **extra} for i in range(n)
    ]


def fixes(rows, policy):
    return ing.to_fixes(rows, policy, BBOX, NOW)


# --- privacy rules ---------------------------------------------------------------


def test_recent_points_are_held_back(policy):
    assert fixes(walk(start=int(NOW.timestamp()) - 3600), policy) == []


def test_inaccurate_and_out_of_region_points_dropped(policy):
    rows = walk(3)
    rows[0]["acc"] = 500
    rows[1]["lat"] = 46.05  # Ljubljana
    assert len(fixes(rows, policy)) == 1


def test_exclusion_zone_drops_points(policy):
    policy["exclusion_zones"] = [{"name": "home", "lat": LAT0, "lon": LON0, "radius_m": 50}]
    assert len(fixes(walk(), policy)) == 8  # the first two fixes (0 m, 44 m) are inside


# --- linking fixes into paths and gaps -------------------------------------------


def test_walk_is_one_path(policy):
    paths, gaps = ing.link(fixes(walk(), policy), policy["fog"])
    assert [len(p) for p in paths] == [10] and gaps == []


def test_jump_becomes_a_walking_gap(policy):
    # last fix of the first walk to first of the second: ~3.2 km in 45 min, ~4 km/h
    rows = walk(5) + walk(5, start=T0 + 49 * 60, lat0=LAT0 + 0.03)
    paths, gaps = ing.link(fixes(rows, policy), policy["fog"])
    assert [len(p) for p in paths] == [5, 5]
    assert [g.mode for g in gaps] == ["walk"]
    assert 3100 < gaps[0].straight_m < 3200


def test_gap_modes(policy):
    fog = policy["fog"]
    bus = walk(2) + walk(2, start=T0 + 15 * 60, lat0=LAT0 + 0.05, motionactivities=["automotive"])
    bike = walk(2) + walk(2, start=T0 + 20 * 60, lat0=LAT0 + 0.05)  # 5.5 km in 19 min: 17 km/h
    assert [g.mode for g in ing.link(fixes(bus, policy), fog)[1]] == ["transit"]
    assert [g.mode for g in ing.link(fixes(bike, policy), fog)[1]] == ["cycle"]


def test_too_long_or_too_old_is_a_break(policy):
    fog = policy["fog"]
    far = walk(2) + walk(2, start=T0 + 3600, lat0=LAT0 + 0.3)  # 33 km
    days = walk(2) + walk(2, start=T0 + 2 * 86400, lat0=LAT0 + 0.02)
    assert ing.link(fixes(far, policy), fog)[1] == []
    assert ing.link(fixes(days, policy), fog)[1] == []


def test_excluded_motion_still_respected(policy):
    policy["fog"]["exclude_motion"] = ["automotive"]
    car = walk(5, dlat=1e-2, motionactivities=["automotive"])
    assert ing.link(fixes(car, policy), policy["fog"]) == ([], [])


# --- routing gaps ------------------------------------------------------------------


def ladder_graph():
    """Two parallel streets 1 km long, 100 m apart, joined only at the north end."""
    G = nx.MultiDiGraph()
    for i in range(11):
        G.add_node(("w", i), x=0.0, y=i * 100.0)
        G.add_node(("e", i), x=100.0, y=i * 100.0)
    for i in range(10):
        for side in ("w", "e"):
            G.add_edge((side, i), (side, i + 1), length=100.0)
    G.add_edge(("w", 10), ("e", 10), length=100.0)
    return G


def gap(a, b, dt, mode="walk"):
    return ing.Gap(a, b, dt, mode)


def test_route_follows_streets(policy):
    router = osm_graph.Router.from_graph(ladder_graph())
    line = router.route((5.0, 0.0), (5.0, 1000.0))
    assert line.length == pytest.approx(1000, abs=20)
    # across the ladder: up one street, over the top, down the other
    across = router.route((0.0, 0.0), (100.0, 0.0))
    assert across.length == pytest.approx(2100, abs=1)
    assert router.route((0.0, 0.0), (100.0, 0.0), max_m=1000) is None  # beyond the limit
    assert router.route((5000.0, 0.0), (0.0, 0.0)) is None  # too far from the network


def test_points_mid_trail_snap_to_the_trail_not_a_junction():
    """A 2 km zig-zag trail with junctions only at its ends, like a mountain path."""
    G = nx.MultiDiGraph()
    G.add_node("bottom", x=0.0, y=0.0)
    G.add_node("top", x=0.0, y=2000.0)
    zigzag = LineString([(0, 0), (200, 400), (0, 800), (200, 1200), (0, 1600), (0, 2000)])
    G.add_edge("bottom", "top", length=zigzag.length, geometry=zigzag)
    G.add_node("hut", x=500.0, y=2000.0)  # a second trail on from the top
    G.add_edge("top", "hut", length=500.0)
    router = osm_graph.Router.from_graph(G)
    # both fixes on the trail, ~800 m from either junction
    a, b = (190.0, 400.0), (190.0, 1200.0)
    line = router.route(a, b)
    assert line is not None
    # along the zig-zags (2 x 447 m), plus the ~10 m step onto the trail at each end
    assert line.length == pytest.approx(2 * 447.2 + 20, abs=10)
    # from mid-trail on to the hut: leaves through the top junction
    on = router.route(a, (500.0, 2000.0))
    assert on.length == pytest.approx(zigzag.length - 447.2 + 500 + 10, abs=10)


def test_router_save_and_load(tmp_path):
    router = osm_graph.Router.from_graph(ladder_graph())
    router.save(tmp_path / "g.npz")
    loaded = osm_graph.Router.load(tmp_path / "g.npz")
    assert loaded.route((0.0, 0.0), (100.0, 0.0)).length == pytest.approx(2100, abs=1)


def test_walks_follow_switchbacks_but_must_fit_the_time(policy):
    gf = policy["fog"]["gap_fill"]
    routers = {"foot": osm_graph.Router.from_graph(ladder_graph())}
    ok = gap((0.0, 0.0), (0.0, 1000.0), dt=15 * 60)  # 1 km in 15 min
    # 100 m apart but 2.1 km by path (like a zig-zag trail): fine on foot in an hour...
    zigzag = gap((0.0, 0.0), (100.0, 0.0), dt=60 * 60)
    # ...but not in 5 minutes (2.1 km at 8 km/h takes 16)
    rushed = gap((0.0, 0.0), (100.0, 0.0), dt=5 * 60)
    routes, rejected = ing.fill_gaps([ok, zigzag, rushed], routers, gf)
    assert [m for m, _ in routes] == ["walk", "walk"]
    assert routes[1][1].length == pytest.approx(2100, abs=1)
    assert [why for _, why in rejected] == ["no route"]


def test_transit_keeps_the_detour_limit(policy):
    gf = policy["fog"]["gap_fill"]
    routers = {"foot": osm_graph.Router.from_graph(ladder_graph())}
    bus = gap((0.0, 0.0), (100.0, 0.0), dt=60 * 60, mode="transit")  # 2.1 km for 100 m
    routes, rejected = ing.fill_gaps([bus], routers, gf)
    assert routes == [] and [why for _, why in rejected] == ["no route"]


def test_no_graph_means_no_fill(policy):
    routes, rejected = ing.fill_gaps([gap((0, 0), (0, 1000), 900, "transit")], {}, policy["fog"]["gap_fill"])
    assert routes == [] and [why for _, why in rejected] == ["no graph"]


# --- manual edits --------------------------------------------------------------------


def test_edits_add_and_no_fill(tmp_path):
    lon, lat = LON0, LAT0
    fc = {
        "type": "FeatureCollection",
        "features": [
            {
                "type": "Feature",
                "properties": {"edit": "add"},
                "geometry": {"type": "LineString", "coordinates": [[lon, lat], [lon, lat + 0.01]]},
            },
            {
                "type": "Feature",
                "properties": {"edit": "no-fill"},
                "geometry": json.loads(json.dumps(box(lon, lat, lon + 0.01, lat + 0.01).__geo_interface__)),
            },
        ],
    }
    path = tmp_path / "edits.geojson"
    path.write_text(json.dumps(fc))
    lines, areas, no_fill = ing.load_edits(path)
    assert len(lines) == 1 and areas == []
    assert 1000 < lines[0].length < 1200  # metres, after reprojection
    assert no_fill.area > 500_000


# --- output ------------------------------------------------------------------------


def test_output_has_no_times_or_points(policy):
    paths, _ = ing.link(fixes(walk(), policy), policy["fog"])
    route = ing.reproject(LineString([(LON0 + 0.01, LAT0), (LON0 + 0.01, LAT0 + 0.005)]), ing.TO_UTM)
    area = ing.explored_area([*ing.path_geoms(paths), route], policy["fog"])
    fc = ing.fog_collection(area, BBOX, 4)
    assert [f["properties"]["kind"] for f in fc["features"]] == ["fog", "explored"]
    text = json.dumps(fc)
    for key in ("tst", "isotst", "addr", "acc", "vel", "motion", "mode"):
        assert f'"{key}"' not in text
    assert {f["geometry"]["type"] for f in fc["features"]} <= {"Polygon", "MultiPolygon"}
    # two ~400-550 m lines with a 100 m buffer
    assert 0.15 < fc["features"][1]["properties"]["area_km2"] < 0.35


def test_drawn_areas_are_added(policy):
    square = Polygon([(0, 0), (500, 0), (500, 500), (0, 500)])
    area = ing.explored_area([], policy["fog"], [square])
    assert area.area == pytest.approx(250_000, rel=0.05)


def test_no_data_placeholder_is_all_fog():
    fc = ing.fog_collection(Polygon(), BBOX, 4, status="no-data")
    assert fc["status"] == "no-data"
    assert [f["properties"]["kind"] for f in fc["features"]] == ["fog"]


def test_unroutable_gaps_are_joined_straight(policy):
    gf = policy["fog"]["gap_fill"]
    train = gap((0.0, 0.0), (0.0, 3000.0), dt=4 * 60, mode="transit")  # 45 km/h, no tracks
    joined = ing.straight_fallback([(train, "no route")], gf)
    assert [(m, line.length) for m, line in joined] == [("transit", 3000.0)]
    gf["straight_fallback"] = False
    assert ing.straight_fallback([(train, "no route")], gf) == []


def test_edits_can_be_split_across_files(tmp_path):
    line = {
        "type": "Feature",
        "properties": {"edit": "add"},
        "geometry": {"type": "LineString", "coordinates": [[LON0, LAT0], [LON0, LAT0 + 0.01]]},
    }
    area = {
        "type": "Feature",
        "properties": {"edit": "no-fill"},
        "geometry": box(LON0, LAT0, LON0 + 0.01, LAT0 + 0.01).__geo_interface__,
    }
    files = []
    for name, feat in (("fog_edits.geojson", line), ("fog_edits_areas.geojson", area)):
        files.append(tmp_path / name)
        files[-1].write_text(json.dumps({"type": "FeatureCollection", "features": [feat]}))
    lines, areas, no_fill = ing.load_edits(files)
    assert len(lines) == 1 and areas == [] and not no_fill.is_empty


# --- timeline ------------------------------------------------------------------------

TL = {"enabled": True, "step": "day", "timezone": "Europe/Vienna"}


def test_days_are_local_dates():
    late = int(datetime(2026, 10, 1, 22, 30, tzinfo=UTC).timestamp())  # 00:30 in Vienna
    assert ing.day_of(late, "Europe/Vienna") == "2026-10-02"
    assert ing.day_of(late, "Europe/Vienna", "week") == "2026-09-28"  # that week's Monday


def test_timeline_pieces_add_up_to_the_explored_area(policy):
    fog = policy["fog"]
    day1 = int(datetime(2026, 10, 1, 10, tzinfo=UTC).timestamp())
    day2 = day1 + 86400
    a = LineString([(0, 0), (0, 1000)])
    b = LineString([(0, 500), (1000, 500)])  # crosses a: part of it was already explored
    edit = LineString([(5000, 0), (5000, 500)])  # hand-drawn: counts from the first day
    timed = [(day1, a), (day2, b), (None, edit)]
    days, final = ing.timeline(timed, fog, [], TL)
    assert [d for d, _, _ in days] == ["2026-10-01", "2026-10-02"]
    pieces = [p for _, p, _ in days]
    assert pieces[0].intersection(pieces[1]).area < 1  # no overlap
    assert shapely.union_all(pieces).symmetric_difference(final).area < 1  # nothing missing
    assert days[0][1].contains(Point(5000, 250))  # the hand-drawn line is there from day 1
    assert days[1][2] == pytest.approx(final.area)
    # the same as building it in one go, to within rounding
    assert final.area == pytest.approx(ing.explored_area([a, b, edit], fog).area, rel=0.005)


def test_timeline_output_has_only_dates(policy):
    fog = policy["fog"]
    t = int(datetime(2026, 10, 1, 10, 17, tzinfo=UTC).timestamp())
    line = ing.reproject(LineString([(LON0, LAT0), (LON0, LAT0 + 0.01)]), ing.TO_UTM)
    days, final = ing.timeline([(t, line)], fog, [], TL)
    fc = ing.fog_collection(final, BBOX, 4, days=days)
    tl = [f["properties"] for f in fc["features"] if f["properties"]["kind"] == "tl"]
    # without viewsheds: fog everywhere, the explored part only until its day
    assert sorted(tl, key=len) == [
        {"kind": "tl", "state": "fog"},
        {"kind": "tl", "state": "fog", "to": "2026-10-01"},
    ]
    assert fc["timeline"] == [{"day": "2026-10-01", "area_km2": pytest.approx(0.27, abs=0.05), "seen_km2": 0}]
    assert str(t) not in json.dumps(fc) and "10:17" not in json.dumps(fc)
    today, slider = ing.split_timeline(fc)
    assert {f["properties"]["kind"] for f in today["features"]} == {"fog", "explored"}
    assert today["timeline"] == fc["timeline"]
    assert [f["id"] for f in slider["features"]] == [0, 1]
