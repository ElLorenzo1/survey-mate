// Turns rows of text tokens (from OCR, PDF text or pasted text) into a reviewable table with explicit flags.
// Never repairs an ambiguous character silently: a suggestion is offered and the cell stays flagged until reviewed.
export interface Token { text: string; conf?: number; bbox?: { x0: number; y0: number; x1: number; y1: number }; check?: string }
export interface Cell { raw: string; value: string; flags: string[]; conf?: number; bbox?: Token['bbox']; suggestion?: string; check?: string }
export interface Table { rows: Cell[][]; ncol: number; notes: string[] }

export function splitText(text: string): Token[][] {
  return text.split(/\r?\n/).map(l => l.trim()).filter(Boolean).map(l => {
    if (!/\d/.test(l)) return l.split(/\s+/).map(text => ({ text }))
    const parts = l.includes('\t') ? l.split('\t') : l.includes(';') ? l.split(';') : /,\s*\S/.test(l) && !/\d,\d{3}(?!\d)/.test(l) ? l.split(',') : l.replace(/(\d)\s/g, '$1\u0001').split(/\s{2,}|\s(?=[-+]?\d)|\u0001/)  // no regex lookbehind: older iOS Safari can't parse it
    return parts.map(t => ({ text: t.trim() })).filter(t => t.text)
  })
}

const DEC = /^[-+]?\d+\.\d+$/
/** Merges OCR words that are closer than `gap` px into one cell. Two complete decimal numbers are never merged (tight table columns). */
export function mergeWords(words: Token[], gap: number): Token[] {
  const out: Token[] = []
  for (const w of [...words].sort((a, b) => (a.bbox?.x0 ?? 0) - (b.bbox?.x0 ?? 0))) {
    const prev = out[out.length - 1]
    if (prev?.bbox && w.bbox && w.bbox.x0 - prev.bbox.x1 < gap && !(DEC.test(prev.text.split(' ').pop()!) && DEC.test(w.text))) {
      prev.text += ' ' + w.text; prev.conf = Math.min(prev.conf ?? 100, w.conf ?? 100)
      prev.bbox = { x0: prev.bbox.x0, y0: Math.min(prev.bbox.y0, w.bbox.y0), x1: w.bbox.x1, y1: Math.max(prev.bbox.y1, w.bbox.y1) }
    } else out.push({ ...w, bbox: w.bbox && { ...w.bbox } })
  }
  return out
}

const LOOKALIKE: Record<string, string> = { O: '0', o: '0', D: '0', Q: '0', I: '1', l: '1', '|': '1', i: '1', S: '5', s: '5', B: '8', Z: '2', z: '2', G: '6', b: '6', g: '9', q: '9' }

/** Numeric-cell check. Returns flags and an optional suggestion; the value itself stays as read. */
export function checkNumber(raw: string): { flags: string[]; suggestion?: string } {
  const flags: string[] = []; let s = raw.replace(/\s+/g, '')
  if (!s) return { flags: ['empty'] }
  if (/^\d{1,3}(,\d{3})+(\.\d+)?$/.test(s)) { flags.push('thousands separators'); s = s.replace(/,/g, '') }
  else if (/^\d+,\d+$/.test(s)) { flags.push('comma used as decimal point?'); s = s.replace(',', '.') }
  if (/^[\d.]+\s+\d/.test(raw.trim()) && !flags.length) { flags.push('space inside number'); }
  if (/[A-Za-z|]/.test(s)) {
    const t = s.replace(/[A-Za-z|]/g, c => LOOKALIKE[c] ?? c)
    flags.push(`letter in number (${s.match(/[A-Za-z|]/g)!.join('')}) – could be a misread digit`)
    s = t
  }
  if ((s.match(/\./g) || []).length > 1) flags.push('more than one decimal point')
  if (/^[-–—−]/.test(s) && !/^-/.test(s)) { flags.push('unusual minus sign'); s = '-' + s.slice(1) }
  if (!/^-?\d+(\.\d+)?$/.test(s)) flags.push('not a valid number')
  return { flags, suggestion: s !== raw.replace(/\s+/g, '') ? s : undefined }
}
const dp = (v: string) => (v.split('.')[1] ?? '').length
const intLen = (v: string) => v.replace('-', '').split('.')[0].length
const mode = (xs: number[]) => { const m = new Map<number, number>(); xs.forEach(x => m.set(x, (m.get(x) ?? 0) + 1)); return [...m].sort((a, b) => b[1] - a[1])[0]?.[0] }

export function buildTable(tokenRows: Token[][]): Table {
  const ncol = Math.max(0, ...tokenRows.map(r => r.length))
  const notes: string[] = []
  const counts = new Set(tokenRows.map(r => r.length))
  if (counts.size > 1) notes.push(`Rows have different numbers of cells (${[...counts].join(', ')}). Check for merged or split cells.`)
  const rows = tokenRows.map(r => Array.from({ length: ncol }, (_, i): Cell => {
    const t = r[i]; return { raw: t?.text ?? '', value: t?.text ?? '', flags: t ? [] : ['missing cell'], conf: t?.conf, bbox: t?.bbox, check: t?.check }
  }))
  return { rows, ncol, notes }
}

