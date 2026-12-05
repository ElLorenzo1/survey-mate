import { ReactNode, useState } from 'react'
import { CRS, CRS_LIST, CrsId, PROJECTED, suggestZone } from '../geo/crs'
import { OPS, DatumOp } from '../geo/transform'

export function CrsSelect({ value, onChange, label, projectedOnly, allowNone = true, id }: { value: CrsId | null; onChange: (c: CrsId | null) => void; label: string; projectedOnly?: boolean; allowNone?: boolean; id: string }) {
  const list = projectedOnly ? PROJECTED : CRS_LIST
  return <>
    <label htmlFor={id}>{label}</label>
    <select id={id} value={value ?? ''} onChange={e => onChange((e.target.value || null) as CrsId | null)}>
      {allowNone && <option value="">— Not confirmed / choose —</option>}
      {list.map(c => <option key={c.id} value={c.id}>{c.label}</option>)}
    </select>
    {value && <div className="mut">{CRS[value].datum} · EPSG:{CRS[value].epsg}{CRS[value].projected ? ' · Transverse Mercator · metres' : ' · decimal degrees'}{CRS[value].zone ? ` · MGA zone ${CRS[value].zone}` : ''}{CRS[value].note ? ' · ' + CRS[value].note : ''}</div>}
  </>
}

export function ZoneHint({ lon }: { lon?: number }) {
  if (lon == null) return null
  return <div className="note">Location suggests <b>MGA zone {suggestZone(lon)}</b> (longitude {lon.toFixed(3)}°). This is a suggestion only – confirm the zone your data and Captivate job actually use.</div>
}

export function OpSelect({ value, onChange }: { value: DatumOp; onChange: (o: DatumOp) => void }) {
  return <>
    <label htmlFor="op">GDA94 ↔ GDA2020 method (only used when datums differ)</label>
    <select id="op" value={value} onChange={e => onChange(e.target.value as DatumOp)}>
      {(Object.keys(OPS) as DatumOp[]).map(k => <option key={k} value={k}>{OPS[k].label}</option>)}
    </select>
    <div className="mut">{OPS[value].detail}</div>
  </>
}

export function Collapse({ title, children, open = false }: { title: ReactNode; children: ReactNode; open?: boolean }) {
  const [o, setO] = useState(open)
  return <div className="card"><button className="sm" style={{ width: '100%', textAlign: 'left', border: 0, padding: 0 }} aria-expanded={o} onClick={() => setO(!o)}><b>{o ? '▾' : '▸'} {title}</b></button>{o && <div style={{ marginTop: 8 }}>{children}</div>}</div>
}

export const fmt = (v: number | null | undefined, dp = 3) => v == null || !Number.isFinite(v) ? '—' : v.toFixed(dp)
export const Status = ({ s, usable }: { s: string; usable: boolean | null }) =>
  <span className={'tag ' + (usable === true ? 'ok' : usable === false ? 'bad' : 'warn')}>{usable === true ? '✓ ' : usable === false ? '✗ ' : '? '}{s || 'status unknown'}</span>

export function gmaps(lat: number, lon: number) {
  return {
    open: `https://www.google.com/maps/search/?api=1&query=${lat.toFixed(7)},${lon.toFixed(7)}`,
    dir: `https://www.google.com/maps/dir/?api=1&destination=${lat.toFixed(7)},${lon.toFixed(7)}`,
  }
}
