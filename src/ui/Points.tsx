import { useState } from 'react'
import { useApp } from './ctx'
import { fmt } from './common'
import { CRS } from '../geo/crs'
import { Point, SOURCE_LABEL, HEIGHT_LABEL, HeightType, nowIso } from '../model'

export default function Points() {
  const { job, update, go } = useApp()
  const [edit, setEdit] = useState<number | null>(null)
  if (!job) return <div className="pad"><p>No job open.</p><button onClick={() => go('job')}>Jobs</button></div>
  const set = (uid: string, f: (p: Point) => Point) => update(j => ({ ...j, points: j.points.map(p => p.uid === uid ? f(p) : p) }))
  const log = (p: Point, field: string, from: any, to: any): Point => ({ ...p, edits: [...(p.edits ?? []), { at: nowIso(), field, from: String(from), to: String(to) }] })
  const P = job.points, cur = edit != null ? P[edit] : null
  return <div className="pad">
    <h2>Selected points ({P.filter(p => p.include).length}/{P.length} included)</h2>
    {P.length === 0 && <p className="mut">No points yet. Add marks from the map, scan a table, or paste points in Convert.</p>}
    {cur && <div className="card"><div className="row"><b className="grow">Edit row {edit! + 1} of {P.length}</b><button className="sm" disabled={edit === 0} onClick={() => setEdit(edit! - 1)}>◀</button><button className="sm" disabled={edit === P.length - 1} onClick={() => setEdit(edit! + 1)}>▶</button><button className="sm" onClick={() => setEdit(null)}>Close</button></div>
      <label>Point ID (source)</label><input value={cur.pid} onChange={e => set(cur.uid, p => log({ ...p, pid: e.target.value }, 'pid', p.pid, e.target.value))} />
      <label>Export ID (optional renumber – source ID kept)</label><input value={cur.exportId ?? ''} onChange={e => set(cur.uid, p => ({ ...p, exportId: e.target.value || undefined }))} />
      <label>Height (blank = no height)</label><input inputMode="decimal" value={cur.h ?? ''} onChange={e => { const v = e.target.value.trim(); set(cur.uid, p => log({ ...p, h: v === '' ? null : Number.isFinite(+v) ? +v : p.h }, 'h', p.h, v)) }} />
      <label>Height type</label><select value={cur.hType} onChange={e => set(cur.uid, p => ({ ...p, hType: e.target.value as HeightType }))}>{Object.entries(HEIGHT_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
      <label>Code / description</label><input value={cur.code ?? ''} onChange={e => set(cur.uid, p => ({ ...p, code: e.target.value }))} />
      <div className="small" style={{ marginTop: 8 }}>{cur.coords.map((c, i) => <div key={i}>{CRS[c.crs]?.short ?? c.crs}: <span className="mono">{fmt(c.e, CRS[c.crs]?.projected ? 3 : 9)}, {fmt(c.n, CRS[c.crs]?.projected ? 3 : 9)}</span> · {SOURCE_LABEL[c.cat]} · {c.ref}</div>)}</div>
      {cur.origin.raw && <div className="small">Original text: <span className="mono">{cur.origin.raw}</span></div>}
      {cur.flags.map(f => <div key={f} className="note warn">{f}</div>)}
      {cur.flags.length > 0 && <button onClick={() => set(cur.uid, p => log({ ...p, flags: [], review: 'reviewed' }, 'review', 'flags', 'checked against source and accepted'))}>I checked this row against the source – clear flags</button>}
      {cur.edits?.length ? <details><summary>Change log ({cur.edits.length})</summary>{cur.edits.map((x, i) => <div key={i} className="small mono">{x.at} {x.field}: {x.from} → {x.to}</div>)}</details> : null}
    </div>}
    {P.length > 0 && <div className="tablewrap"><table><thead><tr><th className="sticky1">ID</th><th>Use</th><th>Source system</th><th>E / lon</th><th>N / lat</th><th>Height</th><th>Source</th><th>Review</th><th></th></tr></thead><tbody>
      {P.map((p, i) => { const c = p.coords[0]; const ind = p.coords.some(x => x.cat === 'indicative-map'); return <tr key={p.uid}>
        <td className="sticky1 mono">{p.exportId ? `${p.exportId} ← ` : ''}{p.pid}</td>
        <td><input type="checkbox" aria-label={`Include ${p.pid}`} checked={p.include} onChange={e => set(p.uid, q => ({ ...q, include: e.target.checked }))} /></td>
        <td className="small">{CRS[c?.crs]?.short ?? <span className="tag bad">not confirmed</span>}</td>
        <td className="num mono">{fmt(c?.e, CRS[c?.crs]?.projected ? 3 : 8)}</td><td className="num mono">{fmt(c?.n, CRS[c?.crs]?.projected ? 3 : 8)}</td>
        <td className="num mono">{p.h == null ? <span className="tag">none</span> : `${fmt(p.h)} ${p.hType === 'AHD' ? 'AHD' : p.hType.toLowerCase()}`}</td>
        <td className="small">{ind ? <span className="tag ind">INDICATIVE</span> : SOURCE_LABEL[c?.cat] ?? ''}{p.origin.provider ? ` · ${p.origin.provider} ${p.origin.markId ?? ''}` : ''}</td>
        <td>{p.flags.length ? <span className="tag warn">⚠ {p.flags.length} flag{p.flags.length > 1 ? 's' : ''}</span> : <span className="tag ok">{p.review}</span>}</td>
        <td><button className="sm" onClick={() => setEdit(i)}>Edit</button> <button className="sm danger" aria-label={`Remove ${p.pid}`} onClick={() => update(j => ({ ...j, points: j.points.filter(x => x.uid !== p.uid) }))}>✕</button></td>
      </tr> })}
    </tbody></table></div>}
    {P.length > 0 && <div className="row" style={{ marginTop: 10 }}><button className="pri" onClick={() => go('export')}>Review &amp; export →</button></div>}
  </div>
}
