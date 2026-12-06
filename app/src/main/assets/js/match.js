// Live match engine. The match is a run of ACTIONS (passes, shots, tackles). Goals come from the shots,
// so subs, fitness, tactics and injuries change what happens. The screen animates one action every 0.75s
// (160 actions = 2 minutes); "skip" just runs the remaining actions instantly.
var K = { goal: 0.11, gs: 42, int: 0.17, is: 60, shot: 0.3, home: 1.5, tk: 0.3 };   // match tuning
var MENTALITY = { '-1': 'DEFEND', '0': 'BALANCED', '1': 'ATTACK' };
var PASSING = { short: 'POSSESSION', mixed: 'MIXED', long: 'LONG BALL' };

function LiveMatch(hId, aId, userId) {
  var S = G.S, self = this;
  this.total = 160;
  this.action = 0;
  this.done = false;
  this.score = [0, 0];
  this.ev = [];
  this.log = [];
  this.userId = userId;
  this.lastPass = [null, null];
  this.st = [0, 1].map(function () { return { poss: 0, shots: 0, ot: 0, passes: 0, ok: 0, tackles: 0, saves: 0, corners: 0 }; });
  var strs = [hId, aId].map(function (cid) { return G.strength(S.clubs[cid]); });
  this.teams = [hId, aId].map(function (cid, side) {
    var c = S.clubs[cid], xi = G.lineup(c), user = cid === userId;
    var bench = G.available(c).filter(function (p) { return xi.indexOf(p.id) < 0; })
      .sort(function (a, b) { return G.formRating(b) - G.formRating(a); });
    var gk = bench.filter(function (p) { return p.p === 'G'; })[0];       // keep a keeper on the bench
    var bb = bench.filter(function (p) { return p !== gk; }).slice(0, gk ? 6 : 7);
    if (gk) bb.unshift(gk);
    // computer managers pick a style: go for it against weaker sides, sit back against stronger ones
    var gap = strs[side] - strs[1 - side];
    var t = { side: side, club: c, formation: c.formation || '4-4-2', on: xi.slice(), bench: bb.map(function (p) { return p.id; }),
      subsLeft: 3, played: {}, start: {}, fit0: {}, mr: {}, injured: {}, pos: {}, user: user,
      ment: user ? (c.ment || 0) : (gap > 4 ? 1 : gap < -4 ? -1 : 0),
      pass: user ? (c.pass || 'mixed') : ['mixed', 'mixed', 'short', 'long'][Math.floor(Math.random() * 4)] };
    xi.forEach(function (id) { self.enter(t, id); });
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
  enter: function (t, id) {
    var p = this.P(id);
    t.played[id] = 1; t.start[id] = this.action; t.fit0[id] = p.fit == null ? 100 : p.fit; t.mr[id] = 6.0;
  },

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
    // base positions (home side attacks to the right); attacking sides push up, defensive ones drop off
    var push = t.ment * 2, lineX = { G: 4, D: 22 + push, M: 42 + push, F: 62 + push }, counts = {}, idx = {};
    slots.forEach(function (s) { counts[s] = (counts[s] || 0) + 1; });
    t.base = slots.map(function (s) {
      idx[s] = (idx[s] || 0) + 1;
      var y = 64 * idx[s] / (counts[s] + 1), x = lineX[s];
      if (s === 'M' && counts.M >= 4 && (idx.M === 1 || idx.M === counts.M)) x += 4;    // wide men push on
      return { x: t.side ? 100 - x : x, y: y };
    });
  },
  // Fitness right now: drains as he plays (faster when attacking, and for older legs)
  fit: function (t, id) {
    var p = this.P(id), per = (p.p === 'G' ? 0.08 : p.a > 30 ? 0.22 : 0.19) * (1 + t.ment * 0.15);
    return Math.max(0, (t.fit0[id] == null ? 100 : t.fit0[id]) - per * (this.action - (t.start[id] || 0)));
  },
  // A player's working rating right now: ability in his slot, scaled by fitness, halved if injured
  rating: function (t, id) {
    var i = t.on.indexOf(id), p = this.P(id);
    var r = G.eff(p, t.slots[i] || p.p) * (0.6 + 0.4 * this.fit(t, id) / 100);
    if (t.injured[id]) r *= 0.5;
    return Math.round(r);
  },
  // Match rating out of 10, from what he has done this game
  rate: function (t, id, d) { if (id == null || t.mr[id] == null) return; t.mr[id] = Math.max(3, Math.min(10, t.mr[id] + d)); },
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
  nearestDef: function (t, id) {
    var p = this.teamOf(id).pos[id], best = null, bd = 1e9;
    if (!p) return null;
    t.on.forEach(function (d, i) { if (t.slots[i] === 'G') return; var q = t.pos[d]; if (!q) return; var dd = Math.hypot(q.x - p.x, q.y - p.y); if (dd < bd) { bd = dd; best = d; } });
    return best;
  },
  keeper: function (t) { return t.on[t.slots.indexOf('G')] || t.on[0]; },
  centrePlayer: function (t) {
    var best = null, bd = 1e9;
    t.on.forEach(function (id, i) { if (t.slots[i] === 'G') return; var b = t.base[i], d = Math.abs(b.x - 50) + Math.abs(b.y - 32) * 0.5; if (d < bd) { bd = d; best = id; } });
    return best;
  },
  // Team shape follows the ball
  place: function () {
    var b = this.ball;
    this.teams.forEach(function (t) {
      var shift = (b.x - 50) * 0.42, ours = b.team === t.side, dir = t.side ? -1 : 1;
      var deep = ours ? Math.max(0, (t.side ? 100 - b.x : b.x) - 45) / 55 : 0;     // how far up the pitch the attack is
      t.on.forEach(function (id, i) {
        var base = t.base[i], gk = t.slots[i] === 'G', sl = t.slots[i];
        var run = ours ? (sl === 'F' ? 6 + 10 * deep : sl === 'M' ? 2 + 6 * deep : 0) * (1 + 0.4 * t.ment) : 0;
        var x = base.x + (gk ? shift * 0.08 : shift) + dir * run;
        var y = base.y + (gk ? (b.y - 32) * 0.15 : (b.y - base.y) * 0.18);
        if (ours && sl === 'F' && deep > 0.4) y += (32 - y) * 0.35;                    // strikers attack the middle of the box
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
    var att = this.teams[this.ball.team], def = this.teams[1 - this.ball.team], b = this.ball, out = null, self = this;
    var sA = this.strength(att) + (att.side ? 0 : K.home), sD = this.strength(def) + (def.side ? 0 : K.home);
    var prog = this.progress(att, b.x), carrier = b.carrier;
    var from = { x: b.x, y: b.y }, m = this.minute();
    this.st[att.side].poss++;
    var paceBoost = (G.skill(this.P(carrier), 'pc') - this.P(carrier).r) / 300;
    // tactics: attacking sides shoot earlier and more often; defensive sides rarely commit men forward
    var shotTry = K.shot + att.ment * 0.04 + (att.pass === 'long' ? 0.03 : att.pass === 'short' ? -0.03 : 0);
    var inBox = prog > 0.84 && Math.abs(b.y - 32) < 20, slot = att.slots[att.on.indexOf(carrier)];
    var wantShot = inBox ? Math.random() < shotTry * 1.6 + (prog - 0.84) * 3 + paceBoost
      : prog > 0.7 && Math.random() < 0.06 + att.ment * 0.015 + (G.skill(this.P(carrier), 'sh') - 70) / 1200;
    var dribEdge = (G.skill(this.P(carrier), 'pc') + G.skill(this.P(carrier), 'at')) / 2 - this.P(carrier).r;
    var wantDribble = !wantShot && slot !== 'G' && Math.random() < 0.2 + dribEdge / 60 + (slot === 'F' ? 0.12 : slot === 'M' ? 0.05 : -0.1) + (prog > 0.55 && !inBox ? 0.1 : 0) + att.ment * 0.06;

    if (wantDribble) {
      // Run with the ball: pace and flair v the tackling of the nearest defenders
      var dir = att.side ? -1 : 1, len = 5 + Math.random() * 7 + Math.max(0, dribEdge) / 5;
      var nx = Math.max(2, Math.min(98, b.x + dir * len)), ny = b.y + (prog > 0.65 ? (32 - b.y) * 0.4 : 0) + (Math.random() - 0.5) * 8;
      ny = Math.max(3, Math.min(61, ny));
      var tk = (this.teamEdge(def, 'tk', true) - this.edge(att, carrier, 'pc') * 0.6 - this.edge(att, carrier, 'at') * 0.4) / 30;
      var pTk = Math.min(0.6, K.tk * Math.exp((sD - sA) / K.is + tk) * (prog > 0.7 ? 1.25 : 1) * (def.ment === -1 ? 1.15 : def.ment === 1 ? 0.9 : 1));
      var nearest = null, nd = 1e9;
      def.on.forEach(function (id, i) { if (def.slots[i] === 'G' || def.injured[id]) return; var q = def.pos[id], d = Math.hypot(q.x - nx, q.y - ny); if (d < nd) { nd = d; nearest = id; } });
      if (nearest != null && Math.random() < pTk) {
        this.st[def.side].tackles++;
        this.rate(att, carrier, -0.08); this.rate(def, nearest, def.slots[def.on.indexOf(nearest)] === 'D' ? 0.2 : 0.14);
        if (Math.random() < 0.25) this.say(m, this.short(nearest) + ' TACKLES ' + this.short(carrier));
        out = { kind: 'lost', from: from, to: { x: (b.x + nx) / 2, y: (b.y + ny) / 2 }, team: att.side };
        this.lastPass[att.side] = null;
        this.ball = { team: def.side, carrier: nearest, x: (b.x + nx) / 2, y: (b.y + ny) / 2 };
      } else {
        var into = !inBox && this.progress(att, nx) > 0.84 && Math.abs(ny - 32) < 20;
        this.rate(att, carrier, into ? 0.12 : 0.05);
        if (nearest != null && Math.random() < (into ? 0.6 : 0.12)) this.say(m, into ? this.short(carrier) + ' DRIBBLES INTO THE BOX!' : this.short(carrier) + ' SKIPS PAST ' + this.short(nearest));
        out = { kind: 'dribble', from: from, to: { x: nx, y: ny }, team: att.side };
        this.ball = { team: att.side, carrier: carrier, x: nx, y: ny };
      }
    } else if (wantShot) {
      // Shot: shooting v goalkeeping, and the attack v the defence
      var keeper = this.keeper(def);
      var duel = (this.edge(att, carrier, 'sh') - this.edge(def, keeper, 'gk') + 2) / 25;
      var unit = (this.teamEdge(att, 'at') - this.teamEdge(def, 'df') + 3) / 30;
      var tac = (def.ment === -1 ? -0.12 : def.ment === 1 ? 0.12 : 0) + (att.ment === -1 ? -0.15 : att.ment === 1 ? 0.05 : 0);
      var pGoal = Math.max(0.04, Math.min(0.5, K.goal * Math.exp((sA - sD) / K.gs + duel + unit + tac) * (inBox ? 1 + (prog - 0.84) * 2.5 : 0.4)));
      var goalX = att.side ? 0 : 100, gy = 32 + (Math.random() - 0.5) * 6;
      this.rate(att, carrier, 0.02); this.st[att.side].shots++;
      if (Math.random() < pGoal) {
        this.score[att.side]++; this.st[att.side].ot++;
        this.ev.push({ m: m, side: att.side ? 'a' : 'h', type: 'goal', pid: carrier });
        this.say(m, 'GOAL! ' + this.P(carrier).n + ' (' + att.club.name + ')', 'goal');
        this.rate(att, carrier, 0.9);
        var ast = this.lastPass[att.side];
        if (ast != null && ast !== carrier && att.on.indexOf(ast) >= 0) this.rate(att, ast, 0.6);
        this.rate(def, keeper, -0.5);
        def.on.forEach(function (id, i) { if (def.slots[i] === 'D') self.rate(def, id, -0.2); });
        out = { kind: 'goal', from: from, to: { x: goalX, y: gy }, team: att.side, shooter: carrier, keeper: keeper, def: this.nearestDef(def, carrier), res: 'goal' };
        this.ball = { team: def.side, carrier: this.centrePlayer(def), x: 50, y: 32 };
      } else {
        var saved = Math.random() < 0.42;
        this.say(m, saved ? 'SHOT BY ' + this.short(carrier) + '... SAVED!' : this.short(carrier) + ' SHOOTS... WIDE!');
        if (saved) { this.st[att.side].ot++; this.st[def.side].saves++; if (Math.random() < 0.4) this.st[att.side].corners++; }
        else if (Math.random() < 0.12) this.st[att.side].corners++;
        if (saved) this.rate(def, keeper, 0.35); else this.rate(att, carrier, -0.2);
        def.on.forEach(function (id, i) { if (def.slots[i] === 'D') self.rate(def, id, 0.1); });      // the back line kept it out
        out = { kind: 'shot', from: from, to: { x: goalX, y: saved ? gy : (Math.random() < 0.5 ? 26 : 38) }, team: att.side, shooter: carrier, keeper: keeper, def: this.nearestDef(def, carrier), res: saved ? 'saved' : 'wide' };
        this.ball = { team: def.side, carrier: keeper, x: def.side ? 96 : 4, y: 32 };
      }
      this.lastPass = [null, null];
    } else {
      // Pass to a team-mate. Possession = short and safe; long ball = big forward balls, riskier
      var fwdW = att.pass === 'long' ? 7 : att.pass === 'short' ? 18 : 12;
      var cands = att.on.filter(function (id) { return id !== carrier && !att.injured[id]; });
      var w = cands.map(function (id) {
        var p = att.pos[id], fwd = (att.side ? b.x - p.x : p.x - b.x), d = Math.hypot(p.x - b.x, p.y - b.y);
        if (att.slots[att.on.indexOf(id)] === 'G') return 0.05;
        var lenW = att.pass === 'short' ? (d > 28 ? 0.25 : 1) : att.pass === 'long' ? (d > 25 ? 1.6 : 0.7) : 1;
        var box = att.side ? p.x < 16 : p.x > 84;
        return Math.max(0.05, 1 + fwd / fwdW) * (d > 45 ? 0.2 : 1) * (d < 6 ? 0.3 : 1) * lenW * (box && Math.abs(p.y - 32) < 20 ? 1.6 : 1);
      });
      var to = cands[pickW(w)], tp = att.pos[to], dist = Math.hypot(tp.x - b.x, tp.y - b.y);
      // passing v tackling; quick runners get on the end of long balls
      var pk = (this.teamEdge(def, 'tk', true) - this.edge(att, carrier, 'pa') + 3.5) / 30;
      var style = att.pass === 'short' ? 0.82 : att.pass === 'long' ? 1.12 - (G.skill(this.P(to), 'pc') - this.P(to).r) / 100 : 1;
      var pInt = Math.min(0.6, K.int * style * (def.ment === -1 ? 1.08 : 1) * Math.exp((sD - sA) / K.is + pk) * (0.7 + dist / 40));
      if (Math.random() < pInt) {
        // Intercepted: nearest defender to the middle of the pass wins it
        var mx = (b.x + tp.x) / 2, my = (b.y + tp.y) / 2, best = null, bd = 1e9;
        def.on.forEach(function (id) { var p = def.pos[id], d = Math.hypot(p.x - mx, p.y - my); if (d < bd && !def.injured[id]) { bd = d; best = id; } });
        this.st[att.side].passes++; this.st[def.side].tackles++;
        out = { kind: 'lost', from: from, to: { x: mx, y: my }, team: att.side };
        if (Math.random() < 0.15) this.say(m, this.short(best) + ' WINS THE BALL');
        this.rate(att, carrier, -0.12); this.rate(def, best, def.slots[def.on.indexOf(best)] === 'D' ? 0.2 : 0.14);
        this.lastPass[att.side] = null;
        this.ball = { team: def.side, carrier: best, x: mx, y: my };
      } else {
        this.st[att.side].passes++; this.st[att.side].ok++;
        out = { kind: 'pass', from: from, to: { x: tp.x, y: tp.y }, team: att.side };
        this.rate(att, carrier, dist > 25 ? 0.06 : 0.03);
        this.lastPass[att.side] = carrier;
        this.ball = { team: att.side, carrier: to, x: tp.x + (att.side ? -2 : 2), y: tp.y };
      }
    }
    this.place();
    this.injuries(m);
    this.action++;
    if (this.action === this.total / 2) this.say(45, 'HALF TIME ' + this.score[0] + '-' + this.score[1], 'c');
    this.teams.forEach(function (t) { if (!t.user) this.aiSubs(t); }, this);
    if (this.action >= this.total) { this.done = true; this.finishRatings(); this.say(90, 'FULL TIME ' + this.score[0] + '-' + this.score[1], 'c'); }
    return out;
  },
  finishRatings: function () {
    var self = this;
    this.teams.forEach(function (t, i) {
      var won = self.score[i] > self.score[1 - i], lost = self.score[i] < self.score[1 - i];
      Object.keys(t.mr).forEach(function (id) { self.rate(t, +id, won ? 0.3 : lost ? -0.3 : 0); });
      if (self.score[1 - i] === 0) self.rate(t, self.keeper(t), 0.5);     // clean sheet
    });
  },
  injuries: function (m) {
    var self = this;
    this.teams.forEach(function (t) {
      t.on.forEach(function (id) {
        // tired legs get injured more easily
        var risk = 0.02 / self.total * (self.fit(t, id) < 50 ? 2 : 1);
        if (t.injured[id] || Math.random() > risk) return;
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
    var due = a === 95 || a === 115 || a === 130;
    if (!inj && !due) return;
    var outId = inj != null ? inj : t.on.filter(function (id, i) { return t.slots[i] !== 'G'; })
      .sort(function (x, y) { return self.rating(t, x) - self.rating(t, y); })[0];
    var slot = t.slots[t.on.indexOf(outId)];
    var inId = t.bench.filter(function (id) { return self.P(id).p === slot; })[0];
    if (inId == null) inId = t.bench.filter(function (id) { return self.P(id).p !== 'G'; })[0];
    if (inId == null) return;
    var fresh = G.eff(this.P(inId), slot) * (0.6 + 0.4 * (this.P(inId).fit == null ? 100 : this.P(inId).fit) / 100);
    if (!inj && fresh <= this.rating(t, outId)) return;
    this.sub(t, outId, inId);
  },
  sub: function (t, outId, inId) {
    if (!t.subsLeft) return false;
    var i = t.on.indexOf(outId), j = t.bench.indexOf(inId);
    if (i < 0 || j < 0) return false;
    t.end = t.end || {}; t.end[outId] = this.fit(t, outId);        // remember how tired he was when he came off
    t.on[i] = inId; t.bench.splice(j, 1); t.subsLeft--;
    this.enter(t, inId);
    var p = t.pos[outId]; t.pos[inId] = { x: p.x, y: p.y };
    if (this.ball.carrier === outId) this.ball.carrier = inId;
    this.say(this.minute(), 'SUB (' + t.club.name + '): ' + this.short(inId) + ' ON, ' + this.short(outId) + ' OFF', 'c');
    return true;
  },
  setFormation: function (t, f) {
    t.formation = f; this.assign(t); this.place();
    this.say(this.minute(), t.club.name + ' SWITCH TO ' + f, 'c');
  },
  setTactics: function (t, ment, pass) {
    if (ment != null) t.ment = ment;
    if (pass) t.pass = pass;
    this.assign(t, true); this.place();
    this.say(this.minute(), t.club.name + ': ' + MENTALITY[t.ment] + ', ' + PASSING[t.pass], 'c');
  },
  stats: function () {
    var st = this.st, tp = (st[0].poss + st[1].poss) || 1;
    return st.map(function (x) {
      return { possPct: Math.round(100 * x.poss / tp), shots: x.shots, ot: x.ot, passes: x.passes, passPct: x.passes ? Math.round(100 * x.ok / x.passes) : 0, tackles: x.tackles, saves: x.saves, corners: x.corners };
    });
  },
  // Finish: everything the season needs (same shape as G.simulate), plus fitness and match ratings
  result: function () {
    var self = this, h = this.teams[0], a = this.teams[1], fit = {}, mr = {}, best = null;
    this.teams.forEach(function (t) {
      Object.keys(t.played).forEach(function (k) {
        var id = +k, f = t.on.indexOf(id) >= 0 ? self.fit(t, id) : (t.end && t.end[id] != null ? t.end[id] : self.fit(t, id));
        fit[id] = Math.round(f); mr[id] = Math.round(t.mr[id] * 10) / 10;
        if (!best || mr[id] > best.r) best = { id: id, r: mr[id] };
      });
    });
    return { h: h.club.id, a: a.club.id, hg: this.score[0], ag: this.score[1], ev: this.ev, live: true, fit: fit, mr: mr, mom: best, stats: this.stats(),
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
