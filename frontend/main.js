import * as maplibregl from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import { Protocol } from "pmtiles";
import "./style.css";
import workerUrl from "maplibre-gl/dist/maplibre-gl-worker.mjs?url";

// Dev: Vite serves local tiles. Prod: use tiles from R2 bucket
const TILES = import.meta.env.DEV ? `${location.origin}/tiles` : "https://tiles.open-exposure.com";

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
  streets: {
    name: "Streets",
    style: "https://tiles.openfreemap.org/styles/liberty",
    thumb: "https://tile.openstreetmap.org/12/1235/1488.png",
  },
  topo: {
    name: "Topo",
    style: rasterStyle(
      "https://tile.opentopomap.org/{z}/{x}/{y}.png",
      "© OpenStreetMap contributors, SRTM | © OpenTopoMap (CC-BY-SA)",
      17,
    ),
    thumb: "https://tile.opentopomap.org/12/1235/1488.png",
  },
  satellite: {
    name: "Satellite",
    style: rasterStyle(
      "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}",
      "Imagery © Esri, Maxar, Earthstar Geographics",
      19,
    ),
    // Esri's URLs put y before x, so the numbers look swapped.
    thumb: "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/12/1488/1235",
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
const state = { region: "presidentials", basemap: "topo", opacity: 0.7 };

// ---- The map -------------------------------------------------------------------

const map = new maplibregl.Map({
  container: "map",
  style: BASEMAPS[state.basemap].style,
  center: REGIONS[state.region].center,
  zoom: REGIONS[state.region].zoom,
  hash: true, // keep the map position in the URL, so a view can be bookmarked
  maxPitch: 0, // start in 2D: camera points straight down (setDimension unlocks tilting)
});
map.addControl(new maplibregl.NavigationControl());
map.addControl(new maplibregl.ScaleControl());

// Add our layers on top of whatever basemap is loaded. Runs again after every basemap switch.
function addOverlays() {
  // Elevation tiles for 3D (free, 10 m in the US). setDimension turns it on and off.
  map.addSource("terrain", { type: "raster-dem", url: "https://tiles.mapterhorn.com/tilejson.json" });
  if (state.terrain) map.setTerrain(state.terrain);

  for (const layer of [...LAYERS].reverse()) {
    map.addSource(layer.id, {
      type: "raster",
      url: `pmtiles://${TILES}/${layer.id}.pmtiles`,
      tileSize: 256,
    });
    map.addLayer({
      id: layer.id,
      type: "raster",
      source: layer.id,
      layout: { visibility: layer.on ? "visible" : "none" },
      paint: { "raster-opacity": state.opacity, "raster-resampling": "nearest" }, // crisp pixels
    });
  }
}
map.on("style.load", addOverlays);

// Switching basemap = load the new basemap style; "style.load" then re-adds our layers.
function reload() {
  state.terrain = map.getTerrain(); // setStyle forgets 3D, so remember it (null = flat)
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

const layerBox = document.getElementById("layers");
for (const layer of LAYERS) {
  const div = document.createElement("div");
  div.className = "layer";
  div.innerHTML = `
    <label><input type="checkbox" ${layer.on ? "checked" : ""}>
      <span class="chip" style="background:${layer.chip}"></span> ${layer.name}</label>`;
  div.querySelector("[type=checkbox]").addEventListener("change", (e) => {
    layer.on = e.target.checked;
    map.setLayoutProperty(layer.id, "visibility", layer.on ? "visible" : "none");
  });
  layerBox.append(div);
}

// One opacity slider for all our layers. "input" fires continuously while dragging.
document.getElementById("opacity").addEventListener("input", (e) => {
  state.opacity = Number(e.target.value);
  for (const layer of LAYERS) map.setPaintProperty(layer.id, "raster-opacity", state.opacity);
});

// ---- Welcome + safety pop-up (first visit only) ----

const welcome = document.getElementById("welcome");

// localStorage = a small per-site store the browser keeps between visits.
// Rename the key if the warning text changes a lot, so everyone sees it once more.
if (!localStorage.getItem("welcome-seen")) welcome.showModal();
welcome.addEventListener("close", () => localStorage.setItem("welcome-seen", "yes"));

// A click lands on the <dialog> itself only outside its content box, i.e. on the dimmed backdrop.
welcome.addEventListener("click", (e) => {
  if (e.target === welcome) welcome.close();
});

document.getElementById("about").addEventListener("click", () => welcome.showModal());

// ---- Basemap switcher (bottom right): one square for each basemap that isn't showing ----

const basemapBox = document.getElementById("basemaps");

function drawBasemapButtons() {
  basemapBox.innerHTML = ""; // remove the old buttons
  for (const [key, basemap] of Object.entries(BASEMAPS)) {
    if (key === state.basemap) continue; // skip the one already on the map
    const button = document.createElement("button");
    button.style.backgroundImage = `url(${basemap.thumb})`;
    button.innerHTML = `<span>${basemap.name}</span>`;
    button.addEventListener("click", () => {
      state.basemap = key;
      reload();
      drawBasemapButtons(); // which basemaps count as "other" just changed
    });
    basemapBox.append(button);
  }
}
drawBasemapButtons();

// ---- Orbit: slowly circle the camera around the map centre (after a 3D search) ----

let orbiting = false; // is the camera currently circling?
let lastTime = 0; // time of the previous frame, in ms

function orbit(time) {
  if (!orbiting) return; // stopped: don't ask for another frame, so the loop ends
  if (lastTime) map.setBearing(map.getBearing() + (time - lastTime) * 0.006); // 0.006°/ms = 6°/s
  lastTime = time;
  requestAnimationFrame(orbit); // run orbit again just before the next screen redraw
}

function startOrbit() {
  orbiting = true;
  lastTime = 0; // the first frame only records the time
  requestAnimationFrame(orbit);
}

// Stop circling as soon as the user grabs, scrolls or touches the map.
for (const event of ["mousedown", "wheel", "touchstart"]) {
  map.on(event, () => (orbiting = false));
}

// ---- 2D / 3D switch (top right) ----

const dimensionButtons = document.querySelectorAll("#dimensions button");

function setDimension(is3d) {
  if (is3d) {
    map.setTerrain({ source: "terrain", exaggeration: 1 }); // bend the map over the elevation
    map.setMaxPitch(85); // allow tilting nearly to the horizon
    map.easeTo({ pitch: 60, duration: 1000 }); // tilt the camera over one second
  } else {
    orbiting = false;
    map.setTerrain(null); // flat map
    map.easeTo({ pitch: 0, duration: 1000 }); // back to looking straight down
    // Once level, lock tilting so dragging can't angle the camera in 2D.
    // (Skip if the user switched back to 3D before the animation finished.)
    map.once("moveend", () => {
      if (!map.getTerrain()) map.setMaxPitch(0);
    });
  }
  for (const button of dimensionButtons) {
    button.classList.toggle("active", (button.dataset.dimension === "3d") === is3d);
  }
}

for (const button of dimensionButtons) {
  button.addEventListener("click", () => setDimension(button.dataset.dimension === "3d"));
}

// ---- Search (OpenStreetMap's free Nominatim geocoder) ----

document.getElementById("search").addEventListener("submit", async (e) => {
  e.preventDefault();
  orbiting = false; // stop any orbit left over from a previous search
  const text = document.getElementById("search-text").value;
  const url = `https://nominatim.openstreetmap.org/search?format=json&limit=1&q=${encodeURIComponent(text)}`;
  const results = await (await fetch(url)).json();

  if (results.length == 0) {
    return alert("No place found. ");
  }

  const center = [Number(results[0].lon), Number(results[0].lat)];
  const in3d = map.getTerrain() !== null; // is 3D switched on?
  map.flyTo({ center, zoom: 13.5, pitch: in3d ? 60 : 0, bearing: in3d ? -20 : 0 });
  if (in3d) map.once("moveend", startOrbit); // when the flight ends, start circling
});