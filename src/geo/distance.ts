// Ground distance between two lat/longs on GRS80 using local radii of curvature at the mid-latitude.
// Error well under 1 mm per km for the 0–10 km search radii used here. For sorting/searching only.
const A = 6378137, F = 1 / 298.257222101, E2 = F * (2 - F)
export function distM(lon1: number, lat1: number, lon2: number, lat2: number) {
  const r = Math.PI / 180, phi = ((lat1 + lat2) / 2) * r
  const s = Math.sin(phi), w = Math.sqrt(1 - E2 * s * s)
  const M = A * (1 - E2) / (w * w * w), N = A / w
  return Math.hypot((lat2 - lat1) * r * M, (lon2 - lon1) * r * N * Math.cos(phi))
}
export function bbox(lon: number, lat: number, radius: number): [number, number, number, number] {
  const dLat = radius / 110540, dLon = radius / (111320 * Math.cos(lat * Math.PI / 180))
  return [lon - dLon * 1.01, lat - dLat * 1.01, lon + dLon * 1.01, lat + dLat * 1.01]
}
export function inPolygon(lon: number, lat: number, poly: [number, number][]) {
  let ins = false
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i], [xj, yj] = poly[j]
    if ((yi > lat) !== (yj > lat) && lon < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) ins = !ins
  }
  return ins
}
