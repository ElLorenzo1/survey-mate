import { useMemo, useState } from 'react'
import L from 'leaflet'
import MapView, { MapPin } from './MapView'
import { useApp } from './ctx'
import { Mark } from '../providers/types'
import { searchLandgate, LANDGATE } from '../providers/landgate'
import { searchMainRoads, mainRoadsAttachments, MAINROADS } from '../providers/mainroads'
import { geocode, Place } from '../providers/geocode'
import { parseGola } from '../providers/gola'
import { bbox, distM, inPolygon } from '../geo/distance'
import { CRS, CrsId } from '../geo/crs'
import { convert, displayLL } from '../geo/transform'
import { CrsSelect, Status, fmt, gmaps } from './common'
import { Point, uid, perth } from '../model'

type Mode = 'near' | 'place' | 'name' | 'coord' | 'pin' | 'view' | 'draw'
const RADII = [250, 500, 1000, 2000, 5000]
const pinCls = (m: Mark) => (m.provider === 'Main Roads WA' ? 'M' : m.type === 'SSM' ? 'S' : m.type === 'Benchmark' ? 'B' : 'R') + (m.statusUsable === false ? ' X' : '')
const pinText = (m: Mark) => m.provider === 'Main Roads WA' ? 'RRM' : m.type === 'SSM' ? 'S' : m.type === 'Benchmark' ? 'BM' : 'RM'
export const markDisplay = (m: Mark): [number, number] => displayLL(m.lon, m.lat, m.llDatum === 'GDA94' ? 'GDA94_LL' : 'GDA2020_LL')

export function markToPoint(m: Mark): Point {
  const coords: Point['coords'] = m.coords.filter(c => c.crs in CRS).map(c => ({ crs: c.crs as CrsId, e: c.e, n: c.n, cat: c.status === 'published' ? 'published' as const : 'computed' as const, ref: `${m.provider} ${c.note?.startsWith('GOLA') ? c.note : 'published'} ${c.crs}` }))
  coords.push({ crs: m.llDatum === 'GDA94' ? 'GDA94_LL' : 'GDA2020_LL', e: m.lon, n: m.lat, cat: 'published', ref: `${m.provider} published ${m.llDatum} lat/long` })
  return {
    uid: uid(), pid: m.provider === 'Main Roads WA' ? m.id.replace(/\s+/g, '') : (m.name.replace(/\s+/g, '').slice(0, 30)), coords,
    h: m.height?.value ?? null, hType: m.height?.type ?? 'UNKNOWN', hDatum: m.height?.datum, code: m.type.split(' ')[0],
    include: true, setout: false, review: 'n/a', flags: m.statusUsable === false ? [`Physical status: ${m.status} – not usable as control unless re-established`] : [],
    origin: { provider: m.provider, markId: m.id, url: m.reportUrl ?? m.sourceUrl, retrieved: m.retrieved, note: [...m.cautions].join(' ') },
  }
}

