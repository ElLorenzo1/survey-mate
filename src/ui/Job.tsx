import { useEffect, useState } from 'react'
import { useApp } from './ctx'
import { CrsSelect, OpSelect, ZoneHint } from './common'
import { Job as J, newJob, DocMeta, uid, nowIso, perth, perthStamp } from '../model'
import { listJobs, saveJob, deleteJob, exportPackage, importPackage, download, saveDoc, getDoc, deleteDoc } from '../store'
import { markDisplay } from './Marks'

export default function Job() {
  const { job, setJob, update, toast } = useApp()
  const [jobs, setJobs] = useState<J[]>([]), [name, setName] = useState('')
  const refresh = () => listJobs().then(setJobs)
  useEffect(() => { refresh() }, [job?.id])
  const lon = job?.marks[0] ? markDisplay(job.marks[0])[0] : undefined
  return <div className="pad">
    <h2>Jobs</h2>
    <div className="note warn small">Jobs are stored only in this browser on this device. They do not sync between phone and PC. Use “Download job package” to back up or move a job.</div>
    <div className="card"><h3>New job</h3><div className="row"><input className="grow" placeholder="Job name" value={name} onChange={e => setName(e.target.value)} /><button className="pri" disabled={!name.trim()} onClick={async () => { const j = newJob(name.trim()); await saveJob(j); setJob(j); setName(''); refresh() }}>Create</button></div>
      <label htmlFor="imp">Import job package (.json)</label><input id="imp" type="file" accept="application/json,.json" onChange={async e => { const f = e.target.files?.[0]; if (!f) return; try { const j = await importPackage(f); setJob(j); refresh(); toast('Job imported.') } catch (er: any) { toast(er.message) } }} />
    </div>
    {jobs.length > 0 && <div className="card"><h3>Saved jobs</h3>{jobs.map(j => <div key={j.id} className="row" style={{ borderBottom: '1px solid var(--line)', padding: '6px 0' }}>
      <div className="grow"><b>{j.name}</b> {j.id === job?.id && <span className="tag ok">open</span>}<br /><span className="mut">{j.points.length} points · updated {perth(j.updated)}</span></div>
      {j.id !== job?.id && <button className="sm" onClick={() => setJob(j)}>Open</button>}
      <button className="sm danger" onClick={async () => { if (confirm(`Delete job “${j.name}” and its uploaded documents from this device?`)) { await deleteJob(j); if (j.id === job?.id) setJob(null); refresh() } }}>Delete</button>
    </div>)}</div>}
    {job && <>
      <div className="card"><h3>Current job</h3>
        <label htmlFor="jn">Name</label><input id="jn" value={job.name} onChange={e => update(j => ({ ...j, name: e.target.value }))} />
        <label htmlFor="js">Site / location</label><input id="js" value={job.site} onChange={e => update(j => ({ ...j, site: e.target.value }))} />
        <CrsSelect id="jt" label="Target (export) system for this job" projectedOnly value={job.target} onChange={t => update(j => ({ ...j, target: t }))} />
        <ZoneHint lon={lon} />
        <OpSelect value={job.op} onChange={o => update(j => ({ ...j, op: o }))} />
        <label htmlFor="jno">Notes</label><textarea id="jno" rows={3} value={job.notes} onChange={e => update(j => ({ ...j, notes: e.target.value }))} />
      </div>
      <Docs />
      <div className="card"><h3>Backup &amp; transfer</h3>
        <div className="row"><button onClick={async () => download(`${job.name.replace(/\W+/g, '_')}_job_${perthStamp()}.json`, await exportPackage(job))}>Download job package (with files)</button>
          <button onClick={async () => download(`${job.name.replace(/\W+/g, '_')}_job_${perthStamp()}_nofiles.json`, await exportPackage(job, false))}>Package without files</button></div>
        <p className="mut">Open the package on another device under Jobs → Import.</p>
        {job.history.length > 0 && <><b>Export history</b>{job.history.map(h => <div key={h.at} className="small mono">{perth(h.at)} · {h.file} · {h.count} pts · {h.target}</div>)}</>}
      </div>
    </>}
  </div>
}

export function Docs({ role }: { role?: DocMeta['role'] }) {
  const { job, update } = useApp()
  if (!job) return null
  const docs = job.docs.filter(d => !role || d.role === role)
  const add = async (files: FileList | null, r: DocMeta['role']) => {
    for (const f of Array.from(files ?? [])) {
      if (f.size > 40e6) { alert(`${f.name} is larger than 40 MB – not added.`); continue }
      const d: DocMeta = { id: uid(), name: f.name, type: f.type || 'application/octet-stream', size: f.size, added: nowIso(), role: r }
      await saveDoc(d.id, f); update(j => ({ ...j, docs: [...j.docs, d] }))
    }
  }
  const open = async (d: DocMeta) => { const b = await getDoc(d.id); if (b) window.open(URL.createObjectURL(b), '_blank') }
  return <div className="card"><h3>{role === 'survey-plan' ? 'Survey plans & authorised records' : 'Documents'}</h3>
    <p className="mut">Stored in this browser only. Upload only copies you are authorised to use.</p>
    {docs.map(d => <div key={d.id} className="card" style={{ margin: '6px 0' }}>
      <div className="row"><b className="grow">{d.name}</b><span className="tag">{d.role}</span><button className="sm" onClick={() => open(d)}>View</button>
        <button className="sm danger" onClick={async () => { if (confirm(`Delete ${d.name}?`)) { await deleteDoc(d.id); update(j => ({ ...j, docs: j.docs.filter(x => x.id !== d.id) })) } }}>Delete</button></div>
      <div className="row"><input className="grow" placeholder="Document ID (e.g. DP 12345, drawing no.)" value={d.docRef ?? ''} onChange={e => update(j => ({ ...j, docs: j.docs.map(x => x.id === d.id ? { ...x, docRef: e.target.value } : x) }))} />
        <input style={{ width: 120 }} placeholder="Revision" value={d.revision ?? ''} onChange={e => update(j => ({ ...j, docs: j.docs.map(x => x.id === d.id ? { ...x, revision: e.target.value } : x) }))} /></div>
    </div>)}
    <label htmlFor={'up' + (role ?? '')}>Add {role === 'survey-plan' ? 'survey plan / record' : 'document'} (PDF, image)</label>
    <input id={'up' + (role ?? '')} type="file" multiple accept="application/pdf,image/*" onChange={e => add(e.target.files, role ?? 'other')} />
  </div>
}
