import json, os
class SyncFifo:
    def __init__(self):
        self.mem = [0]*16; self.wr = 0; self.rd = 0; self.dout = 0
    def step(self, rst_n, wr_en, rd_en, din):
        if not rst_n: self.wr = 0; self.rd = 0; self.dout = 0
        else:
            f = ((self.wr ^ self.rd) == 16); e = (self.wr == self.rd)
            if wr_en and not f: self.mem[self.wr & 15] = din & 0xFF; self.wr = (self.wr + 1) & 31
            if rd_en and not e: self.dout = self.mem[self.rd & 15]; self.rd = (self.rd + 1) & 31
        cnt = (self.wr - self.rd) & 31
        return {'dout': self.dout, 'full': int((self.wr ^ self.rd) == 16), 'empty': int(self.wr == self.rd), 'count': cnt}

def test_sync_fifo():
    m = SyncFifo()
    vecs = []
    for c, s in enumerate([(0,0,0,0),(1,1,0,0x11),(1,1,0,0x22),(1,1,1,0x33),(1,0,1,0),(1,0,1,0)]):
        vecs.append({'cycle': c, 'inputs': {'rst_n':s[0],'wr_en':s[1],'rd_en':s[2],'din':s[3]}, 'expected_outputs': m.step(*s)})
    assert vecs[3]['expected_outputs']['dout'] == 0x11
    assert vecs[5]['expected_outputs']['empty'] == 1
    out = os.path.join(os.path.dirname(__file__), '..', '.spec2rtl', 'golden', 'sync_fifo_vectors.json')
    open(out, 'w').write(json.dumps({'module': 'sync_fifo', 'vectors': vecs}, indent=2))
