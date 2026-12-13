"""Turn AutoATES's coloured GeoTIFFs into PMTiles the frontend can show.

Usage: uv run publish.py connaught
Reads  data/<region>/rgb/*_rgb.tif
Writes frontend/public/tiles/<region>/<layer>.pmtiles
"""
import sys
import tempfile
from pathlib import Path

from osgeo import gdal
from pmtiles.convert import mbtiles_to_pmtiles

gdal.UseExceptions()

ROOT = Path(__file__).resolve().parents[1]


def to_pmtiles(src: Path, dst: Path) -> None:
    with tempfile.TemporaryDirectory() as tmp:
        mbtiles = Path(tmp) / "tiles.mbtiles"
        # Reproject to Web Mercator. Nearest neighbour keeps class colours exact (no blending).
        warped = gdal.Warp("", str(src), format="VRT", dstSRS="EPSG:3857",
                           resampleAlg="near")
        # Cut into PNG tiles (PNG keeps the transparent nodata area).
        ds = gdal.Translate(str(mbtiles), warped, format="MBTiles",
                            creationOptions=["TILE_FORMAT=PNG"])
        # Lower zoom levels, so the layer still shows when zoomed out.
        ds.BuildOverviews("NEAREST", [2, 4, 8, 16])
        ds = None  # close = flush to disk
        mbtiles_to_pmtiles(str(mbtiles), str(dst), None)


def main(region: str) -> None:
    src_dir = ROOT / "data" / region / "rgb"
    out_dir = ROOT / "frontend" / "public" / "tiles" / region
    out_dir.mkdir(parents=True, exist_ok=True)
    for src in sorted(src_dir.glob("*_rgb.tif")):
        layer = src.stem.removesuffix("_rgb")
        to_pmtiles(src, out_dir / f"{layer}.pmtiles")
        print("wrote", layer)


if __name__ == "__main__":
    main(sys.argv[1])
