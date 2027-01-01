# Zerlegt proto/figur.bin + figur.json in die Dateien unter pwa/src/assets/avatar/ (Aufruf: python3 fuer-app.py ZIELORDNER/)
import json,gzip,shutil,io,sys
from PIL import Image
m=json.load(open('/tmp/av/proto/figur.json')); b=open('/tmp/av/proto/figur.bin','rb').read(); O=sys.argv[1]
parts={'body':[k for k in m['sections'] if not k.startswith(('male_','female_'))],'male':['male_lo','male_hi','male_eye'],'female':['female_lo','female_hi','female_eye']}
names={'idx':'index','uni':'welded','uv':'uv','w':'muscles','bi':'boneIndex','bw':'boneWeight','rest':'rest','eidx':'eyeIndex','lo':'untrained','hi':'trained','eye':'eyes'}
sections={}
for p,ks in parts.items():
    out=b''; sec={}
    for k in ks:
        while len(out)%4: out+=b'\0'
        o,l=m['sections'][k]; sec[names[k.split('_')[-1]]]=[len(out),l]; out+=b[o:o+l]
    if p!='female': sections[p if p=='body' else 'shape']=sec
    f=io.BytesIO(); g=gzip.GzipFile(filename='',mode='wb',fileobj=f,mtime=0,compresslevel=9); g.write(out); g.close(); open(O+p+'.bin','wb').write(f.getvalue())
pn={'stehen':'stand','doppelbizeps':'biceps','lat':'lats','seite':'side','ruecken':'back'}
j=dict(vertices=m['verts'],muscles=m['groups'],bones=[dict(name=x['n'],parent=x['p']) for x in m['bones']],sections=sections,
 figures={dict(male='m',female='f')[s]:dict(heads=d['heads'],poses={pn[k]:dict(height=v['y'],rotations=v['q']) for k,v in d['poses'].items()}) for s,d in m['sex'].items()})
json.dump(j,open(O+'figure.json','w',newline='\n'),separators=(',',':'))
Image.open('/tmp/av/proto/t_muscle.png').save(O+'relief.webp','WEBP',quality=95,method=6); shutil.copy('/tmp/av/proto/t_group.png',O+'muscles.png')
