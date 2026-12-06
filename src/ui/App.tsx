import { useEffect, useRef, useState } from 'react'
import { AppCtx, Screen } from './ctx'
import { Job, Point, perth } from '../model'
import { listJobs, saveJob } from '../store'
import { CRS } from '../geo/crs'
import { Mark } from '../providers/types'
import Home from './Home'
import Marks, { markToPoint } from './Marks'
import Convert from './Convert'
import JobScreen from './Job'
import Points from './Points'
import Export from './Export'
import Reports from './Reports'
import Settings from './Settings'
import Scan from './Scan'
import Lot from './Lot'

const NAV: [Screen, string, string][] = [['home', '⌂', 'Home'], ['marks', '🗺', 'Map'], ['job', '🗂', 'Job'], ['points', '☑', 'Points'], ['export', '⬇', 'Export']]

export default function App() {
  const [screen, setScreen] = useState<Screen>((location.hash.slice(1) as Screen) || 'home')
  const [job, setJobS] = useState<Job | null>(null), [toastMsg, setToast] = useState('')
  const t = useRef<number>(0)
  useEffect(() => { listJobs().then(js => { const id = localStorage.getItem('sm:open'); setJobS(js.find(j => j.id === id) ?? null) }) }, [])
  useEffect(() => { const f = () => { setScreen((location.hash.slice(1) as Screen) || 'home'); document.querySelector('main')?.scrollTo(0, 0) }; addEventListener('hashchange', f); return () => removeEventListener('hashchange', f) }, [])
  const go = (s: Screen) => { location.hash = s; setScreen(s); document.querySelector('main')?.scrollTo(0, 0) }
  const toast = (m: string) => { setToast(m); clearTimeout(t.current); t.current = window.setTimeout(() => setToast(''), 4000) }
  const setJob = (j: Job | null) => { setJobS(j); j ? localStorage.setItem('sm:open', j.id) : localStorage.removeItem('sm:open') }
  const update = (f: (j: Job) => Job) => setJobS(j => { if (!j) return j; const n = f(j); saveJob(n).catch(() => toast('Could not save – browser storage full?')); return n })
  const addPoints = (ps: Point[], msg?: string) => { if (!job) return toast('Open a job first.'); update(j => ({ ...j, points: [...j.points, ...ps] })); toast(msg ?? `${ps.length} point(s) added.`) }
  const addMark = (m: Mark) => { if (!job) return toast('Open or create a job first (Job tab).'); update(j => ({ ...j, points: [...j.points, markToPoint(m)], marks: [...j.marks.filter(x => x.key !== m.key), m] })); toast(`${m.name} added to ${job.name}.`) }
  const full = screen === 'marks' || screen === 'lot'
  return <AppCtx.Provider value={{ job, setJob, update, go, addPoints, addMark, toast }}>
    <div className="app">
      <header className="top">
        <button className="brand" onClick={() => go('home')} aria-label="SURVEY MATE home"><img src="logo.svg" alt="" /><span>SURVEY MATE</span></button>
        <button className="job" onClick={() => go('job')}>{job ? <>{job.name}<br /><span className={'chip' + (job.target ? '' : ' none')}>{job.target ? CRS[job.target].short : 'target not set'}</span></> : <span className="chip none">no job open</span>}</button>
      </header>
      <main style={full ? { overflow: 'hidden', position: 'relative' } : undefined}>
        {screen === 'home' && <Home />}{screen === 'marks' && <Marks />}{screen === 'convert' && <Convert />}{screen === 'job' && <JobScreen />}
        {screen === 'points' && <Points />}{screen === 'export' && <Export />}{screen === 'reports' && <Reports />}{screen === 'settings' && <Settings />}
        {screen === 'scan' && <Scan />}{screen === 'lot' && <Lot />}
      </main>
      {toastMsg && <div role="status" style={{ position: 'fixed', left: 12, right: 12, bottom: 70, zIndex: 2000, background: '#14324a', color: '#fff', padding: 12, borderRadius: 10, textAlign: 'center' }}>{toastMsg}</div>}
      <nav className="bottom">{NAV.map(([s, ic, l]) => <button key={s} className={screen === s ? 'on' : ''} onClick={() => go(s)} aria-current={screen === s ? 'page' : undefined}><span className="ic" aria-hidden>{ic}</span>{l}</button>)}</nav>
    </div>
  </AppCtx.Provider>
}
void perth
