# Waypoint Wrangler

A browser-based waypoint converter and interactive map built for hang gliding, paragliding, and sailplane pilots. All parsing, conversion, and map rendering happens locally in your browser—waypoint files never leave your device.

**Use it here:** https://kinghaigy.github.io/Waypoint-Wrangler/

> **Note:** This project was completely vibe-coded with AI.

## Features

- **Bidirectional conversion** between 9 waypoint formats:
  - **GPX** (`.gpx`) — Garmin, Flymaster, Skytraxx, XCTrack
  - **SeeYou CUP** (`.cup`) — XCSoar, LK8000, Flymaster, XCTrack, Skytraxx
  - **OziExplorer WPT** (`.wpt`) — Flymaster, Skytraxx, legacy GPS units
  - **FormatGEO WPT** (`.wpt`) — GPSDump, Flytec, Bräuniger
  - **CompeGPS WPT** (`.wpt`) — Flytec, Bräuniger, GPSDump
  - **WinPilot / Cambridge DAT** (`.dat`) — XCSoar, LK8000, Naviter
  - **KML** (`.kml`) — Google Earth
  - **GeoJSON** (`.geojson`)
  - **CSV** (`.csv`)
- **Multi-file merging:** Load multiple files to combine them into a single waypoint set.
- **Interactive map:** Keyless Dark (OpenStreetMap), Terrain (OpenTopoMap), and Satellite (Esri) layers, with waypoint labels that fade in as you zoom in (~80 km view width).
- **Mobile-friendly:** Swipeable/tappable bottom sheet and responsive dark UI.

## Limitations

- **Format-specific fields:** Converting from SeeYou `.cup` to other formats and back drops CUP-only metadata (`style`, `country`, `rwdir`, `rwlen`, `freq`) and resets `code` to the first 8 characters of `name`.
- **Coordinate & elevation rounding:**
  - `.cup` and `.dat` use `DDMM.mmm` / `DD:MM.mmm` (0.001′ resolution, ~1.3 m max 2D shift).
  - `.gpx`, `.kml`, `.csv`, and OziExplorer `.wpt` write 6 decimal degrees (~0.08 m max 2D shift).
  - OziExplorer `.wpt` rounds elevation to whole feet; WinPilot `.dat` rounds elevation to whole metres (and writes `0M` when elevation is missing).
- **Name sanitization:** CompeGPS replaces spaces in waypoint names with `_`; OziExplorer and WinPilot replace `,` with spaces; CSV/CUP replace `"` with `'`.
- **Browser-only / external map tiles:** Map tiles require an internet connection to load from OpenStreetMap, OpenTopoMap, or Esri; waypoint conversion itself works offline once the page is loaded.
