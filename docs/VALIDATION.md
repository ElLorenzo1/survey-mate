# Coordinate validation

Run: `npm test` (test/transform.test.ts). Reference values: `tools/make_fixtures.py`, generated with **PROJ 9.8.1 / pyproj 3.8.0** – the OSGeo reference implementation of the EPSG operations – using the official ICSM grid file. Points are random across WA (seed 42) inside each system's area of use.

## App engine
* Projections: proj4js 2.23 exact Transverse Mercator (Poder/Engsager), GRS80.
* GDA94 ↔ GDA2020: **EPSG:8447** (GDA94 to GDA2020 (2), conformal + distortion NTv2, version NAT_DC6 2017‑11‑20, Landgate's recommended method for WA). The WA subgrid `WEST_DC5` (112.4–128.9 °E, 13.35–35.55 °S, 0.015°) is copied unchanged from `au_icsm_GDA94_GDA2020_conformal_and_distortion.tif` (OSGeo/PROJ-data, CC BY 4.0) by `tools/make_grid.py`; SHA-256 of the float data is checked in the tests. Bilinear interpolation as PROJ `hgridshift`; inverse by iteration as PROJ.
* Optional **EPSG:8048** 7-parameter (coordinate-frame parameters, applied via proj4js position-vector convention with rotations negated).
* No fallback: a datum change with no chosen method, a missing grid, or a point outside grid coverage is an error.

## Results (5 Dec 2026)

| Test | Points | Reference | Max difference | Tolerance |
|---|---|---|---|---|
| GDA94→GDA2020 EPSG:8447 | 400 | PROJ hgridshift | 0.0001 mm | 1 mm |
| GDA2020→GDA94 EPSG:8447 inverse | 400 | PROJ inv hgridshift | 0.0001 mm | 1 mm |
| GDA94→GDA2020 EPSG:8048 | 200 | PROJ helmert | 0.099 mm | 1 mm |
| GDA2020→GDA94 EPSG:8048 inverse | 200 | PROJ inv helmert | 0.099 mm | 1 mm |
| MGA94 / MGA2020 zones 49, 50, 51, 52 projection | 8 × 60 | PROJ (EPSG:283xx/78xx) | 0.0000 mm | 1 mm |
| PCG94 (EPSG:10464) / PCG2020 (EPSG:8031) projection | 2 × 100 | PROJ | 0.0000 mm | 1 mm |
| PCG94 → PCG2020 via 8447 | 100 | PROJ chain | 0.0000 mm | 1 mm |
| PCG2020 → PCG94 via 8447 inverse | 100 | PROJ chain | 0.0001 mm | 1 mm |
| MGA94 z50 → MGA2020 z50 via 8447 | 100 | PROJ chain | 0.0001 mm | 1 mm |
| MGA2020 z51 → MGA94 z51 via 8447 inverse | 100 | PROJ chain | 0.0001 mm | 1 mm |
| MGA2020 z50 → PCG94 via 8447 inverse | 100 | PROJ chain | 0.0001 mm | 1 mm |

1 mm tolerance: coordinates are exported to 1 mm at most by default; both engines implement the same published algorithm, so any difference above numerical noise would mean a definition or implementation error.

## Independent official check (Landgate GOLA, GNANGARA 50, point 104997)
Same-datum projection of GOLA's published latitude/longitude reproduces GOLA's published grid values to < 0.6 mm (published to 1 mm):

| From (published) | To | GOLA published E, N | App |
|---|---|---|---|
| GDA2020 S31°47'13.72451" E115°49'24.71458" | PCG2020 | 50650.204, 381753.191 | ✓ |
| same | MGA2020 z50 | 388616.833, 6482554.781 | ✓ |
| GDA94 S31°47'13.77272" E115°49'24.67616" | PCG94 | 50649.193, 281751.706 | ✓ |
| same | MGA94 z50 | 388615.839, 6482553.286 | ✓ |

Information only (not a pass/fail test – Landgate states GDA94 and GDA2020 SSM values come from separate adjustments): GOLA PCG94 → PCG2020 with 8447 differs from GOLA's published PCG2020 by +3.8 mm E, +4.1 mm N; with 8048 by +2.3 mm, −0.1 mm.

## Other checks in the test suite
Same-system pass-through is bit-exact; datum change without method/grid refused; out-of-grid refused; PCG94→PCG2020 is not a fixed 100 000 m northing offset; wrong MGA zone triggers area-of-use warning; null heights stay null; 2D export writes no heights; leading-zero / alphanumeric IDs preserved; duplicates flagged; OCR letter/decimal issues flagged with suggestions only; CSV column order, delimiter, header and row counts; GOLA paste parser.

## Live site checks (05/12/2026, Chromium, 375 px phone view, https://ellorenzo1.github.io/survey-mate/)
* Browser fetches (CORS) OK: SLIP `/1` and `/62`, Main Roads Geodetic_Control_View, Nominatim.
* Mark search near Wanneroo returned 30 Landgate SSM/BM/RM results with status and AHD values.
* Grid served (5.96 MB) and used: GNANGARA 50, MGA94 z50 388615.839 6482553.286 → MGA2020 388616.837 6482554.786 via EPSG:8447. Landgate publishes 388616.833 6482554.781 (4–5 mm apart: Landgate's own adjustment vs the national grid model; PROJ gives the same as the app).
* Self-hosted OCR ran in the page: synthetic table read with exact digits. Found and fixed: two tightly spaced numbers were merged into one cell.

## Not yet checked
* Esri imagery with a real ArcGIS key (needs your own key).
* Import of an exported CSV into a real Captivate instrument.
* Against Landgate's Geodetic Calculator spreadsheet / GA online GDA94–GDA2020 service directly (not reachable from the build environment). PROJ uses the same ICSM grid; spot-check a few of your own points with GDAy or the GA service before relying on the app for production work.
* Points between 128.9 °E and the WA/NT border (129 °E) are outside the WA subgrid and are refused for EPSG:8447 (use 8048 or another tool).
