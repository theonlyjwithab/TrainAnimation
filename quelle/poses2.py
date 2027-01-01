from figs import *
def rotv(v,deg): v=np.array(v,float); return Ro.from_rotvec(v/np.linalg.norm(v)*np.radians(deg)).as_matrix()
DAU=[(.86,.22,.50),(.90,-.10,.42),(.30,-.95,.10)]; ROLL=[0,0,0]
KN=[(84,104,72),(88,106,72),(90,106,72),(92,104,72)]; SPR=[.05,.0,-.03,-.06]
FINGERS=lambda s:[f'finger{i}-1{s}' for i in(2,3,4,5)]
def ik(S_,T_,a_,b_,pole):
    d_=T_-S_; L=min(np.linalg.norm(d_),a_+b_-1e-3); u_=d_/np.linalg.norm(d_); p_=np.array(pole,float); p_-=p_@u_*u_; p_/=np.linalg.norm(p_)
    c=(a_*a_+L*L-b_*b_)/(2*a_*L); return u_*c+p_*np.sqrt(max(0,1-c*c))*1.0, L*u_
def build(arms,legs,torso=(0,0,0),hd=(0,0,0),clav=(0,0,0),root=0):
    """arms: je Seite dict(up,low | hand,pole ; tw, ftw, hand_dir, curl); Richtungen fuer links (+x), rechts gespiegelt, ausser arms[-1] ist gesetzt"""
    def pose(n,Rp,H,sk,tp):
        L=n.endswith('.L'); Rr=n.endswith('.R'); s_=1 if L else -1; b_=n[:-2]; sfx=n[-2:]
        eu=lambda e_,f_:Ro.from_euler('xyz',np.array(e_,float)*f_,degrees=True).as_matrix()
        if n=='root' and root: return rotv((0,1,0),root)
        if n in('spine03','spine02','spine01'): return Rp@eu(torso,1/3)
        if n in('neck02','head'): return Rp@eu(hd,1/2)
        if not(L or Rr): return None
        own=arms.get(s_) or arms[1]; m=np.array([s_,1,1]) if not arms.get(-1) or s_==1 else np.ones(3)
        h=lambda k:H[k+sfx]
        if b_=='clavicle':
            c=own.get('clav',clav); return Rp@Ro.from_euler('xyz',[c[0],c[1]*s_,c[2]*s_],degrees=True).as_matrix()
        if b_=='upperarm01':
            if 'hand' in own:
                S_=Rp@h('upperarm01')+tp; T_=np.array(own['hand'])*m; a_=np.linalg.norm(h('lowerarm01')-h('upperarm01')); bb=np.linalg.norm(h('wrist')-h('lowerarm01'))
                up,Lu=ik(S_,T_,a_,bb,np.array(own['pole'])*m); own.setdefault('_l',{})[s_]=(Lu-up*a_)
            else: up=np.array(own['up'],float)*m
            up=up/np.linalg.norm(up); return rotv(up,own.get('tw',0)*s_)@align(Rp@(h('lowerarm01')-h('upperarm01')),up)@Rp
        if b_=='lowerarm01':
            lo=own['_l'][s_] if 'hand' in own else np.array(own['low'],float)*m
            return align(Rp@(h('wrist')-h('lowerarm01')),lo)@Rp
        if b_=='lowerarm02':
            v=Rp@(h('wrist')-h('lowerarm01')); return rotv(v,own.get('ftw',0)*s_)@Rp
        if b_=='wrist' and own.get('hd') is not None: return align(Rp@(h('finger3-1')-h('wrist')),np.array(own['hd'],float)*m)@Rp
        if b_.startswith('finger'):
            # Handrahmen: vorn (Mittelfinger), Daumenseite, Handflaeche
            dg=own.get('curl',20); f_=int(b_[6]); j=int(b_[-1]); u=lambda v:v/np.linalg.norm(v); k_=(dg/84)**1.6
            hR=Rp if j==1 else own['_h'][s_]
            if j==1: own.setdefault('_h',{})[s_]=Rp
            nx=(H[f'finger{f_}-{j+1}'+sfx] if j<3 else 2*H[f'finger{f_}-3'+sfx]-H[f'finger{f_}-2'+sfx])-H[f'finger{f_}-{j}'+sfx]
            fw=u(H['finger3-1'+sfx]-H['wrist'+sfx]); ra=H['finger2-1'+sfx]-H['finger5-1'+sfx]; ra=u(ra-ra@fw*fw); pa=np.cross(fw,ra)*s_
            if f_==1:
                z=np.array(own.get('dau',DAU)[j-1],float); z=u(z[0]*fw+z[1]*ra+z[2]*pa); r0=u(nx)
                R=align(r0,z); w=Ro.from_matrix(R).as_rotvec(); return hR@rotv(z,ROLL[j-1]*k_*s_)@Ro.from_rotvec(w*k_).as_matrix()
            # Finger in die Ebene vorn/Handflaeche holen (nicht gespreizt), dann um die Knoechelachse beugen
            r0=u(nx); z=r0-(r0@ra-SPR[f_-2])*ra; R=Ro.from_rotvec(Ro.from_matrix(align(r0,z)).as_rotvec()*k_).as_matrix()
            # Beugung insgesamt ab der Handebene
            tot=dg/84*np.cumsum(KN[f_-2])[j-1]; ruh=np.degrees(np.arctan2(r0@pa,r0@fw))
            return hR@rotv(np.cross(fw,pa),tot+(-ruh*k_ if dg>40 else 0))@R
        lg=legs.get(s_) or legs[1]; ml=np.array([s_,1,1]) if not legs.get(-1) or s_==1 else np.ones(3)
        if 'ank' in lg and b_ in('upperleg01','lowerleg01'):
            if b_=='upperleg01':
                S_=Rp@h('upperleg01')+tp; T_=h('foot')+np.array(lg['ank'],float)*ml; up,Lu=ik(S_,T_,np.linalg.norm(h('lowerleg01')-h('upperleg01')),np.linalg.norm(h('foot')-h('lowerleg01')),np.array(lg['pole'],float)*ml)
                lg.setdefault('_l',{})[s_]=Lu-up*np.linalg.norm(h('lowerleg01')-h('upperleg01')); return rotv((0,1,0),lg.get('turn',0)*s_)@align(Rp@(h('lowerleg01')-h('upperleg01')),up)@Rp
            return align(Rp@(h('foot')-h('lowerleg01')),lg['_l'][s_])@Rp
        if b_=='upperleg01': return rotv((0,1,0),lg.get('turn',0)*s_)@align(Rp@(h('lowerleg01')-h('upperleg01')),np.array(lg['up'],float)*ml)@Rp
        if b_=='lowerleg01': return align(Rp@(h('foot')-h('lowerleg01')),np.array(lg['low'],float)*ml)@Rp
        if b_=='foot': return rotv((0,1,0),lg.get('foot',8)*s_)@rotv((1,0,0),lg.get('heel',0))
        return None
    return pose
