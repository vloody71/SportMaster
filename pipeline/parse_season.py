"""Rebuild who is on court, minutes and fouls from cdnnba play-by-play.

usage: python -I parse_season.py 2024
writes data/work/bins_<season>.npz    player x game-minute exposure rows
       data/work/players_<season>.csv seconds and fouls per player-game
       data/work/fouls_<season>.csv   every personal foul with context
"""
import csv, re, sys, os, collections
import numpy as np

ROOT = os.environ.get("SAFE_LEAD_DATA", os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "data"))
season = int(sys.argv[1])
src = os.path.join(ROOT, "raw", str(season), f"cdnnba_{season}.csv")
out = os.path.join(ROOT, "work")
os.makedirs(out, exist_ok=True)
CLOCK = re.compile(r"PT(\d+)M([\d.]+)S")


def plen(p):
    return 720.0 if p <= 4 else 300.0


def pstart(p):
    return 720.0 * min(p - 1, 4) + 300.0 * max(p - 5, 0)


def load():
    games = collections.defaultdict(list)
    with open(src, encoding="utf-8", newline="") as f:
        r = csv.reader(f)
        h = {n: i for i, n in enumerate(next(r))}
        cols = [h[c] for c in ("orderNumber", "clock", "period", "actionType", "subType",
                               "personId", "teamId", "scoreHome", "scoreAway",
                               "foulPersonalTotal", "gameId", "playerNameI", "timeActual",
                               "foulDrawnPersonId")]
        for x in r:
            games[x[cols[10]]].append([x[i] for i in cols])
    return games


def num(s):
    return int(float(s)) if s not in ("", "NA") else 0


bad = collections.Counter()
bins, players, fouls = [], [], []
games = load()
for gid, ev in games.items():
    seen, ded = set(), []
    for e in ev:
        key = tuple(e[:7])
        if key not in seen:
            seen.add(key)
            ded.append(e)
    rows = []
    for e in ded:
        m = CLOCK.match(e[1])
        p = num(e[2])
        t = pstart(p) + plen(p) - (int(m[1]) * 60 + float(m[2]))
        rows.append((num(e[0]), t, p, e[3], e[4], num(e[5]), num(e[6]), num(e[7]), num(e[8]),
                     num(e[9]), e[11], e[12], num(e[13])))
    rows.sort(key=lambda z: z[0])
    # starters: first thing a player does is not "sub in"
    first, team, name = {}, {}, {}
    for _, t, p, a, s, pid, tid, *_r in rows:
        if pid == 0 or tid == 0 or a in ("ejection",) or (a == "foul" and s == "technical"):
            continue
        team[pid] = tid
        name.setdefault(pid, _r[3])
        first.setdefault(pid, "in" if (a == "substitution" and s == "in") else "on")
    on = {pid: 0.0 for pid, v in first.items() if v == "on"}
    tids = sorted(set(team.values()))
    if len(tids) != 2:
        bad["teams"] += 1
        continue
    for tid in tids:
        if sum(team[q] == tid for q in on) != 5:
            bad["starters_not_5"] += 1
    # home team: the one whose score is scoreHome
    votes = collections.Counter()
    ph = pa = 0
    for _, t, p, a, s, pid, tid, sh, sa, *_r in rows:
        if a in ("2pt", "3pt", "freethrow"):
            if sh > ph:
                votes[tid] += 1
            if sa > pa:
                votes[tid] -= 1
        ph, pa = max(ph, sh), max(pa, sa)
    home = max(tids, key=lambda q: votes[q])
    secs, pf, off_total = collections.Counter(), collections.Counter(), {}
    expo = collections.defaultdict(lambda: [0.0, 0, 0, 0])  # (pid,bin) -> secs,fouls,pf0,margin0
    cur_t, sh, sa = 0.0, 0, 0
    issue = False

    def advance(to):
        global expo
        t = cur_t
        while t < to - 1e-9:
            b = int(t // 60 + 1e-9)
            nxt = min(to, (b + 1) * 60.0)
            for q in on:
                k = (q, b)
                if k not in expo:
                    expo[k] = [0.0, 0, pf[q], (sh - sa) if team[q] == home else (sa - sh)]
                expo[k][0] += nxt - t
                secs[q] += nxt - t
            t = nxt

    for _, t, p, a, s, pid, tid, h1, a1, ftot, nm, ta, drawn in rows:
        if t > cur_t:
            advance(t)
            cur_t = t
        sh, sa = max(sh, h1), max(sa, a1)
        if a == "substitution":
            if s == "out":
                if pid in on:
                    del on[pid]
                else:
                    bad["out_not_on"] += 1
                    issue = True
            else:
                if pid in on:
                    bad["in_already_on"] += 1
                    issue = True
                on[pid] = t
        elif a == "foul" and s != "technical" and ftot > 0:
            margin = (sh - sa) if team.get(pid) == home else (sa - sh)
            pf[pid] += 1
            off_total[pid] = max(off_total.get(pid, 0), ftot)
            k = (pid, int(min(t, cur_t) // 60))
            if k not in expo:
                expo[k] = [0.0, 0, pf[pid] - 1, margin]
            expo[k][1] += 1
            if pid not in on:
                bad["foul_off_court"] += 1
            fouls.append((gid, pid, tid, round(t, 1), p, pf[pid], margin))
    end = rows[-1][1]
    for q, v in off_total.items():
        if pf[q] != v:
            bad["foul_total_mismatch"] += 1
    total = sum(secs.values())
    if abs(total - 10 * end) > 30:
        bad["minutes_sum_off"] += 1
        issue = True
    if issue:
        bad["games_with_issue"] += 1
    start = min(r[11] for r in rows if r[11])
    for q in set(secs) | set(pf):
        players.append((gid, start, q, name[q], team[q], int(first[q] == "on"),
                        round(secs[q], 1), pf[q], int(end)))
    for (q, b), (sec, fl, p0, m0) in expo.items():
        if sec > 0 or fl:
            opp = tids[0] if team[q] == tids[1] else tids[1]
            bins.append((int(gid), q, team[q], opp, b, max(sec, 1.0), fl, p0, m0, int(first[q] == "on")))

np.savez_compressed(os.path.join(out, f"bins_{season}.npz"), b=np.array(bins, dtype=np.float64))
for nm, head, data in (("players", "game,start,pid,name,team,starter,secs,pf,game_secs", players),
                       ("fouls", "game,pid,team,t,period,n,margin", fouls)):
    with open(os.path.join(out, f"{nm}_{season}.csv"), "w", encoding="utf-8", newline="") as f:
        w = csv.writer(f)
        w.writerow(head.split(","))
        w.writerows(data)
print(season, "games", len(games), "player-games", len(players), "bins", len(bins),
      "fouls", len(fouls), "issues", dict(bad))
