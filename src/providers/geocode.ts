// OpenStreetMap Nominatim (free; usage policy: max 1 request/second, no autocomplete, attribution). Locates a place only.
let last = 0
export interface Place { name: string; lon: number; lat: number }
export async function geocode(q: string): Promise<Place[]> {
  const wait = 1100 - (Date.now() - last); if (wait > 0) await new Promise(r => setTimeout(r, wait)); last = Date.now()
  const p = new URLSearchParams({ q: q + ', Western Australia', format: 'jsonv2', countrycodes: 'au', limit: '6', viewbox: '112.5,-13.5,129.1,-35.3', bounded: '1' })
  const r = await fetch('https://nominatim.openstreetmap.org/search?' + p, { headers: { 'Accept-Language': 'en-AU' } })
  if (!r.ok) throw new Error('Place search (OpenStreetMap Nominatim) is unavailable right now.')
  return (await r.json()).map((x: any) => ({ name: x.display_name, lon: +x.lon, lat: +x.lat }))
}
