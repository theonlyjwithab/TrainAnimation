from geo import *
from scipy.spatial import cKDTree
F,FU=faces('body'); nv=13380
Bm=(base('male')+macro('male',1))[:nv]
Bm=np.asarray(Bm)
def vnorm(P,F):
    n=np.cross(P[F[:,2]]-P[F[:,0]],P[F[:,3]]-P[F[:,1]]); N=np.zeros_like(P)
    for k in range(4): np.add.at(N,F[:,k],n)
    return N/np.maximum(np.linalg.norm(N,axis=1,keepdims=True),1e-9)
NN=vnorm(Bm,F)
used=np.zeros(nv,bool); used[np.unique(F)]=True
S1,F1,SU1,FU1=cc(F,FU,nv,int(FU.max())+1)
P1=S1@Bm; N1=vnorm(P1,F1); u1=np.zeros(len(P1),bool); u1[np.unique(F1)]=True
J=dict(sh=(2.14,5.61,.19),el=(3.74,3.73,.16),ha=(5.08,2.44,2.08),hip=(1.08,1.12,-.08),kn=(1.46,-3.06,.27),an=(1.98,-7.47,.15))
J={k:np.array(v) for k,v in J.items()}
class Limb:
    def __init__(s,a,b,front,out,sel):
        s.a=J[a]; ax=J[b]-J[a]; s.L=np.linalg.norm(ax); s.d=ax/s.L
        f=np.array(front,float); f-=f@s.d*s.d; s.e1=f/np.linalg.norm(f)
        o=np.array(out,float); o-=o@s.d*s.d+0; o-=o@s.e1*s.e1; s.e2=o/np.linalg.norm(o)
        q=P1-s.a; t=q@s.d/s.L; an=np.degrees(np.arctan2(q@s.e2,q@s.e1)); r=np.linalg.norm(q-np.outer(t*s.L,s.d),axis=1)
        m=u1&sel(P1)&(t>-.25)&(t<1.25)&(r<1.6); s.P=P1[m]; s.r=r[m]
        s.tree=cKDTree(np.c_[t[m]*s.L,np.cos(np.radians(an[m])),np.sin(np.radians(an[m]))])
    def __call__(s,t,a):
        d,i=s.tree.query([t*s.L,np.cos(np.radians(a)),np.sin(np.radians(a))],k=5); w=1/(d+1e-3)**2
        return (s.P[i]*w[:,None]).sum(0)/w.sum()
pos=lambda P:P[:,0]>.02
torso=lambda P:(P[:,0]>-.2)&((P[:,0]-2.0)*.76+(P[:,1]-4.75)*.65<.0+1.2*(P[:,1]>5))
a=Limb('sh','el',(0,0,1),(.76,.65,0),lambda P:pos(P)&(P[:,0]>1.5)&(P[:,1]>2.6))
r=Limb('el','ha',(0,0,1),(.76,.65,0),lambda P:P[:,0]>2.6)
u=Limb('hip','kn',(0,0,1),(1,0,0),lambda P:pos(P)&(P[:,1]<2.2)&(P[:,0]<2.6))
l=Limb('kn','an',(0,0,1),(1,0,0),lambda P:pos(P)&(P[:,1]<-1.8))
def plane(sel,dims):
    m=u1&sel; t=cKDTree(P1[m][:,dims]); Q=P1[m]
    def g(*xy):
        d,i=t.query(xy,k=5); w=1/(d+1e-3)**2; return (Q[i]*w[:,None]).sum(0)/w.sum()
    return g
