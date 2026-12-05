// Survey-coordinate conversion. Projection conversions within one datum use proj4js (exact Transverse Mercator).
// GDA94 <-> GDA2020 needs an explicit operation: EPSG:8447 grid (Landgate recommended) or EPSG:8048 7-parameter.
import proj4 from 'proj4'
import { CRS, CrsId, Crs, inArea } from './crs'
import { Grid, forward, inverse } from './grid'

export type DatumOp = '8447' | '8048'
export const OPS: Record<DatumOp, { label: string; detail: string }> = {
  '8447': { label: 'EPSG:8447 conformal + distortion grid (Landgate recommended)', detail: 'GDA94 to GDA2020 (2), NTv2 grid NAT_DC6, WA subgrid WEST_DC5. Use for GDA94 coordinates tied to SSMs/local survey control.' },
  '8048': { label: 'EPSG:8048 7-parameter similarity (conformal only)', detail: 'GDA94 to GDA2020 (1). Suited to GDA94 data from CORS-based GNSS, or outside grid coverage. Does not model local GDA94 distortion.' },
}

// EPSG:8048 is published in coordinate-frame convention; proj4js +towgs84 uses position-vector, so rotations are negated.
const GDA94_8048 = '+proj=longlat +ellps=GRS80 +towgs84=0.06155,-0.01087,-0.04019,0.0394924,0.0327221,0.0328979,-0.009994 +no_defs'
const GDA2020_HUB = '+proj=longlat +ellps=GRS80 +towgs84=0,0,0,0,0,0,0 +no_defs'

export interface ConvResult { e: number; n: number; lon2020?: number; lat2020?: number; warnings: string[] }
export interface ConvRecord { from: CrsId; to: CrsId; kind: 'none' | 'projection' | 'datum'; op?: DatumOp; opText: string }

export function describe(from: CrsId, to: CrsId, op?: DatumOp): ConvRecord {
  const a = CRS[from], b = CRS[to]
  if (from === to) return { from, to, kind: 'none', opText: 'No conversion – coordinates preserved exactly as supplied.' }
  if (a.datum === b.datum) return { from, to, kind: 'projection', opText: `Projection conversion within ${a.datum} (no datum change): EPSG:${a.epsg} → EPSG:${b.epsg}.` }
  if (!op) throw new Error('Datum change GDA94 ↔ GDA2020 needs a chosen transformation method.')
  const dir = a.datum === 'GDA94' ? 'forward' : 'inverse'
  return { from, to, kind: 'datum', op, opText: `Datum transformation ${a.datum} → ${b.datum} (${dir}) using ${OPS[op].label}${op === '8447' ? ', grid version NAT_DC6' : ''}. EPSG:${a.epsg} → EPSG:${b.epsg}.` }
}

// Projection maths only: same GRS80 ellipsoid on both sides and no datum parameters, so no datum shift happens here.
const LL = '+proj=longlat +ellps=GRS80 +no_defs'
const toLL = (c: Crs, x: number, y: number): [number, number] => c.projected ? proj4(c.proj, LL, [x, y]) as [number, number] : [x, y]
const fromLL = (c: Crs, lon: number, lat: number): [number, number] => c.projected ? proj4(LL, c.proj, [lon, lat]) as [number, number] : [lon, lat]

/** Convert one horizontal position. Heights are never touched here. */
export function convert(x: number, y: number, from: CrsId, to: CrsId, op: DatumOp | undefined, grid: Grid | null): ConvResult {
  const a = CRS[from], b = CRS[to], warnings: string[] = []
  if (!Number.isFinite(x) || !Number.isFinite(y)) throw new Error('Missing or non-numeric coordinate.')
  let [lon, lat] = toLL(a, x, y)
  if (!inArea(a, lon, lat)) warnings.push(`Outside the documented area of use of ${a.short}.`)
  if (a.datum !== b.datum) {
    if (!op) throw new Error('Choose a GDA94 ↔ GDA2020 transformation method first.')
    if (op === '8447') {
      if (!grid) throw new Error('The EPSG:8447 transformation grid is not loaded. Nothing was converted (no fallback is applied).')
      ;[lon, lat] = a.datum === 'GDA94' ? forward(grid, lon, lat) : inverse(grid, lon, lat)
    } else {
      ;[lon, lat] = a.datum === 'GDA94'
        ? proj4(GDA94_8048, GDA2020_HUB, [lon, lat]) as [number, number]
        : proj4(GDA2020_HUB, GDA94_8048, [lon, lat]) as [number, number]
    }
  }
  if (!inArea(b, lon, lat)) warnings.push(`Outside the documented area of use of ${b.short}.`)
  const [e, n] = from === to ? [x, y] : fromLL(b, lon, lat)
  return { e, n, warnings }
}

/** Approximate GDA2020 lat/long for map display only (GDA94 shifted with EPSG:8048). Never used for survey output. */
export function displayLL(x: number, y: number, from: CrsId): [number, number] {
  const a = CRS[from]
  let [lon, lat] = toLL(a, x, y)
  if (a.datum === 'GDA94') [lon, lat] = proj4(GDA94_8048, GDA2020_HUB, [lon, lat]) as [number, number]
  return [lon, lat]
}
