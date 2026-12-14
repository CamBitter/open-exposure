"""Turn every region's coloured AutoATES GeoTIFFs into one PMTiles file per layer.

Usage: uv run publish.py
Reads  data/<region>/rgb/<layer>_rgb.tif   (every region that has been run)
Writes frontend/public/tiles/<layer>.pmtiles   (all regions together in one file)
"""
import math
import sqlite3
import tempfile
from pathlib import Path

from osgeo import gdal
from pmtiles.convert import mbtiles_to_pmtiles

gdal.UseExceptions()

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "frontend" / "public" / "tiles"

# The layers the map shows (file names AutoATES gives its coloured outputs).
LAYERS = [
    "ates_class",
    "pra_binary_frequent",
    "pra_binary_extreme",
    "pra_continuous_frequent",
    "runout_alpha_frequent",
    "runout_alpha_extreme",
    "forest_canopy",
]

# Most detailed zoom level, the same for every region so their tiles merge cleanly.
# At zoom 14 a pixel is ~7-10 m on the ground, matching our 10 m AutoATES grid.
MAX_ZOOM = 14
# Web Mercator pixel size at MAX_ZOOM: the equator's length split into 2^zoom tiles of 256 px.
EARTH_RADIUS = 6378137  # metres (the WGS84 radius Web Mercator uses)
PIXEL_SIZE = 2 * math.pi * EARTH_RADIUS / (256 * 2**MAX_ZOOM)


def to_mbtiles(src: Path, dst: Path) -> None:
    """One region's GeoTIFF -> PNG map tiles in an MBTiles file (a small SQLite database)."""
    # Reproject to Web Mercator. Nearest neighbour keeps class colours exact (no blending).
    # Pixel size = PIXEL_SIZE makes GDAL tile it at exactly MAX_ZOOM.
    warped = gdal.Warp("", str(src), format="VRT", dstSRS="EPSG:3857", resampleAlg="near",
                       xRes=PIXEL_SIZE, yRes=PIXEL_SIZE)
    # Cut into PNG tiles (PNG keeps the transparent nodata area).
    ds = gdal.Translate(str(dst), warped, format="MBTiles", creationOptions=["TILE_FORMAT=PNG"])
    # Lower zoom levels (MAX_ZOOM-1 down to MAX_ZOOM-5), so the layer still shows when zoomed out.
    ds.BuildOverviews("NEAREST", [2, 4, 8, 16, 32])
    ds = None  # close = flush to disk


def merge(parts: list[Path], dst: Path) -> None:
    """Copy the tiles of every region's MBTiles into one, and widen its bounds to cover them all."""
    db = sqlite3.connect(dst)
    db.execute("CREATE TABLE tiles (zoom_level INTEGER, tile_column INTEGER, tile_row INTEGER, tile_data BLOB,"
               " UNIQUE (zoom_level, tile_column, tile_row))")
    db.execute("CREATE TABLE metadata (name TEXT, value TEXT)")
    west, south, east, north, minzoom, maxzoom = 180, 90, -180, -90, 99, 0
    for part in parts:
        db.execute("ATTACH ? AS part", (str(part),))
        # If two regions touch, they can share an edge tile; the later region wins there.
        db.execute("INSERT OR REPLACE INTO tiles SELECT * FROM part.tiles")
        meta = dict(db.execute("SELECT name, value FROM part.metadata"))
        w, s, e, n = map(float, meta["bounds"].split(","))
        west, south, east, north = min(west, w), min(south, s), max(east, e), max(north, n)
        minzoom, maxzoom = min(minzoom, int(meta["minzoom"])), max(maxzoom, int(meta["maxzoom"]))
        db.commit()
        db.execute("DETACH part")
    db.executemany("INSERT INTO metadata VALUES (?, ?)", [
        ("format", "png"), ("type", "overlay"),
        ("bounds", f"{west},{south},{east},{north}"),
        ("minzoom", str(minzoom)), ("maxzoom", str(maxzoom)),
    ])
    db.commit()
    db.close()


def main() -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    regions = sorted(p.parent.parent.name for p in (ROOT / "data").glob("*/rgb/ates_class_rgb.tif"))
    print("regions:", ", ".join(regions))
    for layer in LAYERS:
        with tempfile.TemporaryDirectory() as tmp:
            parts = []
            for region in regions:
                part = Path(tmp) / f"{region}.mbtiles"
                to_mbtiles(ROOT / "data" / region / "rgb" / f"{layer}_rgb.tif", part)
                parts.append(part)
            merged = Path(tmp) / "all.mbtiles"
            merge(parts, merged)
            mbtiles_to_pmtiles(str(merged), str(OUT / f"{layer}.pmtiles"), None)
        print("wrote", layer)


if __name__ == "__main__":
    main()
