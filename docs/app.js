"use strict";
const S = window.SAFE_LEAD, $ = (s) => document.querySelector(s);
const TEAM = { ATL: "Atlanta", BOS: "Boston", CLE: "Cleveland", NOP: "New Orleans", CHI: "Chicago", DAL: "Dallas", DEN: "Denver", GSW: "Golden State", HOU: "Houston", LAC: "LA Clippers", LAL: "LA Lakers", MIA: "Miami", MIL: "Milwaukee", MIN: "Minnesota", BKN: "Brooklyn", NYK: "New York", ORL: "Orlando", IND: "Indiana", PHI: "Philadelphia", PHX: "Phoenix", POR: "Portland", SAC: "Sacramento", SAS: "San Antonio", OKC: "Oklahoma City", TOR: "Toronto", UTA: "Utah", MEM: "Memphis", WAS: "Washington", DET: "Detroit", CHA: "Charlotte" };
const GAMES = S.games.map(([id, date, home, away, h, a, fh, fa, ot, stars]) => ({ id, date, home, away, h, a, fh, fa, ot, stars: stars.map(([name, side, avg, s]) => ({ name, side, avg, s })) }));
const byId = new Map(GAMES.map((g) => [g.id, g]));
const CALL = { sit: ["✓", "Sit them"], edge: ["!", "Too close to call"], play: ["▶", "Keep playing"] };

/* ---------- model: chance that the team in front wins */
function chance(lead, left) {
  if (!lead) return 0.5;
  const c = S.model.coef, L = lead, T = left;
  const z = S.model.intercept + c[0] * L / Math.sqrt(T) + c[1] * L + c[2] * L * L / T / 10 + c[3] * L / T + c[4] * Math.log(T) + c[5] * Math.sqrt(L);
  return 1 / (1 + Math.exp(-z));
}
const call = (p) => (p >= S.model.safe ? "sit" : p >= S.model.edge ? "edge" : "play");
const pct = (p) => (p >= 0.9995 ? "over 99.9%" : (p * 100).toFixed(p >= 0.97 ? 1 : 0) + "%");
const tag = (c) => `<span class="tag ${c}"><i aria-hidden="true">${CALL[c][0]}</i>${CALL[c][1]}</span>`;
const mins = (sec) => Math.round(sec / 60);
const plural = (n, w) => `${n} ${w}${n === 1 ? "" : "s"}`;
const day = (d) => new Date(d + "T12:00:00").toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
const at = (g, left) => { const i = 12 - left, d = g.h[i] - g.a[i]; return { i, d, p: chance(Math.abs(d), left) }; };
const list = (a) => (a.length < 2 ? a.join("") : a.slice(0, -1).join(", ") + " and " + a[a.length - 1]);

/* every 2024/25 game that had at least this lead with this much time left */
function record(lead, left) {
  let n = 0, lost = 0;
  for (const g of GAMES) { const { d } = at(g, left); if (Math.abs(d) >= lead) { n++; if (d * (g.fh - g.fa) < 0) lost++; } }
  return { n, lost };
}

