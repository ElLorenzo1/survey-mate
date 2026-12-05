// Browser-only persistence (IndexedDB). Nothing syncs between devices; use job package export/import.
import { get, set, del, keys } from 'idb-keyval'
import { Job } from './model'

export const listJobs = async (): Promise<Job[]> => {
  const ks = (await keys()).filter(k => String(k).startsWith('job:'))
  const js = await Promise.all(ks.map(k => get<Job>(k)))
  return (js.filter(Boolean) as Job[]).sort((a, b) => b.updated.localeCompare(a.updated))
}
export const saveJob = (j: Job) => set('job:' + j.id, { ...j, updated: new Date().toISOString() })
export const deleteJob = async (j: Job) => { await Promise.all(j.docs.map(d => del('doc:' + d.id))); await del('job:' + j.id) }
export const saveDoc = (id: string, blob: Blob) => set('doc:' + id, blob)
export const getDoc = (id: string) => get<Blob>('doc:' + id)
export const deleteDoc = (id: string) => del('doc:' + id)

const b64 = (blob: Blob) => new Promise<string>((ok, no) => { const r = new FileReader(); r.onload = () => ok(String(r.result)); r.onerror = no; r.readAsDataURL(blob) })

/** Self-contained job package (JSON incl. uploaded files) for moving a job between phone and PC, and for backup. */
export async function exportPackage(j: Job, withFiles = true): Promise<Blob> {
  const files: Record<string, string> = {}
  if (withFiles) for (const d of j.docs) { const b = await getDoc(d.id); if (b) files[d.id] = await b64(b) }
  return new Blob([JSON.stringify({ format: 'survey-mate-job', version: 1, job: j, files })], { type: 'application/json' })
}
export async function importPackage(file: File): Promise<Job> {
  const p = JSON.parse(await file.text())
  if (p.format !== 'survey-mate-job' || !p.job?.id) throw new Error('Not a SURVEY MATE job package.')
  for (const [id, url] of Object.entries<string>(p.files || {})) await saveDoc(id, await (await fetch(url)).blob())
  await saveJob(p.job); return p.job
}

export const settings = {
  get: (k: string, d = '') => localStorage.getItem('sm:' + k) ?? d,
  set: (k: string, v: string) => localStorage.setItem('sm:' + k, v),
}

export function download(name: string, data: Blob | string, type = 'text/plain') {
  const blob = typeof data === 'string' ? new Blob([data], { type }) : data
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name
  document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 5000)
}
/** Phone share sheet (save to Files / send) when supported; falls back to download. */
export async function share(name: string, data: string, type = 'text/csv') {
  const f = new File([data], name, { type })
  if ((navigator as any).canShare?.({ files: [f] })) { try { await navigator.share({ files: [f], title: name }); return } catch { /* cancelled */ return } }
  download(name, data, type)
}
