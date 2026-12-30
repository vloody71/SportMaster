"""Score timeline and timeouts per game -> data/work/score_<season>.npz"""
import csv, os, re, sys, collections
import numpy as np
ROOT = os.environ.get("SAFE_LEAD_DATA", os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "data"))
s = int(sys.argv[1])
C = re.compile(r"PT(\d+)M([\d.]+)S")
G = collections.defaultdict(list)
with open(os.path.join(ROOT, "raw", str(s), f"cdnnba_{s}.csv"), encoding="utf-8", newline="") as f:
    r = csv.reader(f); h = {n: i for i, n in enumerate(next(r))}
    c = [h[k] for k in ("gameId", "orderNumber", "clock", "period", "actionType", "subType", "teamId", "scoreHome", "scoreAway")]
    for x in r:
        G[x[c[0]]].append([x[i] for i in c])
S, T = [], []
for g, ev in G.items():
    rows = []
    for _, o, cl, p, a, sub, tid, sh, sa in ev:
        m = C.match(cl); p = int(p)
        left = int(m[1]) * 60 + float(m[2])
        t = 720.0 * min(p, 4) + 300.0 * max(p - 4, 0) - left
        rows.append((int(o), t, a, sub, int(float(tid)) if tid not in ("", "NA") else 0, int(sh or 0), int(sa or 0)))
    rows.sort()
    v = collections.Counter(); ph = pa = 0
    for _, t, a, sub, tid, sh, sa in rows:
        if tid and sh > ph: v[tid] += a in ("2pt", "3pt", "freethrow")
        if tid and sa > pa: v[tid] -= a in ("2pt", "3pt", "freethrow")
        if sh > ph or sa > pa:
            ph, pa = max(ph, sh), max(pa, sa); S.append((int(g), t, ph, pa))
    home = max(v, key=v.get)
    S.append((int(g), -1, home, 0))
    seen = set()
    for _, t, a, sub, tid, *_ in rows:
        if a == "timeout" and (t, tid) not in seen:
            seen.add((t, tid)); T.append((int(g), t, tid == home, sub == "challenge"))
np.savez_compressed(os.path.join(ROOT, "work", f"score_{s}.npz"), s=np.array(S, float), t=np.array(T, float))
print(s, len(S), len(T))
