"""Run AutoATES on the Connaught Creek workshop data."""
import os
from pathlib import Path

from autoates.comAutoATES.comAutoATES import load_config, runAutoATES

ROOT = Path(__file__).resolve().parents[1]                # open-exposure/
WORKSHOP = ROOT.parent / "issw2026-autoates-workshop"
CONFIG = WORKSHOP / "config" / "autoATESCfg_workshop.ini"
OUTPUT = ROOT / "data" / "connaught"


def main() -> None:
    cfg = load_config(CONFIG)
    cfg["General"]["working_dir"] = str(OUTPUT)           # write into our data/, not the workshop repo
    os.chdir(WORKSHOP)                                    # the config's input paths are relative to here
    result = runAutoATES(config=cfg, config_path=CONFIG)
    print("status:", result.get("status"))
    for step, minutes in result.get("_step_times", {}).items():
        print(f"  {step}: {minutes} min")


if __name__ == "__main__":
    main()