/* ---------- 1. your call */
const QUIZ = [[22400826, 12, 0], [22400397, 12, 0], [22400706, 2, 0], [22400422, 6, 0], [22401152, 10, 0]];
let step = 0, agreed = 0;
function ask() {
  const [id, left, me] = QUIZ[step], g = byId.get(id), { i, d } = at(g, left);
  const mine = me ? g.away : g.home, diff = me ? -d : d;
  const side = (t, n, you) => `<div class="side ${you ? "you" : ""}"><span>${TEAM[t]}${you ? " (you)" : ""}</span><b>${n}</b></div>`;
  $("#quiz").innerHTML = `<p class="steps">Real game ${step + 1} of ${QUIZ.length}</p>
    <div class="score">${side(g.home, g.h[i], !me)}<div class="clock">${left}:00<small>left in the 4th</small></div>${side(g.away, g.a[i], me)}</div>
    <div class="ask" id="ask"><p>You are ${diff > 0 ? "up" : "down"} <strong>${Math.abs(diff)}</strong>. Can your stars sit for the rest of the night?</p>
    <button class="b1" data-a="sit">Sit them</button><button class="b2" data-a="play">Keep playing</button></div>
    <div id="reveal" aria-live="polite"></div>`;
  $("#ask").onclick = (e) => { const a = e.target.dataset.a; if (a) reveal(a, g, left, me, mine, diff); };
}
function reveal(a, g, left, me, mine, diff) {
  const { i, p } = at(g, left), c = call(p), won = (g.fh > g.fa) !== !!me, flipped = won !== diff > 0;
  const same = (a === "sit") === (c === "sit"); agreed += same;
  const st = g.stars.filter((s) => s.side === me).map((s) => ({ n: s.name, t: s.s.slice(i).reduce((x, y) => x + y, 0) })).filter((s) => s.t >= 30).sort((x, y) => y.t - x.t);
  const total = st.reduce((x, s) => x + s.t, 0), last = step === QUIZ.length - 1;
  const why = c === "sit" ? "Past the 99.5% line, so the call is to rest them." : c === "edge" ? "It feels safe, but it is short of the 99.5% line. The careful choice is to keep playing." : "The other side still has a real chance.";
  const end = c === "sit" && flipped ? "The model was wrong here. It happened in 3 of 775 games." : flipped ? "The lead was gone by the end." : c === "sit" ? "The result never changed hands." : "The lead held this time.";
  $("#ask").remove();
  $("#reveal").innerHTML = `<div class="reveal">
    <div><h3>The model: leader wins ${pct(p)}</h3><strong>${tag(c)}</strong><p>${why}</p></div>
    <div><h3>What happened</h3><strong>${TEAM[mine]} ${won ? "won" : "lost"} ${me ? g.fa : g.fh}–${me ? g.fh : g.fa}${g.ot ? " in overtime" : ""}</strong><p>${end}</p></div>
    <div><h3>What the coach did</h3><strong>${st.length ? plural(mins(total), "star minute") + " played" : "Sat every star"}</strong><p>${st.length ? list(st.map((s) => `${s.n} ${mins(s.t)}`)) + ". Counted from this moment to the end of the 4th." : "No star played again in the 4th."}</p></div></div>
    <div class="ask"><p>${same ? "You and the model made the same call." : "You and the model made different calls."}${last ? ` Same call in ${agreed} of ${QUIZ.length}. We picked these five games by hand to show different answers.` : ""}</p>
    <button class="b2" id="see">See the full 4th quarter</button><button class="b1" id="next">${last ? "Try any lead" : "Next game"}</button></div>`;
  $("#see").onclick = () => openGame(g.id, mine);
  $("#next").onclick = () => { if (last) { $("#try").scrollIntoView(); step = agreed = 0; ask(); } else { step++; ask(); $("#ask button").focus({ preventScroll: true }); } };
}

/* ---------- 2. any lead */
function drawMap() {
  let h = "";
  for (let t = 12; t >= 1; t--) {
    h += `<span class="y">${t}:00</span>`;
    for (let l = 1; l <= 30; l++) { const p = chance(l, t); h += `<button tabindex="-1" class="c-${call(p)}" data-l="${l}" data-t="${t}" title="Up ${l} with ${t}:00 left: ${pct(p)}, ${CALL[call(p)][1].toLowerCase()}"></button>`; }
  }
  h += "<span></span>";
  for (let l = 1; l <= 30; l++) h += `<span class="x">${l === 1 || l % 5 === 0 ? l : ""}</span>`;
  $("#map").innerHTML = h + '<span class="axis">Lead in points (rows: time left)</span>';
  $("#map").onclick = (e) => { const b = e.target.dataset; if (b.l) { $("#lead").value = b.l; $("#left").value = b.t; answer(); } };
  $("#legend").innerHTML = '<span class="key" style="--k:var(--sit)">Sit them: 99.5% or more</span><span class="key" style="--k:var(--edge)">Too close to call: 97% to 99.5%</span><span class="key" style="--k:#a9b9ee">Keep playing: under 97%</span>';
}
function answer() {
  const l = +$("#lead").value, t = +$("#left").value, p = chance(l, t), c = call(p), r = record(l, t), need = S.safeLead[t];
  $("#lead-o").textContent = plural(l, "point"); $("#left-o").textContent = `${t}:00`;
  const old = $("#map .on"); if (old) old.classList.remove("on");
  $(`#map [data-l="${l}"][data-t="${t}"]`).classList.add("on");
  $("#answer").innerHTML = `${tag(c)}<div class="big">${pct(p)}</div><p>chance that the team in front wins</p>
    <p>${c === "sit" ? `With ${t}:00 left, ${need} points is enough.` : `Wait for a lead of <strong>${need}</strong> at this time.`}</p>
    <p class="note">In 2024/25, ${plural(r.n, "team")} led by ${l} or more at this point. ${r.lost ? plural(r.lost, "team") + " lost." : "None lost."}</p>`;
}

