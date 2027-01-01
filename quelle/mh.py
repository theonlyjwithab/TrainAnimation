import numpy as np
D='/tmp/mh/'
b=np.load('/tmp/mhneu/base.npz')
T=np.load(D+'whl/makehuman/data/targets.npz')
V0=b['coord'].astype(np.float64)
names=[]; s=b['fgstr'].tobytes(); ix=list(b['fgidx'])+[len(s)]
names=[s[ix[i]:ix[i+1]].decode() for i in range(len(ix)-1)]
def tgt(name):
    out=np.zeros_like(V0); i=T[f'targets/{name}.index']; v=T[f'targets/{name}.vector']
    out[i]=v*(1e-3 if v.dtype.kind=='i' else 1); return out
def faces(group):
    g=names.index(group); m=b['group']==g
    return b['fvert'][m].astype(int), b['fuvs'][m].astype(int)