export default function Marks() {
  const { addMark, job } = useApp()
  const [mode, setMode] = useState<Mode>('near'), [radius, setRadius] = useState(1000), [custom, setCustom] = useState('')
  const [q, setQ] = useState(''), [places, setPlaces] = useState<Place[]>([])
  const [ce, setCe] = useState(''), [cn, setCn] = useState(''), [ccrs, setCcrs] = useState<CrsId | null>(null)
  const [prov, setProv] = useState({ lg: true, rm: true, mr: true })
  const [center, setCenter] = useState<{ lat: number; lon: number } | null>(null)
  const [draft, setDraft] = useState<[number, number][]>([]), [poly, setPoly] = useState<[number, number][] | null>(null)
  const [marks, setMarks] = useState<Mark[]>([]), [busy, setBusy] = useState(''), [errs, setErrs] = useState<string[]>([]), [info, setInfo] = useState('')
  const [sel, setSel] = useState<string>(), [sheet, setSheet] = useState(0), [panel, setPanel] = useState(true), [labels, setLabels] = useState(false)
  const [flt, setFlt] = useState({ type: '', status: '', height: '', crs: '' }), [fit, setFit] = useState('')
  const [map, setMap] = useState<L.Map>()

  const r = mode === 'view' || mode === 'draw' || mode === 'name' ? 0 : (custom ? Math.min(20000, Math.max(10, +custom || 0)) : radius)

  async function run(c?: { lat: number; lon: number } | null, area?: [number, number][] | null) {
    setErrs([]); setInfo(''); setBusy('Searching official sources…'); setSel(undefined)
    let box: [number, number, number, number] | undefined, text: string | undefined
    if (mode === 'name') text = q
    else if (mode === 'view' && map) { const b = map.getBounds(); box = [b.getWest(), b.getSouth(), b.getEast(), b.getNorth()] }
    else if (mode === 'draw' && area) { const xs = area.map(p => p[0]), ys = area.map(p => p[1]); box = [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)] }
    else if (c) box = bbox(c.lon, c.lat, r)
    else { setBusy(''); return setErrs(['Choose a search location first.']) }
    if (box && (box[2] - box[0]) * (box[3] - box[1]) > 0.25) { setBusy(''); return setErrs(['Search area is too large. Zoom in or use a smaller radius.']) }
    const jobs: Promise<{ marks: Mark[]; truncated: boolean }>[] = []
    if (prov.lg || prov.rm) jobs.push(searchLandgate({ bbox: box, text, withRMs: prov.rm }).then(x => prov.lg ? x : { ...x, marks: x.marks.filter(m => m.type.startsWith('RM')) }))
    if (prov.mr) jobs.push(searchMainRoads({ bbox: box, text }))
    const res = await Promise.allSettled(jobs)
    let all: Mark[] = []; const e: string[] = []; let trunc = false
    for (const x of res) x.status === 'fulfilled' ? (all.push(...x.value.marks), trunc ||= x.value.truncated) : e.push(String(x.reason?.message ?? x.reason))
    if (c) { all.forEach(m => { const [lo, la] = markDisplay(m); m.dist = distM(c.lon, c.lat, lo, la) }); all = all.filter(m => m.dist! <= r || mode === 'name') }
    if (area) all = all.filter(m => inPolygon(m.lon, m.lat, area))
    all.sort((a, b) => (a.dist ?? 0) - (b.dist ?? 0) || a.name.localeCompare(b.name))
    setMarks(all); setErrs(e); setBusy(''); setSheet(1); setPanel(false); setFit(String(Date.now()))
    setInfo(`${all.length} result${all.length === 1 ? '' : 's'} · retrieved ${perth()}${trunc ? ' · result limit reached – narrow the search' : ''}`)
  }

  const nearMe = () => {
    setBusy('Getting phone location…')
    navigator.geolocation.getCurrentPosition(p => { const c = { lat: p.coords.latitude, lon: p.coords.longitude }; setCenter(c); setInfo(`Phone location ±${Math.round(p.coords.accuracy)} m (approximate)`); run(c) },
      e => { setBusy(''); setErrs([e.code === 1 ? 'Location permission denied. Allow location for this site, or use another search method.' : 'Could not get a phone location.']) }, { enableHighAccuracy: true, timeout: 20000 })
  }
  const fromCoord = () => {
    if (!ccrs) return setErrs(['Confirm the coordinate system of the entered point.'])
    try { const res = convert(+ce, +cn, ccrs, CRS[ccrs].datum === 'GDA94' ? 'GDA94_LL' : 'GDA2020_LL', undefined, null); const [lo, la] = displayLL(res.e, res.n, CRS[ccrs].datum === 'GDA94' ? 'GDA94_LL' : 'GDA2020_LL'); const c = { lat: la, lon: lo }; setCenter(c); run(c) }
    catch (e: any) { setErrs([e.message]) }
  }

  const shown = useMemo(() => marks.filter(m =>
    (!flt.type || pinText(m) === flt.type) &&
    (!flt.status || (flt.status === 'ok' ? m.statusUsable === true : flt.status === 'bad' ? m.statusUsable === false : m.statusUsable === null)) &&
    (!flt.height || (flt.height === 'ahd' ? m.height?.type === 'AHD' : !m.height)) &&
    (!flt.crs || m.coords.some(c => String(c.crs).startsWith(flt.crs)))), [marks, flt])
  const pins: MapPin[] = shown.map(m => { const [lon, lat] = markDisplay(m); return { key: m.key, lat, lon, cls: pinCls(m), text: pinText(m), label: m.name, title: `${m.name} (${m.type}, ${m.provider}) ${m.status}` } })
  const current = marks.find(m => m.key === sel)

  const onTap = (lon: number, lat: number) => {
    if (mode === 'pin') { const c = { lat, lon }; setCenter(c); run(c) }
    else if (mode === 'draw') setDraft(d => [...d, [lon, lat]])
  }

  return <MapView pins={pins} selected={sel} onSelect={k => { setSel(k); setSheet(s => Math.max(s, 1)) }} circle={center && r ? { ...center, r } : null}
    draft={mode === 'draw' ? draft : undefined} shapes={poly ? [{ key: 'area', rings: [poly], color: '#b3261e', dashed: true }] : []} onMapTap={onTap} labels={labels} apiRef={setMap} fitKey={fit} bottomPad={0.5}>
    {panel ? <div className="searchbar">
      <div className="row"><b className="grow">Find SSM / BM / RM / RRM</b><button className="sm" onClick={() => setPanel(false)} aria-label="Hide search">Hide</button></div>
      <label htmlFor="mode">Search by</label>
      <select id="mode" value={mode} onChange={e => { setMode(e.target.value as Mode); setDraft([]) }}>
        <option value="near">My current location</option><option value="place">Address / suburb</option><option value="name">Mark number or name</option>
        <option value="coord">A coordinate</option><option value="pin">Tap a point on the map</option><option value="view">Current map view</option><option value="draw">Draw a search area</option>
      </select>
      {mode === 'place' && <div className="row" style={{ marginTop: 6 }}><input className="grow" placeholder="e.g. Pearsall or 12 Smith St Wanneroo" value={q} onChange={e => setQ(e.target.value)} /><button onClick={async () => { setBusy('Finding place…'); try { const p = await geocode(q); setPlaces(p); if (!p.length) setErrs(['No matching place in WA.']) } catch (e: any) { setErrs([e.message]) } setBusy('') }}>Find</button></div>}
      {mode === 'place' && places.map(p => <button key={p.name} className="sm" style={{ display: 'block', width: '100%', textAlign: 'left', marginTop: 4 }} onClick={() => { const c = { lat: p.lat, lon: p.lon }; setCenter(c); setPlaces([]); run(c) }}>{p.name}</button>)}
      {mode === 'place' && <div className="mut">Place search © OpenStreetMap (Nominatim). Locates the area only.</div>}
      {mode === 'name' && <input style={{ marginTop: 6 }} placeholder="e.g. GNANGARA 50, 104997, UMET 107" value={q} onChange={e => setQ(e.target.value)} />}
      {mode === 'coord' && <><CrsSelect id="ccrs" label="Point's coordinate system" value={ccrs} onChange={setCcrs} />
        <div className="row"><input className="grow" inputMode="decimal" placeholder={ccrs && !CRS[ccrs].projected ? 'Longitude' : 'Easting'} value={ce} onChange={e => setCe(e.target.value)} /><input className="grow" inputMode="decimal" placeholder={ccrs && !CRS[ccrs].projected ? 'Latitude' : 'Northing'} value={cn} onChange={e => setCn(e.target.value)} /></div></>}
      {mode === 'pin' && <div className="note">Tap the map where you want to search.</div>}
      {mode === 'draw' && <div className="note">Tap the map to add corners ({draft.length} so far), then Search area.</div>}
      {r > 0 && <><label>Radius</label><div className="row">{RADII.map(x => <button key={x} className={'sm' + (radius === x && !custom ? ' pri' : '')} onClick={() => { setRadius(x); setCustom('') }}>{x < 1000 ? x + ' m' : x / 1000 + ' km'}</button>)}
        <input style={{ width: 110 }} inputMode="numeric" placeholder="custom m" value={custom} onChange={e => setCustom(e.target.value.replace(/\D/g, ''))} aria-label="Custom radius in metres" /></div></>}
      <div className="row"><label className="inl"><input type="checkbox" checked={prov.lg} onChange={e => setProv({ ...prov, lg: e.target.checked })} />Landgate SSM/BM</label>
        <label className="inl"><input type="checkbox" checked={prov.rm} onChange={e => setProv({ ...prov, rm: e.target.checked })} />Landgate RMs</label>
        <label className="inl"><input type="checkbox" checked={prov.mr} onChange={e => setProv({ ...prov, mr: e.target.checked })} />Main Roads RRMs</label></div>
      <div className="row">
        {mode === 'near' && <button className="pri grow" onClick={nearMe} disabled={!!busy}>Search near me</button>}
        {mode === 'name' && <button className="pri grow" onClick={() => { setCenter(null); run(null) }} disabled={!q.trim() || !!busy}>Search</button>}
        {mode === 'coord' && <button className="pri grow" onClick={fromCoord} disabled={!!busy}>Search around point</button>}
        {mode === 'view' && <button className="pri grow" onClick={() => { setCenter(null); run(null) }} disabled={!!busy}>Search this map view</button>}
        {mode === 'draw' && <><button className="pri grow" disabled={draft.length < 3 || !!busy} onClick={() => { setPoly(draft); setCenter(null); run(null, draft) }}>Search area</button><button onClick={() => { setDraft([]); setPoly(null) }}>Clear</button></>}
      </div>
    </div> : <div className="searchbar" style={{ right: 60 }}><div className="row"><button className="sm grow" onClick={() => setPanel(true)}>🔍 Search</button><label className="inl" style={{ margin: 0 }}><input type="checkbox" checked={labels} onChange={e => setLabels(e.target.checked)} />Labels</label></div></div>}

    <div className={'sheet s' + sheet}>
      <button className="grab" onClick={() => setSheet((sheet + 1) % 3)} aria-label="Resize panel"><i /> {busy || info || 'Results'}</button>
      <div className="body">
        {errs.map(e => <div key={e} className="note bad" role="alert">{e} <button className="sm" onClick={() => run(center, poly)}>Retry</button></div>)}
        {current ? <MarkDetail m={current} onBack={() => setSel(undefined)} onAdd={() => addMark(current)} inJob={!!job?.points.some(p => p.origin.markId === current.id && p.origin.provider === current.provider)} onUpdate={m => setMarks(ms => ms.map(x => x.key === m.key ? m : x))} /> : <>
          {marks.length > 0 && <div className="row filters" style={{ margin: '6px 0' }}>
            <select style={{ width: 'auto' }} aria-label="Mark type" value={flt.type} onChange={e => setFlt({ ...flt, type: e.target.value })}><option value="">All types</option><option value="S">SSM</option><option value="BM">Benchmark</option><option value="RM">Landgate RM</option><option value="RRM">Main Roads RRM</option></select>
            <select style={{ width: 'auto' }} aria-label="Physical status" value={flt.status} onChange={e => setFlt({ ...flt, status: e.target.value })}><option value="">Any status</option><option value="ok">✓ Located / good</option><option value="bad">✗ Destroyed / missing / disturbed</option><option value="unk">? Unknown</option></select>
            <select style={{ width: 'auto' }} aria-label="Height" value={flt.height} onChange={e => setFlt({ ...flt, height: e.target.value })}><option value="">Any height</option><option value="ahd">Has AHD height</option><option value="none">No height</option></select>
            <select style={{ width: 'auto' }} aria-label="Coordinate system" value={flt.crs} onChange={e => setFlt({ ...flt, crs: e.target.value })}><option value="">Any published system</option><option value="MGA2020">MGA2020</option><option value="MGA94">MGA94</option><option value="PCG2020">PCG2020</option><option value="PCG94">PCG94</option></select>
          </div>}
          {!busy && marks.length === 0 && !errs.length && <p className="mut">No search yet. Use 🔍 Search. Destroyed and missing marks are shown with ✗ and are never treated as usable control.</p>}
          {shown.map(m => <button key={m.key} className={'res' + (m.key === sel ? ' sel' : '')} onClick={() => setSel(m.key)}>
            <div className={'pin ' + pinCls(m)} aria-hidden>{pinText(m)}</div>
            <div style={{ flex: 1, minWidth: 0 }}><b>{m.name}</b> <span className="mut">{m.type} · {m.provider}{m.parent ? ` · RM of ${m.parent.name}` : ''}</span><br />
              <Status s={m.status} usable={m.statusUsable} />{m.statusDate && <span className="mut"> {m.statusDate}</span>}
              <span className="tag">{m.height ? `${m.height.datum} ${fmt(m.height.value)}` : 'no height'}</span>
              {m.coords.filter(c => c.status === 'published').map(c => <span key={String(c.crs)} className="tag">{String(c.crs).replace('_', ' z')}</span>)}
            </div>
            {m.dist != null && <div className="mono small">{m.dist < 1000 ? Math.round(m.dist) + ' m' : (m.dist / 1000).toFixed(2) + ' km'}</div>}
          </button>)}
          {marks.length > 0 && <p className="mut">Distances are approximate ground distances from the search point to each mark's display location. Sources: {LANDGATE.licence} {MAINROADS.licence}</p>}
        </>}
      </div>
    </div>
  </MapView>
}

