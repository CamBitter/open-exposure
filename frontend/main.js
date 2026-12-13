import * as maplibregl from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import { Protocol } from "pmtiles";
import "./style.css";

// Teach MapLibre to read "pmtiles://" URLs (one file, fetched in small pieces).
const protocol = new Protocol();
maplibregl.addProtocol("pmtiles", protocol.tile);

const REGION = "connaught";

const map = new maplibregl.Map({
  container: "map",
  style: "https://tiles.openfreemap.org/styles/liberty", // free OSM basemap, no API key
  center: [-117.56, 51.3], // Connaught Creek, Rogers Pass
  zoom: 12,
});

map.addControl(new maplibregl.NavigationControl());
map.addControl(new maplibregl.ScaleControl());

map.on("load", () => {
  map.addSource("ates_class", {
    type: "raster",
    url: `pmtiles://${location.origin}/tiles/${REGION}/ates_class.pmtiles`,
    tileSize: 256,
  });
  map.addLayer({
    id: "ates_class",
    type: "raster",
    source: "ates_class",
    paint: { "raster-opacity": 0.7, "raster-resampling": "nearest" }, // crisp pixels
  });
});
