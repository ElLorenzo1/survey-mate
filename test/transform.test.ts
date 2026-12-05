import { describe, it, expect } from 'vitest'
import { readFileSync } from 'fs'
import { gunzipSync } from 'zlib'
import { convert, describe as describeOp } from '../src/geo/transform'
import { gridFromBytes } from '../src/geo/grid'
import { CrsId } from '../src/geo/crs'

const meta = JSON.parse(readFileSync('public/grids/wa_8447.json', 'utf8'))
const grid = gridFromBytes(meta, new Uint8Array(gunzipSync(readFileSync('public/grids/wa_8447.bin.gz'))))
const fx = JSON.parse(readFileSync('test/fixtures.json', 'utf8'))
const M_PER_DEG = 111320

// Tolerances: 1 mm for projected output; 1e-8 deg (~1 mm) for geographic output.
describe(`against PROJ reference (${fx.engine})`, () => {
  for (const c of fx.cases) {
    it(c.name, () => {
      const op = c.op ?? (c.name.includes('8447') ? '8447' : c.name.includes('8048') ? '8048' : undefined)
      let worst = 0
      for (const [x, y, X, Y] of c.points) {
        const r = convert(x, y, c.src as CrsId, c.dst as CrsId, op, grid)
        const geo = c.dst.endsWith('_LL')
        const d = geo ? Math.hypot((r.e - X) * M_PER_DEG * Math.cos(Y * Math.PI / 180), (r.n - Y) * M_PER_DEG) : Math.hypot(r.e - X, r.n - Y)
        worst = Math.max(worst, d)
      }
      console.log(`${c.name}: ${c.points.length} pts, max diff ${(worst * 1000).toFixed(4)} mm`)
      expect(worst).toBeLessThan(0.001)
    })
  }
})

describe('GOLA published values (Landgate) for GNANGARA 50 – projection only, same datum', () => {
  const dms = (d: number, m: number, s: number) => d + m / 60 + s / 3600
  it.each([
    ['GDA2020_LL', 'PCG2020', dms(115, 49, 24.71458), -dms(31, 47, 13.72451), 50650.204, 381753.191],
    ['GDA2020_LL', 'MGA2020_50', dms(115, 49, 24.71458), -dms(31, 47, 13.72451), 388616.833, 6482554.781],
    ['GDA94_LL', 'PCG94', dms(115, 49, 24.67616), -dms(31, 47, 13.77272), 50649.193, 281751.706],
    ['GDA94_LL', 'MGA94_50', dms(115, 49, 24.67616), -dms(31, 47, 13.77272), 388615.839, 6482553.286],
  ])('%s -> %s', (from, to, lon, lat, E, N) => {
    const r = convert(lon as number, lat as number, from as CrsId, to as CrsId, undefined, null)
    expect(Math.abs(r.e - (E as number))).toBeLessThan(0.0006) // published to 1 mm
    expect(Math.abs(r.n - (N as number))).toBeLessThan(0.0006)
  })
})

describe('safety rules', () => {
  it('same system keeps values exactly', () => {
    const r = convert(50650.2041234, 381753.1919999, 'PCG2020', 'PCG2020', undefined, null)
    expect([r.e, r.n]).toEqual([50650.2041234, 381753.1919999])
  })
  it('refuses datum change without a method', () => {
    expect(() => convert(50650, 281751, 'PCG94', 'PCG2020', undefined, grid)).toThrow(/method/)
  })
  it('refuses 8447 without grid – no silent fallback', () => {
    expect(() => convert(50650, 281751, 'PCG94', 'PCG2020', '8447', null)).toThrow(/not loaded/)
  })
  it('refuses points outside grid coverage', () => {
    expect(() => convert(129.5, -20, 'GDA94_LL', 'GDA2020_LL', '8447', grid)).toThrow(/outside/)
  })
  it('PCG94 -> PCG2020 is not a fixed northing offset', () => {
    const r = convert(50649.193, 281751.706, 'PCG94', 'PCG2020', '8447', grid)
    expect(Math.abs(r.n - 281751.706 - 100000)).toBeGreaterThan(0.5)
  })
  it('warns outside area of use (wrong zone)', () => {
    const r = convert(388616.833, 6482554.781, 'MGA2020_50', 'MGA2020_51', undefined, null)
    expect(r.warnings.join()).toMatch(/area of use/)
  })
  it('describes operations', () => {
    expect(describeOp('PCG94', 'PCG94').kind).toBe('none')
    expect(describeOp('PCG94', 'MGA94_50').kind).toBe('projection')
    expect(describeOp('PCG94', 'PCG2020', '8447').opText).toMatch(/NAT_DC6/)
  })
  it('grid checksum matches extraction', async () => {
    const { createHash } = await import('crypto')
    const h = createHash('sha256').update(Buffer.from(grid.lat.buffer)).digest('hex')
    expect(h).toBe(meta.sha256)
  })
})
