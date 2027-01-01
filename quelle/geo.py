from mh import *
import scipy.sparse as sp
def cc(F,FU,nv,nu):
    """Catmull-Clark: (S, F2, SU, FU2); S Matrix neue Ecken aus alten; UV linear."""
    n=len(F); 
    def edges(F,N):
        a=F.ravel(); b_=np.roll(F,-1,1).ravel(); lo=np.minimum(a,b_); hi=np.maximum(a,b_)
        key=lo.astype(np.int64)*N+hi; uk,inv,cnt=np.unique(key,return_inverse=True,return_counts=True)
        return uk//N,uk%N,inv.reshape(F.shape),cnt
    lo,hi,fe,cnt=edges(F,nv); ne=len(lo)
    fp=sp.csr_matrix((np.full(4*n,.25),(np.repeat(np.arange(n),4),F.ravel())),(n,nv))
    mid=sp.csr_matrix((np.full(2*ne,.5),(np.tile(np.arange(ne),2),np.r_[lo,hi])),(ne,nv))
    e2f=sp.csr_matrix((np.ones(4*n),(fe.ravel(),np.repeat(np.arange(n),4))),(ne,n))
    inn=(cnt==2).astype(float)
    ep=sp.diags(1-.5*inn)@mid+sp.diags(.25*inn)@(e2f@fp)
    v2f=sp.csr_matrix((np.ones(4*n),(F.ravel(),np.repeat(np.arange(n),4))),(nv,n)); val=np.asarray(v2f.sum(1)).ravel()
    v2e=sp.csr_matrix((np.ones(2*ne),(np.r_[lo,hi],np.tile(np.arange(ne),2))),(nv,ne)); ve=np.asarray(v2e.sum(1)).ravel()
    bd=np.zeros(nv,bool); be=cnt!=2; bd[lo[be]]=bd[hi[be]]=True
    iv=1/np.maximum(val,1); I=sp.identity(nv)
    inner=sp.diags(iv*iv)@(v2f@fp)+sp.diags(2*iv/np.maximum(ve,1))@(v2e@mid)+sp.diags((np.maximum(val,3)-3)*iv)@I
    v2b=v2e@sp.diags(be.astype(float)); outer=.5*I+.25*(v2b@mid)
    vp=sp.diags((~bd&(val>0)).astype(float))@inner+sp.diags((bd).astype(float))@outer+sp.diags((val==0).astype(float))@I
    S=sp.vstack([vp,ep,fp]).tocsr()
    ce=nv+fe; cf=nv+ne+np.arange(n)
    F2=np.stack([np.stack([F[:,k],ce[:,k],cf,ce[:,(k+3)%4]],1) for k in range(4)],1).reshape(-1,4)
    lo,hi,fe,_=edges(FU,nu); ne=len(lo)
    SU=sp.vstack([sp.identity(nu),sp.csr_matrix((np.full(2*ne,.5),(np.tile(np.arange(ne),2),np.r_[lo,hi])),(ne,nu)),
       sp.csr_matrix((np.full(4*n,.25),(np.repeat(np.arange(n),4),FU.ravel())),(n,nu))]).tocsr()
    ce=nu+fe; cf=nu+ne+np.arange(n)
    FU2=np.stack([np.stack([FU[:,k],ce[:,k],cf,ce[:,(k+3)%4]],1) for k in range(4)],1).reshape(-1,4)
    return S,F2,SU,FU2
U='macrodetails/universal-%s-young-%smuscle-%sweight'
def macro(sex,m,w='average'):
    """m: 0 schwach, 1 mittel, 2 stark"""
    d=tgt(U%(sex,('min','average','max')[m],w))
    d+=.8*tgt('macrodetails/proportions/%s-young-%smuscle-%sweight-idealproportions'%(sex,('min','average','max')[m],w))
    return d
def base(sex):
    return V0+sum(tgt(f'macrodetails/{e}-{sex}-young') for e in('caucasian','african','asian'))/3
