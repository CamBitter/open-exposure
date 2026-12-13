import * as maplibregl from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import { Protocol } from "pmtiles";
import "./style.css";
import workerUrl from "maplibre-gl/dist/maplibre-gl-worker.mjs?url";

// MapLibre parses vector tiles in a background worker and finds it next to its own file.
// Vite moves that file during dev, so point MapLibre at the worker explicitly.
maplibregl.setWorkerUrl(workerUrl);

// Teach MapLibre to read "pmtiles://" URLs (one file, fetched in small pieces).
const protocol = new Protocol();
maplibregl.addProtocol("pmtiles", protocol.tile);

// ---- What can be shown -------------------------------------------------------

// Places to jump to. Every layer file holds all regions, so this is just a list of map positions.
const REGIONS = {
  presidentials: { name: "Presidential Range, NH", center: [-71.3, 44.27], zoom: 12 },
  colorado_i70: { name: "I-70 corridor, CO", center: [-105.9, 39.66], zoom: 11 },
  connaught: { name: "Connaught Creek, BC", center: [-117.56, 51.3], zoom: 12 },
};

// A basemap made of plain image tiles (used for topo + satellite).
function rasterStyle(tiles, attribution, maxzoom) {
  return {
    version: 8,
    sources: { base: { type: "raster", tiles: [tiles], tileSize: 256, attribution, maxzoom } },
    layers: [{ id: "base", type: "raster", source: "base" }],
  };
}

const BASEMAPS = {
  streets: { name: "Streets", style: "https://tiles.openfreemap.org/styles/liberty" },
  topo: {
    name: "Topo (contours)",
    style: rasterStyle(
      "https://tile.opentopomap.org/{z}/{x}/{y}.png",
      "© OpenStreetMap contributors, SRTM | © OpenTopoMap (CC-BY-SA)",
      17,
    ),
  },
  satellite: {
    name: "Satellite",
    style: rasterStyle(
      "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}",
      "Imagery © Esri, Maxar, Earthstar Geographics",
      19,
    ),
  },
};

// AutoATES layers, top of the list = drawn on top. `id` = the .pmtiles file name.
// `chip` = a CSS colour or gradient matching AutoATES's own palette.
const LAYERS = [
  { id: "pra_binary_frequent", name: "Start zones (typical)", chip: "#00b2a9", on: false },
  { id: "pra_binary_extreme", name: "Start zones (infrequent)", chip: "#ff1493", on: false },
  { id: "ates_class", name: "ATES terrain rating", chip: "linear-gradient(90deg,#90ef98,#00adff,#f15393,#b400ff)", on: true },
  { id: "pra_continuous_frequent", name: "Start zone likelihood", chip: "linear-gradient(90deg,#ffe94a,#f26419,#c51b8a,#4a0072)", on: false },
  { id: "runout_alpha_frequent", name: "Runout reach (typical)", chip: "linear-gradient(90deg,#2b83ba,#f1f9bb,#dd3227)", on: false },
  { id: "runout_alpha_extreme", name: "Runout reach (infrequent)", chip: "linear-gradient(90deg,#2b83ba,#f1f9bb,#dd3227)", on: false },
  { id: "forest_canopy", name: "Forest canopy", chip: "linear-gradient(90deg,#f7fcb9,#41ab5d,#004529)", on: false },
];
for (const layer of LAYERS) layer.opacity = 0.7;

const state = { region: "presidentials", basemap: "streets" };

// ---- The map -------------------------------------------------------------------

const map = new maplibregl.Map({
  container: "map",
  style: BASEMAPS[state.basemap].style,
  center: REGIONS[state.region].center,
  zoom: REGIONS[state.region].zoom,
  hash: true, // keep the map position in the URL, so a view can be bookmarked
});
map.addControl(new maplibregl.NavigationControl());
map.addControl(new maplibregl.ScaleControl());

// Add our layers on top of whatever basemap is loaded. Runs again after every basemap switch.
function addOverlays() {
  for (const layer of [...LAYERS].reverse()) {
    map.addSource(layer.id, {
      type: "raster",
      url: `pmtiles://${location.origin}/tiles/${layer.id}.pmtiles`,
      tileSize: 256,
    });
    map.addLayer({
      id: layer.id,
      type: "raster",
      source: layer.id,
      layout: { visibility: layer.on ? "visible" : "none" },
      paint: { "raster-opacity": layer.opacity, "raster-resampling": "nearest" }, // crisp pixels
    });
  }
}
map.on("style.load", addOverlays);

// Switching basemap = load the new basemap style; "style.load" then re-adds our layers.
function reload() {
  map.setStyle(BASEMAPS[state.basemap].style);
}

// ---- The sidebar ---------------------------------------------------------------

const regionSelect = document.getElementById("region");
for (const [key, region] of Object.entries(REGIONS)) {
  regionSelect.add(new Option(region.name, key));
}
regionSelect.addEventListener("change", () => {
  state.region = regionSelect.value;
  map.flyTo({ center: REGIONS[state.region].center, zoom: REGIONS[state.region].zoom });
});

const basemapBox = document.getElementById("basemaps");
for (const [key, basemap] of Object.entries(BASEMAPS)) {
  const label = document.createElement("label");
  label.innerHTML = `<input type="radio" name="basemap" ${key === state.basemap ? "checked" : ""}> ${basemap.name}`;
  label.querySelector("input").addEventListener("change", () => {
    state.basemap = key;
    reload();
  });
  basemapBox.append(label);
}

const layerBox = document.getElementById("layers");
for (const layer of LAYERS) {
  const div = document.createElement("div");
  div.className = "layer";
  div.innerHTML = `
    <label><input type="checkbox" ${layer.on ? "checked" : ""}>
      <span class="chip" style="background:${layer.chip}"></span> ${layer.name}</label>
    <input type="range" min="0" max="1" step="0.05" value="${layer.opacity}">`;
  div.querySelector("[type=checkbox]").addEventListener("change", (e) => {
    layer.on = e.target.checked;
    map.setLayoutProperty(layer.id, "visibility", layer.on ? "visible" : "none");
  });
  div.querySelector("[type=range]").addEventListener("input", (e) => {
    layer.opacity = Number(e.target.value);
    map.setPaintProperty(layer.id, "raster-opacity", layer.opacity);
  });
  layerBox.append(div);
}
