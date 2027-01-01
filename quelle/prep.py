import time; t0=time.time()
from muscles import *
S2,F2,SU2,FU2=cc(F1,FU1,S1.shape[0],SU1.shape[0])
S=(S2@S1).tocsr(); P2=S@Bm; N2=vnorm(P2,F2)
own,H,H2,SS,TT,amp,cov=evaluate(P2,N2)
import pickle; pickle.dump(dict(S=S,F2=F2,P2=P2,N2=N2,own=own,H=H,H2=H2,SS=SS,TT=TT,amp=amp,cov=cov),open('prep.pkl','wb'))
print(P2.shape,time.time()-t0,[(M[i][0],int((own==i).sum())) for i in range(len(M))])
