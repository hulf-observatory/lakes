// Lake Atlas configuration.
// DATA_URL: the folder holding lakes.pmtiles, graph.json, rain.json and the rest (observatory-work/lakes/README.md).
// Live: the observatory server (obs-mumbai /srv/obs/www/lakes/). Local (dev-server.py): the same layout at /_data.
const LOCAL = ["localhost", "127.0.0.1"].includes(location.hostname);
export const DATA_URL = LOCAL ? `${location.origin}/_data` : "https://api.urbanobservatory.in/lakes";

// Basemap: OpenFreeMap Positron (free, no key). Our layers go under its labels. If the style cannot be fetched the
// OpenStreetMap raster is the base instead.
export const BASEMAP_STYLE = "https://tiles.openfreemap.org/styles/positron";
export const LABEL_FONT = ["Noto Sans Regular"];
export const BASES = {
  light: { label: "Light", style: true },
  streets: { label: "Streets", tiles: ["https://tile.openstreetmap.org/{z}/{x}/{y}.png"], maxzoom: 19,
             attribution: "© OpenStreetMap contributors" },
  satellite: { label: "Satellite", tiles: ["https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}"],
               maxzoom: 19, attribution: "Imagery © Esri" },
};

// Terrain for the hillshade and the 3D view (Mapzen terrain tiles on AWS Open Data, no key)
export const TERRAIN = { tiles: ["https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png"],
                         encoding: "terrarium", maxzoom: 15 };
export const EXAGGERATION = 3;

// Zoom and pan limits: Telangana, as in the other observatory map apps
export const MIN_ZOOM = 9;
export const MAX_ZOOM = 18;
export const MAX_BOUNDS = [[77.1, 15.7], [81.5, 20.05]];
export const HMDA_EXTENT = [78.0045, 16.9652, 79.0502, 17.8967];

// Rooftop harvest: share of the rain on a roof that can be collected (losses to evaporation and splash)
export const RUNOFF = 0.8;

// Story layers, read straight from the observatory's files on Source Cooperative (range requests, no tile server).
// GROUND: FABDEM ground height, terrarium-encoded. BUILT: the year each 10 m square was first built-up, red channel
// = year - 1980 (5 = 1985 or earlier ... 46 = first half of 2026), transparent = never built.
// Both are read from our own server, beside lakes.pmtiles: copies of the open files on Source Cooperative
// (hyderabad-urban-observatory/water-terrain and /built-up, release 2026-12-31), which answered slowly (0.5 to 3.7 s
// a piece) and told the browser to keep nothing. A new release there means new copies here.
export const GROUND = { url: `${DATA_URL}/elevation_terrain.pmtiles`, minzoom: 8, maxzoom: 12,
                        attribution: "Elevation: FABDEM V1-2, University of Bristol, CC BY-NC-SA 4.0" };
export const BUILT = { url: `${DATA_URL}/builtup_first_year_encoded.pmtiles`, minzoom: 8, maxzoom: 14,
                       bounds: [77.995119, 16.957718, 79.055986, 17.902873],
                       attribution: "Built-up: World Settlement Footprint, DLR and MindEarth, CC BY 4.0",
                       // five-year steps (the last one runs to July 2026), each with its red: light = older
                       steps: [1985, 1990, 1995, 2000, 2005, 2010, 2015, 2020, 2026],
                       reds: ["#FDD9C9", "#FCBBA1", "#FC9272", "#FB6A4A", "#EF3B2C", "#CB181D", "#A50F15", "#7F0A10", "#4D0008"] };
// TREES: green where a ~10 m square is 20% or more under trees 1 m or taller, more solid with more trees
// (observatory-work/lakes/pipeline/trees_web.py). It stops at the edge of the canopy files, about the HMDA area.
export const TREES = { url: `${DATA_URL}/trees.pmtiles`, minzoom: 8, maxzoom: 13,
                       attribution: "Trees: Meta and WRI canopy height, CC BY 4.0" };
export const WEATHER_RAIN_URL = "https://hyderabad.urbanobservatory.in/live/weather#s-rain";
