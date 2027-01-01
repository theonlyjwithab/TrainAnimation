import time; t0=time.time()
from muscles import *
from PIL import Image
from scipy.ndimage import gaussian_filter
R=2048
uv=SU1@b['texco'][:SU1.shape[1]].astype(float) if False else SU1@b['texco'][:FU.max()+1].astype(float)
used_=np.unique(FU1); print('uv',uv[used_].min(0),uv[used_].max(0))
tri=np.concatenate([F1[:,[0,1,2]],F1[:,[0,2,3]]]); tuv=np.concatenate([FU1[:,[0,1,2]],FU1[:,[0,2,3]]])
px=np.stack([uv[:,0]*R,(1-uv[:,1])*R],1)
Qm=np.zeros((R,R,3)); Nm=np.zeros((R,R,3)); hit=np.zeros((R,R),bool)
A=px[tuv]; lo=np.floor(A.min(1)-1.5).astype(int); hi=np.ceil(A.max(1)+1.5).astype(int)
# gebuendelt nach Kastengroesse rastern (vektorisiert)
sz=(hi-lo).max(1)+1
for size in np.unique(sz):
    T_=np.flatnonzero(sz==size)
    gy,gx=np.mgrid[0:size,0:size]; 
    for ch in np.array_split(T_,max(1,len(T_)*size*size//4_000_000)):
        X=lo[ch,0,None]+gx.ravel(); Y=lo[ch,1,None]+gy.ravel(); a_=A[ch]
        d=(a_[:,1,0]-a_[:,0,0])*(a_[:,2,1]-a_[:,0,1])-(a_[:,2,0]-a_[:,0,0])*(a_[:,1,1]-a_[:,0,1]); d=np.where(np.abs(d)<1e-9,1e-9,d)
        x=X+.5-a_[:,0,0,None]; y=Y+.5-a_[:,0,1,None]
        w1=(x*(a_[:,2,1]-a_[:,0,1])[:,None]-y*(a_[:,2,0]-a_[:,0,0])[:,None])/d[:,None]
        w2=(y*(a_[:,1,0]-a_[:,0,0])[:,None]-x*(a_[:,1,1]-a_[:,0,1])[:,None])/d[:,None]; w0=1-w1-w2
        for eps in(.6,1e-4): # erst Rand, dann exakt
            m=(w0>=-eps)&(w1>=-eps)&(w2>=-eps)&(X>=0)&(X<R)&(Y>=0)&(Y<R)
            if eps>.1: m&=~hit[np.clip(Y,0,R-1),np.clip(X,0,R-1)]
            i,j=np.nonzero(m); t=ch[i]; W=np.stack([w0[i,j],w1[i,j],w2[i,j]],1)
            if eps>.1: W=np.clip(W,0,1); W/=W.sum(1,keepdims=True)
            Qm[Y[i,j],X[i,j]]=(P1[tri[t]]*W[...,None]).sum(1); Nm[Y[i,j],X[i,j]]=(N1[tri[t]]*W[...,None]).sum(1)
            if eps<.1: hit[Y[i,j],X[i,j]]=True
            else: Nm[Y[i,j],X[i,j]]+=1e-9
ok=np.abs(Nm).sum(2)>1e-6; print('texel',ok.sum(),time.time()-t0)
own,H,H2,SS,TT,amp,cov=evaluate(Qm[ok],Nm[ok]/np.linalg.norm(Nm[ok],axis=1,keepdims=True)); print(time.time()-t0)
def img(v,fill=0):
    o=np.full((R,R),fill,float); o[ok]=v; return o
edge=np.clip((H-H2)/.022,0,1)*np.clip(cov/.28,0,1)     # 0 am Rand/an der Grenze, 1 innen
rng=np.random.default_rng(3)
# Faserzeichnung: Rauschen quer zur Faser, leicht entlang der Faser verzogen
n1=rng.random(4096); 
def noise(x): i=np.floor(x).astype(int); f=x-i; f=f*f*(3-2*f); return n1[i%4096]*(1-f)+n1[(i+1)%4096]*f
sx=SS*1.0+own*7.3+.012*np.sin(TT*9)
fib=.6*noise(sx*26)+.25*noise(sx*48+31)+.15*noise(sx*11+77)
gid=np.array([GROUPS.index(m[1])+1 if m[1] else 0 for m in M]+[0])[own]
hgt=np.where(own>=0,H/.2,0)
g=lambda x,s:gaussian_filter(x,s)
def dil(o,mask,n=6):
    o=o.copy(); m=mask.copy()
    for _ in range(n):
        for ax,sh in((0,1),(0,-1),(1,1),(1,-1)):
            r_=np.roll(o,sh,ax); mm=np.roll(m,sh,ax)&~m; o[mm]=r_[mm]; m|=mm
    return o
E_=dil(g(np.clip((g(dil(img(edge*(own>=0)),ok,10),4.5)-.28)/.44,0,1),1.0),ok); Fi=dil(g(dil(img(np.where(own>=0,fib,.5),.5),ok,8),2.0),ok); Hh=dil(g(img(hgt),4.0),ok); G_=dil(img(gid),ok)
to=lambda x:np.clip(x*255+.5,0,255).astype(np.uint8)
Image.fromarray(np.dstack([to(Hh),to(Fi),to(E_)])).save('t_muscle.png')
Image.fromarray(G_.astype(np.uint8)*20).save('t_group.png')
np.savez_compressed('bake.npz',ok=ok,own=img(own,-1).astype(np.int16)); print(time.time()-t0)
