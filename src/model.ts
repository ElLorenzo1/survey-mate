import { CrsId } from './geo/crs'
import { DatumOp } from './geo/transform'

export type HeightType = 'AHD' | 'ELLIPSOIDAL' | 'LOCAL' | 'UNKNOWN'
export const HEIGHT_LABEL: Record<HeightType, string> = {
  AHD: 'AHD (orthometric)', ELLIPSOIDAL: 'Ellipsoidal (not AHD)', LOCAL: 'Local / arbitrary RL', UNKNOWN: 'Unknown height datum',
}
/** Where a coordinate came from. Kept visible everywhere; never upgraded automatically. */
export type SourceCat = 'published' | 'computed' | 'transcribed' | 'user-table' | 'documented-calc' | 'indicative-map'
export const SOURCE_LABEL: Record<SourceCat, string> = {
  published: 'Published by provider',
  computed: 'Computed by this app',
  transcribed: 'Transcribed from uploaded document',
  'user-table': 'Coordinate table supplied by user',
  'documented-calc': 'Calculated from documented survey information',
  'indicative-map': 'INDICATIVE cadastral map geometry – not for set-out',
}

export interface Coord { crs: CrsId; e: number; n: number; cat: SourceCat; ref: string }

export interface Point {
  uid: string
  pid: string // point ID exactly as in source – always a string
  exportId?: string // deliberate renumbering; pid kept for traceability
  coords: Coord[] // first = source coordinate; extra = other published values (e.g. GOLA PCG94)
  h: number | null; hType: HeightType; hDatum?: string; hNote?: string
  code?: string
  include: boolean
  setout: boolean // proposed boundary set-out point (never for indicative-map)
  review: 'n/a' | 'unreviewed' | 'reviewed'
  flags: string[] // unresolved issues; export blocked until cleared or row excluded
  origin: { provider?: string; markId?: string; docId?: string; page?: number; raw?: string; url?: string; retrieved?: string; note?: string }
  edits?: { at: string; field: string; from: string; to: string }[]
}

export interface DocMeta { id: string; name: string; type: string; size: number; added: string; role: 'drawing' | 'coord-evidence' | 'survey-plan' | 'report' | 'other'; docRef?: string; revision?: string; note?: string }

export interface ExportPreset { name: string; cols: ('pid' | 'e' | 'n' | 'h' | 'code')[]; delim: ',' | '\t' | ';'; header: boolean; dp: number; ext: 'csv' | 'txt'; idMode: 'original' | 'renumber'; start?: number; prefix?: string }

export interface BoundaryPrep {
  lotRef?: string; planRef?: string
  statuses: { source: string; transcription: string; crsConfirmed: string; transformCheck: string; fieldCheck: string }
  controlMarks: string[]; fieldControl?: string; independentCheck?: string; notes?: string
}

export interface Job {
  id: string; name: string; site: string; created: string; updated: string
  target: CrsId | null; op: DatumOp
  points: Point[]; marks: any[]; docs: DocMeta[]
  notes: string
  boundary: BoundaryPrep
  presets: ExportPreset[]; history: { at: string; file: string; count: number; target: string }[]
}

export const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4)
export const nowIso = () => new Date().toISOString()
export const perth = (iso = nowIso()) => new Date(iso).toLocaleString('en-AU', { timeZone: 'Australia/Perth', hour12: false }) + ' AWST'
export const perthStamp = () => {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-AU', { timeZone: 'Australia/Perth', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false }).formatToParts(new Date()).map(x => [x.type, x.value]))
  return `${p.year}${p.month}${p.day}-${p.hour}${p.minute}`
}

export const DEFAULT_PRESET: ExportPreset = { name: 'Proposed default: ID,E,N,H (comma, no header, 3 dp)', cols: ['pid', 'e', 'n', 'h'], delim: ',', header: false, dp: 3, ext: 'csv', idMode: 'original' }
export const PRESETS: ExportPreset[] = [
  DEFAULT_PRESET,
  { ...DEFAULT_PRESET, name: 'ID,E,N,H,Code', cols: ['pid', 'e', 'n', 'h', 'code'] },
  { ...DEFAULT_PRESET, name: 'ID,N,E,H,Code', cols: ['pid', 'n', 'e', 'h', 'code'] },
  { ...DEFAULT_PRESET, name: '2D: ID,E,N', cols: ['pid', 'e', 'n'] },
]

export function newJob(name: string): Job {
  return {
    id: uid(), name, site: '', created: nowIso(), updated: nowIso(), target: null, op: '8447', points: [], marks: [], docs: [], notes: '',
    boundary: { statuses: { source: 'Not set', transcription: 'Not reviewed', crsConfirmed: 'Not confirmed', transformCheck: 'Not checked', fieldCheck: 'Not done' }, controlMarks: [] },
    presets: [], history: [],
  }
}
