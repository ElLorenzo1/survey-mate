import { Grid, GridMeta, gridFromBytes } from './grid'
let cache: Promise<Grid> | null = null
/** Loads the EPSG:8447 WA grid (~6 MB, once per session, browser-cached). */
export function loadGrid(): Promise<Grid> {
  if (!cache) cache = (async () => {
    const base = import.meta.env.BASE_URL
    const meta: GridMeta = await (await fetch(base + 'grids/wa_8447.json')).json()
    const res = await fetch(base + 'grids/wa_8447.bin.gz')
    if (!res.ok || !res.body) throw new Error('Could not download the transformation grid.')
    const buf = await new Response(res.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer()
    return gridFromBytes(meta, new Uint8Array(buf))
  })().catch(e => { cache = null; throw e })
  return cache
}
