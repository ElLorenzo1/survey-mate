// EPSG:8447 GDA94 -> GDA2020 conformal + distortion grid, WA subgrid WEST_DC5 (ICSM NAT_DC6, CC BY 4.0).
// Bilinear interpolation of node shifts, as PROJ hgridshift does. Validated against PROJ in test/transform.test.ts.
export interface GridMeta { west: number; north: number; res: number; cols: number; rows: number; version: string; sha256: string; grid: string }
export interface Grid { meta: GridMeta; lat: Float32Array; lon: Float32Array }

export function gridFromBytes(meta: GridMeta, shuffled: Uint8Array): Grid {
  const n = meta.cols * meta.rows * 2, raw = new Uint8Array(n * 4)
  if (shuffled.length !== raw.length) throw new Error('Transformation grid file is incomplete or corrupted.')
  for (let b = 0; b < 4; b++) for (let i = 0; i < n; i++) raw[i * 4 + b] = shuffled[b * n + i]
  const f = new Float32Array(raw.buffer) // little-endian host assumed (all current phones/PCs)
  return { meta, lat: f.subarray(0, n / 2), lon: f.subarray(n / 2) }
}

/** Grid covers lon 112.4..128.9 E, lat 35.55..13.35 S. */
export function inGrid(g: Grid, lon: number, lat: number) {
  const { west, north, res, cols, rows } = g.meta
  return lon >= west && lon <= west + (cols - 1) * res && lat <= north && lat >= north - (rows - 1) * res
}

/** Shift in degrees [dLon, dLat] at a GDA94 position. */
export function shiftAt(g: Grid, lon: number, lat: number): [number, number] {
  const { west, north, res, cols, rows } = g.meta
  let x = (lon - west) / res, y = (north - lat) / res
  let c = Math.floor(x), r = Math.floor(y)
  if (c === cols - 1) c--; if (r === rows - 1) r--
  const fx = x - c, fy = y - r
  const i = (rr: number, cc: number) => rr * cols + cc
  const bil = (a: Float32Array) =>
    a[i(r, c)] * (1 - fx) * (1 - fy) + a[i(r, c + 1)] * fx * (1 - fy) + a[i(r + 1, c)] * (1 - fx) * fy + a[i(r + 1, c + 1)] * fx * fy
  return [bil(g.lon) / 3600, bil(g.lat) / 3600]
}

export function forward(g: Grid, lon: number, lat: number): [number, number] {
  if (!inGrid(g, lon, lat)) throw new Error('Point is outside the WA conformal + distortion grid coverage.')
  const [dx, dy] = shiftAt(g, lon, lat)
  return [lon + dx, lat + dy]
}

/** GDA2020 -> GDA94: solve forward(p94) = p2020 by fixed-point iteration (as PROJ's inverse hgridshift). */
export function inverse(g: Grid, lon: number, lat: number): [number, number] {
  let x = lon, y = lat
  for (let k = 0; k < 20; k++) {
    if (!inGrid(g, x, y)) throw new Error('Point is outside the WA conformal + distortion grid coverage.')
    const [dx, dy] = shiftAt(g, x, y)
    const nx = lon - dx, ny = lat - dy
    if (Math.abs(nx - x) < 1e-12 && Math.abs(ny - y) < 1e-12) return [nx, ny]
    x = nx; y = ny
  }
  return [x, y]
}
