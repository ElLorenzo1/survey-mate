import { describe, it, expect } from 'vitest'
import { buildCsv, checkRows, resolveAll } from '../src/csv'
import { DEFAULT_PRESET, PRESETS, Point } from '../src/model'
import { splitText, buildTable, review, checkNumber, guessRoles, mergeWords, crossCheck } from '../src/extract/table'
import { parseGola } from '../src/providers/gola'

// SYNTHETIC FIXTURES – not real survey data.
const pt = (pid: string, e: number, n: number, h: number | null, code = ''): Point => ({
  uid: pid, pid, coords: [{ crs: 'PCG94', e, n, cat: 'user-table', ref: 'synthetic' }], h, hType: h == null ? 'UNKNOWN' : 'AHD', code,
  include: true, setout: true, review: 'reviewed', flags: [], origin: {},
})

describe('CSV export', () => {
  const pts = [pt('001', 50649.1931, 281751.7064, 77.48, 'PEG'), pt('A12', 50660, 281760, null)]
  it('keeps leading zeros and rounds only at export', () => {
    const rows = resolveAll(pts.slice(0, 1), DEFAULT_PRESET, 'PCG94', '8447', null)
    expect(buildCsv(rows, DEFAULT_PRESET)).toBe('001,50649.193,281751.706,77.480\r\n')
    expect(rows[0].e).toBe(50649.1931)
  })
  it('column order, delimiter, header', () => {
    const p = { ...PRESETS[2], delim: '\t' as const, header: true }
    const rows = resolveAll(pts.slice(0, 1), p, 'PCG94', '8447', null)
    expect(buildCsv(rows, p)).toBe('PointID\tNorthing\tEasting\tHeight\tCode\r\n001\t281751.706\t50649.193\t77.480\tPEG\r\n')
  })
  it('missing height blocks 3D export and is never 0', () => {
    const rows = resolveAll(pts, DEFAULT_PRESET, 'PCG94', '8447', null)
    expect(checkRows(rows, DEFAULT_PRESET).blocking.join()).toMatch(/A12: no height/)
    expect(buildCsv(rows, DEFAULT_PRESET)).toContain('A12,50660.000,281760.000,\r\n')
  })
  it('2D preset passes with missing height', () => {
    const p = PRESETS[3]; const rows = resolveAll(pts, p, 'PCG94', '8447', null)
    expect(checkRows(rows, p).blocking).toEqual([])
    expect(buildCsv(rows, p).split('\r\n').filter(Boolean).length).toBe(2)
  })
  it('flags duplicates and unconfirmed systems', () => {
    const a = pt('5', 1, 2, 3), b = pt('5', 1, 2, 3), c = { ...pt('6', 1, 2, 3), coords: [] }
    const r = checkRows(resolveAll([a, b, c], DEFAULT_PRESET, 'PCG94', '8447', null), DEFAULT_PRESET).blocking.join('\n')
    expect(r).toMatch(/Duplicate point ID 5/); expect(r).toMatch(/not confirmed/)
  })
  it('renumbering keeps source ID for traceability', () => {
    const p = { ...DEFAULT_PRESET, idMode: 'renumber' as const, start: 100 }
    const rows = resolveAll(pts.slice(0, 1), p, 'PCG94', '8447', null)
    expect(rows[0].id).toBe('100'); expect(rows[0].p.pid).toBe('001')
  })
  it('datum change without grid is an error, not a fallback', () => {
    const rows = resolveAll(pts.slice(0, 1), DEFAULT_PRESET, 'PCG2020', '8447', null)
    expect(rows[0].error).toMatch(/not loaded/); expect(rows[0].e).toBeNull()
  })
})

