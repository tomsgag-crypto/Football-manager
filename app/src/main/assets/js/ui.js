// Screens. Each screen draws itself into #screen; Back goes to the previous screen.
var UI = (function () {
  var stack = [], el, timers = [], stopAnim = null;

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
  // Each screen we open adds a browser history entry (#p1, #p2...), so the phone's own Back button
  // steps back through the screens. Our on-screen ◄ button walks the same history.
  var hist = 0, ignore = 0;
  function push() { try { hist++; location.hash = 'p' + hist; } catch (e) {} }
  // remember where each screen was scrolled to (page and the sideways chip rows), so coming back puts you where you were
  function snap() { return { y: window.scrollY || 0, chips: [].map.call(el.querySelectorAll('.chips'), function (c) { return c.scrollLeft; }) }; }
  function restore(v, withY) {
    if (!v) return;
    [].forEach.call(el.querySelectorAll('.chips'), function (c, i) { if (v.chips[i] != null) c.scrollLeft = v.chips[i]; });
    if (withY) window.scrollTo(0, v.y);
  }
  function go(name, arg) { if (stack.length) stack[stack.length - 1].view = snap(); stack.push({ name: name, arg: arg }); render(); push(); }
  function replace(name, arg) { var v = snap(), same = stack[stack.length - 1].name === name; stack[stack.length - 1] = { name: name, arg: arg }; render(); if (same) restore(v, false); }
  function reset(name, arg) {
    stack = [{ name: name, arg: arg }]; render();
    if (hist > 0) { var k = hist; hist = 0; ignore++; try { history.go(-k); } catch (e) { ignore--; } }
  }
  function canBack() { var top = stack[stack.length - 1]; return stack.length > 1 && !(top && (top.name === 'match' || top.name === 'shootout')); }
  function back() {
    if (stack[stack.length - 1].name === 'match' || stack[stack.length - 1].name === 'shootout') return true;      // no leaving mid-match
    if (!canBack()) return false;
    stack.pop(); render(); restore(stack[stack.length - 1].view, true);
    if (hist > 0) { hist--; ignore++; try { history.back(); } catch (e) { ignore--; } }
    return true;
  }
  function onHash() {
    if (ignore > 0) { ignore--; return; }
    var n = parseInt((location.hash || '').replace('#p', ''), 10) || 0;
    if (n >= hist) { hist = n; return; }                 // moved forward: ignore
    hist = n;
    if (stack[stack.length - 1].name === 'match' || stack[stack.length - 1].name === 'shootout') { push(); return; }   // stay in the match
    if (stack.length > 1) { stack.pop(); render(); restore(stack[stack.length - 1].view, true); }
  }
  function clearTimers() { timers.forEach(clearInterval); timers = []; if (stopAnim) { stopAnim(); stopAnim = null; } }
  function render() {
    clearTimers();
    var top = stack[stack.length - 1];
    el.innerHTML = '';
    el.className = top.name === 'match' ? 'full' : '';
    try { if (window.Android && Android.landscape) Android.landscape(false); } catch (e) {}
    SCREENS[top.name](top.arg);
    window.scrollTo(0, 0);
    // the selected chip (league, cup...) is always in view in its row
    [].forEach.call(el.querySelectorAll('.chips'), function (c) {
      var on = c.querySelector('button.on'); if (!on) return;
      if (on.offsetLeft + on.offsetWidth > c.scrollLeft + c.clientWidth || on.offsetLeft < c.scrollLeft) c.scrollLeft = Math.max(0, on.offsetLeft - 20);
    });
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
        auto ? btn('CONTINUE: ' + auto.club + ' ' + auto.season + ' WK ' + auto.week, function () { var b = this; b.textContent = 'LOADING...'; G.load('fm_auto').then(function (ok) { if (ok) reset('hub'); else b.textContent = 'THAT SAVE IS FROM AN OLDER VERSION. START A NEW GAME.'; }); }, 'go') : null,
        btn('NEW GAME', function () { go('newgame'); }),
        btn('LOAD GAME', function () { go('load'); }, 'alt'),
        btn('SOUND: ' + (SOUND() ? 'ON' : 'OFF'), function () { try { localStorage.setItem('fm_sound', SOUND() ? 'off' : 'on'); } catch (e) {} render(); }, 'alt'),
        window.Android && Android.checkUpdate ? updateButton() : null));
  };
  // ---- in the Android app: check GitHub for a newer version and install it ----
  function updateButton() {
    var b = btn('CHECK FOR UPDATE', function () {
      if (b.dataset.ready === '1') { b.textContent = 'DOWNLOADING... 0%'; b.disabled = true; Android.installUpdate(); return; }
      b.textContent = 'CHECKING...'; Android.checkUpdate();
    }, 'alt');
    window.onUpdateInfo = function (build, ver, err) {
      if (err) { b.textContent = 'NO CONNECTION - TRY AGAIN'; return; }
      if (build > Android.build()) { b.dataset.ready = '1'; b.className = 'go'; b.textContent = 'UPDATE TO V' + ver + ' (YOU HAVE V' + Android.version() + ')'; }
      else b.textContent = 'UP TO DATE (V' + Android.version() + ')';
    };
    window.onUpdateProgress = function (pct, err) {
      if (err) { b.disabled = false; b.textContent = err; return; }
      b.textContent = pct >= 100 ? 'OPENING THE INSTALLER...' : 'DOWNLOADING... ' + pct + '%';
      if (pct >= 100) setTimeout(function () { b.disabled = false; b.textContent = 'TAP TO INSTALL AGAIN'; }, 4000);
    };
    return b;
  }

  SCREENS.load = function () {
    add(topbar('LOAD GAME'));
    var any = false;
    G.SLOTS.forEach(function (s, i) {
      var m = G.meta(s); if (!m) return; any = true;
      add(h('div', { 'class': 'item', onclick: function () { G.load(s).then(function (ok) { if (ok) reset('hub'); }); } },
        h('span', { 'class': 'c' }, i ? 'SLOT ' + i : 'AUTO'),
        h('span', { 'class': 'grow' }, m.club + ' · ' + m.manager),
        h('span', { 'class': 'small' }, m.season + ' WK ' + m.week)));
    });
    if (!any) add(h('p', null, 'NO SAVED GAMES YET.'));
    // bring a game in from another device
    var msg = h('div', { 'class': 'small', style: 'display:none' });
    function done(p) { p.then(function () { reset('hub'); }).catch(function (e) { msg.style.display = ''; msg.className = 'small r'; msg.textContent = e.message || 'THAT DIDN\'T WORK.'; }); }
    var file = h('input', { type: 'file', accept: '.txt,text/plain,*/*', style: 'display:none', onchange: function () {
      var f = file.files[0]; if (!f) return;
      msg.style.display = ''; msg.className = 'small'; msg.textContent = 'LOADING ' + f.name + '...';
      var r = new FileReader(); r.onload = function () { done(G.importCode(String(r.result))); }; r.readAsText(f);
    } });
    var paste = h('textarea', { 'class': 'code', placeholder: 'OR PASTE A SAVE CODE HERE' });
    add(h('h2', { 'class': 'c' }, 'IMPORT A GAME'),
      h('p', { 'class': 'small' }, 'BRING IN A GAME YOU EXPORTED ON ANOTHER DEVICE (SAVE GAME > MOVE THIS GAME). IT BECOMES YOUR CURRENT GAME.'),
      file, h('div', { 'class': 'row-btns' }, btn('CHOOSE SAVE FILE', function () { file.click(); }),
        btn('IMPORT PASTED CODE', function () { msg.style.display = ''; msg.className = 'small'; msg.textContent = 'LOADING...'; done(G.importCode(paste.value)); }, 'alt')), paste, msg);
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
    var c = club(cid), lg = G.lgOf(c);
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
  // ---------- top scorers and top performers (average match rating) ----------
  SCREENS.leaders = function (o) {
    var S = G.S, c = club(S.user);
    add(topbar('TOP PLAYERS'));
    add(h('div', { 'class': 'chips' }, btn('MY TEAM', function () { replace('leaders', { lg: o.lg, mine: true, stat: o.stat }); }, o.mine ? 'on' : 'alt'),
      Object.keys(S.leagues).map(function (id) { return btn(S.leagues[id].short || S.leagues[id].name, function () { replace('leaders', { lg: id, mine: false, stat: o.stat }); }, !o.mine && o.lg === id ? 'on' : 'alt'); })));
    var pool = (o.mine ? c.squad : [].concat.apply([], S.leagues[o.lg].clubs.map(function (cid) { return S.clubs[cid].squad; })))
      .map(function (id) { return S.players[id]; }).filter(Boolean);
    add(h('h2', { 'class': 'c' }, o.mine ? c.name : S.leagues[o.lg].name));
    var most = pool.reduce(function (a, p) { return Math.max(a, p.rn || 0); }, 0), minGames = o.mine ? 1 : Math.max(1, Math.round(most * 0.4));
    var stat = o.stat || 'g', mx = function (k) { return pool.reduce(function (a, p) { return Math.max(a, p[k] || 0); }, 0); };
    var minPass = o.mine ? 1 : Math.max(10, Math.round(mx('pa') * 0.4)), minShots = o.mine ? 1 : Math.max(5, Math.round(mx('sh') * 0.35));
    function row(p, i, val, cls, sub) {
      return h('div', { 'class': 'item' + (p.c === S.user ? ' me' : ''), onclick: function () { go('player', p.id); } }, h('span', { 'class': 'dim', style: 'width:1.6em' }, i + 1),
        h('span', { 'class': 'pos pos' + p.p }, G.posOf(p)), h('span', { 'class': 'grow' }, p.n, h('br'), h('span', { 'class': 'small dim' }, club(p.c).name + ' · ' + (sub || (p.rn || 0) + ' GAMES'))),
        h('span', { 'class': 'num ' + cls, style: 'font-size:1.3em' }, val));
    }
    var pc = function (a, b) { return b ? Math.round(1000 * a / b) / 10 : 0; };
    var STATS = {
      g: { n: 'GOALS', title: 'TOP SCORERS (ALL GAMES)', f: function (p) { return p.g > 0; }, v: function (p) { return p.g; }, show: function (p) { return p.g; }, cls: 'y', sub: function (p) { return (p.ap || 0) + ' GAMES'; } },
      a: { n: 'ASSISTS', title: 'MOST ASSISTS', f: function (p) { return p.as > 0; }, v: function (p) { return p.as; }, show: function (p) { return p.as; }, cls: 'y', sub: function (p) { return (p.ap || 0) + ' GAMES'; } },
      ga: { n: 'GOALS + ASSISTS', title: 'GOALS + ASSISTS', f: function (p) { return (p.g || 0) + (p.as || 0) > 0; }, v: function (p) { return (p.g || 0) + (p.as || 0); }, show: function (p) { return (p.g || 0) + (p.as || 0); }, cls: 'y', sub: function (p) { return (p.g || 0) + ' G · ' + (p.as || 0) + ' A'; } },
      r: { n: 'RATING', title: 'TOP PERFORMERS (AVG RATING' + (minGames > 1 ? ', ' + minGames + '+ GAMES' : '') + ')', f: function (p) { return (p.rn || 0) >= minGames; }, v: function (p) { return p.rs / p.rn; }, show: function (p) { return (p.rs / p.rn).toFixed(2); }, clsf: function (p) { return mrCls(p.rs / p.rn); } },
      pp: { n: 'PASS %', title: 'BEST PASSING (' + minPass + '+ PASSES)', f: function (p) { return (p.pa || 0) >= minPass; }, v: function (p) { return p.pk / p.pa; }, show: function (p) { return pc(p.pk, p.pa) + '%'; }, cls: 'g', sub: function (p) { return p.pk + '/' + p.pa; } },
      cv: { n: 'GOALS PER SHOT', title: 'SHOT CONVERSION (' + minShots + '+ SHOTS)', f: function (p) { return (p.sh || 0) >= minShots && p.g > 0; }, v: function (p) { return p.g / p.sh; }, show: function (p) { return pc(p.g, p.sh) + '%'; }, cls: 'g', sub: function (p) { return p.g + ' FROM ' + p.sh + ' SHOTS'; } },
      ot: { n: 'SHOTS ON TARGET %', title: 'ON-TARGET % (' + minShots + '+ SHOTS)', f: function (p) { return (p.sh || 0) >= minShots; }, v: function (p) { return p.so / p.sh; }, show: function (p) { return pc(p.so, p.sh) + '%'; }, cls: 'g', sub: function (p) { return p.so + '/' + p.sh + ' SHOTS'; } },
      sh: { n: 'SHOTS', title: 'MOST SHOTS', f: function (p) { return p.sh > 0; }, v: function (p) { return p.sh; }, show: function (p) { return p.sh; }, cls: 'y', sub: function (p) { return (p.so || 0) + ' ON TARGET'; } }
    };
    add(h('div', { 'class': 'chips' }, Object.keys(STATS).map(function (k) { return btn(STATS[k].n, function () { replace('leaders', { lg: o.lg, mine: o.mine, stat: k }); }, k === stat ? 'on' : 'alt'); })));
    var st = STATS[stat] || STATS.g;
    var rows = pool.filter(st.f).sort(function (a, b) { return st.v(b) - st.v(a) || (b.ap || 0) - (a.ap || 0); }).slice(0, 25);
    add(h('div', { 'class': 'list' }, h('div', { 'class': 'c' }, st.title),
      rows.length ? rows.map(function (p, i) { return row(p, i, st.show(p), st.clsf ? st.clsf(p) : st.cls, st.sub ? st.sub(p) : null); }) : h('div', { 'class': 'dim' }, 'NOTHING TO SHOW YET')));
  };

  SCREENS.hub = function () {
    var S = G.S, c = G.userClub(), lg = G.userLeague();
    if (S.sacked) { replace('sacked'); return; }
    var pos = G.sortedTable(lg).indexOf(c.id) + 1, t = lg.table[c.id];
    add(h('div', { 'class': 'bar' }, h('h1', null, c.name), h('span', { 'class': 'c' }, G.dateOf() + (G.seasonOver() ? '' : ' · WK ' + S.week))),
      h('div', { 'class': 'bar small' }, h('span', null, 'SEASON ', h('span', { 'class': 'w' }, seasonName())),
        h('span', null, 'BANK ', h('span', { 'class': c.cash < 0 ? 'r' : 'w' }, money(c.cash))),
        h('span', null, 'BUDGET ', h('span', { 'class': 'w' }, money(c.budget))),
        h('span', null, lg.name + ' ', h('span', { 'class': 'y' }, t.p ? ord(pos) : '-')),
        h('span', null, 'BOARD ', h('span', { 'class': confCls(S.board.conf) }, confWord(S.board.conf)))));

    var main = h('div', { 'class': 'split' });
    var left = h('div', { 'class': 'list', style: 'gap:10px' });
    if (typeof REAL_SQUADS !== 'undefined' && REAL_SQUADS[c.name] && !c.squad.some(function (id) { return S.players[id].real; }))
      left.appendChild(h('div', { 'class': 'box', style: 'border-color:var(--red)' }, h('span', { 'class': 'r' }, 'OLD SAVE: '),
        'THIS GAME WAS STARTED BEFORE REAL PLAYERS WERE ADDED. TAP QUIT, THEN NEW GAME, FOR THE REAL SQUADS.'));
    if (G.windowOpen()) left.appendChild(h('div', { 'class': 'box small' + ((S.offers || []).length ? ' tapbox' : ''), style: 'border-color:var(--green)',
        onclick: function () { go('transfers', (S.offers || []).length ? 'offers' : 'buy'); } }, h('span', { 'class': 'g' }, 'TRANSFER WINDOW OPEN'),
      (S.offers || []).length ? h('span', { 'class': 'y' }, ' · ' + S.offers.length + ' OFFER' + (S.offers.length > 1 ? 'S' : '') + ' FOR YOUR PLAYERS - TAP TO SEE ►') : h('span', { 'class': 'dim' }, ' · TAP TO BUY ►')));
    else if (!G.seasonOver()) {
      var nw = G.WINDOWS.filter(function (w) { return w[0] > S.week; })[0], wk = nw ? nw[0] - S.week : G.WEEKS + G.PO_WEEKS - S.week + 1;
      left.appendChild(h('div', { 'class': 'box small' }, h('span', { 'class': 'dim' }, 'TRANSFER WINDOW SHUT · '),
        h('span', { 'class': 'y' }, (nw ? 'JANUARY' : 'SUMMER') + ' WINDOW OPENS IN ' + wk + (wk === 1 ? ' WEEK' : ' WEEKS'))));
    }
    if (S.jobOffer && S.jobOffer.until >= S.week) {
      var jc = club(S.jobOffer.club);
      left.appendChild(h('div', { 'class': 'box tapbox', style: 'border-color:var(--yellow)', onclick: function () { go('jobOffer'); } },
        h('span', { 'class': 'y' }, 'JOB OFFER! '), jc.name + ' (' + G.lgOf(jc).name + ') WANT YOU AS MANAGER · TAP TO VIEW ►'));
    }
    var exp = G.expiring(c);
    if (exp.length && !G.seasonOver()) left.appendChild(h('div', { 'class': 'box small', style: 'border-color:var(--orange)', onclick: function () { go('squad'); } },
      h('span', { 'class': 'o' }, exp.length + ' CONTRACT' + (exp.length > 1 ? 'S' : '') + ' ENDING THIS SEASON ►'), h('div', null, exp.slice(0, 4).map(function (p) { return p.n; }).join(', '))));
    if (G.seasonOver()) {
      left.appendChild(h('div', { 'class': 'box hl' }, h('h2', null, 'THE SEASON IS OVER'), h('p', null, 'YOU FINISHED ' + ord(pos) + ' IN THE ' + lg.name + '.')));
      var over = G.squadOver();
      if (over) left.appendChild(h('div', { 'class': 'box', style: 'border-color:var(--red)' },
        h('h2', { 'class': 'r' }, 'SELL ' + over + ' PLAYER' + (over > 1 ? 'S' : '') + ' FIRST'),
        h('p', { 'class': 'small' }, 'JOINING THIS SUMMER: ' + G.pendingSignings().map(function (p) { return p.n; }).join(', ') + '. THE SQUAD LIMIT IS ' + G.MAX_SQUAD + '. SELL OR RELEASE ' + over + ', OR ' + (over > 1 ? 'THE LOWEST RATED ARRIVALS GO' : 'THE LOWEST RATED ARRIVAL GOES') + ' BACK ON THE FREE TRANSFER LIST.'),
        btn('GO TO SQUAD', function () { go('squad'); }, 'go')));
      left.appendChild(btn(over ? 'END SEASON ANYWAY ►' : 'END OF SEASON ►', function () {
        if (over && this.dataset.sure !== '1') { this.dataset.sure = '1'; this.textContent = 'TAP AGAIN TO CONFIRM'; return; }
        var sm = G.endSeason(); autosave(); go('seasonEnd', sm);
      }, over ? 'danger' : 'go'));
    } else {
      var fx = G.nextUserFixture();
      if (fx) {
        var home = fx.f.h === c.id, opp = club(home ? fx.f.a : fx.f.h), olg = G.lgOf(opp), ot = olg.table[opp.id] || {};
        left.appendChild(h('div', { 'class': 'box hl' },
          h('div', { 'class': 'c small' }, 'NEXT MATCH · ' + fx.name + (fx.round ? ' · ' + fx.round : '')),
          h('div', { 'class': 'small y' }, (fx.mid ? 'MIDWEEK · ' : 'WEEKEND · ') + G.dateOf(S.week, null, true, !!fx.mid)),
          h('h2', { 'class': 'w' }, (home ? 'V ' : '@ ') + opp.name + (home ? ' (H)' : ' (A)')),
          h('div', { 'class': 'small' }, opp.league === 'EUR' ? (opp.country || 'EUROPE') + ' · ' : opp.league !== c.league ? olg.name + ' · ' : '',
            (ot.p ? ord(G.sortedTable(olg).indexOf(opp.id) + 1) + ' · ' : '') + stars(opp.str) + (ot.form ? ' · FORM ' + ot.form : ''))));
        var ap = G.assistantPick(c), mine = Math.round(G.strength(c, G.lineup(c)));
        if (ap.opp) left.appendChild(h('div', { 'class': 'box small tapbox', onclick: function () { go('tactics'); } }, h('span', { 'class': 'c' }, 'ASSISTANT: '),
          'THEY\'LL PLAY ' + MENT_NAME[ap.opp.plan.ment] + ', ' + PASS_NAME[ap.opp.plan.pass] + ', ' + PRESS_NAME[ap.opp.plan.press] + '. I\'D GO ' + MENT_NAME[ap.advice.ment] + ', ' + PASS_NAME[ap.advice.pass] + ', ' + PRESS_NAME[ap.advice.press] + '.' +
          (ap.rating > mine ? ' I\'VE ALSO GOT A STRONGER ' + ap.formation + ' XI (' + ap.rating + ' V ' + mine + ').' : '') + ' TAP TO SEE ►'));
        left.appendChild(h('div', { 'class': 'row-btns' }, btn('TEAM', function () { go('tactics'); }, 'alt'),
          btn('PLAY MATCH ►', function () { go('match', { h: fx.f.h, a: fx.f.a, comp: fx.comp, name: fx.name, round: fx.round, need: G.needsWinner(fx) }); }, 'go')));
      } else {
        left.appendChild(h('div', { 'class': 'box' }, h('h2', null, G.userFixtures().length ? 'ALL DONE THIS WEEK' : 'NO MATCH THIS WEEK')));
        left.appendChild(btn('NEXT WEEK ►', function () { var r = G.playWeek(); autosave(); if (G.S.sacked) { reset('sacked'); return; } go('results', r); }, 'go'));
      }
    }
    left.appendChild(h('div', { 'class': 'box small', onclick: function () { go('news'); } }, h('div', { 'class': 'c' }, 'LATEST NEWS ►'),
      S.news.slice(0, 3).map(function (n) { return h('div', null, '» ' + n.t); })));

    var menu = h('div', { 'class': 'grid' },
      btn('SQUAD', function () { go('squad'); }),
      btn('ACADEMY', function () { go('academy'); }),
      btn('TACTICS', function () { go('tactics'); }),
      btn('TRANSFERS', function () { go('transfers', 'buy'); }, (S.offers || []).length ? 'go' : ''),
      btn('TABLES', function () { go('table', c.league); }),
      btn('FIXTURES', function () { go('fixtures'); }),
      btn('CUPS', function () { go('cups'); }),
      btn('FINANCES', function () { go('finances'); }),
      btn('STADIUM', function () { go('stadium'); }),
      btn('BOARD', function () { go('board'); }),
      btn('HISTORY', function () { go('history'); }),
      btn('TOP PLAYERS', function () { go('leaders', { lg: c.league, mine: false }); }),
      btn('SAVE', function () { go('save'); }, 'alt'),
      btn('QUIT', function () { autosave(); reset('title'); }, 'alt'));
    main.appendChild(left); main.appendChild(menu);
    add(main);
  };
  function confWord(v) { return v >= 75 ? 'DELIGHTED' : v >= 55 ? 'HAPPY' : v >= 35 ? 'UNEASY' : v >= 18 ? 'UNHAPPY' : 'FURIOUS'; }
  function confCls(v) { return v >= 55 ? 'g' : v >= 35 ? 'y' : 'r'; }

  // ---------- after the final whistle ----------
  SCREENS.afterMatch = function (a) {
    if (!a.fx) { a.fx = G.nextUserFixture(); G.recordUserResult(a.fx, a.res); autosave(); }
    var fx = a.fx, f = fx.f, me = G.S.user, home = f.h === me, us = home ? f.hg : f.ag, them = home ? f.ag : f.hg;
    var won = f.win != null ? f.win === me : us > them, drew = f.win == null && us === them;
    sound(won ? 'win' : 'whistle');
    add(h('div', { 'class': 'c' }, fx.name + (fx.round ? ' · ' + fx.round : '')),
      h('h1', { 'class': won ? 'g' : drew ? 'y' : 'r' }, won ? 'VICTORY!' : drew ? 'A DRAW' : 'DEFEAT'),
      h('div', { 'class': 'box' }, h('div', { 'class': 'score' }, h('div', { 'class': 'right w' }, club(f.h).name), h('div', null, h('span', { 'class': 'big' }, f.hg + ' - ' + f.ag)), h('div', { 'class': 'w' }, club(f.a).name)),
        f.agg ? h('p', { 'class': 'center c' }, 'AGGREGATE ' + club(f.h).name + ' ' + f.agg[0] + '-' + f.agg[1] + ' ' + club(f.a).name + (f.pen ? '' : ' · ' + club(f.win).name + ' GO THROUGH')) : null,
        f.pen ? h('p', { 'class': 'center y' }, club(f.win).name + ' WIN ' + Math.max(f.pens[0], f.pens[1]) + '-' + Math.min(f.pens[0], f.pens[1]) + ' ON PENALTIES') : null,
        a.res.et ? h('p', { 'class': 'center c small' }, 'AFTER EXTRA TIME') : null,
        a.res.crowd ? h('p', { 'class': 'center small' }, 'CROWD: ' + a.res.crowd.toLocaleString('en-GB')) : null),
      eventList(a.res.ev, club(f.h), club(f.a)),
      a.res.stats ? (function () { var b = h('div', { 'class': 'mstats box full' }); drawStats(b, a.res.stats, matchKits(club(f.h), club(f.a))); return b; })() : null,
      a.res.mom && plr(a.res.mom.id) ? h('div', { 'class': 'box center' }, h('span', { 'class': 'c' }, 'MAN OF THE MATCH: '), h('span', { 'class': 'y' }, plr(a.res.mom.id).n + ' ' + a.res.mom.r.toFixed(1)),
        h('span', { 'class': 'dim' }, ' (' + club(a.res.hx.indexOf(a.res.mom.id) >= 0 ? f.h : f.a).name + ')')) : null,
      a.res.mr ? h('div', { 'class': 'list small' }, h('div', { 'class': 'c small' }, 'YOUR PLAYERS · MATCH RATING · FITNESS NOW'),
        (home ? a.res.hx : a.res.ax).map(function (id) { return plr(id); }).filter(Boolean).sort(function (x, y) { return a.res.mr[y.id] - a.res.mr[x.id]; }).map(function (p) {
          return h('div', { 'class': 'item' }, h('span', { 'class': 'pos pos' + p.p }, G.posOf(p)), h('span', { 'class': 'grow' }, p.n),
            h('span', { 'class': 'cf ' + fitCls(fitOf(p)) }, fitOf(p) + '%'), h('span', { 'class': 'num cr ' + mrCls(a.res.mr[p.id]) }, a.res.mr[p.id].toFixed(1)));
        })) : null,
      btn('CONTINUE ►', function () {
        if (G.nextUserFixture()) { reset('hub'); return; }
        var r = G.playWeek(); autosave();
        if (G.S.sacked) { reset('sacked'); return; }
        replace('results', r);
      }, 'go'));
  };

  // ---------- penalty shoot-out: you pick the takers, then watch it kick by kick ----------
  SCREENS.shootout = function (a) {
    var res = a.res, me = G.S.user, u = res.h === me ? 0 : 1, ids = [res.h, res.a], keepers = a.keepers;
    function sho(id) { return G.skill(plr(id), 'sh'); }
    function sn(id) { var p = plr(id); return p.n.split(' ').slice(1).join(' ') || p.n; }
    function byShoot(l) { return l.slice().sort(function (x, y) { return sho(y) - sho(x); }); }
    var pool = a.pools[u].filter(plr), need = Math.min(5, pool.length), chosen = [], box = h('div');
    add(h('div', { 'class': 'c center small' }, (a.name || '') + (a.round ? ' · ' + a.round : '')), h('h1', { 'class': 'y' }, 'PENALTY SHOOT-OUT'), box);
    function pick() {
      box.innerHTML = '';
      box.appendChild(h('p', { 'class': 'center' }, 'PICK YOUR ' + need + ' TAKERS IN ORDER. TAP TO ADD, TAP AGAIN TO REMOVE. THE NUMBER IS SHOOTING SKILL.'));
      var l = h('div', { 'class': 'list' });
      byShoot(pool).forEach(function (id) {
        var p = plr(id), k = chosen.indexOf(id);
        l.appendChild(h('div', { 'class': 'item' + (k >= 0 ? ' me' : ''), onclick: function () { if (k >= 0) chosen.splice(k, 1); else if (chosen.length < need) chosen.push(id); pick(); } },
          h('span', { 'class': 'pos pos' + p.p }, G.posOf(p)), h('span', { 'class': 'grow' }, p.n), h('span', { 'class': 'dim' }, 'SHO '), h('span', { 'class': 'num ' + mrCls(sho(id) / 10) }, String(sho(id))),
          h('span', { 'class': 'y', style: 'width:1.6em;text-align:right' }, k >= 0 ? String(k + 1) : '')));
      });
      box.appendChild(h('div', { 'class': 'row-btns' }, btn('BEST ' + need, function () { chosen = byShoot(pool).slice(0, need); pick(); }, 'alt'), btn('START ►', start, 'go', chosen.length !== need)));
      box.appendChild(l);
    }
    function start() {
      var orders = []; orders[u] = chosen.concat(byShoot(pool).filter(function (id) { return chosen.indexOf(id) < 0; }));
      orders[1 - u] = byShoot(a.pools[1 - u].filter(plr));
      var first = Math.random() < 0.5 ? 0 : 1, sc = [0, 0], taken = [0, 0], kicks = [], winner = null;
      function prob(t, kid) { var kp = plr(keepers[1 - t]); return Math.max(0.5, Math.min(0.92, 0.75 + (sho(kid) - 70) / 220 - (kp ? G.skill(kp, 'gk') - 70 : 0) / 420)); }
      function decided() {
        if (taken[0] <= 5 && taken[1] <= 5) return sc[0] > sc[1] + (5 - taken[1]) || sc[1] > sc[0] + (5 - taken[0]);
        return taken[0] === taken[1] && sc[0] !== sc[1];
      }
      for (var rnd = 0; rnd < 40 && winner == null; rnd++) {
        [first, 1 - first].forEach(function (t) {
          if (winner != null) return;
          var kid = orders[t][taken[t] % orders[t].length], goal = Math.random() < prob(t, kid);
          kicks.push({ t: t, r: taken[t], id: kid, goal: goal, how: goal ? 'goal' : Math.random() < 0.65 ? 'save' : 'miss', k: keepers[1 - t] });
          taken[t]++; if (goal) sc[t]++;
          if (decided()) winner = sc[0] > sc[1] ? 0 : 1;
        });
      }
      if (winner == null) winner = sc[0] >= sc[1] ? 0 : 1;
      run(kicks, sc, winner, first);
    }
    function run(kicks, fin, winner, first) {
      box.innerHTML = '';
      var s = [0, 0], s0 = h('span', { 'class': 'big' }, '0'), s1 = h('span', { 'class': 'big' }, '0'), msg = h('div', { 'class': 'center y', style: 'min-height:2.4em' }, club(ids[first]).name + ' WIN THE TOSS AND GO FIRST'), rows = {}, tbl = h('div', { 'class': 'list small' }), ctl = h('div', { 'class': 'row-btns' });
      box.appendChild(h('div', { 'class': 'score' }, h('div', { 'class': 'right ' + (u === 0 ? 'y' : 'w') }, club(ids[0]).name), h('div', null, s0, ' - ', s1), h('div', { 'class': u === 1 ? 'y' : 'w' }, club(ids[1]).name)));
      box.appendChild(msg); box.appendChild(tbl); box.appendChild(ctl);
      function cell(k) {
        if (!rows[k.r]) { rows[k.r] = [h('span', { 'class': 'grow right' }), h('span', { 'class': 'grow' })]; tbl.appendChild(h('div', { 'class': 'item' }, rows[k.r][0], h('span', { 'class': 'dim', style: 'width:1.6em;text-align:center' }, String(k.r + 1)), rows[k.r][1])); }
        return rows[k.r][k.t];
      }
      function show(k, done) {
        var c = cell(k), nm = sn(k.id);
        if (!done) { c.className = (c.className.split(' ')[0] === 'grow' ? 'grow' : 'grow') + (k.t === 0 ? ' right' : '') + ' y'; c.textContent = nm + ' ...'; msg.className = 'center y'; msg.textContent = nm.toUpperCase() + ' STEPS UP...'; sound('kick'); return; }
        c.className = 'grow' + (k.t === 0 ? ' right' : '') + (k.goal ? ' g' : ' r');
        c.textContent = nm + (k.goal ? ' ✓' : ' ✗');
        if (k.goal) { s[k.t]++; sound('goal'); } else sound('whistle');
        s0.textContent = s[0]; s1.textContent = s[1];
        msg.className = 'center ' + (k.goal ? 'g' : 'r');
        msg.textContent = k.goal ? 'GOAL! ' + nm.toUpperCase() + ' SCORES' : k.how === 'save' ? 'SAVED BY ' + sn(k.k).toUpperCase() + '!' : nm.toUpperCase() + ' MISSES!';
      }
      function finishUp() {
        msg.className = 'center y'; msg.textContent = club(ids[winner]).name + ' WIN ' + Math.max(fin[0], fin[1]) + '-' + Math.min(fin[0], fin[1]) + ' ON PENALTIES';
        ctl.innerHTML = '';
        ctl.appendChild(btn('CONTINUE ►', function () { res.pen = winner === 0 ? 'h' : 'a'; res.pens = [fin[0], fin[1]]; replace('afterMatch', { res: res }); }, 'go'));
      }
      var skipB = btn('SKIP', function () { clearTimers(); while (i < kicks.length) { show(kicks[i], false); show(kicks[i], true); i++; } finishUp(); }, 'alt');
      ctl.appendChild(skipB);
      var i = 0;
      function next() {
        if (i >= kicks.length) { finishUp(); return; }
        var k = kicks[i]; show(k, false);
        timers.push(setTimeout(function () { show(k, true); i++; timers.push(setTimeout(next, 1100)); }, 1100));
      }
      timers.push(setTimeout(next, 1500));
    }
    pick();
  };

  SCREENS.results = function (r) {
    var lg = G.userLeague();
    add(h('div', { 'class': 'topbar' }, h('h2', null, 'RESULTS · WEEK ' + (G.S.week - 1) + ' · ' + G.dateOf(G.S.week - 1))));
    if (r.cups.length) {
      add(h('div', { 'class': 'c small' }, 'YOUR CUP TIES'));
      add(h('div', { 'class': 'list' }, r.cups.map(function (x) {
        var win = x.f.win === G.S.user;
        return h('div', { 'class': 'item me' }, h('span', { 'class': 'c small', style: 'width:5.2em' }, G.dateOf(G.S.week - 1, null, true, true)), h('span', { 'class': 'grow' }, G.CUPS[x.comp].name + ' ' + x.round + ': ' + club(x.f.h).name + ' ' + x.f.hg + '-' + x.f.ag + ' ' + club(x.f.a).name + (x.f.pen ? ' (PENS)' : '')),
          h('span', { 'class': win ? 'g' : 'r' }, win ? 'THROUGH' : 'OUT'));
      })));
    }
    if (r.league.length) {
      add(h('div', { 'class': 'c small' }, lg.name));
      var l = h('div', { 'class': 'list' });
      r.league.forEach(function (x) {
        var me = x.f.h === G.S.user || x.f.a === G.S.user;
        l.appendChild(h('div', { 'class': 'item' + (me ? ' me' : '') },
          h('span', { 'class': 'grow right' }, club(x.f.h).name), h('span', { 'class': 'w', style: 'width:3em;text-align:center' }, x.f.hg + '-' + x.f.ag), h('span', { 'class': 'grow' }, club(x.f.a).name)));
      });
      add(l);
    }
    if (!r.league.length && !r.cups.length) add(h('p', null, 'A QUIET WEEK.'));
    add(h('div', { 'class': 'row-btns' }, btn('TABLE', function () { replace('table', lg.id); }, 'alt'), btn('CONTINUE ►', function () { reset('hub'); }, 'go')));
  };

  var ROLE_NAME = { GK: 'GOALKEEPER', LB: 'LEFT BACK', CB: 'CENTRE BACK', RB: 'RIGHT BACK', DM: 'DEFENSIVE MIDFIELD', CM: 'CENTRAL MIDFIELD', AM: 'ATTACKING MIDFIELD',
    LM: 'LEFT MIDFIELD', RM: 'RIGHT MIDFIELD', LW: 'LEFT WING', ST: 'STRIKER', RW: 'RIGHT WING' };
  // form: season average match rating, and the last 5 games as coloured blocks (oldest first)
  function avgOf(p) { return p.rn ? p.rs / p.rn : null; }
  function formBlocks(p) {
    var lf = p.lf || [];
    // the actual ratings, oldest first, e.g. 6 7 8 6 7
    return h('span', { 'class': 'form5' }, [0, 1, 2, 3, 4].map(function (i) {
      var v = lf[lf.length - 5 + i];
      return h('i', { 'class': v == null ? 'none' : mrCls(v) }, v == null ? '-' : String(Math.round(v)));
    }));
  }
  function formLine(p) {
    var a = avgOf(p);
    return h('span', { 'class': 'small fl' }, h('br'), h('span', { 'class': 'dim' }, 'AVG '), h('span', { 'class': a != null ? mrCls(a) : 'dim' }, a != null ? a.toFixed(1) : '-'), h('span', { 'class': 'dim' }, ' · '), formBlocks(p));
  }
  function fitOf(p) { return p.fit == null ? 100 : Math.round(p.fit); }
  function fitCls(f) { return f >= 85 ? 'g' : f >= 65 ? 'y' : 'r'; }
  function mrCls(v) { return v >= 7.5 ? 'g' : v >= 6.5 ? 'w' : v >= 5.8 ? 'y' : 'r'; }
  var MENT_OPTS = [[-1, 'DEFEND'], [0, 'BALANCED'], [1, 'ATTACK']], PASS_OPTS = [['short', 'POSSESSION'], ['mixed', 'MIXED'], ['long', 'LONG BALL'], ['counter', 'COUNTER']];
  var PRESS_OPTS = [['low', 'LOW BLOCK'], ['mid', 'MID BLOCK'], ['high', 'HIGH PRESS']];
  var MENT_NAME = { '-1': 'DEFEND', '0': 'BALANCED', '1': 'ATTACK' }, PASS_NAME = { short: 'POSSESSION', mixed: 'MIXED', long: 'LONG BALL', counter: 'COUNTER' }, PRESS_NAME = { low: 'LOW BLOCK', mid: 'MID BLOCK', high: 'HIGH PRESS' };
  var TACTIC_HELP = {
    ment: { '-1': 'DEFEND: SIT DEEP, HARDER TO SCORE AGAINST, FEWER CHANCES.', '0': 'BALANCED: NO RISKS EITHER WAY.', '1': 'ATTACK: MORE MEN FORWARD, MORE GOALS BOTH ENDS, MORE TIRING.' },
    pass: { short: 'POSSESSION: SAFE SHORT PASSES, KEEP THE BALL.', mixed: 'MIXED: A BIT OF EVERYTHING.', long: 'LONG BALL: QUICK BALLS FORWARD, SUITS FAST STRIKERS.',
      counter: 'COUNTER: WIN IT BACK AND BREAK FAST INTO SPACE - DEADLY AGAINST TEAMS THAT PUSH UP.' },
    press: { low: 'LOW BLOCK: EVERYONE BEHIND THE BALL. HARD TO BREAK DOWN, BUT THEY HAVE THE BALL MORE. LESS TIRING.',
      mid: 'MID BLOCK: PRESS IN MIDFIELD, NORMAL SHAPE.', high: 'HIGH PRESS: HUNT THE BALL IN THEIR HALF. WIN IT HIGH UP, BUT A BALL OVER THE TOP CAN CATCH YOU OUT. VERY TIRING, MORE FOULS.' }
  };
  function tacticChips(ment, pass, set, press) {
    return h('div', null,
      h('div', { 'class': 'small c' }, 'MENTALITY'),
      h('div', { 'class': 'chips wrap' }, MENT_OPTS.map(function (o) { return btn(o[1], function () { set(o[0], null, null); }, o[0] === ment ? 'on' : 'alt'); })),
      h('div', { 'class': 'small c' }, 'IN POSSESSION'),
      h('div', { 'class': 'chips wrap' }, PASS_OPTS.map(function (o) { return btn(o[1], function () { set(null, o[0], null); }, o[0] === pass ? 'on' : 'alt'); })),
      h('div', { 'class': 'small c' }, 'OUT OF POSSESSION'),
      h('div', { 'class': 'chips wrap' }, PRESS_OPTS.map(function (o) { return btn(o[1], function () { set(null, null, o[0]); }, o[0] === (press || 'mid') ? 'on' : 'alt'); })),
      h('div', { 'class': 'small dim' }, TACTIC_HELP.ment[ment] + ' ' + TACTIC_HELP.pass[pass] + ' ' + TACTIC_HELP.press[press || 'mid']));
  }
  // ---------- tactics board: tap a player, then another, to swap them ----------
  SCREENS.tactics = function () {
    var c = G.userClub();
    if (!c.xi || c.xi.length !== 11) c.xi = G.lineup(c).slice();
    var sel = null, drag = null;
    var board = h('div', { 'class': 'board' }), side = h('div', { 'class': 'list reserves' });
    var info = h('div', { 'class': 'small c' });
    var benchBox = h('div', { 'class': 'list reserves benchl' });
    var area = h('div', { 'class': 'split tsplit' }, board, h('div', null, benchBox, h('div', { 'class': 'c small' }, 'RESERVES'), side));
    var chips = h('div', { 'class': 'chips' }), style = h('div');
    var asst = h('div', { 'class': 'box asst' });
    add(topbar('TACTICS'), asst, chips, style, info,
      area,
      h('div', { 'class': 'row-btns' }, btn('DONE', back, 'go')));
    // keep the same players but put each in the best slot for the new shape
    function fitToSlots(ids) { return G.arrange(ids, c.formation); }
    // swap any two players between the team, the subs bench and the reserves
    function swap(a, b) {
      if (a === b) return;
      var bn = G.benchFor(c, c.xi);                       // the bench as it stands (your picks + assistant's)
      var where = function (id) { return c.xi.indexOf(id) >= 0 ? 'xi' : bn.indexOf(id) >= 0 ? 'bench' : 'res'; };
      var wa = where(a), wb = where(b), pa = plr(a), pb = plr(b);
      if (wa === 'res' && wb === 'res') return;
      var bad = function (p, w) { return w === 'res' && (p.inj > 0 || p.ban > 0); };
      if (bad(pa, wa) || bad(pb, wb)) { info.textContent = 'INJURED OR SUSPENDED PLAYERS CAN\'T BE PICKED.'; info.className = 'small r'; return; }
      var ia = c.xi.indexOf(a), ib = c.xi.indexOf(b), ja = bn.indexOf(a), jb = bn.indexOf(b);
      if (ia >= 0) c.xi[ia] = b; if (ib >= 0) c.xi[ib] = a;
      if (ja >= 0) bn[ja] = b; if (jb >= 0) bn[jb] = a;
      c.bench = bn.filter(function (id) { return c.xi.indexOf(id) < 0; });   // once you touch the bench it's yours
      autosave();
    }
    function tap(id) {
      if (sel == null) { sel = id; draw(); return; }
      if (sel === id) { sel = null; draw(); return; }
      swap(sel, id); sel = null; draw();
    }
    function draw() {
      var ap = G.assistantPick(c), cur = Math.round(G.strength(c, c.xi));
      asst.innerHTML = '';
      asst.appendChild(h('div', { 'class': 'c' }, 'YOUR ASSISTANT MANAGER SAYS:'));
      // scouting report on the next opponent
      if (ap.opp) {
        var oc = club(ap.opp.club), pl = ap.opp.plan;
        asst.appendChild(h('div', { 'class': 'small' }, h('span', { 'class': 'y' }, 'NEXT: ' + oc.name + (ap.opp.home ? ' (A)' : ' (H)') + ' · RATING ' + ap.opp.rating)));
        asst.appendChild(h('div', { 'class': 'small' }, '» THEY\'LL PLAY ' + pl.formation + ': ' + MENT_NAME[pl.ment] + ', ' + PASS_NAME[pl.pass] + ', ' + PRESS_NAME[pl.press] + '.'));
        asst.appendChild(h('div', { 'class': 'small' }, '» WATCH ' + ap.opp.key + '.' + (ap.opp.quick ? ' THEIR FORWARDS ARE QUICK.' : '')));
      }
      ap.notes.forEach(function (n) { asst.appendChild(h('div', { 'class': 'small' }, '» ' + n)); });
      asst.appendChild(h('div', { 'class': 'bar small' }, h('span', null, 'HIS ' + ap.formation + ' XI: ', h('span', { 'class': 'y' }, 'RATING ' + ap.rating)), h('span', null, 'YOURS: ', h('span', { 'class': 'w' }, 'RATING ' + cur))));
      var tbtns = h('div', { 'class': 'row-btns' }, btn(ap.rating > cur ? 'USE HIS TEAM' : 'YOUR TEAM IS AS GOOD AS HIS', function () { c.xi = ap.xi.slice(); autosave(); draw(); }, ap.rating > cur ? 'go' : 'alt', ap.rating <= cur));
      if (ap.advice) {
        var ad = ap.advice, same = (c.ment || 0) === ad.ment && (c.pass || 'mixed') === ad.pass && (c.press || 'mid') === ad.press;
        asst.appendChild(h('div', { 'class': 'small' }, h('span', { 'class': 'c' }, 'HOW I\'D PLAY IT: '), h('span', { 'class': 'y' }, MENT_NAME[ad.ment] + ' · ' + PASS_NAME[ad.pass] + ' · ' + PRESS_NAME[ad.press])));
        ad.why.forEach(function (w) { asst.appendChild(h('div', { 'class': 'small dim' }, '  - ' + w)); });
        tbtns.appendChild(btn(same ? 'TACTICS MATCH HIS' : 'USE HIS TACTICS', function () { c.ment = ad.ment; c.pass = ad.pass; c.press = ad.press; autosave(); draw(); }, same ? 'alt' : 'go', same));
      }
      asst.appendChild(tbtns);
      chips.innerHTML = '';
      Object.keys(G.FORMATIONS).forEach(function (f) {
        chips.appendChild(btn(f, function () { c.formation = f; c.xi = fitToSlots(c.xi); autosave(); draw(); }, f === c.formation ? 'on' : 'alt'));
      });
      style.innerHTML = '';
      style.appendChild(tacticChips(c.ment || 0, c.pass || 'mixed', function (mt, ps, pr) { if (mt != null) c.ment = mt; if (ps) c.pass = ps; if (pr) c.press = pr; autosave(); draw(); }, c.press || 'mid'));
      var slots = G.slotList(c.formation), roles = G.roleList(c.formation), lineX = { G: 9, D: 28, M: 51, F: 75 }, cnt = {}, idx = {};
      var RDX = { DM: -8, AM: 9, LM: 4, RM: 4, LW: -3, RW: -3 };
      slots.forEach(function (s, i) { if ('LR'.indexOf(roles[i][0]) < 0) cnt[s] = (cnt[s] || 0) + 1; });
      board.innerHTML = '';
      board.appendChild(h('div', { 'class': 'bline half' })); board.appendChild(h('div', { 'class': 'bline box' }));
      var tot = 0;
      c.xi.forEach(function (id, i) {
        var s = slots[i], ro = roles[i], p = plr(id), across;
        var along = lineX[s] + (RDX[ro] || 0);
        if (ro[0] === 'L' && ro !== 'LB' || ro === 'LB') across = 10; else if (ro[0] === 'R') across = 90;
        else { idx[s] = (idx[s] || 0) + 1; var lo = cnt[s] === 2 ? 31 : cnt[s] === 3 ? 25 : 14; across = cnt[s] === 1 ? 50 : lo + (100 - 2 * lo) * (idx[s] - 1) / (cnt[s] - 1); }
        var r = Math.round(G.eff(p, s, ro)); tot += r;
        board.appendChild(h('div', { 'class': 'tok' + (sel === id ? ' sel' : '') + (G.roleFit(p, ro) < 0.97 ? ' off' : ''), 'data-pid': id,
            style: '--along:' + along + '%;--across:' + across + '%' },
          h('span', { 'class': 'pos' + s }, ro + (G.posOf(p) !== ro ? ' (' + G.posOf(p) + ')' : '')), h('span', { 'class': 'tn' }, surname(p.n) || p.n),
          h('span', { 'class': 'ta' }, h('b', null, r), ' ', h('i', null, p.a + 'Y'), fitOf(p) < 100 ? h('i', { 'class': fitCls(fitOf(p)) }, ' ' + fitOf(p) + '%') : null),
          h('span', { 'class': 'tf' }, avgOf(p) != null ? h('i', { 'class': mrCls(avgOf(p)) }, avgOf(p).toFixed(1) + ' ') : null, formBlocks(p))));
      });
      info.className = 'small c';
      info.textContent = 'TEAM RATING ' + Math.round(tot / 11) + ' · TAP A PLAYER, THEN ANOTHER TO SWAP THEM - WORKS FOR THE TEAM, SUBS BENCH AND RESERVES. ORANGE = OUT OF POSITION (HIS OWN POSITION IN BRACKETS).';
      // substitutes' bench: your picks (B), with the assistant filling any empty places
      c.bench = (c.bench || []).filter(function (id) { var p = plr(id); return p && p.c === c.id && c.xi.indexOf(id) < 0; });
      var shown = G.benchFor(c, c.xi);
      benchBox.innerHTML = '';
      benchBox.appendChild(h('div', { 'class': 'bar small' }, h('span', { 'class': 'c' }, 'SUBS BENCH (' + shown.length + '/' + G.benchSize(c) + ')'),
        h('span', null, btn('LET ASSISTANT PICK', function () { c.bench = []; autosave(); draw(); }, 'alt mini'))));
      shown.slice().sort(function (a, b) { return byPos(plr(a), plr(b)); }).forEach(function (id) {
        var p = plr(id), picked = c.bench.indexOf(id) >= 0;
        benchBox.appendChild(h('div', { 'class': 'item' + (sel === id ? ' sel' : ''), 'data-pid': id },
          h('span', { 'class': 'pos pos' + p.p }, G.posOf(p)), h('span', { 'class': 'grow' }, p.n, picked ? null : h('span', { 'class': 'small dim' }, ' (ASSISTANT)'), formLine(p)),
          h('span', { 'class': 'small dim' }, p.a + 'Y'), h('span', { 'class': 'small ' + fitCls(fitOf(p)) }, fitOf(p) + '%'), h('span', { 'class': 'num w' }, p.r)));
      });
      side.innerHTML = '';
      c.squad.filter(function (id) { return c.xi.indexOf(id) < 0 && shown.indexOf(id) < 0; }).map(plr)
        .sort(byPos)
        .forEach(function (p) {
          side.appendChild(h('div', { 'class': 'item' + (sel === p.id ? ' sel' : ''), 'data-pid': p.id },
            h('span', { 'class': 'pos pos' + p.p }, G.posOf(p)), h('span', { 'class': 'grow' }, p.n, formLine(p)),
            h('span', { 'class': 'small dim' }, p.a + 'Y'),
            p.inj > 0 ? h('span', { 'class': 'r small' }, 'INJ') : p.ban > 0 ? h('span', { 'class': 'r small' }, 'BAN') : h('span', { 'class': 'small ' + fitCls(fitOf(p)) }, fitOf(p) + '%'), h('span', { 'class': 'num w' }, p.r),
            null));
        });
    }
    // tapping (a moving finger is a scroll, not a tap)
    function pidAt(x, y) { var e = document.elementFromPoint(x, y); while (e && !(e.dataset && e.dataset.pid)) e = e.parentElement; return e ? +e.dataset.pid : null; }
    area.addEventListener('pointerdown', function (e) {
      if (e.target.closest && e.target.closest('[data-bench]')) return;      // the +/− bench buttons
      var id = pidAt(e.clientX, e.clientY); if (id == null) return;
      drag = { id: id, x: e.clientX, y: e.clientY, moved: false, ghost: null };
    });
    area.addEventListener('pointermove', function (e) {
      if (!drag) return;
      // a finger that moves is scrolling the page, not picking a player (no dragging - tap one, then the other)
      if (!drag.moved && Math.hypot(e.clientX - drag.x, e.clientY - drag.y) > 10) drag.moved = true;
    });
    function end(e) {
      if (!drag) return;
      var d = drag; drag = null;
      if (d.ghost) d.ghost.remove();
      if (!d.moved) tap(d.id);
    }
    area.addEventListener('pointerup', end);
    area.addEventListener('pointercancel', function () { if (drag && drag.ghost) drag.ghost.remove(); drag = null; });
    draw();
  };

  // ---------- match: stick figures on a pitch ----------
  var ACTION_MS = 750;                    // 160 actions x 0.75s = 2 minutes
  // ---- kits: each club plays in its own colours (shirt, shorts, stripes, away shirt); the away side changes if they clash ----
  var KC = { r: '#ff3333', b: '#3f5fff', n: '#2a3f99', s: '#88ccff', w: '#ffffff', k: '#222222', c: '#a8325e', y: '#ffee33', a: '#ffaa22', o: '#ff9933', g: '#2fbf5a', p: '#aa66ff', pk: '#ff88bb', br: '#a87a44', gy: '#bbbbbb', cb: '#b0306a' };
  var KITS = {
    // England: shirt / shorts / stripe colour / away shirt  ('-' = no stripes)
    'arsenal': 'r w - y', 'liverpool': 'r r - g', 'manchester city': 's w - c', 'chelsea': 'b b - y', 'newcastle united': 'w k k y', 'aston villa': 'c w - s',
    'manchester united': 'r w - k', 'tottenham hotspur': 'w n - n', 'brighton': 'b w w y', 'crystal palace': 'r b b w', 'nottingham forest': 'r w - n', 'bournemouth': 'r k k s',
    'brentford': 'r k w y', 'fulham': 'w k - k', 'everton': 'b w - y', 'leeds united': 'w w - y', 'sunderland': 'r k w n', 'coventry city': 's s - c', 'ipswich town': 'b w - y', 'hull city': 'a k k w',
    'west ham united': 'c w - s', 'burnley': 'c w - s', 'wolves': 'a k - n', 'southampton': 'r k w n', 'sheffield united': 'r k w y', 'middlesbrough': 'r w - n', 'norwich city': 'y g - g',
    'west brom': 'n w w y', 'watford': 'y r - k', 'bristol city': 'r w - n', 'wrexham': 'r w - y', 'birmingham city': 'b w - y', 'stoke city': 'r w w n', 'swansea city': 'w w - k',
    'millwall': 'n w - y', 'blackburn rovers': 'b w w y', 'derby county': 'w k - r', 'preston north end': 'w n - r', 'qpr': 'b w w y', 'portsmouth': 'b w - y', 'charlton athletic': 'r w - y',
    'cardiff city': 'b w - y', 'lincoln city': 'r k w y', 'bolton wanderers': 'w n - r', 'leicester city': 'b w - y', 'oxford united': 'y n - b', 'luton town': 'o w - n', 'huddersfield town': 'b w w y',
    'stockport county': 'b w - y', 'sheffield wednesday': 'b k w y', 'wigan athletic': 'b b - w', 'plymouth argyle': 'g w - y', 'wycombe wanderers': 's n - y', 'reading': 'b w w y',
    'barnsley': 'r w - y', 'blackpool': 'o w - n', 'bradford city': 'c k a w', 'leyton orient': 'r w - y', 'peterborough united': 'b w - y', 'mansfield town': 'a b b w', 'stevenage': 'w r - b',
    'doncaster rovers': 'r w - y', 'afc wimbledon': 'b y - w', 'mk dons': 'w w - r', 'burton albion': 'a k k w', 'bromley': 'k w - y', 'cambridge united': 'a k - w', 'notts county': 'w k k y',
    'rotherham united': 'r w - y', 'exeter city': 'r w w y', 'port vale': 'w k - r', 'northampton town': 'c w - y', 'chesterfield': 'b w - y', 'walsall': 'r w - y', 'salford city': 'r w - y',
    'swindon town': 'r w - y', 'grimsby town': 'w k k y', 'gillingham': 'b b - y', 'crewe alexandra': 'r w - y', 'bristol rovers': 'b w w y', 'colchester united': 'b w w y', 'fleetwood town': 'r w - y',
    'shrewsbury town': 'b a - y', 'oldham athletic': 'b b - y', 'york city': 'r b - w', 'rochdale': 'b b - y', 'barnet': 'a k - w', 'tranmere rovers': 'w w - b', 'crawley town': 'r r - y',
    'cheltenham town': 'r w w y', 'newport county': 'a k - w', 'accrington stanley': 'r w - y',
    // Spain
    'real madrid': 'w w - n', 'barcelona': 'cb n b y', 'atlético madrid': 'r b w n', 'athletic club': 'r k w y', 'villarreal': 'y y - n', 'real betis': 'g w w y', 'real sociedad': 'b b w y', 'valencia': 'w k - o',
    'celta vigo': 's s - n', 'sevilla': 'w w - r', 'osasuna': 'r n - y', 'rayo vallecano': 'w w - r', 'getafe': 'b b - y', 'espanyol': 'b w w y', 'alavés': 'b w w y', 'elche': 'w g - r',
    'levante': 'c n b y', 'racing santander': 'g w - y', 'deportivo la coruña': 'b w w y', 'málaga': 's w - y', 'girona': 'r b - y', 'mallorca': 'r k - y', 'oviedo': 'b b - y', 'almería': 'r w w y',
    'las palmas': 'y b - n', 'granada': 'r w w y', 'sporting gijón': 'r w w y', 'valladolid': 'w p - y', 'cádiz': 'y b - w', 'eibar': 'b b c y', 'leganés': 'b w w y', 'castellón': 'w k k y',
    'burgos': 'w k - r', 'albacete': 'w w - r', 'córdoba': 'g w - y', 'tenerife': 'w b - y', 'andorra': 'b b - y', 'eldense': 'b b - y', 'sabadell': 'b w w y', 'ceuta': 'w k - r',
    'real sociedad b': 'b b w y', 'celta fortuna': 's s - n',
    // Italy
    'inter': 'b k k y', 'napoli': 's w - n', 'juventus': 'w k k y', 'milan': 'r w k w', 'atalanta': 'b k k w', 'roma': 'c w - w', 'lazio': 's w - y', 'fiorentina': 'p w - w', 'bologna': 'r b b w',
    'como': 'b b - y', 'torino': 'c w - y', 'udinese': 'w k k y', 'genoa': 'r n n w', 'sassuolo': 'g k k w', 'parma': 'w w - y', 'cagliari': 'r b b w', 'lecce': 'y r r w', 'venezia': 'k k - o',
    'frosinone': 'y b - w', 'monza': 'r w - w', 'hellas verona': 'y b - w', 'pisa': 'k b b w', 'cremonese': 'gy r r y', 'palermo': 'pk k - w', 'sampdoria': 'b w - y', 'modena': 'y b b w',
    'empoli': 'b b - y', 'catanzaro': 'y r r w', 'cesena': 'w k - y', 'südtirol': 'w r - y', 'padova': 'w r - y', 'avellino': 'g w - y', 'mantova': 'r w - y', 'juve stabia': 'y b - w',
    'benevento': 'r y y w', 'carrarese': 'y b - w', 'vicenza': 'r w - y', 'ascoli': 'w k k y', 'arezzo': 'c w - y', 'virtus entella': 'w b - y',
    // Germany
    'bayern munich': 'r w - n', 'borussia dortmund': 'y k - k', 'bayer leverkusen': 'r k - w', 'rb leipzig': 'w r - n', 'eintracht frankfurt': 'k r - w', 'stuttgart': 'w r - n', 'freiburg': 'r k - w',
    'hoffenheim': 'b b - w', 'borussia m\'gladbach': 'w g - k', 'mainz': 'r w - w', 'werder bremen': 'g w - w', 'union berlin': 'r w - w', 'augsburg': 'r g w w', 'köln': 'w r - r',
    'hamburg': 'w b - k', 'schalke 04': 'b w - w', 'elversberg': 'w k - r', 'paderborn': 'b k - w', 'wolfsburg': 'g w - w', 'st. pauli': 'br w - w', 'heidenheim': 'r b b w', 'hertha bsc': 'b w - w',
    'hannover 96': 'r k - w', 'vfl bochum': 'b w - w', 'nürnberg': 'r k - w', 'kaiserslautern': 'r w - w', 'darmstadt 98': 'b w - w', 'magdeburg': 'b w - w', 'holstein kiel': 'b w w y',
    'arminia bielefeld': 'b w - w', 'karlsruher sc': 'b w - w', 'greuther fürth': 'w g - k', 'eintracht braunschweig': 'y b - w', 'dynamo dresden': 'y k - w', 'energie cottbus': 'r w - w', 'vfl osnabrück': 'p w - w',
    // France
    'paris saint-germain': 'n r - w', 'marseille': 'w s - k', 'monaco': 'r w w w', 'lens': 'r y y w', 'lille': 'r n - w', 'lyon': 'w b - n', 'nice': 'r k k w', 'rennes': 'r k - w', 'strasbourg': 'b w - w',
    'brest': 'r w - w', 'toulouse': 'p w - w', 'paris fc': 's n - w', 'auxerre': 'w b - n', 'angers': 'k w w r', 'le havre': 's n - w', 'lorient': 'o k - w', 'troyes': 'b w - w', 'le mans': 'y r r w',
    'nantes': 'y g - w', 'saint-étienne': 'g w - w', 'montpellier': 'b o - w', 'metz': 'c w - w', 'reims': 'r w - w', 'red star': 'g w w w', 'guingamp': 'r k - w', 'pau': 'y b - w', 'annecy': 'r w - w',
    'dunkerque': 'b w - w', 'clermont': 'r b b w', 'nancy': 'w r - b', 'laval': 'o k - w', 'rodez': 'r y y w', 'grenoble': 'b w - w', 'boulogne': 'r w w w', 'dijon': 'r w - w', 'sochaux': 'y b - w',
    // Netherlands
    'psv': 'r k w w', 'feyenoord': 'r k - w', 'ajax': 'w w - n', 'az alkmaar': 'r w - w', 'twente': 'r w - w', 'utrecht': 'r w - w', 'n.e.c.': 'g r k w', 'go ahead eagles': 'y r r w',
    'heerenveen': 'b w w y', 'groningen': 'g w - w', 'sparta rotterdam': 'r w - w', 'fortuna sittard': 'g y - w', 'pec zwolle': 'b w - w', 'excelsior': 'r k k w', 'telstar': 'w k - y',
    'cambuur': 'y b - w', 'ado den haag': 'y g - w', 'willem ii': 'r b - w', 'nac breda': 'y k - w', 'heracles almelo': 'w k k y', 'volendam': 'o w - w', 'almere city': 'r k - w',
    'de graafschap': 'b w - w', 'jong ajax': 'w w - n', 'jong psv': 'r k w w', 'vitesse': 'y k k w', 'roda jc': 'y k k w', 'rkc waalwijk': 'y b - w', 'jong az': 'r w - w', 'emmen': 'r w - w',
    'den bosch': 'r w w w', 'dordrecht': 'g w - w', 'fc eindhoven': 'b w - w', 'vvv-venlo': 'y k - w', 'jong utrecht': 'r w - w', 'helmond sport': 'r k - w', 'mvv maastricht': 'r y - w', 'top oss': 'r w - w',
    // Portugal
    'sporting cp': 'g k w w', 'benfica': 'r w - w', 'porto': 'b b w y', 'braga': 'r w - k', 'vitória guimarães': 'w k - r', 'famalicão': 'b w - w', 'gil vicente': 'r b b w', 'estoril': 'y b - w',
    'moreirense': 'g w - w', 'santa clara': 'r w - w', 'arouca': 'y b b w', 'rio ave': 'g w - w', 'nacional': 'w k k y', 'casa pia': 'w k k y', 'estrela amadora': 'r g - w', 'alverca': 'r w - w',
    'marítimo': 'r g - w', 'académico de viseu': 'w k k y', 'torreense': 'r w - w', 'tondela': 'g y - w', 'porto b': 'b b w y', 'benfica b': 'r w - w', 'sporting cp b': 'g k w w', 'penafiel': 'b w - y',
    'leixões': 'r w - w', 'chaves': 'b w - y', 'feirense': 'w k - y', 'vizela': 'b w - y', 'farense': 'w k - y', 'portimonense': 'w k - r', 'académica': 'w k - y', 'união de leiria': 'g w - w',
    // Europe
    'galatasaray': 'r y y w', 'fenerbahce': 'y n n w', 'besiktas': 'w k k y', 'trabzonspor': 'c s - w', 'club brugge': 'b k k w', 'union sg': 'y b - w', 'anderlecht': 'p w - w', 'gent': 'b w - w',
    'olympiacos': 'r w w w', 'aek athens': 'y k - w', 'panathinaikos': 'g w - w', 'shakhtar donetsk': 'o k - w', 'dynamo kyiv': 'w b - n', 'bodo/glimt': 'y k - w', 'celtic': 'g w w y',
    'rangers': 'b w - y', 'hearts': 'c w - w', 'salzburg': 'w r - n', 'sturm graz': 'k w - y', 'slavia praha': 'r w w w', 'sparta praha': 'c r - w', 'viktoria plzen': 'r b - w', 'copenhagen': 'w b - n',
    'midtjylland': 'r k - w', 'crvena zvezda': 'r w w w', 'dinamo zagreb': 'b b - w', 'hajduk split': 'w b - n', 'basel': 'r b - w', 'young boys': 'y k - w', 'ferencvaros': 'g w - w',
    'qarabag': 'k w - w', 'lech poznan': 'b w - w', 'legia warszawa': 'w g - k', 'ludogorets': 'g w - w', 'malmo': 's w - w', 'maccabi tel aviv': 'y b - w', 'hapoel beer-sheva': 'r w - w'
  };
  var KITS_PARSED = null;
  function kitFor(name) {
    if (!KITS_PARSED) { KITS_PARSED = {}; Object.keys(KITS).forEach(function (n) { var b = KITS[n].split(' '); KITS_PARSED[n] = { c: KC[b[0]], s: KC[b[1]], st: b[2] === '-' ? null : KC[b[2]], a: KC[b[3]] }; }); }
    return KITS_PARSED[name.toLowerCase()] || null;
  }
  var SPARE = ['#ff4444', '#3f5fff', '#ffffff', '#ffee33', '#88ccff', '#a8325e', '#ff9933', '#aa66ff', '#333333'];
  var AWAYS = ['#ffffff', '#222222', '#88ccff', '#2a3f99', '#ff3333', '#3f5fff', '#a8325e', '#aa66ff', '#ff9933', '#ff88bb'];
  // only these keep a yellow change shirt; lots of others are listed with one, which filled the league with yellow away sides
  var YELLOW_AWAY = { 'arsenal': 1, 'chelsea': 1, 'newcastle united': 1, 'liverpool': 0 };
  function rgb(c) { return [1, 3, 5].map(function (i) { return parseInt(c.slice(i, i + 2), 16); }); }
  function cdist(a, b) { a = rgb(a); b = rgb(b); return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]); }
  function nameHash(n) { var hsh = 0; for (var i = 0; i < n.length; i++) hsh = (hsh * 31 + n.charCodeAt(i)) >>> 0; return hsh; }
  function clubKit(cl) {
    var n = cl.name.toLowerCase(), k = kitFor(n);
    if (!k) { var c = SPARE[nameHash(n) % SPARE.length]; k = { c: c, s: c === '#ffffff' ? '#222222' : '#ffffff', st: null, a: null }; }
    return { c: k.c, s: k.s, st: k.st, a: k.a };
  }
  function kitsClash(h, a) {
    return cdist(h.c, a.c) < 150 || (h.st && cdist(h.st, a.c) < 90) || (a.st && cdist(a.st, h.c) < 90);
  }
  function matchKits(hc, ac) {
    var hk = clubKit(hc), ak = clubKit(ac);
    if (kitsClash(hk, ak)) {                            // clash: the away team wears its own away shirt, or a change strip
      var away = ak.a && (ak.a !== KC.y || YELLOW_AWAY[ac.name.toLowerCase()]) ? { c: ak.a, s: ak.a === '#ffffff' ? '#222222' : '#ffffff', st: null } : null;
      if (!away || kitsClash(hk, away)) {
        var opts = AWAYS.filter(function (c) { return !kitsClash(hk, { c: c, st: null }) && cdist(c, hk.s) >= 60; });
        var alt = opts.length ? opts[nameHash(ac.name) % opts.length] : '#ffee33';
        away = { c: alt, s: alt === '#ffffff' ? '#222222' : '#ffffff', st: null };
      }
      ak = { c: away.c, s: away.s, st: away.st, change: true };
    }
    var gks = ['#77ffee', '#ff66ff', '#ccff66', '#ffaa33', '#999999'].filter(function (g) { return cdist(g, hk.c) > 140 && cdist(g, ak.c) > 140; });
    hk.gk = { c: gks[0] || '#77ffee', s: gks[0] || '#77ffee' }; ak.gk = { c: gks[1] || gks[0] || '#ff66ff', s: gks[1] || gks[0] || '#ff66ff' };
    return [hk, ak];
  }
  var HOW = { long: 'LONG RANGE', tapin: 'TAP IN', header: 'HEADER', volley: 'VOLLEY', overhead: 'OVERHEAD KICK', freekick: 'FREE KICK', penalty: 'PENALTY' };
  function eventList(ev, hc, ac) {
    var l = h('div', { 'class': 'list small' }), any = false;
    ev.forEach(function (e) {
      var p = G.S.players[e.pid]; if (!p || e.type === 'pen') return; any = true;
      var icon = e.type === 'goal' ? h('span', { 'class': 'y' }, '⚽') : e.type === 'yellow' ? h('span', { 'class': 'ycard' }) : e.type === 'red' ? h('span', { 'class': 'rcard' }) : h('span', { 'class': 'r' }, '+');
      var what = e.type === 'goal' ? (e.og ? ' (OWN GOAL)' : HOW[e.how] ? ' (' + HOW[e.how] + ')' : '') : e.type === 'injury' ? ' INJURED' : e.type === 'red' ? ' SENT OFF' : '';
      l.appendChild(h('div', { 'class': 'item' }, h('span', { 'class': 'c', style: 'width:2.4em' }, e.m + "'"), h('span', { style: 'width:1.4em' }, icon),
        h('span', { 'class': 'grow' }, p.n + what), h('span', { 'class': 'dim' }, (e.side === 'h' ? hc : ac).name)));
    });
    if (!any) l.appendChild(h('div', { 'class': 'dim' }, 'NOTHING YET'));
    return l;
  }
  // match stats: home value · label · away value, with a bar showing the split
  function drawStats(box, st, kit) {
    box.innerHTML = '';
    var rows = [['POSSESSION', st[0].possPct + '%', st[1].possPct + '%', st[0].possPct, st[1].possPct],
      ['SHOTS (ON TARGET)', st[0].shots + ' (' + st[0].ot + ')', st[1].shots + ' (' + st[1].ot + ')', st[0].shots, st[1].shots],
      ['PASSES', st[0].passes + ' · ' + st[0].passPct + '%', st[1].passes + ' · ' + st[1].passPct + '%', st[0].passes, st[1].passes, 1],
      ['TACKLES WON', st[0].tackles, st[1].tackles, st[0].tackles, st[1].tackles, 1],
      ['SAVES', st[0].saves, st[1].saves, st[0].saves, st[1].saves, 1],
      ['CORNERS', st[0].corners, st[1].corners, st[0].corners, st[1].corners, 1],
      ['WOODWORK', st[0].wood || 0, st[1].wood || 0, st[0].wood || 0, st[1].wood || 0, 1],
      ['FOULS', st[0].fouls, st[1].fouls, st[0].fouls, st[1].fouls, 1],
      ['YELLOW CARDS', st[0].yel, st[1].yel, st[0].yel, st[1].yel, 1],
      ['RED CARDS', st[0].red, st[1].red, st[0].red, st[1].red, 1],
      ['PENALTIES', st[0].pens, st[1].pens, st[0].pens, st[1].pens, 1]];
    rows.forEach(function (r) {
      var tot = (r[3] + r[4]) || 1, hc = kit[0].c === '#333333' ? '#777' : kit[0].c, ac = kit[1].c === '#333333' ? '#777' : kit[1].c;
      box.appendChild(h('div', { 'class': 'srow' + (r[5] ? ' more' : '') },
        h('span', { 'class': 'sv w' }, r[1]), h('span', { 'class': 'sl' }, r[0]), h('span', { 'class': 'sv w', style: 'text-align:right' }, r[2]),
        h('div', { 'class': 'sbar' }, h('i', { style: 'width:' + (100 * r[3] / tot) + '%;background:' + hc }), h('i', { style: 'width:' + (100 * r[4] / tot) + '%;background:' + ac }))));
    });
  }

  SCREENS.match = function (fx) {
    var m = new LiveMatch(fx.h, fx.a, G.S.user), H = m.teams[0], A = m.teams[1];
    m.need = fx.need || null;
    var htTitle = 'HALF TIME', ut = H.user ? H : A, speed = 1, paused = false, holdUntil = 0, banner = null, finished = false;
    var hs = h('span', { 'class': 'big' }, '0'), as = h('span', { 'class': 'big' }, '0'), clock = h('span', { 'class': 'y' }, "1'");
    var cv = h('canvas'), wrap = h('div', { 'class': 'pitchwrap' }, cv), panel = h('div', { 'class': 'panel', style: 'display:none' });
    var comm = h('div', { 'class': 'comm' });
    // live scores from the rest of your league / cups, ticking over as the clock runs
    var tkItems = [], groups = G.livePreview(), tkEl = null;
    if (groups.length) {
      var mk = function () {
        var sp = h('span');
        groups.forEach(function (gr) {
          sp.appendChild(h('b', null, gr.name + '  '));
          gr.games.forEach(function (x) { var sc = h('span', { 'class': 'ts' }, '0-0'); tkItems.push({ sc: sc, x: x }); sp.appendChild(h('span', null, club(x.h).name + ' ')); sp.appendChild(sc); sp.appendChild(h('span', null, ' ' + club(x.a).name + '  •  ')); });
          sp.appendChild(h('span', null, '  ★  '));
        });
        return sp;
      };
      var n = groups.reduce(function (t, gr) { return t + gr.games.length; }, 0);
      tkEl = h('div', { 'class': 'mticker' }, h('div', { 'class': 'tkin', style: 'animation-duration:' + Math.max(25, n * 6) + 's' }, mk(), mk()));
    }
    function updTicker() {
      var mn = finished ? 999 : parseInt(m.minute(), 10);
      tkItems.forEach(function (it) {
        var a = 0, b = 0; it.x.g.forEach(function (e) { if (e[0] <= mn) { if (e[1] === 'h') a++; else b++; } });
        var t = a + '-' + b; if (it.sc.textContent !== t) { it.sc.textContent = t; if (mn < 999) { it.sc.classList.add('goal'); setTimeout(function () { it.sc.classList.remove('goal'); }, 4000); } }
      });
    }
    var speedBtn = btn('X1', function () { speed = speed === 1 ? 2 : speed === 2 ? 4 : 1; speedBtn.textContent = 'X' + speed; }, 'alt');
    var subsBtn = btn('SUBS (5)', function () { openPanel(null, ''); });
    var skipBtn = btn('SKIP', function () { cs = null; m.runToEnd(); draw(performance.now()); finish(); }, 'alt');
    var cutsBtn = btn(CUTS() ? 'CUTS ON' : 'CUTS OFF', function () { try { localStorage.setItem('fm_cuts', CUTS() ? 'off' : 'on'); } catch (e) {} cutsBtn.textContent = CUTS() ? 'CUTS ON' : 'CUTS OFF'; }, 'alt');
    var ctrls = h('div', { 'class': 'row-btns' }, speedBtn, subsBtn, cutsBtn, skipBtn);
    ctrls.className = 'row-btns ctrls';
    var KIT = matchKits(H.club, A.club);
    function swatch(k) { return h('span', { 'class': 'kit', style: 'background:' + (k.st ? 'repeating-linear-gradient(90deg,' + k.c + ' 0,' + k.c + ' .2em,' + k.st + ' .2em,' + k.st + ' .4em)' : k.c) + ';border-bottom-color:' + k.s }); }
    var statsBox = h('div', { 'class': 'mstats tapbox', onclick: function () { openBoard(); } });
    add(h('div', { 'class': 'score' }, h('div', { 'class': 'right ' + (H.user ? 'y' : 'w') }, H.club.name, ' ', swatch(KIT[0])), h('div', null, hs, ' - ', as), h('div', { 'class': A.user ? 'y' : 'w' }, swatch(KIT[1]), ' ', A.club.name)),
      h('div', { 'class': 'center small' }, fx.name ? h('span', { 'class': 'c' }, fx.name + (fx.round ? ' ' + fx.round : '') + ' · ') : null, clock, h('span', { 'class': 'hint' }, ' · TAP ONE OF YOUR PLAYERS TO SUB HIM')),
      h('div', { 'class': 'mbody' }, wrap, h('div', { 'class': 'mside' }, statsBox, comm, ctrls), panel));
    if (tkEl) add(tkEl);

    // ---- drawing ----
    var ctx = cv.getContext('2d'), W = 0, Hh = 0, u = 1, ox = 0, oy = 0, portrait = true, dpr = window.devicePixelRatio || 1;
    var dp = {}, lines = [], flight = null, last = performance.now(), acc = 0, lastBall = null;
    function size() {
      var r = wrap.getBoundingClientRect(); W = r.width; Hh = r.height;
      cv.width = Math.round(W * dpr); cv.height = Math.round(Hh * dpr); ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      portrait = false;
      if (portrait) { u = Math.min(W / 68, Hh / 104); ox = (W - 64 * u) / 2; oy = (Hh - 100 * u) / 2; }
      else { u = Math.min(W / 104, Hh / 68); ox = (W - 100 * u) / 2; oy = (Hh - 64 * u) / 2; }
    }
    // second half: the teams change ends, so the picture is turned round
    function S(x, y) { if (m.half === 2) { x = 100 - x; y = 64 - y; } return portrait ? [ox + y * u, oy + (100 - x) * u] : [ox + x * u, oy + y * u]; }
    function toPitch(sx, sy) { var q = portrait ? { x: 100 - (sy - oy) / u, y: (sx - ox) / u } : { x: (sx - ox) / u, y: (sy - oy) / u }; if (m.half === 2) { q.x = 100 - q.x; q.y = 64 - q.y; } return q; }
    function rect(x1, y1, x2, y2, fill) {
      var a = S(x1, y1), b = S(x2, y2);
      if (fill) ctx.fillRect(Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.abs(b[0] - a[0]), Math.abs(b[1] - a[1]));
      else ctx.strokeRect(Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.abs(b[0] - a[0]), Math.abs(b[1] - a[1]));
    }
    function pitch() {
      ctx.fillStyle = '#2f6b2b'; ctx.fillRect(0, 0, W, Hh);
      for (var i = 0; i < 10; i++) { ctx.fillStyle = i % 2 ? '#4c9a3f' : '#438a37'; rect(i * 10, 0, i * 10 + 10, 64, true); }
      ctx.strokeStyle = 'rgba(255,255,255,.85)'; ctx.lineWidth = Math.max(1, u * 0.3);
      rect(0, 0, 100, 64); rect(0, 12, 16, 52); rect(84, 12, 100, 52); rect(0, 23, 5.5, 41); rect(94.5, 23, 100, 41);
      var a = S(50, 0), b = S(50, 64); ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.stroke();
      var c = S(50, 32); ctx.beginPath(); ctx.arc(c[0], c[1], 9 * u, 0, 7); ctx.stroke();
      ctx.fillStyle = '#fff'; rect(-2, 28.3, 0, 35.7, true); rect(100, 28.3, 102, 35.7, true);
    }
    // ---- stick figures: a jointed skeleton (knees, elbows) driven by a running cycle and action poses ----
    // pose: {k: 'kick'|'big'|'volley'|'overhead'|'header'|'slide'|'lunge'|'fall'|'stumble'|'dive'|'cheer', s: start, d: duration, dir: ±1, dy}
    function limb(ox, oy, a1, l1, a2, l2, face) {
      // angles from straight down, positive = towards where the player faces
      var kx = ox + face * Math.sin(a1) * l1, ky = oy + Math.cos(a1) * l1;
      return [kx, ky, kx + face * Math.sin(a2) * l2, ky + Math.cos(a2) * l2];
    }
    function figure(x, y, col, t, d, label, labCol, hurt, booked) {
      var p = S(x, y), hgt = u * 3.8, lw = Math.max(1.6, u * 0.36);
      var legs = col.s || col.c, stripe = col.st; col = col.c || col;
      var face = d.face || 1, spd = Math.min(1, d.spd || 0), ph = d.ph || 0;
      // default: running cycle (or standing about, shifting weight)
      var A = 0.12 + spd * 0.62, sw = Math.sin(ph), cw = Math.cos(ph);
      var L1 = A * sw, L2 = L1 - (0.15 + spd * 0.9) * Math.max(0, cw);
      var R1 = -A * sw, R2 = R1 - (0.15 + spd * 0.9) * Math.max(0, -cw);
      var aL = -A * 0.9 * sw, aR = A * 0.9 * sw, fL = aL + 0.5 + spd * 0.9, fR = aR + 0.5 + spd * 0.9;
      var tilt = spd * 0.28, lift = spd * Math.abs(Math.sin(ph)) * hgt * 0.05, rot = 0, ground = false;
      if (spd < 0.08) { var br = Math.sin(t / 700 + d.seed * 6) * 0.05; L1 = 0.1 + br; L2 = 0.05; R1 = -0.1 + br; R2 = -0.05; aL = -0.15; aR = 0.15; fL = 0.1; fR = 0.35; tilt = 0.03; }
      var po = d.pose, f = 0;
      if (po) { f = (t - po.s) / po.d; if (f >= 1 || f < 0) { d.pose = null; po = null; } else { if (po.dir) face = po.dir; } }
      if (po) {
        var e = Math.sin(Math.PI * f);
        if (po.k === 'kick' || po.k === 'big' || po.k === 'volley') {
          // plant one foot, swing the other back then through; arms out for balance
          var big = po.k !== 'kick' ? 1.35 : 1, swing = f < 0.4 ? -0.9 * big * (f / 0.4) : -0.9 * big + (2.1 * big) * Math.min(1, (f - 0.4) / 0.35);
          if (po.k === 'volley') swing += 0.5 * e;
          R1 = -0.08; R2 = -0.02; L1 = swing; L2 = swing - (f < 0.5 ? 1.0 * (f / 0.5) : 1.0 * (1 - (f - 0.5) / 0.5)) * 0.9;
          aL = -1.3 * e; fL = aL - 0.3; aR = 1.1 * e; fR = aR + 0.4; tilt = (f < 0.5 ? 0.15 : -0.22 * big) * e + 0.05; lift = 0;
        } else if (po.k === 'overhead') {
          // bicycle kick: up in the air, flat on the back, legs scissoring over the top
          lift = e * hgt * 0.55; rot = -2.2 * Math.min(1, f * 2.2); tilt = 0;
          L1 = -0.5 + 2.6 * f; L2 = L1 - 0.2; R1 = 0.6 - 0.8 * f; R2 = R1 - 0.7; aL = -1.6; fL = -1.6; aR = 1.2; fR = 1.4;
          if (f > 0.7) { rot = -2.2 * (1 - (f - 0.7) / 0.3) * 0.6 - 1.3 * ((f - 0.7) / 0.3); lift = e * hgt * 0.3; ground = f > 0.85; }
        } else if (po.k === 'header') {
          // leap, arms up, head snaps forward
          lift = e * hgt * 0.38; L1 = 0.35; L2 = -0.4; R1 = 0.15; R2 = -0.6; aL = -2.4 + e * 0.4; fL = aL - 0.3; aR = 2.2 - e * 0.3; fR = aR + 0.3;
          tilt = f < 0.55 ? -0.25 * (f / 0.55) : -0.25 + 0.75 * ((f - 0.55) / 0.45);
        } else if (po.k === 'slide') {
          // slide tackle: drop to the ground, front leg out along the grass, arm trailing
          var dn = Math.min(1, f / 0.25), up = f > 0.75 ? (f - 0.75) / 0.25 : 0, g = dn * (1 - up);
          rot = -1.0 * g; lift = -hgt * 0.3 * g; tilt = 0;
          L1 = 0.45 * g; L2 = L1 + 0.05 * g; R1 = -0.1 * g; R2 = R1 - 1.3 * g; aL = -2.2 * g; fL = aL + 0.2 * g; aR = 0.6 * g; fR = aR + 0.6 * g;
          ground = g > 0.5;
        } else if (po.k === 'lunge') {
          // standing tackle: wide stance, reaching leg in, body over it
          L1 = 1.0 * e + 0.05; L2 = L1 - 0.15 * e; R1 = -0.55 * e; R2 = R1 + 0.3 * e; tilt = 0.45 * e; aL = -0.9 * e; fL = aL + 0.4; aR = 0.6 * e; fR = aR + 0.8; lift = -hgt * 0.1 * e;
        } else if (po.k === 'fall') {
          // brought down: topple over, lie there for a moment, get back up
          var g2 = f < 0.25 ? f / 0.25 : f > 0.8 ? 1 - (f - 0.8) / 0.2 : 1;
          rot = 1.45 * g2; lift = -hgt * 0.4 * g2; tilt = 0; L1 = 0.2; L2 = 0.4 * g2; R1 = -0.2 * g2; R2 = -0.6 * g2; aL = -1.4 * g2; fL = aL - 0.4; aR = 1.8 * g2; fR = aR; ground = g2 > 0.6;
        } else if (po.k === 'stumble') {
          // beaten for pace or skill: twisted round, off balance
          tilt = -0.45 * e; L1 = 0.5 * e; L2 = L1 + 0.2; R1 = -0.4 * e; R2 = R1 - 0.3; aL = -1.6 * e; fL = aL - 0.3; aR = 1.4 * e; fR = aR + 0.4; lift = 0;
        } else if (po.k === 'dive') {
          // keeper flings himself sideways (up or down the screen)
          lift = e * hgt * 0.3; rot = (po.dy || 1) * 1.4 * Math.min(1, f * 2.2) * (f > 0.8 ? (1 - f) / 0.2 : 1); tilt = 0;
          L1 = 0.2; L2 = 0.1; R1 = -0.3; R2 = -0.5; aL = -2.8; fL = -2.9; aR = 2.8; fR = 2.9;
        } else if (po.k === 'cheer') {
          // goal! jumping with both arms in the air
          var j = Math.abs(Math.sin(f * Math.PI * 4));
          lift = j * hgt * 0.2; L1 = 0.25 * j; L2 = -0.5 * j; R1 = -0.15; R2 = -0.6 * j; aL = -2.7; fL = -2.9; aR = 2.6; fR = 2.9; tilt = -0.1;
        }
      }
      var bx = p[0], by = p[1] - lift;
      // shadow on the grass (stays on the ground when he jumps)
      ctx.fillStyle = 'rgba(0,0,0,.3)'; ctx.beginPath(); ctx.ellipse(p[0] + (rot ? face * Math.sin(rot) * hgt * 0.3 : 0), p[1], u * (ground ? 2.2 : 1.3), u * 0.5, 0, 0, 7); ctx.fill();
      var thigh = hgt * 0.24, shin = hgt * 0.23, torso = hgt * 0.36, upA = hgt * 0.17, foA = hgt * 0.16;
      ctx.save(); ctx.translate(bx, by); if (rot) { ctx.translate(0, -hgt * 0.45); ctx.rotate(face * rot); ctx.translate(0, hgt * 0.45); }
      var hipY = -(thigh + shin) * 0.97, nx = face * Math.sin(tilt) * torso, ny = hipY - Math.cos(tilt) * torso;
      ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.lineWidth = lw;
      // far leg and arm a touch darker so the figure has depth
      function seg(c, pts, ox, oy) { ctx.strokeStyle = c; ctx.beginPath(); ctx.moveTo(ox, oy); ctx.lineTo(pts[0], pts[1]); ctx.lineTo(pts[2], pts[3]); ctx.stroke(); }
      var shA = [nx * 0.92, ny + torso * 0.08];
      seg(shade(legs), limb(0, hipY, R1, thigh, R2, shin, face), 0, hipY);
      seg(shade(col), limb(shA[0], shA[1], aR, upA, fR, foA, face), shA[0], shA[1]);
      ctx.strokeStyle = col; ctx.lineWidth = lw * 1.35; ctx.beginPath(); ctx.moveTo(0, hipY); ctx.lineTo(nx, ny); ctx.stroke(); ctx.lineWidth = lw;
      if (stripe) { ctx.save(); ctx.setLineDash([lw * 0.75, lw * 0.75]); ctx.strokeStyle = stripe; ctx.lineWidth = lw * 1.35; ctx.beginPath(); ctx.moveTo(0, hipY); ctx.lineTo(nx, ny); ctx.stroke(); ctx.restore(); }
      seg(legs, limb(0, hipY, L1, thigh, L2, shin, face), 0, hipY);
      seg(col, limb(shA[0], shA[1], aL, upA, fL, foA, face), shA[0], shA[1]);
      var hx = nx + face * Math.sin(tilt) * hgt * 0.12, hy = ny - Math.cos(tilt) * hgt * 0.12;
      ctx.fillStyle = col; ctx.beginPath(); ctx.arc(hx, hy, hgt * 0.12, 0, 7); ctx.fill();
      ctx.restore();
      var top = [bx, by + hipY - torso - hgt * 0.1];
      if (label != null) {
        // rating tag: big enough to read on a phone, on a dark backing so it stands out from the grass
        var fsz = Math.max(15, Math.round(u * 3.4)), ly = Math.min(top[1], p[1] - hgt * 1.15);
        ctx.font = fsz + "px VT323, monospace"; ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic';
        var tw = ctx.measureText(label).width;
        ctx.fillStyle = 'rgba(0,0,0,.6)'; ctx.fillRect(p[0] - tw / 2 - 2, ly - fsz * 0.78, tw + 4, fsz * 0.92);
        ctx.fillStyle = labCol; ctx.fillText(label, p[0], ly);
      }
      if (hurt) { ctx.fillStyle = '#ff7777'; ctx.fillText('+', p[0] + hgt * 0.35, p[1] - hgt * 0.8); }
      if (booked) { ctx.fillStyle = '#ffee33'; ctx.fillRect(p[0] + hgt * 0.32, p[1] - hgt * 0.95, u * 1.1, u * 1.5); }
    }
    var shadeCache = {};
    function shade(c) {
      if (shadeCache[c]) return shadeCache[c];
      var m2 = /^#([0-9a-f]{6})$/i.exec(c);
      if (!m2) return (shadeCache[c] = c);
      var n = parseInt(m2[1], 16), r = (n >> 16) * 0.72 | 0, g = ((n >> 8) & 255) * 0.72 | 0, b = (n & 255) * 0.72 | 0;
      return (shadeCache[c] = 'rgb(' + r + ',' + g + ',' + b + ')');
    }
    // set an action pose on a player, facing the way the action goes (screen left/right)
    function pose(id, k, dur, toward, extra) {
      if (id == null) return;
      var d = dp[id]; if (!d) return;
      var o = { k: k, s: performance.now(), d: dur / Math.sqrt(speed) };
      if (toward) { var a = S(d.x, d.y), b = S(toward.x, toward.y); if (Math.abs(b[0] - a[0]) > 2) o.dir = b[0] > a[0] ? 1 : -1; }
      for (var q in extra || {}) o[q] = extra[q];
      d.pose = o;
    }
    function teamColour(t, slot) { return slot === 'G' ? KIT[t.side].gk : KIT[t.side]; }
    function mrCol(t, id) {
      if (t.injured[id]) return '#ff7777';
      var v = t.mr[id];
      return v >= 7.5 ? '#77dd77' : v >= 6.5 ? '#ffffff' : v >= 5.8 ? '#ffff77' : '#ff7777';
    }
    function draw(t) {
      pitch();
      var dt = Math.min(0.1, (t - last) / 1000);
      // lines for passes and shots
      lines = lines.filter(function (l) { return t - l.born < 1300; });
      lines.forEach(function (l) {
        var a = S(l.from.x, l.from.y), b = S(l.to.x, l.to.y), al = 1 - (t - l.born) / 1300;
        ctx.strokeStyle = l.kind === 'pass' ? 'rgba(255,255,255,' + al + ')' : l.kind === 'dribble' ? 'rgba(119,255,238,' + al * 0.7 + ')' : l.kind === 'foul' ? 'rgba(255,170,51,' + al + ')' : l.kind === 'lost' ? 'rgba(255,119,119,' + al + ')' : 'rgba(255,255,119,' + al + ')';
        ctx.lineWidth = Math.max(1, u * (l.kind === 'pass' || l.kind === 'lost' || l.kind === 'dribble' ? 0.3 : 0.6));
        ctx.setLineDash(l.kind === 'pass' ? [u, u * 0.8] : l.kind === 'dribble' ? [u * 0.3, u * 0.6] : []);
        ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.stroke(); ctx.setLineDash([]);
      });
      var ballScr = lastBall;
      [H, A].forEach(function (tm) {
        tm.on.forEach(function (id, i) {
          var tp = tm.pos[id]; if (!tp) return;
          var d = dp[id] || (dp[id] = { x: tp.x, y: tp.y, ph: Math.random() * 6, seed: Math.random(), stride: 0.88 + Math.random() * 0.24, face: tm.side ? -1 : 1, spd: 0 }), k = Math.min(1, dt * 3.2);
          var ox0 = d.x, oy0 = d.y;
          d.x += (tp.x - d.x) * k; d.y += (tp.y - d.y) * k;
          // speed (pitch units a second) drives the running cycle; face the way he runs, or the ball when standing
          var v = dt > 0 ? Math.hypot(d.x - ox0, d.y - oy0) / dt : 0;
          d.spd += (Math.min(1, v / 14) - d.spd) * Math.min(1, dt * 6);
          d.ph += dt * (4 + d.spd * 11) * d.stride * speed;
          var s0 = S(ox0, oy0), s1 = S(d.x, d.y);
          if (Math.abs(s1[0] - s0[0]) > 0.15 * u * dt * 60) d.face = s1[0] > s0[0] ? 1 : -1;
          else if (d.spd < 0.1 && ballScr) d.face = ballScr[0] > s1[0] ? 1 : -1;
          figure(d.x, d.y, teamColour(tm, tm.slots[i]), t, d, tm.mr[id].toFixed(1), tm.user ? mrCol(tm, id) : 'rgba(255,255,255,.7)', !!tm.injured[id], !!tm.yel[id]);
        });
      });
      // ball: rolls along the grass, or is lifted in an arc (crosses, long balls) with its shadow underneath
      var bx, by, hgtB = 0, bp;
      var dribbling = flight && flight.kind === 'dribble' && t < flight.end;
      if (flight && t < flight.end && !dribbling) {
        var f = (t - flight.start) / (flight.end - flight.start), fe = flight.lofted ? f : 1 - (1 - f) * (1 - f);
        bx = flight.from.x + (flight.to.x - flight.from.x) * fe; by = flight.from.y + (flight.to.y - flight.from.y) * fe;
        hgtB = flight.lofted ? Math.sin(Math.PI * f) * flight.lofted * u : 0;
        bp = S(bx, by);
      } else {
        // at the carrier's feet, a step in front of him; little touches when he's running with it
        var cd = dp[m.ball.carrier];
        if (cd) {
          var cs1 = S(cd.x, cd.y), touch = cd.spd > 0.15 ? (0.7 + 0.6 * Math.abs(Math.sin(cd.ph * 0.5))) : 0.8;
          bp = [cs1[0] + (cd.face || 1) * u * touch, cs1[1] + u * 0.2];
        } else bp = S(m.ball.x, m.ball.y);
      }
      lastBall = bp;
      var br2 = Math.max(2.5, u * 0.7) * (1 + hgtB / (u * 30));
      if (hgtB > 0.5) { ctx.fillStyle = 'rgba(0,0,0,.35)'; ctx.beginPath(); ctx.ellipse(bp[0], bp[1], br2, br2 * 0.5, 0, 0, 7); ctx.fill(); }
      ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(bp[0], bp[1] - hgtB, br2, 0, 7); ctx.fill();
      ctx.strokeStyle = 'rgba(0,0,0,.35)'; ctx.lineWidth = 1; ctx.stroke();
      if (banner && t < banner.until) {
        ctx.font = Math.round(Math.min(W, Hh) / 5) + 'px VT323, monospace'; ctx.textAlign = 'center';
        ctx.fillStyle = 'rgba(0,0,0,.5)'; ctx.fillText(banner.text, W / 2 + 3, Hh / 2 + 3);
        ctx.fillStyle = banner.col; ctx.fillText(banner.text, W / 2, Hh / 2);
        if (banner.card) { var cw = Math.min(W, Hh) / 9; ctx.fillStyle = '#141018'; ctx.fillRect(W / 2 - cw / 2 + 3, Hh / 2 - cw * 2.9 + 3, cw, cw * 1.4); ctx.fillStyle = banner.card; ctx.fillRect(W / 2 - cw / 2, Hh / 2 - cw * 2.9, cw, cw * 1.4); }
        if (banner.sub) { ctx.font = Math.round(Math.min(W, Hh) / 11) + 'px VT323, monospace'; ctx.fillStyle = '#ffffff'; ctx.fillText(banner.sub, W / 2, Hh / 2 + Math.min(W, Hh) / 8); }
      }
      last = t;
    }
    function refresh() {
      hs.textContent = m.score[0]; as.textContent = m.score[1]; clock.textContent = m.minute() + "'";
      updTicker();
      subsBtn.textContent = 'SUBS (' + ut.subsLeft + ')';
      drawStats(statsBox, m.stats(), KIT);
      statsBox.appendChild(h('div', { 'class': 'small c center' }, 'TAP FOR FULL STATS ►'));
      comm.innerHTML = '';
      m.log.slice(0, 16).forEach(function (l, i) { comm.appendChild(h('div', { 'class': (l.cls || '') + (i ? ' old' : ''), style: i > 2 ? 'opacity:' + Math.max(0.3, 1 - (i - 2) * 0.08) : '' }, l.m + "' " + l.t)); });
    }
    function doStep(t) {
      var out = m.step(); if (!out) return;
      if (out.layFrom) lines.push({ kind: 'pass', from: out.layFrom, to: out.from, born: t });
      out.born = t; lines.push(out);
      var dist = Math.hypot(out.to.x - out.from.x, out.to.y - out.from.y);
      var lofted = out.pass === 'cross' || out.pass === 'switch' || out.pass === 'long' || (out.pass === 'keeper' && dist > 30) ? Math.min(9, 2 + dist * 0.16)
        : (out.kind === 'shot' || out.kind === 'goal') && out.type === 'long' && out.over ? 4 : out.fromCorner ? 7 : 0;
      var fdur = out.kind === 'dribble' ? 650 : out.kind === 'shot' || out.kind === 'goal' ? 380 : Math.min(800, 300 + dist * (lofted ? 11 : 7));
      flight = { from: out.fromCorner || out.from, to: out.to, start: t, end: t + fdur / speed, lofted: lofted, kind: out.kind };
      animate(out);
      var dur = 0;
      if ((out.kind === 'goal' || out.kind === 'shot') && CUTS() && out.shooter != null) {
        cs = makeCut(out, t); dur = cs.dur; holdUntil = t + dur;
      }
      if (out.kind === 'foul' && (out.card || out.pen)) {
        var who = m.short(out.offender).toUpperCase();
        banner = out.pen && !out.card ? { text: 'PENALTY!', col: '#ffff77', until: t + 1500 }
          : { text: out.card === 'yellow' ? 'YELLOW CARD' : 'RED CARD', sub: who + (out.pen ? ' · PENALTY!' : ''), col: out.card === 'yellow' ? '#ffee33' : '#ff4444', card: out.card === 'yellow' ? '#ffee33' : '#ff3333', until: t + 1700 };
        holdUntil = Math.max(holdUntil, banner.until);
        if (out.card && out.card !== 'yellow') sound('whistle');
      }
      if (out.kind === 'goal') {
        banner = { text: out.og != null ? 'OWN GOAL!' : 'GOAL!', col: '#ffff77', until: t + dur + 1600 }; holdUntil = t + dur + 1600;
        if (!dur) goalFx();
      }
      if (m.action === m.htAt) {
        banner = { text: 'HALF TIME', col: '#77ffee', until: t + 1200 }; holdUntil = t + 1200;
        dp = {}; lines = []; flight = null;          // the teams line up again at the other ends
        halfTime = true; htTitle = 'HALF TIME'; setTimeout(function () { if (!finished && !m.done) openPanel(null); }, 900);
      }
      if (m.et && (m.action === m.et.start || m.action === m.et.start + 27)) {
        var etStart = m.action === m.et.start;
        banner = { text: etStart ? 'EXTRA TIME' : 'ET HALF TIME', col: '#77ffee', until: t + 1400 }; holdUntil = t + 1400;
        dp = {}; lines = []; flight = null;
        halfTime = true; htTitle = etStart ? 'FULL TIME · EXTRA TIME' : 'EXTRA TIME · HALF TIME'; setTimeout(function () { if (!finished && !m.done) openPanel(null); }, 900);
      }
      if ((m.action === 81 && m.add1) || (m.htAt != null && m.action === m.htAt + 81 && m.add2)) { var ad = m.action === 81 ? m.add1 : m.add2; banner = { text: '+' + ad, sub: 'MINUTES ADDED', col: '#77dd77', until: t + 1200 }; holdUntil = t + 1200; }
      if (!cs) refresh();
      if (m.userRed != null) {
        var rid = m.userRed; m.userRed = null;
        if (ut.subsLeft && ut.slots[ut.on.indexOf(rid)] == null && !ut.on.some(function (id, i) { return ut.slots[i] === 'G' && m.P(id).p === 'G'; }))
          openPanel(null, m.P(rid).n + ' IS SENT OFF. YOU HAVE NO KEEPER - BRING ONE ON?');
      }
      if (m.userInjury != null) {
        var id = m.userInjury; m.userInjury = null;
        if (ut.subsLeft && ut.on.indexOf(id) >= 0) openPanel(id, m.P(id).n + ' IS INJURED. CHOOSE A SUB.');
      }
      if (m.done) { if (cs) cs.finishAfter = true; else finish(); }
    }
    // body language for each action
    function animate(o) {
      var dir = o.to, BIG = { cross: 1, switch: 1, long: 1, keeper: 1 };
      if (o.kind === 'pass') pose(o.who, BIG[o.pass] ? 'big' : 'kick', BIG[o.pass] ? 520 : 400, dir);
      else if (o.kind === 'dribble') { if (o.beat != null && Math.random() < 0.6) pose(o.beat, 'stumble', 600, o.from); }
      else if (o.kind === 'lost') {
        if (o.pass) pose(o.who, o.pass === 'long' || o.pass === 'cross' ? 'big' : 'kick', 420, dir);
        var tk = o.tackle;
        if (tk === 'slide') { pose(o.by, 'slide', 750, o.from); if (Math.random() < 0.45) pose(o.who, 'fall', 1000, o.to); else pose(o.who, 'stumble', 600, o.to); }
        else if (tk === 'stand') { pose(o.by, 'lunge', 520, o.from); if (Math.random() < 0.5) pose(o.who, 'stumble', 550, o.to); }
        else if (tk === 'header') pose(o.by, 'header', 600, o.from);
        else if (tk === 'intercept') pose(o.by, Math.random() < 0.4 ? 'slide' : 'lunge', 600, o.from);
      } else if (o.kind === 'foul') {
        pose(o.offender, Math.random() < 0.55 ? 'slide' : 'lunge', 700, o.to);
        pose(o.victim, 'fall', 1300, o.to);
      } else if (o.kind === 'shot' || o.kind === 'goal') {
        var ty = o.type, sh = o.shooter;
        if (o.fromCorner) pose(o.crosser, 'big', 520, o.to);
        pose(sh, ty === 'header' ? 'header' : ty === 'overhead' ? 'overhead' : ty === 'volley' ? 'volley' : ty === 'long' || ty === 'freekick' ? 'big' : 'kick', ty === 'overhead' ? 900 : 520, o.to);
        if (o.keeper != null && dp[o.keeper] && (o.res === 'saved' || o.kind === 'goal') && Math.random() < 0.85) {
          var kd = dp[o.keeper], ks = S(kd.x, kd.y), ts = S(o.to.x, o.to.y + (Math.random() - 0.5) * 6);
          pose(o.keeper, 'dive', 700, null, { dy: ts[1] > ks[1] ? 1 : -1, dir: ts[1] > ks[1] ? 1 : -1 });
        }
        if (o.kind === 'goal' && o.og == null) setTimeout(function () { pose(sh, 'cheer', 1800, null); }, 420 / speed);
      }
    }
    function goalFx() {
      document.body.classList.remove('flash'); void document.body.offsetWidth; document.body.classList.add('flash');
      sound('goal');
    }
    // ---- shot cut-scene: a close-up of the attempt from behind the shooter ----
    var cs = null, cutting = false;
    function makeCut(out, t) {
      var c = CUT.make(out, m, KIT);
      c.min = m.log[0] ? m.log[0].m : m.minute();
      c.dur = CUT.dur(c) / Math.sqrt(speed); c.start = t; c.end = t + c.dur;
      return c;
    }
    function drawCut(t) {
      var c = cs, f = Math.min(1, (t - c.start) / c.dur);
      ctx.save(); ctx.beginPath(); ctx.rect(0, 0, W, Hh); ctx.clip();
      var r = CUT.draw(ctx, W, Hh, c, t, f);
      ctx.restore();
      if (!c.shown && r.reveal) { c.shown = true; refresh(); }
      if (!c.fired && r.goalNow) { c.fired = true; goalFx(); }
    }
    function endCut(t) {
      if (!cs) return;
      if (cs.res === 'goal' && !cs.fired) goalFx();
      var left = cs.end - t, fin = cs.finishAfter; cs = null; refresh();
      if (fin) { finish(); return; }
      if (left > 0) { holdUntil -= left; if (banner && banner.text.indexOf('GOAL') >= 0) banner.until -= left; }
    }
    function loop(t) {
      if (!alive) return;
      if (!paused && !finished && t >= holdUntil) {
        acc += (t - last) * speed;
        while (acc >= ACTION_MS && !paused && !finished) { acc -= ACTION_MS; doStep(t); if (t < holdUntil) { acc = 0; break; } }
      }
      if (cs && t >= cs.end) endCut(t);
      if (cs) { drawCut(t); last = t; } else draw(t);
      if (!!cs !== cutting) { cutting = !!cs; document.body.classList.toggle('cutting', cutting); }
      raf = requestAnimationFrame(loop);
    }
    function finish() {
      if (finished) return; finished = true; refresh();
      banner = { text: m.pens ? 'PENALTIES!' : 'FULL TIME', col: '#77ffee', until: performance.now() + 1e9 };
      panel.style.display = 'none';
      ctrls.innerHTML = '';
      ctrls.appendChild(btn(m.pens ? 'TO THE SHOOT-OUT ►' : 'CONTINUE ►', function () {
        var res = m.result();
        if (m.pens) replace('shootout', { res: res, name: fx.name, round: fx.round, pools: m.teams.map(function (t) { return t.on.slice(); }), keepers: m.teams.map(function (t) { return m.keeper(t); }) });
        else replace('afterMatch', { res: res });
      }, 'go'));
      sound('whistle');
    }

    // ---- full stats board: every stat, all the events so far and both teams' match ratings ----
    function openBoard() {
      if (finished || cs) return;
      paused = true; panel.innerHTML = ''; panel.style.display = 'flex';
      panel.appendChild(h('div', { 'class': 'bar' }, h('h2', null, 'MATCH STATS'), h('span', { 'class': 'y' }, m.minute() + "'")));
      panel.appendChild(h('div', { 'class': 'center' }, swatch(KIT[0]), ' ' + H.club.name + ' ', h('span', { 'class': 'w' }, m.score[0] + ' - ' + m.score[1]), ' ' + A.club.name + ' ', swatch(KIT[1])));
      var sb = h('div', { 'class': 'mstats full' }); drawStats(sb, m.stats(), KIT); panel.appendChild(sb);
      panel.appendChild(h('div', { 'class': 'c small' }, 'EVENTS'));
      panel.appendChild(eventList(m.ev, H.club, A.club));
      panel.appendChild(h('div', { 'class': 'c small' }, 'MATCH RATINGS'));
      var cols = h('div', { 'class': 'split' });
      [H, A].forEach(function (tm) {
        var l = h('div', { 'class': 'list small' }, h('div', { 'class': 'w' }, swatch(KIT[tm.side]), ' ' + tm.club.name));
        Object.keys(tm.mr).map(Number).sort(function (a, b) { return tm.mr[b] - tm.mr[a]; }).forEach(function (id) {
          var p = m.P(id), on = tm.on.indexOf(id) >= 0;
          l.appendChild(h('div', { 'class': 'item' + (on ? '' : ' dim') }, h('span', { 'class': 'pos pos' + p.p }, G.posOf(p)), h('span', { 'class': 'grow' }, p.n,
            tm.yel[id] ? h('span', { 'class': 'ycard' }) : null, tm.sentOff[id] ? h('span', { 'class': 'rcard' }) : null, !on && !tm.sentOff[id] ? h('span', { 'class': 'dim' }, ' (OFF)') : null),
            h('span', { 'class': 'num ' + mrCls(tm.mr[id]) }, tm.mr[id].toFixed(1))));
        });
        cols.appendChild(l);
      });
      panel.appendChild(cols);
      panel.appendChild(h('div', { 'class': 'row-btns' }, btn('RESUME ►', function () { panel.style.display = 'none'; paused = false; last = performance.now(); }, 'go')));
    }

    // ---- subs panel ----
    var selOut = null, selIn = null;
    var halfTime = false;
    var selGap = null;
    function openPanel(outId, msg) { if (finished) return; paused = true; selOut = outId; selIn = null; selGap = null; drawPanel(msg); panel.style.display = 'flex'; }
    function resume() { panel.style.display = 'none'; paused = false; halfTime = false; last = performance.now(); }
    function drawPanel(msg) {
      panel.innerHTML = '';
      var canSub = ut.subsLeft > 0 && selOut != null && selIn != null;
      if (halfTime) {
        panel.appendChild(h('div', { 'class': 'bar' }, h('h2', { 'class': 'c' }, htTitle), h('span', { 'class': 'y' }, H.club.name + ' ' + m.score[0] + '-' + m.score[1] + ' ' + A.club.name)));
        var hs = h('div', { 'class': 'mstats full' }); drawStats(hs, m.stats(), KIT); panel.appendChild(hs);
        var evs = m.ev.filter(function (e) { return e.type !== 'pen'; });
        if (evs.length) panel.appendChild(eventList(evs, H.club, A.club));
        panel.appendChild(h('div', { 'class': 'c small' }, 'MAKE CHANGES FOR THE SECOND HALF (SUBS LEFT: ' + ut.subsLeft + ')'));
      } else panel.appendChild(h('div', { 'class': 'bar' }, h('h2', null, 'SUBS LEFT: ' + ut.subsLeft), h('span', { 'class': 'small c' }, m.minute() + "'")));
      if (msg) panel.appendChild(h('div', { 'class': 'r' }, msg));
      panel.appendChild(h('div', { 'class': 'chips' }, Object.keys(G.FORMATIONS).map(function (f) {
        return btn(f, function () { m.setFormation(ut, f); drawPanel(); }, f === ut.formation ? 'on' : 'alt');
      })));
      panel.appendChild(tacticChips(ut.ment, ut.pass, function (mt, ps, pr) { m.setTactics(ut, mt, ps, pr); refresh(); drawPanel(); }, ut.press));
      var cols = h('div', { 'class': 'split' });
      var onL = h('div', { 'class': 'list' }, h('div', { 'class': 'c small' }, 'ON THE PITCH: TAP ONE, THEN A SUB TO BRING ON OR ANOTHER PLAYER TO SWAP POSITIONS'),
        h('div', { 'class': 'item small dim' }, h('span', { 'class': 'grow' }, ''), h('span', { 'class': 'cf' }, 'FIT'), h('span', { 'class': 'cr' }, 'MATCH')));
      ut.on.forEach(function (id, i) {
        var p = m.P(id), f = Math.round(m.fit(ut, id));
        onL.appendChild(h('div', { 'class': 'item' + (selOut === id ? ' sel' : ''), onclick: function () {
            if (selGap) { m.movePos(ut, id, selGap); selGap = null; selOut = null; refresh(); drawPanel(); return; }
            if (selOut === id) selOut = null;                                         // tap again to unselect
            else if (selOut != null && ut.on.indexOf(selOut) >= 0) { m.swapPos(ut, selOut, id); selOut = null; refresh(); }   // second player: swap positions
            else selOut = id;
            drawPanel();
          } },
          h('span', { 'class': 'pos pos' + ut.slots[i] }, ut.roles[i]), h('span', { 'class': 'grow' }, p.n, G.posOf(p) !== ut.roles[i] ? h('span', { 'class': 'small dim' }, ' (' + G.posOf(p) + ')') : null),
          ut.injured[id] ? h('span', { 'class': 'r small cf' }, 'INJ') : h('span', { 'class': 'small cf ' + fitCls(f) }, f + '%'),
          h('span', { 'class': 'num cr ' + mrCls(ut.mr[id]) }, ut.mr[id].toFixed(1))));
      });
      // after a red card: the empty position(s) - tap a player, then the gap, to move him into it
      m.gaps(ut).forEach(function (g) {
        onL.appendChild(h('div', { 'class': 'item gap' + (selGap === g.role ? ' sel' : ''), onclick: function () {
            if (selOut != null && ut.on.indexOf(selOut) >= 0) { m.movePos(ut, selOut, g.role); selOut = null; selGap = null; refresh(); }
            else selGap = selGap === g.role ? null : g.role;
            drawPanel();
          } },
          h('span', { 'class': 'pos pos' + g.slot }, g.role), h('span', { 'class': 'grow r' }, 'EMPTY (SENT OFF) - TAP A PLAYER TO MOVE HIM HERE')));
      });
      var benchL = h('div', { 'class': 'list' }, h('div', { 'class': 'c small' }, 'BENCH'),
        h('div', { 'class': 'item small dim' }, h('span', { 'class': 'grow' }, ''), h('span', { 'class': 'ca' }, 'AGE'), h('span', { 'class': 'cf' }, 'FIT'), h('span', { 'class': 'cr' }, 'RAT')));
      if (!ut.bench.length) benchL.appendChild(h('div', { 'class': 'dim' }, 'NOBODY LEFT'));
      ut.bench.slice().sort(function (a, b) { return byPos(m.P(a), m.P(b)); }).forEach(function (id) {
        var p = m.P(id);
        benchL.appendChild(h('div', { 'class': 'item' + (selIn === id ? ' sel' : ''), onclick: function () { selIn = id; drawPanel(); } },
          h('span', { 'class': 'pos pos' + p.p }, G.posOf(p)), h('span', { 'class': 'grow' }, p.n),
          h('span', { 'class': 'small ca' }, p.a), h('span', { 'class': 'small cf ' + fitCls(fitOf(p)) }, fitOf(p) + '%'), h('span', { 'class': 'num cr w' }, p.r)));
      });
      cols.appendChild(onL); cols.appendChild(benchL); panel.appendChild(cols);
      panel.appendChild(h('div', { 'class': 'row-btns' },
        btn('MAKE SUB', function () { if (m.sub(ut, selOut, selIn)) { selOut = selIn = null; refresh(); drawPanel(); } }, 'go', !canSub),
        btn(halfTime ? 'KICK OFF 2ND HALF ►' : 'RESUME ►', resume)));
    }
    cv.addEventListener('pointerdown', function (e) {
      if (cs) { endCut(performance.now()); return; }
      if (finished || paused) return;
      var r = cv.getBoundingClientRect(), p = toPitch(e.clientX - r.left, e.clientY - r.top), best = null, bd = 6;
      ut.on.forEach(function (id) { var d = dp[id]; if (!d) return; var dd = Math.hypot(d.x - p.x, d.y - p.y + 2); if (dd < bd) { bd = dd; best = id; } });
      if (best != null) openPanel(best, '');
    });

    var alive = true, raf, ro = new ResizeObserver(function () { size(); });
    ro.observe(wrap); size(); refresh();
    raf = requestAnimationFrame(loop);
    stopAnim = function () { alive = false; cancelAnimationFrame(raf); ro.disconnect(); };
  };

  // ---------- squad ----------
  var POS_ORDER = ['GK', 'LB', 'CB', 'RB', 'DM', 'CM', 'LM', 'RM', 'AM', 'LW', 'RW', 'ST'];
  var POS_LONG = { GK: 'GOALKEEPERS', LB: 'LEFT BACKS', CB: 'CENTRE BACKS', RB: 'RIGHT BACKS', DM: 'DEFENSIVE MIDFIELD', CM: 'CENTRAL MIDFIELD', LM: 'LEFT MIDFIELD', RM: 'RIGHT MIDFIELD', AM: 'ATTACKING MIDFIELD', LW: 'LEFT WINGERS', RW: 'RIGHT WINGERS', ST: 'STRIKERS' };
  function posRank(p) { var i = POS_ORDER.indexOf(G.posOf(p)); return i < 0 ? 99 : i; }
  // goalkeepers first, then defence through to attack; best first in each position
  function byPos(a, b) { return posRank(a) - posRank(b) || b.r - a.r; }
  SCREENS.squad = function (sortKey) {
    var c = G.userClub(), xi = G.lineup(c), key = sortKey || 'pos';
    var cols = [['a', 'AGE'], ['nt', 'NAT'], ['r', 'RAT'], ['fit', 'FIT'], ['avg', 'AVG']].concat(G.SKILLS.map(function (k) { return [k[0], { pa: 'PAS', pc: 'PAC', sh: 'SHO', tk: 'TAC', gk: 'GK', at: 'ATT', df: 'DEF' }[k[0]]]; }));
    function val(p, k) { return k === 'a' ? p.a : k === 'nt' ? G.natOf(p) : k === 'r' ? p.r : k === 'fit' ? fitOf(p) : k === 'avg' ? (p.rn ? Math.round(p.rs / p.rn * 10) / 10 : 0) : G.skill(p, k); }
    var list = c.squad.map(plr).sort(function (x, y) {
      if (key === 'pos') return posRank(x) - posRank(y) || y.r - x.r;
      return key === 'a' ? x.a - y.a : key === 'nt' ? (val(x, 'nt') < val(y, 'nt') ? -1 : 1) : val(y, key) - val(x, key);
    });
    add(topbar('SQUAD · ' + c.squad.length + ' PLAYERS'),
      h('div', { 'class': 'small c' }, 'TAP A HEADING TO SORT · TAP A PLAYER FOR DETAILS'),
      h('div', { 'class': 'small' }, h('span', { 'class': 'y' }, '★'), ' IN TEAM · ', h('span', { 'class': 'r' }, '+3'), ' INJURED (WEEKS) · ', h('span', { 'class': 'y' }, '◆'), ' INTERNATIONAL DUTY · ', h('span', { 'class': 'o' }, '◷'), ' CONTRACT ENDING · FIT = FITNESS · AVG = AVERAGE MATCH RATING'));
    var head = h('tr', null,
      h('th', { 'class': 'sq-name' + (key === 'pos' ? ' on' : ''), onclick: function () { replace('squad', 'pos'); } }, 'POS · PLAYER'),
      cols.map(function (k) { return h('th', { 'class': key === k[0] ? 'on' : '', onclick: function () { replace('squad', k[0]); } }, k[1]); }));
    var tb = h('table', { 'class': 'squad' }, head), lastPos = null;
    list.forEach(function (p) {
      // position headings (GOALKEEPERS, LEFT BACKS...) when sorted by position
      if (key === 'pos' && G.posOf(p) !== lastPos) {
        lastPos = G.posOf(p);
        tb.appendChild(h('tr', { 'class': 'grp' }, h('td', { 'class': 'sq-name c' }, POS_LONG[lastPos] || lastPos), h('td', { colspan: cols.length })));
      }
      var tags = [];
      if (xi.indexOf(p.id) >= 0) tags.push(h('span', { 'class': 'y' }, '★ '));
      tb.appendChild(h('tr', { onclick: function () { go('player', p.id); } },
        h('td', { 'class': 'sq-name' }, h('span', { 'class': 'pos' + p.p, style: 'display:inline-block;width:1.7em' }, G.posOf(p)), tags, (surname(p.n) ? p.n.split(' ')[0][0] + '. ' + surname(p.n) : p.n),
          p.inj > 0 ? h('span', { 'class': 'r' }, ' +' + p.inj) : null,
          G.onDuty(p) ? h('span', { 'class': 'y' }, ' ◆') : null,
          G.yearsLeft(p) <= 1 ? h('span', { 'class': 'o' }, ' ◷') : null),
        cols.map(function (k) {
          var v = val(p, k[0]);
          var cls = k[0] === 'a' ? '' : k[0] === 'nt' ? (G.onDuty(p) ? 'y' : 'dim') : k[0] === 'fit' ? fitCls(v) : k[0] === 'avg' ? (v ? mrCls(v) : 'dim') : v >= 80 ? 'g' : v >= 65 ? 'w' : v >= 50 ? 'y' : 'r dim';
          return h('td', { 'class': cls + (key === k[0] ? ' on' : '') }, k[0] === 'fit' ? v + '%' : k[0] === 'avg' ? (v ? v.toFixed(1) : '-') : v);
        })));
    });
    var sc = h('div', { 'class': 'scroll' }, tb);
    add(sc, h('div', { 'class': 'small dim' }, 'GREEN 80+ · WHITE 65+ · YELLOW 50+ · RED BELOW 50'));
    // bring the sorted column into view on narrow screens
    var th = tb.querySelector('th.on');
    if (th && key !== 'pos') { var nameW = tb.querySelector('th.sq-name').getBoundingClientRect().width + 40; sc.scrollLeft = Math.max(0, th.offsetLeft - nameW); }
  };
  // ---------- academy ----------
  SCREENS.academy = function () {
    var S = G.S, A = S.academy, c = G.userClub();
    if (!A) { back(); return; }
    var left = G.ACAD_MOVES - A.used, nx = G.academyNextChange();
    var msg = h('div', { 'class': 'box', style: 'display:none' });
    function say(t, cls) { msg.style.display = ''; msg.className = 'box ' + (cls || ''); msg.textContent = t; }
    add(topbar('ACADEMY'),
      h('div', { 'class': 'bar small' }, h('span', null, 'MOVES LEFT ', h('span', { 'class': left ? 'g' : 'r' }, left + '/' + G.ACAD_MOVES)),
        h('span', null, 'SQUAD ' + c.squad.length + '/' + G.MAX_SQUAD), h('span', null, nx ? 'LIST CHANGES IN ' + nx + (nx === 1 ? ' WEEK' : ' WEEKS') : 'SEASON ENDING')),
      h('div', { 'class': 'small dim' }, 'YOUNGSTERS AGED 15-18. MOVE UP TO ' + G.ACAD_MOVES + ' A SEASON INTO THE FIRST TEAM. EVERY 4 WEEKS A FEW LEAVE AND NEW ONES ARRIVE, SO DON\'T WAIT TOO LONG ON A GEM.'), msg);
    var tb = h('table', { 'class': 'squad' }, h('tr', null, h('th', { 'class': 'sq-name' }, 'POS · PLAYER'), ['AGE', 'NAT', 'RAT', 'POT'].map(function (x) { return h('th', null, x); }), h('th', null, '')));
    A.list.slice().sort(function (x, y) { return y.pot - x.pot; }).forEach(function (p) {
      var up = btn('MOVE UP', function () {
        if (this.dataset.sure !== '1') { this.dataset.sure = '1'; this.textContent = 'SURE?'; return; }
        var err = G.promoteProspect(p.id); if (err) { say(err); this.textContent = 'MOVE UP'; this.dataset.sure = ''; return; }
        autosave(); replace('academy');
      }, 'go', left <= 0);
      tb.appendChild(h('tr', { onclick: function () { say(p.n + ' · ' + NATIONS[G.natOf(p)] + ' · ' + ROLE_NAME[G.posOf(p)], 'hl'); } },
        h('td', { 'class': 'sq-name' }, h('span', { 'class': 'pos' + p.p, style: 'display:inline-block;width:1.7em' }, G.posOf(p)), p.n.split(' ')[0][0] + '. ' + (surname(p.n) || p.n),
          p.isNew ? h('span', { 'class': 'y' }, ' NEW') : null),
        h('td', null, p.a), h('td', { 'class': 'dim' }, G.natOf(p)),
        h('td', { 'class': p.r >= 65 ? 'g' : p.r >= 50 ? 'w' : p.r >= 40 ? 'y' : 'r dim' }, p.r),
        h('td', { 'class': p.pot >= 80 ? 'g' : p.pot >= 68 ? 'w' : p.pot >= 55 ? 'y' : 'r dim' }, p.pot),
        h('td', null, up)));
    });
    add(h('div', { 'class': 'scroll' }, tb), h('div', { 'class': 'small dim' }, 'RAT = ABILITY NOW · POT = HOW GOOD HE CAN BECOME · NEW = ARRIVED IN THE LAST CHANGE'));
  };
  // ---------- tables ----------
  SCREENS.table = function (lid) {
    var lg = G.S.leagues[lid];
    add(topbar('LEAGUE TABLES'));
    add(h('div', { 'class': 'chips' }, Object.keys(G.S.leagues).map(function (id) {
      return btn(G.S.leagues[id].short || G.S.leagues[id].name, function () { replace('table', id); }, id === lid ? 'on' : 'alt');
    })));
    var n = lg.clubs.length, pr = G.PROMO[lid], upN = pr ? pr.auto : 0, poA = pr ? pr.po[0] - 1 : -1, poB = pr ? pr.po[1] - 1 : -1, downN = G.swapCount(lid, 'down');
    // home and away records, worked out from the results played so far
    var rec = {};
    lg.clubs.forEach(function (c) { rec[c] = { h: { w: 0, d: 0, l: 0, gf: 0, ga: 0, pts: 0 }, a: { w: 0, d: 0, l: 0, gf: 0, ga: 0, pts: 0 } }; });
    function addRec(r, f, a) { r.gf += f; r.ga += a; if (f > a) { r.w++; r.pts += 3; } else if (f === a) { r.d++; r.pts++; } else r.l++; }
    (lg.rounds || []).forEach(function (rd) { rd.forEach(function (f) {
      if (f.hg == null || !rec[f.h] || !rec[f.a]) return;
      addRec(rec[f.h].h, f.hg, f.ag); addRec(rec[f.a].a, f.ag, f.hg);
    }); });
    function gd(x) { var d = x.gf - x.ga; return (d > 0 ? '+' : '') + d; }
    function grp(label, cls) { return h('th', { colspan: 6, 'class': 'grp ' + cls }, label); }
    var tb = h('table', { 'class': 'ltable' },
      h('tr', null, h('th', { 'class': 'club stk1' }, ''), h('th', { colspan: 3, 'class': 'grp' }, ''), h('th', { colspan: 5, 'class': 'grp' }, 'OVERALL'), grp('HOME', 'c'), grp('AWAY', 'o'), h('th', null, '')),
      h('tr', null, h('th', { 'class': 'club stk1' }, '#  CLUB'),
        ['P', 'GD', 'PTS', 'W', 'D', 'L', 'F', 'A'].map(function (x, i) { return h('th', { 'class': i === 0 || i === 3 ? 'sep' : '' }, x); }),
        ['W', 'D', 'L', 'F', 'A', 'PTS'].map(function (x, i) { return h('th', { 'class': 'c' + (i === 0 ? ' sep' : '') }, x); }),
        ['W', 'D', 'L', 'F', 'A', 'PTS'].map(function (x, i) { return h('th', { 'class': 'o' + (i === 0 ? ' sep' : '') }, x); }),
        h('th', { 'class': 'sep' }, 'FORM')));
    var upSet = G.sortedTable(lg).filter(function (c) { return !club(c).res; }).slice(0, upN);      // reserve sides can't go up
    G.sortedTable(lg).forEach(function (cid, i) {
      var t = lg.table[cid], r = rec[cid], cls = (cid === G.S.user ? 'me ' : '') + (upSet.indexOf(cid) >= 0 ? 'up' : i >= poA && i <= poB ? 'po' : i >= n - downN ? 'down' : '');
      function part(x) { return [x.w, x.d, x.l, x.gf, x.ga].map(function (v, j) { return h('td', { 'class': j === 0 ? 'sep' : '' }, v); }).concat([h('td', { 'class': 'w' }, x.pts)]); }
      tb.appendChild(h('tr', { 'class': cls }, h('td', { 'class': 'club stk1' }, h('span', { 'class': 'pn' }, i + 1), club(cid).name),
        h('td', { 'class': 'sep' }, t.p), h('td', null, gd(t)), h('td', { 'class': 'w' }, t.pts),
        h('td', { 'class': 'sep' }, t.w), h('td', null, t.d), h('td', null, t.l), h('td', null, t.gf), h('td', null, t.ga),
        part(r.h), part(r.a),
        h('td', { 'class': 'sep form' }, (t.form || '').split('').map(function (c) { return h('span', { 'class': c === 'W' ? 'g' : c === 'L' ? 'r' : 'y' }, c); }))));
    });
    if (pr) add(h('div', { 'class': 'small' }, h('span', { 'class': 'g' }, '■ PROMOTED'), '  ', pr.po[0] > 0 ? h('span', { 'class': 'y' }, '■ PLAY-OFFS (' + pr.po[0] + 'TH-' + pr.po[1] + 'TH)') : null, '  ', h('span', { 'class': 'r' }, '■ RELEGATED')));
    else if (downN) add(h('div', { 'class': 'small' }, h('span', { 'class': 'r' }, '■ RELEGATED')));
    add(h('div', { 'class': 'small c' }, 'SWIPE ACROSS FOR HOME AND AWAY RECORDS'), h('div', { 'class': 'scroll' }, tb));
  };

  // ---------- fixtures ----------
  SCREENS.fixtures = function () {
    var me = G.S.user;
    add(topbar('FIXTURES ' + seasonName()));
    var l = h('div', { 'class': 'list' });
    var all = G.clubFixtures(me).map(function (x) { return { week: x.week, f: x.f, tag: '' }; });
    Object.keys(G.S.cups).forEach(function (k) {
      G.S.cups[k].rounds.forEach(function (r) { r.ties.forEach(function (t) { if (t.h === me || t.a === me) all.push({ week: r.week, f: t, tag: k }); }); });
    });
    all.sort(function (a, b) { return a.week - b.week || (a.tag ? -1 : 1); });
    all.forEach(function (x) {
      var f = x.f, home = f.h === me, opp = club(home ? f.a : f.h), res = '', cls = '';
      if (f.hg !== null) {
        var us = home ? f.hg : f.ag, them = home ? f.ag : f.hg;
        res = us + '-' + them; cls = us > them ? 'g' : us < them ? 'r' : 'o';
        if (f.pen) { res += 'P'; cls = f.win === me ? 'g' : 'r'; }
      }
      l.appendChild(h('div', { 'class': 'item' + (x.week === G.S.week ? ' sel' : '') },
        h('span', { 'class': 'c small', style: 'width:5.2em' }, G.dateOf(x.week, null, true, !!x.tag)), h('span', { style: 'width:1.4em' }, home ? 'H' : 'A'),
        h('span', { 'class': 'grow' }, opp.name, x.tag ? h('span', { 'class': 'small c' }, ' ' + x.tag) : null), h('span', { 'class': cls, style: 'width:3em;text-align:right' }, res)));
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
    add(h('div', { 'class': 'list' }, G.S.news.map(function (n) { return h('div', { 'class': 'item' }, h('span', { 'class': 'c small', style: 'width:4.6em' }, G.dateOf(n.w, n.s, true)), h('span', { 'class': 'grow', style: 'white-space:normal' }, n.t)); })));
  };

  SCREENS.save = function () {
    add(topbar('SAVE GAME'), h('p', { 'class': 'small' }, 'THE GAME ALSO SAVES ITSELF AFTER EVERY MATCH.'));
    [1, 2, 3].forEach(function (i) {
      var s = 'fm_slot' + i, m = G.meta(s);
      add(h('div', { 'class': 'item', onclick: function () {
        if (m && !this.classList.contains('sel')) { this.classList.add('sel'); this.querySelector('.grow').textContent = 'TAP AGAIN TO OVERWRITE'; return; }
        if (G.save(s)) { G.news('Game saved to slot ' + i + '.'); replace('save'); } else this.querySelector('.grow').textContent = 'SAVE FAILED - STORAGE FULL?';
      } }, h('span', { 'class': 'c' }, 'SLOT ' + i), h('span', { 'class': 'grow' }, m ? m.club + ' · ' + m.season + ' WK ' + m.week : 'EMPTY')));
    });
    // move this game to another phone / the app
    var out = h('div', { 'class': 'small', style: 'display:none' }), area = h('textarea', { 'class': 'code', readonly: 'readonly', style: 'display:none' });
    function withCode(fn) { out.style.display = ''; out.textContent = 'PACKING UP YOUR GAME...'; G.exportCode().then(fn).catch(function (e) { out.textContent = 'COULD NOT EXPORT: ' + e.message; }); }
    add(h('h2', { 'class': 'c' }, 'MOVE THIS GAME TO ANOTHER DEVICE'),
      h('p', { 'class': 'small' }, 'EXPORT YOUR GAME, THEN USE "IMPORT A GAME" ON THE LOAD SCREEN OF THE OTHER DEVICE.'),
      h('div', { 'class': 'row-btns' },
        btn('SAVE AS FILE', function () {
          withCode(function (code) {
            var name = 'football-manager-' + G.userClub().name.replace(/[^A-Za-z0-9]+/g, '-') + '-' + G.S.season + '-wk' + G.S.week + '.txt';
            if (window.Android && Android.shareFile) { Android.shareFile(name, code); out.textContent = 'CHOOSE WHERE TO SAVE IT (E.G. FILES OR DRIVE).'; return; }
            var viaClaude = window.claude && claude.use ? claude.use('downloads') : Promise.resolve(null);
            var plain = function () { try {
              var a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([code], { type: 'text/plain' })); a.download = name;
              document.body.appendChild(a); a.click(); a.remove();
              out.textContent = 'SAVED AS ' + name + ' (CHECK YOUR DOWNLOADS). IF NOTHING DOWNLOADED, USE COPY CODE INSTEAD.';
            } catch (e) { out.textContent = 'DOWNLOAD BLOCKED HERE - USE COPY CODE INSTEAD.'; } };
            out.textContent = 'SAVING...';
            Promise.race([viaClaude, new Promise(function (r) { setTimeout(function () { r(null); }, 3000); })]).then(function (dl) {
              if (!dl) return plain();
              dl.save({ filename: name, data: code }).then(function () { out.textContent = 'SAVED AS ' + name + ' (CHECK YOUR DOWNLOADS).'; },
                function () { out.textContent = 'THE FILE WASN\'T SAVED - TRY AGAIN, OR USE COPY CODE.'; });
            });
          });
        }),
        btn('COPY CODE', function () {
          withCode(function (code) {
            area.value = code; area.style.display = '';
            var done = function () { out.textContent = 'COPIED! (' + Math.round(code.length / 1000) + 'K CHARACTERS) PASTE IT INTO "IMPORT A GAME" ON THE OTHER DEVICE.'; };
            var manual = function () { area.focus(); area.select(); out.textContent = 'COPYING IS BLOCKED HERE: THE CODE IS IN THE BOX BELOW - PRESS AND HOLD IT, SELECT ALL, COPY.'; };
            if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(code).then(done, manual); else manual();
          });
        }, 'alt')), out, area);
  };

  // ---------- squad / player ----------
  SCREENS.player = function (pid) {
    var p = plr(pid);
    if (!p) { back(); return; }
    var mine = p.c === G.S.user, c = club(p.c) || { name: 'FREE AGENT' }, POS = { G: 'GOALKEEPER', D: 'DEFENDER', M: 'MIDFIELDER', F: 'FORWARD' };
    var potTxt = p.pot - p.r >= 8 ? 'BRIGHT' : p.pot - p.r >= 3 ? 'SOME' : 'AT PEAK';
    var msg = h('div', { 'class': 'box', style: 'display:none' });
    function say(t, cls) { msg.style.display = ''; msg.className = 'box ' + (cls || ''); msg.textContent = t; }
    add(topbar(mine ? 'PLAYER' : c.name), h('h1', null, p.n),
      h('div', { 'class': 'box' }, row('CLUB', c.name), row('NATIONALITY', NATIONS[G.natOf(p)] || G.natOf(p)), row('POSITION', POS[p.p] + ' · ' + ROLE_NAME[G.posOf(p)], 'pos' + p.p), row('AGE', p.a), row('RATING', p.r, 'y'), row('FITNESS', fitOf(p) + '%', fitCls(fitOf(p))), row('AVG MATCH RATING', p.rn ? (p.rs / p.rn).toFixed(1) + ' (' + p.rn + ' GAMES)' : '-'), row('POTENTIAL', potTxt),
        row('VALUE', money(G.value(p))), row('WAGE', money(G.wage(p)) + '/WK'),
        G.isFree(p) ? row('CONTRACT', 'OUT OF CONTRACT', 'g') : row('CONTRACT', 'TO ' + (p.ct + 1) + ' · ' + G.yearsLeft(p) + ' YR' + (G.yearsLeft(p) === 1 ? '' : 'S') + ' LEFT' + (p.pre != null ? ' · JOINING ' + club(p.pre).name : ''), G.yearsLeft(p) <= 1 ? 'o' : 'w'),
        row('APPEARANCES', p.ap), row('GOALS', p.g), row('ASSISTS', p.as || 0), row('PASS ACCURACY', p.pa ? Math.round(100 * p.pk / p.pa) + '%' : '-'), row('SHOTS (ON TARGET)', (p.sh || 0) + ' (' + (p.so || 0) + ')'), row('GOALS PER SHOT', p.sh ? Math.round(100 * p.g / p.sh) + '%' : '-'), p.cp ? row('INTERNATIONAL CALL-UPS', p.cp + (G.onDuty(p) ? ' · AWAY ON DUTY' : ''), G.onDuty(p) ? 'y' : 'w') : null,
        row('FITNESS', p.inj > 0 ? 'INJURED (' + p.inj + ' WK)' : 'FIT', p.inj > 0 ? 'r' : 'g')),
      h('div', { 'class': 'box skills' }, h('div', { 'class': 'c small' }, 'SKILLS'), G.SKILLS.map(function (k) {
        var v = G.skill(p, k[0]);
        return h('div', { 'class': 'sk' }, h('span', null, k[1]), h('div', { 'class': 'skbar' }, h('div', { style: 'width:' + v + '%;background:' + (v >= 75 ? 'var(--green)' : v >= 50 ? 'var(--yellow)' : 'var(--red)') })), h('b', null, v));
      })), msg);
    if (mine && G.yearsLeft(p) <= 2) {
      var rbw = G.baseWage(p), want = G.renewAsk(p), rchips = [];
      var RO = [1, 1.25, 1.5, 2, 2.5].concat([p.wm || 1, want]).sort(function (a, b) { return a - b; }).filter(function (x, i, a) { return !i || x - a[i - 1] > 0.001; });
      var rwm = want;
      var rwl = function (x) { return money(Math.round(rbw * x / 50) * 50) + '/WK'; };
      add(h('div', { 'class': 'box' }, row('WAGE NOW', money(G.wage(p)) + '/WK'), row('WAGE HE WANTS TO STAY', rwl(want), 'y')),
        h('div', { 'class': 'c small' }, 'WAGE YOU OFFER:'), h('div', { 'class': 'chips wrap' }, RO.map(function (x) {
          var b = btn(rwl(x), function () { rwm = x; rchips.forEach(function (c, i) { c.className = RO[i] === rwm ? 'on' : 'alt'; }); }, x === rwm ? 'on' : 'alt'); rchips.push(b); return b;
        })));
      add(h('div', { 'class': 'c small' }, G.yearsLeft(p) <= 1 ? 'HIS CONTRACT ENDS THIS SEASON. RENEW IT OR HE LEAVES FOR FREE IN THE SUMMER.' : 'RENEW HIS CONTRACT:'),
        h('div', { 'class': 'row-btns' }, [1, 2, 3].map(function (y) {
          return btn('+' + y + (y === 1 ? ' YEAR' : ' YEARS'), function () { var err = G.renew(pid, y, rwm); if (err) { say(err); return; } autosave(); replace('player', pid); }, y === 2 ? 'go' : 'alt');
        })));
    }
    if (!mine) {
      var me0 = G.userClub(), free = G.isFree(p), pre = G.preEligible(p), ask = free || pre ? 0 : G.askingPrice(p);
      var wa = G.wageAsk(p, me0), rv = G.rivalsFor(p, ask), bw = G.baseWage(p), WO = [1, 1.25, 1.5, 2, 2.5];
      var wm = wa.no ? 1 : (WO.filter(function (x) { return x >= wa.mult - 0.001; })[0] || 2.5), chips = [];
      var canBuy = free || pre || G.windowOpen();
      var nowAsk = pre && G.windowOpen() ? G.askingPrice(p) : 0;
      function wl(x) { return money(Math.round(bw * x / 50) * 50) + '/WK'; }
      add(h('div', { 'class': 'box hl' },
        row(free ? 'TRANSFER FEE' : pre ? 'TRANSFER FEE (CONTRACT ENDING)' : 'ASKING PRICE', free || pre ? 'FREE' : money(ask), 'y'), row('YOUR BUDGET', money(me0.budget)),
        row('WAGE HE WANTS', wa.no ? 'WON\'T JOIN YOU' : wl(wa.mult), wa.no ? 'r' : 'w'),
        wa.no ? h('div', { 'class': 'r small' }, 'HE DOESN\'T THINK ' + me0.name + ' ARE BIG ENOUGH. NO WAGE WILL CHANGE HIS MIND.') : wa.gap > 0 ? h('div', { 'class': 'o small' }, 'HE THINKS HE\'S TOO GOOD FOR YOUR CLUB, SO HE WANTS EXTRA MONEY.') : null,
        rv.length ? h('div', { 'class': 'o small' }, 'OTHER CLUBS INTERESTED: ' + rv.slice(0, 3).map(function (c) { return c.name; }).join(', ') + (rv.length > 3 ? ' +' + (rv.length - 3) + ' MORE' : '') + '. A BIGGER CLUB MAY BEAT YOU TO HIM.') : null,
        pre ? h('div', { 'class': 'g small' }, 'HIS CONTRACT ENDS THIS SUMMER, SO YOU CAN AGREE A FREE TRANSFER NOW AND HE JOINS AFTER THE SEASON' + (nowAsk ? ', OR PAY ' + money(nowAsk) + ' TO SIGN HIM TODAY.' : '.')) : null,
        p.pre != null ? h('div', { 'class': 'r small' }, 'HE HAS ALREADY AGREED TO JOIN ' + club(p.pre).name + '.') : null,
        !canBuy ? h('div', { 'class': 'r small' }, 'THE WINDOW IS SHUT. YOU CAN BUY IN WEEKS ' + G.WINDOWS[0][0] + '-' + G.WINDOWS[0][1] + ' AND ' + G.WINDOWS[1][0] + '-' + G.WINDOWS[1][1] + '.') : null));
      if (!wa.no) {
        add(h('div', { 'class': 'c small' }, 'WAGE YOU OFFER:'), h('div', { 'class': 'chips wrap' }, WO.map(function (x) {
          var b = btn(wl(x), function () { wm = x; chips.forEach(function (c, i) { c.className = WO[i] === wm ? 'on' : 'alt'; }); }, x === wm ? 'on' : 'alt'); chips.push(b); return b;
        })));
      }
      if (free || pre) add(h('div', { 'class': 'row-btns' }, btn(pre ? 'AGREE FREE TRANSFER' : 'SIGN HIM', function () { var r = G.tryBuy(pid, 0, wm); say(r.msg, r.ok ? 'hl' : ''); if (r.ok) { autosave(); this.parentNode.remove(); } }, 'go', !canBuy || wa.no || p.pre != null),
        nowAsk ? btn('SIGN NOW · ' + money(nowAsk), function () { var r = G.tryBuy(pid, nowAsk, wm, true); say(r.msg, r.ok ? 'hl' : ''); if (r.ok) { autosave(); this.parentNode.remove(); } }, 'alt', wa.no) : null));
      else add(h('div', { 'class': 'row-btns' },
        btn('BID ' + money(Math.round(ask * 0.8 / 1000) * 1000), function () { var r = G.tryBuy(pid, Math.round(ask * 0.8 / 1000) * 1000, wm); say(r.msg, r.ok ? 'hl' : ''); if (r.ok) { autosave(); this.parentNode.remove(); } }, 'alt', !canBuy || wa.no),
        btn('PAY ' + money(ask), function () { var r = G.tryBuy(pid, ask, wm); say(r.msg, r.ok ? 'hl' : ''); if (r.ok) { autosave(); this.parentNode.remove(); } }, 'go', !canBuy || wa.no)));
    } else {
      var offer = (G.S.offers || []).filter(function (o) { return o.pid === pid; })[0];
      var bx = h('div', { 'class': 'list', style: 'gap:8px' });
      if (offer) bx.appendChild(h('div', { 'class': 'box hl' }, club(offer.club).name + ' HAVE OFFERED ' + money(offer.fee) + '.'));
      bx.appendChild(h('div', { 'class': 'row-btns' },
        btn(offer ? 'ACCEPT ' + money(offer.fee) : 'FIND A BUYER', function () {
          if (!G.canSell()) { say('THE WINDOW IS SHUT.'); return; }
          var o = offer || G.bestBid(pid);
          if (!o) { say('NO CLUB WANTS TO BUY HIM RIGHT NOW.'); return; }
          if (!offer) { offer = o; say(club(o.club).name + ' WILL PAY ' + money(o.fee) + '. TAP ACCEPT TO SELL.', 'hl'); this.textContent = 'ACCEPT ' + money(o.fee); return; }
          var err = G.sellTo(pid, o.club, o.fee); if (err) { say(err); return; }
          autosave(); say(p.n + ' HAS BEEN SOLD.', 'hl'); bx.remove();
        }, 'go', !G.canSell()),
        btn('RELEASE', function () {
          if (this.dataset.sure !== '1') { this.dataset.sure = '1'; this.textContent = 'TAP AGAIN'; return; }
          var err = G.release(pid); if (err) { say(err); return; } autosave(); back();
        }, 'danger')));
      add(bx);
    }
  };

  // ---------- transfers ----------
  SCREENS.transfers = function (tab) {
    var me = G.userClub(), S = G.S;
    add(topbar('TRANSFERS'),
      h('div', { 'class': 'bar small' }, h('span', null, 'BUDGET ', h('span', { 'class': 'w' }, money(me.budget))), h('span', null, 'SQUAD ' + me.squad.length + '/' + G.MAX_SQUAD),
        h('span', { 'class': G.windowOpen() ? 'g' : 'r' }, G.windowOpen() ? 'WINDOW OPEN' : 'WINDOW SHUT (WKS ' + G.WINDOWS[0][0] + '-' + G.WINDOWS[0][1] + ', ' + G.WINDOWS[1][0] + '-' + G.WINDOWS[1][1] + ')')),
      h('div', { 'class': 'chips' }, [['buy', 'BUY'], ['free', 'FREE AGENTS'], ['offers', 'OFFERS (' + (S.offers || []).length + ')'], ['news', 'DONE DEALS']].map(function (x) {
        return btn(x[1], function () { replace('transfers', x[0]); }, x[0] === tab ? 'on' : 'alt');
      })));
    if (tab === 'offers') {
      if (!(S.offers || []).length) add(h('p', null, 'NO OFFERS FOR YOUR PLAYERS AT THE MOMENT.'));
      var omsg = h('div', { 'class': 'box hl', style: 'display:none' });
      add(omsg, h('div', { 'class': 'list' }, (S.offers || []).map(function (o) {
        var p = plr(o.pid); if (!p) return null;
        var acc = btn('ACCEPT', function (e) {
          e.stopPropagation();
          if (this.dataset.sure !== '1') { this.dataset.sure = '1'; this.textContent = 'SURE?'; return; }
          var err = G.sellTo(o.pid, o.club, o.fee);
          if (err) { omsg.style.display = ''; omsg.textContent = err; return; }
          autosave(); replace('transfers', 'offers');
        }, 'go');
        var rej = btn('NO', function (e) { e.stopPropagation(); S.offers = S.offers.filter(function (x) { return x !== o; }); autosave(); replace('transfers', 'offers'); }, 'alt');
        return h('div', { 'class': 'item offer', onclick: function () { go('player', o.pid); } }, h('span', { 'class': 'pos pos' + p.p }, G.posOf(p)),
          h('span', { 'class': 'grow' }, p.n + ' (' + p.a + ', ' + p.r + ')', h('br'), h('span', { 'class': 'small dim' }, club(o.club).name + ' OFFER '), h('span', { 'class': 'small y' }, money(o.fee))),
          acc, rej);
      })), h('div', { 'class': 'small dim' }, 'TAP ACCEPT TWICE TO SELL · TAP A PLAYER FOR DETAILS'));
      return;
    }
    if (tab === 'news') {
      add(h('div', { 'class': 'list small' }, (S.transfers || []).slice(0, 60).map(function (t) {
        return h('div', { 'class': 'item' + (t.to === S.user || t.from === S.user ? ' me' : '') }, h('span', { 'class': 'grow', style: 'white-space:normal' }, t.n + ': ' + club(t.from).name + ' → ' + club(t.to).name), h('span', { 'class': 'w' }, money(t.fee)));
      })));
      return;
    }
    // buy: search the market
    var f = SCREENS.transfers.f || (SCREENS.transfers.f = {});
    if (f.price == null) f.price = 'budget';
    ['minR', 'maxR', 'minA', 'maxA', 'skill', 'minS'].forEach(function (k) { if (f[k] == null) f[k] = k === 'skill' ? '' : 0; });
    if (!f.pos) f.pos = 'ALL'; if (!f.sort) f.sort = 'r';
    var freeTab = tab === 'free';
    var SK = { pa: 'PASSING', pc: 'PACE', sh: 'SHOOTING', tk: 'TACKLING', gk: 'GOALKEEPING', at: 'ATTACKING', df: 'DEFENDING' };
    // a drop-down filter that redraws the list when changed
    function range(a, b, st) { var o = []; for (var v = a; v <= b; v += st) o.push([v, String(v)]); return o; }
    function pick(label, key, opts, num) {
      var sel = h('select', { onchange: function () { f[key] = num ? +sel.value : sel.value; replace('transfers', tab); } },
        opts.map(function (o) { var e = h('option', { value: o[0] }, o[1]); if (String(o[0]) === String(f[key])) e.selected = true; return e; }));
      return label ? h('label', { 'class': 'flt' }, h('span', { 'class': 'small c' }, label), sel) : sel;
    }
    var maxP = f.price === 'budget' ? me.budget : f.price === 'any' ? Infinity : +f.price;
    var pend = G.pendingSignings();
    if (freeTab) add(h('div', { 'class': 'box small' }, S.week >= G.WINDOWS[1][0]
      ? h('span', null, h('span', { 'class': 'g' }, 'FREE AGENTS: SIGN ANY TIME. '), 'PLAYERS WITH LESS THAN 6 MONTHS LEFT CAN AGREE A FREE TRANSFER NOW AND JOIN IN THE SUMMER (SHOWN WITH THEIR CLUB).')
      : h('span', null, h('span', { 'class': 'g' }, 'FREE AGENTS: SIGN ANY TIME. '), 'FROM WEEK ' + G.WINDOWS[1][0] + ' (JANUARY) YOU CAN ALSO AGREE FREE TRANSFERS FOR PLAYERS WHOSE CONTRACTS END THIS SEASON.')),
      pend.length ? h('div', { 'class': 'box small', style: 'border-color:var(--green)' }, h('span', { 'class': 'g' }, 'JOINING YOU IN THE SUMMER: '), pend.map(function (p) { return p.n + ' (' + G.posOf(p) + ', ' + p.r + ')'; }).join(', ')) : null);
    add(h('div', { 'class': 'chips wrap' }, ['ALL', 'GK', 'LB', 'CB', 'RB', 'DM', 'CM', 'AM', 'LM', 'RM', 'LW', 'RW', 'ST'].map(function (x) { return btn(x, function () { f.pos = x; replace('transfers', tab); }, f.pos === x ? 'on' : 'alt'); })),
      h('div', { 'class': 'filters' },
        (freeTab ? null : pick('MAX PRICE', 'price', [['budget', 'MY BUDGET (' + money(me.budget) + ')'], ['any', 'ANY PRICE'], [100e3, '£100K'], [250e3, '£250K'], [500e3, '£500K'], [750e3, '£750K']]
          .concat((function () { var o = [], top = Math.ceil(G.maxFee() / 1e6); for (var v = 1; v <= top; v += (v < 10 ? 1 : v < 40 ? 5 : 10)) o.push([v * 1e6, '£' + v + 'M']); return o; })()))),
        h('div', { 'class': 'flt' }, h('span', { 'class': 'small c' }, 'OVERALL FROM - TO'), h('div', { 'class': 'pair' },
          pick('', 'minR', [[0, 'ANY']].concat(range(40, 95, 5)), true), pick('', 'maxR', [[0, 'ANY']].concat(range(45, 99, 5)), true))),
        h('div', { 'class': 'flt' }, h('span', { 'class': 'small c' }, 'AGE FROM - TO'), h('div', { 'class': 'pair' },
          pick('', 'minA', [[0, 'ANY']].concat(range(16, 38, 1)), true), pick('', 'maxA', [[0, 'ANY']].concat(range(16, 40, 1)), true))),
        pick('SKILL', 'skill', [['', 'ANY']].concat(Object.keys(SK).map(function (k) { return [k, SK[k]]; }))),
        f.skill ? pick(SK[f.skill] + ' AT LEAST', 'minS', [[0, 'ANY']].concat([50, 60, 65, 70, 75, 80, 85, 90].map(function (v) { return [v, v + '+']; })), true) : null,
        pick('SORT BY', 'sort', [['r', 'BEST OVERALL'], ['cheap', 'CHEAPEST'], ['a', 'YOUNGEST']].concat(f.skill ? [['skill', 'BEST ' + SK[f.skill]]] : []))));
    var xc = {}, list = Object.keys(S.players).map(function (k) { return S.players[k]; }).filter(function (p) {
      if (p.c === S.user || (f.pos !== 'ALL' && G.posOf(p) !== f.pos)) return false;
      if (freeTab ? !(G.isFree(p) || G.preEligible(p)) : G.isFree(p)) return false;
      if (p.pre != null) return false;
      if (f.minR && p.r < f.minR) return false;
      if (f.maxA && p.a > f.maxA) return false;
      if (f.minA && p.a < f.minA) return false;
      if (f.maxR && p.r > f.maxR) return false;
      if (f.skill && f.minS && G.skill(p, f.skill) < f.minS) return false;
      if (freeTab) { p._ask = 0; return true; }
      if (G.value(p) * 0.6 > maxP) return false;
      p._ask = G.askingPrice(p, xc);
      return p._ask <= maxP;
    });
    var sorts = { r: function (a, b) { return b.r - a.r; }, a: function (a, b) { return a.a - b.a || b.pot - a.pot; }, cheap: function (a, b) { return a._ask - b._ask || b.r - a.r; },
      skill: function (a, b) { return G.skill(b, f.skill) - G.skill(a, f.skill) || b.r - a.r; } };
    list.sort(sorts[f.sort] || sorts.r);
    if (freeTab) list.sort(function (a, b) { return (G.isFree(b) ? 1 : 0) - (G.isFree(a) ? 1 : 0); });
    add(h('div', { 'class': 'bar small c' }, h('span', null, list.length + ' FOUND · TAP TO ' + (freeTab ? 'SIGN' : 'BID · RED PRICE = OVER BUDGET')), h('span', null, f.skill ? SK[f.skill].slice(0, 3) + ' · RATING' : 'RATING')));
    add(h('div', { 'class': 'list' }, list.slice(0, 60).map(function (p) {
      return h('div', { 'class': 'item', onclick: function () { go('player', p.id); } }, h('span', { 'class': 'pos pos' + p.p }, G.posOf(p)),
        h('span', { 'class': 'grow' }, p.n, h('br'), h('span', { 'class': 'small dim' }, p.a + 'Y · ' + (club(p.c) ? club(p.c).name : 'FREE AGENT') + ' · '), freeTab ? h('span', { 'class': 'small g' }, G.isFree(p) ? 'SIGN NOW' : 'SUMMER') : h('span', { 'class': 'small ' + (p._ask <= me.budget ? 'y' : 'r') }, money(p._ask))),
        f.skill ? h('span', { 'class': 'num c', style: 'margin-right:.6em' }, G.skill(p, f.skill)) : null,
        h('span', { 'class': 'num w', style: 'font-size:1.3em' }, p.r));
    })));
    if (!list.length) add(h('p', null, 'NOBODY FITS THOSE FILTERS. TRY LOOSENING ONE.'));
    if (freeTab) { /* price filter doesn't apply */ }
  };

  // ---------- stadium ----------
  SCREENS.stadium = function () {
    var c = G.userClub(), msg = h('div', { 'class': 'box hl', style: 'display:none' });
    function done(err) { if (err) { msg.style.display = ''; msg.textContent = err; } else { autosave(); replace('stadium'); } }
    var perGame = Math.round(Math.min(c.stadium, c.fans * 0.9) * G.ticket(c));
    add(topbar('STADIUM'),
      h('div', { 'class': 'split' },
        h('div', { 'class': 'box' },
          row('CAPACITY', c.stadium.toLocaleString('en-GB')), row('FANS WANTING TICKETS', c.fans.toLocaleString('en-GB'), c.fans > c.stadium ? 'g' : 'y'),
          row('LAST HOME CROWD', c.lastGate ? c.lastGate.toLocaleString('en-GB') : '-'), row('TICKET PRICE', '£' + G.ticket(c)),
          row('FACILITIES', '★★★★★'.slice(0, c.facil || 0) + '☆☆☆☆☆'.slice(0, 5 - (c.facil || 0)), 'y'), row('GATE MONEY PER HOME GAME', '~' + money(perGame)),
          c.build ? h('p', { 'class': 'y' }, 'BUILDING: ' + c.build.seats.toLocaleString('en-GB') + ' SEATS, READY IN ' + c.build.weeks + ' WEEKS') : null),
        h('div', { 'class': 'list', style: 'gap:8px' },
          h('div', { 'class': 'small' }, 'MORE SEATS ONLY HELP IF THE FANS WANT THEM. WINNING BRINGS MORE FANS. BANK: ' + money(c.cash)),
          G.seatOptions(c).map(function (o, i) { return btn('+' + o.seats.toLocaleString('en-GB') + ' SEATS · ' + money(o.cost) + ' · ' + o.weeks + ' WKS', function () { done(G.buildSeats(i)); }, 'alt', !!c.build); }),
          btn((c.facil || 0) >= 5 ? 'FACILITIES AT MAXIMUM' : 'UPGRADE FACILITIES · ' + money(G.facilCost(c)) + ' (TICKETS +10%)', function () { done(G.upgradeFacilities()); }, 'alt', (c.facil || 0) >= 5),
          btn('ASK THE BOARD FOR STADIUM MONEY', function () { var r = G.askBoard('stadium'); msg.style.display = ''; msg.textContent = r.msg; autosave(); }))), msg);
  };

  // ---------- board ----------
  SCREENS.board = function () {
    var b = G.S.board, c = G.userClub(), lg = G.userLeague(), pos = G.sortedTable(lg).indexOf(c.id) + 1;
    var msg = h('div', { 'class': 'box hl', style: 'display:none' });
    var w = Math.round(b.conf);
    add(topbar('THE BOARD'),
      h('div', { 'class': 'box' }, h('div', { 'class': 'bar' }, h('span', null, 'CONFIDENCE'), h('span', { 'class': confCls(b.conf) }, confWord(b.conf))),
        h('div', { 'class': 'meter' }, h('div', { style: 'width:' + w + '%;background:' + (w >= 55 ? 'var(--green)' : w >= 35 ? 'var(--yellow)' : 'var(--red)') })),
        row('THIS SEASON\'S TARGET', b.target ? b.target.text : '-', 'y'), row('POSITION NOW', lg.table[c.id].p ? ord(pos) + ' (NEED ' + (b.target ? ord(b.target.pos) + ' OR BETTER' : '-') + ')' : '-'),
        h('p', { 'class': 'small' }, b.conf < 25 ? 'THE CHAIRMAN IS LOSING PATIENCE. IF CONFIDENCE HITS ZERO YOU WILL BE SACKED.' : 'KEEP WINNING AND THE BOARD WILL BACK YOU WITH MONEY.')),
      (function () { var bm = G.boardMoney(); return h('div', { 'class': 'box' }, h('h2', null, 'MONEY'),
        row('MAKING MONEY THIS SEASON?', bm.profitable ? 'YES' : 'NO', bm.profitable ? 'g' : 'r'),
        row('KEPT BACK FOR WAGES (12 WEEKS)', money(bm.reserve)),
        row('SPARE CASH', money(bm.spare), bm.spare > 0 ? 'g' : 'dim'),
        h('p', { 'class': 'small' }, bm.profitable ? (bm.spare > 0 ? 'THE BOARD WILL RELEASE SOME OF THE SPARE CASH IF YOU ASK - MORE THE HAPPIER THEY ARE. YOU CAN ASK ONCE A MONTH.' : 'NOTHING SPARE YET: THE BANK BALANCE (LESS YOUR TRANSFER BUDGET) NEEDS TO BE MORE THAN THE WAGE RESERVE.') : 'THE CLUB IS LOSING MONEY, SO THE BOARD WON\'T RELEASE ANY.')); })(),
      h('div', { 'class': 'row-btns' }, btn('ASK FOR TRANSFER FUNDS', function () { var r = G.askBoard('players'); msg.style.display = ''; msg.textContent = r.msg; autosave(); }),
        btn('ASK FOR STADIUM MONEY', function () { var r = G.askBoard('stadium'); msg.style.display = ''; msg.textContent = r.msg; autosave(); })), msg);
  };

  // ---------- cups ----------
  SCREENS.cups = function (k) {
    // your country's cups first, then Europe, then the other countries' cups (their play-offs are on the league tables)
    var S = G.S, me = S.user, home = G.userLeague().country, all = Object.keys(G.CUPS).filter(function (x) { return !G.CUPS[x].legacy || S.cups[x]; });
    var keys = all.filter(function (x) { return G.CUPS[x].country === home; })
      .concat(all.filter(function (x) { return G.CUPS[x].euro && !G.CUPS[x].country; }))
      .concat(all.filter(function (x) { return G.CUPS[x].country && G.CUPS[x].country !== home && !G.CUPS[x].po; }));
    if (!k) k = G.EURO_KEYS.filter(function (x) { return S.cups[x] && S.cups[x].entrants.indexOf(me) >= 0; })[0] || keys[0];
    add(topbar('CUPS & EUROPE'), h('div', { 'class': 'chips' }, keys.map(function (x) { return btn(G.CUPS[x].short || G.CUPS[x].name, function () { replace('cups', x); }, x === k ? 'on' : 'alt'); })));
    add(h('h2', { 'class': 'c' }, G.CUPS[k].name));
    var cup = S.cups[k];
    if (cup && cup.euro2) { euroScreen(k, cup); return; }
    if (!cup || !cup.rounds.length) { add(h('p', null, 'NOT RUNNING THIS SEASON.')); return; }
    var inIt = cup.entrants.indexOf(me) >= 0, status;
    if (!inIt) status = 'YOU ARE NOT IN THIS COMPETITION.';
    else if (cup.winner === me) status = 'YOU WON IT!';
    else {
      var outR = null;
      cup.rounds.forEach(function (r) { r.ties.forEach(function (t) { if ((t.h === me || t.a === me) && t.win != null && t.win !== me) outR = G.roundLabel(r); }); });
      status = outR ? 'KNOCKED OUT IN THE ' + outR + '.' : 'STILL IN IT!';
    }
    add(h('div', { 'class': 'box' + (status === 'STILL IN IT!' || status === 'YOU WON IT!' ? ' hl' : '') }, status, cup.winner != null ? h('div', { 'class': 'y' }, 'WINNERS: ' + club(cup.winner).name) : null));
    if (inIt) myCupGames(cup);
    add(h('div', { 'class': 'c small' }, 'ALL RESULTS'));
    cup.rounds.slice().reverse().forEach(function (r, i) {
      var ties = i === 0 ? r.ties : r.ties.filter(function (t) { return t.h === me || t.a === me; });
      if (!ties.length) return;
      add(h('div', { 'class': 'c small' }, G.roundLabel(r) + ' · WEEK ' + r.week));
      add(h('div', { 'class': 'list small' }, ties.map(function (t) {
        var mine = t.h === me || t.a === me;
        return h('div', { 'class': 'item' + (mine ? ' me' : '') }, h('span', { 'class': 'grow right' + (t.win === t.h ? ' w' : '') }, club(t.h).name),
          h('span', { style: 'width:3.6em;text-align:center' }, t.hg === null ? 'V' : t.hg + '-' + t.ag + (t.pen ? 'P' : '') + (t.agg ? ' (' + t.agg[0] + '-' + t.agg[1] + ')' : '')),
          h('span', { 'class': 'grow' + (t.win === t.a ? ' w' : '') }, club(t.a).name));
      })));
    });
  };

  // every game you've played (and the next one) in a cup, in order, with the score from your side
  function myCupGames(cup) {
    var me = G.S.user, rows = [];
    cup.rounds.forEach(function (r) {
      r.ties.forEach(function (t) {
        if (t.h !== me && t.a !== me) return;
        var home = t.h === me, opp = club(home ? t.a : t.h), my = home ? t.hg : t.ag, th = home ? t.ag : t.hg;
        var res = t.hg === null ? '-' : my + '-' + th + (t.pen ? ' P' : '');
        var col = t.hg === null ? '' : t.win != null ? (t.win === me ? 'g' : 'r') : my > th ? 'g' : my < th ? 'r' : 'y';
        var lab = (r.label || G.roundLabel(r)).replace('LEAGUE PHASE · MATCHDAY ', 'MD').replace('KNOCKOUT PLAY-OFF', 'PLAY-OFF').replace('ROUND OF 16', 'LAST 16')
          .replace('QUARTER-FINAL', 'QF').replace('SEMI-FINAL', 'SF').replace('FIRST ROUND', 'R1').replace('SECOND ROUND', 'R2').replace('THIRD ROUND', 'R3')
          .replace('FOURTH ROUND', 'R4').replace('FIFTH ROUND', 'R5').replace(' 1ST LEG', ' 1').replace(' 2ND LEG', ' 2');
        if (t.agg) res += ' (' + (home ? t.agg[0] + '-' + t.agg[1] : t.agg[1] + '-' + t.agg[0]) + ')';
        rows.push(h('div', { 'class': 'item' }, h('span', { 'class': 'dim', style: 'width:6.8em' }, lab + ' W' + r.week),
          h('span', { 'class': 'grow' }, (home ? 'V ' : '@ ') + opp.name), h('span', { 'class': col, style: 'white-space:nowrap' }, res)));
      });
    });
    if (!rows.length) return;
    add(h('div', { 'class': 'c small' }, 'YOUR GAMES (' + rows.filter(function (x) { return x.lastChild.textContent !== '-'; }).length + ' PLAYED)'));
    add(h('div', { 'class': 'list small' }, rows));
  }
  // European competitions: your games, the knockouts, then the league-phase table
  function euroScreen(k, cup) {
    var S = G.S, me = S.user, inIt = cup.entrants.indexOf(me) >= 0, tb = cup.final || G.euroTable(k), lp = cup.rounds[cup.rounds.length - 1].lp;
    var status;
    if (!inIt) status = 'YOU ARE NOT IN THE ' + G.CUPS[k].name + ' THIS SEASON.';
    else if (cup.winner === me) status = 'YOU WON IT!';
    else {
      var pos = tb.indexOf(me), outR = null;
      cup.rounds.forEach(function (r) { r.ties.forEach(function (t) { if ((t.h === me || t.a === me) && t.win != null && t.win !== me) outR = G.roundLabel(r).replace(' 2ND LEG', ''); }); });
      status = cup.final && pos >= 24 ? 'KNOCKED OUT: FINISHED ' + ord(pos + 1) + ' IN THE LEAGUE PHASE.' : outR ? 'KNOCKED OUT IN THE ' + outR + '.' : lp ? 'LEAGUE PHASE: YOU ARE ' + ord(pos + 1) + ' OF 36.' : 'STILL IN IT!';
    }
    add(h('div', { 'class': 'box' + (/STILL|WON|LEAGUE PHASE/.test(status) ? ' hl' : '') }, status, cup.winner != null ? h('div', { 'class': 'y' }, 'WINNERS: ' + club(cup.winner).name) : null));
    if (inIt) myCupGames(cup);
    // knockout rounds (newest first)
    cup.rounds.slice().reverse().forEach(function (r) {
      if (r.lp) return;
      add(h('div', { 'class': 'c small' }, r.label + ' · WEEK ' + r.week));
      add(h('div', { 'class': 'list small' }, r.ties.map(function (t) {
        var mine = t.h === me || t.a === me;
        return h('div', { 'class': 'item' + (mine ? ' me' : '') }, h('span', { 'class': 'grow right' + (t.win === t.h ? ' w' : '') }, club(t.h).name),
          h('span', { style: 'width:4.6em;text-align:center' }, t.hg === null ? 'V' : t.hg + '-' + t.ag + (t.pen ? 'P' : '') + (t.agg ? ' (' + t.agg[0] + '-' + t.agg[1] + ')' : '')),
          h('span', { 'class': 'grow' + (t.win === t.a ? ' w' : '') }, club(t.a).name));
      })));
    });
    // the 36-team table
    add(h('div', { 'class': 'small' }, h('span', { 'class': 'g' }, '■ 1-8 ROUND OF 16'), '  ', h('span', { 'class': 'y' }, '■ 9-24 PLAY-OFFS'), '  ', h('span', { 'class': 'r' }, '■ 25-36 OUT')));
    var t2 = h('table', { 'class': 'ltable' }, h('tr', null, h('th', { 'class': 'club stk1' }, '#  CLUB'), ['P', 'GD', 'PTS', 'W', 'D', 'L', 'F', 'A'].map(function (x, i) { return h('th', { 'class': i === 0 || i === 3 ? 'sep' : '' }, x); })));
    tb.forEach(function (cid, i) {
      var r = cup.table[cid], cls = (cid === me ? 'me ' : '') + (i < 8 ? 'up' : i < 24 ? 'po' : 'down');
      t2.appendChild(h('tr', { 'class': cls }, h('td', { 'class': 'club stk1' }, h('span', { 'class': 'pn' }, i + 1), club(cid).name),
        h('td', { 'class': 'sep' }, r.p), h('td', null, (r.gf - r.ga > 0 ? '+' : '') + (r.gf - r.ga)), h('td', { 'class': 'w' }, r.pts),
        h('td', { 'class': 'sep' }, r.w), h('td', null, r.d), h('td', null, r.l), h('td', null, r.gf), h('td', null, r.ga)));
    });
    add(h('div', { 'class': 'c small' }, 'LEAGUE PHASE TABLE'), h('div', { 'class': 'scroll' }, t2));
  }

  // ---------- history ----------
  SCREENS.history = function () {
    var S = G.S;
    add(topbar('HISTORY · ' + S.manager));
    add(h('h2', null, 'TROPHIES: ' + S.trophies.length));
    add(h('div', { 'class': 'list' }, S.trophies.map(function (t) { return h('div', { 'class': 'item' }, h('span', { 'class': 'y' }, '🏆'), h('span', { 'class': 'grow' }, t.comp), h('span', { 'class': 'small' }, t.season + '/' + String(t.season + 1).slice(2) + ' · ' + t.club)); })));
    if (!S.trophies.length) add(h('p', { 'class': 'dim' }, 'NONE YET.'));
    add(h('h2', null, 'SEASONS'));
    add(h('div', { 'class': 'list' }, S.history.slice().reverse().map(function (x) {
      return h('div', { 'class': 'item' }, h('span', { 'class': 'c', style: 'width:4.2em' }, x.season + '/' + String(x.season + 1).slice(2)), h('span', { 'class': 'grow' }, x.club, h('br'), h('span', { 'class': 'small dim' }, x.league)), h('span', { 'class': 'w' }, ord(x.pos)));
    })));
    if (!S.history.length) add(h('p', { 'class': 'dim' }, 'YOUR FIRST SEASON IS UNDER WAY.'));
  };

  // ---------- a club wants you mid-season ----------
  SCREENS.jobOffer = function () {
    var S = G.S, o = S.jobOffer;
    if (!o) { add(topbar('JOB OFFER'), h('p', null, 'THE OFFER HAS GONE.')); return; }
    var c = club(o.club), lg = G.lgOf(c), pos = G.sortedTable(lg).indexOf(c.id) + 1, me = G.userClub();
    add(topbar('JOB OFFER'),
      h('h1', null, c.name),
      h('div', { 'class': 'box' }, row('LEAGUE', lg.name), row('POSITION', ord(pos)), row('RATING', stars(c.str)), row('SQUAD AVERAGE', Math.round(G.strength(c))),
        row('TRANSFER BUDGET', money(c.budget)), row('STADIUM', c.stadium.toLocaleString('en-GB') + ' SEATS'), row('OFFER OPEN UNTIL', 'WEEK ' + o.until)),
      h('p', { 'class': 'small dim' }, 'IF YOU GO, YOU LEAVE ' + me.name + ' STRAIGHT AWAY AND TAKE OVER ' + c.name + "'S SEASON WHERE IT IS."),
      h('div', { 'class': 'row-btns' },
        btn('ACCEPT', function () { if (this.dataset.sure !== '1') { this.dataset.sure = '1'; this.textContent = 'TAP AGAIN TO GO'; return; } G.takeJob(o.club); autosave(); reset('hub'); }, 'go'),
        btn('TURN IT DOWN', function () { S.jobOffer = null; G.S.news.unshift({ s: S.season, w: S.week, t: 'You turned down ' + c.name + '. The board are pleased you are staying.' }); S.board.conf = Math.min(100, S.board.conf + 3); autosave(); back(); }, 'alt')));
  };

  // ---------- sacked ----------
  SCREENS.sacked = function () {
    var offers = G.S.sackOffers || (G.S.sackOffers = G.jobOffers(false));
    add(h('h1', { 'class': 'r' }, 'YOU\'RE SACKED!'),
      h('div', { 'class': 'box' }, 'THE BOARD OF ' + G.userClub().name + ' HAVE RUN OUT OF PATIENCE. CLEAR YOUR DESK.'),
      h('h2', null, 'JOB OFFERS'),
      h('div', { 'class': 'list' }, offers.map(function (cid) {
        var c = club(cid);
        return h('div', { 'class': 'item', onclick: function () { G.S.sackOffers = null; G.S.sackRerolled = false; G.takeJob(cid); autosave(); reset('hub'); } },
          h('span', { 'class': 'grow' }, c.name, h('br'), h('span', { 'class': 'small dim' }, G.lgOf(c).name)), h('span', { 'class': 'y' }, stars(c.str)));
      })),
      h('p', { 'class': 'small dim' }, 'TAP A CLUB TO TAKE THE JOB AND CARRY ON YOUR CAREER.'),
      G.S.sackRerolled ? null : btn('WAIT FOR OTHER OFFERS', function () { G.S.sackRerolled = true; G.S.sackOffers = G.jobOffers(false); replace('sacked'); }, 'alt'),
      btn('GIVE UP AND RETIRE', function () { G.S.sackOffers = null; reset('title'); }, 'alt'));
  };

  // ---------- end of season ----------
  SCREENS.seasonEnd = function (sm) {
    var c = G.userClub();
    sound(sm.userPos === 1 ? 'win' : 'whistle');
    add(h('h1', null, 'SEASON ' + sm.season + '/' + String(sm.season + 1).slice(2) + ' OVER'),
      h('div', { 'class': 'box hl' }, 'YOU FINISHED ', h('span', { 'class': 'y' }, ord(sm.userPos)), ' IN THE ' + G.S.leagues[sm.userLeague].name + '.',
        sm.moves.filter(function (m) { return m.c === c.id; }).map(function (m) {
          return h('p', { 'class': m.up ? 'g' : 'r' }, m.up ? 'PROMOTED TO THE ' + G.S.leagues[m.to].name + '!' : 'RELEGATED TO THE ' + G.S.leagues[m.to].name + '.');
        }),
        sm.trophies.map(function (t) { return h('p', { 'class': 'y' }, '🏆 ' + t.comp + ' WINNERS!'); }),
        sm.verdict ? h('p', { 'class': G.S.sacked ? 'r' : 'c' }, sm.verdict) : null,
        sm.player ? h('p', { 'class': 'small' }, 'YOUR PLAYER OF THE SEASON: ' + sm.player.n + ' (' + sm.player.g + ' GOALS)') : null),
      G.S.sacked ? btn('WHAT NOW? ►', function () { reset('sacked'); }, 'go') : null,
      !G.S.sacked && sm.offers && sm.offers.length ? h('div', null, h('h2', null, 'BIGGER CLUBS WANT YOU'),
        h('div', { 'class': 'list' }, sm.offers.map(function (cid) {
          return h('div', { 'class': 'item', onclick: function () { if (this.dataset.sure !== '1') { this.dataset.sure = '1'; this.querySelector('.small').textContent = 'TAP AGAIN TO ACCEPT'; return; } G.takeJob(cid); autosave(); reset('hub'); } },
            h('span', { 'class': 'grow' }, club(cid).name, h('br'), h('span', { 'class': 'small dim' }, G.S.leagues[club(cid).league].name)), h('span', { 'class': 'y' }, stars(club(cid).str)));
        }))) : null,
      h('h2', null, 'CHAMPIONS & TOP SCORERS'),
      h('div', { 'class': 'list small' }, Object.keys(sm.tables).map(function (id) {
        var aw = sm.awards.filter(function (a) { return a.league === id; })[0];
        return h('div', { 'class': 'item' }, h('span', { 'class': 'grow' }, h('span', { 'class': 'c' }, G.S.leagues[id].name), h('br'), aw ? '⚽ ' + aw.n + ' (' + aw.club + ') ' + aw.g : ''), h('span', { 'class': 'w' }, club(sm.tables[id][0]).name));
      })),
      h('h2', null, 'UP AND DOWN'),
      h('div', { 'class': 'list small' }, sm.moves.map(function (m) {
        return h('div', { 'class': 'item' + (m.c === c.id ? ' me' : '') }, h('span', { 'class': m.up ? 'g' : 'r' }, m.up ? '▲' : '▼'), h('span', { 'class': 'grow' }, club(m.c).name), h('span', { 'class': 'c' }, G.S.leagues[m.to].name));
      })),
      !G.S.sacked ? btn('START ' + seasonName() + ' ►', function () { reset('hub'); }, 'go') : null);
  };

  // ---------- retro sound ----------
  var actx = null;
  function sound(kind) {
    if (!SOUND()) return;
    try {
      actx = actx || new (window.AudioContext || window.webkitAudioContext)();
      var notes = { goal: [523, 659, 784, 1047], win: [392, 523, 659, 784], whistle: [1800, 1800], kick: [1500] }[kind] || [440];
      notes.forEach(function (f, i) {
        var o = actx.createOscillator(), g = actx.createGain();
        o.type = kind === 'whistle' || kind === 'kick' ? 'sine' : 'square'; o.frequency.value = f;
        g.gain.setValueAtTime(0.08, actx.currentTime + i * 0.12); g.gain.exponentialRampToValueAtTime(0.001, actx.currentTime + i * 0.12 + 0.11);
        o.connect(g); g.connect(actx.destination); o.start(actx.currentTime + i * 0.12); o.stop(actx.currentTime + i * 0.12 + 0.12);
      });
    } catch (e) {}
  }
  function CUTS() { try { return localStorage.getItem('fm_cuts') !== 'off'; } catch (e) { return true; } }
  function SOUND() { try { return localStorage.getItem('fm_sound') !== 'off'; } catch (e) { return true; } }

  return {
    start: function () {
      el = document.getElementById('screen');
      window.handleBack = back;
      try { if (location.hash) history.replaceState(null, '', location.pathname + location.search); } catch (e) {}
      window.addEventListener('hashchange', onHash);
      window.onAppPause = function () { if (G.S && G.S.user != null && stack[stack.length - 1].name !== 'match') autosave(); };
      reset('title');
    }
  };
})();
