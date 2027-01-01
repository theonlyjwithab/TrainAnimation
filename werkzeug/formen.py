# Formen für Körperbau und Größe: Wege vom mittleren Körper, auf dieselben Punkte wie figur.bin.
# Alles Lineare aus export.py (Unterteilen, Glätten unter der Kleidung) gilt unverändert auch für die Wege.
import io,sys
src_=open('/tmp/av/export.py').read().split("if __name__=='__main__' or True:")[0]
exec(src_)
import gzip
E0=sys.argv[1]; fig=json.load(open(E0+'/figure.json'))
uv1=SU1@b['texco'][:FU.max()+1].astype(float); key=F1.ravel().astype(np.int64)*(FU1.max()+1)+FU1.ravel(); _,first=np.unique(key,return_index=True); src=F1.ravel()[first]
fe=np.concatenate([faces('helper-l-eye')[0],faces('helper-r-eye')[0]]); ev,ei=np.unique(fe,return_inverse=True); fe=ei.reshape(fe.shape); Ea,_,_,_=cc(fe,fe,len(ev),len(ev))
mh_='macrodetails/height/%s-young-averagemuscle-averageweight-%sheight'
def gewicht(sex,w): # Hälfte vom muskulösen, Hälfte vom weichen Körper: sichtbar, aber noch sportlich
    d=lambda m:tgt(U%(sex,m,w))+.8*tgt('macrodetails/proportions/%s-young-%smuscle-%sweight-idealproportions'%(sex,m,w))-tgt(U%(sex,m,'average'))-.8*tgt('macrodetails/proportions/%s-young-%smuscle-averageweight-idealproportions'%(sex,m))
    return .5*d('average')+.5*d('min')
def wege(sex):
    return dict(slim=gewicht(sex,'min'),heavy=gewicht(sex,'max'),small=tgt(mh_%(sex,'min')),tall=tgt(mh_%(sex,'max')),
      narrowShoulders=tgt('measure/measure-shoulder-dist-decr'),wideShoulders=tgt('measure/measure-shoulder-dist-incr'),narrowHips=tgt('hip/hip-scale-horiz-decr'),wideHips=tgt('hip/hip-scale-horiz-incr'))
for sx,sex in(('m','male'),('f','female')):
    raw=gzip.open(f'{E0}/{sex}.bin').read(); o,l=fig['sections']['shape']['untrained']; old=np.frombuffer(raw[o:o+l],'<i2').reshape(-1,3)/3200
    Xa,Yl,Yh=ends(sex); print(sex,'Abweichung zur vorhandenen Form',np.abs(Yl[src]-old).max(), 'Größe',np.ptp(Yl[:,1]))
    out=b''; sec={}; hd={}
    for nm,D in wege(sex).items():
        Y=smooth(S1@D[:nv],sex); print(nm,'Höhe',round(np.ptp((Yl+Y)[:,1])-np.ptp(Yl[:,1]),3),'max',np.abs(Y).max().round(2),'Schulter',round(2*joint(D,sk['bones']['upperarm01.L']['head'])[0],2),'Hüfte',round(2*joint(D,sk['bones']['upperleg01.L']['head'])[0],2))
        for k,a_ in((nm,Y[src]),(nm+'Eyes',Ea@D[ev])):
            by=np.clip(np.round(a_*3200),-32767,32767).astype('<i2').tobytes(); sec[k]=[len(out),len(by)]; out+=by; out+=b'\0'*(-len(out)%4)
        hd[nm]=[joint(D,sk['bones'][n]['head']).round(4).tolist() for n in KEEP]
    f=io.BytesIO(); g=gzip.GzipFile(filename='',mode='wb',fileobj=f,mtime=0,compresslevel=9); g.write(out); g.close(); open(f'{E0}/{sex}-formen.bin','wb').write(f.getvalue()); print(len(f.getvalue()))
    fig['sections']['morphs']=sec; fig['figures'][sx]['morphs']=hd; fig['figures'][sx]['height']=round(float(np.ptp(Yl[:,1])),4)
json.dump(fig,open(E0+'/figure.json','w',newline='\n'),separators=(',',':'))