f=plane(torso(P1)&(N1[:,2]>.05)&(P1[:,1]>-.5),[0,1]); k=plane(torso(P1)&(N1[:,2]<-.05)&(P1[:,1]>-1),[0,1])
s_=plane(torso(P1)&(N1[:,0]>.35)&(P1[:,0]>.8)&(P1[:,1]>-.5)&(P1[:,1]<5.0)&(P1[:,0]<2.1),[1,2])
full=cKDTree(P1[u1])
p=lambda *q:P1[u1][full.query(q)[1]]
s=s_
# Name, Gruppe (None = grau), Reihen quer zur Faser (Ursprung -> Ansatz), Koepfe (Teilung in s), Hoehe
M=[
('pec','brust',[[f(1.3,5.82),f(.6,5.78),f(.12,5.45),f(.08,4.8),f(.2,4.25),f(.65,3.98),f(1.15,4.0)],
  [f(1.65,5.75),f(1.35,5.6),f(1.2,5.35),f(1.15,5.0),f(1.15,4.65),f(1.3,4.4),f(1.5,4.3)],
  [f(2.0,5.6),f(2.08,5.5),f(2.12,5.38),f(2.12,5.25),f(2.08,5.12),f(2.0,5.0),f(1.88,4.8)]],[.36],.17),
('delt','schultern',[[f(1.35,5.98),f(1.75,6.1),p(2.1,6.2,.15),k(1.85,6.08),k(1.3,5.78)],
  [a(.12,-12),a(.1,40),a(.1,90),a(.12,140),a(.12,188)],
  [a(.52,48),a(.56,68),a(.6,86),a(.56,104),a(.52,122)]],[.34,.66],.17),
('biceps','bizeps',[[a(.2,-22),a(.2,25)],[a(.62,-48),a(.62,42)],[a(1.0,-14),a(1.0,10)]],[.5],.2),
('brachialis','bizeps',[[a(.52,46),a(.52,66)],[a(.75,45),a(.75,72)],[a(1.0,42),a(1.0,62)]],[],.07),
('tri_lat','trizeps',[[a(.26,128),a(.22,165)],[a(.5,82),a(.5,166)],[a(.86,118),a(.8,162)]],[],.17),
('tri_long','trizeps',[[a(.16,190),a(.16,225)],[a(.5,170),a(.5,268)],[a(.8,172),a(.88,232)]],[],.17),
('abs1','bauch',[[f(.05,3.98),f(.68,3.9)],[f(.05,3.4),f(.72,3.38)]],[],.13),
('abs2','bauch',[[f(.05,3.36),f(.72,3.34)],[f(.05,2.86),f(.7,2.86)]],[],.13),
('abs3','bauch',[[f(.05,2.82),f(.7,2.82)],[f(.05,2.34),f(.66,2.34)]],[],.12),
('abs4','bauch',[[f(.05,2.3),f(.66,2.3)],[f(.05,1.5),f(.56,1.55)],[f(.05,.75),f(.2,.8)]],[],.08),
('oblique','bauch',[[s(3.75,.6),s(3.4,.3),s(3.0,.1),s(2.6,-.02),s(2.15,-.05)],[f(1.1,3.45),f(1.12,3.0),f(1.15,2.6),f(1.2,2.25),f(1.3,1.95)],
  [f(.78,3.4),f(.8,2.85),f(.78,2.4),f(.74,1.95),f(.62,1.4)]],[],.08),
('serr1',None,[[f(1.2,3.98),f(1.12,3.72)],[s(4.35,.25),s(4.1,.2)]],[],.08),
('serr2',None,[[f(1.1,3.7),f(1.05,3.45)],[s(4.05,.18),s(3.8,.15)]],[],.08),
('serr3',None,[[f(1.12,3.42),f(1.1,3.2)],[s(3.75,.12),s(3.5,.1)]],[],.07),
('trap_up','oberer_ruecken',[[p(.52,7.0,.0),k(.3,6.95),k(.06,6.7),k(.05,6.1)],[p(1.0,6.45,.2),p(1.0,6.4,-.1),k(1.0,6.2),k(.95,6.02)],[p(1.6,6.25,.3),p(1.75,6.2,0),k(1.75,6.1),k(1.7,5.98)]],[],.1),
('trap_mid','oberer_ruecken',[[k(.05,6.06),k(.05,5.1)],[k(1.6,5.95),k(1.15,5.68)]],[],.09),
('trap_low','oberer_ruecken',[[k(.05,5.05),k(.05,3.75)],[k(.6,5.4),k(.42,4.75)],[k(1.1,5.64),k(.9,5.5)]],[],.09),
('infra','oberer_ruecken',[[k(.98,5.45),k(.8,5.05),k(.95,4.8)],[k(1.5,5.55),k(1.45,5.25),k(1.5,5.0)],[k(1.98,5.6),k(2.02,5.4),k(1.98,5.2)]],[],.12),
('teres','oberer_ruecken',[[k(.98,4.78),k(1.1,4.5)],[k(1.96,5.18),k(1.94,4.95)]],[],.1),
('lat','oberer_ruecken',[[k(.8,4.75),k(.4,4.35),k(.15,3.7),k(.42,3.1),k(.72,2.5)],[k(1.4,4.68),k(1.42,4.35),k(1.38,4.0),s(3.7,-.42),s(3.2,-.3)],
  [k(1.88,4.92),k(1.9,4.82),s(4.75,-.2),s(4.65,-.08),s(4.5,.05)]],[],.17),
('erector','unterer_ruecken',[[k(.06,3.7),k(.22,3.65)],[k(.06,2.9),k(.6,2.9)],[k(.06,2.05),k(.5,2.1)]],[],.13),
('glut_max','gesaess',[[k(.06,.55),k(.06,1.15),k(.16,1.75),k(.75,2.02)],[k(.5,.35),k(.7,.8),k(.85,1.25),k(1.1,1.6)],[k(.95,.05),k(1.3,.2),s(.5,-.45),s(.95,-.25)]],[],.17),
('glut_med','gesaess',[[k(.85,2.08),s(2.15,-.1),s(2.0,.4)],[s(1.0,-.2),s(.9,0),s(.95,.2)]],[],.09),
('tfl',None,[[u(-.08,62),u(-.08,86)],[u(.27,78),u(.27,94)]],[],.07),
('sartor',None,[[u(.0,48),u(.0,60)],[u(.45,-50),u(.45,-62)],[u(.98,-92),u(.98,-104)]],[],.05),
('rect_fem','quadrizeps',[[u(.08,28),u(.08,50)],[u(.45,-24),u(.45,30)],[u(.88,-8),u(.88,14)]],[],.16),
('vast_lat','quadrizeps',[[u(.2,56),u(.2,104)],[u(.55,32),u(.55,112)],[u(.9,18),u(.94,58)]],[],.14),
('vast_med','quadrizeps',[[u(.46,-28),u(.46,-46)],[u(.78,-14),u(.76,-78)],[u(.96,-16),u(.99,-62)]],[],.17),
('adduct',None,[[u(.14,-22),u(.24,-100)],[u(.62,-66),u(.62,-104)]],[],.07),
('ham_lat','beinbeuger',[[u(.28,160),u(.28,182)],[u(.6,116),u(.6,179)],[u(1.0,118),u(1.0,146)]],[],.16),
('ham_med','beinbeuger',[[u(.28,184),u(.28,232)],[u(.6,181),u(.6,250)],[u(1.0,218),u(1.0,250)]],[.5],.15),
('gas_lat','waden',[[l(-.02,158),l(-.02,178)],[l(.22,100),l(.22,179)],[l(.44,122),l(.48,176)]],[],.17),
('gas_med','waden',[[l(-.02,182),l(-.02,205)],[l(.24,181),l(.24,262)],[l(.56,184),l(.5,238)]],[],.19),
('sol_lat','waden',[[l(.24,88),l(.4,116)],[l(.78,128),l(.78,158)]],[],.07),
('sol_med','waden',[[l(.4,268),l(.52,240)],[l(.78,232),l(.78,202)]],[],.07),
('tib',None,[[l(.06,12),l(.06,50)],[l(.35,8),l(.35,52)],[l(.86,-14),l(.86,4)]],[],.08),
('peron',None,[[l(.1,56),l(.1,86)],[l(.4,56),l(.4,90)],[l(.8,88),l(.8,108)]],[],.06),
('scm',None,[[p(.1,5.98,.65),p(.32,5.98,.6)],[p(.55,7.1,.2),p(.6,7.05,-.05)]],[],.07),
]+[(f'fore{i}',None,[[r(.0,w0+8),r(.0,w0+50)],[r(.28,w0),r(.28,w0+58)],[r(.8,w0+12),r(.8,w0+44)]],[],.09) for i,w0 in enumerate(range(0,360,60))]
GROUPS=['schultern','brust','bizeps','trizeps','bauch','oberer_ruecken','unterer_ruecken','gesaess','quadrizeps','beinbeuger','waden']
def resample(c,n):
    c=np.array(c); t=np.linspace(0,1,len(c)); x=np.linspace(0,1,n)
    if len(c)==2: return c[0]+(c[1]-c[0])*x[:,None]
    from scipy.interpolate import PchipInterpolator
    return PchipInterpolator(t,c)(x)
