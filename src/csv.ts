// Captivate-oriented ASCII/CSV builder. Numbers are rounded only here, at export; internal values keep full precision.
import { ExportPreset, Point, Job, SourceCat } from './model'
import { CRS, CrsId } from './geo/crs'
import { convert, describe, DatumOp } from './geo/transform'
import { Grid } from './geo/grid'

export interface Resolved { p: Point; id: string; e: number | null; n: number | null; how: string; cat: SourceCat | 'computed'; error?: string; warnings: string[] }

/** Picks the coordinate for the target system: same-system source/published value first, otherwise a conversion. */
export function resolve(p: Point, target: CrsId, op: DatumOp, grid: Grid | null): Omit<Resolved, 'id'> {
  const exact = p.coords.find(c => c.crs === target)
  if (exact) return { p, e: exact.e, n: exact.n, how: `${exact.ref} (no conversion)`, cat: exact.cat, warnings: [] }
  // Prefer a source in the target's datum (projection only, no datum transformation), then published values.
  const rank = (c: Point['coords'][number]) => (CRS[c.crs].datum === CRS[target].datum ? 0 : 2) + (c.cat === 'published' ? 0 : 1)
  const src = p.coords.filter(c => c.crs in CRS).sort((a, b) => rank(a) - rank(b))[0]
  if (!src) return { p, e: null, n: null, how: '', cat: 'computed', error: 'Source coordinate system not confirmed.', warnings: [] }
  try {
    const r = convert(src.e, src.n, src.crs, target, op, grid)
    const d = describe(src.crs, target, CRS[src.crs].datum !== CRS[target].datum ? op : undefined)
    return { p, e: r.e, n: r.n, how: `Computed by this app from ${CRS[src.crs].short} (${src.ref}). ${d.opText}`, cat: 'computed', warnings: r.warnings }
  } catch (e: any) { return { p, e: null, n: null, how: '', cat: 'computed', error: e.message, warnings: [] } }
}

export function resolveAll(points: Point[], preset: ExportPreset, target: CrsId, op: DatumOp, grid: Grid | null): Resolved[] {
  let k = preset.start ?? 1
  return points.map(p => ({ ...resolve(p, target, op, grid), id: preset.idMode === 'renumber' ? `${preset.prefix ?? ''}${k++}` : (p.exportId || p.pid) }))
}

const ID_MAX = 30 // shortcut: Captivate point-ID length limit not confirmed from Leica documentation here; check on controller.
export function checkRows(rows: Resolved[], preset: ExportPreset): { blocking: string[]; warnings: string[] } {
  const blocking: string[] = [], warnings: string[] = []
  const seen = new Map<string, number>()
  for (const r of rows) {
    const tag = `Point ${r.id}`
    if (r.error) blocking.push(`${tag}: ${r.error}`)
    if (r.p.flags.length) blocking.push(`${tag}: unresolved review flags (${r.p.flags.join('; ')}) – resolve or exclude the row.`)
    if (r.p.coords.some(c => c.cat === 'indicative-map')) blocking.push(`${tag}: indicative cadastral map geometry cannot go in a set-out export – use the separate reference export.`)
    if (preset.cols.includes('h') && r.p.h == null) blocking.push(`${tag}: no height. Use a 2D preset or exclude the row – heights are never filled with 0.`)
    if (!r.id) blocking.push('A point has an empty point ID.')
    if (r.id.includes(preset.delim) || (r.p.code ?? '').includes(preset.delim)) blocking.push(`${tag}: ID or code contains the delimiter.`)
    if (/[^\x20-\x7E]/.test(r.id + (r.p.code ?? ''))) blocking.push(`${tag}: non-ASCII characters in ID or code.`)
    if (r.id.length > ID_MAX) warnings.push(`${tag}: ID longer than ${ID_MAX} characters – check your controller accepts it.`)
    seen.set(r.id, (seen.get(r.id) ?? 0) + 1)
    r.warnings.forEach(w => warnings.push(`${tag}: ${w}`))
  }
  for (const [id, c] of seen) if (c > 1) blocking.push(`Duplicate point ID ${id} (${c} rows).`)
  return { blocking, warnings }
}

const HEAD: Record<string, string> = { pid: 'PointID', e: 'Easting', n: 'Northing', h: 'Height', code: 'Code' }
export function buildCsv(rows: Resolved[], preset: ExportPreset): string {
  const f = (v: number | null) => v == null ? '' : v.toFixed(preset.dp)
  const lines = rows.map(r => preset.cols.map(c => c === 'pid' ? r.id : c === 'e' ? f(r.e) : c === 'n' ? f(r.n) : c === 'h' ? f(r.p.h) : (r.p.code ?? '')).join(preset.delim))
  if (preset.header) lines.unshift(preset.cols.map(c => HEAD[c]).join(preset.delim))
  return lines.join('\r\n') + '\r\n'
}

export function fileBase(job: Job, target: CrsId, stamp: string, kind = 'setout') {
  const safe = (s: string) => s.replace(/[^A-Za-z0-9_-]+/g, '_').replace(/^_|_$/g, '') || 'job'
  return `${safe(job.name)}_${CRS[target].short.replace(/\s+/g, '')}_${kind}_${stamp}`
}

export function metadata(job: Job, rows: Resolved[], preset: ExportPreset, target: CrsId, file: string, stampText: string, excluded: number, limits: string[]) {
  const t = CRS[target]
  const hTypes = [...new Set(rows.map(r => r.p.h == null ? 'none' : `${r.p.hType}${r.p.hDatum ? ' ' + r.p.hDatum : ''}`))]
  return [
    `SURVEY MATE export metadata (companion file – not for import into the controller)`,
    `Job: ${job.name}`, `Site: ${job.site || '-'}`, `Exported: ${stampText}`, `Data file: ${file}`,
    `Target: ${t.label} (EPSG:${t.epsg})${t.zone ? `, MGA zone ${t.zone}` : ''}, units metres`,
    `Heights: ${hTypes.join(', ')} – heights are passed through unchanged; horizontal operations do not alter them.`,
    `Columns: ${preset.cols.map((c, i) => `${i + 1}=${HEAD[c]}`).join(', ')}; delimiter ${preset.delim === '\t' ? 'TAB' : `"${preset.delim}"`}; header lines ${preset.header ? 1 : 0}; ${preset.dp} decimals (display rounding only, not accuracy)`,
    `Rows exported: ${rows.length}; rows excluded: ${excluded}`, ``,
    `Point traceability (export ID <- source ID | source | how):`,
    ...rows.map(r => `${r.id} <- ${r.p.pid} | ${r.p.origin.provider ?? ''} ${r.p.origin.markId ?? ''} ${r.p.origin.docId ? 'doc ' + r.p.origin.docId : ''}${r.p.origin.page ? ' p' + r.p.origin.page : ''} | ${r.how} | review: ${r.p.review}`),
    ``, `Outstanding limitations:`, ...(limits.length ? limits : ['none recorded']),
    ``, `The numbers in the data file must match the coordinate system configured in the Captivate job. A file name or label does not configure the instrument.`,
  ].join('\r\n')
}
