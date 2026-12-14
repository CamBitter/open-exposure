#!/bin/sh

set -e
cd "$(dirname "$0")"

for f in public/tiles/*.pmtiles; do
  npx wrangler r2 object put "open-exposure-tiles/$(basename "$f")" --file="$f" --remote
done
