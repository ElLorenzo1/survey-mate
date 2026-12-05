"""Reference values from PROJ (pyproj) - an independent implementation of the EPSG operations - for test/fixtures.json.
Needs the ICSM grid tif in PROJ_DATA dir given as argv[1]."""
import sys, json, random, pyproj
from pyproj import Transformer
pyproj.datadir.append_data_dir(sys.argv[1])
pyproj.network.set_network_enabled(False)
random.seed(42)
info = f'PROJ {pyproj.proj_version_str}, pyproj {pyproj.__version__}'
def pts(w,s,e,n,k): return [(random.uniform(w,e), random.uniform(s,n)) for _ in range(k)]
WA = (112.6, -35.3, 128.8, -13.6)
out = {'engine': info, 'cases': []}
def add(name, src, dst, inp, op=None):
    if op: t = Transformer.from_pipeline(op)
    else: t = Transformer.from_crs(src, dst, always_xy=True, only_best=True)
    cases = []
    for x, y in inp:
        X, Y = t.transform(x, y)
        cases.append([x, y, X, Y])
    out['cases'].append({'name': name, 'src': src, 'dst': dst, 'operation': t.description, 'points': cases})
G8447 = '+proj=pipeline +step +proj=unitconvert +xy_in=deg +xy_out=rad +step +proj=hgridshift +grids=au_icsm_GDA94_GDA2020_conformal_and_distortion.tif +step +proj=unitconvert +xy_in=rad +xy_out=deg'
G8447I = G8447.replace('+proj=hgridshift', '+inv +proj=hgridshift')
H8048 = '+proj=pipeline +step +proj=unitconvert +xy_in=deg +xy_out=rad +step +proj=cart +ellps=GRS80 +step +proj=helmert +x=0.06155 +y=-0.01087 +z=-0.04019 +rx=-0.0394924 +ry=-0.0327221 +rz=-0.0328979 +s=-0.009994 +convention=coordinate_frame +step +inv +proj=cart +ellps=GRS80 +step +proj=unitconvert +xy_in=rad +xy_out=deg'
H8048I = H8048.replace('+step +proj=helmert', '+step +inv +proj=helmert')
add('GDA94->GDA2020 EPSG:8447', 'GDA94_LL', 'GDA2020_LL', pts(*WA, 400), G8447)
add('GDA2020->GDA94 EPSG:8447 inverse', 'GDA2020_LL', 'GDA94_LL', pts(*WA, 400), G8447I)
add('GDA94->GDA2020 EPSG:8048', 'GDA94_LL', 'GDA2020_LL', pts(*WA, 200), H8048)
add('GDA2020->GDA94 EPSG:8048 inverse', 'GDA2020_LL', 'GDA94_LL', pts(*WA, 200), H8048I)
PCG = (115.44, -33.42, 116.09, -31.33)
add('GDA94 -> PCG94', 'GDA94_LL', 'PCG94', pts(*PCG, 100)) if False else None
for z, (w, e) in {49: (112.9, 114.0), 50: (114.0, 120.0), 51: (120.0, 126.0), 52: (126.0, 128.9)}.items():
    for d, ep in (('MGA94', 28300), ('MGA2020', 7800)):
        geo = 4283 if d == 'MGA94' else 7844
        t = Transformer.from_crs(geo, ep + z, always_xy=True)
        p = pts(w, -35.3, e, -13.7, 60)
        out['cases'].append({'name': f'{d} zone {z} projection', 'src': f'{d.replace("MGA","GDA")}_LL', 'dst': f'{d}_{z}', 'operation': t.description, 'points': [[x, y, *t.transform(x, y)] for x, y in p]})
for d, ep, geo in (('PCG94', 10464, 4283), ('PCG2020', 8031, 7844)):
    t = Transformer.from_crs(geo, ep, always_xy=True)
    out['cases'].append({'name': f'{d} projection', 'src': f'{"GDA94" if d=="PCG94" else "GDA2020"}_LL', 'dst': d, 'operation': t.description, 'points': [[x, y, *t.transform(x, y)] for x, y in pts(*PCG, 100)]})
# full chains grid -> grid through EPSG:8447
def chain(name, src_epsg, dst_epsg, src, dst, fwd, k=100, box=PCG):
    a = Transformer.from_crs(4283 if 'GDA94' in fwd else 7844, src_epsg, always_xy=True)
    ll = pts(*box, k)
    inp = [a.transform(x, y) for x, y in ll]
    p1 = Transformer.from_crs(src_epsg, 4283 if src.startswith(('PCG94','MGA94')) else 7844, always_xy=True)
    g = Transformer.from_pipeline(G8447 if src.startswith(('PCG94','MGA94')) else G8447I)
    p2 = Transformer.from_crs(7844 if dst.startswith(('PCG2020','MGA2020')) else 4283, dst_epsg, always_xy=True)
    res = []
    for x, y in inp:
        lon, lat = p1.transform(x, y); lon, lat = g.transform(lon, lat); X, Y = p2.transform(lon, lat); res.append([x, y, X, Y])
    out['cases'].append({'name': name, 'src': src, 'dst': dst, 'op': '8447', 'operation': 'PROJ projection + hgridshift(au_icsm conformal+distortion) + projection', 'points': res})
chain('PCG94 -> PCG2020 via EPSG:8447', 10464, 8031, 'PCG94', 'PCG2020', 'GDA94')
chain('PCG2020 -> PCG94 via EPSG:8447 inverse', 8031, 10464, 'PCG2020', 'PCG94', 'GDA2020')
chain('MGA94 z50 -> MGA2020 z50 via EPSG:8447', 28350, 7850, 'MGA94_50', 'MGA2020_50', 'GDA94', 100, (114.2, -35.0, 119.8, -20.0))
chain('MGA2020 z51 -> MGA94 z51 via EPSG:8447 inverse', 7851, 28351, 'MGA2020_51', 'MGA94_51', 'GDA2020', 100, (120.2, -33.0, 125.8, -15.0))
chain('MGA2020 z50 -> PCG94 via EPSG:8447 inverse', 7850, 10464, 'MGA2020_50', 'PCG94', 'GDA2020')
json.dump(out, open('test/fixtures.json', 'w'))
print(info, sum(len(c['points']) for c in out['cases']), 'points')
