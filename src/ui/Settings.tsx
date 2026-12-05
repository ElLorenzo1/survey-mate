import { useState } from 'react'
import { settings } from '../store'
import { LANDGATE } from '../providers/landgate'
import { MAINROADS } from '../providers/mainroads'

const SOURCES = [
  ['Landgate geodetic marks LGATE-076 / RMs LGATE-199', LANDGATE.marks.replace('/1', ''), 'Free, no account', 'Personal, non-commercial use unless Landgate agrees in writing. Work use: confirm with licensing@landgate.wa.gov.au.'],
  ['Landgate GOLA mark reports', 'https://gola.es.landgate.wa.gov.au/', 'Free, no account', 'Opened on Landgate\'s site. Values can be pasted in by you.'],
  ['Landgate cadastre LGATE-001 (no attributes) / plan extents LGATE-284', LANDGATE.cadastre.replace('/2', ''), 'Free, no account', 'Personal Use Licence. Indicative geometry only. Lot attributes (LGATE-217) are paid – not used.'],
  ['Main Roads WA Geodetic Control (RRMs)', MAINROADS.layer, 'Free, no account', 'CC BY 4.0 – attribution “Main Roads Western Australia”.'],
  ['ICSM GDA94→GDA2020 grid (EPSG:8447, WA subgrid)', 'https://github.com/OSGeo/PROJ-data/tree/master/au_icsm', 'Free, bundled with the app', 'CC BY 4.0 (ICSM).'],
  ['OpenStreetMap street map + Nominatim place search', 'https://operations.osmfoundation.org/policies/', 'Free, no account', 'ODbL, attribution required; light use only (Nominatim max 1 request/second).'],
  ['Esri World Imagery (satellite)', 'https://location.arcgis.com/pricing/', 'Free tier with your own ArcGIS Location Platform key (2M tiles/month)', 'Esri terms; attribution shown on map. Without a key no satellite layer is shown.'],
]

export default function Settings() {
  const [key, setKey] = useState(settings.get('esriKey')), [saved, setSaved] = useState(false)
  return <div className="pad"><h2>Settings &amp; sources</h2>
    <div className="card"><h3>Satellite imagery key</h3>
      <p className="small">Satellite imagery uses Esri World Imagery through <b>your own free ArcGIS Location Platform API key</b> (scope: basemaps). Create one at location.arcgis.com, restrict it to this site's address, and paste it here. It is stored only in this browser. Imagery can be displaced by a metre or more and its capture date varies – it is never live and never a survey reference.</p>
      <input value={key} onChange={e => { setKey(e.target.value.trim()); setSaved(false) }} placeholder="AAPT…" aria-label="Esri API key" />
      <div className="row" style={{ marginTop: 6 }}><button className="pri" onClick={() => { settings.set('esriKey', key); setSaved(true) }}>Save key</button>{saved && <span className="tag ok">Saved – reopen the map</span>}</div>
    </div>
    <div className="card"><h3>Data sources (checked 5 Dec 2026)</h3>
      {SOURCES.map(([n, u, a, l]) => <div key={n} style={{ borderBottom: '1px solid var(--line)', padding: '6px 0' }}><b>{n}</b><br /><a href={u} target="_blank" rel="noopener" className="small" style={{ wordBreak: 'break-all' }}>{u}</a><div className="small">{a}. {l}</div></div>)}
      <p className="small">Lookups go directly from your browser to each provider when you search. Nothing is cached or redistributed by this app. Retrieval times are shown with results – search again to refresh.</p>
    </div>
    <div className="card"><h3>Storage</h3><p className="small">Jobs, points and uploaded files are kept in this browser (IndexedDB) on this device only. Clearing browser data deletes them – download job packages as backups.</p></div>
    <div className="card small"><b>Limits of this tool.</b> Map pins, imagery and phone GPS help locate marks only. Coordinates computed by this app are labelled. Cadastral map geometry is indicative. Boundary determination requires the cadastral survey process and professional judgement.</div>
  </div>
}
