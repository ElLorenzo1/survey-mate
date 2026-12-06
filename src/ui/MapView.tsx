import { useEffect, useRef, useState } from 'react'
import L from 'leaflet'
import { settings } from '../store'

export interface MapPin { key: string; lat: number; lon: number; cls: string; text: string; label: string; title: string }
export interface MapShape { key: string; rings: [number, number][][]; color: string; dashed?: boolean; label?: string; onClick?: () => void }
interface Props {
  pins: MapPin[]; selected?: string; onSelect?: (k: string) => void
  circle?: { lat: number; lon: number; r: number } | null; shapes?: MapShape[]; draft?: [number, number][]
  onMapTap?: (lon: number, lat: number) => void; labels?: boolean
  apiRef?: (m: L.Map) => void; fitKey?: string; focus?: { lat: number; lon: number; r: number } | null; bottomPad?: number; children?: React.ReactNode
}
const WA: L.LatLngBoundsExpression = [[-35.2, 112.9], [-13.7, 129]]

export default function MapView(p: Props) {
  const el = useRef<HTMLDivElement>(null), map = useRef<L.Map>(undefined)
  const grp = useRef<L.LayerGroup>(undefined), shp = useRef<L.LayerGroup>(undefined), me = useRef<L.LayerGroup>(undefined)
  const [locating, setLocating] = useState(false), [locMsg, setLocMsg] = useState('')
  const tapRef = useRef(p.onMapTap); tapRef.current = p.onMapTap

  useEffect(() => {
    const m = L.map(el.current!, { zoomControl: false, attributionControl: true }).fitBounds(WA)
    const osm = L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '© OpenStreetMap contributors' })
    const key = settings.get('esriKey')
    const layers: Record<string, L.Layer> = { 'Street map (OpenStreetMap)': osm }
    if (key) layers['Satellite imagery (Esri World Imagery)'] = L.tileLayer(`https://ibasemaps-api.arcgis.com/arcgis/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}?token=${encodeURIComponent(key)}`, { maxZoom: 21, maxNativeZoom: 19, attribution: 'Powered by Esri | Esri, Maxar, Earthstar Geographics, GIS User Community' })
    ;(key ? layers['Satellite imagery (Esri World Imagery)'] : osm).addTo(m)
    L.control.layers(layers, {}, { position: 'topright' }).addTo(m)
    if (matchMedia('(pointer: fine)').matches) L.control.zoom({ position: 'topright' }).addTo(m) // phones pinch-zoom; +/- only for a mouse, kept clear of the search bar
    L.control.scale({ metric: true, imperial: false, position: 'bottomleft' }).addTo(m)
    const north = new L.Control({ position: 'bottomright' }); north.onAdd = () => Object.assign(L.DomUtil.create('div', 'lbl'), { innerHTML: '▲ N', title: 'North is up' }); north.addTo(m)
    grp.current = L.layerGroup().addTo(m); shp.current = L.layerGroup().addTo(m); me.current = L.layerGroup().addTo(m)
    m.on('click', (e: L.LeafletMouseEvent) => tapRef.current?.(e.latlng.lng, e.latlng.lat))
    map.current = m; p.apiRef?.(m)
    const ro = new ResizeObserver(() => m.invalidateSize()); ro.observe(el.current!)
    return () => { ro.disconnect(); m.remove() }
  }, [])

  useEffect(() => {
    const g = grp.current!; g.clearLayers()
    for (const x of p.pins) {
      const icon = L.divIcon({ className: '', html: `<div class="pin ${x.cls}${x.key === p.selected ? ' sel' : ''}" role="img" aria-label="${x.title}">${x.text}</div>${p.labels ? `<div class="lbl" style="position:absolute;left:30px;top:4px">${x.label}</div>` : ''}`, iconSize: [30, 30], iconAnchor: [15, 15] })
      L.marker([x.lat, x.lon], { icon, title: x.title, keyboard: true, zIndexOffset: x.key === p.selected ? 1000 : 0 }).on('click', () => p.onSelect?.(x.key)).addTo(g)
    }
    if (p.circle) L.circle([p.circle.lat, p.circle.lon], { radius: p.circle.r, color: '#1f5f99', weight: 2, fill: false, dashArray: '6 6', interactive: false }).addTo(g)
    if (p.circle) L.circleMarker([p.circle.lat, p.circle.lon], { radius: 5, color: '#1f5f99', fillOpacity: 1, interactive: false }).addTo(g)
    if (p.draft?.length) L.polygon(p.draft.map(([lo, la]) => [la, lo] as [number, number]), { color: '#b3261e', weight: 2, dashArray: '4 4' }).addTo(g)
  }, [p.pins, p.selected, p.circle, p.draft, p.labels])

  useEffect(() => {
    const g = shp.current!; g.clearLayers()
    for (const s of p.shapes ?? []) {
      const poly = L.polygon(s.rings.map(r => r.map(([lo, la]) => [la, lo] as [number, number])), { color: s.color, weight: 2, dashArray: s.dashed ? '6 4' : undefined, fillOpacity: .08 }).addTo(g)
      if (s.label) poly.bindTooltip(s.label, { permanent: false })
      if (s.onClick) poly.on('click', (e) => { L.DomEvent.stopPropagation(e); s.onClick!() })
    }
  }, [p.shapes])

  useEffect(() => {
    if (!p.fitKey || !map.current) return
    const pts: [number, number][] = p.pins.map(x => [x.lat, x.lon])
    const c = p.focus ?? p.circle // focus: fit to this area only, not to every (possibly huge) shape
    if (c) { const b = L.latLng(c.lat, c.lon).toBounds(c.r * 2); pts.push([b.getSouth(), b.getWest()], [b.getNorth(), b.getEast()]) }
    if (!p.focus) for (const s of p.shapes ?? []) for (const r of s.rings) for (const [lo, la] of r) pts.push([la, lo])
    if (pts.length) { const m = map.current; m.invalidateSize(); m.fitBounds(L.latLngBounds(pts), { maxZoom: 19, paddingTopLeft: [20, 70], paddingBottomRight: [60, Math.round(m.getSize().y * (p.bottomPad ?? 0.1))] }) }
  }, [p.fitKey])

  const locate = () => {
    if (!navigator.geolocation) return setLocMsg('This browser has no location service.')
    setLocating(true); setLocMsg('')
    navigator.geolocation.getCurrentPosition(pos => {
      setLocating(false)
      const { latitude: la, longitude: lo, accuracy } = pos.coords, g = me.current!
      g.clearLayers()
      L.circle([la, lo], { radius: accuracy, color: '#0a84ff', weight: 1, fillOpacity: .12, interactive: false }).addTo(g)
      L.circleMarker([la, lo], { radius: 7, color: '#fff', weight: 2, fillColor: '#0a84ff', fillOpacity: 1 }).bindTooltip(`Phone location ±${Math.round(accuracy)} m (approximate)`).addTo(g)
      map.current!.setView([la, lo], Math.max(map.current!.getZoom(), 17))
      setLocMsg(`Phone location ±${Math.round(accuracy)} m – approximate only.`)
    }, err => { setLocating(false); setLocMsg(err.code === 1 ? 'Location permission denied. Allow location for this site in browser settings.' : 'Could not get a location fix.') }, { enableHighAccuracy: true, timeout: 20000 })
  }
  const fit = () => {
    const pts = p.pins.map(x => [x.lat, x.lon] as [number, number]); if (pts.length) map.current!.fitBounds(L.latLngBounds(pts), { maxZoom: 19, paddingTopLeft: [20, 70], paddingBottomRight: [60, Math.round(map.current!.getSize().y * (p.bottomPad ?? 0.1))] })
  }
  return <div className="mapwrap">
    <div ref={el} className="map" role="application" aria-label="Map" />
    <div className="mapctl">
      <button onClick={locate} aria-label="Centre on my location" title="My location">{locating ? '…' : '◎'}</button>
      <button onClick={fit} aria-label="Fit all points" title="Fit all">⤢</button>
    </div>
    {locMsg && <div className="lbl" style={{ position: 'absolute', zIndex: 550, left: 60, bottom: 30, maxWidth: '70%' }}>{locMsg}</div>}
    {p.children}
  </div>
}
