#!/usr/bin/env python3
"""Makes src/room/sol.glb from pixiv's Sendagaya Shibu (CC0, see src/room/SOL.md).

    python3 -I tools/pack-sol.py Sendagaya_Shibu.vrm src/room/sol.glb

Keeps the head, hair, arms and hands, the skeleton and a few expressions. The clothes and the rest of the
body stay out: every outfit in wardrobe.js covers them. Needs Pillow."""
import io, json, struct, sys
from PIL import Image

src, out = sys.argv[1:3]
b = open(src, 'rb').read(); n = struct.unpack('<I', b[12:16])[0]; j = json.loads(b[20:20 + n]); base = 20 + n + 8
FMT = {5126: ('f', 4), 5123: ('H', 2), 5125: ('I', 4), 5121: ('B', 1)}; WIDE = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4, 'MAT4': 16}
def read(i):
    a = j['accessors'][i]; v = j['bufferViews'][a['bufferView']]; c = WIDE[a['type']]; f, s = FMT[a['componentType']]
    step = v.get('byteStride') or c * s; at = base + v.get('byteOffset', 0) + a.get('byteOffset', 0)
    return [struct.unpack_from('<%d%s' % (c, f), b, at + k * step) for k in range(a['count'])]
SKIP = {8, 10, 11, 12, 13}                      # the extra eye layer and the original clothes
groups = {g['name']: g['binds'] for g in j['extensions']['VRM']['blendShapeMaster']['blendShapeGroups']}
WANT = ['Blink', 'Blink_L', 'Joy', 'Fun', 'A', 'O', 'Sorrow', 'Surprised', 'Angry', 'I']

data = bytearray(); views = []; accs = []
def view(raw, target=None):
    while len(data) % 4: data.append(0)
    views.append({'buffer': 0, 'byteOffset': len(data), 'byteLength': len(raw), **({'target': target} if target else {})}); data.extend(raw); return len(views) - 1
def acc(rows, kind, code, box=False, target=34962, norm=False):
    f = FMT[code][0]; flat = [x for r in rows for x in r]
    a = {'bufferView': view(struct.pack('<%d%s' % (len(flat), f), *flat), target), 'componentType': code, 'count': len(rows), 'type': kind}
    if norm: a['normalized'] = True
    if box: a['min'] = [min(r[k] for r in rows) for k in range(len(rows[0]))]; a['max'] = [max(r[k] for r in rows) for k in range(len(rows[0]))]
    accs.append(a); return len(accs) - 1

def whole(w): # weights as bytes that add up to exactly 1, or the skin shifts
    q = [round(c * 255) for c in w]; q[q.index(max(q))] += 255 - sum(q); return q

