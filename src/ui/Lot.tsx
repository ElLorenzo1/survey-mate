import { useState } from 'react'
import { useApp } from './ctx'
import MapView, { MapShape } from './MapView'
import Scan from './Scan'
import { Docs } from './Job'
import { findPlan, parcelsNear, Parcel, PlanExtent } from '../providers/cadastre'
import { geocode } from '../providers/geocode'
import { inPolygon } from '../geo/distance'
import { LANDGATE } from '../providers/landgate'
import { Point, SourceCat, SOURCE_LABEL, uid, perth } from '../model'

const OPTS = {
  source: ['Not set', 'Indicative cadastral map only', 'Original survey documents', 'User-supplied coordinate table', 'Calculated from documented survey information'],
  transcription: ['Not reviewed', 'In review', 'Reviewed against source', 'Not applicable'],
  crsConfirmed: ['Not confirmed', 'Confirmed from document evidence', 'Confirmed by surveyor'],
  transformCheck: ['Not checked', 'No transformation needed', 'Checked against independent values', 'Issues found'],
  fieldCheck: ['Not done', 'Control verified in field', 'Independent check done', 'Issues found'],
}
const LABELS = { source: 'Source category', transcription: 'Transcription review', crsConfirmed: 'Coordinate-system confirmation', transformCheck: 'Transformation checks', fieldCheck: 'Boundary verification / field checks' }

