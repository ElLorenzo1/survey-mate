// Parses text the user copies from a Landgate GOLA "Mark Details" page (getpointinfo). GOLA has no CORS-enabled API,
// so the user opens the official page and pastes it here. Only the main mark (before "RM Info") is read.
export interface GolaValues { pointNo?: string; values: { crs: string; e: number; n: number; label: string }[]; heights: { h: number; datum: string }[] }
const num = (s: string) => parseFloat(s)
function after(text: string, marker: RegExp) {
  const m = marker.exec(text); if (!m) return null
  const rest = text.slice(m.index)
  const E = /Easting\s*\(m\)\s*:\s*(-?\d+\.\d+)/.exec(rest), N = /Northing\s*\(m\)\s*:\s*(-?\d+\.\d+)/.exec(rest), Z = /Zone\s*:\s*(\d{2})/.exec(rest)
  return E && N ? { e: num(E[1]), n: num(N[1]), zone: Z ? +Z[1] : undefined } : null
}
export function parseGola(text: string): GolaValues {
  const out: GolaValues = { values: [], heights: [] }
  const db = /Database number\s*:\s*(\d+)/.exec(text); if (db) out.pointNo = db[1]
  // Split into datum blocks; each block runs until its RM section.
  const blocks = text.split(/(?=Horizontal datum\s*:\s*GDA(?:2020|94))/).slice(1)
  for (const raw of blocks) {
    const b = raw.split(/RM Info/)[0]
    const datum = /GDA2020/.test(b.slice(0, 40)) ? '2020' : '94'
    const mga = after(b, new RegExp(`MGA${datum} Coordinates`))
    if (mga?.zone) out.values.push({ crs: `MGA${datum}_${mga.zone}`, e: mga.e, n: mga.n, label: `GOLA MGA${datum} zone ${mga.zone}` })
    const pcg = after(b, new RegExp(`PCG${datum}\\b`))
    if (pcg) out.values.push({ crs: `PCG${datum}`, e: pcg.e, n: pcg.n, label: `GOLA PCG${datum}` })
    const h = /Vertical datum\s*:\s*(\S+)[\s\S]*?Height \(m\)\s*:\s*(-?\d+\.\d+)/.exec(b)
    if (h && !out.heights.length) out.heights.push({ h: num(h[2]), datum: h[1] })
  }
  return out
}
