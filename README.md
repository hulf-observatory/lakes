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
| Story layers | FABDEM ground height and the built-up year tiles, read from our server beside `lakes.pmtiles` (`config.js` → `GROUND`, `BUILT`); copies of the open files on Source Cooperative, which was slow |
| Rain, every 15 min | `live-feed/lakes_rain.py` → `/srv/obs/www/lakes/rain.json` |
| nginx for the data | `observatory-work/server/api/nginx-obs-api.conf`, `location /lakes/` |

`config.js` → `DATA_URL` is the server on the live site and `/_data` on localhost.

## The cards and the stories (Jan 2027)

The map fills the page, cards float over it at the side and the page scrolls (`js/story.js`).

- **Cards** move up one after another as the page scrolls (`js/story.js`); the card that has crossed a line on the
  screen is the current one and the map shows only that card's layers.
- **Story | Map** switch at the bottom picks what scrolling does. Story: scrolling anywhere moves the cards (the
  map's scroll-zoom is off and a wheel listener scrolls the page); the map can still be dragged, zoomed with + and −
  and tapped to open a lake; on a touch screen one finger scrolls the cards. Map (`body.mapmode`): the cards step
  aside, the page does not scroll, and scrolling zooms the map. A one-line guide shows for a few seconds on each
  switch. Back to Story puts the map on the current card. No Cmd/Ctrl key anywhere.
- **Main page** (`/lakes/`), in order: search and lakes (lakes only on the map) · rain · rooftop harvest · how it
  works (elevation, drains) · built-up inside a lake (an example picked at random from lakes whose lake area is half
  or more built-up, "Another lake" picks again) · built-up inside all lake areas · built-up in a catchment (a random
  example, 60% or more built-up, seen at a tilt) · built-up in all catchments, by year.
- **A lake** (`?lake=<id>`) opens as its own dark-framed view: the lake, its FTL sheet (the link to HMDA's own
  PDF leads the factsheet's sources, in bold, and is not on the cards), catchment, elevation, drains, built-up in the catchment, trees (their own card, the map shows only the
  trees layer `trees.pmtiles`), lake area, rain and harvest, downstream, outlet, download. Built-up cards lead with
  the percentage, the area beside it. No satellite picture.
- **Story bar** (a lake's story): the Observatory mark (home; on a phone Home is in the menu), **← All lakes** (or
  the browser's Back) closes the story, the lake's name, and the site menu, which `js/story.js` moves in from the
  top bar.
- **Held cards:** a built-up card sits in a taller box (`.hold`) and is `position: sticky`: it stays put while the
  page scrolls through the box and the map steps from 1985 to 2026; the next card comes up only after 2026. On a
  phone it stops at 52% of the screen height so the map shows above it.
- **Full tank level** is shown as the sheet prints it. It leads the FTL card only when within 30 m of the ground
  height there; otherwise it is a row with a note (319 of 2,769 sheets: many use their own mark, e.g. 100.00 m). A
  level above 1,000 m is left out (Medchal Cheruvu, ftl_2308, reads 8072.30: the reading needs a look).
- **PDF, by form and email** (2 Jan 2027): "Get the lake factsheet (PDF)" opens the data request form with the lake chosen
  (`/data/request/?lake=<id>`). The emailed link (`?lake=<id>#pdf=<token>`) shows only a "Building your PDF" box
  (`js/pdf-box.js`): the PDF is made and downloads by itself, with a button in case the browser blocks that, and the atlas
  stays covered. The hidden map is always 1200 × 700, so the PDF is the same on every device. The foot of the PDF says when it was made and for which email address, which the page gets
  from our server with the token. Each request is recorded with the lake's name (repo `contribute-api`, `datareq.py`).
- **The PDF itself** (`js/pdf.js`, since 2 Jan 2027): one designed A4 page made on the
  device. The page is drawn on a canvas (name, map picture with a key map, four figures, the way from upstream down to the river, HMDA sheet rows, built-up
  bars, rain and harvest, sources, disclaimer) and wrapped as a one-page PDF with two links (this lake, HMDA's
  sheet). The key map's lines are in `js/key-map-lines.js`, made by `observatory-work/lakes/pipeline/keymap_lines.py`. No library, only the link's token is sent, to our own server. It says "lake extent" and leaves out the full tank level and
  the words FTL and bund. The browser's own print (Ctrl+P) still uses the print styles.
- **Get the data** (end card): opens `/data/request/` with five layers chosen (`DATA_FORM` in `js/story.js`; the
  form takes five at most). The lake outlines traced from HMDA's sheets are not offered.
- The page opens as soon as the lakes are drawn; ground colours and built-up load behind. Program files are
  fetched together (`modulepreload` in `index.html`).
- Card titles and buttons use the standard terms of `observatory-work/DESIGN-SYSTEM.md` section 9a.
- Built-up is one layer drawn by the graphics card: each piece of the year picture is rewritten once as "heights"
  (`builtyear://` in `js/map.js`) and a `color-relief` layer colours the steps reached so far, so changing the year
  loads nothing. Ground colours stop at HMDA on the main page; in a lake's story they cover the whole catchment.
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
