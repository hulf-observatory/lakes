# Lake Atlas — Hyderabad

Where each lake's water comes from, what is built on that land, where the water goes, and how much rain fell on its
catchment, told as a story the map follows as you scroll. Live at
**https://hyderabad.urbanobservatory.in/lakes/** (GitHub Pages, deploy = push to `main`). The old address
`lakeatlas.hyderabad.urbanobservatory.in` is held by the redirect repo `to-lakeatlas`.

Fully static, no build step, no database. Restyled to the observatory design system (`observatory-work/DESIGN-SYSTEM.md`).

## Where things live

| Piece | Where |
|---|---|
| App (this repo) | `index.html`, `config.js`, `css/`, `js/`, `vendor/` (MapLibre 5, PMTiles, Lato, Outfit) |
| Data, ~35 MB | obs-mumbai `/srv/obs/www/lakes/` → `https://api.urbanobservatory.in/lakes/` |
| Data build | `observatory-work/lakes/build.py` (README there); story figures `pipeline/story_stats.py` → `story.json` |
| Story layers | FABDEM ground height and the built-up year tiles, read straight from Source Cooperative (`config.js` → `GROUND`, `BUILT`) |
| Rain, every 15 min | `live-feed/lakes_rain.py` → `/srv/obs/www/lakes/rain.json` |
| nginx for the data | `observatory-work/server/api/nginx-obs-api.conf`, `location /lakes/` |

`config.js` → `DATA_URL` is the server on the live site and `/_data` on localhost.

## The cards and the stories (Jan 2027)

The map fills the page, cards float over it at the side and the page scrolls (`js/story.js`).

- **Main page** (`/lakes/`) is HMDA's story: search and the lakes, elevation, drains, built-up growth (added to the
  map five years at a time, in reds), rain, rooftop harvest. The map follows each card.
- **A lake** (`?lake=<id>`) opens as its own dark-framed view with the same flow: the lake, its FTL sheet (where HMDA
  has one, with a link to HMDA's own PDF), catchment, elevation (FABDEM colours), drains, built-up in the catchment,
  built-up inside the lake area (on a satellite picture), rain and harvest, downstream, outlet, and "Download this
  story as a PDF" (the browser's print, with a picture of the map). **Start again** (or the browser's Back) closes it.
- Plain scrolling anywhere, over the map too, moves the story. The map can still be moved: drag to pan, Cmd or Ctrl +
  scroll to zoom, two fingers on a phone (MapLibre's `cooperativeGestures`); the next card puts the view back.
- Built-up is one layer drawn by the graphics card: each piece of the year picture is rewritten once as "heights"
  (`builtyear://` in `js/map.js`) and a `color-relief` layer colours the steps reached so far, so changing the year
  loads nothing. Ground colours stop at HMDA on the main page; in a lake's story they cover the whole catchment.
- The main page's Lakes card draws every catchment outline; its Drains card adds network figures worked out in the
  browser from `graph.json` (`networkStats` in `js/network.js`).
- Opening a story greys the page out under "Loading the map" until the first view's tiles are in (15 s at most).
- Card titles and buttons use the standard terms of `observatory-work/DESIGN-SYSTEM.md` section 9a.
- The built-up, roads, trees, ground and FTL-sheet figures come from `story.json`. Without it those cards are left
  out and everything else still works, so the app can be pushed before the data is on the server.
- `js/panel.js` now holds only the rain and harvest sections.

## How a click works

- **Lake:** `js/network.js` walks `graph.json` (each lake's one step downstream) to find the lakes upstream and the
  chain down to the river; `js/map.js` highlights them by filtering the layers of `lakes.pmtiles` on those lake ids
  (catchments, streams, paths, lakes). `js/rain.js` adds up `rain.json` with the Thiessen weights.
- **Anywhere else:** `js/grid.js` finds the nearest cell of the precomputed grid, which names the lake (or river)
  downhill.
- `?lake=ftl_2876` opens a lake's story, `?pt=lng,lat` a spot (its lake's story, or a card at the top of the main
  page). The old `?story=city` address opens the main page.

`js/place-search.js` is a fourth copy of the shared place search (maps viewer, City Timeline, Accessibility Atlas);
keep it identical to the others.

## Local

```bash
python3 dev-server.py            # http://127.0.0.1:8127/, launch entry `lakes`
node check/check.mjs --url http://127.0.0.1:8127/ --shots /tmp/lakes-shots
```

`dev-server.py` serves `observatory-data/lake/output/lakes/` at `/_data/`; rain falls back to
`observatory-data/lake/working/rain-dev.json` (Feb–Oct 2026).

## History

Built in 2026 and run by Amruth Kiran on his server until Nov 2026, from `amruthkiran94/hyderabad-urban-observatory`
(`lake atlas/`), with an Express API over PostGIS. This repo answers the same questions from files. Rain is now
counted per 08:30–08:30 rain day; the old API took each calendar day's highest running total, which counted most
rain on two days (Lake 929, Aug 2026: 271.9 mm there, 160.8 mm here). Analytics moved from Umami to the
observatory's visit counter (`visits.js`, no cookies, no IPs). Address search moved from Nominatim (whose policy
forbids search-as-you-type) to the shared Photon place search.
