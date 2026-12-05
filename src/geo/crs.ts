// Coordinate systems supported by SURVEY MATE. Definitions taken from the EPSG registry (via PROJ 9.8 / pyproj 3.8)
// and checked against Landgate's published project grid parameters and GOLA published values (see VALIDATION.md).
export type Datum = 'GDA94' | 'GDA2020'
export type CrsId =
  | 'PCG94' | 'PCG2020'
  | 'MGA94_49' | 'MGA94_50' | 'MGA94_51' | 'MGA94_52'
  | 'MGA2020_49' | 'MGA2020_50' | 'MGA2020_51' | 'MGA2020_52'
  | 'GDA94_LL' | 'GDA2020_LL'

export interface Crs {
  id: CrsId; label: string; short: string; datum: Datum; epsg: number
  projected: boolean; zone?: number; proj: string
  area: [number, number, number, number] // EPSG area of use: west, south, east, north (degrees)
  note?: string
}

const PCG = '+proj=tmerc +lat_0=0 +lon_0=115.816666666667 +k=0.99999906 +x_0=50000 +ellps=GRS80 +units=m +no_defs'
const utm = (z: number) => `+proj=utm +zone=${z} +south +ellps=GRS80 +units=m +no_defs`
const MGA_AREA: Record<number, [number, number, number, number]> = {
  49: [108.0, -37.84, 114.01, -10.72], 50: [114.0, -38.53, 120.01, -12.06],
  51: [120.0, -38.07, 126.01, -10.46], 52: [125.99, -37.38, 132.0, -9.1],
}
const PCG_AREA: [number, number, number, number] = [115.44, -33.42, 116.09, -31.33]
const PCG_NOTE = 'Perth area onshore, below 165 m AHD (Landgate project grid height limit).'

const list: Crs[] = [
  { id: 'PCG94', label: 'PCG94 – Perth Coastal Grid 1994 (GDA94)', short: 'PCG94', datum: 'GDA94', epsg: 10464, projected: true, proj: PCG + ' +y_0=3800000', area: PCG_AREA, note: PCG_NOTE },
  { id: 'PCG2020', label: 'PCG2020 – Perth Coastal Grid 2020 (GDA2020)', short: 'PCG2020', datum: 'GDA2020', epsg: 8031, projected: true, proj: PCG + ' +y_0=3900000', area: PCG_AREA, note: PCG_NOTE },
  ...[49, 50, 51, 52].map((z): Crs => ({ id: `MGA94_${z}` as CrsId, label: `MGA94 Zone ${z} (GDA94)`, short: `MGA94 z${z}`, datum: 'GDA94', epsg: 28300 + z, projected: true, zone: z, proj: utm(z), area: MGA_AREA[z] })),
  ...[49, 50, 51, 52].map((z): Crs => ({ id: `MGA2020_${z}` as CrsId, label: `MGA2020 Zone ${z} (GDA2020)`, short: `MGA2020 z${z}`, datum: 'GDA2020', epsg: 7800 + z, projected: true, zone: z, proj: utm(z), area: MGA_AREA[z] })),
  { id: 'GDA94_LL', label: 'GDA94 latitude / longitude', short: 'GDA94 lat/long', datum: 'GDA94', epsg: 4283, projected: false, proj: '+proj=longlat +ellps=GRS80 +no_defs', area: [93.41, -60.55, 173.34, -8.47] },
  { id: 'GDA2020_LL', label: 'GDA2020 latitude / longitude', short: 'GDA2020 lat/long', datum: 'GDA2020', epsg: 7844, projected: false, proj: '+proj=longlat +ellps=GRS80 +no_defs', area: [93.41, -60.55, 173.34, -8.47] },
]
export const CRS: Record<CrsId, Crs> = Object.fromEntries(list.map(c => [c.id, c])) as Record<CrsId, Crs>
export const CRS_LIST = list
export const PROJECTED = list.filter(c => c.projected)

export function inArea(c: Crs, lon: number, lat: number) {
  const [w, s, e, n] = c.area
  return lon >= w && lon <= e && lat >= s && lat <= n
}

/** MGA zone containing a longitude (WA spans zones 49–52). A suggestion only: the user must confirm. */
export const suggestZone = (lon: number) => Math.min(52, Math.max(49, Math.floor(lon / 6) + 31))

/** Which grids could plausibly produce these numbers. Never used to pick a system automatically. */
export function plausibleSystems(e: number, n: number): string[] {
  const out: string[] = []
  if (e > 160000 && e < 840000 && n > 6000000 && n < 9000000) out.push('MGA (zone unknown – zone is not visible from the numbers)')
  if (e > 0 && e < 100000 && n > 50000 && n < 500000) out.push('PCG94 or PCG2020 (the two overlap – northings differ by ~100 km offset plus the datum shift, so the ranges cannot be told apart reliably)')
  return out
}
