// Shot cut-scenes: a TV-style close-up of each attempt, drawn in perspective from behind the shooter.
// Footballers are drawn as little sprites (kit, shorts, socks, boots, skin, hair, shirt number) that
// are posed by joint angles, so runs, strikes, headers, volleys, overhead kicks and keeper dives all animate.
var CUT = (function () {
  var SKIN = ['#f1c7a5', '#e0ac85', '#c68b5e', '#9a6240', '#6b4228'];
  var HAIR = ['#2a1a0a', '#5a3a1a', '#d9b45a', '#111111', '#8a5a2a', '#b0b0b0'];
  var TYPE_NAME = { long: 'LONG RANGE', box: 'SHOT', tapin: 'TAP IN', header: 'HEADER', volley: 'VOLLEY', overhead: 'OVERHEAD KICK', freekick: 'FREE KICK', penalty: 'PENALTY' };
  function rnd(a, b) { return a + Math.random() * (b - a); }
  function lerp(a, b, k) { return a + (b - a) * k; }
  function clamp(x, a, b) { return Math.max(a, Math.min(b, x)); }
  function ease(k) { k = clamp(k, 0, 1); return k * k * (3 - 2 * k); }
  function dark(c, k) {
    var n = [1, 3, 5].map(function (i) { return Math.round(parseInt(c.slice(i, i + 2), 16) * k); });
    return 'rgb(' + n.join(',') + ')';
  }
  function bright(c) { var n = [1, 3, 5].map(function (i) { return parseInt(c.slice(i, i + 2), 16); }); return n[0] * 0.3 + n[1] * 0.59 + n[2] * 0.11; }

  // ---------- poses ----------
  // Each limb is [side, pitch, bend] in radians. side: out to the side (+ = screen right);
  // pitch: swung forward (+) or back (-); bend: knee (foot goes back) or elbow (hand comes forward).
  // Limbs are worked out in 3D and squashed flat, so a leg swinging towards or away from the camera
  // gets shorter instead of flapping sideways.
  function P_(L, R, AL, AR, lean) { return { L: L, R: R, AL: AL, AR: AR, lean: lean || 0 }; }
  var STAND = P_([-0.07, 0, 0.05], [0.07, 0, 0.05], [-0.22, 0, 0.2], [0.22, 0, 0.2]);
  function mix(a, b, k) {
    var o = {};
    for (var key in a) o[key] = Array.isArray(a[key]) ? a[key].map(function (v, i) { return lerp(v, b[key][i], k); }) : lerp(a[key], b[key] == null ? a[key] : b[key], k);
    return o;
  }
  function run(p) {
    var s = Math.sin(p);
    return P_([-0.08, 0.65 * s, 0.25 + 1.5 * Math.max(0, -s)], [0.08, -0.65 * s, 0.25 + 1.5 * Math.max(0, s)],
      [-0.18, -0.7 * s, 1.4], [0.18, 0.7 * s, 1.4], 0.06);
  }
  // right-footed strike: k 0 = plant, 0.5 = contact, 1 = follow-through
  function kick(k) {
    var R = k < 0.5 ? [lerp(0.12, 0.1, k * 2), lerp(-0.1, -0.7, k * 2), lerp(0.4, 1.9, k * 2)]
      : k < 0.62 ? [0.08, lerp(-0.7, 0.5, (k - 0.5) / 0.12), lerp(1.9, 0.15, (k - 0.5) / 0.12)]
      : [lerp(0.08, -0.15, (k - 0.62) / 0.38), lerp(0.5, 1.35, (k - 0.62) / 0.38), 0.15];
    return P_([-0.14, 0.15, 0.35], R, [-1.25, 0.2, 0.4], [0.7, -0.3, 0.5], lerp(-0.05, 0.12, k));
  }
  var CELEB = P_([-0.12, 0, 0.1], [0.12, 0, 0.1], [-2.6, 0, 0.15], [2.6, 0, 0.15]);
  var GK_READY = P_([-0.32, 0.45, 0.9], [0.32, 0.45, 0.9], [-0.75, 0.6, 0.7], [0.75, 0.6, 0.7]);
  var GK_DIVE = P_([-0.18, 0.1, 0.25], [0.28, 0.2, 0.6], [-2.85, 0, 0.05], [2.85, 0, 0.05]);
  var GK_JUMP = P_([-0.2, 0.3, 0.9], [0.2, 0.1, 0.4], [-2.75, 0, 0.1], [2.75, 0, 0.1]);
  var HEAD_JUMP = P_([-0.22, -0.3, 1.5], [0.22, -0.2, 1.3], [-0.95, 0.4, 0.8], [0.95, 0.4, 0.8], 0.1);
  var WALL = P_([-0.06, 0, 0.05], [0.06, 0, 0.05], [-0.15, 0.55, 1.2], [0.15, 0.55, 1.2]);
  var SLIDE = P_([-0.25, 0.3, 0.2], [0.35, 1.2, 0.5], [-1.5, 0, 0.3], [1.1, 0, 0.5]);
  var DEJECT = P_([-0.07, 0, 0.05], [0.07, 0, 0.05], [-0.25, 0.15, 0.1], [0.25, 0.15, 0.1], 0.18);
  function overheadPose(k) {      // body flips backwards while the right leg whips up and over
    return P_([-0.25, lerp(0.2, -0.6, k), lerp(0.4, 1.4, k)], [0.15, lerp(0.3, 2.2, k), lerp(0.9, 0.1, k)], [-1.6, 0, 0.3], [1.6, 0, 0.3]);
  }
  function volleyPose(k) {        // leg swings out to the side and through the ball
    return P_([-0.15, 0.05, 0.2], [lerp(0.4, 1.45, k), lerp(-0.4, 0.5, k), lerp(1.4, 0.15, k)], [-1.4, 0, 0.3], [0.8, -0.3, 0.6], -0.12 * k);
  }

  // ---------- a footballer sprite ----------
  // x, gy: screen position of the point on the ground under him; s: pixels per metre
  function footy(ctx, x, gy, s, kit, o) {
    var h = 1.8 * s, P = o.pose, lw = Math.max(2, h * 0.075), ol = Math.max(1, h * 0.012);
    var shirt = o.gk ? kit.gk.c : kit.c, shorts = o.gk ? dark(kit.gk.c, 0.55) : kit.s, socks = o.gk ? kit.gk.c : kit.c;
    if (shorts === shirt) shorts = bright(shirt) > 140 ? dark(shirt, 0.55) : '#ffffff';
    var skin = SKIN[o.id % SKIN.length], hair = HAIR[(o.id >> 2) % HAIR.length];
    var thigh = 0.25 * h, shin = 0.25 * h;
    // a limb segment from a point, given side / pitch angles (3D, drawn flat)
    function end(p, side, pitch, len) { return [p[0] + Math.sin(side) * len, p[1] + Math.cos(side) * Math.cos(pitch) * len]; }
    var hipL = [-0.055 * h, 0], hipR = [0.055 * h, 0];
    var kneeL = end(hipL, P.L[0], P.L[1], thigh), footL = end(kneeL, P.L[0] * 0.6, P.L[1] - P.L[2], shin);
    var kneeR = end(hipR, P.R[0], P.R[1], thigh), footR = end(kneeR, P.R[0] * 0.6, P.R[1] - P.R[2], shin);
    // shadow
    ctx.fillStyle = 'rgba(0,0,0,.28)'; ctx.beginPath(); ctx.ellipse(x, gy, h * 0.2, h * 0.05, 0, 0, 7); ctx.fill();
    ctx.save();
    var hipY;
    if (o.rot) { hipY = gy - (o.hipH != null ? o.hipH : 0.9) * s - (o.lift || 0) * s; }
    else hipY = gy - Math.max(footL[1], footR[1]) - h * 0.03 - (o.lift || 0) * s;
    ctx.translate(x, hipY); if (o.rot) ctx.rotate(o.rot);
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    function seg(a, b, w, col) {
      ctx.strokeStyle = '#141018'; ctx.lineWidth = w + ol * 2; ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.stroke();
      ctx.strokeStyle = col; ctx.lineWidth = w; ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.stroke();
    }
    function leg(hip, knee, foot) {
      var mid = [lerp(hip[0], knee[0], 0.55), lerp(hip[1], knee[1], 0.55)];
      seg(hip, knee, lw * 1.1, skin); seg(hip, mid, lw * 1.25, shorts);
      var sock = [lerp(knee[0], foot[0], 0.2), lerp(knee[1], foot[1], 0.2)];
      seg(knee, foot, lw * 0.95, skin); seg(sock, foot, lw, socks);
      // boot
      ctx.fillStyle = '#111'; ctx.beginPath(); ctx.ellipse(foot[0], foot[1] + lw * 0.2, lw * 0.75, lw * 0.5, 0, 0, 7); ctx.fill();
    }
    // the leg further from the camera is drawn first
    var zL = Math.sin(P.L[1]) * (o.view === 'front' ? -1 : 1), zR = Math.sin(P.R[1]) * (o.view === 'front' ? -1 : 1);
    if (zL >= zR) { leg(hipL, kneeL, footL); leg(hipR, kneeR, footR); } else { leg(hipR, kneeR, footR); leg(hipL, kneeL, footL); }
    // upper body leans from the hip
    ctx.save(); ctx.rotate(P.lean || 0);
    // shorts
    ctx.fillStyle = shorts; ctx.strokeStyle = '#141018'; ctx.lineWidth = ol * 2;
    ctx.beginPath(); ctx.moveTo(-0.1 * h, -0.05 * h); ctx.lineTo(0.1 * h, -0.05 * h); ctx.lineTo(0.11 * h, 0.06 * h); ctx.lineTo(-0.11 * h, 0.06 * h); ctx.closePath(); ctx.fill(); ctx.stroke();
    // shirt
    ctx.fillStyle = shirt;
    ctx.beginPath(); ctx.moveTo(-0.1 * h, -0.03 * h); ctx.lineTo(-0.135 * h, -0.27 * h); ctx.quadraticCurveTo(0, -0.33 * h, 0.135 * h, -0.27 * h); ctx.lineTo(0.1 * h, -0.03 * h); ctx.closePath(); ctx.fill(); ctx.stroke();
    var shade = bright(shirt) > 140 ? '#1a1a3a' : '#ffffff';
    if (o.view === 'back' && o.num != null && h > 26) {
      ctx.fillStyle = shade; ctx.font = Math.round(h * 0.12) + 'px VT323, monospace'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(String(o.num), 0, -0.16 * h);
    } else if (o.view === 'front') { ctx.fillStyle = shade; ctx.fillRect(0.035 * h, -0.24 * h, 0.03 * h, 0.035 * h); }
    // arms
    var shL = [-0.12 * h, -0.26 * h], shR = [0.12 * h, -0.26 * h];
    var elL = end(shL, P.AL[0], P.AL[1], 0.15 * h), hdL = end(elL, P.AL[0], P.AL[1] + P.AL[2], 0.14 * h);
    var elR = end(shR, P.AR[0], P.AR[1], 0.15 * h), hdR = end(elR, P.AR[0], P.AR[1] + P.AR[2], 0.14 * h);
    var hand = o.gk ? '#e8ff70' : skin;
    seg(elL, hdL, lw * 0.8, skin); seg(shL, elL, lw * 0.95, shirt);
    seg(elR, hdR, lw * 0.8, skin); seg(shR, elR, lw * 0.95, shirt);
    ctx.fillStyle = hand; [hdL, hdR].forEach(function (p) { ctx.beginPath(); ctx.arc(p[0], p[1], lw * (o.gk ? 0.75 : 0.5), 0, 7); ctx.fill(); });
    // head
    var hy = -0.385 * h, hr = 0.068 * h;
    ctx.fillStyle = skin; ctx.fillRect(-0.025 * h, -0.33 * h, 0.05 * h, 0.04 * h);
    ctx.strokeStyle = '#141018'; ctx.lineWidth = ol * 2;
    ctx.beginPath(); ctx.arc(0, hy, hr, 0, 7); ctx.fillStyle = skin; ctx.fill(); ctx.stroke();
    ctx.fillStyle = hair; ctx.beginPath();
    if (o.view === 'back') ctx.arc(0, hy, hr, Math.PI * 0.95, Math.PI * 2.05); else ctx.arc(0, hy, hr, Math.PI * 1.1, Math.PI * 1.9);
    ctx.fill();
    if (o.view === 'back') { ctx.beginPath(); ctx.ellipse(0, hy, hr, hr * 0.85, 0, 0, Math.PI); ctx.fill(); }
    else if (h > 30) { ctx.fillStyle = '#141018'; ctx.fillRect(-hr * 0.45, hy - hr * 0.05, hr * 0.22, hr * 0.22); ctx.fillRect(hr * 0.25, hy - hr * 0.05, hr * 0.22, hr * 0.22); }
    ctx.restore();
    ctx.restore();
  }

  // ---------- scene set-up ----------
  function make(out, m, kits) {
    var type = out.type || 'box', res = out.res, side = Math.random() < 0.5 ? -1 : 1;
    var dist = { long: rnd(21, 27), box: rnd(10, 15), tapin: rnd(3.5, 5.5), header: rnd(6, 9), volley: rnd(8, 12), overhead: rnd(7, 9), freekick: rnd(20, 24), penalty: 11 }[type];
    var X0 = type === 'penalty' ? 0 : type === 'tapin' ? rnd(-2, 2) : type === 'long' || type === 'freekick' ? rnd(-9, 9) : rnd(-5, 5);
    var c = { out: out, m: m, kits: kits, type: type, res: res, side: side, dist: dist, X0: X0, att: m.teams[out.team], def: m.teams[1 - out.team],
      crossFrom: out.fromCorner ? 'corner' : (type === 'header' || type === 'volley' || type === 'overhead' || (type === 'tapin' && out.crosser != null)) ? 'cross' : null,
      crowd: [], over: !!out.over };
    c.crossSide = X0 > 1 ? -1 : X0 < -1 ? 1 : side;
    // where the ball goes (metres: X across the goal, Y height)
    if (res === 'goal') { c.TX = side * rnd(0.9, 3.2); c.TY = type === 'tapin' ? rnd(0.1, 0.6) : type === 'header' ? rnd(0.3, 1.8) : rnd(0.15, 2.1); c.reach = type === 'penalty' && Math.random() < 0.55 ? -0.7 : rnd(0.45, 0.8); }
    else if (res === 'saved') { c.TX = side * rnd(0.4, 3.0); c.TY = rnd(0.2, 2.0); c.reach = 1; }
    else if (res === 'post') { c.TX = side * 3.6; c.TY = rnd(0.3, 2.1); c.reach = rnd(0.5, 0.75); }
    else if (res === 'bar') { c.TX = rnd(-2.5, 2.5); c.TY = 2.42; c.reach = 0.55; }
    else if (res === 'cleared') { c.TX = side * rnd(0.6, 2.6); c.TY = rnd(0.2, 1.0); c.reach = rnd(0.4, 0.65); }
    else if (c.over) { c.TX = rnd(-3, 3); c.TY = rnd(2.8, 4); c.reach = 0.3; }
    else { c.TX = side * rnd(4.0, 5.5); c.TY = rnd(0.2, 1.8); c.reach = 0.55; }
    // contact point
    c.CP = { x: X0, y: type === 'header' ? 2.3 : type === 'volley' ? 0.75 : type === 'overhead' ? 1.9 : 0.11, z: dist };
    c.back = type === 'tapin' ? 9 : type === 'penalty' ? 6.5 : 7;
    c.camZ = dist + c.back; c.camX = X0 * 0.85; c.camH = 3.4;
    for (var i = 0; i < 260; i++) c.crowd.push([Math.random(), Math.random(), ['#ffff77', '#ff7777', '#77ffee', '#ffffff', '#a0a0ff', '#77dd77', '#ff9933'][i % 7], Math.random() * 6]);
    c.shooterNum = num(out.shooter);
    return c;
  }
  function num(id) { var p = G.S.players[id]; return p && p.num ? p.num : (id % 29) + 1; }
  function dur(c) { return c.crossFrom ? 3800 : c.type === 'penalty' ? 3600 : c.type === 'freekick' ? 3600 : 3200; }

  // ---------- drawing ----------
  function draw(ctx, W, H, c, t, f) {
    var KC = c.crossFrom ? 0.42 : 0.36, A = KC + 0.2, s = c.kits;
    var fl = Math.min(1.25 * H, 2.6 * W), hor = H * 0.22;
    function P(X, Y, Z) { var d = Math.max(0.5, c.camZ - Z), k = fl / d; return { x: W / 2 + (X - c.camX) * k, y: hor + (c.camH - Y) * k, k: k }; }
    function quad(pts, col) { ctx.fillStyle = col; ctx.beginPath(); pts.forEach(function (p, i) { var q = P(p[0], 0, p[1]); if (i) ctx.lineTo(q.x, q.y); else ctx.moveTo(q.x, q.y); }); ctx.closePath(); ctx.fill(); }
    function line(a, b, w) { var p = P(a[0], a[1] || 0, a[2]), q = P(b[0], b[1] || 0, b[2]); ctx.lineWidth = w; ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(q.x, q.y); ctx.stroke(); }
    var goal = c.res === 'goal' && f > A;

    // sky / stands / crowd
    var boards = P(0, 1.0, -5).y, boardsB = P(0, 0, -5).y;
    ctx.fillStyle = '#140f33'; ctx.fillRect(0, 0, W, boardsB);
    for (var r = 0; r < 6; r++) { ctx.fillStyle = r % 2 ? '#1d1648' : '#241b57'; ctx.fillRect(0, boards * r / 6, W, boards / 6); }
    c.crowd.forEach(function (d) {
      var jump = goal ? Math.abs(Math.sin(t / 110 + d[3])) * 4 : Math.sin(t / 300 + d[3]) * 0.8;
      ctx.fillStyle = d[2]; ctx.fillRect(d[0] * W, d[1] * (boards - 6) - jump, 3, 4);
    });
    // advertising boards
    var adCols = ['#ff4444', '#3f5fff', '#ffee33', '#77ffee', '#ffffff', '#ff9933'], ads = ['FM 26', 'RETRO', 'C64', 'GOAL!', 'PIXEL', 'KICK'];
    for (var a = -6; a < 6; a++) {
      var p1 = P(a * 8, 1.0, -5), p2 = P(a * 8 + 8, 0, -5), idx = (a + 6) % 6;
      ctx.fillStyle = adCols[idx]; ctx.fillRect(p1.x, p1.y, p2.x - p1.x, p2.y - p1.y);
      ctx.fillStyle = bright(adCols[idx]) > 140 ? '#1a1a3a' : '#fff'; ctx.font = Math.round((p2.y - p1.y) * 0.85) + 'px VT323, monospace'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(ads[idx], (p1.x + p2.x) / 2, (p1.y + p2.y) / 2 + 1);
    }
    // grass stripes and markings
    ctx.fillStyle = '#3f8434'; ctx.fillRect(0, boardsB, W, H - boardsB);
    for (var z = -5; z < c.camZ; z += 4) quad([[-60, z], [60, z], [60, Math.min(z + 2, c.camZ - 0.6)], [-60, Math.min(z + 2, c.camZ - 0.6)]], '#4a963d');
    ctx.strokeStyle = 'rgba(255,255,255,.85)';
    var lw = Math.max(1.5, P(0, 0, 0).k * 0.12);
    line([-40, 0, 0], [40, 0, 0], lw);
    [[9.16, 5.5], [20.16, 16.5]].forEach(function (b) { line([-b[0], 0, 0], [-b[0], 0, b[1]], lw); line([b[0], 0, 0], [b[0], 0, b[1]], lw); line([-b[0], 0, b[1]], [b[0], 0, b[1]], lw); });
    var sp = P(0, 0, 11); ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.ellipse(sp.x, sp.y, sp.k * 0.15, sp.k * 0.06, 0, 0, 7); ctx.fill();
    ctx.beginPath(); for (var ang = -0.93; ang <= 0.93; ang += 0.05) { var q = P(Math.sin(ang) * 9.15, 0, 11 + Math.cos(ang) * 9.15); if (ang === -0.93) ctx.moveTo(q.x, q.y); else ctx.lineTo(q.x, q.y); } ctx.lineWidth = lw; ctx.stroke();

    // ---- where the ball is ----
    var CP = c.CP, T = { x: c.TX, y: c.TY, z: 0 }, ball;
    if (f < KC) {
      if (c.crossFrom) {
        var k0 = clamp((f - 0.06) / (KC - 0.06), 0, 1);
        var S0 = c.crossFrom === 'corner' ? { x: c.crossSide * 34, y: 0.11, z: 0.3 } : { x: c.crossSide * 21, y: 0.2, z: c.dist + 3 };
        var low = c.type === 'tapin';
        ball = { x: lerp(S0.x, CP.x, k0), y: lerp(S0.y, CP.y, k0) + (low ? 0.1 : Math.sin(Math.PI * k0) * (c.crossFrom === 'corner' ? 6 : 4)), z: lerp(S0.z, CP.z, k0) };
      } else ball = { x: CP.x, y: CP.y, z: CP.z };
    } else if (f < A) {
      var k1 = (f - KC) / (A - KC), arc = c.type === 'freekick' ? 2.6 : c.type === 'long' ? 1.4 : c.type === 'overhead' ? 1 : 0.4;
      ball = { x: lerp(CP.x, T.x, k1) + (c.type === 'freekick' ? Math.sin(Math.PI * k1) * c.side * -1.5 : 0), y: lerp(CP.y, T.y, k1) + Math.sin(Math.PI * k1) * arc, z: lerp(CP.z, T.z, k1) };
    } else {
      var k2 = (f - A) / (1 - A);
      if (c.res === 'goal') ball = { x: T.x * (1 + k2 * 0.1), y: Math.max(0.11, T.y - k2 * k2 * 3), z: -Math.min(1.6, k2 * 4) };
      else if (c.res === 'post') ball = { x: T.x - Math.sign(T.x) * k2 * 2.5, y: Math.max(0.11, T.y + Math.sin(Math.PI * Math.min(1, k2 * 1.2)) * 0.8 - k2), z: k2 * 6 };
      else if (c.res === 'bar') ball = { x: T.x + k2 * 0.8, y: T.y + Math.sin(Math.PI * Math.min(1, k2)) * 2.5, z: k2 * 7 };
      else if (c.res === 'cleared') ball = { x: T.x + Math.sign(T.x || 1) * k2 * 5, y: 0.5 + Math.sin(Math.PI * Math.min(1, k2 * 0.9)) * 4, z: 0.4 + k2 * 6 };
      else if (c.res === 'saved') ball = { x: T.x + Math.sign(T.x || 1) * k2 * 4, y: Math.max(0.11, T.y + Math.sin(Math.PI * Math.min(1, k2 * 1.3)) * 1.5 - k2 * 0.5), z: k2 * 2 };
      else ball = { x: T.x + (T.x - CP.x) * k2 * 0.25, y: T.y + k2 * 0.6, z: -k2 * 5 };
    }

    // ---- people ----
    var sprites = [], kA = s[c.att.side], kD = s[c.def.side];
    // keeper
    var kx0 = clamp(c.X0 * 0.12, -1, 1), dive = f < KC + 0.03 ? 0 : ease((f - KC - 0.03) / (A - KC - 0.03) * 1.1);
    var tgtX = c.reach < 0 ? -T.x * 0.8 : lerp(kx0, T.x, c.reach), dx = tgtX - kx0, high = Math.abs(dx) < 1.2 && T.y > 1.4;
    var kp = { x: lerp(kx0, tgtX, dive), z: 0.6 }, kpose, krot = 0, khip = null, klift = 0;
    if (f < KC + 0.03) { kpose = GK_READY; klift = c.type === 'penalty' ? Math.abs(Math.sin(t / 160)) * 0.1 : 0; kp.x += Math.sin(t / 240) * 0.15; }
    else if (high) { kpose = GK_JUMP; klift = Math.sin(Math.PI * Math.min(1, dive)) * 0.6 + (f > A ? 0 : 0); }
    else {
      kpose = mix(GK_READY, GK_DIVE, Math.min(1, dive * 1.5));
      var dirS = dx >= 0 ? 1 : -1, tilt = Math.min(1.45, Math.abs(dx) / 2.2 + 0.4) * dirS;
      krot = tilt * Math.min(1, dive * 1.2);
      khip = lerp(1.0, Math.max(0.35, (c.reach > 0 ? T.y * c.reach : 0.5) * 0.7), dive);
      if (f > A + 0.08) { var land = ease((f - A - 0.08) / 0.15); khip = lerp(khip, 0.3, land); krot = lerp(krot, dirS * 1.55, land); }
    }
    sprites.push({ z: kp.z, draw: function () { var q = P(kp.x, 0, kp.z); footy(ctx, q.x, q.y, q.k, kD, { pose: kpose, rot: krot, hipH: khip, lift: klift, view: 'front', gk: true, id: c.out.keeper || 1 }); } });

    // shooter
    var sx, sz, spose, srot = 0, slift = 0, shipH = null, view = 'back';
    var runK = c.crossFrom ? clamp(f / KC, 0, 1) : clamp(f / (KC - 0.03), 0, 1);
    var startZ = c.dist + (c.type === 'penalty' ? 4.5 : 3.2), startX = c.X0 - (c.type === 'penalty' ? 1.6 : 1.2);
    if (c.type === 'header' || (c.crossFrom === 'corner' && c.type !== 'volley' && c.type !== 'overhead')) {
      sx = lerp(startX, CP.x, ease(runK)); sz = lerp(startZ, CP.z + 0.2, ease(runK));
      var jk = clamp((f - (KC - 0.12)) / 0.24, 0, 1);
      spose = jk > 0 ? mix(run(t / 70), HEAD_JUMP, Math.min(1, jk * 2)) : run(t / 70);
      slift = Math.sin(Math.PI * jk) * 0.7; if (jk > 0.3 && jk < 0.7) spose.lean = 0.25;
    } else if (c.type === 'overhead') {
      sx = lerp(startX, CP.x, ease(runK)); sz = lerp(c.dist - 1.5, CP.z + 0.3, ease(runK)); view = runK < 0.6 ? 'front' : 'back';
      var ok = clamp((f - (KC - 0.14)) / 0.3, 0, 1);
      spose = ok > 0 ? overheadPose(ease(ok)) : run(t / 70);
      if (ok > 0) { srot = -Math.PI * 0.9 * ease(ok * 1.3) * c.crossSide; shipH = 1.0 + Math.sin(Math.PI * Math.min(1, ok * 1.1)) * 0.9; if (ok > 0.75) { shipH = lerp(shipH, 0.3, (ok - 0.75) * 4); } }
    } else if (c.type === 'volley') {
      sx = lerp(startX, CP.x - 0.9, ease(runK)); sz = lerp(startZ, CP.z + 0.2, ease(runK));
      var vk = clamp((f - (KC - 0.1)) / 0.22, 0, 1);
      spose = vk > 0 ? volleyPose(ease(Math.min(1, vk * 1.6))) : run(t / 70);
      if (vk > 0) srot = -0.3 * Math.sin(Math.PI * Math.min(1, vk));
    } else {
      // run-up and strike (tap-ins are a short stab)
      var kickStart = KC - (c.type === 'tapin' ? 0.06 : 0.1);
      if (c.crossFrom && c.type === 'tapin') { sx = lerp(c.X0 - 0.4, CP.x - 0.35, ease(runK)); sz = lerp(c.dist + 1.5, CP.z + 0.35, ease(runK)); }
      else { sx = lerp(startX, CP.x - 0.35, ease(clamp(f / kickStart, 0, 1))); sz = lerp(startZ, CP.z + 0.35, ease(clamp(f / kickStart, 0, 1))); }
      spose = f < kickStart ? run(t / (c.type === 'penalty' ? 90 : 65)) : kick(clamp((f - kickStart) / ((KC - kickStart) * 2.2), 0, 1));
    }
    if (f > A + 0.06) {
      if (c.res === 'goal') { spose = CELEB; slift = Math.abs(Math.sin(t / 150)) * 0.3; srot = 0; shipH = null; view = 'front'; }
      else if (c.type !== 'overhead') { spose = mix(spose, DEJECT, ease((f - A - 0.06) / 0.2)); srot = lerp(srot, 0, 0.5); }
    }
    var shooterSprite = { z: sz, draw: function () { var q = P(sx, 0, sz); footy(ctx, q.x, q.y, q.k, kA, { pose: spose, rot: srot, hipH: shipH, lift: slift, view: view, num: c.shooterNum, id: c.out.shooter || 2 }); } };
    sprites.push(shooterSprite);

    // defenders
    if (c.type === 'freekick') {
      var wz = c.dist - 9.15, wx = c.X0 * (9.15 / c.dist) * 0.9 + c.side * 0.6, wl = clamp((f - KC + 0.02) / 0.18, 0, 1);
      (c.out.wall || [1, 2, 3, 4]).slice(0, 4).forEach(function (id, i) {
        var x = wx + (i - 1.5) * 0.6;
        sprites.push({ z: wz, draw: function () { var q = P(x, 0, wz); footy(ctx, q.x, q.y, q.k, kD, { pose: WALL, lift: Math.sin(Math.PI * wl) * 0.45, view: 'front', id: id }); } });
      });
    } else if (c.type !== 'penalty') {
      var air = c.type === 'header' || c.type === 'overhead' || c.type === 'volley' || c.crossFrom === 'corner';
      var dside = c.X0 > 0 ? -1 : 1, did = c.out.def != null ? c.out.def : 3;
      if (air) {
        var dz = c.dist - 0.6, dxp = c.X0 + dside * 0.9, jk2 = clamp((f - (KC - 0.12)) / 0.26, 0, 1);
        sprites.push({ z: dz, draw: function () { var q = P(dxp, 0, dz); footy(ctx, q.x, q.y, q.k, kD, { pose: jk2 > 0 ? HEAD_JUMP : run(t / 75), lift: Math.sin(Math.PI * jk2) * 0.5, view: 'front', id: did }); } });
        // a team-mate attacking the far post and his marker
        var mz = rnd(0, 0) + 4.5 + (c.dist > 8 ? 1 : 0), mx = -dside * 3.2;
        sprites.push({ z: mz + 0.4, draw: function () { var q = P(mx, 0, mz + 0.4); footy(ctx, q.x, q.y, q.k, kA, { pose: run(t / 80 + 1), view: 'back', num: 9, id: 7 }); } });
        sprites.push({ z: mz - 0.3, draw: function () { var q = P(mx + 0.6, 0, mz - 0.3); footy(ctx, q.x, q.y, q.k, kD, { pose: run(t / 85 + 2), view: 'front', id: 8 }); } });
      } else {
        // closing down, then a sliding block at the moment of the strike
        var sl = clamp((f - (KC - 0.16)) / 0.22, 0, 1), dzz = lerp(c.dist - 3.5, c.dist - 1.1, ease(Math.min(1, f / (KC - 0.05)))), dxx = lerp(c.X0 + dside * 3.2, c.X0 + dside * 1.0, ease(Math.min(1, f / KC)));
        if (c.type === 'tapin') { dzz = 1.4; dxx = c.X0 + dside * 1.6; }
        sprites.push({ z: dzz, draw: function () { var q = P(dxx, 0, dzz); footy(ctx, q.x, q.y, q.k, kD, { pose: sl > 0 ? SLIDE : run(t / 70 + 2), rot: sl > 0 ? -dside * 1.25 * ease(sl) : 0, hipH: sl > 0 ? lerp(0.9, 0.35, ease(sl)) : null, view: 'front', id: did }); } });
      }
    }
    if (c.res === 'cleared') {
      var lx = lerp(T.x - Math.sign(T.x || 1) * 2.2, T.x, ease(clamp((f - KC) / (A - KC), 0, 1))), lk = f > A - 0.04;
      sprites.push({ z: 0.3, draw: function () { var q = P(lx, 0, 0.3); footy(ctx, q.x, q.y, q.k, kD, { pose: lk ? SLIDE : run(t / 60 + 1), rot: lk ? -Math.sign(T.x || 1) * 1.1 : 0, hipH: lk ? 0.45 : null, view: 'front', id: c.out.liner || 4 }); } });
    }
    // the goal: net behind, then posts
    var net = { z: -0.01, draw: function () { drawGoal(ctx, P, c, f, A, ball, goal); } };
    var ballSprite = { z: ball.z, draw: function () {
      var g = P(ball.x, 0, ball.z), q = P(ball.x, ball.y, ball.z), rr = Math.max(2.5, q.k * 0.13);
      ctx.fillStyle = 'rgba(0,0,0,.3)'; ctx.beginPath(); ctx.ellipse(g.x, g.y, rr, rr * 0.4, 0, 0, 7); ctx.fill();
      ctx.fillStyle = '#ffffff'; ctx.strokeStyle = '#141018'; ctx.lineWidth = Math.max(1, rr * 0.18);
      ctx.beginPath(); ctx.arc(q.x, q.y, rr, 0, 7); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#222'; var spin = t / 60;
      for (var i = 0; i < 3; i++) { var aa = spin + i * 2.1; ctx.beginPath(); ctx.arc(q.x + Math.cos(aa) * rr * 0.45, q.y + Math.sin(aa) * rr * 0.45, rr * 0.26, 0, 7); ctx.fill(); }
    } };
    // draw far to near; the ball in the net goes behind the posts
    var list = sprites.concat([net, ballSprite]);
    list.sort(function (a, b) { return b.z - a.z; });
    // goal posts must be drawn after a ball that is inside the net
    list.forEach(function (sp2) { sp2.draw(); });
    if (ball.z < 0) drawPosts(ctx, P);

    // ---- captions ----
    var fs = Math.round(Math.min(W, H * 1.2) / 9);
    ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = 'rgba(0,0,0,.55)'; ctx.fillRect(0, 0, W, fs * 0.85);
    ctx.font = Math.round(fs * 0.5) + 'px VT323, monospace';
    var kc = kA.c === '#333333' ? '#ffffff' : kA.c;
    ctx.fillStyle = '#77ffee'; ctx.textAlign = 'left'; ctx.fillText(c.min + "' " + TYPE_NAME[c.type], 8, fs * 0.6);
    ctx.fillStyle = kc; ctx.textAlign = 'right'; ctx.fillText(c.m.P(c.out.shooter).n.toUpperCase(), W - 8, fs * 0.6);
    ctx.textAlign = 'center';
    if (f > A + 0.03) {
      var txt = c.res === 'post' ? 'OFF THE POST!' : c.res === 'bar' ? 'OFF THE BAR!' : c.res === 'cleared' ? 'OFF THE LINE!' :
        c.res === 'goal' ? (c.out.og != null ? 'OWN GOAL!' : 'GOAL!') : c.res === 'saved' ? (c.type === 'penalty' ? 'PENALTY SAVED!' : 'SAVED!') : c.over ? 'OVER THE BAR!' : 'WIDE!';
      var big = c.res === 'goal' ? fs * 1.5 : fs * 0.95, yy = H * 0.6;
      ctx.font = Math.round(big) + 'px VT323, monospace';
      ctx.fillStyle = 'rgba(0,0,0,.55)'; ctx.fillText(txt, W / 2 + 3, yy + 3);
      ctx.fillStyle = c.res === 'goal' ? (Math.floor(t / 150) % 2 ? '#ffff77' : '#ffffff') : c.res === 'saved' || c.res === 'cleared' ? '#77ffee' : c.res === 'post' || c.res === 'bar' ? '#ffee33' : '#ff7777'; ctx.fillText(txt, W / 2, yy);
      if (c.res === 'cleared') { ctx.font = Math.round(fs * 0.5) + 'px VT323, monospace'; ctx.fillStyle = '#fff'; ctx.fillText('CLEARED BY ' + c.m.short(c.out.liner).toUpperCase(), W / 2, yy + fs * 0.7); }
      if ((c.res === 'post' || c.res === 'bar') && f > A + 0.03 && !c.pinged) { c.pinged = true; }
      if (c.res === 'goal' && c.out.og != null) { ctx.font = Math.round(fs * 0.5) + 'px VT323, monospace'; ctx.fillStyle = '#fff'; ctx.fillText('OFF ' + c.m.short(c.out.og).toUpperCase() + '!', W / 2, yy + fs * 0.7); }
      if (c.res === 'saved') { ctx.font = Math.round(fs * 0.5) + 'px VT323, monospace'; ctx.fillStyle = '#fff'; ctx.fillText('GREAT STOP BY ' + c.m.short(c.out.keeper).toUpperCase(), W / 2, yy + fs * 0.6); }
    }
    ctx.font = Math.round(fs * 0.4) + 'px VT323, monospace'; ctx.fillStyle = 'rgba(255,255,255,.65)'; ctx.fillText('TAP TO SKIP', W / 2, H - fs * 0.25);
    return { reveal: f > A, goalNow: c.res === 'goal' && f > A };
  }
  function drawGoal(ctx, P, c, f, A, ball, goal) {
    // net: back, roof and sides, bulging where the ball hits
    var bulge = goal ? Math.max(0, 1 - (f - A) * 2) : 0;
    ctx.strokeStyle = 'rgba(255,255,255,.45)'; ctx.lineWidth = 1;
    var D = -2.0;
    for (var i = 0; i <= 14; i++) {
      var x = -3.66 + 7.32 * i / 14, push = bulge * 0.6 * Math.exp(-Math.pow((x - ball.x) / 1.2, 2));
      var a = P(x, 2.0, D - push), b = P(x, 0, D - push), top = P(x, 2.44, 0);
      ctx.beginPath(); ctx.moveTo(top.x, top.y); ctx.lineTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
    }
    for (var j = 0; j <= 6; j++) {
      var y = 2.0 * j / 6, l = P(-3.66, y, D), r = P(3.66, y, D);
      ctx.beginPath(); ctx.moveTo(l.x, l.y); ctx.lineTo(r.x, r.y); ctx.stroke();
      [-3.66, 3.66].forEach(function (sx) { var p = P(sx, y * 1.22, 0), q = P(sx, y, D); ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(q.x, q.y); ctx.stroke(); });
    }
    if (ball.z >= 0) drawPosts(ctx, P);
  }
  function drawPosts(ctx, P) {
    var a = P(-3.66, 0, 0), b = P(-3.66, 2.44, 0), cc = P(3.66, 2.44, 0), d = P(3.66, 0, 0), w = Math.max(3, a.k * 0.12);
    ctx.strokeStyle = '#141018'; ctx.lineWidth = w + 2; ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.lineTo(cc.x, cc.y); ctx.lineTo(d.x, d.y); ctx.stroke();
    ctx.strokeStyle = '#ffffff'; ctx.lineWidth = w; ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.lineTo(cc.x, cc.y); ctx.lineTo(d.x, d.y); ctx.stroke();
  }
  return { make: make, draw: draw, dur: dur, _footy: footy, _poses: { STAND: STAND, run: run, kick: kick, CELEB: CELEB, GK_READY: GK_READY, GK_DIVE: GK_DIVE, GK_JUMP: GK_JUMP, HEAD_JUMP: HEAD_JUMP, WALL: WALL, SLIDE: SLIDE, DEJECT: DEJECT, overhead: overheadPose, volley: volleyPose } };
})();
