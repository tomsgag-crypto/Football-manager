// Live match engine. The match is a run of ACTIONS (passes, shots, tackles). Goals come from the shots,
// so subs, fitness, tactics and injuries change what happens. The screen animates one action every 0.75s
// (160 actions = 2 minutes); "skip" just runs the remaining actions instantly.
var K = { goal: 0.077, gs: 42, int: 0.17, is: 60, shot: 0.3, home: 1.5, tk: 0.3, foul: 0.36, boxFoul: 0.035, yel: 0.17, red: 0.002 };   // match tuning
var MENTALITY = { '-1': 'DEFEND', '0': 'BALANCED', '1': 'ATTACK' };
var PBP = {
  short: ['#A FINDS #B', '#A PLAYS IT SHORT TO #B', 'NEAT PASS FROM #A TO #B', '#A AND #B EXCHANGE PASSES', '#A KNOCKS IT INTO #B\'S FEET', 'ONE-TWO BETWEEN #A AND #B', '#A KEEPS IT SIMPLE, #B TAKES IT', 'CRISP PASS FROM #A'],
  back: ['#A TURNS AND PLAYS IT BACK TO #B', '#A RECYCLES POSSESSION TO #B', 'PATIENT FROM #A, BACK TO #B', '#A LOOKS UP... BACK TO #B'],
  long: ['#A HITS IT LONG FOR #B', 'BIG DIAGONAL FROM #A TO #B', '#A LAUNCHES IT FORWARD, #B CHASES', 'RAKING PASS FROM #A FINDS #B', '#A PINGS IT UP TO #B'],
  switch: ['#A SWITCHES THE PLAY TO #B', 'LOVELY CROSSFIELD BALL FROM #A', '#A SPREADS IT WIDE TO #B', '#A CHANGES THE ANGLE, OUT TO #B'],
  through: ['#A SLIDES #B THROUGH!', 'DEFENCE-SPLITTING PASS FROM #A!', '#A THREADS IT THROUGH FOR #B', '#B RUNS ONTO #A\'S THROUGH BALL', '#A PLAYS #B IN BEHIND!'],
  cross: ['#A WHIPS A CROSS IN...', '#A CURLS IT INTO THE BOX...', '#A GETS TO THE BYLINE AND CROSSES', 'DANGEROUS BALL IN FROM #A...', '#A LOFTS IT TOWARDS #B AT THE BACK POST'],
  keeper: ['#A ROLLS IT OUT TO #B', '#A STARTS THE MOVE FROM THE BACK', '#A KICKS IT DOWNFIELD TOWARDS #B'],
  dribble: ['#A RUNS AT THE DEFENCE', '#A DRIVES FORWARD', '#A GLIDES PAST #B', '#A NUTMEGS #B!', '#A JINKS INSIDE #B', '#A SHOWS A BURST OF PACE', '#A TAKES ON #B... AND BEATS HIM', '#A CARRIES IT INTO SPACE', 'STEP-OVER FROM #A, PAST #B', '#A DROPS A SHOULDER AND GOES'],
  box: ['#A DANCES INTO THE BOX!', '#A CUTS INTO THE AREA!', '#A BURSTS INTO THE BOX PAST #B!'],
  slide: ['GREAT SLIDING TACKLE BY #A ON #B', '#A GOES TO GROUND AND WINS IT', 'SUPERB TIMING FROM #A TO DISPOSSESS #B', '#A SLIDES IN, CLEAN AS A WHISTLE'],
  stand: ['#A STANDS HIS GROUND AND TAKES IT OFF #B', '#A NICKS IT OFF #B\'S TOE', '#A DISPOSSESSES #B', '#A SHOULDERS #B OFF THE BALL', '#B RUNS INTO #A AND LOSES IT'],
  intercept: ['#A READS IT AND INTERCEPTS', '#A CUTS OUT THE PASS', 'POOR BALL - #A INTERCEPTS', '#A STEPS IN FRONT AND STEALS IT', '#A GETS A FOOT IN TO BLOCK THE PASS'],
  header: ['#A HEADS IT AWAY', '#A RISES HIGHEST TO CLEAR', 'BIG HEADER FROM #A UNDER PRESSURE']
};
var PASSING = { short: 'POSSESSION', mixed: 'MIXED', long: 'LONG BALL', counter: 'COUNTER' };
var PRESSING = { low: 'LOW BLOCK', mid: 'MID BLOCK', high: 'HIGH PRESS' };