describe('table extraction review', () => {
  it('checkNumber flags lookalikes without silently fixing', () => {
    const r = checkNumber('6482S54.781'); expect(r.flags.join()).toMatch(/letter/); expect(r.suggestion).toBe('6482554.781')
    expect(checkNumber('6,482,554.781').flags).toContain('thousands separators')
    expect(checkNumber('388616.833').flags).toEqual([])
    expect(checkNumber('1.2.3').flags.join()).toMatch(/decimal/)
  })
  it('splits pasted text and guesses roles', () => {
    const t = buildTable(splitText('PT E N RL\n001 50649.193 281751.706 77.480\n002\t50650.204\t281753.191\t\n003 50651.00 281755.100 78.1'))
    expect(t.rows[1][0].value).toBe('001')
    const roles = guessRoles(t, 1); expect(roles.slice(0, 3)).toEqual(['pid', 'e', 'n'])
    const rv = review(t, { roles: ['pid', 'e', 'n', 'h'], skipHeaderRows: 1 })
    expect(rv.rows[3][1].flags.join()).toMatch(/2 decimals/)
    expect(rv.rows[2][3].flags).toEqual([]) // missing height allowed
  })
  it('detects swapped E/N and duplicates', () => {
    const t = buildTable(splitText('1 6482554.781 388616.833\n1 6482555.781 388617.833'))
    const rv = review(t, { roles: ['pid', 'e', 'n'], skipHeaderRows: 0 })
    expect(rv.notes.join()).toMatch(/swapped|look like northings/); expect(rv.rows[0][0].flags).toContain('duplicate point ID')
  })
})

describe('GOLA paste parser', () => {
  const text = `Database number : 104997 Horizontal datum : GDA2020 Zone : 50 MGA2020 Coordinates Easting (m) : 388616.833 Northing (m) : 6482554.781
  Project Grid - PCG2020 Easting (m) : 50650.204 Northing (m) : 381753.191 Vertical datum : AHD71 Height (m) : 77.480 RM Info Easting (m) : 1.000 Northing (m) : 2.000
  Horizontal datum : GDA94 MGA94 Coordinates Zone : 50 Easting (m) : 388615.839 Northing (m) : 6482553.286 Project Grid - PCG94 Perth Coastal Grid 1994 Easting (m) : 50649.193 Northing (m) : 281751.706 RM Info`
  it('reads main-mark values per datum', () => {
    const g = parseGola(text)
    expect(g.pointNo).toBe('104997')
    expect(g.values).toEqual(expect.arrayContaining([
      expect.objectContaining({ crs: 'PCG94', e: 50649.193, n: 281751.706 }),
      expect.objectContaining({ crs: 'MGA94_50', e: 388615.839 }),
      expect.objectContaining({ crs: 'PCG2020', n: 381753.191 }),
    ]))
    expect(g.heights[0]).toEqual({ h: 77.48, datum: 'AHD71' })
  })
})

describe('mergeWords', () => {
  const w = (text: string, x0: number, x1: number) => ({ text, bbox: { x0, y0: 0, x1, y1: 10 } })
  it('keeps two tight decimal numbers apart but joins a split number', () => {
    expect(mergeWords([w('BP1', 0, 40), w('50649.193', 80, 200), w('281751.706', 215, 370)], 30).map(t => t.text)).toEqual(['BP1', '50649.193', '281751.706'])
    expect(mergeWords([w('50', 0, 20), w('649.193', 28, 120)], 30).map(t => t.text)).toEqual(['50 649.193'])
  })
})

describe('crossCheck (second OCR read)', () => {
  const t = (text: string, x0: number, x1: number) => ({ text, bbox: { x0, y0: 0, x1, y1: 20 } })
  it('flags a cell where the second read differs, until the user edits it', () => {
    const rows = crossCheck([[t('BP1', 0, 40), t('50649.193', 60, 200), t('281751.706', 220, 380)]], [t('BP1', 2, 41), t('50649.198', 62, 199), t('281751.706', 221, 379)])
    const tab = buildTable(rows), m = { roles: ['pid', 'e', 'n'] as any, skipHeaderRows: 0 }
    const r = review(tab, m)
    expect(r.rows[0][1].flags).toContain('second read differs: “50649.198”')
    expect(r.rows[0][2].flags.some(f => f.startsWith('second read'))).toBe(false)
    expect(r.notes.some(n => n.includes('disagrees on 1 of 3'))).toBe(true)
    tab.rows[0][1].value = '50649.198'
    expect(review(tab, m).rows[0][1].flags.some(f => f.startsWith('second read'))).toBe(false)
  })
})