/* ---------- 3. replay */
function fillGames(team, id) {
  $("#team").value = team;
  const gs = GAMES.filter((g) => g.home === team || g.away === team);
  $("#game").innerHTML = gs.map((g) => { const h = g.home === team, us = h ? g.fh : g.fa, th = h ? g.fa : g.fh; return `<option value="${g.id}">${day(g.date)}, ${h ? "vs" : "at"} ${TEAM[h ? g.away : g.home]}, ${us > th ? "won" : "lost"} ${us}–${th}</option>`; }).join("");
  if (id) $("#game").value = id;
  board(byId.get(+$("#game").value));
}
function openGame(id, team) { fillGames(team, id); $("#replay").scrollIntoView(); }
function board(g) {
  const T = [...Array(12)].map((_, i) => at(g, 12 - i)), c = T.map((x) => call(x.p)), first = c.indexOf("sit");
  let late = 0; for (const s of g.stars) s.s.forEach((v, i) => { if (c[i] === "sit") late += v; });
  const row = (side) => { const st = g.stars.filter((s) => s.side === side), t = side ? g.away : g.home;
    return `<tr class="team-row"><th colspan="13" scope="rowgroup">${TEAM[t]} stars</th></tr>` + (st.length ? st.map((s) => `<tr><th scope="row">${s.name}</th>${s.s.map((v, i) => `<td><span class="cell ${c[i] === "sit" ? "late" : ""}" title="${s.name}, minute from ${12 - i}:00: ${v} seconds on court${c[i] === "sit" ? ", after a safe call" : ""}"><i style="height:${v / 0.6}%"></i></span></td>`).join("")}</tr>`).join("") : '<tr><th colspan="13">Nobody here averaged 30 minutes.</th></tr>'); };
  const flip = first >= 0 && T.some((x, i) => c[i] === "sit" && x.d * (g.fh - g.fa) < 0);
  const text = first < 0 ? "The model never called this game decided." : `First safe call with <strong>${12 - first}:00</strong> left. Stars from both teams played <strong>${plural(mins(late), "minute")}</strong> after a safe call.${flip ? " <strong>The model was wrong here:</strong> the lead was lost." : ""}`;
  $("#board").innerHTML = `<div class="card"><div class="final"><h3>${TEAM[g.home]} ${g.fh}, ${TEAM[g.away]} ${g.fa}${g.ot ? " (OT)" : ""}</h3><p>${text}</p></div>
    <div class="scroll" tabindex="0" aria-label="4th quarter minute by minute"><table class="grid"><thead><tr><th scope="col">Time left</th>${T.map((_, i) => `<th scope="col">${12 - i}:00</th>`).join("")}</tr></thead><tbody>
    <tr><th scope="row">In front</th>${T.map((x) => `<td>${x.d ? (x.d > 0 ? g.home : g.away) : "Tied"}<br><span class="m">${x.d ? "+" + Math.abs(x.d) : "0"}</span></td>`).join("")}</tr>
    <tr><th scope="row">The call</th>${c.map((k, i) => `<td><span class="chip ${k}" title="${CALL[k][1]}: ${pct(T[i].p)}"><span aria-hidden="true">${CALL[k][0]}</span><span class="vh">${CALL[k][1]}</span></span></td>`).join("")}</tr>${row(0)}${row(1)}</tbody></table></div>
    <figcaption>${["sit", "edge", "play"].map(tag).join("")}<span class="key" style="--k:var(--rest)">Star on court</span><span class="key" style="--k:var(--late)">On court after a safe call</span></figcaption></div>`;
}

