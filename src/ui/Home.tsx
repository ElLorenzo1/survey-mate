import { useApp } from './ctx'
export default function Home() {
  const { go, job } = useApp()
  const B = (ic: string, t: string, s: string, to: Parameters<typeof go>[0]) => <button onClick={() => go(to)}><span className="ic" aria-hidden>{ic}</span><div><b>{t}</b><br /><span>{s}</span></div></button>
  return <div className="pad">
    {!job && <div className="note warn">No job open. <button className="sm" onClick={() => go('job')}>Create or open a job</button> to keep points, documents and exports together.</div>}
    <div className="big4">
      {B('📍', 'A. Find SSM / RRM', 'Landgate marks, RMs and Main Roads RRMs on the map', 'marks')}
      {B('📐', 'B. Find lot / boundary prep', 'Indicative lot geometry and documented set-out preparation', 'lot')}
      {B('📷', 'C. Scan drawing / table', 'Photo, screenshot, PDF or pasted text to checked points', 'scan')}
      {B('🔁', 'D. Convert coordinates', 'PCG94, PCG2020, MGA94, MGA2020 (zones 49–52)', 'convert')}
    </div>
    <div className="row" style={{ marginTop: 12 }}>
      <button onClick={() => go('job')}>🗂 Jobs</button><button onClick={() => go('points')}>☑ Selected points</button>
      <button onClick={() => go('reports')}>📄 Reports</button><button onClick={() => go('export')}>⬇ Export settings</button><button onClick={() => go('settings')}>⚙ Settings &amp; sources</button>
    </div>
    <div className="note small">Workflow: choose task → location or upload → select points → confirm source and target systems → review → download. Satellite imagery and phone GPS only help you find things – they never establish a boundary or a set-out position.</div>
  </div>
}
