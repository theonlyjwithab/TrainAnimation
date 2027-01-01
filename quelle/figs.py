from muscles import *
import pickle,json,sys
from scipy.spatial.transform import Rotation as Ro
DD='/tmp/mh/deb/usr/share/makehuman/data/'
d=pickle.load(open('prep.pkl','rb'))
# Gewichte je Gruppe auf dem Grundnetz: Besitz auf Stufe 1, geglaettet
own1,H1,_,_,_,_,_=evaluate(P1,N1)
# Unter der Kleidung glatt: Oberteil (Frau) und Hose
ax=np.abs(P1[:,0]); cl=lambda v,a_,b_:np.clip((v-a_)/(b_-a_),0,1)
KT=cl(P1[:,1],3.5,3.8)*cl(P1[:,1],5.6,5.2)*cl(ax,2.0,1.8)*(P1[:,2]>.2); KS=cl(P1[:,1],-1.3,-.9)*cl(P1[:,1],1.7,1.4)*cl(ax,2.3,2.1)
 
gid=np.array([GROUPS.index(m[1]) if m[1] else 11 for m in M]+[-1])[own1]
W=np.zeros((len(P1),12)); W[np.arange(len(P1))[gid>=0],gid[gid>=0]]=1
e=np.concatenate([F1[:,[k,(k+1)%4]] for k in range(4)]); Ad=sp.csr_matrix((np.ones(2*len(e)),(np.r_[e[:,0],e[:,1]],np.r_[e[:,1],e[:,0]])),(len(P1),)*2); Ad.data[:]=1
Ad=sp.diags(1/np.maximum(np.asarray(Ad.sum(1)).ravel(),1))@Ad
Hs=H1.copy()
for _ in range(14): W=.5*W+.5*(Ad@W)
for _ in range(9): Hs=.5*Hs+.5*(Ad@Hs)
W/= np.maximum(W.sum(1,keepdims=True),.35)
# Skelett
sk=json.load(open('/tmp/mhneu/default.mhskel')); we=json.load(open('/tmp/mhneu/default_weights.mhw'))['weights']
BN=list(sk['bones']); BI={n:i for i,n in enumerate(BN)}
order=[]; 
def add(n):
    if n in order: return
    p_=sk['bones'][n]['parent']; 
    if p_: add(p_)
    order.append(n)
for n in BN: add(n)
SW=sp.lil_matrix((len(V0),len(BN)))
for n,l_ in we.items():
    for vi,w in l_: SW[vi,BI[n]]=w
SW=SW.tocsr(); SW=sp.diags(1/np.maximum(np.asarray(SW.sum(1)).ravel(),1e-9))@SW
def shape(sex,g,bulge):
    """g: 11 Werte (0 untrainiert, 1 voll) -> Grundnetz mit Hilfsflaechen, Stufe-1-Zusatz"""
    B=base(sex); lo=.3*macro(sex,0)+.3*macro(sex,0,'min')+.4*macro(sex,1); hi=macro(sex,2)+.25*(macro(sex,2,'max')-macro(sex,2))
    g=np.r_[g,np.mean(g)]
    X=B+lo+(hi-lo)*g.mean()*.0
    w0=W[:nv]@g; X[:nv]+=(hi-lo)[:nv]*w0[:,None]
    return X,(W@g)*Hs*bulge
