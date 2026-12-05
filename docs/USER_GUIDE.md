# SURVEY MATE – user guide

Open the site on your phone, tap **Job → New job**, give it a name and set the **target (export) system**. The job name and target show in the top bar.

## A. Find an SSM (e.g. near Pearsall)
1. **Map** (or Home → A). 🔍 Search → *Address / suburb* → “Pearsall” → pick the result, or *My current location*.
2. Choose radius **1 km**. Leave Landgate SSM/BM, RMs and Main Roads ticked.
3. Pins: **S** SSM, **BM** benchmark, **RM** Landgate reference mark, **RRM** Main Roads. Faded/✗ = destroyed, missing or disturbed.
4. Tap a result: status, height (AHD71), uncertainty, coordinates. *GOLA mark details* opens the official HTML report; *graphic summary* opens the scanned diagrams.
5. For official **PCG94**: open the GOLA report, select all, copy, tap *Paste GOLA report*, paste, *Read values*. The values are labelled “published (GOLA)”. Otherwise PCG94 is computed by the app via EPSG:8447 and labelled app-computed.
6. **+ Add to job**. Then **Export**.

## B. Find a Main Roads RRM
Search around a road location with only *Main Roads RRMs* ticked. Tap *Load reports* for the PDF. Set the export system to e.g. MGA2020 zone 50 (zone suggestion is shown – confirm it).

## C. Photograph a set-out table
Home → C. *Take photo* → rotate/straighten → drag a box round the table → *Extract*. Check column roles → *Review values*: fix or accept each flagged cell (tap **src** to see the original). Then confirm the **source system from the drawing's title block** (type where it is stated, optionally attach a photo of it) and height type → *Add points*. Export → choose target (e.g. PCG2020) and format.

## D. Prepare boundary points
Home → B. Type the address and tap **Show lots**: lot lines within about 150 m appear, the lot under the address pin in red. (Plan number and tap-the-map are under *Other ways to find*.) The red parcel is **indicative** map geometry – you can add its corners as *indicative reference points*; they never go into the set-out file. Upload survey plans, record document IDs and revisions, set the five status records, tick control marks, add field-control and check notes, then import the documented coordinate table with its source category.

## Scan fail-safe
Photos and scanned PDFs are read twice: a second, independent OCR pass (other contrast setting, other layout mode). Every cell where the two reads differ is flagged with the second value as a one-tap option; the Review header says how many cells disagree. PDF text layers and pasted text are exact text and are not re-read. Flagged rows that are added anyway stay "needs review" and are blocked from set-out export.

## E. Points without heights
Heights stay empty. A 3D preset blocks the export and offers **2D: ID,E,N** – no zero heights are ever written.

## Export presets (examples, 3 dp)
| Preset | Example line |
|---|---|
| ID,E,N,H (proposed default, comma, no header) | `101,50649.193,281751.706,77.480` |
| ID,E,N,H,Code | `101,50649.193,281751.706,77.480,PEG` |
| ID,N,E,H,Code | `101,281751.706,50649.193,77.480,PEG` |
| 2D: ID,E,N | `101,50649.193,281751.706` |

Also downloadable: `_metadata.txt` (systems, method, height datum, ID traceability, limitations – keep it out of the controller) and `_summary.html` (app-generated job summary).

## Leica Captivate import (short)
1. Make sure the Captivate job's coordinate system matches the export system (e.g. PCG94 or MGA2020 zone 50). The file name does not set it.
2. Copy the CSV to the controller (USB / SD / cloud).
3. *Jobs & Data → Import data → ASCII data* (menu names vary by version). Set delimiter, header lines (0 or 1), and column positions exactly as shown on the app's Export screen. Units metres.
4. Import, then check a few points against the app's preview.

## Moving between phone and PC
Data stays in each browser. Job → *Download job package* on one device, Job → *Import* on the other.