/** Fail-safe: attaches what a second, independent OCR read saw inside each first-read cell. review() flags any disagreement; nothing is auto-applied. */
export function crossCheck(rows: Token[][], second: Token[]): Token[][] {
  const mid = (b: NonNullable<Token['bbox']>) => [(b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2]
  return rows.map(r => r.map(t => {
    const b = t.bbox; if (!b) return t
    const hit = second.filter(w => { if (!w.bbox) return false; const [x, y] = mid(w.bbox); return x >= b.x0 && x <= b.x1 && y >= b.y0 && y <= b.y1 })
    return { ...t, check: hit.sort((a, c) => a.bbox!.x0 - c.bbox!.x0).map(w => w.text).join('') }
  }))
}

export type Role = 'pid' | 'e' | 'n' | 'h' | 'code' | 'ignore'
export interface Mapping { roles: Role[]; skipHeaderRows: number }

/** Applies column roles and runs all review checks. Returns the table with flags set per cell plus table-level notes. */
export function review(t: Table, m: Mapping): Table {
  const notes = [...t.notes]
  const body = t.rows.slice(m.skipHeaderRows)
  const col = (r: Role) => m.roles.indexOf(r)
  let checked = 0, differ = 0
  for (const row of body) for (const [i, c] of row.entries()) {
    const role = m.roles[i]
    c.flags = c.flags.filter(f => f === 'missing cell' || f.startsWith('edited'))
    c.suggestion = undefined
    if (c.conf != null && c.conf < 70) c.flags.push('low OCR engine confidence')
    if (role === 'e' || role === 'n' || role === 'h') {
      if (!c.value && role === 'h') { c.flags = c.flags.filter(f => f !== 'missing cell'); continue } // missing height is allowed, stays null
      const k = checkNumber(c.value); c.flags.push(...k.flags.filter(f => f !== 'empty' || role !== 'h')); c.suggestion = k.suggestion
    }
    if (role !== 'ignore' && c.check != null) {
      checked++
      if (c.value === c.raw && c.raw.replace(/\s+/g, '') !== c.check) { // once the user edits a cell, their value stands
        differ++; c.flags.push(c.check ? `second read differs: “${c.check}”` : 'second read found nothing here')
        if (c.check && !c.suggestion) c.suggestion = c.check
      }
    }
    if (role === 'pid') {
      if (!c.value) c.flags.push('missing point ID')
      if (/[O]/.test(c.value) && /\d/.test(c.value)) c.flags.push('letter O next to digits – confirm it is not zero')
      if (/[Il|]/.test(c.value) && /\d/.test(c.value)) c.flags.push('I / l next to digits – confirm it is not one')
    }
  }
  if (checked) notes.push(differ ? `Second independent read disagrees on ${differ} of ${checked} cells – check each flagged cell against the image (“src”).` : `Second independent read agrees on all ${checked} cells. Still compare a few values with the drawing.`)
  for (const r of ['e', 'n', 'h'] as Role[]) {
    const i = col(r); if (i < 0) continue
    const vals = body.map(row => row[i].value).filter(v => /^-?\d+(\.\d+)?$/.test(v))
    const md = mode(vals.map(dp)), ml = mode(vals.map(intLen))
    for (const row of body) {
      const v = row[i].value; if (!/^-?\d+(\.\d+)?$/.test(v)) continue
      if (md != null && dp(v) !== md) row[i].flags.push(`${dp(v)} decimals (column mostly ${md}) – possible misread decimal point`)
      if (r !== 'h' && ml != null && intLen(v) !== ml) row[i].flags.push(`${intLen(v)} digits before the decimal (column mostly ${ml}) – possible dropped/extra digit`)
      if (r !== 'h' && v.startsWith('-')) row[i].flags.push('negative easting/northing – check')
    }
    if (r === 'h') { const neg = vals.filter(v => v.startsWith('-')).length; if (neg && neg < vals.length) notes.push('Height column mixes positive and negative values – check for missing minus signs.') }
  }
  const ie = col('e'), inn = col('n')
  if (ie >= 0 && inn >= 0) {
    const avg = (i: number) => { const v = body.map(r => parseFloat(r[i].value)).filter(Number.isFinite); return v.reduce((a, b) => a + b, 0) / (v.length || 1) }
    if (avg(ie) > 1_000_000 && avg(inn) < 1_000_000) notes.push('Easting values look like northings (and vice versa). Check the Easting/Northing column assignment.')
  }
  const ip = col('pid')
  if (ip >= 0) {
    const ids = body.map(r => r[ip].value), seen = new Map<string, number>()
    ids.forEach(id => seen.set(id, (seen.get(id) ?? 0) + 1))
    for (const row of body) if ((seen.get(row[ip].value) ?? 0) > 1) row[ip].flags.push('duplicate point ID')
    const sig = body.map(r => r.map(c => c.value).join('|'))
    sig.forEach((s, k) => { if (sig.indexOf(s) !== k) notes.push(`Row ${k + 1 + m.skipHeaderRows} repeats an earlier row exactly.`) })
    const nums = ids.filter(x => /^\d+$/.test(x)).map(Number)
    for (let k = 1; k < nums.length; k++) if (nums[k] - nums[k - 1] > 1 && nums[k] - nums[k - 1] < 5) notes.push(`Point numbers jump ${nums[k - 1]} → ${nums[k]} – check for a dropped row.`)
  }
  return { rows: t.rows, ncol: t.ncol, notes }
}

/** Initial guess of column roles from values. Shown as a suggestion the user must confirm. */
export function guessRoles(t: Table, skip: number): Role[] {
  const body = t.rows.slice(skip)
  return Array.from({ length: t.ncol }, (_, i) => {
    const v = body.map(r => parseFloat(r[i]?.value.replace(/,/g, ''))).filter(Number.isFinite)
    if (v.length < body.length / 2) return i === 0 ? 'pid' : 'code'
    const avg = v.reduce((a, b) => a + b, 0) / v.length
    return i === 0 ? 'pid' : avg > 1_000_000 ? 'n' : avg > 10_000 ? 'e' : 'h'
  }).map((r, i, a) => (r === 'e' && a.indexOf('e') !== i ? (a.includes('n') ? 'ignore' : 'n') : r) as Role)
}
