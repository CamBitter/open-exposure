"""Download AutoATES inputs for the Presidential Range, NH.

Usage: uv run ingest.py
Writes data/presidentials/inputs/
  dem.tif     USGS 3DEP elevation, 10 m, UTM 19N (server resamples its 1 m lidar for us)
  canopy.tif  NLCD 2021 tree canopy cover, 0-100 %, 30 m (AutoATES aligns it to the DEM)
"""
import urllib.request
from pathlib import Path

from osgeo import gdal
from pyproj import Transformer

gdal.UseExceptions()

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "data" / "presidentials" / "inputs"

# Area box in UTM 19N metres (EPSG:26919): Crawford Notch up to Mt Madison, ~17 x 21 km.
XMIN, YMIN, XMAX, YMAX = 306500, 4893600, 323100, 4914300
RES = 10  # metres per pixel

DEM_URL = (
    "https://elevation.nationalmap.gov/arcgis/rest/services/3DEPElevation/ImageServer/exportImage"
    f"?bbox={XMIN},{YMIN},{XMAX},{YMAX}&bboxSR=26919&imageSR=26919"
    f"&size={(XMAX - XMIN) // RES},{(YMAX - YMIN) // RES}"
    "&format=tiff&pixelType=F32&noData=-9999&interpolation=RSP_BilinearInterpolation&f=image"
)
CANOPY_LAYER = "mrlc_download__nlcd_tcc_conus_2021_v2021-4"  # NLCD tree canopy, CONUS Albers (EPSG:5070)


def canopy_url() -> str:
    # The canopy server wants the box in its own projection; add 1 km so it fully covers the DEM.
    to_albers = Transformer.from_crs(26919, 5070, always_xy=True)
    corners = [to_albers.transform(x, y) for x in (XMIN - 1000, XMAX + 1000) for y in (YMIN - 1000, YMAX + 1000)]
    xs, ys = zip(*corners)
    return (
        "https://www.mrlc.gov/geoserver/ows?service=WCS&version=2.0.1&request=GetCoverage"
        f"&coverageId={CANOPY_LAYER}&format=image/geotiff"
        f"&subset=X({min(xs):.0f},{max(xs):.0f})&subset=Y({min(ys):.0f},{max(ys):.0f})"
    )


def download(url: str, path: Path) -> None:
    print("downloading", path.name)
    urllib.request.urlretrieve(url, path)


def main() -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    download(DEM_URL, OUT / "dem.tif")

    raw = OUT / "canopy_raw.tif"
    download(canopy_url(), raw)
    # NLCD marks 0 % as "nodata", but 0 % is open terrain: exactly where avalanches start.
    # Copy it without a nodata value so AutoATES keeps those pixels.
    gdal.Translate(str(OUT / "canopy.tif"), str(raw), noData="none")
    raw.unlink()
    print("done:", OUT)


if __name__ == "__main__":
    main()