/* ---------- 4. teams */
function teams() {
  const A = S.audit, top = 0.7;
  $("#teams-sub").innerHTML = `In 2024/25 stars played <strong>${A.decided.toLocaleString("en-US")} minutes</strong> after the game was decided, ${(A.share * 100).toFixed(0)}% of all their 4th-quarter time. The bar shows how much of the available decided time each team's stars played. League: ${(A.stayed * 100).toFixed(0)}%.`;
  $("#table").innerHTML = `<div class="bars">${A.teams.map((t) => `<button class="bar" data-t="${t.team}"><b>${t.team}</b><span class="track"><i style="width:${t.share / top * 100}%"></i><u style="left:${t.lo / top * 100}%;width:${(t.hi - t.lo) / top * 100}%"></u></span><span class="v">${(t.share * 100).toFixed(0)}%</span><small>${TEAM[t.team]}: ${t.played} of ${t.could} star minutes, ${t.games} games. Range ${(t.lo * 100).toFixed(0)}% to ${(t.hi * 100).toFixed(0)}%.</small></button>`).join("")}</div>`;
  $("#habit").textContent = `Is it a team habit? Only partly. The order of teams in 2025/26 follows this one loosely (rank correlation ${S.fresh.habit}).`;
  $("#table").onclick = (e) => { const b = e.target.closest(".bar"); if (b) { fillGames(b.dataset.t); $("#replay").scrollIntoView(); } };
}