def patch(rows,ns=72,nt=110):
    R=np.stack([resample(q,ns) for q in rows]); G=np.stack([resample(R[:,i],nt) for i in range(ns)],1) # nt,ns,3
    for _ in range(2):
        d,i=full.query(G.reshape(-1,3),k=4); w=1/(d+1e-2)**2
        G=((P1[u1][i]*w[...,None]).sum(1)/w.sum(1)[:,None]).reshape(G.shape)
        for _ in range(9):
            G[1:-1]=(G[:-2]+2*G[1:-1]+G[2:])/4; G[:,1:-1]=(G[:,:-2]+2*G[:,1:-1]+G[:,2:])/4
    return G
def evaluate(Q,NQ):
    """Q: Punkte in Ruhelage. -> owner (-1: keiner), Hoehe, Kerbe, s, t"""
    n=len(Q); A=Q.copy(); A[:,0]=np.abs(A[:,0]); NA=NQ.copy(); NA[:,0]*=np.sign(Q[:,0])
    H=np.zeros(n); H2=np.zeros(n); own=np.full(n,-1); SS=np.zeros(n); TT=np.zeros(n); fine=np.zeros(n); amp=np.zeros(n); cov=np.zeros(n)
    for mi,(name,g,rows,heads,h) in enumerate(M):
        G=patch(rows); nt,ns,_=G.shape
        gn=np.cross(np.gradient(G,axis=0),np.gradient(G,axis=1)); gn/=np.linalg.norm(gn,axis=2,keepdims=True)+1e-9
        t=cKDTree(G.reshape(-1,3)); lo,hi=G.min((0,1))-.35,G.max((0,1))+.35
        c=np.flatnonzero(((A>lo)&(A<hi)).all(1))
        d,i=t.query(A[c],distance_upper_bound=.3); ok=np.isfinite(d); c=c[ok]; i=i[ok]
        # naechster Stuetzpunkt, dann in der Tangentialebene genau (s, t) bestimmen
        Gt=np.gradient(G,axis=0).reshape(-1,3)[i]; Gs=np.gradient(G,axis=1).reshape(-1,3)[i]; gg=gn.reshape(-1,3)[i]
        dv=A[c]-G.reshape(-1,3)[i]; nz=(dv*gg).sum(1); dv=dv-nz[:,None]*gg
        ss_,tt_,st=(Gs*Gs).sum(1)+1e-12,(Gt*Gt).sum(1)+1e-12,(Gs*Gt).sum(1); det=np.maximum(ss_*tt_-st*st,1e-3*ss_*tt_)
        x,y=(dv*Gs).sum(1),(dv*Gt).sum(1); ds_=np.clip((x*tt_-y*st)/det,-3,3); dt_=np.clip((y*ss_-x*st)/det,-3,3)
        sv=np.clip((i%ns+ds_)/(ns-1),0,1); tt=np.clip((i//ns+dt_)/(nt-1),0,1)
        out=np.linalg.norm(dv,axis=1); facing=np.abs((gg*NA[c]).sum(1))>.3
        # Breite an dieser Stelle -> Abstand zum Rand in echten Einheiten
        ts=np.clip((tt*(nt-1)).round().astype(int),0,nt-1); seg=np.linalg.norm(np.diff(G,axis=1),axis=2).sum(1); Ls=seg[ts]
        ss=np.clip((sv*(ns-1)).round().astype(int),0,ns-1); lt=np.linalg.norm(np.diff(G,axis=0),axis=2).sum(0)[ss]
        ds=np.minimum(sv,1-sv)*Ls; dt=np.minimum(tt,1-tt)*lt
        R=np.minimum(Ls*.5,.42)+1e-6; prof=np.sqrt(np.clip(1-(1-np.clip(ds/R,0,1))**2,0,1))
        pt=np.clip(dt/.42,0,1); pt=pt*pt*(3-2*pt); prof=prof*(.12+.88*pt)
        fall=np.clip(1-np.maximum(out-.03,0)/.05,0,1)*(np.abs(nz)<.24); z=prof*fall*facing
        for q in heads:
            e=np.abs(sv-q)*Ls; z=z*(1-.42*np.exp(-(e/.055)**2))
        hh=z*h; o=hh>H[c]; ci=c[o]
        H2[ci]=H[ci]; H[ci]=hh[o]; own[ci]=mi; SS[ci]=sv[o]*np.maximum(Ls[o],.3); TT[ci]=tt[o]; amp[ci]=h; cov[ci]=z[o]
        o2=~o; H2[c[o2]]=np.maximum(H2[c[o2]],hh[o2])
    return own,H,H2,SS,TT,amp,cov
