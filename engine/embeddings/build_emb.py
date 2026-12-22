import json, numpy as np, time, sys
sys.path.insert(0,'.')
from embed import embed
ch=json.load(open('/home/claude/patch-precedent/webapp/data/changes.json'))
heads=ch['heads']; rows=ch['rows']
texts=[(r[2] if not heads[r[1]] else heads[r[1]].split('>')[-1].strip()[:60]+': '+r[2])[:400] for r in rows]
order=sorted(range(len(texts)),key=lambda i:len(texts[i]))  # batch similar lengths
E=np.zeros((len(texts),384),dtype=np.float32); t=time.time()
B=256
for k in range(0,len(order),B):
    idx=order[k:k+B]; E[idx]=embed([texts[i] for i in idx])
    if k%(B*80)==0: print(k, round(time.time()-t), flush=True)
np.save('emb_f32.npy',E)
mean=E.mean(0)
bits=np.packbits((E-mean)>0,axis=1)   # 48 bytes per change, centered so bits split evenly
open('emb.bin','wb').write(bits.tobytes())
json.dump({'dims':384,'n':len(texts),'mean':[round(float(x),5) for x in mean],'model':'all-MiniLM-L6-v2 (int8 ONNX)','text':'last heading part + ": " + change text, first 400 chars, max 128 tokens'},open('emb.json','w'))
print('done',round(time.time()-t),'s', bits.shape)