LS={1:dict(up=(.13,-1,.02),low=(.06,-1,-.05),foot=6)}
LB={1:dict(up=(.2,-1,.05),low=(.13,-1,-.08),turn=8,foot=16)}
POSE=dict(
 stehen=build({1:dict(up=(.36,-1,-.04),low=(.2,-1,.3),tw=-20,hd=(.03,-1,.2),curl=26)},LS,clav=(0,0,-6)),
 doppelbizeps=build({1:dict(up=(1,.14,.06),low=(-.42,1,.10),tw=-70,hd=(-.75,.62,.12),curl=84)},LB,clav=(0,0,7),torso=(-4,0,0)),
 ruecken=build({1:dict(up=(1,.16,-.16),low=(-.40,1,-.02),tw=-70,hd=(-.75,.62,-.05),curl=84)},{1:dict(ank=(.1,0,.0),pole=(.1,0,1),turn=0,foot=14),-1:dict(ank=(-.0,.98,-1.5),pole=(-.1,0,1),turn=0,foot=10,heel=34)},clav=(0,8,8),torso=(-7,0,0)),
 lat=build({1:dict(hand=(1.62,2.45,.35),pole=(1,.1,.42),tw=-10,hd=(-.55,-.5,.35),curl=84)},LB,clav=(0,-10,8),torso=(-3,0,0)),
 seite=build({1:dict(hand=(.35,3.5,2.15),pole=(.9,-.25,-.35),tw=0,hd=(-1,.0,.25),curl=62,clav=(0,-8,0)),-1:dict(hand=(-.25,3.2,2.05),pole=(-.9,-.6,-.3),tw=0,hd=(.9,-.15,.35),curl=78,clav=(0,6,0))},
   {1:dict(ank=(-.75,.95,.9),pole=(.1,0,1),foot=4,heel=34),-1:dict(ank=(.6,0,-.3),pole=(-.05,0,1),foot=6)},torso=(-6,14,0),hd=(0,14,0)),
)
POSE_ORDER=list(POSE)
