import { CrsId } from '../geo/crs'
import { HeightType } from '../model'
export type Provider = 'Landgate' | 'Main Roads WA'
export interface MarkCoord { crs: CrsId | string; e: number; n: number; status: 'published' | 'computed'; note?: string }
export interface Mark {
  key: string; provider: Provider; id: string; name: string; type: string // SSM, Benchmark, RM, RRM, ...
  status: string; statusDate?: string; statusUsable: boolean | null // null = unknown
  lon: number; lat: number; llDatum: 'GDA2020' | 'GDA94' // as published
  coords: MarkCoord[]
  height: { value: number; type: HeightType; datum: string; accuracy?: string; method?: string; date?: string } | null
  ellHeight?: { value: number; note?: string } | null
  uncertainty?: string; accuracy?: string; method?: string; coordDate?: string
  reportUrl?: string; reportKind?: string; diagramUrl?: string; diagramKind?: string
  attachments?: { name: string; url: string; type: string }[]
  parent?: { id: string; name: string }; rm?: { az?: number; azType?: string; dist?: number; distType?: string; dh?: number }
  notes: string[]; cautions: string[]
  sourceUrl: string; retrieved: string; licence: string
  dist?: number
}
export const statusUsable = (s: string): boolean | null => {
  const t = (s || '').toLowerCase()
  if (!t) return null
  if (/destroy|missing|not found|disturb|damag|unknown|unreliable|removed/.test(t)) return false
  if (/^located|found|good|intact/.test(t)) return true
  return null
}
