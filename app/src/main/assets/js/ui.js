// Screens. Each screen draws itself into #screen; Back goes to the previous screen.
var UI = (function () {
  var stack = [], el, timers = [];

  // ---------- tiny DOM helper ----------
  function h(tag, attrs) {
    var e = document.createElement(tag), kids = [].slice.call(arguments, 2);
    if (attrs) Object.keys(attrs).forEach(function (k) {
      var v = attrs[k];
      if (k.slice(0, 2) === 'on') e.addEventListener(k.slice(2), v);
      else if (k === 'html') e.innerHTML = v;
      else if (v === true) e.setAttribute(k, '');
      else if (v !== false && v != null) e.setAttribute(k, v);
    });
    kids.forEach(function add(k) {
      if (k == null || k === false) return;
      if (Array.isArray(k)) return k.forEach(add);
      e.appendChild(k.nodeType ? k : document.createTextNode(k));
    });
    return e;
  }
  function btn(label, fn, cls, dis) { return h('button', { 'class': cls || '', onclick: fn, disabled: !!dis }, label); }
  function topbar(title) { return h('div', { 'class': 'topbar' }, btn('◄', back, 'alt'), h('h2', null, title)); }

  // ---------- navigation ----------
  function go(name, arg) { stack.push({ name: name, arg: arg }); render(); }
  function replace(name, arg) { stack[stack.length - 1] = { name: name, arg: arg }; render(); }
  function reset(name, arg) { stack = [{ name: name, arg: arg }]; render(); }
  function back() {
    var top = stack[stack.length - 1];
    if (top && top.name === 'match') return true;      // no leaving mid-match
    if (stack.length > 1) { stack.pop(); render(); return true; }
    return false;
  }
  function clearTimers() { timers.forEach(clearInterval); timers = []; }
  function render() {
    clearTimers();
    var top = stack[stack.length - 1];
    el.innerHTML = '';
    SCREENS[top.name](top.arg);
    window.scrollTo(0, 0);
  }
  function add() { [].slice.call(arguments).forEach(function (k) { if (k) el.appendChild(k); }); }
  function stars(str) { var n = clamp5(Math.round((str - 38) / 10)); return '★★★★★'.slice(0, n) + '☆☆☆☆☆'.slice(0, 5 - n); }
  function clamp5(n) { return Math.max(1, Math.min(5, n)); }
  function ord(n) { var s = ['TH', 'ST', 'ND', 'RD'], v = n % 100; return n + (s[(v - 20) % 10] || s[v] || s[0]); }
  function seasonName() { var s = G.S.season; return s + '/' + String(s + 1).slice(2); }
  function club(id) { return G.S.clubs[id]; }
  function plr(id) { return G.S.players[id]; }
  function autosave() { G.save('fm_auto'); }
  function surname(n) { var b = n.split(' '); return b.slice(1).join(' '); }

  var SCREENS = {};

  // ---------- title ----------
  SCREENS.title = function () {
    var auto = G.meta('fm_auto');
    var ver = window.Android ? 'V' + Android.version() : 'PREVIEW';
    add(h('div', { 'class': 'logo' }, 'FOOTBALL', h('br'), 'MANAGER'),
      h('div', { 'class': 'center' }, '(C) 2026 TOM  ·  ' + ver),
      h('div', { 'class': 'center c blink' }, 'TOUCH TO BEGIN'),
      h('div', { 'class': 'list', style: 'gap:10px;margin-top:2vh' },
        auto ? btn('CONTINUE: ' + auto.club + ' ' + auto.season + ' WK ' + auto.week, function () { if (G.load('fm_auto')) reset('hub'); }, 'go') : null,
        btn('NEW GAME', function () { go('newgame'); }),
        btn('LOAD GAME', function () { go('load'); }, 'alt')));
  };

  SCREENS.load = function () {
    add(topbar('LOAD GAME'));
    var any = false;
    G.SLOTS.forEach(function (s, i) {
      var m = G.meta(s); if (!m) return; any = true;
      add(h('div', { 'class': 'item', onclick: function () { if (G.load(s)) reset('hub'); } },
        h('span', { 'class': 'c' }, i ? 'SLOT ' + i : 'AUTO'),
        h('span', { 'class': 'grow' }, m.club + ' · ' + m.manager),
        h('span', { 'class': 'small' }, m.season + ' WK ' + m.week)));
    });
    if (!any) add(h('p', null, 'NO SAVED GAMES YET.'));
  };

  // ---------- new game ----------
  SCREENS.newgame = function () {
    var inp = h('input', { type: 'text', maxlength: 16, placeholder: 'YOUR NAME', value: 'TOM' });
    add(topbar('NEW GAME'), h('p', null, 'ENTER MANAGER NAME:'), inp,
      btn('NEXT', function () { G.newGame((inp.value || 'TOM').toUpperCase()); go('pickLeague'); }, 'go'));
  };
  SCREENS.pickLeague = function () {
    add(topbar('CHOOSE A LEAGUE'));
    var l = h('div', { 'class': 'list' });
    Object.keys(G.S.leagues).forEach(function (id) {
      var lg = G.S.leagues[id];
      l.appendChild(h('div', { 'class': 'item', onclick: function () { go('pickClub', id); } },
        h('span', { 'class': 'grow' }, lg.name), h('span', { 'class': 'c small' }, lg.country)));
    });
    add(l);
  };
  SCREENS.pickClub = function (lid) {
    var lg = G.S.leagues[lid];
    add(topbar(lg.name), h('div', { 'class': 'bar small c' }, h('span', null, 'CLUB'), h('span', null, 'TRANSFER BUDGET')));
    var l = h('div', { 'class': 'list' });
    lg.clubs.slice().sort(function (a, b) { return club(b).str - club(a).str; }).forEach(function (cid) {
      var c = club(cid);
      l.appendChild(h('div', { 'class': 'item', onclick: function () { go('confirmClub', cid); } },
        h('span', { 'class': 'grow' }, c.name), h('span', { 'class': 'y' }, stars(c.str)), h('span', { 'class': 'num', style: 'width:4em' }, money(c.budget))));
    });
    add(l);
  };
  SCREENS.confirmClub = function (cid) {
    var c = club(cid), lg = G.S.leagues[c.league];
    add(topbar('THE JOB'),
      h('h1', null, c.name),
      h('div', { 'class': 'box' },
        row('LEAGUE', lg.name), row('RATING', stars(c.str)), row('SQUAD AVERAGE', Math.round(G.strength(c))),
        row('TRANSFER BUDGET', money(c.budget)), row('BANK BALANCE', money(c.cash)), row('WAGE BILL', money(G.wageBill(c)) + '/WK'),
        row('STADIUM', c.stadium.toLocaleString('en-GB') + ' SEATS')),
      btn('TAKE THE JOB', function () { G.chooseClub(cid); autosave(); reset('hub'); }, 'go'));
  };
  function row(a, b, cls) { return h('div', { 'class': 'bar' }, h('span', null, a), h('span', { 'class': cls || 'w' }, b)); }

  // ---------- hub ----------
  SCREENS.hub = function () {
    var S = G.S, c = G.userClub(), lg = G.userLeague();
    var pos = G.sortedTable(lg).indexOf(c.id) + 1, t = lg.table[c.id];
    add(h('div', { 'class': 'bar' }, h('h1', null, c.name), h('span', { 'class': 'c' }, seasonName() + (G.seasonOver() ? '' : ' · WK ' + S.week))),
      h('div', { 'class': 'bar small' }, h('span', null, 'BANK ', h('span', { 'class': c.cash < 0 ? 'r' : 'w' }, money(c.cash))),
        h('span', null, 'BUDGET ', h('span', { 'class': 'w' }, money(c.budget))),
        h('span', null, lg.name + ' ', h('span', { 'class': 'y' }, t.p ? ord(pos) : '-'))));

    var main = h('div', { 'class': 'split' });
    var left = h('div', { 'class': 'list', style: 'gap:10px' });
    if (G.seasonOver()) {
      left.appendChild(h('div', { 'class': 'box hl' }, h('h2', null, 'THE SEASON IS OVER'), h('p', null, 'YOU FINISHED ' + ord(pos) + ' IN THE ' + lg.name + '.')));
      left.appendChild(btn('END OF SEASON ►', function () { go('seasonEnd', G.endSeason()); autosave(); }, 'go'));
    } else {
      var f = G.fixtureThisWeek(c.id);
      if (f) {
        var home = f.h === c.id, opp = club(home ? f.a : f.h), ot = lg.table[opp.id];
        left.appendChild(h('div', { 'class': 'box hl' },
          h('div', { 'class': 'c small' }, 'NEXT MATCH · ' + lg.name),
          h('h2', { 'class': 'w' }, (home ? 'V ' : '@ ') + opp.name + (home ? ' (H)' : ' (A)')),
          h('div', { 'class': 'small' }, 'THEY ARE ' + (ot.p ? ord(G.sortedTable(lg).indexOf(opp.id) + 1) : 'UNRANKED') + ' · ' + stars(opp.str) + ' · FORM ' + (ot.form || '-'))));
        left.appendChild(btn('PLAY MATCH ►', function () { go('match', G.simulate(f.h, f.a)); }, 'go'));
      } else {
        left.appendChild(h('div', { 'class': 'box' }, h('h2', null, 'NO MATCH THIS WEEK')));
        left.appendChild(btn('CONTINUE ►', function () { G.playWeek(null); autosave(); render(); }, 'go'));
      }
    }
    var newsBox = h('div', { 'class': 'box small' }, h('div', { 'class': 'c' }, 'LATEST NEWS'),
      S.news.slice(0, 3).map(function (n) { return h('div', null, '» ' + n.t); }));
    left.appendChild(newsBox);

    var menu = h('div', { 'class': 'grid' },
      btn('SQUAD', function () { go('squad'); }),
      btn('TABLES', function () { go('table', c.league); }),
      btn('FIXTURES', function () { go('fixtures'); }),
      btn('FINANCES', function () { go('finances'); }),
      btn('NEWS', function () { go('news'); }),
      btn('SAVE', function () { go('save'); }),
      btn('TACTICS', null, 'alt', true),
      btn('TRANSFERS', null, 'alt', true),
      btn('STADIUM', null, 'alt', true),
      btn('QUIT', function () { autosave(); reset('title'); }, 'alt'));
    main.appendChild(left); main.appendChild(h('div', { 'class': 'list', style: 'gap:8px' }, menu, h('div', { 'class': 'small dim center' }, 'GREYED OUT = COMING SOON')));
    add(main);
  };

  // ---------- match (text version until the stick-figure pitch arrives) ----------
  var MATCH_SECONDS = 120;
  SCREENS.match = function (res) {
    var H = club(res.h), A = club(res.a), minute = 0, hg = 0, ag = 0, speed = 1, idx = 0, done = false;
    var clock = h('div', { 'class': 'clock' }, "0'");
    var hs = h('span', { 'class': 'big' }, '0'), as = h('span', { 'class': 'big' }, '0');
    var log = h('div', { 'class': 'log' });
    var speedBtn = btn('SPEED X1', function () { speed = speed === 1 ? 2 : speed === 2 ? 4 : 1; speedBtn.textContent = 'SPEED X' + speed; }, 'alt');
    var endBtn = btn('SKIP TO END', function () { while (!done) tick(); }, 'alt');
    add(h('div', { 'class': 'score' }, h('div', { 'class': 'right ' + (res.h === G.S.user ? 'y' : 'w') }, H.name), h('div', null, hs, ' - ', as), h('div', { 'class': res.a === G.S.user ? 'y' : 'w' }, A.name)),
      clock, log, h('div', { 'class': 'row-btns' }, speedBtn, endBtn));
    function line(t, cls) { log.insertBefore(h('div', { 'class': cls || '' }, t), log.firstChild); }
    function side(s) { return s === 'h' ? H : A; }
    var filler = ['{T} BUILD AN ATTACK', '{P} TRIES HIS LUCK... WIDE!', 'CORNER TO {T}', 'GREAT SAVE! {T} DENIED', '{P} GOES ON A RUN', 'FREE KICK TO {T}', '{T} KEEP THE BALL'];
    line("KICK OFF! " + H.name + ' V ' + A.name);
    function tick() {
      if (done) return;
      minute++;
      clock.textContent = minute + "'";
      while (idx < res.ev.length && res.ev[idx].m <= minute) {
        var e = res.ev[idx++], p = plr(e.pid), t = side(e.side);
        if (e.type === 'goal') {
          if (e.side === 'h') hs.textContent = ++hg; else as.textContent = ++ag;
          line(minute + "' GOAL! " + p.n + ' (' + t.name + ')', 'goal');
          document.body.classList.remove('flash'); void document.body.offsetWidth; document.body.classList.add('flash');
        } else if (e.type === 'injury') line(minute + "' " + p.n + ' IS INJURED', 'inj');
      }
      if (Math.random() < 0.12) {
        var s = Math.random() < res.xg[0] / (res.xg[0] + res.xg[1]) ? 'h' : 'a', xi = s === 'h' ? res.hx : res.ax;
        line(minute + "' " + pickF(filler).replace('{T}', side(s).name).replace('{P}', surname(plr(pickF(xi)).n)));
      }
      if (minute === 45) line('HALF TIME ' + hg + '-' + ag, 'c');
      if (minute >= 90) {
        done = true; clearTimers();
        line('FULL TIME ' + hg + '-' + ag, 'c');
        endBtn.remove(); speedBtn.remove();
        el.appendChild(btn('CONTINUE ►', function () { var r = G.playWeek(res); autosave(); replace('results', { list: r, mine: res }); }, 'go'));
      }
    }
    function pickF(a) { return a[Math.floor(Math.random() * a.length)]; }
    var acc = 0, step = MATCH_SECONDS * 1000 / 90;
    timers.push(setInterval(function () { acc += 100 * speed; while (acc >= step && !done) { acc -= step; tick(); } }, 100));
  };

  SCREENS.results = function (arg) {
    var lg = G.userLeague();
    add(h('div', { 'class': 'topbar' }, h('h2', null, 'RESULTS · ' + lg.name)));
    var l = h('div', { 'class': 'list' });
    arg.list.forEach(function (x) {
      var me = x.f.h === G.S.user || x.f.a === G.S.user;
      l.appendChild(h('div', { 'class': 'item' + (me ? ' me' : '') },
        h('span', { 'class': 'grow right' }, club(x.f.h).name), h('span', { 'class': 'w', style: 'width:3em;text-align:center' }, x.f.hg + '-' + x.f.ag), h('span', { 'class': 'grow' }, club(x.f.a).name)));
    });
    add(l, h('div', { 'class': 'row-btns' }, btn('TABLE', function () { replace('table', lg.id); }, 'alt'), btn('CONTINUE ►', function () { reset('hub'); }, 'go')));
  };

  // ---------- squad ----------
  SCREENS.squad = function () {
    var c = G.userClub(), xi = G.lineup(c);
    add(topbar('SQUAD · ' + c.squad.length + ' PLAYERS'),
      h('div', { 'class': 'bar small c' }, h('span', null, '★ = IN TEAM'), h('span', null, 'AGE  RAT')));
    var l = h('div', { 'class': 'list' });
    c.squad.map(plr).sort(function (a, b) { return 'GDMF'.indexOf(a.p) - 'GDMF'.indexOf(b.p) || b.r - a.r; }).forEach(function (p) {
      l.appendChild(h('div', { 'class': 'item', onclick: function () { go('player', p.id); } },
        h('span', { 'class': 'pos pos' + p.p }, p.p), h('span', { 'class': 'y', style: 'width:1em' }, xi.indexOf(p.id) >= 0 ? '★' : ''),
        h('span', { 'class': 'grow' }, p.n), p.inj > 0 ? h('span', { 'class': 'r small' }, 'INJ ' + p.inj + 'W') : null,
        h('span', { 'class': 'num' }, p.a), h('span', { 'class': 'num w' }, p.r)));
    });
    add(l);
  };
  SCREENS.player = function (pid) {
    var p = plr(pid), POS = { G: 'GOALKEEPER', D: 'DEFENDER', M: 'MIDFIELDER', F: 'FORWARD' };
    var potTxt = p.pot - p.r >= 8 ? 'BRIGHT' : p.pot - p.r >= 3 ? 'SOME' : 'AT PEAK';
    add(topbar('PLAYER'), h('h1', null, p.n),
      h('div', { 'class': 'box' }, row('POSITION', POS[p.p], 'pos' + p.p), row('AGE', p.a), row('RATING', p.r, 'y'), row('POTENTIAL', potTxt),
        row('VALUE', money(G.value(p))), row('WAGE', money(G.wage(p)) + '/WK'), row('APPEARANCES', p.ap), row('GOALS', p.g),
        row('FITNESS', p.inj > 0 ? 'INJURED (' + p.inj + ' WK)' : 'FIT', p.inj > 0 ? 'r' : 'g')));
  };

  // ---------- tables ----------
  SCREENS.table = function (lid) {
    var lg = G.S.leagues[lid];
    add(topbar('LEAGUE TABLES'));
    add(h('div', { 'class': 'chips' }, Object.keys(G.S.leagues).map(function (id) {
      return btn(G.S.leagues[id].name, function () { replace('table', id); }, id === lid ? 'on' : 'alt');
    })));
    var n = lg.clubs.length, upN = { ENG2: 3, ENG3: 3, ENG4: 4 }[lid] || 0, downN = { ENG1: 3, ENG2: 3, ENG3: 4 }[lid] || 0;
    var tb = h('table', null, h('tr', null, h('th', null, '#'), h('th', { 'class': 'club' }, 'CLUB'), h('th', null, 'P'),
      h('th', { 'class': 'wide' }, 'W'), h('th', { 'class': 'wide' }, 'D'), h('th', { 'class': 'wide' }, 'L'), h('th', { 'class': 'wide' }, 'F'), h('th', { 'class': 'wide' }, 'A'),
      h('th', null, 'GD'), h('th', null, 'PTS')));
    G.sortedTable(lg).forEach(function (cid, i) {
      var t = lg.table[cid], cls = (cid === G.S.user ? 'me ' : '') + (i < upN ? 'up' : i >= n - downN ? 'down' : '');
      tb.appendChild(h('tr', { 'class': cls }, h('td', null, i + 1), h('td', { 'class': 'club' }, club(cid).name), h('td', null, t.p),
        h('td', { 'class': 'wide' }, t.w), h('td', { 'class': 'wide' }, t.d), h('td', { 'class': 'wide' }, t.l), h('td', { 'class': 'wide' }, t.gf), h('td', { 'class': 'wide' }, t.ga),
        h('td', null, (t.gf - t.ga > 0 ? '+' : '') + (t.gf - t.ga)), h('td', { 'class': 'w' }, t.pts)));
    });
    add(tb);
  };

  // ---------- fixtures ----------
  SCREENS.fixtures = function () {
    var me = G.S.user;
    add(topbar('FIXTURES ' + seasonName()));
    var l = h('div', { 'class': 'list' });
    G.clubFixtures(me).forEach(function (x) {
      var f = x.f, home = f.h === me, opp = club(home ? f.a : f.h), res = '', cls = '';
      if (f.hg !== null) {
        var us = home ? f.hg : f.ag, them = home ? f.ag : f.hg;
        res = us + '-' + them; cls = us > them ? 'g' : us < them ? 'r' : 'o';
      }
      l.appendChild(h('div', { 'class': 'item' + (x.week === G.S.week ? ' sel' : '') },
        h('span', { 'class': 'c small', style: 'width:2.6em' }, 'W' + x.week), h('span', { style: 'width:1.4em' }, home ? 'H' : 'A'),
        h('span', { 'class': 'grow' }, opp.name), h('span', { 'class': cls, style: 'width:3em;text-align:right' }, res)));
    });
    add(l);
  };

  // ---------- finances ----------
  SCREENS.finances = function () {
    var c = G.userClub(), lg = G.userLeague(), f = c.fin;
    add(topbar('FINANCES'),
      h('div', { 'class': 'split' },
        h('div', { 'class': 'box' }, h('h2', null, 'NOW'),
          row('BANK BALANCE', money(c.cash), c.cash < 0 ? 'r' : 'w'), row('TRANSFER BUDGET', money(c.budget)),
          row('WAGE BILL', money(G.wageBill(c)) + '/WK'), row('TV MONEY', money(G.tvPerWeek(lg)) + '/WK'),
          row('STADIUM', c.stadium.toLocaleString('en-GB')), row('LAST HOME CROWD', c.lastGate ? c.lastGate.toLocaleString('en-GB') : '-'),
          row('TICKET PRICE', '£' + G.ticketPrice(lg))),
        h('div', { 'class': 'box' }, h('h2', null, 'THIS SEASON'),
          row('GATE MONEY', money(f.gate), 'g'), row('TV MONEY', money(f.tv), 'g'), row('PRIZE MONEY', money(f.prize), 'g'),
          row('WAGES', money(-f.wages), 'r'), row('TRANSFERS', money(f.transfers)),
          row('PROFIT', money(f.gate + f.tv + f.prize + f.transfers + f.other - f.wages), 'y'))));
  };

  SCREENS.news = function () {
    add(topbar('NEWS'));
    add(h('div', { 'class': 'list' }, G.S.news.map(function (n) { return h('div', { 'class': 'item' }, h('span', { 'class': 'c small', style: 'width:3.5em' }, 'W' + n.w), h('span', { 'class': 'grow', style: 'white-space:normal' }, n.t)); })));
  };

  SCREENS.save = function () {
    add(topbar('SAVE GAME'), h('p', { 'class': 'small' }, 'THE GAME ALSO SAVES ITSELF AFTER EVERY MATCH.'));
    [1, 2, 3].forEach(function (i) {
      var s = 'fm_slot' + i, m = G.meta(s);
      add(h('div', { 'class': 'item', onclick: function () {
        if (m && !confirm('OVERWRITE SLOT ' + i + '?')) return;
        if (G.save(s)) { G.news('Game saved to slot ' + i + '.'); replace('save'); } else alert('SAVE FAILED');
      } }, h('span', { 'class': 'c' }, 'SLOT ' + i), h('span', { 'class': 'grow' }, m ? m.club + ' · ' + m.season + ' WK ' + m.week : 'EMPTY')));
    });
  };

  // ---------- end of season ----------
  SCREENS.seasonEnd = function (sm) {
    var c = G.userClub();
    add(h('h1', null, 'SEASON ' + sm.season + '/' + String(sm.season + 1).slice(2) + ' OVER'),
      h('div', { 'class': 'box hl' }, 'YOU FINISHED ', h('span', { 'class': 'y' }, ord(sm.userPos)), ' IN THE ' + G.S.leagues[sm.userLeague].name + '.',
        sm.moves.filter(function (m) { return m.c === c.id; }).map(function (m) {
          return h('p', { 'class': m.up ? 'g' : 'r' }, m.up ? 'PROMOTED TO THE ' + G.S.leagues[m.to].name + '!' : 'RELEGATED TO THE ' + G.S.leagues[m.to].name + '.');
        })),
      h('h2', null, 'CHAMPIONS'),
      h('div', { 'class': 'list' }, Object.keys(sm.tables).map(function (id) {
        return h('div', { 'class': 'item' }, h('span', { 'class': 'grow c' }, LEAGUE_DATA.filter(function (l) { return l.id === id; })[0].name), h('span', { 'class': 'w' }, club(sm.tables[id][0]).name));
      })),
      h('h2', null, 'UP AND DOWN'),
      h('div', { 'class': 'list small' }, sm.moves.map(function (m) {
        return h('div', { 'class': 'item' + (m.c === c.id ? ' me' : '') }, h('span', { 'class': m.up ? 'g' : 'r' }, m.up ? '▲' : '▼'), h('span', { 'class': 'grow' }, club(m.c).name), h('span', { 'class': 'c' }, G.S.leagues[m.to].name));
      })),
      btn('START ' + seasonName() + ' ►', function () { reset('hub'); }, 'go'));
  };

  return {
    start: function () {
      el = document.getElementById('screen');
      window.handleBack = back;
      window.onAppPause = function () { if (G.S && G.S.user != null && stack[stack.length - 1].name !== 'match') autosave(); };
      reset('title');
    }
  };
})();
