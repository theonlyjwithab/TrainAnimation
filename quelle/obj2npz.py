# Offizielles Grundnetz (CC0, makehumancommunity/makehuman v1.3.0) in das Format des Baukastens bringen
import numpy as np
v=[];vt=[];fv=[];ft=[];grp=[];names=[];cur=0
for ln in open('/tmp/mhneu/base.obj'):
    q=ln.split()
    if not q: continue
    if q[0]=='v': v.append([float(x) for x in q[1:4]])
    elif q[0]=='vt': vt.append([float(x) for x in q[1:3]])
    elif q[0]=='g':
        n=q[1]
        if n not in names: names.append(n)
        cur=names.index(n)
    elif q[0]=='f':
        c=[p.split('/') for p in q[1:]]; c=c if len(c)==4 else c+[c[0]]
        fv.append([int(p[0])-1 for p in c]); ft.append([int(p[1])-1 if len(p)>1 and p[1] else 0 for p in c]); grp.append(cur)
s=''.join(names).encode(); ix=np.cumsum([0]+[len(n) for n in names])[:-1]
np.savez('/tmp/mhneu/base.npz',coord=np.array(v,np.float32),texco=np.array(vt,np.float32),fvert=np.array(fv),fuvs=np.array(ft),group=np.array(grp),fgstr=np.frombuffer(s,'S1'),fgidx=ix)
a=np.load('/tmp/mh/deb/usr/share/makehuman/data/3dobjs/base.npz'); b=np.load('/tmp/mhneu/base.npz')
for k in ('coord','texco','fvert','fuvs'): print(k,a[k].shape,b[k].shape, a[k].shape==b[k].shape and np.abs(a[k].astype(float)-b[k]).max())
