from figs import *
def limb(n,head,sk,X0=None): pass
def make(arm,leg=None,torso=None,headr=None,clav=None):
    """arm(seite)->(Oberarm-, Unterarmrichtung, Drehung Oberarm, Drehung Unterarm, Hand) in Weltkoordinaten"""
    def pose(n,Rp,H,sk):
        L=n.endswith('.L'); Rr=n.endswith('.R'); s_=1 if L else -1; b_=n[:-2]
        if n in('spine03','spine02','spine01') and torso: return Ro.from_euler('xyz',np.array(torso)/3,degrees=True).as_matrix()@Rp
        if n in('neck02','head') and headr: return Ro.from_euler('xyz',np.array(headr)/2,degrees=True).as_matrix()@Rp
        if not(L or Rr): return None
        m=np.array([s_,1,1])
        if b_=='clavicle' and clav: return Rp@Ro.from_euler('xyz',[clav[0],clav[1]*s_,clav[2]*s_],degrees=True).as_matrix()
        A_=arm(s_)
        h=lambda k:H[k+n[-2:]]
        if b_ in('upperarm01','upperarm02'):
            rest=Rp@(h('lowerarm01')-h('upperarm01')) if b_=='upperarm01' else None
            if rest is None: return None
            tw=Ro.from_rotvec(np.array(A_[0])*m/np.linalg.norm(A_[0])*np.radians(A_[2])*s_).as_matrix()
            return tw@align(rest,np.array(A_[0])*m)@Rp
        if b_=='lowerarm01':
            return align(Rp@(h('wrist')-h('lowerarm01')),np.array(A_[1])*m)@Rp
        if b_=='lowerarm02': 
            v=np.array(A_[1])*m; return Ro.from_rotvec(v/np.linalg.norm(v)*np.radians(A_[3])*s_).as_matrix()@Rp
        if b_=='wrist' and A_[4] is not None: return align(Rp@(h('finger3-1')-h('wrist')),np.array(A_[4])*m)@Rp
        if b_.startswith('finger') and len(A_)>5 and A_[5]:
            dg=A_[5]; j=int(b_[-1]); f_=int(b_[6])
            # Finger um die Handquerachse beugen
            ax=Rp@(H['finger2-1'+n[-2:]]-H['finger5-1'+n[-2:]]); ax/=np.linalg.norm(ax)
            if f_==1: 
                return Ro.from_rotvec(ax*np.radians(-dg*.25)*s_).as_matrix()@Rp
            return Ro.from_rotvec(ax*np.radians(-dg*(1 if j<3 else .8))*s_).as_matrix()@Rp
        if leg:
            Lg=leg(s_)
            if b_=='upperleg01': return Ro.from_rotvec(np.array([0,1,0])*np.radians(Lg[2])*s_).as_matrix()@align(Rp@(h('lowerleg01')-h('upperleg01')),np.array(Lg[0])*m)@Rp
            if b_=='lowerleg01': return align(Rp@(h('foot')-h('lowerleg01')),np.array(Lg[1])*m)@Rp
            if b_=='foot': return Ro.from_rotvec(np.array([0,1,0])*np.radians(Lg[3])*s_).as_matrix()
        return None
    return pose
stand=lambda s_:((.13,-1,.02),(.06,-1,-.05),0,6)
POSES=dict(
 stehen=make(lambda s_:((.34,-1,-.03),(.2,-1,.28),-20,0,(.02,-1,.2),22),stand,clav=(0,0,-6)),
 doppelbizeps=make(lambda s_:((1,.16,.05),(-.32,1,.12),-70,0,(-.75,.55,.1),78),lambda s_:((.2,-1,.04),(.12,-1,-.06),6,14),clav=(0,0,12)),
)
