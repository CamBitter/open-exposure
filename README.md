# open-exposure

A free web map of avalanche terrain: start zones, runout and ATES terrain ratings,
computed with [AutoATES v3.0](https://github.com/AutoATES/autoATES-v3.0-issw).

> Not a forecast. ATES describes the terrain, not today's conditions. Always check the
> local avalanche bulletin.

## Run it

```bash
# 1. Compute (Python, uv)
cd compute
uv run ingest.py presidentials    # download elevation + tree canopy (regions are listed in ingest.py)
uv run main.py presidentials      # run AutoATES  → data/presidentials/
uv run publish.py                 # all regions → one map-tile file per layer in frontend/public/tiles/

# 2. View (Vite + MapLibre)
cd ../frontend
npm install
npm run dev                       # open the printed localhost address
```

`connaught` (Connaught Creek, BC) also works, using the AutoATES workshop data cloned
next to this repo (`../issw2026-autoates-workshop`).

## Layout

- `compute/` downloads data, runs AutoATES and turns the results into PMTiles.
- `frontend/` is the map: a sidebar for region, basemap (streets / topo / satellite) and layers.

## Credits

- **AutoATES v3.0** (MIT), copied into `compute/autoates/`. See its `LICENSE` and `UPSTREAM.md`.
- **AvaFrame / com4FlowPy** (EUPL-1.2) for avalanche runout, installed as a dependency.
- **Elevation:** USGS 3D Elevation Program (public domain).
- **Tree canopy:** NLCD 2021 Tree Canopy Cover, USDA Forest Service / MRLC (public domain).
- **Basemaps:** OpenFreeMap / OpenStreetMap contributors, OpenTopoMap (CC-BY-SA), Esri World Imagery.
