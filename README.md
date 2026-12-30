# Safe Lead

**When is an NBA game decided, so the coach can sit the stars?**

Set the lead and the clock and get one of three calls: *sit them*, *too close to call*, or *keep playing*. Then replay any of 1,230 real games and see how long the stars stayed on after the game was decided.

## Try it

**Live page: https://vloody71.github.io/SportMaster/**

You can also open `docs/index.html` in a browser. There is nothing to install and it works offline.

1. **Make the call.** Five real 4th-quarter moments. You decide first, then see the model, the final score and what the coach did.
2. **Try any lead.** Move two sliders or click the map.
3. **Replay a game.** Pick a team and a game and see the call at every minute, next to the minutes each star played.

## What we found (2024/25 season)

- Stars played **7,861 minutes** after the game was decided. That is 17% of all their 4th-quarter time.
- Utah's stars played 56% of the decided time available to them. The LA Clippers' stars played 19%.
- A lead is safe at 24 points with 12 minutes left, 18 with 6, and 11 with 2.

"Decided" means the model gives the team in front at least a 99.5% chance to win. A "star" averaged 30 or more minutes over up to 40 earlier games.

## How we tested it

The model is a logistic regression on the lead and the time left. It learned from 2021/22 and 2022/23 and was calibrated on 2023/24.

We tested it twice. The first test was 2024/25, and we chose the 99.5% line after looking at that season. So we froze the model and the line, downloaded 2025/26, and ran it once.

| Season | Rule | Safe checks | Games called decided | Lost anyway |
|---|---|---|---|---|
| 2025/26, the fair test | Safe Lead | 4,594 | 789 | 2 |
| 2025/26, the fair test | Bill James' rule | 3,106 | 638 | 0 |
| 2024/25 | Safe Lead | 4,309 | 775 | 3 |
| 2024/25 | Bill James' rule | 2,812 | 624 | 0 |

A check is one look at the score, once a minute. Bill James' rule is used without his half point for ball possession. The old rule never missed, but it waits longer. Ours finds about 50% more safe minutes and pays with a few misses. All five are listed on the page, and we checked the final scores of the two 2025/26 misses against ESPN.

In 2025/26 stars played 6,618 minutes after a safe call, again 17% of their 4th-quarter time.

We also compared minutes and fouls for 20 players and games with ESPN box scores. All 20 matched.

## Limits

- The model sees only the lead and the clock. It does not know who is playing, who has the ball, or how strong the teams are.
- Two misses in 789 games is a small count. The true miss rate could be as high as 0.9%.
- The replay and the team table show 2024/25. The 2025/26 season is used only for the test.
- We did not test whether resting stars prevents injuries.
- A star who left hurt or fouled out counts as resting.

## Rebuild the data

Needs Python 3.12 with `numpy`, `scipy` and `scikit-learn`.

1. Download `cdnnba_2021` to `cdnnba_2025` from [shufinskiy/nba_data](https://github.com/shufinskiy/nba_data) and unpack each file to `data/raw/<year>/cdnnba_<year>.csv`.
2. For each year run `python pipeline/parse_season.py <year>` and `python pipeline/extract_score.py <year>`.
3. Run `python pipeline/build_data.py`. It writes `docs/data.js`.

| Path | What it is |
|---|---|
| `docs/` | The page: HTML, CSS, plain JavaScript and the data |
| `pipeline/parse_season.py` | Rebuilds who was on court from play-by-play |
| `pipeline/extract_score.py` | Score over time for every game |
| `pipeline/build_data.py` | Fits and tests the model, counts the star minutes |

Built with help from Claude Code. A student project, not connected with the NBA.