/* ---------- 5. proof */
function proof() {
  const { model: m, james: j, calibration: cal } = S.test;
  const wrong = GAMES.map((g) => ({ g, k: [...Array(12)].map((_, i) => at(g, 12 - i)).find((x) => x.p >= S.model.safe && x.d * (g.fh - g.fa) < 0) })).filter((x) => x.k);
  const P = (x) => (x * 100).toFixed(1) + "%", N = (x) => x.toLocaleString("en-US");
  const F = S.fresh, fm = F.test.model, fj = F.test.james;
  const missed = F.misses.map((x) => { const upHome = x.up === x.home, o = upHome ? x.away : x.home; return `<li>${TEAM[x.up]} led ${TEAM[o]} by ${x.lead} with ${x.left}:00 left and lost ${upHome ? x.fh : x.fa}–${upHome ? x.fa : x.fh}${x.ot ? " in overtime" : ""} (${day(x.date)}).</li>`; }).join("");
  $("#proof-body").innerHTML = `<p class="sub">The model learned from 2021/22 and 2022/23, was adjusted on 2023/24, and was then tested on two later seasons it never learned from.</p>
  <div class="proof">
    <div class="card wide"><div><h3>The fair test: 2025/26</h3><div class="hero">${fm.lost} of ${fm.games}</div>
      <p>games called decided were lost by the team in front. The true rate is likely below ${(fm.hi * 100).toFixed(1)}%.</p>
      <p>We fixed the model and the 99.5% line first. Only then did we download the 2025/26 season and run it once. Nothing was changed afterwards.</p></div>
      <div><div class="scroll"><table class="plain"><thead><tr><th scope="col">2025/26</th><th scope="col">Safe checks</th><th scope="col">Games</th><th scope="col">Lost</th></tr></thead><tbody>
      <tr><td>Safe Lead</td><td>${N(fm.checks)}</td><td>${fm.games}</td><td>${fm.lost}</td></tr><tr><td>Bill James</td><td>${N(fj.checks)}</td><td>${fj.games}</td><td>${fj.lost}</td></tr></tbody></table></div>
      <h3>The two misses</h3><ul>${missed}</ul>
      <p>Stars played ${N(F.audit.decided)} minutes after a safe call, ${(F.audit.share * 100).toFixed(0)}% of their 4th-quarter time. Almost the same as the year before.</p></div></div>
    <div class="card"><h3>The first test: 2024/25</h3><p><strong>${m.lost} of ${m.games}</strong> games called decided were lost by the team in front. The true rate is likely between ${(m.lo * 100).toFixed(1)}% and ${(m.hi * 100).toFixed(1)}%.</p>
      <h3>The three misses</h3><ul>${wrong.map(({ g, k }) => { const up = k.d > 0 ? g.home : g.away, w = g.fh > g.fa ? g.home : g.away; return `<li><button class="link" data-g="${g.id}" data-w="${w}">${TEAM[up]} led by ${Math.abs(k.d)} with ${12 - k.i}:00 left. ${TEAM[w]} won.</button></li>`; }).join("")}</ul></div>
    <div class="card"><h3>Against a simple rule (2024/25)</h3><p>Bill James' old test: take the lead, subtract 3, square it. If that is more than the seconds left, the game is over. We left out his half point for ball possession.</p>
      <div class="scroll"><table class="plain"><thead><tr><th scope="col">Rule</th><th scope="col">Safe checks</th><th scope="col">Games</th><th scope="col">Lost</th></tr></thead><tbody>
      <tr><td>Safe Lead</td><td>${m.checks.toLocaleString("en-US")}</td><td>${m.games}</td><td>${m.lost}</td></tr><tr><td>Bill James</td><td>${j.checks.toLocaleString("en-US")}</td><td>${j.games}</td><td>${j.lost}</td></tr></tbody></table></div>
      <p>The old rule never missed, but it waits longer. Ours finds ${Math.round((m.checks / j.checks - 1) * 100)}% more safe minutes and pays with ${m.lost} misses.</p></div>
    <div class="card"><h3>Does 90% mean 90%?</h3><div class="scroll"><table class="plain"><thead><tr><th scope="col">Model said</th><th scope="col">Average</th><th scope="col">Really won</th><th scope="col">Checks</th></tr></thead><tbody>
      ${cal.map((r) => `<tr><td>${+(r.lo * 100).toFixed(1)}% to ${+(r.hi * 100).toFixed(1)}%</td><td>${P(r.said)}</td><td>${P(r.won)}</td><td>${r.n.toLocaleString("en-US")}</td></tr>`).join("")}</tbody></table></div>
      <p>Just under the safe line the model is a little too sure. That is why we say “too close to call” there.</p></div>
    <div class="card"><h3>What it does not know</h3><ul>
      <li>It sees only the lead and the clock. Not who is playing, who has the ball, or how strong the teams are.</li>
      <li>We raised the safe line from 99% to 99.5% after 99% proved too bold on 2024/25. That is why we ran the 2025/26 test and changed nothing after it.</li>
      <li>It does not show that resting stars prevents injuries. We did not test that.</li>
      <li>A star is anyone who averaged 30 minutes over up to 40 earlier games. One who left hurt or fouled out counts as resting.</li>
      <li>Coaches may have good reasons to keep a star in, such as rhythm or a return from injury.</li></ul></div>
  </div>`;
  $("#proof-body").onclick = (e) => { const b = e.target.closest("[data-g]"); if (b) openGame(+b.dataset.g, b.dataset.w); };
}

$("#team").innerHTML = Object.entries(TEAM).sort((a, b) => a[1].localeCompare(b[1])).map(([k, v]) => `<option value="${k}">${v}</option>`).join("");
$("#team").onchange = (e) => fillGames(e.target.value);
$("#game").onchange = (e) => board(byId.get(+e.target.value));
$("#lead").oninput = $("#left").oninput = answer;
ask(); drawMap(); answer(); fillGames("NYK", 22400397); teams(); proof();
