var K = { goal: 0.2, gs: 42, int: 0.17, is: 60, shot: 0.3, home: 1.5 };   // match tuning
// Live match engine. The match is a run of ACTIONS (passes, shots, tackles). Goals come from the shots,
// so subs, tiredness and injuries change what happens. The screen animates one action every 0.75s
// (160 actions = 2 minutes); "skip" just runs the remaining actions instantly.
function LiveMatch(hId, aId, userId) {
  var S = G.S, self = this;
  this.total = 160;
  this.action = 0;
  this.done = false;
  this.score = [0, 0];
  this.ev = [];
  this.log = [];
  this.userId = userId;
  this.teams = [hId, aId].map(function (cid, side) {
    var c = S.clubs[cid], xi = G.lineup(c);
    var bench = G.available(c).filter(function (p) { return xi.indexOf(p.id) < 0; })
      .sort(function (a, b) { return b.r - a.r; });
    // keep a goalkeeper on the bench if there is one
    var gk = bench.filter(function (p) { return p.p === 'G'; })[0];
    var bb = bench.filter(function (p) { return p !== gk; }).slice(0, gk ? 6 : 7);
    if (gk) bb.unshift(gk);
    var t = { side: side, club: c, formation: c.formation || '4-4-2', on: xi.slice(), bench: bb.map(function (p) { return p.id; }),
      subsLeft: 3, played: {}, start: {}, injured: {}, pos: {}, user: cid === userId };
    xi.forEach(function (id) { t.played[id] = 1; t.start[id] = 0; });
    self.assign(t, !!c.xi && xi.length === 11);
    return t;
  });
  this.ball = { team: 0, carrier: this.centrePlayer(this.teams[0]), x: 50, y: 32 };
  this.place();
  this.say(1, 'KICK OFF!');
}