export default function Lot() {
  const { job, update, addPoints, go } = useApp()
  const [plan, setPlan] = useState(''), [addr, setAddr] = useState(''), [plans, setPlans] = useState<PlanExtent[]>([]), [parcels, setParcels] = useState<Parcel[]>([])
  const [here, setHere] = useState<{ lon: number; lat: number; name: string } | null>(null)
  const [sel, setSel] = useState<Parcel | null>(null), [busy, setBusy] = useState(''), [err, setErr] = useState(''), [fit, setFit] = useState(''), [scanCat, setScanCat] = useState<SourceCat | null>(null), [prep, setPrep] = useState(false)
  const run = async (f: () => Promise<void>, msg: string) => { setErr(''); setBusy(msg); try { await f() } catch (e: any) { setErr(e.message) } finally { setBusy('') } }
  const near = (lon: number, lat: number, r = 80) => run(async () => { const p = await parcelsNear(lon, lat, r); setParcels(p); const hit = p.find(x => inPolygon(lon, lat, x.rings[0])); setSel(hit ?? null); setFit(String(Date.now())) }, 'Loading indicative cadastre…')
  const shapes: MapShape[] = [
    ...plans.map(p => ({ key: p.plan, rings: p.rings, color: '#6a3d9a', dashed: true, label: `${p.label} (${p.status}) – plan extent` })),
    ...parcels.map(p => ({ key: p.key, rings: p.rings, color: p === sel ? '#b3261e' : '#1f5f99', label: 'Indicative parcel – tap to select', onClick: () => setSel(p) })),
  ]
  const findAddr = () => { if (addr.trim()) run(async () => { let g = await geocode(addr), note = ''; const street = addr.replace(/^\s*(lot\s*)?[\d/\-a-z]*\d[a-z]?\s+/i, '') // OSM often lacks house numbers
        if (!g[0] && street !== addr) { g = await geocode(street); note = ' – house number not in OpenStreetMap, showing the street; tap your lot' }
        const num = addr.match(/^\s*(\d+[a-z]?)\s/i)?.[1]; if (g[0] && num && !note && !g[0].name.startsWith(num + ' ') && !g[0].name.startsWith(num + ',')) note = ' – house number not in OpenStreetMap, showing the street; tap your lot'
        if (!g[0]) throw new Error('Address not found. Add the suburb, e.g. “12 Smith St Wanneroo”.'); setHere({ ...g[0], name: g[0].name + note }); setPlans([]); await near(g[0].lon, g[0].lat, 150) }, 'Finding address…') }
  const b = job?.boundary
  const setB = (f: (x: NonNullable<typeof b>) => NonNullable<typeof b>) => update(j => ({ ...j, boundary: f(j.boundary) }))
  const marks = job?.points.filter(p => p.origin.provider) ?? []

  const short = (n: string) => n.split(',').slice(0, 2).join(',') + (n.includes(' – ') ? ' – ' + n.split(' – ').slice(1).join(' – ') : '')

  if (prep) return <div className="fill"><div className="pad">
    <button className="back" onClick={() => setPrep(false)}>← Map</button>
    <h2>Boundary prep</h2>
    <div className="note bad small"><b>Lot lines are indicative</b> (Landgate public cadastre). Not survey-accurate and not legal boundaries – more decimals or PCG94 does not fix that. Boundary re-establishment needs the cadastral survey process and professional judgement.</div>
    <div className="card"><h3>Find by plan number</h3>
        <div className="row" style={{ marginTop: 6 }}><input className="grow" placeholder="Plan, e.g. DP 36352" value={plan} onChange={e => setPlan(e.target.value)} /><button onClick={() => run(async () => { const p = await findPlan(plan); setPlans(p); if (!p.length) throw new Error('Plan not found in Landgate plan extents.'); const r = p[0].rings[0]; const lo = r.reduce((a, x) => a + x[0], 0) / r.length, la = r.reduce((a, x) => a + x[1], 0) / r.length; const pr = await parcelsNear(lo, la, 250); setHere(null); setParcels(pr); setSel(null); setFit(String(Date.now())); setPrep(false) }, 'Finding plan…')}>Find plan</button></div>
        <p className="mut">Lot numbers are not available free: Landgate's attributed cadastre (LGATE-217) is a paid subscription. Plan extents (LGATE-284) and parcel shapes (LGATE-001) are public. {plans[0]?.fieldRecords && `Field records for ${plans[0].label}: ${plans[0].fieldRecords}.`}</p>
      {sel && <p className="mut">Selected lot: {sel.source}, retrieved {perth(sel.retrieved)}. {LANDGATE.licence}</p>}
    </div>
      {job && b && <>
        <div className="card"><h3>Boundary preparation record</h3>
          <div className="row"><div className="grow"><label htmlFor="lr">Lot reference</label><input id="lr" value={b.lotRef ?? ''} onChange={e => setB(x => ({ ...x, lotRef: e.target.value }))} placeholder="e.g. Lot 12" /></div>
            <div className="grow"><label htmlFor="pr">Plan / diagram</label><input id="pr" value={b.planRef ?? ''} onChange={e => setB(x => ({ ...x, planRef: e.target.value }))} placeholder="e.g. DP 36352" /></div></div>
          {(Object.keys(OPTS) as (keyof typeof OPTS)[]).map(k => <div key={k}><label htmlFor={'st' + k}>{LABELS[k]}</label><select id={'st' + k} value={b.statuses[k]} onChange={e => setB(x => ({ ...x, statuses: { ...x.statuses, [k]: e.target.value } }))}>{OPTS[k].map(o => <option key={o}>{o}</option>)}</select></div>)}
          <p className="mut">These are your records. Setting a status does not certify a boundary or change the quality of any coordinates.</p>
          <label>Associated control marks</label>
          {marks.length ? marks.map(p => <label key={p.uid} className="inl"><input type="checkbox" checked={b.controlMarks.includes(p.uid)} onChange={e => setB(x => ({ ...x, controlMarks: e.target.checked ? [...x.controlMarks, p.uid] : x.controlMarks.filter(u => u !== p.uid) }))} />{p.pid} <span className="mut">({p.origin.provider})</span></label>) : <p className="mut">Add SSMs/RRMs from Find SSM / RRM first. <button className="sm" onClick={() => go('marks')}>Find marks</button></p>}
          <label htmlFor="fc">Field control used</label><textarea id="fc" rows={2} value={b.fieldControl ?? ''} onChange={e => setB(x => ({ ...x, fieldControl: e.target.value }))} />
          <label htmlFor="ic">Independent check information</label><textarea id="ic" rows={2} value={b.independentCheck ?? ''} onChange={e => setB(x => ({ ...x, independentCheck: e.target.value }))} />
          <label htmlFor="sn">Surveyor review notes</label><textarea id="sn" rows={3} value={b.notes ?? ''} onChange={e => setB(x => ({ ...x, notes: e.target.value }))} />
        </div>
        <Docs role="survey-plan" />
        <div className="card"><h3>Import documented boundary coordinates</h3>
          <p className="small">Original survey plans and records are not available free from Landgate; upload copies you are authorised to use. Choose what the coordinate table is:</p>
          <div className="row">{(['transcribed', 'user-table', 'documented-calc'] as SourceCat[]).map(c => <button key={c} className={scanCat === c ? 'pri' : ''} onClick={() => setScanCat(c)}>{SOURCE_LABEL[c]}</button>)}</div>
        </div>
        {scanCat && <Scan category={scanCat} onDone={() => { setScanCat(null); go('points') }} />}
        <div className="row pad"><button className="pri" onClick={() => go('export')}>Review proposed export points →</button></div>
      </>}
      {!job && <div className="note warn">Open a job to record the boundary preparation. <button className="sm" onClick={() => go('job')}>Jobs</button></div>}
  </div></div>

  return <MapView pins={here ? [{ key: 'addr', lat: here.lat, lon: here.lon, cls: 'J', text: '⌂', label: 'Address', title: here.name }] : []} focus={here && { ...here, r: 70 }} shapes={shapes} fitKey={fit} bottomPad={0.3} onMapTap={(lo, la) => { setHere(null); near(lo, la) }}>
    <form className="searchbar pill" onSubmit={e => { e.preventDefault(); findAddr() }}>
      <input placeholder="Search an address" value={addr} onChange={e => setAddr(e.target.value)} aria-label="Street address" enterKeyHint="search" />
      <button className="pri" type="submit" disabled={!!busy} aria-label="Show lots">→</button>
    </form>
    <div className="sheet auto"><div className="body">
      {busy ? <p className="mut">{busy}</p> : err ? <div className="note bad" role="alert">{err}</div>
        : sel ? <p><span className="tag ind">INDICATIVE</span> <b>Selected lot</b> · {sel.rings[0].length - 1} corners</p>
        : <p className="mut">{parcels.length ? 'Tap a lot to select it.' : 'Search an address or tap the map to see lot lines.'}</p>}
      {here && !busy && <p className="mut small">{short(here.name)}</p>}
      <div className="row">
        {sel && <button disabled={!job} onClick={() => addPoints(sel.rings[0].slice(0, -1).map(([lo, la], i): Point => ({
            uid: uid(), pid: `IND${i + 1}`, coords: [{ crs: 'GDA2020_LL', e: lo, n: la, cat: 'indicative-map', ref: 'Landgate LGATE-001 cadastre geometry (indicative)' }], h: null, hType: 'UNKNOWN', code: 'INDICATIVE',
            include: true, setout: false, review: 'n/a', flags: [], origin: { provider: 'Landgate cadastre (indicative)', retrieved: sel.retrieved, note: 'Indicative map geometry – reference only, never set-out.' },
          })), 'Indicative corners added as reference points (kept out of set-out exports).')}>Add corners (reference only)</button>}
        <button className="grow" onClick={() => setPrep(true)}>Boundary prep ›</button>
      </div>
      <p className="mut small">Lot lines © Landgate, indicative only – not survey-accurate, not legal boundaries.</p>
    </div></div>
  </MapView>
}
