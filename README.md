# SURVEY MATE

Mobile-first web app for Western Australian surveying prep: find Landgate SSMs/BMs/RMs and Main Roads RRMs on a map, read their published values and official reports, convert between PCG94 / PCG2020 / MGA94 / MGA2020 (zones 49–52), turn photographed or PDF coordinate tables into checked points, record boundary set-out preparation, and export Leica Captivate-ready CSV.

Static site – no backend, no accounts, no paid APIs. Runs in phone and desktop browsers over HTTPS.

## Run locally
```
npm install
npm test          # coordinate validation + CSV/OCR-review tests
npm run dev       # http://localhost:5173
npm run build     # static site in dist/
```
Node 20+. `npm run build` copies the self-hosted OCR (tesseract.js) and PDF (pdf.js) worker files into `public/`.

## Deploy free (GitHub Pages)
1. Push to a GitHub repository (GitHub Free needs the repository to be **public** for Pages).
2. Settings → Pages → Source: **GitHub Actions**. `.github/workflows/pages.yml` tests, builds and deploys on every push to `main`.
3. Site URL: `https://<user>.github.io/<repo>/` (HTTPS, works on phone without your PC).

GitHub Pages limits: site ≤ 1 GB, soft 100 GB/month bandwidth, 10 builds/hour. This app is ~35 MB including OCR data and the transformation grid (both downloaded only when first needed).

## Data sources and access (checked 5 Dec 2026)
| Source | Use | Access | Licence / terms |
|---|---|---|---|
| Landgate SLIP `Property_and_Planning/MapServer/1` (LGATE-076 SSM/BM), `/62` (LGATE-199 RMs) | mark search, GDA2020/MGA2020 + AHD values, status | free, no key, CORS-enabled ArcGIS REST, 10 000 record server cap (app pages at 500) | **Landgate SLIP Personal Use Licence: personal, non-commercial use unless Landgate agrees in writing** |
| Landgate GOLA `getpointinfo` / `stationsummary` | official HTML report & scanned graphic summaries (TIF) | free web pages, no API/CORS – opened in new tab; text can be pasted into the app to bring in published MGA94/PCG94/PCG2020 | Landgate |
| Landgate `/2` (LGATE-001 cadastre, no attributes), `/135` (LGATE-284 plan extents) | indicative parcel shapes, plan lookup | free | Personal Use Licence. Attributed cadastre LGATE-217 (lot numbers) is **paid** – not used |
| Main Roads WA `Geodetic_Control_View/FeatureServer/0` | RRMs: MGA94/MGA2020/project-zone values, AHD, PDF attachments | free, no key, 2 000 record cap | **CC BY 4.0** |
| ICSM GDA94→GDA2020 grid (EPSG:8447, via OSGeo/PROJ-data) | datum transformation | bundled | CC BY 4.0 |
| OpenStreetMap tiles + Nominatim | street map, place search | free, no key; light use, ≤1 req/s | ODbL, attribution shown |
| Esri World Imagery | satellite layer | free tier (2M tiles/month) with **your own** ArcGIS Location Platform key entered in Settings | Esri terms, attribution shown |

No Google APIs are used; “Open in Google Maps” / “Directions” are plain Google Maps URLs.

## Implemented
* Find marks: phone location, address/suburb, mark name/number, entered coordinate (any supported system), tapped pin, map view, drawn polygon; radii 250 m–5 km + custom; Landgate SSM/BM/RM and Main Roads RRM, kept distinct; filters (type, status, height, published system); map + synced list + expandable bottom sheet; destroyed/missing marks marked ✗ and blocked from export until excluded or reviewed.
* Map: OSM street map, Esri imagery (with key), labels toggle, phone location + accuracy circle, search circle, scale bar, north arrow, fit, centre on me.
* Mark detail: status/date, published coordinates by system, AHD heights, uncertainty, cautions, GOLA report/diagram links, Main Roads PDF attachments, Google Maps links using the GDA2020 display position, GOLA paste-in for official GDA94-adjustment values.
* Conversions: PCG94, PCG2020, MGA94/2020 zones 49–52, GDA94/GDA2020 lat/long; EPSG:8447 (default) or 8048 chosen explicitly; area-of-use warnings; same-system pass-through; published value preferred over computed; heights untouched. See `docs/VALIDATION.md`.
* Scan: camera, gallery/screenshot, PDF (text layer first, OCR fallback, page choice), pasted text; rotate/straighten/crop/contrast; OCR in a Web Worker; column mapping; per-cell flags (lookalike letters, separators, decimals, digit count, minus, swapped E/N, duplicates, repeated rows, gaps, missing cells, low OCR confidence) with suggestions never auto-applied; original image snippet per cell; row exclusion; coordinate-system evidence required; map plausibility preview.
* Boundary prep: plan/address/map lot finding with INDICATIVE geometry, separate reference export, survey-plan uploads with document ID/revision, five independent status records, control-mark association, field-control / independent-check / review notes, import of documented coordinate tables by source category.
* Export: presets (default proposed: ID,E,N,H, comma, no header, 3 dp), custom column order, delimiter, header, decimals, .csv/.txt, renumbering with traceability, saved presets, plain-text preview, field positions, blocking checks, metadata file, app-generated job summary, phone share sheet.
* Jobs: browser storage, documents, notes, export history, job package export/import, delete.

## Known limitations
* **Landgate data licence is personal/non-commercial.** For work use, get Landgate's written OK (licensing@landgate.wa.gov.au) or a commercial licence.
* GOLA values for MGA94/PCG94 are not available by API – paste the GOLA page (button in mark detail) or the app computes them (labelled app-computed).
* Lot numbers and original survey plans/records are not free – upload authorised copies.
* Satellite imagery needs your own free Esri key; imagery date is not shown by the tile service.
* Main Roads service does not publish physical status (shown as unknown).
* Captivate point-ID length limit (warning at > 30 characters) and import menu names were not confirmed from Leica documentation – check on the controller.
* No vertical datum conversion (heights are preserved and labelled only). No offline mode. No account sync.