LiveMatch.prototype = {
  P: function (id) { return G.S.players[id]; },
  minute: function () { return Math.min(90, Math.floor(this.action * 90 / this.total) + 1); },

  // Put the players on the pitch into formation slots (GK, defenders, midfielders, forwards)
  assign: function (t, keepOrder) {
    var self = this, left = t.on.slice(), slots = G.slotList(t.formation), out = [];
    if (keepOrder) { out = t.on.slice(); left = []; }       // the manager's own arrangement
    else slots.forEach(function (s, i) {                       // natural positions, best first
      var best = left.filter(function (id) { return self.P(id).p === s; }).sort(function (a, b) { return self.P(b).r - self.P(a).r; })[0];
      if (best != null) { out[i] = best; left.splice(left.indexOf(best), 1); }
    });
    slots.forEach(function (s, i) { if (out[i] == null) out[i] = left.shift(); });
    t.on = out; t.slots = slots;
    // base positions (home side attacks to the right)
    var lineX = { G: 4, D: 22, M: 42, F: 62 }, counts = {}, idx = {};
    slots.forEach(function (s) { counts[s] = (counts[s] || 0) + 1; });
    t.base = slots.map(function (s) {
      idx[s] = (idx[s] || 0) + 1;
      var y = 64 * idx[s] / (counts[s] + 1), x = lineX[s];
      if (s === 'M' && counts.M >= 4 && (idx.M === 1 || idx.M === counts.M)) x += 4;    // wide men push on
      return { x: t.side ? 100 - x : x, y: y };
    });
  },
  // Current rating of a player: rating in his slot, minus tiredness, minus injury
  rating: function (t, id) {
    var i = t.on.indexOf(id), p = this.P(id);
    var r = G.eff(p, t.slots[i] || p.p);
    var mins = (this.action - (t.start[id] || 0)) / this.total;
    r *= 1 - 0.13 * mins;
    if (t.injured[id]) r *= 0.5;
    return Math.round(r);
  },
  // A player's skill right now (tiredness and injury included)
  sk: function (t, id, k) {
    var p = this.P(id), base = G.eff(p, t.slots[t.on.indexOf(id)] || p.p);
    return G.skill(p, k) * (base > 0 ? this.rating(t, id) / base : 1);
  },
  // How much better or worse a skill is than the player's own rating (so skills shape the style, rating sets the level)
  edge: function (t, id, k) { return this.sk(t, id, k) - this.rating(t, id); },
  teamEdge: function (t, k, outfield) {
    var self = this, ids = t.on.filter(function (id, i) { return !outfield || t.slots[i] !== 'G'; });
    return ids.reduce(function (a, id) { return a + self.edge(t, id, k); }, 0) / ids.length;
  },
  strength: function (t) {
    var self = this;
    return t.on.reduce(function (s, id) { return s + self.rating(t, id); }, 0) / 11;
  },
  centrePlayer: function (t) {
    var best = null, bd = 1e9, self = this;
    t.on.forEach(function (id, i) { if (t.slots[i] === 'G') return; var b = t.base[i], d = Math.abs(b.x - 50) + Math.abs(b.y - 32) * 0.5; if (d < bd) { bd = d; best = id; } });
    return best;
  },
  // Team shape follows the ball
  place: function () {
    var b = this.ball;
    this.teams.forEach(function (t) {
      var shift = (b.x - 50) * 0.42;
      t.on.forEach(function (id, i) {
        var base = t.base[i], gk = t.slots[i] === 'G';
        var x = base.x + (gk ? shift * 0.08 : shift), y = base.y + (gk ? (b.y - 32) * 0.15 : (b.y - base.y) * 0.18);
        t.pos[id] = { x: Math.max(1.5, Math.min(98.5, x)), y: Math.max(2, Math.min(62, y)) };
      });
    });
    var cp = this.teamOf(b.carrier).pos[b.carrier];
    if (cp) { cp.x = b.x; cp.y = b.y; }
  },
  teamOf: function (id) { return this.teams[0].on.indexOf(id) >= 0 ? this.teams[0] : this.teams[1]; },
  progress: function (t, x) { return t.side ? (100 - x) / 100 : x / 100; },
  say: function (m, t, cls) { this.log.unshift({ m: m, t: t, cls: cls || '' }); },
  short: function (id) { var n = this.P(id).n.split(' '); return n.slice(1).join(' ') || n[0]; },

  // ---- one action ----
  step: function () {
    if (this.done) return null;
    var att = this.teams[this.ball.team], def = this.teams[1 - this.ball.team], b = this.ball, out = null;
    var sA = this.strength(att) + (att.side ? 0 : K.home), sD = this.strength(def) + (def.side ? 0 : K.home), prog = this.progress(att, b.x), carrier = b.carrier;
    var from = { x: b.x, y: b.y }, m = this.minute();

    var paceBoost = (G.skill(this.P(carrier), 'pc') - this.P(carrier).r) / 300;
    if (prog > 0.68 && Math.random() < K.shot + paceBoost + (prog - 0.68) * 1.6) {
      // Shot: shooting v goalkeeping, and the attack v the defence
      var keeper = def.on[def.slots.indexOf('G')] || def.on[0];
      var duel = (this.edge(att, carrier, 'sh') - this.edge(def, keeper, 'gk') + 2) / 25;
      var unit = (this.teamEdge(att, 'at') - this.teamEdge(def, 'df') + 3) / 30;
      var pGoal = Math.max(0.04, Math.min(0.5, K.goal * Math.exp((sA - sD) / K.gs + duel + unit) * (0.6 + prog * 0.5)));
      var goalX = att.side ? 0 : 100, gy = 32 + (Math.random() - 0.5) * 6;
      if (Math.random() < pGoal) {
        this.score[att.side]++;
        this.ev.push({ m: m, side: att.side ? 'a' : 'h', type: 'goal', pid: carrier });
        this.say(m, 'GOAL! ' + this.P(carrier).n + ' (' + att.club.name + ')', 'goal');
        out = { kind: 'goal', from: from, to: { x: goalX, y: gy }, team: att.side };
        this.ball = { team: def.side, carrier: this.centrePlayer(def), x: 50, y: 32 };
      } else {
        var saved = Math.random() < 0.55, gk = def.on[def.slots.indexOf('G')] || def.on[0];
        this.say(m, saved ? 'SHOT BY ' + this.short(carrier) + '... SAVED!' : this.short(carrier) + ' SHOOTS... WIDE!');
        out = { kind: 'shot', from: from, to: { x: goalX, y: saved ? gy : (Math.random() < 0.5 ? 26 : 38) }, team: att.side };
        this.ball = { team: def.side, carrier: gk, x: def.side ? 96 : 4, y: 32 };
      }
    } else {
      // Pass to a team-mate, mostly forwards
      var self = this, cands = att.on.filter(function (id) { return id !== carrier && !att.injured[id]; });
      var w = cands.map(function (id) {
        var p = att.pos[id], fwd = (att.side ? b.x - p.x : p.x - b.x), d = Math.hypot(p.x - b.x, p.y - b.y);
        if (att.slots[att.on.indexOf(id)] === 'G') return 0.05;
        return Math.max(0.05, 1 + fwd / 12) * (d > 45 ? 0.2 : 1) * (d < 6 ? 0.3 : 1);
      });
      var to = cands[pickW(w)], tp = att.pos[to], dist = Math.hypot(tp.x - b.x, tp.y - b.y);
      // passing v tackling
      var pk = (this.teamEdge(def, 'tk', true) - this.edge(att, carrier, 'pa') + 3.5) / 30;
      var pInt = Math.min(0.6, K.int * Math.exp((sD - sA) / K.is + pk) * (0.7 + dist / 40));
      if (Math.random() < pInt) {
        // Intercepted: nearest defender to the middle of the pass wins it
        var mx = (b.x + tp.x) / 2, my = (b.y + tp.y) / 2, best = null, bd = 1e9;
        def.on.forEach(function (id) { var p = def.pos[id], d = Math.hypot(p.x - mx, p.y - my); if (d < bd && !def.injured[id]) { bd = d; best = id; } });
        out = { kind: 'lost', from: from, to: { x: mx, y: my }, team: att.side };
        if (Math.random() < 0.15) this.say(m, this.short(best) + ' WINS THE BALL');
        this.ball = { team: def.side, carrier: best, x: mx, y: my };
      } else {
        out = { kind: 'pass', from: from, to: { x: tp.x, y: tp.y }, team: att.side };
        this.ball = { team: att.side, carrier: to, x: tp.x + (att.side ? -2 : 2), y: tp.y };
      }
    }
    this.place();
    this.injuries(m);
    this.action++;
    if (this.action === this.total / 2) this.say(45, 'HALF TIME ' + this.score[0] + '-' + this.score[1], 'c');
    this.teams.forEach(function (t) { if (!t.user) this.aiSubs(t); }, this);
    if (this.action >= this.total) { this.done = true; this.say(90, 'FULL TIME ' + this.score[0] + '-' + this.score[1], 'c'); }
    return out;
  },
  injuries: function (m) {
    var self = this;
    this.teams.forEach(function (t) {
      t.on.forEach(function (id) {
        if (t.injured[id] || Math.random() > 0.02 / self.total) return;
        t.injured[id] = 1 + Math.floor(Math.random() * 8);
        self.ev.push({ m: m, side: t.side ? 'a' : 'h', type: 'injury', pid: id, weeks: t.injured[id] });
        self.say(m, self.P(id).n + ' IS INJURED!', 'inj');
        if (t.user) self.userInjury = id;
      });
    });
  },
  // Computer manager: swap out injured or tired players
  aiSubs: function (t) {
    if (!t.subsLeft || !t.bench.length) return;
    var self = this, a = this.action;
    var inj = t.on.filter(function (id) { return t.injured[id]; })[0];
    var due = (a === 95 || a === 115 || a === 130) && !t.user;
    if (!inj && !due) return;
    var outId = inj != null ? inj : t.on.filter(function (id, i) { return t.slots[i] !== 'G'; })
      .sort(function (x, y) { return self.rating(t, x) - self.rating(t, y); })[0];
    var slot = t.slots[t.on.indexOf(outId)];
    var inId = t.bench.filter(function (id) { return self.P(id).p === slot; })[0];
    if (inId == null) inId = t.bench.filter(function (id) { return self.P(id).p !== 'G'; })[0];
    if (inId == null) return;
    if (!inj && G.eff(this.P(inId), slot) <= this.rating(t, outId)) return;
    this.sub(t, outId, inId);
  },
  sub: function (t, outId, inId) {
    if (!t.subsLeft) return false;
    var i = t.on.indexOf(outId), j = t.bench.indexOf(inId);
    if (i < 0 || j < 0) return false;
    t.on[i] = inId; t.bench.splice(j, 1);
    t.played[inId] = 1; t.start[inId] = this.action; t.subsLeft--;
    var p = t.pos[outId]; t.pos[inId] = { x: p.x, y: p.y };
    if (this.ball.carrier === outId) this.ball.carrier = inId;
    this.say(this.minute(), 'SUB (' + t.club.name + '): ' + this.short(inId) + ' ON, ' + this.short(outId) + ' OFF', 'c');
    return true;
  },
  setFormation: function (t, f) {
    t.formation = f; this.assign(t); this.place();
    this.say(this.minute(), t.club.name + ' SWITCH TO ' + f, 'c');
  },
  // Finish: everything the season needs (same shape as G.simulate)
  result: function () {
    var h = this.teams[0], a = this.teams[1];
    // an injured player who was subbed off still misses the weeks
    return { h: h.club.id, a: a.club.id, hg: this.score[0], ag: this.score[1], ev: this.ev,
      hx: Object.keys(h.played).map(Number), ax: Object.keys(a.played).map(Number), xg: [1, 1] };
  },
  runToEnd: function () {
    while (!this.done) {
      this.step();
      // in skip mode the user's injured players are replaced automatically
      this.teams.forEach(function (t) { if (t.user && this.userInjury != null) { this.autoUserSub(t); } }, this);
    }
  },
  autoUserSub: function (t) {
    var id = this.userInjury; this.userInjury = null;
    if (!t.subsLeft || t.on.indexOf(id) < 0) return;
    var slot = t.slots[t.on.indexOf(id)], self = this;
    var inId = t.bench.filter(function (b) { return self.P(b).p === slot; })[0];
    if (inId == null) inId = t.bench.filter(function (b) { return self.P(b).p !== 'G'; })[0];
    if (inId != null) this.sub(t, id, inId);
  }
};

function pickW(w) {
  var t = w.reduce(function (a, b) { return a + b; }, 0), x = Math.random() * t;
  for (var i = 0; i < w.length; i++) { x -= w[i]; if (x <= 0) return i; }
  return w.length - 1;
}
