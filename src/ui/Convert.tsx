import { useState } from 'react'
import { useApp } from './ctx'
import { CrsSelect, OpSelect, fmt, ZoneHint } from './common'
import { CRS, CrsId, plausibleSystems } from '../geo/crs'
import { convert, describe, DatumOp, displayLL } from '../geo/transform'
import { loadGrid } from '../geo/gridload'
import { splitText } from '../extract/table'
import { Point, uid, HeightType, HEIGHT_LABEL } from '../model'

interface Row { pid: string; x: number; y: number; h: number | null; e?: number; n?: number; err?: string; warn?: string[] }

export default function Convert() {
  const { job, addPoints } = useApp()
  const [from, setFrom] = useState<CrsId | null>(null), [to, setTo] = useState<CrsId | null>(job?.target ?? null), [op, setOp] = useState<DatumOp>(job?.op ?? '8447')
  const [text, setText] = useState(''), [rows, setRows] = useState<Row[]>([]), [msg, setMsg] = useState(''), [busy, setBusy] = useState(false), [ht, setHt] = useState<HeightType>('UNKNOWN')
  const parsed = splitText(text).map(t => t.map(x => x.text)).filter(t => t.length >= 2)
  const first = parsed.find(t => t.length >= 3 && Number.isFinite(+t[1]))
  const hints = first ? plausibleSystems(+first[1], +first[2]) : []
  const datumChange = from && to && CRS[from].datum !== CRS[to].datum

  async function run() {
    if (!from || !to) return setMsg('Confirm both the source and target systems.')
    setBusy(true); setMsg('')
    let grid = null
    try { if (datumChange && op === '8447') { setMsg('Loading EPSG:8447 transformation grid (about 6 MB, once)…'); grid = await loadGrid() } } catch (e: any) { setBusy(false); return setMsg(e.message + ' Nothing was converted.') }
    setRows(parsed.map(t => {
      const withId = !Number.isFinite(+t[0]) || t.length >= 3
      const [pid, xs, ys, hs] = withId ? t : ['', ...t]
      const r: Row = { pid, x: +xs, y: +ys, h: hs != null && hs !== '' && Number.isFinite(+hs) ? +hs : null }
      try { const c = convert(r.x, r.y, from, to, datumChange ? op : undefined, grid); r.e = c.e; r.n = c.n; r.warn = c.warnings } catch (e: any) { r.err = e.message }
      return r
    })); setBusy(false); setMsg('')
  }
  const rec = from && to ? (() => { try { return describe(from, to, datumChange ? op : undefined) } catch { return null } })() : null
  const ll = from && first ? (() => { try { return displayLL(+first[1], +first[2], from) } catch { return null } })() : null

  return <div className="pad">
    <h2>Convert coordinates</h2>
    <div className="card">
      <label htmlFor="ct">Points – one per line: ID, Easting, Northing[, Height] (or lon, lat for lat/long)</label>
      <textarea id="ct" rows={6} className="mono" value={text} onChange={e => setText(e.target.value)} placeholder={'BP1 50649.193 281751.706 77.480\nBP2 50660.100 281760.050'} />
      {hints.length > 0 && <div className="note">Numbers could fit: {hints.join('; ')}. This is not a decision – confirm the source system below.</div>}
      <CrsSelect id="cf" label="Source system (confirm)" value={from} onChange={setFrom} />
      <ZoneHint lon={ll?.[0]} />
      <CrsSelect id="ctg" label="Target system" value={to} onChange={setTo} />
      {datumChange && <OpSelect value={op} onChange={setOp} />}
      <label htmlFor="ht">Height type of supplied heights</label>
      <select id="ht" value={ht} onChange={e => setHt(e.target.value as HeightType)}>{Object.entries(HEIGHT_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
      <div className="mut">Heights are passed through unchanged. No vertical datum conversion is applied.</div>
      {rec && <div className={'note ' + (rec.kind === 'datum' ? 'warn' : '')}>{rec.opText}</div>}
      <button className="pri" style={{ marginTop: 8, width: '100%' }} disabled={busy || !parsed.length} onClick={run}>Convert {parsed.length} point{parsed.length === 1 ? '' : 's'}</button>
      {msg && <div className="note">{msg}</div>}
    </div>
    {rows.length > 0 && to && from && <div className="card">
      <h3>Result – {CRS[to].label}</h3>
      <div className="tablewrap"><table><thead><tr><th className="sticky1">ID</th><th>Easting</th><th>Northing</th><th>Height</th><th>Notes</th></tr></thead><tbody>
        {rows.map((r, i) => <tr key={i}><td className="sticky1 mono">{r.pid || '—'}</td><td className="num mono">{CRS[to].projected ? fmt(r.e) : r.e?.toFixed(9)}</td><td className="num mono">{CRS[to].projected ? fmt(r.n) : r.n?.toFixed(9)}</td><td className="num mono">{r.h == null ? 'none' : fmt(r.h)}</td>
          <td className="small">{r.err ? <span className="tag bad">{r.err}</span> : r.warn?.map(w => <span key={w} className="tag warn">{w}</span>)}{!r.err && from !== to && <span className="tag">app-computed</span>}</td></tr>)}
      </tbody></table></div>
      <p className="mut">Displayed to 3 decimals; full precision is kept internally.</p>
      {job ? <button className="pri" onClick={() => addPoints(rows.filter(r => !r.err).map((r, i): Point => ({
        uid: uid(), pid: r.pid || String(i + 1), coords: [{ crs: from, e: r.x, n: r.y, cat: 'user-table', ref: 'Entered/pasted in Convert' }], h: r.h, hType: r.h == null ? 'UNKNOWN' : ht,
        include: true, setout: false, review: 'unreviewed', flags: [], origin: { note: 'Converted in SURVEY MATE; source values stored, target computed at export.' },
      })), 'Source points added to job (conversion is recomputed at export).')}>Add source points to job</button> : <p className="mut">Open a job to save these points.</p>}
    </div>}
  </div>
}
