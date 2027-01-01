from poses2 import *
import struct,sys
KB=np.array([1.65,1.4,1.95,1.9,.8,1.2,1.0,.95,1.6,1.5,1.55,1.0]); KM=np.array([1.15,1.1,1.25,1.25,.4,1.15,.7,1,1.15,1.15,1.15,1.0])
FEM=.62
def ends(sex):
    B=base(sex); lo=.3*macro(sex,0)+.3*macro(sex,0,'min')+.4*macro(sex,1); hi=macro(sex,2)+.25*(macro(sex,2,'max')-macro(sex,2))
    X=B+lo; Yl=S1@X[:nv]; dm=(hi-lo)[:nv]*(W[:nv]@KM)[:,None]; Yh=S1@(X[:nv]+dm*1.0)
    Yh=Yh+vnorm(Yh,F1)*((W@KB)*Hs*(1 if sex=='male' else FEM))[:,None]
    return X,smooth(Yl,sex),smooth(Yh,sex)
KEEP=[n for n in order if not any(k in n for k in('toe','breast','jaw','tongue','eye','special','levator','oculi','orbic','risor','oris','temporalis'))]
def anc(n):
    while n not in KEEP: n=sk['bones'][n]['parent']
    return n
if __name__=='__main__' or True:
    print(len(KEEP))
    KI={n:i for i,n in enumerate(KEEP)}; red=sp.csr_matrix((np.ones(len(BN)),(np.arange(len(BN)),[KI[anc(n)] for n in BN])),(len(BN),len(KEEP)))
    SWk=SW@red; SWb=np.asarray((S1@SWk[:nv]).todense())
    # Schulter und Nacken: Gewichte weich verlaufen lassen, sonst knickt die Haut bei gehobenem Arm
    ax_=np.abs(P1[:,0]); zone=cl(P1[:,1],3.9,4.6)*cl(P1[:,1],7.0,6.5)*cl(ax_,3.0,2.4); zone=zone[:,None]
    for _ in range(45): SWb=SWb+.6*zone*((Ad@SWb)-SWb)
    # Oberarm zieht den Nackenansatz sonst in eine Falte: seinen Anteil dort ans Schulterblatt geben
    f_=cl(ax_,1.1,2.7); f_=1-(1-f_*f_*(3-2*f_))*cl(P1[:,1],4.7,5.7)
    for s_ in 'LR':
        for n in('upperarm01.','upperarm02.','lowerarm01.','lowerarm02.'):
            i=KI[n+s_]; SWb[:,KI['shoulder01.'+s_]]+=SWb[:,i]*(1-f_); SWb[:,i]*=f_
    SWb=sp.csr_matrix(SWb/SWb.sum(1,keepdims=True).clip(1e-9))
    # Netz mit UV-Naehten
    uv1=SU1@b['texco'][:FU.max()+1].astype(float); key=F1.ravel().astype(np.int64)*(FU1.max()+1)+FU1.ravel(); _,first,inv=np.unique(key,return_index=True,return_inverse=True); f=inv.reshape(F1.shape)
    src=F1.ravel()[first]; uvv=uv1[FU1.ravel()[first]]; idx=np.concatenate([f[:,[0,1,2]],f[:,[0,2,3]]])
    D_=np.asarray(SWb[src].todense()); so=np.sort(D_,1); print('5. Gewicht max',so[:,-5].max(),'Rest',(1-so[:,-4:].sum(1)).max()); D_=np.maximum(D_-so[:,-5:-4],0) # stetig auf 4 Knochen kuerzen
    top=np.argsort(-D_,1)[:,:4]; tw=np.take_along_axis(D_,top,1); tw/=tw.sum(1,keepdims=True); tq=np.floor(tw*255).astype(int); tq[:,0]+=255-tq.sum(1)
    # eindeutige Punkte (fuer glatte Normalen ueber Naehte)
    us,uinv=np.unique(src,return_inverse=True)
    meta=dict(verts=len(src),tris=len(idx),bones=[dict(n=n,p=KI[sk['bones'][n]['parent']] if sk['bones'][n]['parent'] else -1) for n in KEEP],groups=GROUPS,poses=POSE_ORDER,sex={},scale=32000/10)
    q=lambda a_:np.clip(np.round(a_*3200),-32767,32767).astype('<i2').tobytes()
    out=b''; sec={}
    def put(nm,by):
        global out
        while len(out)%4: out+=b'\0'
        sec[nm]=[len(out),len(by)]; out+=by
    put('idx',idx.astype('<u4').tobytes()); put('uni',uinv.astype('<u4').tobytes()); put('uv',np.round(np.clip(uvv,0,1)*65535).astype('<u2').tobytes())
    put('w',np.round(np.clip(W[src],0,1)*255).astype('u1').tobytes()); put('bi',top.astype('u1').tobytes()); put('bw',tq.astype('u1').tobytes()); put('rest',q(P1[src]))
    fe=np.concatenate([faces('helper-l-eye')[0],faces('helper-r-eye')[0]]); ev,ei=np.unique(fe,return_inverse=True); fe=ei.reshape(fe.shape); Ea,fe,_,_=cc(fe,fe,len(ev),len(ev))
    put('eidx',np.concatenate([fe[:,[0,1,2]],fe[:,[0,2,3]]]).astype('<u4').tobytes())
    for sex in('male','female'):
        X,Yl,Yh=ends(sex); put(sex+'_lo',q(Yl[src])); put(sex+'_hi',q((Yh-Yl)[src])); put(sex+'_eye',q(Ea@X[ev]))
        head={n:joint(X,sk['bones'][n]['head']) for n in BN}; ps={}
        for pn,pf in POSE.items():
            G={}; loc=[]
            for n in order:
                p_=sk['bones'][n]['parent']; Rp,tp=G[p_] if p_ else (np.eye(3),np.zeros(3)); R=pf(n,Rp,head,sk,tp); R=Rp if R is None else R
                G[n]=(R,Rp@head[n]+tp-R@head[n])
            for n in KEEP:
                p_=sk['bones'][n]['parent']; Rp=G[p_][0] if p_ else np.eye(3); loc.append(Ro.from_matrix(Rp.T@G[n][0]).as_quat().round(5).tolist())
            Tm=np.stack([np.c_[G[n][0],G[n][1]] for n in KEEP]); A_=(SWb@Tm.reshape(len(KEEP),12)).reshape(-1,3,4); Yp=np.einsum('nij,nj->ni',A_[:,:,:3],Yl)+A_[:,:,3]
            ps[pn]=dict(q=loc,y=round(float(-Yp[us][:,1].min()),4))
        meta['sex'][sex]=dict(heads=[head[n].round(4).tolist() for n in KEEP],poses=ps)
    meta['sections']=sec
    import os; os.makedirs('proto',exist_ok=True); open('proto/figur.bin','wb').write(out); json.dump(meta,open('proto/figur.json','w'),separators=(',',':')); print(len(out)/1e6,os.path.getsize('proto/figur.json')/1e3)
