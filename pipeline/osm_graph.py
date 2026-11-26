"""OpenStreetMap routing graphs for filling gaps in the GPS track (owntracks_ingest.py).

One network for the region's bbox (regions.json), downloaded once from Overpass with
osmnx, projected to UTM 33N and cached in ../data/raw/osm/ as a compact .npz file
(gitignored; in CI, cached by actions/cache and refreshed monthly):

  foot     everything a pedestrian may use (osmnx "walk"): footways, paths, tracks,
           steps, hiking trails and all roads except motorways and expressways

It is used for every gap, including bus and train trips: buses run on the same
roads, and a train route is usually close enough to a road at the map's 120 m buffer.
On the November 2026 data, 424 of 613 transit gaps routed this way. Railways could
be added later as a small separate download for the rest.

Routing runs locally: no location is ever sent to an outside routing service.

Usage:
  uv run osm_graph.py              # download whatever isn't cached yet
  uv run osm_graph.py --refresh    # download again
"""

from __future__ import annotations

import _env  # noqa: F401  (must precede pyproj)

# isort: split
import argparse
import json
import sys
import time
from itertools import pairwise
from pathlib import Path

import networkx as nx
import numpy as np
import osmnx as ox
import requests
import shapely
from scipy.sparse import csr_matrix
from scipy.sparse.csgraph import dijkstra
from shapely import STRtree
from shapely.geometry import LineString, Point
from shapely.ops import substring

HERE = Path(__file__).resolve().parent
CACHE_DIR = HERE.parent / "data" / "raw" / "osm"
UTM_33N = "EPSG:32633"
KINDS = ("foot",)
#: A fix further than this from the network isn't routed
MAX_SNAP_M = 300
RETRIES = 3


def region_bbox(name: str = "salzburg") -> tuple[float, float, float, float]:
    return tuple(json.loads((HERE / "regions.json").read_text(encoding="utf-8"))[name]["bbox"])


def download(kind: str, bbox) -> nx.MultiDiGraph:
    ox.settings.log_console = False
    ox.settings.requests_timeout = 600
    # osmnx caches raw Overpass responses in ./cache by default; keep them out of the repo
    ox.settings.cache_folder = str(CACHE_DIR / "overpass")
    # Smaller Overpass queries (500 km² instead of 2,500): big ones get dropped mid-download
    ox.settings.max_query_area_size = 500 * 1000 * 1000
    if kind != "foot":
        raise ValueError(f"unknown network {kind!r}")
    G = ox.graph_from_bbox(bbox, network_type="walk", retain_all=True)
    return ox.project_graph(G, to_crs=UTM_33N)


def download_with_retries(kind: str, region: str) -> nx.MultiDiGraph:
    t0 = time.time()
    print(f"downloading OSM {kind} graph for {region} (Overpass, can take minutes)...", file=sys.stderr)
    # Overpass sometimes drops long downloads; finished pieces are cached, so a retry resumes
    for attempt in range(1, RETRIES + 1):
        try:
            G = download(kind, region_bbox(region))
            break
        except (requests.ConnectionError, requests.Timeout) as e:
            if attempt == RETRIES:
                raise
            print(f"  attempt {attempt} failed ({e.__class__.__name__}); retrying in 60 s", file=sys.stderr)
            time.sleep(60)
    print(
        f"  {kind}: {len(G):,} nodes, {G.number_of_edges():,} edges, {time.time() - t0:.0f} s",
        file=sys.stderr,
    )
    return G