meshes = []; used = []
for mi, m in enumerate(j['meshes']):
    by = {}
    for p in m['primitives']:
        if p['material'] not in SKIP: by.setdefault(p['material'], []).append(p)
    prims = []
    for mat, ps in by.items():
        key = 15 if mat in (15, 16) else mat    # both hair colours become one
        A = ps[0]['attributes']; P = read(A['POSITION']); idx = [x[0] for p in ps for x in read(p['indices'])]
        if mat == 9:                            # skin: only the neck and the arms from above the elbow
            ok = lambda i: P[i][1] > 1.303 or abs(P[i][0]) > 0.235
            idx = [x for t in zip(*[iter(idx)] * 3) if all(map(ok, t)) for x in t]
        keep = sorted(set(idx)); at = {o: k for k, o in enumerate(keep)}; pick = lambda i: (lambda r: [r[o] for o in keep])(read(i))
        pos = pick(A['POSITION'])
        q = {'attributes': {'POSITION': acc(pos, 'VEC3', 5126, True), 'NORMAL': acc([[max(-127, min(127, round(c * 127))) & 255 for c in v] + [0] for v in pick(A['NORMAL'])], 'VEC4', 5121),
             'TEXCOORD_0': acc(pick(A['TEXCOORD_0']), 'VEC2', 5126), 'JOINTS_0': acc(pick(A['JOINTS_0']), 'VEC4', 5123), 'WEIGHTS_0': acc([whole(w) for w in pick(A['WEIGHTS_0'])], 'VEC4', 5121, norm=True)},
             'indices': acc([[at[i]] for i in idx], 'SCALAR', 5123 if len(keep) < 65536 else 5125, target=34963), 'material': key}
        # normals are stored as signed bytes
        na = accs[q['attributes']['NORMAL']]; na.update(componentType=5120, type='VEC3', normalized=True); views[na['bufferView']]['byteStride'] = 4
        if ps[0].get('targets'):
            q['targets'] = []
            for name in WANT:
                D = [[0.0] * 3 for _ in keep]
                for bind in groups[name]:
                    if bind['mesh'] != mi: continue
                    T = read(ps[0]['targets'][bind['index']]['POSITION']); w = bind['weight'] / 100
                    for k, o in enumerate(keep):
                        for c in range(3): D[k][c] += T[o][c] * w
                q['targets'].append({'POSITION': acc(D, 'VEC3', 5126, True)})
        prims.append(q); used.append(key); print(m['name'], mat, len(keep), 'points', len(idx) // 3, 'triangles')
    meshes.append({'name': m['name'].split('.')[0], 'primitives': prims, **({'extras': {'targetNames': WANT}, 'weights': [0] * len(WANT)} if prims[0].get('targets') else {})})

SIZE = {7: 1024, 9: 512, 15: 512, 14: 512, 5: 512}
mats = []; texs = []; imgs = []; order = sorted(set(used)); where = {}
for part in order:
    m = j['materials'][part]; t = j['textures'][m['pbrMetallicRoughness']['baseColorTexture']['index']]['source']; v = j['bufferViews'][j['images'][t]['bufferView']]
    im = Image.open(io.BytesIO(b[base + v['byteOffset']:base + v['byteOffset'] + v['byteLength']])).convert('RGBA'); s = SIZE.get(part, 512)
    if max(im.size) > s: im.thumbnail((s, s), Image.LANCZOS)
    o = io.BytesIO(); im.save(o, 'WEBP', quality=88, method=6, exact=True)
    imgs.append({'mimeType': 'image/webp', 'bufferView': view(o.getvalue())}); texs.append({'sampler': 0, 'extensions': {'EXT_texture_webp': {'source': len(imgs) - 1}}})
    where[part] = len(mats); mats.append({'name': m['name'], 'pbrMetallicRoughness': {'baseColorTexture': {'index': len(texs) - 1}, 'metallicFactor': 0}, 'doubleSided': True, 'alphaMode': m.get('alphaMode', 'OPAQUE'), 'extras': {'part': part}})
for m in meshes:
    for p in m['primitives']: p['material'] = where[p['material']]
skins = []
for s in j['skins']: skins.append({'joints': s['joints'], 'inverseBindMatrices': acc(read(s['inverseBindMatrices']), 'MAT4', 5126, target=None)})
nodes = [{k: v for k, v in x.items() if k in ('name', 'children', 'translation', 'rotation', 'scale', 'mesh', 'skin')} for x in j['nodes']]
g = {'asset': {'version': '2.0', 'copyright': 'Based on Sendagaya Shibu by pixiv Inc. (CC0)'}, 'extensionsUsed': ['EXT_texture_webp', 'KHR_mesh_quantization'], 'extensionsRequired': ['EXT_texture_webp', 'KHR_mesh_quantization'],
     'scene': 0, 'scenes': [{'nodes': j['scenes'][0]['nodes']}], 'nodes': nodes, 'meshes': meshes, 'skins': skins, 'materials': mats, 'textures': texs, 'images': imgs, 'samplers': [{'magFilter': 9729, 'minFilter': 9987}], 'accessors': accs, 'bufferViews': views}
while len(data) % 4: data.append(0)
g['buffers'] = [{'byteLength': len(data)}]; t = json.dumps(g, separators=(',', ':')).encode(); t += b' ' * (-len(t) % 4)
open(out, 'wb').write(struct.pack('<4sII', b'glTF', 2, 28 + len(t) + len(data)) + struct.pack('<I4s', len(t), b'JSON') + t + struct.pack('<I4s', len(data), b'BIN\0') + bytes(data))
print(out, 28 + len(t) + len(data), 'bytes')
