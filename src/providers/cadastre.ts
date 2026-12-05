// Landgate public cadastre: geometry only (LGATE-001, no lot attributes) and plan extents (LGATE-284).
// Lot attributes (LGATE-217) are a paid subscription and are NOT used. All geometry here is INDICATIVE.
import { query, esc } from './arcgis'
import { LANDGATE } from './landgate'

export interface Parcel { key: string; rings: [number, number][][]; retrieved: string; source: string }
export interface PlanExtent { plan: string; label: string; status: string; fieldRecords?: string; rings: [number, number][][] }

export async function parcelsNear(lon: number, lat: number, r = 60): Promise<Parcel[]> {
  const dLat = r / 110540, dLon = r / (111320 * Math.cos(lat * Math.PI / 180))
  const q = await query('Landgate cadastre', LANDGATE.cadastre, [], { bbox: [lon - dLon, lat - dLat, lon + dLon, lat + dLat], inSR: 7844, outSR: 7844, max: 200 })
  const retrieved = new Date().toISOString()
  return q.features.filter(f => f.geometry?.rings).map((f, i) => ({ key: 'P' + (f.attributes?.objectid ?? i), rings: f.geometry.rings, retrieved, source: 'Landgate Cadastre (No Attributes) LGATE-001' }))
}

export async function findPlan(text: string): Promise<PlanExtent[]> {
  const m = /^\s*([A-Za-z]{1,3})\s*0*(\d+)\s*$/.exec(text)
  if (!m) throw new Error('Enter a plan like “DP 36352”, “P 12345” or “SP 5678”.')
  const id = `${m[1].toUpperCase()}${m[2].padStart(8, '0')}`
  const q = await query('Landgate plan extents', LANDGATE.plans, ['plan_identifier'], { where: `plan_identifier='${esc(id)}'`, outSR: 7844, max: 20 })
  return q.features.map(f => ({ plan: f.attributes.plan_identifier, label: f.attributes.label_text, status: f.attributes.status, fieldRecords: f.attributes.field_records, rings: f.geometry?.rings ?? [] }))
}
