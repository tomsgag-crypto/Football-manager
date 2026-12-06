// Game model and simulation. Everything lives in one state object (S) that is saved as JSON.
var G = (function () {
  var S = null;
  var WEEKS = 46;                      // league weeks in a season (English leagues play every week)

  // ---------- helpers ----------
  function rand(a, b) { return a + Math.random() * (b - a); }
  function irand(a, b) { return Math.floor(rand(a, b + 1)); }
  function pick(arr) { return arr[Math.floor(Math.random() * arr.length)]; }
  function clamp(x, a, b) { return Math.max(a, Math.min(b, x)); }
  function gauss() { return (Math.random() + Math.random() + Math.random() + Math.random() - 2) / 0.577; }
  function poisson(l) { var L = Math.exp(-l), k = 0, p = 1; do { k++; p *= Math.random(); } while (p > L); return k - 1; }
  function shuffle(a) { for (var i = a.length - 1; i > 0; i--) { var j = Math.floor(Math.random() * (i + 1)); var t = a[i]; a[i] = a[j]; a[j] = t; } return a; }

  // ---------- money ----------
  // A player's value: about £1m at rating 60, rising ~18% per rating point; young players are worth more
  function value(p) {
    var v = 1e6 * Math.pow(1.178, p.r - 60);
    var ageF = p.a <= 21 ? 1.4 : p.a <= 24 ? 1.2 : p.a <= 28 ? 1 : p.a <= 31 ? 0.7 : 0.4;
    v *= ageF * (p.pot > p.r + 5 && p.a < 24 ? 1.2 : 1);
    return roundMoney(v);
  }
  function roundMoney(v) {
    if (v >= 1e7) return Math.round(v / 1e6) * 1e6;
    if (v >= 1e6) return Math.round(v / 1e5) * 1e5;
    if (v >= 1e5) return Math.round(v / 1e4) * 1e4;
    return Math.max(5000, Math.round(v / 5e3) * 5e3);
  }
  function wage(p) { return Math.max(400, Math.round(1e6 * Math.pow(1.178, p.r - 60) * 0.0025 / 50) * 50); }
  function tvPerWeek(league) {
    return { ENG1: 2500000, ENG2: 160000, ENG3: 35000, ENG4: 18000 }[league.id] || 1600000;
  }
  function ticketPrice(league) { return { 1: 45, 2: 30, 3: 24, 4: 20 }[league.tier] || 40; }

  // ---------- creating the world ----------
  function makeName(nat) {
    var src = Math.random() < (nat === 'en' ? 0.25 : 0.3) ? 'xx' : nat;
    var n = NAMES[src];
    var f = n.f.split(','), l = n.l.split(',');
    return pick(f) + ' ' + pick(l);
  }
  function makePlayer(club, pos, base, nat, young) {
    var age = young ? irand(17, 20) : clamp(Math.round(26 + gauss() * 4), 18, 35);
    var r = clamp(Math.round(base + gauss() * 3 - (young ? 8 : 0)), 25, 94);
    var pot = age < 24 ? clamp(r + irand(2, 14), r, 96) : r;
    var p = { id: S.nextId++, n: makeName(nat), a: age, p: pos, r: r, pot: pot, c: club.id, inj: 0, g: 0, ap: 0 };
    S.players[p.id] = p;
    club.squad.push(p.id);
    return p;
  }
  function makeSquad(club, nat) {
    var s = club.str;
    var shape = [['G', 2, 0], ['D', 5, 0], ['M', 5, 0], ['F', 3, 0], ['G', 1, -5], ['D', 2, -5], ['M', 2, -5], ['F', 2, -5]];
    shape.forEach(function (x) { for (var i = 0; i < x[1]; i++) makePlayer(club, x[0], s + x[2], nat, false); });
    for (var i = 0; i < 2; i++) makePlayer(club, pick(['D', 'M', 'F']), s, nat, true);
  }
  function newGame(manager) {
    S = { v: 1, manager: manager || 'MANAGER', season: 2026, week: 0, nextId: 1, clubs: [], players: {}, leagues: {}, user: null, news: [], history: [] };
    LEAGUE_DATA.forEach(function (ld) {
      var lg = { id: ld.id, name: ld.name, country: ld.country, tier: ld.tier, nat: ld.nat, clubs: [], rounds: [], table: {} };
      ld.clubs.split(',').forEach(function (c) {
        var bits = c.split(':'), str = +bits[1];
        var club = { id: S.clubs.length, name: bits[0], str: str, league: ld.id, squad: [], xi: null, formation: '4-4-2',
          cash: 0, budget: 0, stadium: Math.round(3000 + Math.pow(Math.max(0, str - 40), 1.9) * 25), stadLevel: 0,
          lastGate: 0, fin: { gate: 0, tv: 0, wages: 0, prize: 0, transfers: 0, other: 0 } };
        club.stadium = Math.round(club.stadium / 100) * 100;
        S.clubs.push(club);
        lg.clubs.push(club.id);
        makeSquad(club, ld.nat);
        club.budget = roundMoney(1e6 * Math.pow(1.178, str - 60) * 0.8 * rand(0.8, 1.2));
        club.cash = roundMoney(club.budget * 1.5 + wageBill(club) * 10);
      });
      S.leagues[ld.id] = lg;
    });
    startSeason();
    return S;
  }

  // ---------- fixtures and tables ----------
  function roundRobin(ids) {
    var t = shuffle(ids.slice()); if (t.length % 2) t.push(-1);
    var n = t.length, rounds = [];
    for (var r = 0; r < n - 1; r++) {
      var games = [];
      for (var i = 0; i < n / 2; i++) {
        var h = t[i], a = t[n - 1 - i];
        if (h < 0 || a < 0) continue;
        games.push(r % 2 ? [a, h] : [h, a]);
      }
      rounds.push(games);
      t.splice(1, 0, t.pop());
    }
    var second = rounds.map(function (g) { return g.map(function (x) { return [x[1], x[0]]; }); });
    return rounds.concat(second).map(function (g) { return g.map(function (x) { return { h: x[0], a: x[1], hg: null, ag: null }; }); });
  }
  function startSeason() {
    S.week = 1;
    Object.keys(S.leagues).forEach(function (id) {
      var lg = S.leagues[id];
      lg.rounds = roundRobin(lg.clubs);
      lg.table = {};
      lg.clubs.forEach(function (c) { lg.table[c] = { p: 0, w: 0, d: 0, l: 0, gf: 0, ga: 0, pts: 0, form: '' }; });
    });
    S.clubs.forEach(function (c) { c.fin = { gate: 0, tv: 0, wages: 0, prize: 0, transfers: 0, other: 0 }; });
    Object.keys(S.players).forEach(function (k) { S.players[k].g = 0; S.players[k].ap = 0; });
  }
  // Which round (if any) a league plays in a given week: rounds are spread across the 46 weeks
  function roundForWeek(lg, week) {
    var R = lg.rounds.length;
    for (var r = 0; r < R; r++) if (Math.floor(r * WEEKS / R) + 1 === week) return r;
    return -1;
  }
  function sortedTable(lg) {
    return lg.clubs.slice().sort(function (a, b) {
      var x = lg.table[a], y = lg.table[b];
      return (y.pts - x.pts) || ((y.gf - y.ga) - (x.gf - x.ga)) || (y.gf - x.gf) || S.clubs[a].name.localeCompare(S.clubs[b].name);
    });
  }
  function userClub() { return S.clubs[S.user]; }
  function userLeague() { return S.leagues[userClub().league]; }
  function fixtureThisWeek(clubId) {
    var c = S.clubs[clubId], lg = S.leagues[c.league], r = roundForWeek(lg, S.week);
    if (r < 0) return null;
    var f = lg.rounds[r].filter(function (g) { return g.h === clubId || g.a === clubId; })[0];
    return f || null;
  }
  function clubFixtures(clubId) {
    var c = S.clubs[clubId], lg = S.leagues[c.league], out = [];
    for (var w = 1; w <= WEEKS; w++) {
      var r = roundForWeek(lg, w); if (r < 0) continue;
      var f = lg.rounds[r].filter(function (g) { return g.h === clubId || g.a === clubId; })[0];
      if (f) out.push({ week: w, f: f });
    }
    return out;
  }

  // ---------- teams ----------
  var FORMATIONS = { '4-4-2': [1, 4, 4, 2], '4-3-3': [1, 4, 3, 3], '4-5-1': [1, 4, 5, 1], '3-5-2': [1, 3, 5, 2], '5-3-2': [1, 5, 3, 2], '3-4-3': [1, 3, 4, 3] };
  function available(c) { return c.squad.map(function (id) { return S.players[id]; }).filter(function (p) { return p.inj <= 0; }); }
  function autoXI(c) {
    var need = FORMATIONS[c.formation] || FORMATIONS['4-4-2'], pos = ['G', 'D', 'M', 'F'], xi = [], used = {};
    var av = available(c).sort(function (a, b) { return b.r - a.r; });
    pos.forEach(function (ps, i) {
      av.filter(function (p) { return p.p === ps && !used[p.id]; }).slice(0, need[i]).forEach(function (p) { xi.push(p.id); used[p.id] = 1; });
    });
    av.forEach(function (p) { if (xi.length < 11 && !used[p.id]) { xi.push(p.id); used[p.id] = 1; } });
    return xi;
  }
  function slotList(f) {
    var need = FORMATIONS[f] || FORMATIONS['4-4-2'], slots = [];
    ['G', 'D', 'M', 'F'].forEach(function (s, i) { for (var k = 0; k < need[i]; k++) slots.push(s); });
    return slots;
  }
  // The user's chosen XI in slot order; injured or departed players are replaced in their slot
  function lineup(c) {
    if (!c.xi || c.xi.length !== 11) return autoXI(c);
    var slots = slotList(c.formation), used = {};
    var out = c.xi.map(function (id) { var p = S.players[id]; return p && p.c === c.id && p.inj <= 0 ? id : null; });
    out.forEach(function (id) { if (id != null) used[id] = 1; });
    var av = available(c).sort(function (a, b) { return b.r - a.r; });
    return out.map(function (id, i) {
      if (id != null) return id;
      var p = av.filter(function (q) { return !used[q.id] && q.p === slots[i]; })[0] || av.filter(function (q) { return !used[q.id]; })[0];
      if (!p) return null;
      used[p.id] = 1; return p.id;
    }).filter(function (id) { return id != null; });
  }
  // Players out of position play worse; strength is the average effective rating
  function eff(p, slot) { return p.p === slot ? p.r : (p.p === 'G' || slot === 'G') ? p.r * 0.4 : p.r * 0.85; }
  function strength(c, xi) {
    xi = xi || lineup(c);
    var need = FORMATIONS[c.formation] || FORMATIONS['4-4-2'], slots = [];
    ['G', 'D', 'M', 'F'].forEach(function (s, i) { for (var k = 0; k < need[i]; k++) slots.push(s); });
    var tot = 0;
    xi.forEach(function (id, i) { tot += eff(S.players[id], slots[i] || 'M'); });
    return tot / 11 - (11 - xi.length) * 4;
  }
  function wageBill(c) { return c.squad.reduce(function (t, id) { return t + wage(S.players[id]); }, 0); }

  // ---------- matches ----------
  // Expected goals from the strength gap; home side gets a small boost
  function expectedGoals(sh, sa) {
    var d = sh + 2.5 - sa;
    return [clamp(1.35 * Math.exp(d / 13), 0.2, 4.5), clamp(1.1 * Math.exp(-d / 13), 0.15, 4)];
  }
  function pickScorer(xi) {
    var w = xi.map(function (id) { var p = S.players[id]; return { G: 0.05, D: 1, M: 3, F: 6 }[p.p] * (p.r / 60); });
    var t = w.reduce(function (a, b) { return a + b; }, 0), x = Math.random() * t;
    for (var i = 0; i < xi.length; i++) { x -= w[i]; if (x <= 0) return xi[i]; }
    return xi[xi.length - 1];
  }
  // A whole match as events (used for the user's match and for every other game)
  function simulate(hId, aId) {
    var H = S.clubs[hId], A = S.clubs[aId], hx = lineup(H), ax = lineup(A);
    var xg = expectedGoals(strength(H, hx), strength(A, ax));
    var ev = [], hg = poisson(xg[0]), ag = poisson(xg[1]);
    for (var i = 0; i < hg; i++) ev.push({ m: irand(1, 90), side: 'h', type: 'goal', pid: pickScorer(hx) });
    for (var j = 0; j < ag; j++) ev.push({ m: irand(1, 90), side: 'a', type: 'goal', pid: pickScorer(ax) });
    [['h', hx], ['a', ax]].forEach(function (s) {
      s[1].forEach(function (id) { if (Math.random() < 0.018) ev.push({ m: irand(1, 90), side: s[0], type: 'injury', pid: id, weeks: irand(1, 8) }); });
    });
    ev.sort(function (a, b) { return a.m - b.m; });
    return { h: hId, a: aId, hg: hg, ag: ag, ev: ev, hx: hx, ax: ax, xg: xg };
  }
  function applyResult(f, res) {
    f.hg = res.hg; f.ag = res.ag;
    var lg = S.leagues[S.clubs[f.h].league], th = lg.table[f.h], ta = lg.table[f.a];
    th.p++; ta.p++; th.gf += res.hg; th.ga += res.ag; ta.gf += res.ag; ta.ga += res.hg;
    if (res.hg > res.ag) { th.w++; ta.l++; th.pts += 3; th.form += 'W'; ta.form += 'L'; }
    else if (res.hg < res.ag) { ta.w++; th.l++; ta.pts += 3; th.form += 'L'; ta.form += 'W'; }
    else { th.d++; ta.d++; th.pts++; ta.pts++; th.form += 'D'; ta.form += 'D'; }
    th.form = th.form.slice(-5); ta.form = ta.form.slice(-5);
    res.hx.concat(res.ax).forEach(function (id) { S.players[id].ap++; });
    res.ev.forEach(function (e) {
      var p = S.players[e.pid];
      if (e.type === 'goal') p.g++;
      if (e.type === 'injury' && p.inj <= 0) {
        p.inj = e.weeks;
        if (p.c === S.user) news(p.n + ' is injured and out for ' + e.weeks + (e.weeks === 1 ? ' week.' : ' weeks.'));
      }
    });
    // Gate money for the home side
    var H = S.clubs[f.h], hlg = S.leagues[H.league];
    var pos = sortedTable(hlg).indexOf(H.id) / hlg.clubs.length;
    var fill = clamp(0.95 - pos * 0.3 + rand(-0.05, 0.05), 0.4, 1);
    var crowd = Math.round(H.stadium * fill);
    H.lastGate = crowd;
    var gate = crowd * ticketPrice(hlg);
    H.cash += gate; H.fin.gate += gate;
    res.crowd = crowd;
  }
  // Play the week: userResult is the user's already-played match (or null)
  function playWeek(userResult) {
    var results = [];
    S.clubs.forEach(function (c) { S.clubs[c.id]._played = false; });
    Object.keys(S.leagues).forEach(function (id) {
      var lg = S.leagues[id], r = roundForWeek(lg, S.week);
      if (r < 0) return;
      lg.rounds[r].forEach(function (f) {
        if (f.hg !== null) return;
        var res = (userResult && userResult.h === f.h && userResult.a === f.a) ? userResult : simulate(f.h, f.a);
        applyResult(f, res);
        if (id === userClub().league) results.push({ f: f, res: res });
      });
    });
    // Weekly money and recovery
    S.clubs.forEach(function (c) {
      var lg = S.leagues[c.league], tv = tvPerWeek(lg), w = wageBill(c);
      c.cash += tv - w; c.fin.tv += tv; c.fin.wages += w;
      c.squad.forEach(function (id) { var p = S.players[id]; if (p.inj > 0) { p.inj--; if (p.inj === 0 && c.id === S.user) news(p.n + ' is fit again.'); } });
    });
    S.week++;
    return results;
  }
  function seasonOver() { return S.week > WEEKS; }

  // ---------- end of season ----------
  function endSeason() {
    var summary = { season: S.season, tables: {}, moves: [] };
    var prize = { 1: 2e6, 2: 4e5, 3: 1e5, 4: 5e4 };
    Object.keys(S.leagues).forEach(function (id) {
      var lg = S.leagues[id], t = sortedTable(lg);
      summary.tables[id] = t.slice();
      t.forEach(function (cid, i) {
        var c = S.clubs[cid], money = Math.round((prize[lg.tier] || 2e6) * (t.length - i) / 2);
        c.cash += money; c.fin.prize += money;
      });
    });
    var u = userClub(), ut = summary.tables[u.league] || [];
    summary.userPos = ut.indexOf(u.id) + 1;
    summary.userLeague = u.league;
    S.history.push({ season: S.season, club: u.name, league: S.leagues[u.league].name, pos: summary.userPos });
    ENG_SWAPS.forEach(function (sw) {
      var up = S.leagues[sw[0]], down = S.leagues[sw[1]], n = sw[2];
      var rel = summary.tables[sw[0]].slice(-n), pro = summary.tables[sw[1]].slice(0, n);
      rel.forEach(function (c) { move(c, up, down); summary.moves.push({ c: c, to: sw[1], up: false }); });
      pro.forEach(function (c) { move(c, down, up); summary.moves.push({ c: c, to: sw[0], up: true }); });
    });
    // Ageing, development, retirements and youth
    S.clubs.forEach(function (c) {
      c.squad.slice().forEach(function (id) {
        var p = S.players[id];
        p.a++;
        if (p.a <= 23) p.r = Math.min(p.pot, p.r + irand(1, 5));
        else if (p.a <= 28) p.r += irand(-1, 2);
        else if (p.a <= 31) p.r += irand(-2, 1);
        else p.r -= irand(1, 4);
        p.r = clamp(p.r, 20, 95); if (p.pot < p.r) p.pot = p.r;
        if (p.a >= 34 && Math.random() < 0.5 || p.a >= 37) {
          c.squad.splice(c.squad.indexOf(id), 1); delete S.players[id];
          if (c.xi) c.xi = c.xi.filter(function (x) { return x !== id; });
          if (c.id === S.user) news(p.n + ' has retired.');
        }
      });
      var nat = S.leagues[c.league].nat;
      while (c.squad.length < 22) makePlayer(c, pick(['G', 'D', 'D', 'M', 'M', 'F']), c.str, nat, true);
      c.budget = roundMoney(Math.max(c.budget, 1e6 * Math.pow(1.178, c.str - 60) * 0.5));
    });
    S.season++;
    startSeason();
    return summary;
  }
  function move(cid, from, to) {
    from.clubs.splice(from.clubs.indexOf(cid), 1);
    to.clubs.push(cid);
    S.clubs[cid].league = to.id;
  }

  // ---------- news ----------
  function news(t) { S.news.unshift({ s: S.season, w: S.week, t: t }); S.news = S.news.slice(0, 40); }

  // ---------- saving ----------
  var SLOTS = ['fm_auto', 'fm_slot1', 'fm_slot2', 'fm_slot3'];
  function save(slot) {
    try {
      var u = userClub();
      localStorage.setItem(slot, JSON.stringify(S));
      localStorage.setItem(slot + '_meta', JSON.stringify({ club: u.name, season: S.season, week: S.week, manager: S.manager, at: Date.now() }));
      return true;
    } catch (e) { return false; }
  }
  function load(slot) {
    try { var x = JSON.parse(localStorage.getItem(slot)); if (x && x.clubs) { S = x; return true; } } catch (e) {}
    return false;
  }
  function meta(slot) { try { return JSON.parse(localStorage.getItem(slot + '_meta')); } catch (e) { return null; } }

  return {
    get S() { return S; }, WEEKS: WEEKS, FORMATIONS: FORMATIONS, SLOTS: SLOTS,
    newGame: newGame, value: value, wage: wage, wageBill: wageBill, tvPerWeek: tvPerWeek, ticketPrice: ticketPrice,
    sortedTable: sortedTable, userClub: userClub, userLeague: userLeague, fixtureThisWeek: fixtureThisWeek, clubFixtures: clubFixtures,
    lineup: lineup, autoXI: autoXI, slotList: slotList, eff: eff, available: available, expectedGoals: expectedGoals, strength: strength, simulate: simulate, playWeek: playWeek, seasonOver: seasonOver, endSeason: endSeason,
    news: news, save: save, load: load, meta: meta, roundForWeek: roundForWeek,
    chooseClub: function (id) { S.user = id; news('Welcome to ' + S.clubs[id].name + ', boss. The board have given you ' + money(S.clubs[id].budget) + ' to spend.'); }
  };
})();

function money(v) {
  var s = v < 0 ? '-' : ''; v = Math.abs(v);
  if (v >= 1e6) return s + '£' + (v / 1e6).toFixed(v >= 1e7 ? 0 : 1).replace(/\.0$/, '') + 'M';
  if (v >= 1e3) return s + '£' + Math.round(v / 1e3) + 'K';
  return s + '£' + Math.round(v);
}
