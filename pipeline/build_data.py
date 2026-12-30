"""Fit the safe-lead model, test it on 2024/25 and write docs/data.js.

Train: 2021/22 and 2022/23. Calibrate: 2023/24. Test: 2024/25 (never used for fitting).
Needs data/work/*.npz and players_*.csv from parse_season.py and extract_score.py.
"""
import bisect, collections, csv, datetime, json, os
import numpy as np
from scipy.stats import beta
from sklearn.linear_model import LogisticRegression

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
W = os.path.join(os.environ.get("SAFE_LEAD_DATA", os.path.join(ROOT, "data")), "work")
SAFE, EDGE, STAR = .995, .97, 30          # safe line, "too close to call" line, star = 30+ min average
TEST = 2024
NAMES = dict(zip(range(1610612737, 1610612767), "ATL BOS CLE NOP CHI DAL DEN GSW HOU LAC LAL MIA MIL MIN BKN NYK ORL IND PHI PHX POR SAC SAS OKC TOR UTA MEM WAS DET CHA".split()))
LEFT = list(range(12, 0, -1))             # minutes left at each checkpoint

# ---------- load
score, home, season = {}, {}, {}
rows = []
for s in range(2021, 2025):
    for g, t, a, b in np.load(os.path.join(W, f"score_{s}.npz"))["s"]:
        g = int(g); season[g] = s
        if t < 0:
            home[g] = int(a)
        else:
            z = score.setdefault(g, ([], [], [])); z[0].append(t); z[1].append(int(a)); z[2].append(int(b))
    with open(os.path.join(W, f"players_{s}.csv"), encoding="utf-8") as f:
        rows += [(r["start"], int(r["game"]), int(r["pid"]), r["name"], int(r["team"]), float(r["secs"]) / 60, int(r["game_secs"])) for r in csv.DictReader(f)]
rows.sort()
# average minutes in up to 40 previous games only: nothing from the game itself
hist, avg, name, start, secs, teams = collections.defaultdict(list), {}, {}, {}, {}, collections.defaultdict(set)
for d, g, p, n, tm, m, gs in rows:
    avg[g, p] = float(np.mean(hist[p][-40:])) if len(hist[p]) >= 10 else 0.0
    hist[p].append(m); name[p] = n; start[g] = d; secs[g] = gs; teams[g].add(tm)


def at(g, t):
    i = bisect.bisect_right(score[g][0], t + 1e-6) - 1
    return (score[g][1][i], score[g][2][i]) if i >= 0 else (0, 0)


# ---------- model: chance that the team in front wins
def feats(lead, left):
    L, T = np.asarray(lead, float), np.asarray(left, float)
    return np.column_stack([L / np.sqrt(T), L, L * L / T / 10, L / T, np.log(T), np.sqrt(L)])


D = {s: [] for s in range(2021, 2025)}
for g, s in season.items():
    fin = score[g][1][-1] - score[g][2][-1]
    for left in LEFT:
        h, a = at(g, (48 - left) * 60)
        if h != a:
            D[s].append((g, left, abs(h - a), (h - a) * fin > 0))
D = {s: np.array(v, float) for s, v in D.items()}
tr = np.vstack([D[2021], D[2022]])
m1 = LogisticRegression(max_iter=5000).fit(feats(tr[:, 2], tr[:, 1]), tr[:, 3])
raw = lambda L, T: m1.decision_function(feats(L, T))
cal = D[2023]
m2 = LogisticRegression(max_iter=5000).fit(raw(cal[:, 2], cal[:, 1]).reshape(-1, 1), cal[:, 3])
k = float(m2.coef_[0, 0])
coef = [float(c) * k for c in m1.coef_[0]]
icpt = float(m1.intercept_[0]) * k + float(m2.intercept_[0])
prob = lambda L, T: 1 / (1 + np.exp(-(feats(L, T) @ coef + icpt)))

# ---------- test
te = D[TEST]; p = prob(te[:, 2], te[:, 1]); won = te[:, 3] == 1


def judge(q):
    gs, lost = set(te[q, 0]), set(te[q & ~won, 0])
    n, x = len(gs), len(lost)
    lo = beta.ppf(.025, x, n - x + 1) if x else 0
    return dict(checks=int(q.sum()), games=n, lost=x, lostChecks=int((q & ~won).sum()), hi=round(float(beta.ppf(.975, x + 1, n - x)), 5), lo=round(float(lo), 5))


james = (np.maximum(te[:, 2] - 3, 0) ** 2) > te[:, 1] * 60     # Bill James' rule without the possession term
test = dict(all=int(len(te)), allGames=len(set(te[:, 0])), model=judge(p >= SAFE), loose=judge(p >= .99), james=judge(james),
            brier=round(float(np.mean((p - won) ** 2)), 4), base=round(float(np.mean((won.mean() - won) ** 2)), 4))
test["model"]["expected"] = round(float((1 - p[p >= SAFE]).sum()), 1)
cal_rows = []
for lo, hi in ((.5, .7), (.7, .85), (.85, .95), (.95, .985), (.985, .995), (.995, 1.01)):
    q = (p >= lo) & (p < hi)
    cal_rows.append(dict(lo=lo, hi=min(hi, 1), n=int(q.sum()), said=round(float(p[q].mean()), 4), won=round(float(won[q].mean()), 4)))
