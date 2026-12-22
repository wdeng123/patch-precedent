import numpy as np, onnxruntime as ort, json, sys, time
from tokenizers import BertWordPieceTokenizer
M='/tmp/npmchk/b/package/model/'
tok=BertWordPieceTokenizer(M+'vocab.txt', lowercase=True)
tok.enable_truncation(128); tok.enable_padding()
so=ort.SessionOptions(); so.intra_op_num_threads=8
s=ort.InferenceSession(M+'all-MiniLM-L6-v2-q8.onnx', so)
def embed(texts):
    enc=tok.encode_batch(texts)
    ids=np.array([e.ids for e in enc],dtype=np.int64); am=np.array([e.attention_mask for e in enc],dtype=np.int64)
    out=s.run(None,{'input_ids':ids,'attention_mask':am,'token_type_ids':np.zeros_like(ids)})[0]
    m=am[...,None].astype(np.float32); v=(out*m).sum(1)/m.sum(1)
    return v/np.linalg.norm(v,axis=1,keepdims=True)
if __name__=='__main__':
    q=embed(["give a character a bad ending","kill off a companion in the story","reduce the damage of the most popular weapon","nerf the rifle","players must link a PlayStation account","PSN account linking required","increase the price of DLC"])
    import itertools
    names=["bad ending","kill companion","reduce damage","nerf rifle","link PSN","PSN required","DLC price"]
    sim=q@q.T
    for i in range(len(names)): print(names[i].ljust(16), ' '.join(f"{x:.2f}" for x in sim[i]))
