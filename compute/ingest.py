"""Download AutoATES inputs for a US region (national datasets, so any box in the lower 48 works).

Usage: uv run ingest.py presidentials
Writes data/<region>/inputs/
  dem.tif     USGS 3DEP elevation, 10 m, local UTM zone (server resamples its lidar for us)
  canopy.tif  NLCD 2021 tree canopy cover, 0-100 % (30 m source), on the same 10 m grid
"""
import sys
import tempfile
import urllib.request
from pathlib import Path

from osgeo import gdal
from pyproj import Transformer

gdal.UseExceptions()

ROOT = Path(__file__).resolve().parents[1]
RES = 10        # metres per pixel
CHUNK = 2000    # pixels per DEM download (bigger requests time out on the 3DEP server)

# Regions: (west, south, east, north) in degrees longitude/latitude.
REGIONS = {
    "presidentials": (-71.42, 44.17, -71.22, 44.36),   # Presidential Range, NH (~17 x 21 km)
    "colorado_i70": (-106.25, 39.45, -105.70, 39.85),  # Berthoud, Loveland, Vail passes (~47 x 44 km)
}

CANOPY_LAYER = "mrlc_download__nlcd_tcc_conus_2021_v2021-4"  # NLCD tree canopy, CONUS Albers (EPSG:5070)


def utm_epsg(lon: float) -> int:
    """NAD83 / UTM zone for a longitude (zone 19 = NH, 13 = Colorado, 12 = Utah)."""
    return 26900 + int((lon + 180) // 6) + 1


def utm_box(west, south, east, north, epsg):
    """The lat/lon box in UTM metres, snapped outwards to whole pixels."""
    to_utm = Transformer.from_crs(4326, epsg, always_xy=True)
    xs, ys = zip(*[to_utm.transform(x, y) for x in (west, east) for y in (south, north)])
    snap = lambda v, up: (int(v // RES) + up) * RES
    return snap(min(xs), 0), snap(min(ys), 0), snap(max(xs), 1), snap(max(ys), 1)


def download(url: str, path: Path) -> None:
    print("downloading", path.name)
    urllib.request.urlretrieve(url, path)


def download_dem(box, epsg, out: Path, tmp: Path) -> None:
    """Download the DEM in CHUNK-sized squares, then stitch them into one GeoTIFF."""
    xmin, ymin, xmax, ymax = box
    step = CHUNK * RES
    chunks = []
    for x in range(xmin, xmax, step):
        for y in range(ymin, ymax, step):
            x1, y1 = min(x + step, xmax), min(y + step, ymax)
            path = tmp / f"dem_{x}_{y}.tif"
            download(
                "https://elevation.nationalmap.gov/arcgis/rest/services/3DEPElevation/ImageServer/exportImage"
                f"?bbox={x},{y},{x1},{y1}&bboxSR={epsg}&imageSR={epsg}"
                f"&size={(x1 - x) // RES},{(y1 - y) // RES}"
                "&format=tiff&pixelType=F32&noData=-9999&interpolation=RSP_BilinearInterpolation&f=image",
                path,
            )
            chunks.append(str(path))
    mosaic = gdal.BuildVRT("", chunks)  # a virtual "all chunks side by side" raster
    gdal.Translate(str(out), mosaic, creationOptions=["COMPRESS=DEFLATE", "TILED=YES"])


def download_canopy(box, epsg, out: Path, tmp: Path) -> None:
    xmin, ymin, xmax, ymax = box
    # The canopy server wants the box in its own projection; add 1 km so it fully covers the DEM.
    to_albers = Transformer.from_crs(epsg, 5070, always_xy=True)
    xs, ys = zip(*[to_albers.transform(x, y) for x in (xmin - 1000, xmax + 1000) for y in (ymin - 1000, ymax + 1000)])
    raw = tmp / "canopy_raw.tif"
    download(
        "https://www.mrlc.gov/geoserver/ows?service=WCS&version=2.0.1&request=GetCoverage"
        f"&coverageId={CANOPY_LAYER}&format=image/geotiff"
        f"&subset=X({min(xs):.0f},{max(xs):.0f})&subset=Y({min(ys):.0f},{max(ys):.0f})",
        raw,
    )
    # Put the canopy on exactly the DEM's grid (AutoATES only does this when given an outline).
    warped = gdal.Warp("", str(raw), format="MEM", dstSRS=f"EPSG:{epsg}", resampleAlg="near",
                       outputBounds=box, xRes=RES, yRes=RES)
    # Write a plain copy: no colour table, and no nodata value. NLCD marks 0 % as "nodata",
    # but 0 % is open terrain, exactly where avalanches start, so it must stay a real value.
    dst = gdal.GetDriverByName("GTiff").Create(
        str(out), warped.RasterXSize, warped.RasterYSize, 1, gdal.GDT_Byte, ["COMPRESS=DEFLATE"])
    dst.SetGeoTransform(warped.GetGeoTransform())
    dst.SetProjection(warped.GetProjection())
    dst.GetRasterBand(1).WriteArray(warped.ReadAsArray())
    dst = None  # close = save


def main(region: str) -> None:
    west, south, east, north = REGIONS[region]
    epsg = utm_epsg((west + east) / 2)
    box = utm_box(west, south, east, north, epsg)
    out = ROOT / "data" / region / "inputs"
    out.mkdir(parents=True, exist_ok=True)
    print(f"{region}: EPSG:{epsg}, {(box[2] - box[0]) // RES} x {(box[3] - box[1]) // RES} px")
    with tempfile.TemporaryDirectory() as tmp:
        download_dem(box, epsg, out / "dem.tif", Path(tmp))
        download_canopy(box, epsg, out / "canopy.tif", Path(tmp))
    print("done:", out)


if __name__ == "__main__":
    main(sys.argv[1])
