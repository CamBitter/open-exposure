"""Run AutoATES on one region.

Usage: uv run main.py connaught       (workshop test data, Rogers Pass BC)
       uv run main.py presidentials   (run ingest.py first)
Writes data/<region>/ (GeoTIFFs; coloured copies in data/<region>/rgb/)
"""
import os
import sys
from pathlib import Path

from autoates.comAutoATES.comAutoATES import load_config, runAutoATES

ROOT = Path(__file__).resolve().parents[1]                # open-exposure/
WORKSHOP = ROOT.parent / "issw2026-autoates-workshop"
DEFAULT_CONFIG = Path(__file__).parent / "autoates" / "comAutoATES" / "autoATESCfg.ini"


def connaught_config():
    cfg_path = WORKSHOP / "config" / "autoATESCfg_workshop.ini"
    os.chdir(WORKSHOP)                                     # its input paths are relative to here
    return load_config(cfg_path), cfg_path


def presidentials_config():
    # AutoATES default settings (western Canada calibration); we only set the paths.
    cfg = load_config(DEFAULT_CONFIG)
    inputs = ROOT / "data" / "presidentials" / "inputs"
    cfg["Input"]["dem_path"] = str(inputs / "dem.tif")
    cfg["Input"]["forest_canopy_path"] = str(inputs / "canopy.tif")
    cfg["General"]["aoi_path"] = ""                        # no outline: use the whole DEM rectangle
    return cfg, DEFAULT_CONFIG


REGIONS = {"connaught": connaught_config, "presidentials": presidentials_config}


def main(region: str) -> None:
    cfg, cfg_path = REGIONS[region]()
    cfg["General"]["working_dir"] = str(ROOT / "data" / region)
    result = runAutoATES(config=cfg, config_path=cfg_path)
    print("status:", result.get("status"))


if __name__ == "__main__":
    main(sys.argv[1])
