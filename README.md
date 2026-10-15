# Alpine to Algorithm

An interactive, scrollytelling ePortfolio for the Copernicus Master in Digital Earth
(GeoData Science & AI4EO): Cape Town → Salzburg → Brittany.

## Layout

| Path | Purpose |
|------|---------|
| `app/` | The website (Vite + React + TypeScript + MapLibre) |
| `pipeline/` | Offline Python data processing (DEM bands, GPS sanitising, tiles) |
| `data/raw/` | Source data. **Gitignored, never deployed** (OwnTracks files live here) |
| `data/processed/` | Pipeline output that the app may consume |
| `docs/adr/` | Architecture decision records |

## Principle

The app only consumes static, already-processed assets. Anything heavy or
sensitive happens in `pipeline/`, never in the browser.

## Getting started

```bash
cd app
npm install
npm run dev        # http://localhost:5173
npm run typecheck
npm test
npm run build
```

Pipeline (later): `cd pipeline && uv sync`.