class Router:
    """Shortest paths on one network (metres, UTM 33N), treated as undirected: walkers
    use both directions, and a bus's one-way detours don't matter at the map's scale.

    Stored as arrays: node coordinates, edges (u, v, length) and each edge's shape,
    which runs from u to v.
    """

    def __init__(self, xy, u, v, length, geom_offsets, geom_xy):
        self.xy, self.u, self.v, self.length = xy, u, v, length
        self.geom_offsets, self.geom_xy = geom_offsets, geom_xy
        n = len(xy)
        rows, cols = np.concatenate([u, v]), np.concatenate([v, u])
        self.weights = csr_matrix((np.concatenate([length, length]), (rows, cols)), shape=(n, n))
        ids = np.arange(1, len(u) + 1)
        self.edge_index = csr_matrix((np.concatenate([ids, ids]), (rows, cols)), shape=(n, n))
        # Every edge's shape as a line (u -> v), for snapping points onto the nearest edge
        parts, owners = [], []
        for e in range(len(u)):
            lo, hi = geom_offsets[e], geom_offsets[e + 1]
            parts.append(geom_xy[lo:hi] if hi - lo >= 2 else np.array([xy[u[e]], xy[v[e]]]))
            owners.append(np.full(len(parts[-1]), e))
        self.lines = shapely.linestrings(np.concatenate(parts), indices=np.concatenate(owners))
        self.edge_tree = STRtree(self.lines)

    @classmethod
    def from_graph(cls, G: nx.MultiGraph | nx.MultiDiGraph) -> Router:
        index = {node: i for i, node in enumerate(G.nodes)}
        xy = np.array([(G.nodes[n]["x"], G.nodes[n]["y"]) for n in G.nodes], dtype=np.float64)
        best: dict[tuple[int, int], tuple[float, object]] = {}
        for a, b, data in G.edges(data=True):
            i, j = index[a], index[b]
            if i == j:
                continue
            key = (i, j) if i < j else (j, i)
            length = float(data.get("length", 0.0))
            if key not in best or length < best[key][0]:
                best[key] = (length, data.get("geometry"))
        u = np.array([k[0] for k in best], dtype=np.int32)
        v = np.array([k[1] for k in best], dtype=np.int32)
        length = np.array([max(b[0], 0.01) for b in best.values()], dtype=np.float64)
        offsets, coords = [0], []
        for (i, _), (_, geom) in best.items():
            if geom is not None:
                c = list(geom.coords)
                start, end = np.asarray(c[0]), np.asarray(c[-1])
                if np.hypot(*(start - xy[i])) > np.hypot(*(end - xy[i])):
                    c.reverse()  # store every shape running from u
                coords.extend(c)
            offsets.append(len(coords))
        geom_xy = np.array(coords, dtype=np.float64).reshape(-1, 2)
        return cls(xy, u, v, length, np.array(offsets, dtype=np.int64), geom_xy)

    def save(self, path: Path) -> None:
        np.savez_compressed(
            path,
            xy=self.xy,
            u=self.u,
            v=self.v,
            length=self.length.astype(np.float32),
            geom_offsets=self.geom_offsets,
            geom_xy=self.geom_xy.astype(np.float32),
        )

    @classmethod
    def load(cls, path: Path) -> Router:
        d = np.load(path)
        return cls(
            d["xy"],
            d["u"],
            d["v"],
            d["length"].astype(np.float64),
            d["geom_offsets"],
            d["geom_xy"].astype(np.float64),
        )

    def snap(self, p: tuple[float, float]) -> tuple[int, float, float]:
        """Nearest point on the network: (edge, distance along it from u, distance away).

        Snapping to the nearest edge, not the nearest junction, matters on trails: a
        mountain path can run a kilometre between junctions."""
        pt = Point(p)
        (e,), (d,) = self.edge_tree.query_nearest(pt, return_distance=True, all_matches=False)
        return int(e), float(self.lines[e].project(pt)), float(d)

    def edge_coords(self, a: int, b: int) -> list[tuple[float, float]]:
        """Shape of the edge between nodes a and b, running from a to b."""
        e = int(self.edge_index[a, b]) - 1
        lo, hi = self.geom_offsets[e], self.geom_offsets[e + 1]
        if lo == hi:
            return [tuple(self.xy[a]), tuple(self.xy[b])]
        c = [tuple(p) for p in self.geom_xy[lo:hi]]
        return c if self.u[e] == a else c[::-1]

    def route(self, a, b, max_m: float = np.inf) -> LineString | None:
        """Shortest route between two points (metres), or None if either is off the
        network or there is no route shorter than max_m.

        Each point joins the network partway along its nearest edge, then the route
        leaves that edge through whichever end (u or v) gives the shortest total.
        """
        (ea, ta, da), (eb, tb, db) = self.snap(a), self.snap(b)
        if max(da, db) > MAX_SNAP_M:
            return None
        la, lb = self.lines[ea], self.lines[eb]
        if ea == eb:  # both on the same edge: just follow it
            if abs(tb - ta) > max_m:
                return None
            return LineString([tuple(a), *substring(la, ta, tb).coords, tuple(b)])

        # leave edge a via u or v, enter edge b via u or v
        starts = [(int(self.u[ea]), ta, 0.0), (int(self.v[ea]), la.length - ta, la.length)]
        ends = [(int(self.u[eb]), tb, 0.0), (int(self.v[eb]), lb.length - tb, lb.length)]
        dist, pred = dijkstra(
            self.weights,
            directed=False,
            indices=[s[0] for s in starts],
            return_predecessors=True,
            limit=max_m,
        )
        best = None
        for i, (sn, s_off, s_pos) in enumerate(starts):
            for tn, t_off, t_pos in ends:
                total = s_off + dist[i, tn] + t_off
                if np.isfinite(total) and total <= max_m and (best is None or total < best[0]):
                    best = (total, i, sn, s_pos, tn, t_pos)
        if best is None:
            return None
        _, i, sn, s_pos, tn, t_pos = best
        nodes = [tn]
        while nodes[-1] != sn:
            nodes.append(int(pred[i, nodes[-1]]))
        nodes.reverse()
        coords = [tuple(a), *substring(la, ta, s_pos).coords]
        for x, y in pairwise(nodes):
            coords.extend(self.edge_coords(x, y))
        coords.extend(substring(lb, t_pos, tb).coords)
        coords.append(tuple(b))
        return LineString(coords)


def load_router(kind: str, region: str = "salzburg", refresh: bool = False) -> Router:
    """Router for a cached network, downloading it first if needed.

    The cache is a compact .npz (only what routing needs; loads in seconds), not the
    full osmnx graph. A .graphml left by an older version is converted once.
    """
    npz = CACHE_DIR / f"{region}-{kind}.npz"
    graphml = npz.with_suffix(".graphml")
    if npz.exists() and not refresh:
        return Router.load(npz)
    if graphml.exists() and not refresh:
        print(f"converting {graphml.name} to {npz.name} (once)...", file=sys.stderr)
        G = ox.load_graphml(graphml)
    else:
        G = download_with_retries(kind, region)
    router = Router.from_graph(G)
    del G
    CACHE_DIR.mkdir(parents=True, exist_ok=True)
    router.save(npz)
    graphml.unlink(missing_ok=True)
    print(f"  -> {npz.name} ({npz.stat().st_size // 2**20} MB)", file=sys.stderr)
    return router


def main():
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("--refresh", action="store_true")
    a = p.parse_args()
    for kind in KINDS:
        router = load_router(kind, refresh=a.refresh)
        print(f"{kind}: {len(router.xy):,} nodes, {len(router.u):,} edges", file=sys.stderr)


if __name__ == "__main__":
    main()
