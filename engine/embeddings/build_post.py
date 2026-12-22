import json, numpy as np, time, sys
sys.path.insert(0,'.')
from embed import embed
D='/home/claude/pp-push/webapp/data/'
ch=json.load(open(D+'changes.json')); up=json.load(open(D+'updates.json')); c={k:i for i,k in enumerate(up['cols'])}
import collections
lines=collections.defaultdict(list)
for r in ch['rows']:
    if not r[5]&1 and len(lines[r[0]])<4: lines[r[0]].append(r[2])
T=[(u[c['title']]+'. '+' '.join(lines[i]))[:420] for i,u in enumerate(up['rows'])]
o=sorted(range(len(T)),key=lambda i:len(T[i])); E=np.zeros((len(T),384),np.float32); t=time.time()
for k in range(0,len(o),64): ix=o[k:k+64]; E[ix]=embed([T[i] for i in ix])
np.save('post_f32.npy',E); m=E.mean(0); open('post.bin','wb').write(np.packbits((E-m)>0,axis=1).tobytes()); json.dump([round(float(x),5) for x in m],open('post_mean.json','w'))
print(time.time()-t,len(T))