var ETA = 27;                    // actions in each 15-minute half of extra time
function LiveMatch(hId, aId, userId) {
  var S = G.S, self = this;
  this.total = 160;
  this.action = 0;
  this.done = false;
  this.need = null; this.et = null; this.pens = false;       // cup ties: extra time, then penalties
  this.score = [0, 0];
  this.ev = [];
  this.log = [];
  this.userId = userId;
  this.lastPass = [null, null]; this.ps = {};
  this.st = [0, 1].map(function () { return { poss: 0, shots: 0, ot: 0, passes: 0, ok: 0, tackles: 0, saves: 0, corners: 0, fouls: 0, yel: 0, red: 0, pens: 0, wood: 0 }; });
  this.setPiece = null; this.lastAct = null;
  var strs = [hId, aId].map(function (cid) { return G.strength(S.clubs[cid]); });
  this.teams = [hId, aId].map(function (cid, side) {
    var c = S.clubs[cid], xi = G.lineup(c), user = cid === userId;
    var bb = G.benchFor(c, xi).map(function (id) { return G.S.players[id]; });
    // computer managers pick a style: go for it against weaker sides, sit back against stronger ones
    var gap = strs[side] - strs[1 - side];
    var t = { side: side, club: c, formation: c.formation || '4-4-2', on: xi.slice(), bench: bb.map(function (p) { return p.id; }),
      subsLeft: 5, played: {}, start: {}, fit0: {}, mr: {}, injured: {}, pos: {}, user: user, yel: {}, reds: 0, sentOff: {},
      ment: c.ment || 0, pass: c.pass || 'mixed', press: c.press || 'mid' };
    if (!user) { var pl = G.aiPlan(c, G.S.clubs[side ? hId : aId], side === 0); t.ment = pl.ment; t.pass = pl.pass; t.press = pl.press; }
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
  // The clock: 80 actions a half, plus stoppage time ("45+2", "90+4") added at the end of each half
  minute: function () {
    var a = this.action, PER = 160 / 90;
    if (this.et && a >= this.et.start) return Math.min(120, 91 + Math.floor((a - this.et.start) / (ETA / 15)));
    if (a < 80) return Math.floor(a / PER) + 1;
    if (this.htAt == null || a < this.htAt) return '45+' + (Math.floor((a - 80) / PER) + 1);
    var b = a - this.htAt;
    if (b < 80) return Math.min(90, 45 + Math.floor(b / PER) + 1);
    return '90+' + (Math.floor((b - 80) / PER) + 1);
  },
  // is the tie still level (counting the first leg, if there was one)?
  level: function () {
    var n = this.need; if (!n) return false;
    var a = this.score[0], b = this.score[1];
    if (n.first) { a += n.first.ag; b += n.first.hg; }
    return a === b;
  },
  kickOff: function (team) { this.ball = { team: team, carrier: this.centrePlayer(this.teams[team]), x: 50, y: 32 }; this.setPiece = null; this.lastAct = null; this.place(); },
  // how much time the fourth official adds: more for goals, subs, cards and injuries in that half
  addTime: function (half) {
    var self = this, from = half === 1 ? 0 : 46;
    var stops = this.ev.filter(function (e) { var mm = typeof e.m === 'number' ? e.m : parseInt(e.m, 10); return half === 1 ? mm <= 45 && String(e.m).indexOf('90') !== 0 : mm >= from; }).length + (half === 2 ? (10 - this.teams[0].subsLeft - this.teams[1].subsLeft) : 0);
    var mins = half === 1 ? 1 + Math.floor(Math.random() * 2) + Math.min(2, Math.floor(stops / 3)) : 2 + Math.floor(Math.random() * 3) + Math.min(3, Math.floor(stops / 3));
    return Math.min(half === 1 ? 4 : 6, mins);
  },
  enter: function (t, id) {
    var p = this.P(id);
    G.restBeforeMatch(p);
    t.played[id] = 1; t.start[id] = this.action; t.fit0[id] = p.fit == null ? 100 : p.fit; t.mr[id] = 6.0;
  },

  // Put the players on the pitch into formation slots (GK, defenders, midfielders, forwards)
  assign: function (t, keepOrder) {
    var self = this, left = t.on.slice(), sr = this.slotsFor(t), slots = sr.slots, roles = sr.roles, out = [];
    if (keepOrder) { out = t.on.slice(); left = []; }       // the manager's own arrangement
    else {
      // best fit for each role (if a man down, the formation has fewer slots)
      out = G.arrange(left, t.formation).slice(0, slots.length);
      var arrSlots = G.slotList(t.formation);
      if (t.reds) { out = []; var pool = left.slice(); slots.forEach(function (s, i) { var b = pool.slice().sort(function (x, y) { return G.eff(self.P(y), s, roles[i]) - G.eff(self.P(x), s, roles[i]); })[0]; if (b != null) { out[i] = b; pool.splice(pool.indexOf(b), 1); } }); }
      left = left.filter(function (id) { return out.indexOf(id) < 0; });
    }
    slots.forEach(function (s, i) { if (out[i] == null) out[i] = left.shift(); });
    t.on = out.filter(function (id) { return id != null; }); t.slots = slots.slice(0, t.on.length); t.roles = roles.slice(0, t.on.length);
    // base positions (home side attacks to the right); attacking sides push up, defensive ones drop off
    var push = t.ment * 2, lineX = { G: 4, D: 22 + push, M: 42 + push, F: 62 + push };
    var ROLE_DX = { DM: -6, AM: 8, LM: 4, RM: 4, LW: -2, RW: -2, LB: 2, RB: 2 };
    var centre = {}, cidx = {};
    roles.forEach(function (r, i) { if ('LR'.indexOf(r[0]) < 0 && r !== 'GK') centre[slots[i]] = (centre[slots[i]] || 0) + 1; });
    t.base = t.slots.map(function (s, i) {
      var r = t.roles[i], x = lineX[s] + (ROLE_DX[r] || 0), y;
      if (r === 'GK') y = 32;
      else if (r[0] === 'L' && r !== 'LB' || r === 'LB') y = s === 'D' ? 8 : 6;
      else if (r[0] === 'R') y = s === 'D' ? 56 : 58;
      else { cidx[s] = (cidx[s] || 0) + 1; var n = centre[s], lo = n > 2 ? 14 : 20, hi = 64 - lo; y = n === 1 ? 32 : lo + (hi - lo) * (cidx[s] - 1) / (n - 1); }
      return { x: t.side ? 100 - x : x, y: t.side ? 64 - y : y };
    });
  },
  // Formation slots and roles, minus one for each player sent off (lose a forward first, then a midfielder)
  slotsFor: function (t) {
    // after a red card the team keeps its shape minus that player's spot (until the manager picks a new formation)
    if (t.shape && t.shape.formation === t.formation && t.shape.slots.length === t.on.length) return { slots: t.shape.slots.slice(), roles: t.shape.roles.slice() };
    var s = G.slotList(t.formation).slice(), r = G.roleList(t.formation);
    for (var k = 0; k < t.reds; k++) {
      var cnt = function (x) { return s.filter(function (y) { return y === x; }).length; };
      var g = cnt('F') > 1 ? 'F' : cnt('M') > 2 ? 'M' : cnt('F') ? 'F' : 'M', i = s.lastIndexOf(g);
      s.splice(i, 1); r.splice(i, 1);
    }
    return { slots: s, roles: r };
  },
  // Fitness right now: drains as he plays (faster when attacking, and for older legs)
  fit: function (t, id) {
    var p = this.P(id), per = (p.p === 'G' ? 0.05 : p.a > 30 ? 0.15 : 0.13) * (1 + t.ment * 0.15) * (t.press === 'high' ? 1.12 : t.press === 'low' ? 0.9 : 1);
    return Math.max(0, (t.fit0[id] == null ? 100 : t.fit0[id]) - per * (this.action - (t.start[id] || 0)));
  },
  // A player's working rating right now: ability in his slot, scaled by fitness, halved if injured
  rating: function (t, id) {
    var i = t.on.indexOf(id), p = this.P(id);
    var r = G.eff(p, t.slots[i] || p.p, t.roles && t.roles[i]) * (0.6 + 0.4 * this.fit(t, id) / 100);
    if (t.injured[id]) r *= 0.5;
    return Math.round(r);
  },
  // Match rating out of 10, from what he has done this game
  bump: function (id, k) { if (id == null) return; var o = this.ps[id] || (this.ps[id] = {}); o[k] = (o[k] || 0) + 1; },
  rate: function (t, id, d) { if (id == null || t.mr[id] == null) return; t.mr[id] = Math.max(3, Math.min(10, t.mr[id] + d)); },
  sk: function (t, id, k) {
    var i0 = t.on.indexOf(id), p = this.P(id), base = G.eff(p, t.slots[i0] || p.p, t.roles && t.roles[i0]);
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
    var b = this.ball, a = this.action, self = this;
    this.teams.forEach(function (t) {
      var shift = (b.x - 50) * 0.42, ours = b.team === t.side, dir = t.side ? -1 : 1;
      var deep = ours ? Math.max(0, (t.side ? 100 - b.x : b.x) - 45) / 55 : 0;     // how far up the pitch the attack is
      var back = !ours ? Math.max(0, (t.side ? b.x : 100 - b.x) - 50) / 50 : 0;   // how close the other lot are to our goal
      // one midfielder at a time makes a late run into the box
      if (ours && (t.runFor !== b.team + ':' + Math.floor(a / 6))) {
        t.runFor = b.team + ':' + Math.floor(a / 6);
        var mids = t.on.filter(function (id, i) { return t.slots[i] === 'M' && id !== b.carrier && !(t.roles && t.roles[i] === 'DM' && Math.random() < 0.7); });
        t.runner = mids.length ? mids[Math.floor(Math.random() * mids.length)] : null;
      }
      t.on.forEach(function (id, i) {
        var base = t.base[i], gk = t.slots[i] === 'G', sl = t.slots[i], ro = t.roles ? t.roles[i] : sl;
        var run = 0;
        if (ours) {
          run = sl === 'F' ? 6 + 12 * deep : sl === 'M' ? 2 + (ro === 'AM' ? 12 : ro === 'DM' ? 2 : 8) * deep : (ro === 'LB' || ro === 'RB') ? 10 * deep : 0;
          if (id === t.runner && deep > 0.3) run += 14 * deep;                                // the late run
          run *= 1 + 0.4 * t.ment;
          if (t.counterLeft > 0 && (sl === 'F' || sl === 'M')) run += 8;                       // break forward on the counter
        } else if (!gk) {
          run = -(sl === 'F' ? 2 : sl === 'M' ? 6 : 3) * back;                              // get back and defend
          if (t.press === 'low') run -= sl === 'F' ? 6 : sl === 'M' ? 9 : 6;                 // everyone behind the ball
          if (t.press === 'high') { var theirHalf = (t.side ? b.x < 50 : b.x > 50); if (theirHalf) run += sl === 'F' ? 10 : sl === 'M' ? 8 : 5; }
        }
        var x = base.x + (gk ? shift * 0.08 : shift) + dir * run;
        var y = base.y + (gk ? (b.y - 32) * 0.15 : (b.y - base.y) * 0.18);
        if (ours && (sl === 'F' || id === t.runner) && deep > 0.4) y += (32 - y) * 0.4;     // attack the middle of the box
        if (!ours && !gk) y += (b.y - y) * 0.12 * back;                                      // squeeze towards the ball
        // never quite still: everyone drifts and jockeys a little
        if (!gk) { x += Math.sin(a * 0.45 + id * 1.7) * 2.2; y += Math.cos(a * 0.37 + id * 2.3) * 2.8; }
        t.pos[id] = { x: Math.max(1.5, Math.min(98.5, x)), y: Math.max(2, Math.min(62, y)) };
      });
    });
    var cp = this.teamOf(b.carrier).pos[b.carrier];
    if (cp) { cp.x = b.x; cp.y = b.y; }
  },
  teamOf: function (id) { return this.teams[0].on.indexOf(id) >= 0 ? this.teams[0] : this.teams[1]; },
  progress: function (t, x) { return t.side ? (100 - x) / 100 : x / 100; },
  say: function (m, t, cls) { this.log.unshift({ m: m, t: t, cls: cls || '' }); if (this.log.length > 120) this.log.length = 100; },
  // running commentary on the ordinary play (passes, dribbles, tackles) - words only, never changes the result
  pbp: function (m, kind, a, b, chance) {
    if (Math.random() > (chance == null ? 0.75 : chance)) return;
    var A = a != null ? this.short(a) : '', B = b != null ? this.short(b) : '';
    var L = PBP[kind]; if (!L) return;
    var t = L[Math.floor(Math.random() * L.length)].replace('#A', A).replace('#B', B);
    this.say(m, t, 'pbp');
  },
  short: function (id) { var n = this.P(id).n.split(' '); return n.slice(1).join(' ') || n[0]; },

  // ---- one action ----
  step: function () {
    if (this.done) return null;
    var att = this.teams[this.ball.team], def = this.teams[1 - this.ball.team], b = this.ball, out = null, self = this;
    var sA = this.strength(att) + (att.side ? 0 : K.home), sD = this.strength(def) + (def.side ? 0 : K.home);
    var prog = this.progress(att, b.x), carrier = b.carrier;
    var from = { x: b.x, y: b.y }, m = this.minute();
    this.st[att.side].poss++;
    if (this.lastTeam !== att.side) { this.lastTeam = att.side; att.counterLeft = att.pass === 'counter' ? 3 : 0; }
    var counter = att.counterLeft > 0; if (counter) att.counterLeft--;
    var paceBoost = (G.skill(this.P(carrier), 'pc') - this.P(carrier).r) / 300;
    // tactics: attacking sides shoot earlier and more often; defensive sides rarely commit men forward
    var shotTry = K.shot + att.ment * 0.04 + (att.pass === 'long' ? 0.03 : att.pass === 'short' ? -0.03 : 0);
    var inBox = prog > 0.84 && Math.abs(b.y - 32) < 20, slot = att.slots[att.on.indexOf(carrier)];
    var wantShot = inBox ? Math.random() < (shotTry * 1.6 + (prog - 0.84) * 3 + paceBoost) * (def.press === 'low' ? 0.8 : 1)
      : prog > 0.7 && Math.random() < 0.06 + att.ment * 0.015 + (G.skill(this.P(carrier), 'sh') - 70) / 1200;
    var dribEdge = (G.skill(this.P(carrier), 'pc') + G.skill(this.P(carrier), 'at')) / 2 - this.P(carrier).r;
    var wantDribble = !wantShot && slot !== 'G' && Math.random() < 0.2 + dribEdge / 60 + (slot === 'F' ? 0.12 : slot === 'M' ? 0.05 : -0.1) + (prog > 0.55 && !inBox ? 0.1 : 0) + att.ment * 0.06 + (counter ? 0.05 : 0);
    // pressing: how hard the other side closes us down here
    var press = def.press === 'high' ? (prog < 0.5 ? 1.5 : 1.05) : def.press === 'low' ? (prog < 0.6 ? 0.65 : 1.12) : 1;

    var la = this.lastAct; this.lastAct = null;
    // a cross just arrived in the box: get a shot away first time
    var cross = la && la.kind === 'pass' && la.to === carrier && la.cross && inBox;
    if (cross && Math.random() < 0.7) { wantShot = true; wantDribble = false; }

    if (this.setPiece && this.setPiece.team === att.side) {
      out = this.doSetPiece(att, def, from, m);
    } else if (wantDribble) {
      // Run with the ball: pace and flair v the tackling of the nearest defenders
      var dir = att.side ? -1 : 1, len = (5 + Math.random() * 7 + Math.max(0, dribEdge) / 5) * (counter ? 1.3 : 1);
      var nx = Math.max(2, Math.min(98, b.x + dir * len)), ny = b.y + (prog > 0.65 ? (32 - b.y) * 0.4 : 0) + (Math.random() - 0.5) * 8;
      ny = Math.max(3, Math.min(61, ny));
      var tk = (this.teamEdge(def, 'tk', true) - this.edge(att, carrier, 'pc') * 0.6 - this.edge(att, carrier, 'at') * 0.4) / 30;
      var pTk = Math.min(0.6, K.tk * Math.exp((sD - sA) / K.is + tk) * (prog > 0.7 ? 1.25 : 1) * (def.ment === -1 ? 1.15 : def.ment === 1 ? 0.9 : 1) * press * (counter ? 0.8 : 1));
      var nearest = null, nd = 1e9;
      def.on.forEach(function (id, i) { if (def.slots[i] === 'G' || def.injured[id]) return; var q = def.pos[id], d = Math.hypot(q.x - nx, q.y - ny); if (d < nd) { nd = d; nearest = id; } });
      var boxAt = this.progress(att, nx) > 0.84 && Math.abs(ny - 32) < 20;
      var pFoul = K.foul * (def.ment === -1 ? 1.2 : 1) * (boxAt ? K.boxFoul : prog > 0.6 ? 1.3 : 1) * (def.press === 'high' ? 1.2 : 1);
      if (nearest != null && Math.random() < pFoul) {
        out = this.foul(att, def, carrier, nearest, (b.x + nx) / 2 + dir * len * 0.3, ny, m, from);
      } else if (nearest != null && Math.random() < pTk) {
        this.st[def.side].tackles++;
        this.rate(att, carrier, -0.08); this.rate(def, nearest, def.slots[def.on.indexOf(nearest)] === 'D' ? 0.2 : 0.14);
        var tkStyle = Math.random() < (def.slots[def.on.indexOf(nearest)] === 'D' ? 0.45 : 0.25) ? 'slide' : 'stand';
        this.pbp(m, tkStyle, nearest, carrier, 0.85);
        out = { kind: 'lost', from: from, to: { x: (b.x + nx) / 2, y: (b.y + ny) / 2 }, team: att.side, who: carrier, by: nearest, tackle: tkStyle };
        this.lastPass[att.side] = null;
        this.ball = { team: def.side, carrier: nearest, x: (b.x + nx) / 2, y: (b.y + ny) / 2 };
      } else {
        var into = !inBox && boxAt;
        this.rate(att, carrier, into ? 0.12 : 0.05);
        this.pbp(m, into ? 'box' : 'dribble', carrier, nearest, into ? 0.9 : 0.6);
        out = { kind: 'dribble', from: from, to: { x: nx, y: ny }, team: att.side, who: carrier, beat: nearest };
        this.lastAct = { kind: 'dribble', to: carrier };
        this.ball = { team: att.side, carrier: carrier, x: nx, y: ny };
      }
    } else if (wantShot) {
      var type = !inBox ? 'long' : cross ? this.airType(att, carrier) : prog > 0.95 && Math.random() < 0.3 ? 'tapin' : 'box';
      // the ball often gets laid off to a midfielder arriving late, or a defender up for a set piece
      var shooter = this.pickShooter(att, carrier, type), lay = shooter !== carrier ? carrier : null, layFrom = null;
      if (lay != null) {
        // the ball is squared to the runner, who arrives in the box (or on the edge for a long shot)
        var sp = att.pos[shooter], dirx = att.side ? -1 : 1;
        var tx = type === 'long' ? (att.side ? 28 : 72) + (Math.random() - 0.5) * 6 : (att.side ? 10 : 90) - dirx * Math.random() * 6;
        var ty = 32 + (Math.random() - 0.5) * (type === 'long' ? 24 : 18);
        sp.x = tx; sp.y = ty; layFrom = { x: b.x, y: b.y };
        this.ball.x = tx; this.ball.y = ty; this.ball.carrier = shooter;
        from = { x: tx, y: ty };
        this.say(m, this.short(carrier) + (type === 'long' ? ' LAYS IT BACK TO ' : ' SQUARES IT TO ') + this.short(shooter) + '...');
      }
      out = this.shoot(att, def, shooter, type, from, m, { crosser: cross ? la.from : lay, prog: prog, sA: sA, sD: sD, counter: counter });
      if (layFrom) out.layFrom = layFrom;
    } else {
      // Pass to a team-mate. Possession = short and safe; long ball = big forward balls, riskier
      var fwdW = counter ? 9 : att.pass === 'long' ? 7 : att.pass === 'short' ? 18 : att.pass === 'counter' ? 14 : 12;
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
      // a high press is caught out by balls over the top; counters run into space when the other lot have pushed up
      var over = def.press === 'high' && dist > 25 ? 0.8 : 1, space = counter ? (def.ment === 1 || def.press === 'high' ? 0.85 : 0.97) : 1;
      var pInt = Math.min(0.6, K.int * style * (def.ment === -1 ? 1.08 : 1) * Math.exp((sD - sA) / K.is + pk) * (0.7 + dist / 40) * press * over * space);
      if (Math.random() < pInt) {
        // Intercepted: nearest defender to the middle of the pass wins it
        var mx = (b.x + tp.x) / 2, my = (b.y + tp.y) / 2, best = null, bd = 1e9;
        def.on.forEach(function (id) { var p = def.pos[id], d = Math.hypot(p.x - mx, p.y - my); if (d < bd && !def.injured[id]) { bd = d; best = id; } });
        this.st[att.side].passes++; this.bump(carrier, 'pa');
        var crossIn = this.progress(att, tp.x) > 0.84 && Math.abs(b.y - 32) > 18;
        if (Math.random() < K.foul * 0.5) {
          out = this.foul(att, def, to, best, mx, my, m, from);
        } else if (crossIn && Math.random() < 0.6) {
          this.st[att.side].corners++;
          this.say(m, this.short(best) + ' HEADS IT BEHIND. CORNER.');
          this.setPiece = { kind: 'corner', team: att.side };
          out = { kind: 'lost', from: from, to: { x: tp.x, y: tp.y }, team: att.side, who: carrier, by: best, tackle: 'header', pass: 'cross' };
          this.ball = { team: att.side, carrier: carrier, x: att.side ? 1 : 99, y: b.y < 32 ? 1 : 63 };
        } else {
          this.st[def.side].tackles++;
          var high = dist > 25 && Math.random() < 0.6;
          out = { kind: 'lost', from: from, to: { x: mx, y: my }, team: att.side, who: carrier, by: best, tackle: high ? 'header' : 'intercept', pass: dist > 25 ? 'long' : 'short' };
          this.pbp(m, high ? 'header' : 'intercept', best, carrier, 0.6);
          this.rate(att, carrier, -0.12); this.rate(def, best, def.slots[def.on.indexOf(best)] === 'D' ? 0.2 : 0.14);
          this.lastPass[att.side] = null;
          this.ball = { team: def.side, carrier: best, x: mx, y: my };
        }
      } else {
        this.st[att.side].passes++; this.st[att.side].ok++; this.bump(carrier, 'pa'); this.bump(carrier, 'pk');
        var wide = Math.abs(b.y - 32) > 18, tbox = this.progress(att, tp.x) > 0.84 && Math.abs(tp.y - 32) < 20;
        this.rate(att, carrier, dist > 25 ? 0.06 : 0.03);
        this.lastPass[att.side] = carrier;
        this.lastAct = { kind: 'pass', from: carrier, to: to, cross: tbox && (wide || dist > 25) };
        // what sort of pass it was, for the commentary and the animation
        var fwdBy = att.side ? b.x - tp.x : tp.x - b.x, ptype = this.lastAct.cross ? 'cross'
          : att.slots[att.on.indexOf(carrier)] === 'G' ? 'keeper'
          : Math.abs(tp.y - b.y) > 26 && dist > 28 ? 'switch'
          : fwdBy > 14 && this.progress(att, tp.x) > 0.68 && att.slots[att.on.indexOf(to)] !== 'D' ? 'through'
          : dist > 26 ? 'long' : fwdBy < -4 ? 'back' : 'short';
        out = { kind: 'pass', from: from, to: { x: tp.x, y: tp.y }, team: att.side, who: carrier, rec: to, pass: ptype };
        this.pbp(m, ptype, carrier, to, ptype === 'short' || ptype === 'back' ? 0.45 : 0.85);
        this.ball = { team: att.side, carrier: to, x: tp.x + (att.side ? -2 : 2), y: tp.y };
      }
    }
    this.place();
    this.injuries(m);
    this.action++;
    if (this.action === 80 && this.htAt == null) {
      this.add1 = this.addTime(1); this.htAt = 80 + Math.round(this.add1 * 160 / 90); this.total += this.htAt - 80;
      this.say('45', 'THE FOURTH OFFICIAL SHOWS ' + this.add1 + ' MINUTE' + (this.add1 > 1 ? 'S' : '') + ' OF ADDED TIME', 'c');
    }
    if (this.action === this.htAt) {
      this.half = 2; this.say('45+' + this.add1, 'HALF TIME ' + this.score[0] + '-' + this.score[1], 'c');
      // teams change ends and the side that didn't kick off the first half kicks off the second
      this.ball = { team: 1, carrier: this.centrePlayer(this.teams[1]), x: 50, y: 32 }; this.setPiece = null; this.lastAct = null; this.place();
    }
    if (this.htAt != null && this.action === this.htAt + 80 && this.add2 == null) {
      this.add2 = this.addTime(2); this.total += Math.round(this.add2 * 160 / 90);
      this.say('90', 'THE FOURTH OFFICIAL SHOWS ' + this.add2 + ' MINUTES OF ADDED TIME', 'c');
    }
    this.teams.forEach(function (t) { if (!t.user) this.aiSubs(t); }, this);
    if (this.et && this.action === this.et.start + ETA) {
      this.half = 2; this.say(105, 'END OF THE FIRST HALF OF EXTRA TIME ' + this.score[0] + '-' + this.score[1], 'c'); this.kickOff(1);
    }
    var over = this.add2 != null && this.action >= this.total;
    if (over && this.need && !this.et && this.level()) {
      // level after 90 minutes: extra time (30 minutes, a sixth substitute each)
      this.say('90+' + this.add2, 'FULL TIME ' + this.score[0] + '-' + this.score[1] + ' · EXTRA TIME!', 'c');
      this.et = { start: this.action }; this.total = this.action + 2 * ETA; this.half = 1;
      this.teams.forEach(function (t) { t.subsLeft++; });
      this.kickOff(0);
    } else if (over) {
      this.done = true; this.finishRatings();
      if (this.et) { this.pens = this.level(); this.say(120, 'FULL TIME AFTER EXTRA TIME ' + this.score[0] + '-' + this.score[1] + (this.pens ? ' · PENALTIES!' : ''), 'c'); }
      else this.say('90+' + this.add2, 'FULL TIME ' + this.score[0] + '-' + this.score[1], 'c');
    }
    return out;
  },
  pickShooter: function (att, carrier, type) {
    var self = this, keep = type === 'long' ? 0.25 : type === 'tapin' ? 0.4 : type === 'header' ? 0.3 : 0.22;
    if (Math.random() < keep) return carrier;
    if (att.runner != null && att.on.indexOf(att.runner) >= 0 && att.runner !== carrier && Math.random() < 0.65) return att.runner;
    var RW = type === 'long' ? { AM: 2, CM: 1.6, LM: 1.1, RM: 1.1, DM: 0.8, LW: 0.9, RW: 0.9, ST: 0.5, LB: 0.25, RB: 0.25, CB: 0.15 }
      : type === 'header' ? { ST: 1, LW: 0.5, RW: 0.5, AM: 0.7, CM: 0.6, LM: 0.4, RM: 0.4, DM: 0.4, CB: 1.4, LB: 0.3, RB: 0.3 }
      : { ST: 1, LW: 0.8, RW: 0.8, AM: 1.7, CM: 1.3, LM: 1.0, RM: 1.0, DM: 0.35, LB: 0.2, RB: 0.2, CB: 0.1 };
    var ids = att.on.filter(function (id, i) { return id !== carrier && att.slots[i] !== 'G' && !att.injured[id]; });
    if (!ids.length) return carrier;
    var w = ids.map(function (id) { var i = att.on.indexOf(id), ro = att.roles ? att.roles[i] : null, p = self.P(id);
      return (RW[ro] || ({ F: 1, M: 1, D: 0.2 })[att.slots[i]]) * Math.max(0.3, (type === 'header' ? G.skill(p, 'at') : G.skill(p, 'sh')) / 70); });
    return ids[pickW(w)];
  },
  // What kind of attempt a cross produces
  airType: function (att, id) {
    var p = this.P(id), r = Math.random(), flair = (G.skill(p, 'at') - 60) / 400;
    return r < 0.45 ? 'header' : r < 0.7 ? 'tapin' : r < 0.95 - flair ? 'volley' : 'overhead';
  },
  // Take a shot of a given type. Returns the action for the screen.
  shoot: function (att, def, carrier, type, from, m, o) {
    var self = this, keeper = this.keeper(def), prog = o.prog, P = this.P(carrier);
    var sA = this.strength(att) + (att.side ? 0 : K.home), sD = this.strength(def) + (def.side ? 0 : K.home);
    var sk = type === 'header' ? (G.skill(P, 'at') + G.skill(P, 'sh')) / 2 : G.skill(P, 'sh');
    var duel = (sk - this.rating(att, carrier) - this.edge(def, keeper, 'gk') + 2) / 25;
    var unit = (this.teamEdge(att, 'at') - this.teamEdge(def, 'df') + 3) / 30;
    var tac = (def.ment === -1 ? -0.12 : def.ment === 1 ? 0.12 : 0) + (att.ment === -1 ? -0.15 : att.ment === 1 ? 0.05 : 0)
      + (def.press === 'low' ? -0.2 : def.press === 'high' ? 0.07 : 0)
    var mult = { long: 0.4, box: 1 + Math.max(0, prog - 0.84) * 2.5, tapin: 2.6, header: 0.85, volley: 0.95, overhead: 0.7, freekick: 0.55 }[type] || 1;
    var pGoal = type === 'penalty' ? Math.max(0.55, Math.min(0.88, 0.66 + duel * 0.4))
      : Math.max(0.03, Math.min(0.6, K.goal * Math.exp((sA - sD) / K.gs + duel + unit + tac) * mult));
    var goalX = att.side ? 0 : 100, gy = 32 + (Math.random() - 0.5) * 6, out;
    var NAME = { long: 'FROM DISTANCE', box: '', tapin: 'TAP IN', header: 'HEADER', volley: 'VOLLEY', overhead: 'OVERHEAD KICK', freekick: 'FREE KICK', penalty: 'PENALTY' }[type];
    this.rate(att, carrier, 0.02); this.st[att.side].shots++; this.bump(carrier, 'sh');
    var info = { shooter: carrier, keeper: keeper, def: this.nearestDef(def, carrier), type: type, crosser: o.crosser, wall: o.wall || null, team: att.side };
    // own goal: a cross or scramble in the box turned in by a defender
    var ogP = type === 'header' || type === 'tapin' || (type === 'box' && o.crosser != null) || type === 'volley' ? 0.009 : 0;
    var ogBy = ogP ? def.on.filter(function (id, i) { return def.slots[i] === 'D' && !def.injured[id]; }) : [];
    if (ogBy.length && Math.random() < ogP) {
      var og = ogBy[Math.floor(Math.random() * ogBy.length)];
      this.score[att.side]++; this.st[att.side].ot++;
      this.ev.push({ m: m, side: att.side ? 'a' : 'h', type: 'goal', pid: og, og: true });
      this.say(m, 'OWN GOAL! ' + this.P(og).n + ' (' + def.club.name + ') PUTS IT INTO HIS OWN NET!', 'goal');
      this.rate(def, og, -1.2); this.rate(att, carrier, 0.3);
      out = { kind: 'goal', from: from, to: { x: att.side ? 0 : 100, y: 32 }, team: att.side, res: 'goal', og: og };
      this.ball = { team: def.side, carrier: this.centrePlayer(def), x: 50, y: 32 };
      for (var k0 in info) out[k0] = info[k0];
      this.lastPass = [null, null];
      return out;
    }
    if (Math.random() < pGoal) {
      this.score[att.side]++; this.st[att.side].ot++; this.bump(carrier, 'so');
      var ast0 = o.crosser != null ? o.crosser : this.lastPass[att.side]; if (ast0 === carrier || att.on.indexOf(ast0) < 0) ast0 = null;
      this.ev.push({ m: m, side: att.side ? 'a' : 'h', type: 'goal', pid: carrier, how: type, ast: ast0 });
      this.say(m, 'GOAL! ' + this.P(carrier).n + (NAME ? ' (' + NAME + ')' : '') + ' - ' + att.club.name, 'goal');
      this.rate(att, carrier, type === 'overhead' ? 1.3 : type === 'long' || type === 'freekick' ? 1.1 : type === 'penalty' ? 0.6 : 0.9);
      var ast = o.crosser != null ? o.crosser : this.lastPass[att.side];
      if (ast != null && ast !== carrier && att.on.indexOf(ast) >= 0) this.rate(att, ast, 0.6);
      this.rate(def, keeper, type === 'penalty' ? -0.1 : -0.5);
      def.on.forEach(function (id, i) { if (def.slots[i] === 'D') self.rate(def, id, -0.2); });
      out = { kind: 'goal', from: from, to: { x: goalX, y: gy }, team: att.side, res: 'goal' };
      this.ball = { team: def.side, carrier: this.centrePlayer(def), x: 50, y: 32 };
    } else {
      var pSave = { tapin: 0.65, header: 0.45, volley: 0.4, overhead: 0.35, long: 0.45, box: 0.45, freekick: 0.35, penalty: 0.7 }[type];
      // the near misses: off the woodwork, or hacked off the line by a defender
      var rr = Math.random(), wood = rr < 0.042 ? (Math.random() < 0.6 ? 'post' : 'bar') : null;
      var liner = !wood && type !== 'penalty' && type !== 'long' && type !== 'freekick' && rr < 0.062
        ? def.on.filter(function (id, i) { return def.slots[i] === 'D' && !def.injured[id]; })[0] : null;
      var who = this.short(carrier);
      if (wood || liner != null) {
        var line = type === 'penalty' ? 'PENALTY BY ' + who : type === 'header' ? 'HEADER FROM ' + who : type === 'volley' ? who + ' VOLLEYS' : type === 'overhead' ? 'OVERHEAD KICK FROM ' + who : type === 'long' ? who + ' TRIES FROM DISTANCE' : type === 'freekick' ? who + ' FREE KICK' : 'SHOT BY ' + who;
        if (wood) { this.st[att.side].wood++; this.say(m, line + '... ' + (wood === 'post' ? 'HITS THE POST!' : 'CRASHES OFF THE BAR!'), 'c'); this.rate(att, carrier, 0.05); }
        else { this.st[att.side].ot++; this.bump(carrier, 'so'); this.say(m, line + '... CLEARED OFF THE LINE BY ' + this.short(liner) + '!', 'c'); this.rate(def, liner, 0.6); }
        out = { kind: 'shot', from: from, to: { x: goalX, y: gy }, team: att.side, res: wood || 'cleared', liner: liner };
        // the rebound: sometimes it drops for an attacker, usually the defence scrambles it away
        if (Math.random() < 0.3) {
          var near = att.on.filter(function (id, i) { return att.slots[i] !== 'G' && id !== carrier; });
          this.ball = { team: att.side, carrier: near[Math.floor(Math.random() * near.length)], x: att.side ? 12 : 88, y: 32 + (Math.random() - 0.5) * 16 };
          this.lastAct = { kind: 'dribble', to: this.ball.carrier };
        } else this.ball = { team: def.side, carrier: liner != null ? liner : this.nearestDef(def, carrier) || keeper, x: att.side ? 8 : 92, y: 32 };
        for (var k1 in info) out[k1] = info[k1];
        this.lastPass = [null, null];
        return out;
      }
      var saved = Math.random() < pSave, over = !saved && (type === 'long' || type === 'volley' || type === 'overhead' || type === 'freekick' || type === 'header') && Math.random() < 0.5;
      this.say(m, (type === 'penalty' ? 'PENALTY BY ' + who : type === 'header' ? 'HEADER FROM ' + who : type === 'volley' ? who + ' VOLLEYS' : type === 'overhead' ? 'OVERHEAD KICK FROM ' + who : type === 'long' ? who + ' TRIES FROM DISTANCE' : type === 'freekick' ? who + ' FREE KICK' : 'SHOT BY ' + who) +
        '... ' + (saved ? 'SAVED!' : over ? 'OVER!' : 'WIDE!'));
      if (saved) { this.st[att.side].ot++; this.bump(carrier, 'so'); this.st[def.side].saves++; this.rate(def, keeper, type === 'penalty' ? 1.2 : 0.35); }
      else this.rate(att, carrier, type === 'penalty' ? -0.8 : -0.2);
      def.on.forEach(function (id, i) { if (def.slots[i] === 'D') self.rate(def, id, 0.1); });
      out = { kind: 'shot', from: from, to: { x: goalX, y: saved ? gy : (Math.random() < 0.5 ? 26 : 38) }, team: att.side, res: saved ? 'saved' : 'wide', over: over };
      this.ball = { team: def.side, carrier: keeper, x: def.side ? 96 : 4, y: 32 };
      // keeper tips it round the post / a defender deflects it behind: corner
      if (type !== 'penalty' && Math.random() < (saved ? 0.55 : 0.3)) {
        this.st[att.side].corners++;
        this.setPiece = { kind: 'corner', team: att.side };
        this.ball = { team: att.side, carrier: carrier, x: att.side ? 1 : 99, y: Math.random() < 0.5 ? 1 : 63 };
        out.corner = true;
      }
    }
    for (var k in info) out[k] = info[k];
    this.lastPass = [null, null];
    return out;
  },
  // Corners, penalties and free kicks
  doSetPiece: function (att, def, from, m) {
    var sp = this.setPiece, self = this; this.setPiece = null;
    var outfield = att.on.filter(function (id, i) { return att.slots[i] !== 'G' && !att.injured[id]; });
    var best = function (k) { return outfield.slice().sort(function (a, b) { return G.skill(self.P(b), k) - G.skill(self.P(a), k); })[0]; };
    var prog = this.progress(att, this.ball.x);
    if (sp.kind === 'penalty') {
      var taker = best('sh');
      this.ball = { team: att.side, carrier: taker, x: att.side ? 12 : 88, y: 32 };
      return this.shoot(att, def, taker, 'penalty', { x: this.ball.x, y: 32 }, m, { prog: 0.88 });
    }
    if (sp.kind === 'freekick') {
      var fk = best('sh'), wall = def.on.filter(function (id, i) { return def.slots[i] !== 'G'; }).slice(0, 4);
      this.say(m, fk === this.ball.carrier ? this.short(fk) + ' STANDS OVER THE FREE KICK...' : this.short(fk) + ' WILL TAKE THE FREE KICK...');
      return this.shoot(att, def, fk, 'freekick', from, m, { prog: prog, wall: wall });
    }
    // corner: whipped into the box
    var tk = best('pa');
    var heads = outfield.filter(function (id) { return id !== tk; }).sort(function (a, b) { return (G.skill(self.P(b), 'at') + (self.P(b).p === 'D' ? 14 : 0)) - (G.skill(self.P(a), 'at') + (self.P(a).p === 'D' ? 14 : 0)); }).slice(0, 4);
    var target = heads[Math.floor(Math.random() * heads.length)];
    var spot = { x: att.side ? 9 : 91, y: 32 + (Math.random() - 0.5) * 14 };
    if (Math.random() < 0.45) {
      this.say(m, this.short(tk) + ' SWINGS IN THE CORNER...');
      this.ball = { team: att.side, carrier: target, x: spot.x, y: spot.y };
      var o = this.shoot(att, def, target, Math.random() < 0.75 ? 'header' : Math.random() < 0.8 ? 'volley' : 'overhead', from, m, { prog: 0.91, crosser: tk });
      o.fromCorner = { x: from.x, y: from.y };
      return o;
    }
    var clear = this.nearestDef(def, target) || def.on[1];
    this.say(m, 'CORNER CLEARED BY ' + this.short(clear));
    this.rate(def, clear, 0.08);
    this.ball = { team: def.side, carrier: clear, x: att.side ? 20 : 80, y: spot.y };
    return { kind: 'lost', from: from, to: { x: spot.x, y: spot.y }, team: att.side };
  },
  // A foul: free kick, maybe a card, maybe a penalty
  foul: function (att, def, victim, offender, x, y, m, from) {
    x = Math.max(1, Math.min(99, x)); y = Math.max(2, Math.min(62, y));
    var p = this.progress(att, x), inBox = p > 0.84 && Math.abs(y - 32) < 20, side = def.side ? 'a' : 'h';
    this.st[def.side].fouls++;
    this.rate(def, offender, -0.1);
    var r = Math.random(), card = null;
    if (r < K.red || (inBox && r < K.red * 2)) card = 'red';
    else if (r < (K.yel + (inBox ? 0.15 : 0)) * (def.yel[offender] ? 0.35 : 1)) card = def.yel[offender] ? 'red2' : 'yellow';     // booked players are careful
    var name = this.P(offender).n;
    if (!card && Math.random() < 0.35) this.say(m, 'FOUL BY ' + this.short(offender) + ' ON ' + this.short(victim));
    if (card === 'yellow') {
      def.yel[offender] = 1; this.st[def.side].yel++; this.rate(def, offender, -0.3);
      this.ev.push({ m: m, side: side, type: 'yellow', pid: offender });
      this.say(m, 'YELLOW CARD: ' + name + ' (' + def.club.name + ')', 'yel');
    } else if (card) {
      if (card === 'red2') { this.st[def.side].yel++; this.ev.push({ m: m, side: side, type: 'yellow', pid: offender }); }
      this.st[def.side].red++; this.rate(def, offender, -1.5);
      this.ev.push({ m: m, side: side, type: 'red', pid: offender, ban: card === 'red2' ? 1 : 1 + Math.floor(Math.random() * 3) });
      this.say(m, (card === 'red2' ? 'SECOND YELLOW! ' : 'RED CARD! ') + name + ' IS SENT OFF!', 'red');
      this.sendOff(def, offender);
    }
    var out = { kind: 'foul', from: from, to: { x: x, y: y }, team: att.side, card: card, offender: offender, victim: victim, by: offender, who: victim };
    this.ball = { team: att.side, carrier: victim, x: x, y: y };
    this.lastPass[att.side] = null;
    if (inBox) {
      this.st[att.side].pens++;
      this.ev.push({ m: m, side: att.side ? 'a' : 'h', type: 'pen', pid: victim });
      this.say(m, 'PENALTY TO ' + att.club.name + '!', 'goal');
      this.setPiece = { kind: 'penalty', team: att.side };
      out.pen = true;
    } else if (p > 0.68 && Math.abs(y - 32) < 20 && Math.random() < 0.22) {
      this.say(m, 'FREE KICK IN A DANGEROUS POSITION', 'c');
      this.setPiece = { kind: 'freekick', team: att.side };
    }
    return out;
  },
  sendOff: function (t, id) {
    var i = t.on.indexOf(id); if (i < 0) return;
    t.end = t.end || {}; t.end[id] = this.fit(t, id);
    var wasGK = t.slots[i] === 'G';
    // everyone else stays exactly where they were; only the sent-off man's position goes
    var slots = t.slots.slice(), roles = t.roles.slice(), on = t.on.slice();
    if (wasGK) {
      // no keeper: the last forward (or midfielder) goes in goal until a sub keeper comes on
      var j = slots.lastIndexOf('F'); if (j < 0) j = slots.lastIndexOf('M');
      if (j >= 0) {
        var stand = on[j];
        slots[i] = 'G'; roles[i] = 'GK'; on[i] = stand;
        slots.splice(j, 1); roles.splice(j, 1); on.splice(j, 1);
        this.say(this.minute(), this.short(stand) + ' GOES IN GOAL!', 'c');
      } else { slots.splice(i, 1); roles.splice(i, 1); on.splice(i, 1); }
    } else { slots.splice(i, 1); roles.splice(i, 1); on.splice(i, 1); }
    t.on = on; t.reds++; t.sentOff[id] = 1;
    t.shape = { formation: t.formation, slots: slots, roles: roles };
    this.assign(t, true); this.place();
    if (t.user) { this.userRed = id; return; }
    // computer manager: bring the reserve keeper on if the keeper went
    if (wasGK && t.subsLeft) {
      var gk = t.bench.filter(function (b) { return this.P(b).p === 'G'; }, this)[0];
      var out = t.on[t.slots.indexOf('G')];
      if (gk != null && out != null) this.sub(t, out, gk);
    }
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
        var risk = 0.02 / 170 * (self.fit(t, id) < 50 ? 2 : 1);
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
    var due = a === 90 || a === 100 || a === 112 || a === 124 || a === 136;
    if (!inj && !due) return;
    var outId = inj != null ? inj : t.on.filter(function (id, i) { return t.slots[i] !== 'G'; })
      .sort(function (x, y) { return self.rating(t, x) - self.rating(t, y); })[0];
    var slot = t.slots[t.on.indexOf(outId)], role = t.roles[t.on.indexOf(outId)];
    var inId = t.bench.filter(function (id) { return (self.P(id).p === 'G') === (slot === 'G'); })
      .sort(function (a, b) { return G.eff(self.P(b), slot, role) - G.eff(self.P(a), slot, role); })[0];
    if (inId == null) return;
    var fresh = G.eff(this.P(inId), slot, t.roles[t.on.indexOf(outId)]) * (0.6 + 0.4 * (this.P(inId).fit == null ? 100 : this.P(inId).fit) / 100);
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
    t.formation = f; this.assign(t); this.place();      // players move to the nearest fit; swap any you want afterwards
    this.say(this.minute(), t.club.name + ' SWITCH TO ' + f, 'c');
  },
  // Manager swaps two players' positions on the pitch
  swapPos: function (t, a, b) {
    var i = t.on.indexOf(a), j = t.on.indexOf(b);
    if (i < 0 || j < 0) return;
    t.on[i] = b; t.on[j] = a;
    this.assign(t, true); this.place();
    this.say(this.minute(), this.short(a) + ' AND ' + this.short(b) + ' SWAP POSITIONS', 'c');
  },
  // Positions left empty after a red card (from the full formation)
  gaps: function (t) {
    var fs = G.slotList(t.formation).slice(), fr = G.roleList(t.formation).slice();
    t.roles.forEach(function (r) { var k = fr.indexOf(r); if (k >= 0) { fr.splice(k, 1); fs.splice(k, 1); } });
    return fr.map(function (r, k) { return { role: r, slot: fs[k] }; });
  },
  // Manager moves a player into an empty position (his old one is left empty instead)
  movePos: function (t, id, role) {
    var i = t.on.indexOf(id), g = this.gaps(t).filter(function (x) { return x.role === role; })[0];
    if (i < 0 || !g) return false;
    var slots = t.slots.slice(), roles = t.roles.slice();
    slots[i] = g.slot; roles[i] = g.role;
    t.shape = { formation: t.formation, slots: slots, roles: roles };
    this.assign(t, true); this.place();
    this.say(this.minute(), this.short(id) + ' MOVES TO ' + role, 'c');
    return true;
  },
  setTactics: function (t, ment, pass, press) {
    if (ment != null) t.ment = ment;
    if (pass) t.pass = pass;
    if (press) t.press = press;
    this.assign(t, true); this.place();
    this.say(this.minute(), t.club.name + ': ' + MENTALITY[t.ment] + ', ' + PASSING[t.pass] + ', ' + PRESSING[t.press], 'c');
  },
  stats: function () {
    var st = this.st, tp = (st[0].poss + st[1].poss) || 1;
    return st.map(function (x) {
      return { possPct: Math.round(100 * x.poss / tp), shots: x.shots, ot: x.ot, passes: x.passes, passPct: x.passes ? Math.round(100 * x.ok / x.passes) : 0, tackles: x.tackles, saves: x.saves, corners: x.corners,
        fouls: x.fouls, yel: x.yel, red: x.red, pens: x.pens, wood: x.wood };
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
    return { h: h.club.id, a: a.club.id, hg: this.score[0], ag: this.score[1], ev: this.ev, live: true, et: !!this.et, fit: fit, mr: mr, mom: best, stats: this.stats(), ps: this.ps,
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