function MarkDetail({ m, onBack, onAdd, inJob, onUpdate }: { m: Mark; onBack: () => void; onAdd: () => void; inJob: boolean; onUpdate: (m: Mark) => void }) {
  const [att, setAtt] = useState<{ name: string; url: string; type: string }[] | null>(null), [err, setErr] = useState(''), [paste, setPaste] = useState(''), [showPaste, setShowPaste] = useState(false)
  const [lon, lat] = markDisplay(m), g = gmaps(lat, lon)
  const computed = m.coords.length === 0 ? (['MGA2020_50', 'PCG2020'] as CrsId[]).flatMap(t => { try { return [{ t, ...convert(m.lon, m.lat, m.llDatum === 'GDA94' ? 'GDA94_LL' : 'GDA2020_LL', t, undefined, null) }] } catch { return [] } }).filter(x => CRS[x.t].datum === m.llDatum && !x.warnings.length) : []
  const applyGola = () => {
    const g = parseGola(paste)
    if (!g.values.length) return setErr('Could not find coordinates in the pasted text. Copy the whole GOLA “Mark Details” page.')
    if (g.pointNo && g.pointNo !== m.id && g.pointNo !== m.parent?.id) return setErr(`Pasted page is for point ${g.pointNo}, not ${m.id}. Nothing was added.`)
    if (m.type.startsWith('RM')) return setErr('Pasted values belong to the parent SSM, not this RM. Open the parent mark instead.')
    const at = perth()
    const extra = g.values.filter(v => !m.coords.some(c => c.crs === v.crs && Math.abs(c.e - v.e) < 0.0005 && Math.abs(c.n - v.n) < 0.0005)).map(v => ({ crs: v.crs, e: v.e, n: v.n, status: 'published' as const, note: `GOLA page pasted by user ${at}` }))
    onUpdate({ ...m, coords: [...m.coords, ...extra] }); setShowPaste(false); setErr(''); setPaste('')
  }
  return <div>
    <div className="row" style={{ margin: '4px 0' }}><button className="sm" onClick={onBack}>← Results</button><b className="grow">{m.name}</b></div>
    <div className="kv">
      <span>Official ID</span><span className="mono">{m.id}</span><span>Type</span><span>{m.type}</span><span>Provider</span><span>{m.provider}</span>
      {m.parent && <><span>Parent mark</span><span>{m.parent.name} ({m.parent.id})</span></>}
      <span>Physical status</span><span><Status s={m.status} usable={m.statusUsable} /></span><span>Status date</span><span>{m.statusDate ?? '—'}</span>
      {m.dist != null && <><span>Distance</span><span>{Math.round(m.dist)} m from search point (approx.)</span></>}
      <span>Uncertainty</span><span>{m.uncertainty ?? '—'}{m.accuracy ? ` · relative ${m.accuracy}` : ''}</span>
      {m.method && <><span>Horizontal method</span><span>{m.method}</span></>}{m.coordDate && <><span>Coordinate date</span><span>{m.coordDate}</span></>}
      <span>Height</span><span>{m.height ? `${fmt(m.height.value)} m · ${m.height.datum} (${m.height.type === 'AHD' ? 'AHD orthometric' : 'datum unclear'})${m.height.accuracy ? ' · ' + m.height.accuracy : ''}` : 'No height published'}</span>
      {m.ellHeight && <><span>Ellipsoidal h</span><span>{m.ellHeight.note ?? fmt(m.ellHeight.value) + ' m (ellipsoidal, not AHD)'}</span></>}
      {m.rm && <><span>From parent</span><span>az {m.rm.az ?? '—'}° ({m.rm.azType}), dist {m.rm.dist ?? '—'} m ({m.rm.distType}), ΔH {m.rm.dh ?? '—'} m</span></>}
      <span>Retrieved</span><span>{perth(m.retrieved)}</span>
    </div>
    {m.statusUsable === false && <div className="note bad">This mark is recorded as <b>{m.status}</b>. Do not use it as control unless it has been re-established.</div>}
    {m.cautions.map(c => <div key={c} className="note warn">{c}</div>)}
    <h3 style={{ margin: '10px 0 4px' }}>Coordinates</h3>
    <div className="tablewrap"><table><thead><tr><th>System</th><th>Easting</th><th>Northing</th><th>Kind</th></tr></thead><tbody>
      {m.coords.map((c, i) => <tr key={i}><td>{String(c.crs).replace('_', ' zone ')}</td><td className="num mono">{fmt(c.e)}</td><td className="num mono">{fmt(c.n)}</td><td className="small">{c.status === 'published' ? 'Published' : 'App-computed'}{c.note ? ' – ' + c.note : ''}</td></tr>)}
      <tr><td>{m.llDatum} lat/long</td><td className="num mono">{m.lon.toFixed(8)}</td><td className="num mono">{m.lat.toFixed(8)}</td><td className="small">Published by {m.provider}</td></tr>
      {computed.map(c => <tr key={c.t}><td>{CRS[c.t].short}</td><td className="num mono">{fmt(c.e)}</td><td className="num mono">{fmt(c.n)}</td><td className="small">Computed by this app (projection of published lat/long)</td></tr>)}
    </tbody></table></div>
    <p className="mut">Other systems are computed at export and labelled as app-computed. Published values are used when they exist in the export system.</p>
    <div className="row" style={{ marginTop: 8 }}>
      <button className="pri grow" disabled={inJob} onClick={onAdd}>{inJob ? '✓ In current job' : '+ Add to job'}</button>
      <a href={g.open} target="_blank" rel="noopener"><button>Open in Google Maps</button></a>
      <a href={g.dir} target="_blank" rel="noopener"><button>Directions</button></a>
    </div>
    <p className="mut">Map links use the mark's display location (GDA2020{m.llDatum === 'GDA94' ? ', shifted from GDA94 for display' : ''}). Imagery and phone GPS are approximate – they help find the mark, not set it out.</p>
    <h3 style={{ margin: '10px 0 4px' }}>Reports &amp; diagrams</h3>
    <div className="row">
      {m.reportUrl && <a href={m.reportUrl} target="_blank" rel="noopener"><button>{m.reportKind ?? 'Report'} ↗</button></a>}
      {m.diagramUrl && <a href={m.diagramUrl} target="_blank" rel="noopener"><button>{m.diagramKind ?? 'Diagram'} ↗</button></a>}
      {m.provider === 'Main Roads WA' && <button onClick={async () => { try { setAtt(await mainRoadsAttachments(m)) } catch (e: any) { setErr(e.message) } }}>Load reports</button>}
      <a href={m.sourceUrl} target="_blank" rel="noopener"><button className="sm">Source record ↗</button></a>
    </div>
    {att && (att.length ? att.map(a => <div key={a.url}><a href={a.url} target="_blank" rel="noopener">{a.name}</a> <span className="mut">({a.type}, official Main Roads attachment)</span></div>) : <div className="note warn">No report is attached to this mark in the Main Roads service.</div>)}
    {m.provider === 'Landgate' && !m.type.startsWith('RM') && <>
      <button className="sm" style={{ marginTop: 8 }} onClick={() => setShowPaste(!showPaste)}>Paste GOLA report (adds official MGA94 / PCG94 / PCG2020)</button>
      {showPaste && <div className="card"><p className="small">Open the GOLA report above, select all text on the page, copy, and paste it here. The values are read from your copy of the official page and labelled “published (GOLA)”. Landgate's site has no open API for these values.</p>
        <textarea rows={5} value={paste} onChange={e => setPaste(e.target.value)} aria-label="Pasted GOLA text" /><button className="pri" onClick={applyGola}>Read values</button></div>}
    </>}
    {err && <div className="note bad">{err}</div>}
    <p className="mut">Licence: {m.licence}</p>
  </div>
}
