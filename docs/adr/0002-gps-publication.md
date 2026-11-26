# 0002: Publishing GPS (OwnTracks) data

Status: draft. Molly reviews the map before the site goes live.

## Source

My phone logs to a self-hosted OwnTracks Recorder behind nginx basic auth. The site stays
static (0001), so the browser never sees the Recorder or its password:

- `pipeline/owntracks_client.py` reads the Recorder's `/api/0/locations` endpoint one month at
  a time. It asks only for `lat, lon, tst, acc, vel, motionactivities`, so addresses and
  Wi-Fi names never leave the server. Finished months are cached in `data/raw/owntracks/`
  (gitignored).
- Credentials (`OWNTRACKS_URL`, `OWNTRACKS_USER`, `OWNTRACKS_DEVICE`, `OWNTRACKS_PASSWORD`)
  live in `.env` locally (gitignored, see `.env.example`) and in GitHub repository secrets
  for CI.
- CI runs the pipeline every six hours and before each deploy, then builds and deploys the
  site. The generated file is gitignored, so location history never enters git history.

## What is published

Only `fog-<region>.geojson`. It holds the region's fog polygon, the explored-area polygon,
the explored area in km² and the build date. The rules are in `pipeline/privacy.yaml`:

- No points, timestamps, speeds, or counts of how often I was somewhere.
- Paths are buffered by 120 m and smoothed, so the map shows neighbourhoods, not routes.
- The newest 2 days are never used, so the map doesn't show where I am now.
- Fixes less accurate than 100 m are dropped. Jumps faster than 160 km/h (flights) and
  longer than 30 km or 6 hours are not joined up. Public transport does clear fog: iOS reports buses and cars as the
  same "automotive" activity, so both count.
- Coordinates are rounded to 6 decimals (about 0.1 m). This was 4 (about 10 m), but at
  that grid the date slider's pieces, which must share their edges exactly, opened
  hairline gaps in the fog. The rounding was never the real protection: the shapes come
  from 120 m buffers, 60 m smoothing and a 30 m terrain grid, so the extra decimals
  carry no GPS detail.
- Exclusion zones drop every fix inside a circle. A fogged gap in an otherwise explored
  street can itself hint at a place, so keep zones small and rely on the buffer.

## Timeline (on trial)

`timeline` in `privacy.yaml` adds a date slider: the map is split into pieces by the local
date (Europe/Vienna) each part was **first** explored, and (with the viewshed on) first
seen within each distance zone. Pieces carry only those dates. It publishes no times of
day, no later visits, and nothing from the last 2 days.

It still reveals more than the plain map:
- when I arrived (the first day) and roughly where I started from;
- which day I went where for the first time, for example the date of a hike;
- days with no new ground, which hint at trips away or quiet days.

Mitigations, if needed: `step: week` (weekly dates only), a longer `time_delay_days`, or
switching it off. Decide before the site goes live.

## What I could see

`fog.viewshed` in `privacy.yaml` adds a lighter fog over ground in sight of where I walked
(`pipeline/viewshed.py`; method in `pipeline/README.md`). It publishes three polygons, one
per distance zone, with their area, and (for the date slider) the first day each part was
seen within each zone. No viewpoints.

- Only walking fixes are viewpoints: not transport, not routed gaps.
- Habitual places (90 min or more at the same spot on 2 or more days: home, work) are
  never viewpoints, so the map doesn't show the view from my window.
- Exclusion zones and the 2-day delay apply before this step, as for everything else.
- The seen zones are much coarser than the explored corridor, so they add no location
  detail. A seen patch can hint at a viewpoint (the summit it was seen from), but every
  viewpoint is on a walk that is already shown as explored.

## Filling gaps

The phone logs sparsely, so consecutive fixes can be kilometres apart. Jumps over 300 m are
routed along OpenStreetMap (`pipeline/osm_graph.py`, downloaded once from Overpass and
cached; routing runs locally, so no location is sent to an outside service):

- One network for every mode: footpaths, trails and all roads except motorways (osmnx's
  "walk" network). Buses run on those roads. It lacks railways, motorways and, a known gap,
  ways tagged as cycleways, which include many shared foot and cycle paths in Salzburg.
  A route can then follow a parallel street. Downloading a wider network would fix that.
- Each fix joins the network at the nearest point on the nearest path, not the nearest
  junction (mountain trails can run a kilometre between junctions).
- A route is kept if it could be covered in the time between the fixes (walking 8 km/h,
  cycling 30, transit 160). Walking and cycling have no detour limit, because trails
  zig-zag. Transit must also stay within 1.6 times the straight line (or the straight
  line plus 500 m).
- A gap that can't be routed this way (mostly trains and motorways, which the network
  lacks) is joined with a straight line, so consecutive fixes are always connected.
- Routes are recomputed every run and never stored. They follow rule changes and leave
  nothing in git.

Hand corrections live in `pipeline/fog_edits*.geojson` (one or more files), which are
committed. `edit: "add"`
lines or areas clear fog, for example a hike the phone missed. `edit: "no-fill"` areas
remove routed gaps, for example a route over the wrong ridge. The file holds geometry only,
with no times.

## Later

Hike tracks need full-resolution lines for chosen days. That is a different trade-off and
gets its own decision. It will reuse `owntracks_client.py` and the monthly cache.