from scipy.sparse.linalg import splu
Pf=S1@(base('female')+macro('female',1))[:nv]
ci=np.flatnonzero((KT>.9)&(P1[:,0]>.4)); apex=ci[np.argmax(Pf[ci,2])]; am=np.argmin(np.linalg.norm(P1-P1[apex]*[-1,1,1],axis=1))
def dome(Y):
    # Brustspitze unter dem Oberteil als glatte Woelbung ersetzen (biharmonisch, Rand bleibt)
    for a_ in(apex,am):
        dd=np.linalg.norm(Pf-Pf[a_],axis=1); reg=np.flatnonzero((dd<1.0)&u1); fr=dd[reg]<.62
        ee=e[np.isin(e[:,0],reg)&np.isin(e[:,1],reg)]; mp=np.full(len(P1),-1); mp[reg]=np.arange(len(reg)); i,j=mp[ee[:,0]],mp[ee[:,1]]
        w=1/np.maximum(np.linalg.norm(Pf[ee[:,0]]-Pf[ee[:,1]],axis=1),1e-3); A_=sp.coo_matrix((np.r_[w,w],(np.r_[i,j],np.r_[j,i])),(len(reg),)*2).tocsr()
        dg=np.asarray(A_.sum(1)).ravel(); ar=np.asarray(sp.csr_matrix((np.r_[1/w,1/w]**2,(np.r_[i,j],np.r_[j,i])),(len(reg),)*2).mean(1)).ravel()*len(reg)/8+1e-6
        L_=sp.diags(dg)-A_; K=(L_.T@sp.diags(1/ar)@L_).tocsr(); f_=np.flatnonzero(fr); b_=np.flatnonzero(~fr)
        Z=Y[reg].copy(); lu=splu(K[f_][:,f_].tocsc()); Z[f_]=lu.solve(-(K[f_][:,b_]@Z[b_])); Y=Y.copy(); Y[reg]=Z
    return Y
def smooth(Y,sex):
    if sex=='female': Y=dome(Y)
    for i in range(20):
        k_=.5*KS*(i<8)+(.7*KT if sex=='female' else 0); Y=Y+k_[:,None]*(Ad@Y-Y)
    return Y
def joint(X,n): return X[sk['joints'][n]].mean(0)
def skin(X,pose):
    head={n:joint(X,sk['bones'][n]['head']) for n in BN}
    G={}; Tm=np.zeros((len(BN),3,4))
    for n in order:
        p_=sk['bones'][n]['parent']; Rp,tp=G[p_] if p_ else (np.eye(3),np.zeros(3))
        h=Rp@head[n]+tp; R=pose(n,Rp,head,sk) ; R=Rp if R is None else R
        G[n]=(R,h-R@head[n]); Tm[BI[n]]=np.c_[R,G[n][1]]
    return Tm
def apply(Tm,SWx,X):
    A_=(SWx@Tm.reshape(len(BN),12)).reshape(-1,3,4); return np.einsum('nij,nj->ni',A_[:,:,:3],X)+A_[:,:,3]
def align(a_,b_):
    a_=a_/np.linalg.norm(a_); b_=np.array(b_,float); b_/=np.linalg.norm(b_); c=np.cross(a_,b_); s_=np.linalg.norm(c)
    return np.eye(3) if s_<1e-9 else Ro.from_rotvec(c/s_*np.arctan2(s_,a_@b_)).as_matrix()
SH=json.loads(json.dumps(0)) if False else None
def proxy(kind,name,fn=None):
    dr=f'{DD}{kind}/{name}/'; z=np.load(dr+name+'.npz'); sc={}; idx=[];w=[];o=[]; on=False
    for ln in open(dr+name+'.mhclo'):
        q=ln.split()
        if not q or q[0][0]=='#': continue
        if q[0] in('x_scale','y_scale','z_scale'): sc[q[0][0]]=(int(q[1]),int(q[2]),float(q[3]))
        elif q[0]=='verts': on=True
        elif q[0]=='delete_verts': on=False
        elif on:
            if len(q)==1: idx.append([int(q[0])]*3); w.append([1,0,0]); o.append([0,0,0])
            elif len(q)>=9: idx.append([int(x) for x in q[:3]]); w.append([float(x) for x in q[3:6]]); o.append([float(x) for x in q[6:9]])
    return dict(idx=np.array(idx),w=np.array(w),o=np.array(o),sc=sc,F=z['fvert'].astype(int),FU=z['fuvs'].astype(int),uv=z['texco'])
def fit(pr,X):
    s_=np.array([abs(X[pr['sc'][a_][0],i]-X[pr['sc'][a_][1],i])/pr['sc'][a_][2] if a_ in pr['sc'] else 1 for i,a_ in enumerate('xyz')])
    return (X[pr['idx']]*pr['w'][...,None]).sum(1)+pr['o']*s_
def prweights(pr):
    n=len(pr['idx']); Mx=sp.csr_matrix((pr['w'].ravel(),(np.repeat(np.arange(n),3),pr['idx'].ravel())),(n,len(V0))); return Mx@SW
