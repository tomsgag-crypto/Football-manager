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
  function go(name, arg) { stack.push({ name: name, arg: arg }); render(); }
  function replace(name, arg) { stack[stack.length - 1] = { name: name, arg: arg }; render(); }
  function reset(name, arg) { stack = [{ name: name, arg: arg }]; render(); }
  function back() {
    var top = stack[stack.length - 1];
    if (top && top.name === 'match') return true;      // no leaving mid-match
    if (stack.length > 1) { stack.pop(); render(); return true; }
    return false;
  }
  function clearTimers() { timers.forEach(clearInterval); timers = []; if (stopAnim) { stopAnim(); stopAnim = null; } }
  function render() {
    clearTimers();
    var top = stack[stack.length - 1];
    el.innerHTML = '';
    el.className = top.name === 'match' ? 'full' : '';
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
        left.appendChild(btn('PLAY MATCH ►', function () { go('match', { h: f.h, a: f.a }); }, 'go'));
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
      btn('TACTICS', function () { go('tactics'); }),
      btn('TRANSFERS', null, 'alt', true),
      btn('STADIUM', null, 'alt', true),
      btn('QUIT', function () { autosave(); reset('title'); }, 'alt'));
    main.appendChild(left); main.appendChild(h('div', { 'class': 'list', style: 'gap:8px' }, menu, h('div', { 'class': 'small dim center' }, 'GREYED OUT = COMING SOON')));
    add(main);
  };

  // ---------- tactics board: drag (or tap) players into position ----------
  SCREENS.tactics = function () {
    var c = G.userClub();
    if (!c.xi || c.xi.length !== 11) c.xi = G.lineup(c).slice();
    var sel = null, drag = null;
    var board = h('div', { 'class': 'board' }), side = h('div', { 'class': 'list reserves' });
    var info = h('div', { 'class': 'small c' });
    var area = h('div', { 'class': 'split tsplit' }, board, h('div', null, h('div', { 'class': 'c small' }, 'RESERVES'), side));
    var chips = h('div', { 'class': 'chips' });
    add(topbar('TACTICS'), chips, info,
      area,
      h('div', { 'class': 'row-btns' }, btn('PICK BEST XI', function () { c.xi = null; c.xi = G.autoXI(c).slice(); c.xi = fitToSlots(c.xi); autosave(); draw(); }, 'alt'),
        btn('DONE', back, 'go')));
    // keep the same players but put each in the best slot for the new shape
    function fitToSlots(ids) {
      var slots = G.slotList(c.formation), left = ids.slice(), out = [];
      slots.forEach(function (s, i) {
        var b = left.filter(function (id) { return plr(id).p === s; }).sort(function (a, b2) { return plr(b2).r - plr(a).r; })[0];
        if (b != null) { out[i] = b; left.splice(left.indexOf(b), 1); }
      });
      slots.forEach(function (s, i) { if (out[i] == null) out[i] = left.shift(); });
      return out;
    }
    function swap(a, b) {
      if (a === b) return;
      var ia = c.xi.indexOf(a), ib = c.xi.indexOf(b);
      if (ia < 0 && ib < 0) return;
      var pa = plr(a), pb = plr(b);
      if ((ia < 0 && pa.inj > 0) || (ib < 0 && pb.inj > 0)) { info.textContent = 'INJURED PLAYERS CAN\'T BE PICKED.'; info.className = 'small r'; return; }
      if (ia >= 0 && ib >= 0) { c.xi[ia] = b; c.xi[ib] = a; }
      else if (ia >= 0) c.xi[ia] = b; else c.xi[ib] = a;
      autosave();
    }
    function tap(id) {
      if (sel == null) { sel = id; draw(); return; }
      if (sel === id) { sel = null; draw(); return; }
      swap(sel, id); sel = null; draw();
    }
    function draw() {
      chips.innerHTML = '';
      Object.keys(G.FORMATIONS).forEach(function (f) {
        chips.appendChild(btn(f, function () { c.formation = f; c.xi = fitToSlots(c.xi); autosave(); draw(); }, f === c.formation ? 'on' : 'alt'));
      });
      var slots = G.slotList(c.formation), lineX = { G: 9, D: 28, M: 51, F: 75 }, cnt = {}, idx = {};
      slots.forEach(function (s) { cnt[s] = (cnt[s] || 0) + 1; });
      board.innerHTML = '';
      board.appendChild(h('div', { 'class': 'bline half' })); board.appendChild(h('div', { 'class': 'bline box' }));
      var tot = 0;
      c.xi.forEach(function (id, i) {
        var s = slots[i], p = plr(id); idx[s] = (idx[s] || 0) + 1;
        var along = lineX[s] + (s === 'M' && cnt.M >= 4 && (idx.M === 1 || idx.M === cnt.M) ? 5 : 0), across = 100 * idx[s] / (cnt[s] + 1);
        var r = Math.round(G.eff(p, s)); tot += r;
        board.appendChild(h('div', { 'class': 'tok' + (sel === id ? ' sel' : '') + (p.p !== s ? ' off' : ''), 'data-pid': id,
            style: '--along:' + along + '%;--across:' + across + '%' },
          h('span', { 'class': 'pos' + s }, s), h('span', { 'class': 'tn' }, surname(p.n) || p.n), h('b', null, r)));
      });
      info.className = 'small c';
      info.textContent = 'TEAM RATING ' + Math.round(tot / 11) + ' · DRAG A PLAYER ONTO ANOTHER TO SWAP (OR TAP ONE, THEN THE OTHER). ORANGE = OUT OF POSITION.';
      side.innerHTML = '';
      c.squad.filter(function (id) { return c.xi.indexOf(id) < 0; }).map(plr)
        .sort(function (a, b) { return 'GDMF'.indexOf(a.p) - 'GDMF'.indexOf(b.p) || b.r - a.r; })
        .forEach(function (p) {
          side.appendChild(h('div', { 'class': 'item' + (sel === p.id ? ' sel' : ''), 'data-pid': p.id },
            h('span', { 'class': 'pos pos' + p.p }, p.p), h('span', { 'class': 'grow' }, p.n),
            p.inj > 0 ? h('span', { 'class': 'r small' }, 'INJ') : null, h('span', { 'class': 'num w' }, p.r)));
        });
    }
    // dragging with a finger: a ghost follows, drop it on another player
    function pidAt(x, y) { var e = document.elementFromPoint(x, y); while (e && !(e.dataset && e.dataset.pid)) e = e.parentElement; return e ? +e.dataset.pid : null; }
    area.addEventListener('pointerdown', function (e) {
      var id = pidAt(e.clientX, e.clientY); if (id == null) return;
      drag = { id: id, x: e.clientX, y: e.clientY, moved: false, ghost: null };
    });
    area.addEventListener('pointermove', function (e) {
      if (!drag) return;
      if (!drag.moved && Math.hypot(e.clientX - drag.x, e.clientY - drag.y) > 10) {
        drag.moved = true;
        drag.ghost = h('div', { 'class': 'ghost' }, plr(drag.id).n); document.body.appendChild(drag.ghost);
      }
      if (drag.ghost) { drag.ghost.style.left = e.clientX + 'px'; drag.ghost.style.top = e.clientY + 'px'; e.preventDefault(); }
    });
    function end(e) {
      if (!drag) return;
      var d = drag; drag = null;
      if (d.ghost) d.ghost.remove();
      if (!d.moved) { tap(d.id); return; }
      var target = pidAt(e.clientX, e.clientY);
      if (target != null && target !== d.id) { swap(d.id, target); sel = null; draw(); }
    }
    area.addEventListener('pointerup', end);
    area.addEventListener('pointercancel', function () { if (drag && drag.ghost) drag.ghost.remove(); drag = null; });
    draw();
  };

  // ---------- match: stick figures on a pitch ----------
  var ACTION_MS = 750;                    // 160 actions x 0.75s = 2 minutes
  SCREENS.match = function (fx) {
    var m = new LiveMatch(fx.h, fx.a, G.S.user), H = m.teams[0], A = m.teams[1];
    var ut = H.user ? H : A, speed = 1, paused = false, holdUntil = 0, banner = null, finished = false;
    var hs = h('span', { 'class': 'big' }, '0'), as = h('span', { 'class': 'big' }, '0'), clock = h('span', { 'class': 'y' }, "1'");
    var cv = h('canvas'), wrap = h('div', { 'class': 'pitchwrap' }, cv), panel = h('div', { 'class': 'panel', style: 'display:none' });
    wrap.appendChild(panel);
    var comm = h('div', { 'class': 'comm' });
    var speedBtn = btn('X1', function () { speed = speed === 1 ? 2 : speed === 2 ? 4 : 1; speedBtn.textContent = 'X' + speed; }, 'alt');
    var subsBtn = btn('SUBS (3)', function () { openPanel(null, ''); });
    var skipBtn = btn('SKIP', function () { m.runToEnd(); draw(performance.now()); finish(); }, 'alt');
    var ctrls = h('div', { 'class': 'row-btns' }, speedBtn, subsBtn, skipBtn);
    ctrls.className = 'row-btns ctrls';
    add(h('div', { 'class': 'score' }, h('div', { 'class': 'right ' + (H.user ? 'y' : 'w') }, H.club.name), h('div', null, hs, ' - ', as), h('div', { 'class': A.user ? 'y' : 'w' }, A.club.name)),
      h('div', { 'class': 'center small' }, clock, h('span', { 'class': 'hint' }, ' · TAP ONE OF YOUR PLAYERS TO SUB HIM')),
      h('div', { 'class': 'mbody' }, wrap, h('div', { 'class': 'mside' }, comm, ctrls)));

    // ---- drawing ----
    var ctx = cv.getContext('2d'), W = 0, Hh = 0, u = 1, ox = 0, oy = 0, portrait = true, dpr = window.devicePixelRatio || 1;
    var dp = {}, lines = [], flight = null, last = performance.now(), acc = 0;
    function size() {
      var r = wrap.getBoundingClientRect(); W = r.width; Hh = r.height;
      cv.width = Math.round(W * dpr); cv.height = Math.round(Hh * dpr); ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      portrait = Hh > W;
      if (portrait) { u = Math.min(W / 68, Hh / 104); ox = (W - 64 * u) / 2; oy = (Hh - 100 * u) / 2; }
      else { u = Math.min(W / 104, Hh / 68); ox = (W - 100 * u) / 2; oy = (Hh - 64 * u) / 2; }
    }
    function S(x, y) { return portrait ? [ox + y * u, oy + (100 - x) * u] : [ox + x * u, oy + y * u]; }
    function toPitch(sx, sy) { return portrait ? { x: 100 - (sy - oy) / u, y: (sx - ox) / u } : { x: (sx - ox) / u, y: (sy - oy) / u }; }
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
    function figure(x, y, col, t, phase, moving, label, labCol, hurt) {
      var p = S(x, y), hgt = u * 3.8, lw = Math.max(1.6, u * 0.38), sw = moving ? Math.sin(t / 90 + phase) * 0.5 : 0.1;
      ctx.fillStyle = 'rgba(0,0,0,.3)'; ctx.beginPath(); ctx.ellipse(p[0], p[1], u * 1.3, u * 0.5, 0, 0, 7); ctx.fill();
      var hip = [p[0], p[1] - hgt * 0.45], neck = [p[0], p[1] - hgt * 0.82];
      ctx.strokeStyle = col; ctx.lineWidth = lw; ctx.lineCap = 'round'; ctx.beginPath();
      ctx.moveTo(hip[0], hip[1]); ctx.lineTo(p[0] + Math.sin(sw) * hgt * 0.4, p[1]);
      ctx.moveTo(hip[0], hip[1]); ctx.lineTo(p[0] - Math.sin(sw) * hgt * 0.4, p[1]);
      ctx.moveTo(hip[0], hip[1]); ctx.lineTo(neck[0], neck[1]);
      ctx.moveTo(neck[0], neck[1] + hgt * 0.06); ctx.lineTo(neck[0] - Math.cos(sw) * hgt * 0.3, neck[1] + hgt * 0.3);
      ctx.moveTo(neck[0], neck[1] + hgt * 0.06); ctx.lineTo(neck[0] + Math.cos(sw) * hgt * 0.3, neck[1] + hgt * 0.3);
      ctx.stroke();
      ctx.fillStyle = col; ctx.beginPath(); ctx.arc(neck[0], neck[1] - hgt * 0.13, hgt * 0.13, 0, 7); ctx.fill();
      if (label != null) {
        ctx.font = Math.max(11, Math.round(u * 2.4)) + "px VT323, monospace"; ctx.textAlign = 'center';
        ctx.fillStyle = 'rgba(0,0,0,.55)'; ctx.fillText(label, neck[0] + 1, neck[1] - hgt * 0.32 + 1);
        ctx.fillStyle = labCol; ctx.fillText(label, neck[0], neck[1] - hgt * 0.32);
      }
      if (hurt) { ctx.fillStyle = '#ff7777'; ctx.fillText('+', neck[0] + hgt * 0.35, neck[1]); }
    }
    function teamColour(t, slot) { return t.side ? (slot === 'G' ? '#ddaa55' : '#ff7777') : (slot === 'G' ? '#77ffee' : '#ffff77'); }
    function ratingCol(t, id) {
      if (t.injured[id]) return '#ff7777';
      var drop = G.eff(m.P(id), t.slots[t.on.indexOf(id)]) - m.rating(t, id);
      return drop <= 2 ? '#77dd77' : drop <= 6 ? '#ffff77' : '#ff7777';
    }
    function draw(t) {
      pitch();
      var dt = Math.min(0.1, (t - last) / 1000);
      // lines for passes and shots
      lines = lines.filter(function (l) { return t - l.born < 1300; });
      lines.forEach(function (l) {
        var a = S(l.from.x, l.from.y), b = S(l.to.x, l.to.y), al = 1 - (t - l.born) / 1300;
        ctx.strokeStyle = l.kind === 'pass' ? 'rgba(255,255,255,' + al + ')' : l.kind === 'lost' ? 'rgba(255,119,119,' + al + ')' : 'rgba(255,255,119,' + al + ')';
        ctx.lineWidth = Math.max(1, u * (l.kind === 'pass' || l.kind === 'lost' ? 0.3 : 0.6));
        ctx.setLineDash(l.kind === 'pass' ? [u, u * 0.8] : []);
        ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.stroke(); ctx.setLineDash([]);
      });
      [H, A].forEach(function (tm) {
        tm.on.forEach(function (id, i) {
          var tp = tm.pos[id]; if (!tp) return;
          var d = dp[id] || (dp[id] = { x: tp.x, y: tp.y }), k = Math.min(1, dt * 3.2);
          var moving = Math.abs(tp.x - d.x) + Math.abs(tp.y - d.y) > 0.4;
          d.x += (tp.x - d.x) * k; d.y += (tp.y - d.y) * k;
          figure(d.x, d.y, teamColour(tm, tm.slots[i]), t, id, moving, m.rating(tm, id), tm.user ? ratingCol(tm, id) : 'rgba(255,255,255,.75)', !!tm.injured[id]);
        });
      });
      // ball
      var bx, by;
      if (flight && t < flight.end) { var f = (t - flight.start) / (flight.end - flight.start); bx = flight.from.x + (flight.to.x - flight.from.x) * f; by = flight.from.y + (flight.to.y - flight.from.y) * f; }
      else { var cp = dp[m.ball.carrier] || m.ball; bx = cp.x + (m.ball.team ? -1 : 1); by = cp.y + 0.6; }
      var bp = S(bx, by); ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(bp[0], bp[1], Math.max(2.5, u * 0.7), 0, 7); ctx.fill();
      if (banner && t < banner.until) {
        ctx.font = Math.round(Math.min(W, Hh) / 5) + 'px VT323, monospace'; ctx.textAlign = 'center';
        ctx.fillStyle = 'rgba(0,0,0,.5)'; ctx.fillText(banner.text, W / 2 + 3, Hh / 2 + 3);
        ctx.fillStyle = banner.col; ctx.fillText(banner.text, W / 2, Hh / 2);
      }
      last = t;
    }
    function refresh() {
      hs.textContent = m.score[0]; as.textContent = m.score[1]; clock.textContent = m.minute() + "'";
      subsBtn.textContent = 'SUBS (' + ut.subsLeft + ')';
      comm.innerHTML = '';
      m.log.slice(0, 2).forEach(function (l, i) { comm.appendChild(h('div', { 'class': (l.cls || '') + (i ? ' dim' : '') }, l.m + "' " + l.t)); });
    }
    function doStep(t) {
      var out = m.step(); if (!out) return;
      out.born = t; lines.push(out);
      flight = { from: out.from, to: out.to, start: t, end: t + 450 / speed };
      if (out.kind === 'goal') {
        banner = { text: 'GOAL!', col: '#ffff77', until: t + 1600 }; holdUntil = t + 1600;
        document.body.classList.remove('flash'); void document.body.offsetWidth; document.body.classList.add('flash');
      }
      if (m.action === m.total / 2) { banner = { text: 'HALF TIME', col: '#77ffee', until: t + 1800 }; holdUntil = t + 1800; }
      refresh();
      if (m.userInjury != null) {
        var id = m.userInjury; m.userInjury = null;
        if (ut.subsLeft && ut.on.indexOf(id) >= 0) openPanel(id, m.P(id).n + ' IS INJURED. CHOOSE A SUB.');
      }
      if (m.done) finish();
    }
    function loop(t) {
      if (!alive) return;
      if (!paused && !finished && t >= holdUntil) {
        acc += (t - last) * speed;
        while (acc >= ACTION_MS && !paused && !finished) { acc -= ACTION_MS; doStep(t); if (t < holdUntil) { acc = 0; break; } }
      }
      draw(t);
      raf = requestAnimationFrame(loop);
    }
    function finish() {
      if (finished) return; finished = true; refresh();
      banner = { text: 'FULL TIME', col: '#77ffee', until: performance.now() + 1e9 };
      panel.style.display = 'none';
      ctrls.innerHTML = '';
      ctrls.appendChild(btn('CONTINUE ►', function () { var r = G.playWeek(m.result()); autosave(); replace('results', { list: r }); }, 'go'));
    }

    // ---- subs panel ----
    var selOut = null, selIn = null;
    function openPanel(outId, msg) { if (finished) return; paused = true; selOut = outId; selIn = null; drawPanel(msg); panel.style.display = 'flex'; }
    function drawPanel(msg) {
      panel.innerHTML = '';
      var canSub = ut.subsLeft > 0 && selOut != null && selIn != null;
      panel.appendChild(h('div', { 'class': 'bar' }, h('h2', null, 'SUBS LEFT: ' + ut.subsLeft), h('span', { 'class': 'small c' }, m.minute() + "'")));
      if (msg) panel.appendChild(h('div', { 'class': 'r' }, msg));
      panel.appendChild(h('div', { 'class': 'chips' }, Object.keys(G.FORMATIONS).map(function (f) {
        return btn(f, function () { m.setFormation(ut, f); drawPanel(); }, f === ut.formation ? 'on' : 'alt');
      })));
      var cols = h('div', { 'class': 'split' });
      var onL = h('div', { 'class': 'list' }, h('div', { 'class': 'c small' }, 'ON THE PITCH (TAP ONE)'));
      ut.on.forEach(function (id, i) {
        var p = m.P(id);
        onL.appendChild(h('div', { 'class': 'item' + (selOut === id ? ' sel' : ''), onclick: function () { selOut = id; drawPanel(); } },
          h('span', { 'class': 'pos pos' + ut.slots[i] }, ut.slots[i]), h('span', { 'class': 'grow' }, p.n),
          ut.injured[id] ? h('span', { 'class': 'r small' }, 'INJ') : null,
          h('span', { 'class': 'num', style: 'color:' + ratingCol(ut, id) }, m.rating(ut, id))));
      });
      var benchL = h('div', { 'class': 'list' }, h('div', { 'class': 'c small' }, 'BENCH'));
      if (!ut.bench.length) benchL.appendChild(h('div', { 'class': 'dim' }, 'NOBODY LEFT'));
      ut.bench.forEach(function (id) {
        var p = m.P(id);
        benchL.appendChild(h('div', { 'class': 'item' + (selIn === id ? ' sel' : ''), onclick: function () { selIn = id; drawPanel(); } },
          h('span', { 'class': 'pos pos' + p.p }, p.p), h('span', { 'class': 'grow' }, p.n), h('span', { 'class': 'num g' }, p.r)));
      });
      cols.appendChild(onL); cols.appendChild(benchL); panel.appendChild(cols);
      panel.appendChild(h('div', { 'class': 'row-btns' },
        btn('MAKE SUB', function () { if (m.sub(ut, selOut, selIn)) { selOut = selIn = null; refresh(); drawPanel(); } }, 'go', !canSub),
        btn('RESUME ►', function () { panel.style.display = 'none'; paused = false; last = performance.now(); })));
    }
    cv.addEventListener('pointerdown', function (e) {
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
        if (m && !this.classList.contains('sel')) { this.classList.add('sel'); this.querySelector('.grow').textContent = 'TAP AGAIN TO OVERWRITE'; return; }
        if (G.save(s)) { G.news('Game saved to slot ' + i + '.'); replace('save'); } else this.querySelector('.grow').textContent = 'SAVE FAILED - STORAGE FULL?';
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