test["calibration"] = cal_rows

# ---------- games and the audit
b = np.load(os.path.join(W, f"bins_{TEST}.npz"))["b"]
cell = collections.defaultdict(lambda: [0] * 12)
for r in b:
    g, pid, tm, mn = int(r[0]), int(r[1]), int(r[2]), int(r[4])
    if avg[g, pid] >= STAR:
        cell[g, tm, pid]
        if 36 <= mn < 48:
            cell[g, tm, pid][mn - 36] = min(60, round(r[5]))
by = collections.defaultdict(list)
for (g, tm, pid), v in cell.items():
    by[g].append((tm, pid, v))
games, per = [], collections.defaultdict(lambda: collections.defaultdict(lambda: [0, 0]))
q4 = decided = front = 0
for g in sorted((x for x in season if season[x] == TEST), key=lambda x: (start[x], x)):
    h = home[g]; a = next(t for t in teams[g] if t != h)
    line = [at(g, (48 - left) * 60) for left in LEFT]
    pr = [float(prob([abs(x - y)], [l])[0]) if x != y else .5 for (x, y), l in zip(line, LEFT)]
    ps = []
    for tm, pid, v in sorted(by[g], key=lambda z: (z[0] != h, -avg[g, z[1]])):
        ps.append([name[pid], 0 if tm == h else 1, round(avg[g, pid], 1), v])
        q4 += sum(v)
        for i in range(12):
            if pr[i] >= SAFE:
                decided += v[i]
                ahead = (line[i][0] > line[i][1]) == (tm == h)
                front += v[i] if ahead else 0
                per[tm][g][0] += v[i]; per[tm][g][1] += 60
    day = (datetime.datetime.fromisoformat(start[g][:19]) - datetime.timedelta(hours=8)).date().isoformat()   # UTC -> US game day
    games.append([g, day, NAMES[h], NAMES[a], [x for x, _ in line], [y for _, y in line], score[g][1][-1], score[g][2][-1], int(secs[g] > 2880), ps])
rng = np.random.default_rng(5)
table = []
for tm, gs in per.items():
    M = np.array(list(gs.values()), float)
    z = M[rng.integers(0, len(M), (2000, len(M)))].sum(1); sh = z[:, 0] / z[:, 1]
    table.append(dict(team=NAMES[tm], games=len(M), played=round(M[:, 0].sum() / 60), could=round(M[:, 1].sum() / 60), share=round(M[:, 0].sum() / M[:, 1].sum(), 4),
                      lo=round(float(np.percentile(sh, 2.5)), 3), hi=round(float(np.percentile(sh, 97.5)), 3)))
table.sort(key=lambda x: -x["share"])
tot = np.array([v for gs in per.values() for v in gs.values()], float).sum(0)
audit = dict(q4=round(q4 / 60), decided=round(decided / 60), front=round(front / 60), behind=round((decided - front) / 60), share=round(decided / q4, 4),
             stayed=round(float(tot[0] / tot[1]), 4), teams=table)
line99 = {l: next((L for L in range(1, 60) if prob([L], [l])[0] >= SAFE), None) for l in LEFT}
out = dict(model=dict(coef=coef, intercept=icpt, safe=SAFE, edge=EDGE), test=test, audit=audit, safeLead=line99, games=games)
os.makedirs(os.path.join(ROOT, "docs"), exist_ok=True)
path = os.path.join(ROOT, "docs", "data.js")
with open(path, "w", encoding="utf-8") as f:
    f.write("window.SAFE_LEAD=" + json.dumps(out, ensure_ascii=False, separators=(",", ":")) + ";")
assert len(games) >= test["allGames"]
print(json.dumps({x: test[x] for x in ("model", "loose", "james", "brier", "base")}, indent=1))
print(cal_rows); print({x: audit[x] for x in audit if x != "teams"}); print(line99)
print(table[:4], table[-4:]); print("games", len(games), "size kB", os.path.getsize(path) // 1024)
# games worth showing first
fail = [g for g in games if any(prob([abs(x - y)], [l])[0] >= SAFE and (x - y) * (g[6] - g[7]) < 0 for x, y, l in zip(g[4], g[5], LEFT) if x != y)]
print("model was wrong:", [(g[0], g[1], g[2], g[3], g[4], g[5], g[6], g[7]) for g in fail])
waste = []
for g in games:
    pr = [prob([abs(x - y)], [l])[0] if x != y else 0 for x, y, l in zip(g[4], g[5], LEFT)]
    waste.append((sum(v for pl in g[9] for v, q in zip(pl[3], pr) if q >= SAFE) / 60, g[0], g[1], g[2], g[3], g[4][0], g[5][0], g[6], g[7]))
print("most decided star minutes:", sorted(waste, reverse=True)[:8])
near = [(g[0], g[1], g[2], g[3], l, x, y, g[6], g[7]) for g in games for x, y, l in zip(g[4], g[5], LEFT) if l >= 5 and x != y and .97 <= prob([abs(x - y)], [l])[0] < SAFE and (x - y) * (g[6] - g[7]) < 0]
print("borderline and lost:", near)
