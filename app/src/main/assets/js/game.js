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
  // The biggest fee in the game: £150M in 2026, rising 2% a year
  // Real-market scale (2026): British record about £125m, the top Transfermarkt values about £190m+
  function maxFee() { return 250e6 * Math.pow(1.02, ((S && S.season) || 2026) - 2026); }
  var VAL = [[35, 3e4], [40, 6e4], [45, 15e4], [50, 3e5], [55, 1e6], [60, 2.5e6], [65, 6e6], [70, 15e6], [75, 30e6], [80, 55e6], [85, 95e6], [90, 145e6], [95, 205e6]];
  function baseValue(r) {
    if (r <= VAL[0][0]) return VAL[0][1];
    for (var i = 1; i < VAL.length; i++) if (r <= VAL[i][0]) { var a = VAL[i - 1], b = VAL[i]; return a[1] * Math.pow(b[1] / a[1], (r - a[0]) / (b[0] - a[0])); }
    return VAL[VAL.length - 1][1];
  }
  function value(p) {
    var v = baseValue(p.r);
    var ageF = p.a <= 21 ? 1.35 : p.a <= 24 ? 1.15 : p.a <= 28 ? 1 : p.a <= 30 ? 0.75 : p.a <= 32 ? 0.5 : 0.3;
    v *= ageF * (p.pot > p.r + 5 && p.a < 24 ? 1.2 : 1);
    return roundMoney(Math.min(v, maxFee() * 0.85));
  }
  function roundMoney(v) {
    if (v >= 1e7) return Math.round(v / 1e6) * 1e6;
    if (v >= 1e6) return Math.round(v / 1e5) * 1e5;
    if (v >= 1e5) return Math.round(v / 1e4) * 1e4;
    return Math.max(5000, Math.round(v / 5e3) * 5e3);
  }
  function wage(p) { return Math.max(500, Math.round(12000 * Math.pow(1.11, p.r - 60) / 50) * 50 * (p.wm || 1)); }
  function baseWage(p) { return Math.max(500, Math.round(12000 * Math.pow(1.11, p.r - 60) / 50) * 50); }
  function tvPerWeek(league) {
    return { ENG1: 2200000, ENG2: 250000, ENG3: 60000, ENG4: 35000, NED1: 350000, ESP2: 180000, ITA2: 160000, GER2: 260000, FRA2: 140000, NED2: 40000, POR1: 400000, POR2: 45000 }[league.id] || 1500000;
  }
  function ticketPrice(league) { return { 1: 45, 2: 30, 3: 24, 4: 20 }[league.tier] || 40; }

  // ---------- skills ----------
  // Each player has seven skills stored as offsets from his overall rating, so they rise and fall with it
  var SKILLS = [['pa', 'PASSING'], ['pc', 'PACE'], ['sh', 'SHOOTING'], ['tk', 'TACKLING'], ['gk', 'GOALKEEPING'], ['at', 'ATTACKING'], ['df', 'DEFENDING']];
  var PROFILE = {
    G: { pa: -15, pc: -20, sh: -35, tk: -25, gk: 6, at: -35, df: -5 },
    D: { pa: -3, pc: 0, sh: -18, tk: 6, gk: -45, at: -12, df: 7 },
    M: { pa: 6, pc: 0, sh: -4, tk: -2, gk: -45, at: 2, df: -2 },
    F: { pa: -3, pc: 4, sh: 7, tk: -18, gk: -45, at: 7, df: -20 }
  };
  function makeSkills(pos) {
    var o = {}, pr = PROFILE[pos];
    SKILLS.forEach(function (k) { o[k[0]] = Math.round(pr[k[0]] + gauss() * 4); });
    return o;
  }
  function skill(p, k) { if (!p.at) p.at = makeSkills(p.p); return clamp(p.r + p.at[k], 1, 99); }

  // ---------- creating the world ----------
  // Made-up names; re-rolled if they match a well-known real footballer
  var REAL = ('Sergio Ramos,Harry Kane,Thomas Müller,Mario Gómez,Joe Hart,Kyle Walker,Ben White,Ashley Cole,Joe Cole,Luke Shaw,Ben Davies,' +
    'Callum Wilson,Harry Wilson,Jack Harrison,Jack Clarke,Callum Robinson,Mark Noble,Marco Rossi,Dani García,Pedro Rodríguez,Diego López,' +
    'Raúl García,Iker Muniain,Mikel Merino,Federico Chiesa,Lorenzo Pellegrini,Marco Verratti,Ciro Immobile,Leon Goretzka,Timo Werner,Kai Havertz,' +
    'Thomas Meunier,Jonas Hofmann,Lucas Hernández,Hugo Lloris,Antoine Griezmann,Kingsley Coman,Mohamed Salah,Sadio Mané,Christian Pulisic,' +
    'Bruno Fernandes,João Silva,Rafael Leão,Gabriel Jesus,Jamie Carter,Ryan Mason,Jordan Henderson,Tom Davies,Lewis Cook,Danny Rose,Danny Ward,' +
    'Marcus Edwards,Ollie Watkins,Joe Gomez,Jack Wilson,Harry Lewis,James Ward,Lee Bowyer,Scott Parker,Max Kilman,Nathan Jones,Liam Kelly').split(',');
  var nameInfo = { src: '', last: '' };      // where the last generated name came from (decides the nationality)
  function makeName(nat) {
    for (var tries = 0; tries < 20; tries++) {
      var src = Math.random() < (nat === 'en' ? 0.25 : 0.3) ? 'xx' : nat;
      var n = NAMES[src], f = pick(n.f.split(',')), l = pick(n.l.split(',')), name = f + ' ' + l;
      nameInfo = { src: src, last: l };
      if (REAL.indexOf(name) < 0) return name;
    }
    return name;
  }
  // ---------- nationalities ----------
  function wpick(list) { var t = 0; list.forEach(function (x) { t += x[1]; }); var r = Math.random() * t; for (var i = 0; i < list.length; i++) { r -= list[i][1]; if (r <= 0) return list[i][0]; } return list[0][0]; }
  function plain(n) { return String(n).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim(); }
  var KNOWN_MAP = null, POOL_SETS = null;
  function knownNat(name) {
    if (!KNOWN_MAP) { KNOWN_MAP = {}; Object.keys(KNOWN_NAT).forEach(function (k) { KNOWN_NAT[k].split(',').forEach(function (n) { var p = plain(n); if (p && !KNOWN_MAP[p]) KNOWN_MAP[p] = k; }); }); }
    return KNOWN_MAP[plain(name)] || null;
  }
  // a club's country (a club being built may not have its league in S.leagues yet)
  function countryOf(club) {
    if (club.country) return club.country;
    var lg = S.leagues[club.league] || LEAGUE_DATA.filter(function (x) { return x.id === club.league; })[0];
    return lg ? lg.country : '';
  }
  // a club's home country as a nationality code
  function homeNat(club) {
    var country = countryOf(club), code = COUNTRY_NAT[country];
    if (code === 'ENG') return WELSH_CLUBS.indexOf(club.name) >= 0 ? wpick([['WAL', 55], ['ENG', 40], ['IRL', 5]]) : wpick([['ENG', 86], ['WAL', 4], ['SCO', 4], ['IRL', 3], ['NIR', 3]]);
    if (code === 'SCO') return wpick([['SCO', 78], ['ENG', 12], ['IRL', 5], ['NIR', 5]]);
    return code || wpick(POOL_NATS[club.nat] || WORLD_NATS);
  }
  function worldNat(club) {
    var home = COUNTRY_NAT[countryOf(club)];
    for (var i = 0; i < 6; i++) { var n = wpick(WORLD_NATS); if (n !== home) return n; }
    return 'BRA';
  }
  // nationality for a newly made player, from the name that was just generated
  function newNat(club) {
    if (nameInfo.src === 'xx') { var hint = XX_LAST[nameInfo.last]; return hint ? pick(hint) : worldNat(club); }
    return homeNat(club);
  }
  // nationality of a real player: well-known ones from the list, then a guess from the name
  function realNat(name, club) {
    var k = knownNat(name); if (k) return k;
    if (!POOL_SETS) {
      POOL_SETS = {};
      Object.keys(POOL_NATS).forEach(function (pl) { POOL_SETS[pl] = { f: {}, l: {} }; NAMES[pl].f.split(',').forEach(function (x) { POOL_SETS[pl].f[plain(x)] = 1; }); NAMES[pl].l.split(',').forEach(function (x) { POOL_SETS[pl].l[plain(x)] = 1; }); });
    }
    var parts = name.split(' '), last = plain(parts.slice(1).join(' ')), first = plain(parts[0]), best = null;
    Object.keys(POOL_SETS).forEach(function (pl) { if (POOL_SETS[pl].l[last] && (POOL_SETS[pl].f[first] || !best)) best = pl; });
    if (best) {
      var home = COUNTRY_NAT[countryOf(club)];
      if (home && POOL_NATS[best].some(function (x) { return x[0] === home; }) && Math.random() < 0.75) return home;
      return wpick(POOL_NATS[best]);
    }
    return Math.random() < 0.55 ? homeNat(club) : worldNat(club);
  }
  // a player's nationality code (older saves get one the first time it is asked for)
  function natOfP(p) {
    if (!p.nt) { var c = S.clubs[p.c]; p.nt = c ? (p.real ? realNat(p.n, c) : (knownNat(p.n) || homeNat(c))) : 'ENG'; }
    return p.nt;
  }
  function makePlayer(club, pos, base, nat, young) {
    var age = young ? irand(17, 20) : clamp(Math.round(26 + gauss() * 4), 18, 35);
    var r = clamp(Math.round(base + gauss() * 3 - (young ? 8 : 0)), 25, 94);
    var pot = age < 24 ? clamp(r + irand(2, 14), r, 96) : r;
    var nm = makeName(nat);
    var p = { id: S.nextId++, n: nm, a: age, p: pos, r: r, pot: pot, c: club.id, inj: 0, g: 0, ap: 0, ct: S.season + (young ? 3 : irand(0, 3)), at: makeSkills(pos), fit: 100, nt: newNat(club) };
    p.sp = roleFor(p);
    S.players[p.id] = p;
    club.squad.push(p.id);
    return p;
  }
  // New youngsters from the academy: mostly raw, the odd gem
  function youthIntake(c) {
    var nat = natOf(c), n = c.id === S.user ? irand(2, 3) : 2, out = [];
    for (var i = 0; i < n; i++) {
      var p = makePlayer(c, pick(['G', 'D', 'D', 'M', 'M', 'F', 'F']), c.str, nat, true);
      p.a = irand(16, 17); p.r = clamp(Math.round(c.str - 16 + gauss() * 4), 25, 80);
      p.pot = clamp(p.r + irand(8, 20) + (Math.random() < 0.06 ? 12 : 0), p.r, 95);
      out.push(p);
    }
    return out;
  }
  // Real players from REAL_SQUADS; ages and ratings of lesser-known players are estimated from shirt number
  function realSquad(club, nat) {
    var list = (typeof REAL_SQUADS !== 'undefined') && REAL_SQUADS[club.name];
    if (!list) return false;
    var s = club.str;
    list.forEach(function (e) {
      var num = e[0], pos = e[1], age, r;
      if (e.length > 3) { age = e[3]; r = e[4]; }
      else {
        var band = num <= 11 ? [23, 31, 2] : num <= 25 ? [21, 31, -1] : num <= 39 ? [19, 27, -4] : [17, 21, -9];
        age = irand(band[0], band[1]) + (pos === 'G' ? 2 : 0);
        r = clamp(Math.round(s + band[2] + gauss() * 2.5), 30, 90);
      }
      var p = { id: S.nextId++, n: e[2], a: age, p: pos, r: r, pot: age <= 23 ? clamp(r + irand(2, 10), r, 95) : r, c: club.id,
        inj: 0, g: 0, ap: 0, ct: S.season + (r >= 78 ? irand(1, 4) : irand(0, 3)), at: makeSkills(pos), real: 1, fit: 100, num: num, nt: realNat(e[2], club) };
      S.players[p.id] = p; club.squad.push(p.id);
    });
    // top up thin squads (and make sure there are keepers) with academy players
    var count = function (ps) { return club.squad.filter(function (id) { return S.players[id].p === ps; }).length; };
    while (count('G') < 2) makePlayer(club, 'G', s - 4, nat, true);
    while (club.squad.length < 20) makePlayer(club, pick(['D', 'M', 'F', 'D', 'M']), s - 2, nat, true);
    return true;
  }
  // ---------- detailed positions ----------
  // Each player has a broad group (G/D/M/F, used by the match engine) and a role:
  // GK; LB CB RB; DM CM AM LM RM; LW ST RW.
  var ROLE_GROUP = { GK: 'G', LB: 'D', CB: 'D', RB: 'D', DM: 'M', CM: 'M', AM: 'M', LM: 'M', RM: 'M', LW: 'F', ST: 'F', RW: 'F' };
  // where each role plays: depth (0 = own goal .. 6 = opposition goal) and side (-1 left, 0 centre, 1 right)
  var ROLE_SPOT = { GK: [0, 0], LB: [1.2, -1], CB: [1, 0], RB: [1.2, 1], DM: [2.2, 0], CM: [3, 0], AM: [4, 0], LM: [3.3, -1], RM: [3.3, 1], LW: [4.6, -1], ST: [5, 0], RW: [4.6, 1] };
  // Players everyone knows the position of
  var KNOWN_ROLES = {
    'Bukayo Saka': 'RW', 'Mohamed Salah': 'RW', 'Declan Rice': 'CM', 'Rodri': 'DM', 'Martin Ødegaard': 'AM', 'Cole Palmer': 'AM', 'Erling Haaland': 'ST', 'Alexander Isak': 'ST',
    'Viktor Gyökeres': 'ST', 'Virgil van Dijk': 'CB', 'William Saliba': 'CB', 'Gabriel Magalhães': 'CB', 'Jurriën Timber': 'RB', 'Riccardo Calafiori': 'LB', 'Andrew Robertson': 'LB',
    'Milos Kerkez': 'LB', 'Jeremie Frimpong': 'RB', 'Florian Wirtz': 'AM', 'Dominik Szoboszlai': 'CM', 'Alexis Mac Allister': 'CM', 'Ryan Gravenberch': 'DM', 'Moisés Caicedo': 'DM',
    'Enzo Fernández': 'CM', 'Marc Cucurella': 'LB', 'Reece James': 'RB', 'Joško Gvardiol': 'CB', 'Rúben Dias': 'CB', 'Jérémy Doku': 'LW', 'Phil Foden': 'AM', 'Bernardo Silva': 'CM',
    'Bruno Fernandes': 'AM', 'Bryan Mbeumo': 'RW', 'Matheus Cunha': 'AM', 'Amad Diallo': 'RW', 'Kylian Mbappé': 'ST', 'Vinícius Júnior': 'LW', 'Jude Bellingham': 'AM', 'Federico Valverde': 'CM',
    'Aurélien Tchouaméni': 'DM', 'Lamine Yamal': 'RW', 'Raphinha': 'LW', 'Pedri': 'CM', 'Robert Lewandowski': 'ST', 'Harry Kane': 'ST', 'Jamal Musiala': 'AM', 'Joshua Kimmich': 'DM',
    'Michael Olise': 'RW', 'Alphonso Davies': 'LB', 'Dayot Upamecano': 'CB', 'Ousmane Dembélé': 'RW', 'Achraf Hakimi': 'RB', 'Nuno Mendes': 'LB', 'Vitinha': 'CM', 'Khvicha Kvaratskhelia': 'LW',
    'Marquinhos': 'CB', 'Lautaro Martínez': 'ST', 'Nicolò Barella': 'CM', 'Alessandro Bastoni': 'CB', 'Federico Dimarco': 'LB', 'Rafael Leão': 'LW', 'Christian Pulisic': 'RW',
    'Anthony Gordon': 'LW', 'Bruno Guimarães': 'CM', 'Sandro Tonali': 'DM', 'Kieran Trippier': 'RB', 'Ollie Watkins': 'ST', 'Morgan Rogers': 'AM', 'John McGinn': 'CM', 'Eberechi Eze': 'AM',
    'Jean-Philippe Mateta': 'ST', 'Antoine Semenyo': 'RW', 'Mohammed Kudus': 'RW', 'Jarrod Bowen': 'RW', 'Cristhian Mosquera': 'CB', 'Martín Zubimendi': 'DM', 'Noni Madueke': 'RW',
    'Gabriel Martinelli': 'LW', 'Mikel Merino': 'CM', 'Kai Havertz': 'ST', 'Ben White': 'RB', 'Myles Lewis-Skelly': 'LB', 'Hugo Ekitike': 'ST', 'Cody Gakpo': 'LW', 'Ibrahima Konaté': 'CB',
    'Trent Alexander-Arnold': 'RB', 'Éder Militão': 'CB', 'Antonio Rüdiger': 'CB', 'Dean Huijsen': 'CB', 'Frenkie de Jong': 'CM', 'Ronald Araújo': 'CB', 'Jules Koundé': 'RB', 'Alejandro Balde': 'LB',
    'Dani Olmo': 'AM', 'Gavi': 'CM', 'Antoine Griezmann': 'ST', 'Julián Álvarez': 'ST', 'Koke': 'CM', 'Jan Oblak': 'GK', 'Leroy Sané': 'RW', 'Serge Gnabry': 'RW', 'Kingsley Coman': 'LW',
    'Leon Goretzka': 'CM', 'Florian Neuhaus': 'CM', 'Serhou Guirassy': 'ST', 'Julian Brandt': 'AM', 'Nico Schlotterbeck': 'CB', 'Désiré Doué': 'RW', 'Bradley Barcola': 'LW', 'João Neves': 'CM',
    'Warren Zaïre-Emery': 'CM', 'Hakan Çalhanoğlu': 'DM', 'Marcus Thuram': 'ST', 'Denzel Dumfries': 'RB', 'Dušan Vlahović': 'ST', 'Kenan Yıldız': 'LW', 'Bremer': 'CB', 'Scott McTominay': 'CM',
    'Kevin De Bruyne': 'AM', 'Kostas Tsimikas': 'LB', 'Conor Bradley': 'RB', 'Joe Gomez': 'CB', 'Curtis Jones': 'CM', 'Federico Chiesa': 'RW', 'Wataru Endo': 'DM', 'Romelu Lukaku': 'ST', 'Stanislav Lobotka': 'DM', 'Giovanni Di Lorenzo': 'RB', 'Ademola Lookman': 'LW', 'Mateo Retegui': 'ST', 'Luka Modrić': 'CM',
    'Yoane Wissa': 'ST', 'Nick Woltemade': 'ST', 'Jarell Quansah': 'CB', 'Dan Burn': 'CB', 'Tino Livramento': 'RB', 'Lewis Hall': 'LB', 'Joelinton': 'CM', 'Harvey Barnes': 'LW',
    'Pedro Porro': 'RB', 'Destiny Udogie': 'LB', 'Cristian Romero': 'CB', 'Micky van de Ven': 'CB', 'James Maddison': 'AM', 'Dejan Kulusevski': 'RW', 'Dominic Solanke': 'ST', 'Xavi Simons': 'AM',
    'Mohammed Kudus ': 'RW', 'Richarlison': 'ST', 'Pape Matar Sarr': 'CM', 'João Palhinha': 'DM', 'Rodrigo Bentancur': 'CM', 'Lucas Paquetá': 'AM', 'Tomáš Souček': 'CM',
    'Murillo': 'CB', 'Morgan Gibbs-White': 'AM', 'Elliot Anderson': 'CM', 'Callum Hudson-Odoi': 'LW', 'Chris Wood': 'ST', 'Dango Ouattara': 'RW', 'Igor Thiago': 'ST', 'Kevin Schade': 'LW',
    'Carlos Baleba': 'DM', 'Kaoru Mitoma': 'LW', 'Danny Welbeck': 'ST', 'Georginio Rutter': 'AM', 'Yankuba Minteh': 'RM', 'Pervis Estupiñán': 'LB', 'Adam Wharton': 'DM', 'Marc Guéhi': 'CB',
    'Daniel Muñoz': 'RB', 'Tyrick Mitchell': 'LB', 'Ismaïla Sarr': 'RW', 'Jack Grealish': 'LW', 'Iliman Ndiaye': 'LW', 'Jordan Pickford': 'GK', 'James Garner': 'CM', 'Dwight McNeil': 'LM',
    'Alisson': 'GK', 'David Raya': 'GK', 'Gianluigi Donnarumma': 'GK', 'Thibaut Courtois': 'GK', 'Manuel Neuer': 'GK', 'Robert Sánchez': 'GK', 'Emiliano Martínez': 'GK', 'Nick Pope': 'GK',
    'Guglielmo Vicario': 'GK', 'André Onana': 'GK', 'Senne Lammens': 'GK', 'Marc-André ter Stegen': 'GK', 'Yann Sommer': 'GK', 'Mike Maignan': 'GK', 'Gregor Kobel': 'GK' };
  // positions checked by hand (roles.js), added to the list above
  Object.keys(ROLES_MORE).forEach(function (r) { ROLES_MORE[r].split(',').forEach(function (n) { n = n.trim(); if (n) KNOWN_ROLES[n] = r; }); });
  function roleScores(p) {
    var k = function (x) { return skill(p, x); };
    return { fb: (k('pc') + k('at')) / 2 - (k('df') + k('tk')) / 2, dm: (k('tk') + k('df')) / 2 - (k('at') + k('sh')) / 2, pace: k('pc') - p.r, fin: k('sh') - k('pa') };
  }
  // one player on his own (academy kids, generated players)
  function roleFor(p) {
    if (KNOWN_ROLES[p.n]) return KNOWN_ROLES[p.n];
    var sc = roleScores(p), side = Math.random() < 0.5 ? 'L' : 'R';
    if (p.p === 'G') return 'GK';
    if (p.p === 'D') return sc.fb > 2 && Math.random() < 0.7 ? side + 'B' : Math.random() < 0.3 ? side + 'B' : 'CB';
    if (p.p === 'M') return sc.dm > 6 ? 'DM' : sc.dm < -6 ? 'AM' : sc.pace > 4 ? side + 'M' : pick(['CM', 'CM', 'DM', 'AM', side + 'M']);
    return sc.pace > 4 && sc.fin < 4 ? side + 'W' : Math.random() < 0.25 ? side + 'W' : 'ST';
  }
  // a real player's checked position wins, even if the squad list had him as a midfielder and he's a winger
  function useKnown(p) {
    var r = KNOWN_ROLES[p.n];
    if (!r) return false;
    if (ROLE_GROUP[r] !== p.p) { if (!p.real || p.p === 'G' || r === 'GK') return false; p.p = ROLE_GROUP[r]; }
    p.sp = r; return true;
  }
  // a whole squad, so each club ends up with a sensible spread (two full-backs a side, wingers, a holding man...)
  function assignRoles(c) {
    var ps = c.squad.map(function (id) { return S.players[id]; });
    var known = function (p) { return useKnown(p); };
    ps.forEach(function (p) { p.sp = null; if (p.p === 'G') p.sp = 'GK'; else known(p); });
    var free = function (g) { return ps.filter(function (p) { return p.p === g && !p.sp; }); };
    var has = function (r) { return ps.filter(function (p) { return p.sp === r; }).length; };
    // defenders: the most attacking ones become full-backs (shirt 2 = right, 3 = left when we know it)
    var D = free('D').sort(function (a, b) { return roleScores(b).fb - roleScores(a).fb; });
    var fbs = Math.max(0, Math.round(ps.filter(function (p) { return p.p === 'D'; }).length * 0.45) - has('LB') - has('RB'));
    D.slice(0, fbs).forEach(function (p) {
      if (p.num === 2) p.sp = 'RB'; else if (p.num === 3) p.sp = 'LB';
      else p.sp = has('LB') < has('RB') ? 'LB' : has('RB') < has('LB') ? 'RB' : (Math.random() < 0.5 ? 'LB' : 'RB');
    });
    free('D').forEach(function (p) { p.sp = 'CB'; });
    // midfielders: holding, attacking, wide and central
    var M = free('M'), nM = ps.filter(function (p) { return p.p === 'M'; }).length;
    M.sort(function (a, b) { return roleScores(b).dm - roleScores(a).dm; });
    M.slice(0, Math.max(0, Math.round(nM * 0.22) - has('DM'))).forEach(function (p) { p.sp = 'DM'; });
    free('M').sort(function (a, b) { return roleScores(a).dm - roleScores(b).dm; }).slice(0, Math.max(0, Math.round(nM * 0.2) - has('AM'))).forEach(function (p) { p.sp = 'AM'; });
    free('M').sort(function (a, b) { return roleScores(b).pace - roleScores(a).pace; }).slice(0, Math.max(0, Math.round(nM * 0.3) - has('LM') - has('RM')))
      .forEach(function (p) { p.sp = has('LM') <= has('RM') ? 'LM' : 'RM'; });
    free('M').forEach(function (p) { p.sp = 'CM'; });
    // forwards: quick ones go wide
    var F = free('F'), nF = ps.filter(function (p) { return p.p === 'F'; }).length;
    F.sort(function (a, b) { return (roleScores(b).pace - roleScores(b).fin) - (roleScores(a).pace - roleScores(a).fin); })
      .slice(0, Math.max(0, Math.round(nF * 0.4) - has('LW') - has('RW'))).forEach(function (p) { p.sp = has('LW') <= has('RW') ? 'LW' : 'RW'; });
    free('F').forEach(function (p) { p.sp = 'ST'; });
  }
  // How well a player fits a role: 1 = natural; nearby roles cost a little, far ones a lot
  function roleFit(p, role) {
    var mine = p.sp || ({ G: 'GK', D: 'CB', M: 'CM', F: 'ST' })[p.p];
    if (!role || mine === role) return 1;
    if (mine === 'GK' || role === 'GK') return 0.4;
    var a = ROLE_SPOT[mine], b = ROLE_SPOT[role];
    var f = 1 - 0.045 * Math.abs(a[0] - b[0]) - (a[1] !== b[1] ? (a[1] && b[1] ? 0.07 : 0.05) : 0);
    return Math.max(0.6, f);
  }
  // Put a set of players into a formation's slots so the team is as strong as possible:
  // a greedy first go, then swap any two players while that makes the team better
  function arrange(ids, f) {
    var slots = slotList(f), roles = roleList(f), left = ids.slice(), out = [];
    var v = function (id, i) { return eff(S.players[id], slots[i], roles[i]); };
    var order = slots.map(function (x, i) { return i; }).sort(function (a, b) { var w = function (i) { return roles[i] === 'GK' ? 0 : roles[i] === 'CB' || roles[i] === 'CM' || roles[i] === 'ST' ? 2 : 1; }; return w(a) - w(b); });
    order.forEach(function (i) {
      var best = null, bv = -1;
      left.forEach(function (id) { var x = v(id, i); if (x > bv) { bv = x; best = id; } });
      if (best != null) { out[i] = best; left.splice(left.indexOf(best), 1); }
    });
    slots.forEach(function (x, i) { if (out[i] == null && left.length) out[i] = left.shift(); });
    for (var pass = 0, better = true; better && pass < 20; pass++) {
      better = false;
      for (var a = 0; a < out.length; a++) for (var b = a + 1; b < out.length; b++) {
        if (out[a] == null || out[b] == null) continue;
        if (v(out[b], a) + v(out[a], b) > v(out[a], a) + v(out[b], b) + 0.01) { var t = out[a]; out[a] = out[b]; out[b] = t; better = true; }
      }
    }
    return out.filter(function (id) { return id != null; });
  }
  function makeSquad(club, nat) {
    if (realSquad(club, nat)) return;
    var s = club.str;
    var shape = [['G', 2, 0], ['D', 5, 0], ['M', 5, 0], ['F', 3, 0], ['G', 1, -5], ['D', 2, -5], ['M', 2, -5], ['F', 2, -5]];
    shape.forEach(function (x) { for (var i = 0; i < x[1]; i++) makePlayer(club, x[0], s + x[2], nat, false); });
    for (var i = 0; i < 2; i++) makePlayer(club, pick(['D', 'M', 'F']), s, nat, true);
  }
  function newGame(manager) {
    S = { v: 2, manager: manager || 'MANAGER', season: 2026, week: 0, nextId: 1, clubs: [], players: {}, leagues: {}, user: null, news: [], history: [],
      cups: {}, offers: [], transfers: [], trophies: [], board: { conf: 60, target: null } };
    LEAGUE_DATA.forEach(function (ld) {
      var lg = newLeague(ld);
      ld.clubs.split(',').forEach(function (c) { var bits = c.split(':'); lg.clubs.push(makeClub(ld, bits[0], +bits[1]).id); });
      S.leagues[ld.id] = lg;
    });
    startSeason();
    S.clubs.forEach(assignRoles);
    seedFreeAgents(40);
    return S;
  }
  function newLeague(ld) { return { id: ld.id, name: ld.name, short: ld.short, country: ld.country, tier: ld.tier, nat: ld.nat, clubs: [], rounds: [], table: {} }; }
  function makeClub(ld, name, str) {
    var club = { id: S.clubs.length, name: name, str: str, league: ld.id, squad: [], xi: null, formation: '4-4-2',
      cash: 0, budget: 0, stadium: Math.round(3000 + Math.pow(Math.max(0, str - 40), 2.05) * 25), stadLevel: 0,
      lastGate: 0, fin: { gate: 0, tv: 0, wages: 0, prize: 0, transfers: 0, other: 0 } };
    if (RESERVES.indexOf(name) >= 0) { club.res = 1; club.stadium = 3000; }
    club.stadium = Math.round(club.stadium / 100) * 100;
    club.fans = Math.round(club.stadium * 1.08); club.facil = 0; club.build = null;
    S.clubs.push(club);
    makeSquad(club, ld.nat);
    club.budget = roundMoney(2.5e6 * Math.pow(1.178, str - 60) * 0.8 * rand(0.8, 1.2));
    club.cash = roundMoney(club.budget * 1.5 + wageBill(club) * 10);
    return club;
  }
  // a league table without reserve sides (they can't go up)
  function promoTable(id, t) { return (t || sortedTable(S.leagues[id])).filter(function (c) { return !S.clubs[c].res; }); }
  function swapCount(id, dir) { var sw = SWAPS.filter(function (x) { return x[dir === 'down' ? 0 : 1] === id; })[0]; return sw ? sw[2] : 0; }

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
    Object.keys(S.players).forEach(function (k) { var p = S.players[k]; p.g = 0; p.ap = 0; p.rs = 0; p.rn = 0; p.fit = 100; p.as = 0; p.pa = 0; p.pk = 0; p.sh = 0; p.so = 0; });
    S.offers = [];
    setupCups();
    if (S.user != null) academySeason();
    if (S.user != null) { setTarget(); news('The summer transfer window is open until week ' + WINDOWS[0][1] + '.'); windowBudget('summer'); contractReminder(); }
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
  // clubs from outside our leagues only play in Europe
  var EUR_LG = { id: 'EUR', name: 'EUROPE', tier: 1, nat: 'xx', clubs: [], rounds: [], table: {} };
  function lgOf(c) { return S.leagues[c.league] || EUR_LG; }
  function natOf(c) { return c.nat || lgOf(c).nat; }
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
  var FORMATIONS = { '4-4-2': [1, 4, 4, 2], '4-3-3': [1, 4, 3, 3], '4-5-1': [1, 4, 5, 1], '4-2-3-1': [1, 4, 5, 1], '3-5-2': [1, 3, 5, 2], '5-3-2': [1, 5, 3, 2], '3-4-3': [1, 3, 4, 3] };
  // the role of each slot, in slot order (left to right within each line)
  var ROLES = { '4-4-2': ['GK', 'LB', 'CB', 'CB', 'RB', 'LM', 'CM', 'CM', 'RM', 'ST', 'ST'],
    '4-3-3': ['GK', 'LB', 'CB', 'CB', 'RB', 'CM', 'DM', 'CM', 'LW', 'ST', 'RW'],
    '4-5-1': ['GK', 'LB', 'CB', 'CB', 'RB', 'LM', 'CM', 'DM', 'CM', 'RM', 'ST'],
    '4-2-3-1': ['GK', 'LB', 'CB', 'CB', 'RB', 'LM', 'DM', 'AM', 'DM', 'RM', 'ST'],
    '3-5-2': ['GK', 'CB', 'CB', 'CB', 'LM', 'CM', 'DM', 'CM', 'RM', 'ST', 'ST'],
    '5-3-2': ['GK', 'LB', 'CB', 'CB', 'CB', 'RB', 'CM', 'DM', 'CM', 'ST', 'ST'],
    '3-4-3': ['GK', 'CB', 'CB', 'CB', 'LM', 'CM', 'CM', 'RM', 'LW', 'ST', 'RW'] };
  function roleList(f) { return (ROLES[f] || ROLES['4-4-2']).slice(); }
  // Ability adjusted for fitness: a tired star is worth less than a fresh squad player
  function fitF(p) { return 0.6 + 0.4 * (p.fit == null ? 100 : p.fit) / 100; }
  function formRating(p) { return p.r * fitF(p); }
  function available(c) { return c.squad.map(function (id) { return S.players[id]; }).filter(function (p) { return p.inj <= 0 && !(p.ban > 0); }); }
  function autoXI(c, f) {
    f = f || c.formation;
    var slots = slotList(f), roles = roleList(f), xi = [], used = {};
    var av = available(c);
    // pick the best player for each slot, filling the hardest-to-fill roles first
    var order = slots.map(function (s, i) { return i; }).sort(function (a, b) { return 'GDFM'.indexOf(slots[a]) - 'GDFM'.indexOf(slots[b]) || (roles[a] === 'CB' || roles[a] === 'CM' || roles[a] === 'ST' ? 1 : 0) - (roles[b] === 'CB' || roles[b] === 'CM' || roles[b] === 'ST' ? 1 : 0); });
    order.forEach(function (i) {
      var best = null, bv = -1;
      av.forEach(function (p) { if (used[p.id]) return; var v = eff(p, slots[i], roles[i]) * fitF(p); if (v > bv) { bv = v; best = p; } });
      if (best) { xi[i] = best.id; used[best.id] = 1; }
    });
    return arrange(xi.filter(function (id) { return id != null; }), f);
  }
  function slotList(f) {
    var need = FORMATIONS[f] || FORMATIONS['4-4-2'], slots = [];
    ['G', 'D', 'M', 'F'].forEach(function (s, i) { for (var k = 0; k < need[i]; k++) slots.push(s); });
    return slots;
  }
  // The user's chosen XI in slot order; injured or departed players are replaced in their slot
  // how many substitutes each league lets you name
  var BENCH_SIZE = { ENG1: 9, ENG2: 9, ENG3: 7, ENG4: 7, ESP1: 12, ESP2: 12, ITA1: 15, ITA2: 12, GER1: 9, GER2: 9, FRA1: 9, FRA2: 9, NED1: 12, NED2: 12, POR1: 9, POR2: 9, EUR: 12 };
  function benchSize(c) { return BENCH_SIZE[c.league] || 9; }
  // The substitutes: the manager's own picks first, then the assistant fills any gaps (always with a keeper if possible)
  function benchFor(c, xi) {
    xi = xi || lineup(c);
    var ok = function (p) { return p && p.c === c.id && p.inj <= 0 && !(p.ban > 0) && xi.indexOf(p.id) < 0; };
    var mine = (c.bench || []).map(function (id) { return S.players[id]; }).filter(ok).slice(0, benchSize(c));
    var rest = available(c).filter(function (p) { return ok(p) && mine.indexOf(p) < 0; }).sort(function (a, b) { return formRating(b) - formRating(a); });
    var out = mine.slice(), size = benchSize(c);
    if (!out.some(function (p) { return p.p === 'G'; }) && out.length < size) { var gk = rest.filter(function (p) { return p.p === 'G'; })[0]; if (gk) { out.unshift(gk); rest.splice(rest.indexOf(gk), 1); } }
    while (out.length < size && rest.length) out.push(rest.shift());
    return out.map(function (p) { return p.id; });
  }
  function lineup(c) {
    if (!c.xi || c.xi.length !== 11) return autoXI(c);
    var slots = slotList(c.formation), used = {};
    var out = c.xi.map(function (id) { var p = S.players[id]; return p && p.c === c.id && p.inj <= 0 && !(p.ban > 0) ? id : null; });
    out.forEach(function (id) { if (id != null) used[id] = 1; });
    var av = available(c).sort(function (a, b) { return b.r - a.r; });
    var roles = roleList(c.formation);
    return out.map(function (id, i) {
      if (id != null) return id;
      var p = av.filter(function (q) { return !used[q.id]; }).sort(function (a, b) { return eff(b, slots[i], roles[i]) - eff(a, slots[i], roles[i]); })[0];
      if (!p) return null;
      used[p.id] = 1; return p.id;
    }).filter(function (id) { return id != null; });
  }
  // Players out of position play worse; strength is the average effective rating
  function eff(p, slot, role) {
    if (role) return p.r * roleFit(p, role);
    return p.p === slot ? p.r : (p.p === 'G' || slot === 'G') ? p.r * 0.4 : p.r * 0.85;
  }
  function strength(c, xi, f) {
    xi = xi || lineup(c);
    var need = FORMATIONS[f || c.formation] || FORMATIONS['4-4-2'], slots = [];
    ['G', 'D', 'M', 'F'].forEach(function (s, i) { for (var k = 0; k < need[i]; k++) slots.push(s); });
    var tot = 0;
    var roles = roleList(f || c.formation);
    xi.forEach(function (id, i) { var p = S.players[id]; tot += eff(p, slots[i] || 'M', roles[i]) * fitF(p); });
    return tot / 11 - (11 - xi.length) * 4;
  }
  function wageBill(c) { return c.squad.reduce(function (t, id) { return t + wage(S.players[id]); }, 0); }

  // ---------- the assistant manager's pick ----------
  // How a computer-run side will set up against a particular opponent (decided once per fixture, so the
  // assistant's scouting report is what actually happens on the day)
  function aiPlan(c, opp, home) {
    S.plans = S.plans || {};
    var key = S.season + ':' + S.week + ':' + c.id + ':' + opp.id;
    if (S.plans[key]) return S.plans[key];
    var gap = strength(c) - strength(opp) + (home ? 1.5 : -1.5), r = Math.random(), r2 = Math.random();
    var plan = { formation: c.formation || '4-4-2', ment: gap > 4 ? 1 : gap < -4 ? -1 : 0,
      pass: gap < -6 && r < 0.5 ? 'counter' : ['mixed', 'mixed', 'short', 'long'][Math.floor(r * 4)],
      press: gap > 4 && r2 < 0.6 ? 'high' : gap < -6 && r2 < 0.6 ? 'low' : 'mid' };
    // forget old plans so the save stays small
    var keep = {}; Object.keys(S.plans).forEach(function (k) { if (k.indexOf(S.season + ':' + S.week + ':') === 0) keep[k] = S.plans[k]; }); S.plans = keep;
    S.plans[key] = plan;
    return plan;
  }
  // The assistant: best XI for YOUR formation, a scouting report on the opposition and how he'd play them
  function assistantPick(c) {
    var f = c.formation || '4-4-2', xi = autoXI(c, f), st = strength(c, xi, f);
    // is another shape clearly better for this squad? mention it, but don't push it
    var alt = null;
    Object.keys(FORMATIONS).forEach(function (g) { if (g === f) return; var x = strength(c, autoXI(c, g), g); if (x > st + 1.5 && (!alt || x > alt.st)) alt = { f: g, st: x }; });
    var slots = slotList(f), lines = { D: [], M: [], F: [] };
    xi.forEach(function (id, i) { if (lines[slots[i]]) lines[slots[i]].push(S.players[id].r); });
    function avg(a) { return a.length ? a.reduce(function (x, y) { return x + y; }, 0) / a.length : 0; }
    var area = [['D', 'DEFENCE'], ['M', 'MIDFIELD'], ['F', 'ATTACK']].map(function (x) { return { n: x[1], v: avg(lines[x[0]]) }; }).sort(function (a, b) { return b.v - a.v; });
    var star = xi.map(function (id) { return S.players[id]; }).sort(function (a, b) { return b.r - a.r; })[0];
    var hurt = c.squad.map(function (id) { return S.players[id]; }).filter(function (p) { return p.inj > 0 || p.ban > 0; });
    var kid = c.squad.map(function (id) { return S.players[id]; }).filter(function (p) { return p.a <= 20 && p.pot - p.r >= 8 && xi.indexOf(p.id) < 0; })[0];
    var notes = ['BEST TEAM FOR OUR ' + f + ': OUR ' + area[0].n + ' IS THE STRONGEST PART OF IT.'];
    if (alt) notes.push('IF YOU EVER FANCY A CHANGE, ' + alt.f + ' WOULD SUIT THIS SQUAD A BIT BETTER.');
    if (area[2].v < area[0].v - 3) notes.push('WE\'RE LIGHT IN ' + area[2].n + ' - WORTH A LOOK IN THE TRANSFER MARKET.');
    notes.push(star.n + ' IS OUR KEY MAN.');
    if (hurt.length) notes.push('UNAVAILABLE: ' + hurt.map(function (p) { return p.n + (p.ban > 0 ? ' (BANNED)' : ''); }).join(', ') + '.');
    if (kid) notes.push('YOUNG ' + kid.n + ' HAS REAL TALENT. A FEW GAMES WOULD HELP HIM IMPROVE.');
    var mine = c.xi && c.xi.length === 11 ? strength(c, lineup(c)) : null;
    var out = { formation: f, xi: xi, rating: Math.round(st), yours: mine != null ? Math.round(mine) : null, notes: notes };
    // next opponent: what they'll do, and what we should do
    var fx = nextUserFixture();
    if (fx && c.id === S.user) {
      var home = fx.f.h === c.id, opp = S.clubs[home ? fx.f.a : fx.f.h], plan = aiPlan(opp, c, !home);
      var oxi = autoXI(opp, plan.formation), okey = oxi.map(function (id) { return S.players[id]; }).filter(function (p) { return p.p !== 'G'; }).sort(function (a, b) { return b.r - a.r; })[0];
      var ofw = oxi.map(function (id) { return S.players[id]; }).filter(function (p) { return p.p === 'F'; });
      var quick = ofw.length && avg(ofw.map(function (p) { return skill(p, 'pc') - p.r; })) > 3;
      out.opp = { club: opp.id, home: !home, plan: plan, key: okey ? okey.n : '', rating: Math.round(strength(opp)), quick: quick };
      out.advice = adviseTactics(c, xi, opp, plan, home);
    }
    return out;
  }
  function adviseTactics(c, xi, opp, plan, home) {
    var me = strength(c, xi), them = strength(opp), gap = me - them + (home ? 1.5 : -1.5), why = [];
    var ps = xi.map(function (id) { return S.players[id]; });
    var fit = ps.reduce(function (a, p) { return a + (p.fit == null ? 100 : p.fit); }, 0) / ps.length;
    var fw = ps.filter(function (p) { return p.p === 'F'; }), fastUp = fw.length && fw.reduce(function (a, p) { return a + skill(p, 'pc') - p.r; }, 0) / fw.length > 3;
    var ment = gap > 5 ? 1 : gap < -5 ? -1 : 0;
    why.push(gap > 5 ? 'WE\'RE THE STRONGER SIDE - GO AND WIN IT.' : gap < -5 ? 'THEY\'RE BETTER THAN US ON PAPER, SO STAY TIGHT FIRST.' : 'IT\'S EVEN - DON\'T TAKE BIG RISKS.');
    var pass;
    if (plan.press === 'high') { pass = fastUp ? 'long' : 'counter'; why.push('THEY PRESS HIGH, SO ' + (fastUp ? 'GO LONG OVER THE TOP FOR OUR QUICK FORWARDS.' : 'LET THEM COME AND HIT THEM ON THE BREAK.')); }
    else if (plan.ment === 1 && gap < 2) { pass = 'counter'; why.push('THEY\'LL COME AT US - SPACE TO COUNTER INTO.'); }
    else if (plan.press === 'low') { pass = 'short'; why.push('THEY\'LL SIT DEEP - BE PATIENT, KEEP THE BALL AND WORK THE OPENING.'); }
    else if (gap < -5) { pass = 'counter'; why.push('SOAK IT UP AND COUNTER.'); }
    else if (fastUp) { pass = 'long'; why.push('OUR FORWARDS HAVE THE PACE TO HURT THEM IN BEHIND.'); }
    else { pass = gap > 3 ? 'short' : 'mixed'; why.push(gap > 3 ? 'KEEP THE BALL AND WEAR THEM DOWN.' : 'MIX IT UP.'); }
    var press;
    if (fit < 78) { press = gap < -5 ? 'low' : 'mid'; why.push('THE LADS ARE TIRED (' + Math.round(fit) + '% FIT) - NO HIGH PRESS TODAY.'); }
    else if (gap > 4 || plan.pass === 'short') { press = 'high'; why.push(plan.pass === 'short' ? 'THEY LIKE TO PASS IT OUT FROM THE BACK - PRESS THEM HIGH.' : 'PRESS HIGH AND PIN THEM IN.'); }
    else if (gap < -5 || plan.pass === 'long') { press = 'low'; why.push(plan.pass === 'long' ? 'THEY GO LONG - DROP DEEP SO THERE\'S NO SPACE BEHIND.' : 'SIT IN A LOW BLOCK AND MAKE THEM BREAK US DOWN.'); }
    else press = 'mid';
    if (opp && them > 0 && plan.ment === 1 && ment === 1 && gap < 3) { ment = 0; }
    return { ment: ment, pass: pass, press: press, why: why };
  }

  // ---------- matches ----------
  // Expected goals from the strength gap; home side gets a small boost
  function expectedGoals(sh, sa) {
    var d = sh + 2.5 - sa;
    return [clamp(1.35 * Math.exp(d / 18), 0.2, 4), clamp(1.1 * Math.exp(-d / 18), 0.15, 3.5)];
  }
  function pickScorer(xi) {
    var w = xi.map(function (id) { var p = S.players[id]; return { G: 0.05, D: 1, M: 3, F: 4 }[p.p] * (p.r / 60); });
    var t = w.reduce(function (a, b) { return a + b; }, 0), x = Math.random() * t;
    for (var i = 0; i < xi.length; i++) { x -= w[i]; if (x <= 0) return xi[i]; }
    return xi[xi.length - 1];
  }
  // about 70% of goals are set up by a team-mate; midfielders and wide players most of all
  function pickAssist(xi, scorer) {
    if (Math.random() > 0.7) return null;
    var w = xi.map(function (id) { var p = S.players[id]; return id === scorer ? 0 : { G: 0.05, D: 1, M: 3.2, F: 2.4 }[p.p] * (p.r / 60) * (skill(p, 'pa') / 60); });
    var t = w.reduce(function (a, b) { return a + b; }, 0), x = Math.random() * t;
    for (var i = 0; i < xi.length; i++) { x -= w[i]; if (x <= 0) return xi[i]; }
    return null;
  }
  // Off-screen games get plausible passing and shooting numbers too (same scale as the live engine)
  function synthStats(xi, goals, sideGoals, shotsFor) {
    var ps = {}, out = xi.filter(function (id) { return S.players[id].p !== 'G'; });
    var tot = Math.max(sideGoals + 2, Math.round(shotsFor));
    var left = tot, so = Math.min(tot, sideGoals + Math.round((tot - sideGoals) * 0.42));
    xi.forEach(function (id) { ps[id] = { pa: 0, pk: 0, sh: 0, so: 0 }; });
    (goals || []).forEach(function (id) { if (ps[id]) { ps[id].sh++; ps[id].so++; left--; so--; } });
    var w = out.map(function (id) { var p = S.players[id]; return { G: 0, D: 0.5, M: 2, F: 4 }[p.p] * (p.r / 60) * (skill(p, 'sh') / 60); });
    var tw = w.reduce(function (a, b) { return a + b; }, 0);
    for (var k = 0; k < left; k++) {
      var x = Math.random() * tw, i = 0; for (; i < out.length - 1; i++) { x -= w[i]; if (x <= 0) break; }
      ps[out[i]].sh++; if (so > 0 && Math.random() < so / Math.max(1, left - k)) { ps[out[i]].so++; so--; }
    }
    var team = rand(42, 60);
    var pw = xi.map(function (id) { var p = S.players[id]; return { G: 0.5, D: 1.1, M: 1.5, F: 0.8 }[p.p]; }), tp = pw.reduce(function (a, b) { return a + b; }, 0);
    xi.forEach(function (id, i) {
      var p = S.players[id], n = Math.max(2, Math.round(team * pw[i] / tp * rand(0.8, 1.2)));
      var acc = clamp((p.p === 'G' ? 0.5 : p.p === 'D' ? 0.74 : p.p === 'M' ? 0.72 : 0.62) + (skill(p, 'pa') - 60) / 250 + gauss() * 0.03, 0.35, 0.93);
      ps[id].pa = n; ps[id].pk = Math.min(n, Math.round(n * acc));
    });
    return ps;
  }
  // A whole match as events (used for the user's match and for every other game)
  function simulate(hId, aId) {
    var H = S.clubs[hId], A = S.clubs[aId], hx = lineup(H), ax = lineup(A);
    var xg = expectedGoals(strength(H, hx), strength(A, ax));
    var ev = [], hg = poisson(xg[0]), ag = poisson(xg[1]);
    for (var i = 0; i < hg; i++) { var sc = pickScorer(hx); ev.push({ m: irand(1, 90), side: 'h', type: 'goal', pid: sc, ast: pickAssist(hx, sc) }); }
    for (var j = 0; j < ag; j++) { var sc2 = pickScorer(ax); ev.push({ m: irand(1, 90), side: 'a', type: 'goal', pid: sc2, ast: pickAssist(ax, sc2) }); }
    [['h', hx], ['a', ax]].forEach(function (s) {
      s[1].forEach(function (id) { if (Math.random() < 0.018) ev.push({ m: irand(1, 90), side: s[0], type: 'injury', pid: id, weeks: irand(1, 8) }); });
    });
    ev.sort(function (a, b) { return a.m - b.m; });
    var ps = {};
    [[hx, 'h', hg, xg[0]], [ax, 'a', ag, xg[1]]].forEach(function (s) {
      var gl = ev.filter(function (e) { return e.type === 'goal' && e.side === s[1]; }).map(function (e) { return e.pid; });
      var o = synthStats(s[0], gl, s[2], 6.5 + s[3] * 3.4 + rand(-2, 3)); for (var k in o) ps[k] = o[k];
    });
    return { h: hId, a: aId, hg: hg, ag: ag, ev: ev, hx: hx, ax: ax, xg: xg, ps: ps };
  }
  // ---------- results ----------
  function finishTie(f, res) {
    f.hg = res.hg; f.ag = res.ag;
    if (res.hg === res.ag && res.pen) { f.pen = res.pen; f.pens = res.pens; }
    else if (res.hg === res.ag) {
      var sh = strength(S.clubs[f.h]), sa = strength(S.clubs[f.a]);
      f.pen = Math.random() < clamp(0.5 + (sh - sa) / 60, 0.3, 0.7) ? 'h' : 'a';
      var a = irand(3, 5), b = Math.max(0, a - irand(1, 2));
      f.pens = f.pen === 'h' ? [a, b] : [b, a];
    }
    f.win = f.hg > f.ag || f.pen === 'h' ? f.h : f.a;
  }
  // Shared by league and cup games: players' stats, injuries, crowd and gate money
  function applyMatch(f, res) {
    var hWon = res.hg > res.ag, aWon = res.ag > res.hg, goals = {};
    res.ev.forEach(function (e) { if (e.type === 'goal' && !e.og) goals[e.pid] = (goals[e.pid] || 0) + 1; });
    [[res.hx, hWon, aWon], [res.ax, aWon, hWon]].forEach(function (side) {
      side[0].forEach(function (id) {
        var p = S.players[id]; if (!p) return;
        p.ap++;
        // fitness: the live match measured it; games played off-screen take a standard toll
        if (res.live && res.fit && res.fit[id] != null) p.fit = res.fit[id];
        else { restBeforeMatch(p); p.fit = Math.max(35, (p.fit == null ? 100 : p.fit) - (p.p === 'G' ? 9 : p.a > 30 ? 24 : 21)); }
        p.lw = S.week; p.rest = 0;
        // match rating out of 10 (season average shown in the squad screen)
        var mr = res.mr && res.mr[id] != null ? res.mr[id] : clamp(6.2 + gauss() * 0.6 + (goals[id] || 0) + (side[1] ? 0.3 : side[2] ? -0.3 : 0), 4, 9.8);
        p.rs = (p.rs || 0) + mr; p.rn = (p.rn || 0) + 1;
        p.lf = (p.lf || []).concat([Math.round(mr * 10) / 10]).slice(-5);      // form: last 5 match ratings
      });
    });
    res.ev.forEach(function (e) {
      var p = S.players[e.pid]; if (!p) return;
      if (e.type === 'goal' && !e.og) { p.g++; if (e.ast != null && S.players[e.ast]) S.players[e.ast].as = (S.players[e.ast].as || 0) + 1; }
      if (e.type === 'red') {
        p.ban = (p.ban || 0) + (e.ban || 1);
        if (p.c === S.user) news(p.n + ' is suspended for ' + p.ban + (p.ban === 1 ? ' match' : ' matches') + ' after his red card.');
      }
      if (e.type === 'injury' && p.inj <= 0) {
        p.inj = e.weeks;
        if (p.c === S.user) news(p.n + ' is injured and out for ' + e.weeks + (e.weeks === 1 ? ' week.' : ' weeks.'));
      }
    });
    if (res.ps) Object.keys(res.ps).forEach(function (id) {
      var p = S.players[id], o = res.ps[id]; if (!p) return;
      p.pa = (p.pa || 0) + (o.pa || 0); p.pk = (p.pk || 0) + (o.pk || 0); p.sh = (p.sh || 0) + (o.sh || 0); p.so = (p.so || 0) + (o.so || 0);
    });
    var H = S.clubs[f.h], hlg = lgOf(H);
    var pos = hlg.clubs.length ? sortedTable(hlg).indexOf(H.id) / hlg.clubs.length : 0.3;
    var fill = clamp(0.95 - pos * 0.3 + rand(-0.05, 0.05) + (f.comp ? 0.1 : 0), 0.4, 1);
    var crowd = Math.round(Math.min(H.stadium, H.fans * fill));
    H.lastGate = crowd;
    var gate = Math.round(crowd * ticket(H) * (f.comp && CUPS[f.comp].euro ? 1.5 : 1));
    H.cash += gate; H.fin.gate += gate;
    res.crowd = crowd;
  }
  function applyLeague(f, res) {
    f.hg = res.hg; f.ag = res.ag;
    var lg = S.leagues[S.clubs[f.h].league], th = lg.table[f.h], ta = lg.table[f.a];
    th.p++; ta.p++; th.gf += res.hg; th.ga += res.ag; ta.gf += res.ag; ta.ga += res.hg;
    if (res.hg > res.ag) { th.w++; ta.l++; th.pts += 3; th.form += 'W'; ta.form += 'L'; }
    else if (res.hg < res.ag) { ta.w++; th.l++; ta.pts += 3; th.form += 'L'; ta.form += 'W'; }
    else { th.d++; ta.d++; th.pts++; ta.pts++; th.form += 'D'; ta.form += 'D'; }
    th.form = th.form.slice(-5); ta.form = ta.form.slice(-5);
    applyMatch(f, res);
  }
  // The user's own match, played live on the pitch
  function recordUserResult(fx, res) {
    if (fx.comp && S.cups[fx.comp].po) { playoffResult(fx.comp, fx.f, res); applyMatch(fx.f, res); }
    else if (fx.comp && S.cups[fx.comp].euro2) { euroResult(fx.comp, fx.f, res); applyMatch(fx.f, res); }
    else if (fx.comp) { finishTie(fx.f, res); applyMatch(fx.f, res); cupPrize(fx.comp, fx.f); }
    else applyLeague(fx.f, res);
    boardAfterMatch(fx.f);
  }

  // does this game have to produce a winner (extra time, then penalties)? null if not; first = the first leg's score if this is a second leg
  function needsWinner(fx) {
    if (!fx || !fx.comp || !S.cups[fx.comp]) return null;
    var cup = S.cups[fx.comp], r = cup.rounds[cup.rounds.length - 1];
    if (cup.po) { if (r.legs === 2) return { first: fx.f.first }; return r.label === 'FINAL' ? { first: null } : null; }
    if (cup.euro2) { if (r.lp || r.legs === 1) return null; if (r.legs === 2) return { first: fx.f.first }; return { first: null }; }
    return { first: null };
  }
  // ---------- this week's matches ----------
  function userFixtures() {
    var out = [], me = S.user, lf = fixtureThisWeek(me);
    // cup and European ties are played midweek, before the weekend's league game
    Object.keys(S.cups || {}).forEach(function (k) {
      var cup = S.cups[k], r = cup.rounds[cup.rounds.length - 1];
      if (!r || r.week !== S.week || cup.winner != null) return;
      r.ties.forEach(function (t) { if (t.h === me || t.a === me) out.push({ comp: k, name: CUPS[k].name, round: roundLabel(r), f: t, mid: true }); });
    });
    if (lf) out.push({ comp: null, name: userLeague().name, f: lf });
    return out;
  }
  function nextUserFixture() { return userFixtures().filter(function (x) { return x.f.hg === null; })[0] || null; }

  // Fitness: a full match costs about 20 points. Between two games in the same week there are a few days of
  // rest (half the tiredness goes), and at the end of the week most of the rest goes. So playing league,
  // cup and European games in one week leaves a regular around 55-65, and a normal week leaves him about 90.
  function restBeforeMatch(p) {
    if (p.lw === S.week && !p.rest) { var f = p.fit == null ? 100 : p.fit; p.fit = f + (100 - f) * 0.5; p.rest = 1; }
  }

  // ---------- the date ----------
  var MONTHS = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];
  // Week 1 is 8 August; the 46 league weeks run on to the end of May, then the play-offs
  function dateParts(week, season, mid) {
    var w = week == null ? S.week : week, y = season == null ? S.season : season;
    var d = new Date(Date.UTC(y, 7, 8 + Math.round((Math.max(1, w) - 1) * 6.4) - (mid ? 3 : 0)));
    return { d: d.getUTCDate(), m: MONTHS[d.getUTCMonth()], y: d.getUTCFullYear() };
  }
  function dateOf(week, season, short, mid) { var x = dateParts(week, season, mid); return x.d + ' ' + x.m + (short ? '' : ' ' + x.y); }

  // ---------- the academy ----------
  // Eight prospects aged 15-18. You can move up to four a season into the first team; every four weeks
  // a few leave and new ones arrive, so a gem can be gone if you wait too long.
  var ACAD_SIZE = 8, ACAD_MOVES = 4;
  function makeProspect(c, age) {
    age = age || irand(15, 18);
    var pos = pick(['G', 'D', 'D', 'M', 'M', 'F', 'F']), nm = makeName(natOf(c));
    var r = clamp(Math.round(c.str - 31 + (age - 15) * 5 + gauss() * 4), 22, 78);
    var pot = clamp(r + irand(10, 28) + (Math.random() < 0.08 ? 14 : 0), r, 95);
    var p = { id: S.nextId++, n: nm, a: age, p: pos, r: r, pot: pot, c: c.id, inj: 0, g: 0, ap: 0, ct: S.season + 3, at: makeSkills(pos), fit: 100, nt: newNat(c) };
    p.sp = roleFor(p);
    return p;
  }
  function academyFill(age) {
    var A = S.academy, c = userClub();
    while (A.list.length < ACAD_SIZE) { var p = makeProspect(c, age ? irand(age[0], age[1]) : 0); p.isNew = 1; A.list.push(p); }
  }
  function academyStart() {
    S.academy = { list: [], used: 0 };
    academyFill();
    S.academy.list.forEach(function (p) { p.isNew = 0; });
  }
  // a new season: everyone is a year older; those past 18 leave, younger ones arrive
  function academySeason() {
    var A = S.academy; if (!A) return;
    A.used = 0;
    A.list.forEach(function (p) { p.a++; p.isNew = 0; p.r = Math.min(p.pot, p.r + irand(2, 5)); });
    var gone = A.list.filter(function (p) { return p.a > 18; });
    A.list = A.list.filter(function (p) { return p.a <= 18; });
    academyFill([15, 16]);
    news('ACADEMY: a new season. ' + (gone.length ? gone.length + ' prospect' + (gone.length > 1 ? 's' : '') + ' turned 19 and left. ' : '') + 'You can move up ' + ACAD_MOVES + ' players this season.');
  }
  function academyWeekly() {
    var A = S.academy; if (!A) return;
    A.list.forEach(function (p) { if (Math.random() < 0.2) p.r = Math.min(p.pot, p.r + 1); });
    if (S.week % 4 !== 0 || S.week >= WEEKS) return;
    A.list.forEach(function (p) { p.isNew = 0; });
    var n = irand(2, 3), left = shuffle(A.list.slice()).slice(0, n);
    A.list = A.list.filter(function (p) { return left.indexOf(p) < 0; });
    academyFill();
    news('ACADEMY: ' + left.length + ' prospect' + (left.length > 1 ? 's' : '') + ' moved on and new ones have arrived. Take a look.');
  }
  function academyNextChange() { var w = S.week; while (w % 4 !== 0) w++; return w < WEEKS ? w - S.week + 1 : null; }
  function promoteProspect(pid) {
    var A = S.academy, c = userClub(); if (!A) return 'NO ACADEMY.';
    if (A.used >= ACAD_MOVES) return 'YOU HAVE ALREADY MOVED UP ' + ACAD_MOVES + ' PLAYERS THIS SEASON.';
    if (c.squad.length >= MAX_SQUAD) return 'YOUR SQUAD IS FULL (' + MAX_SQUAD + '). SELL SOMEONE FIRST.';
    var i = -1; A.list.forEach(function (p, j) { if (p.id === pid) i = j; });
    if (i < 0) return 'HE HAS LEFT THE ACADEMY.';
    var p = A.list.splice(i, 1)[0]; delete p.isNew; p.ct = S.season + 3;
    S.players[p.id] = p; c.squad.push(p.id); A.used++;
    news(p.n + ' (' + p.a + ') has been moved up from the academy to the first-team squad.');
    return null;
  }

  // ---------- international call-ups ----------
  // After these weeks the nations pick their squads: the best players of each country, wherever they play.
  // Called-up players come back tired and may pick up an injury.
  var INTL_WEEKS = [7, 12, 17, 37];
  function internationals() {
    var by = {}, mine = [], hurt = [];
    S.clubs.forEach(function (c) { c.squad.forEach(function (id) { var p = S.players[id]; if (p) (by[natOfP(p)] = by[natOfP(p)] || []).push(p); }); });
    Object.keys(by).forEach(function (nt) {
      var list = by[nt]; if (list.length < 8) return;
      [['G', 2], ['D', 6], ['M', 6], ['F', 4]].forEach(function (q) {
        list.filter(function (p) { return p.p === q[0] && !(p.inj > 0) && p.r >= 50; }).sort(function (a, b) { return b.r - a.r; }).slice(0, q[1]).forEach(function (p) {
          p.cp = (p.cp || 0) + 1; p.ci = S.season * 100 + S.week + 1;
          p.fit = Math.max(40, (p.fit == null ? 100 : p.fit) - 10);
          if (Math.random() < 0.025) { p.inj = irand(1, 5); if (p.c === S.user) hurt.push(p); }
          if (p.c === S.user) mine.push(p);
        });
      });
    });
    if (mine.length) news('INTERNATIONAL BREAK: ' + mine.slice(0, 6).map(function (p) { return p.n + ' (' + p.nt + ')'; }).join(', ') + (mine.length > 6 ? ' and ' + (mine.length - 6) + ' more' : '') + ' called up. Expect tired legs.');
    hurt.forEach(function (p) { news(p.n + ' was injured on international duty and is out for ' + p.inj + (p.inj === 1 ? ' week.' : ' weeks.')); });
  }
  function onDuty(p) { return p.ci === S.season * 100 + S.week; }

  // other games this week in your league and the cups you are in: worked out early so the match-day ticker can show them live
  function preRes(key, h, a) {
    var r = S.pre && S.pre.sw === S.season * 100 + S.week && S.pre.r[key];
    return r || simulate(h, a);
  }
  function livePreview() {
    var sw = S.season * 100 + S.week;
    if (!S.pre || S.pre.sw !== sw) S.pre = { sw: sw, r: {} };
    var groups = [], me = S.user;
    function games(list, kf) {
      var out = [];
      list.forEach(function (f) {
        if (f.hg !== null || f.h === me || f.a === me) return;
        var key = kf(f); if (!S.pre.r[key]) S.pre.r[key] = simulate(f.h, f.a);
        out.push({ h: f.h, a: f.a, g: S.pre.r[key].ev.filter(function (e) { return e.type === 'goal'; }).map(function (e) { return [e.m, e.side]; }) });
      });
      return out;
    }
    var lg = S.leagues[userClub().league], r = roundForWeek(lg, S.week);
    if (r >= 0) { var gl = games(lg.rounds[r], function (f) { return 'L' + f.h + '-' + f.a; }); if (gl.length) groups.push({ name: lg.name, games: gl }); }
    Object.keys(S.cups).forEach(function (k) {
      var cup = S.cups[k], rd = cup.rounds[cup.rounds.length - 1];
      if (!rd || rd.week !== S.week || cup.winner != null || !cup.entrants || cup.entrants.indexOf(me) < 0) return;
      var gc = games(rd.ties, function (f) { return k + f.h + '-' + f.a; }); if (gc.length) groups.push({ name: CUPS[k].name, games: gc });
    });
    return groups;
  }

  function playWeek() {
    var results = [], cupResults = [];
    Object.keys(S.leagues).forEach(function (id) {
      var lg = S.leagues[id], r = roundForWeek(lg, S.week);
      if (r < 0) return;
      lg.rounds[r].forEach(function (f) {
        if (f.hg === null) applyLeague(f, preRes('L' + f.h + '-' + f.a, f.h, f.a));
        if (id === userClub().league) results.push({ f: f });
      });
    });
    Object.keys(S.cups).forEach(function (k) {
      var cup = S.cups[k], r = cup.rounds[cup.rounds.length - 1];
      if (!r || r.week !== S.week || cup.winner != null) return;
      r.ties.forEach(function (t) {
        if (t.hg === null) {
          var res = preRes(k + t.h + '-' + t.a, t.h, t.a);
          if (cup.po) { playoffResult(k, t, res); applyMatch(t, res); }
          else if (cup.euro2) { euroResult(k, t, res); applyMatch(t, res); }
          else { finishTie(t, res); applyMatch(t, res); cupPrize(k, t); }
        }
        if (t.h === S.user || t.a === S.user) cupResults.push({ comp: k, round: roundLabel(r), f: t });
      });
      if (cup.po) advancePlayoffs(k); else if (cup.euro2) advanceEuro(k); else advanceCup(k);
    });
    if (S.week === WEEKS) startPlayoffs();
    // Weekly money, recovery, building work
    S.clubs.forEach(function (c) {
      var lg = lgOf(c), tv = c.league === 'EUR' ? 0 : tvPerWeek(lg), w = c.league === 'EUR' ? 0 : wageBill(c);
      c.cash += tv - w; c.fin.tv += tv; c.fin.wages += w;
      c.squad.forEach(function (id) {
        var p = S.players[id];
        p.fit = Math.min(100, (p.fit == null ? 100 : p.fit) + (100 - (p.fit == null ? 100 : p.fit)) * 0.7);       // a week's rest: most of the tiredness goes, but never all of it
        if (p.ban > 0) { p.ban--; if (p.ban === 0 && c.id === S.user) news(p.n + ' has served his suspension.'); }
        if (p.inj > 0) { p.inj--; if (p.inj === 0 && c.id === S.user) news(p.n + ' is fit again.'); }
      });
      if (c.build) {
        c.build.weeks--;
        if (c.build.weeks <= 0) {
          c.stadium += c.build.seats;
          if (c.id === S.user) news('The new stand is open! The stadium now holds ' + c.stadium.toLocaleString('en-GB') + '.');
          c.build = null;
        }
      }
    });
    aiFreeAgents(); aiPreContracts();
    if (windowOpen()) { aiTransfers(); offersForUser(); }
    if (S.week === WINDOWS[0][1] || S.week === WINDOWS[1][1]) {
      S.offers = [];
      news('The transfer window has closed.');
    }
    if (S.week + 1 === WINDOWS[1][0]) { news('The January transfer window is now open.'); windowBudget('January'); contractReminder(); midSeasonGrowth(); }
    boardWeekly();
    if (S.user != null) academyWeekly();
    if (INTL_WEEKS.indexOf(S.week) >= 0) internationals();
    S.pre = null;
    S.week++;
    return { league: results, cups: cupResults };
  }
  function seasonOver() { return S.week > WEEKS + PO_WEEKS; }

  // ---------- cups ----------
  var CUPS = {
    // FA Cup like the real one: League One and Two clubs from November, Premier League and Championship join in the third round in early January
    FA: { name: 'FA CUP', country: 'ENGLAND', weeks: [14, 18, 22, 26, 31, 35, 40, 46], win: 100000,
      labels: ['FIRST ROUND', 'SECOND ROUND', 'THIRD ROUND', 'FOURTH ROUND', 'FIFTH ROUND', 'QUARTER-FINAL', 'SEMI-FINAL', 'FINAL'] },
    LC: { name: 'LEAGUE CUP', country: 'ENGLAND', weeks: [3, 6, 10, 15, 19, 23, 28], win: 50000 },
    UCL: { name: 'CHAMPIONS LEAGUE', short: 'CHAMPIONS LG', euro: true, md: [6, 8, 11, 13, 16, 18, 24, 25], ko: [[28, 29], [31, 32], [35, 36], [38, 39]], final: 47, money: 1 },
    UEL: { name: 'EUROPA LEAGUE', short: 'EUROPA LG', euro: true, md: [6, 8, 11, 13, 16, 18, 24, 25], ko: [[28, 29], [31, 32], [35, 36], [38, 39]], final: 47, money: 0.35 },
    UECL: { name: 'CONFERENCE LEAGUE', short: 'CONFERENCE LG', euro: true, md: [11, 12, 14, 17, 19, 20], ko: [[28, 29], [31, 32], [35, 36], [38, 39]], final: 47, money: 0.15 },
    EC: { name: 'EUROPEAN CUP', weeks: [12, 22, 32, 43], win: 3000000, euro: true, legacy: true },
    UC: { name: 'UEFA CUP', weeks: [12, 22, 32, 43], win: 1500000, euro: true, legacy: true },
    CW: { name: "CUP WINNERS' CUP", weeks: [22, 32, 43], win: 1000000, euro: true, legacy: true },
    PO2: { name: 'CHAMPIONSHIP PLAY-OFFS', short: 'CHAMP PLAY-OFFS', country: 'ENGLAND', weeks: [47, 48, 49], win: 2000000, po: 'ENG2' },
    PO3: { name: 'LEAGUE ONE PLAY-OFFS', short: 'L1 PLAY-OFFS', country: 'ENGLAND', weeks: [47, 48, 49], win: 500000, po: 'ENG3' },
    PO4: { name: 'LEAGUE TWO PLAY-OFFS', short: 'L2 PLAY-OFFS', country: 'ENGLAND', weeks: [47, 48, 49], win: 200000, po: 'ENG4' },
    // the other countries' cups: top two divisions, the biggest clubs get byes into the later rounds
    CDR: { name: 'COPA DEL REY', country: 'SPAIN', lg: ['ESP1', 'ESP2'], weeks: [5, 10, 16, 21, 27, 33, 39, 44], win: 100000 },
    CI: { name: 'COPPA ITALIA', country: 'ITALY', lg: ['ITA1', 'ITA2'], weeks: [5, 10, 16, 21, 27, 33, 39, 44], win: 100000 },
    DFB: { name: 'DFB-POKAL', country: 'GERMANY', lg: ['GER1', 'GER2'], weeks: [5, 10, 16, 21, 27, 33, 39, 44], win: 100000 },
    CDF: { name: 'COUPE DE FRANCE', short: 'COUPE DE FR', country: 'FRANCE', lg: ['FRA1', 'FRA2'], weeks: [5, 10, 16, 21, 27, 33, 39, 44], win: 80000 },
    KNVB: { name: 'KNVB CUP', country: 'NETHERLANDS', lg: ['NED1', 'NED2'], weeks: [5, 10, 16, 21, 27, 33, 39, 44], win: 50000 },
    TP: { name: 'TAÇA DE PORTUGAL', short: 'TAÇA DE PT', country: 'PORTUGAL', lg: ['POR1', 'POR2'], weeks: [5, 10, 16, 21, 27, 33, 39, 44], win: 60000 },
    POES: { name: 'LA LIGA 2 PLAY-OFFS', short: 'LIGA 2 PLAY-OFFS', country: 'SPAIN', weeks: [47, 48, 49], win: 1000000, po: 'ESP2' },
    POIT: { name: 'SERIE B PLAY-OFFS', short: 'SERIE B PLAY-OFFS', country: 'ITALY', weeks: [47, 48, 49], win: 1000000, po: 'ITA2' },
    PODE: { name: '2. BUNDESLIGA PLAY-OFFS', short: '2.BL PLAY-OFFS', country: 'GERMANY', weeks: [47, 48, 49], win: 1000000, po: 'GER2' },
    POFR: { name: 'LIGUE 2 PLAY-OFFS', short: 'LIGUE 2 PLAY-OFFS', country: 'FRANCE', weeks: [47, 48, 49], win: 800000, po: 'FRA2' },
    PONL: { name: 'EERSTE DIVISIE PLAY-OFFS', short: 'EERSTE PLAY-OFFS', country: 'NETHERLANDS', weeks: [47, 48, 49], win: 300000, po: 'NED2' }
  };

  var CUP_OF = { ENG1: 'FA', ESP1: 'CDR', ITA1: 'CI', GER1: 'DFB', FRA1: 'CDF', NED1: 'KNVB', POR1: 'TP' };
  // English promotion: automatic places, then the play-off places (semi-finals over two legs, final at Wembley)
  var PROMO = { ENG2: { auto: 2, po: [3, 6] }, ENG3: { auto: 2, po: [3, 6] }, ENG4: { auto: 3, po: [4, 7] },
    ESP2: { auto: 2, po: [3, 6] }, ITA2: { auto: 2, po: [3, 6] }, GER2: { auto: 2, po: [3, 6] }, FRA2: { auto: 2, po: [3, 6] }, NED2: { auto: 2, po: [3, 6] },
    POR2: { auto: 2, po: [0, 0] } };   // Portugal: two go up automatically, no play-offs (po [0,0] = none)
  var PO_WEEKS = 3;
  function startPlayoffs() {
    Object.keys(CUPS).forEach(function (k) {
      if (!CUPS[k].po) return;
      if (!S.leagues[CUPS[k].po]) return;
      var t = promoTable(CUPS[k].po), pr = PROMO[CUPS[k].po];
      var q = t.slice(pr.po[0] - 1, pr.po[1]);          // e.g. 3rd, 4th, 5th, 6th
      // first legs at the lower-placed clubs: 6th v 3rd, 5th v 4th
      S.cups[k] = { rounds: [{ week: CUPS[k].weeks[0], label: 'SEMI-FINAL 1ST LEG', legs: 1,
        ties: [{ h: q[3], a: q[0], hg: null, ag: null, comp: k }, { h: q[2], a: q[1], hg: null, ag: null, comp: k }], byes: [] }], winner: null, entrants: q.slice(), po: true };
      if (q.indexOf(S.user) >= 0) {
        var mine = S.cups[k].rounds[0].ties.filter(function (x) { return x.h === S.user || x.a === S.user; })[0];
        news('YOU\'RE IN THE PLAY-OFFS! Semi-final against ' + S.clubs[mine.h === S.user ? mine.a : mine.h].name + ': first leg in week ' + CUPS[k].weeks[0] + ', second leg in week ' + CUPS[k].weeks[1] + '.');
      }
    });
  }
  // a play-off match: first legs just count; second legs settle the tie on aggregate (then extra time and penalties)
  function playoffResult(k, t, res) {
    var cup = S.cups[k], r = cup.rounds[cup.rounds.length - 1];
    t.hg = res.hg; t.ag = res.ag;
    if (r.legs === 2) {
      var first = t.first, aggH = res.hg + first.ag, aggA = res.ag + first.hg;    // home side of this leg was away in the first
      t.agg = [aggH, aggA];
      if (aggH === aggA && res.pen) { t.pen = res.pen; t.pens = res.pens; }
      else if (aggH === aggA) {
        var sh = strength(S.clubs[t.h]), sa = strength(S.clubs[t.a]);
        t.pen = Math.random() < clamp(0.5 + (sh - sa) / 60, 0.3, 0.7) ? 'h' : 'a';
        var a = irand(3, 5), b = Math.max(0, a - irand(1, 2));
        t.pens = t.pen === 'h' ? [a, b] : [b, a];
      }
      t.win = aggH > aggA || t.pen === 'h' ? t.h : t.a;
    } else if (r.label === 'FINAL') finishTie(t, res);
  }
  function advancePlayoffs(k) {
    var cup = S.cups[k], r = cup.rounds[cup.rounds.length - 1], w = CUPS[k].weeks;
    if (r.legs === 1) {
      cup.rounds.push({ week: w[1], label: 'SEMI-FINAL 2ND LEG', legs: 2, byes: [],
        ties: r.ties.map(function (x) { return { h: x.a, a: x.h, hg: null, ag: null, comp: k, first: { hg: x.hg, ag: x.ag } }; }) });
    } else if (r.legs === 2) {
      var fin = r.ties.map(function (x) { return x.win; });
      cup.rounds.push({ week: w[2], label: 'FINAL', byes: [], ties: [{ h: fin[0], a: fin[1], hg: null, ag: null, comp: k, neutral: true }] });
      if (fin.indexOf(S.user) >= 0) news('Into the ' + CUPS[k].name + ' FINAL' + (CUPS[k].country === 'ENGLAND' ? ' at Wembley' : '') + ' against ' + S.clubs[fin[0] === S.user ? fin[1] : fin[0]].name + '!');
    } else {
      cup.winner = r.ties[0].win;
      var wc = S.clubs[cup.winner];
      wc.cash += CUPS[k].win; wc.fin.prize += CUPS[k].win;
      news(wc.name + ' win the ' + CUPS[k].name + ' and are promoted!');
      if (wc.id === S.user) { S.trophies.push({ season: S.season, comp: CUPS[k].name, club: wc.name }); S.board.conf = Math.min(100, S.board.conf + 15); }
    }
  }
  function roundLabel(r) { return r.label || roundName(r.ties.length); }
  function roundName(ties) { return ties === 1 ? 'FINAL' : ties === 2 ? 'SEMI-FINAL' : ties === 4 ? 'QUARTER-FINAL' : 'LAST ' + ties * 2; }
  function seed(ids) { return ids.slice().sort(function (a, b) { return S.clubs[b].str - S.clubs[a].str; }); }
  function drawRound(k, alive, week) {
    var n = alive.length, p2 = 1; while (p2 * 2 <= n) p2 *= 2;
    var s = seed(alive), playing, byes;
    if (CUPS[k].labels && n % 2 === 0) p2 = n;          // FA Cup: everyone in the round plays
    if (n > p2) { var nPlay = 2 * (n - p2); byes = s.slice(0, n - nPlay); playing = s.slice(n - nPlay); }
    else { byes = []; playing = s; }
    shuffle(playing);
    var ties = [];
    for (var i = 0; i < playing.length; i += 2) ties.push({ h: playing[i], a: playing[i + 1], hg: null, ag: null, comp: k });
    var lab = CUPS[k].labels ? CUPS[k].labels[S.cups[k].rounds.length] : byes.length ? (S.cups[k].rounds.length ? 'NEXT ROUND' : 'FIRST ROUND') : null;
    S.cups[k].rounds.push({ week: week, ties: ties, byes: byes, label: lab || undefined });
  }
  function startCup(k, clubs) {
    S.cups[k] = { rounds: [], winner: null, entrants: clubs.slice() };
    if (k === 'FA') {
      // round 1: the 16 weakest League Two sides; round 2: the rest of League One and Two; round 3: the top two divisions
      var low = seed(S.leagues.ENG4.clubs).reverse(), r1 = low.slice(0, 16);
      S.cups[k].waiting = { 1: low.slice(16).concat(S.leagues.ENG3.clubs), 2: S.leagues.ENG1.clubs.concat(S.leagues.ENG2.clubs) };
      drawRound(k, r1, CUPS[k].weeks[0]);
      return;
    }
    if (clubs.length >= 2) drawRound(k, clubs, CUPS[k].weeks[0]);
  }
  function advanceCup(k) {
    var cup = S.cups[k], r = cup.rounds[cup.rounds.length - 1];
    var alive = r.ties.map(function (t) { return t.win; }).concat(r.byes);
    if (alive.length === 1 && !(cup.waiting && cup.waiting[cup.rounds.length])) {
      cup.winner = alive[0];
      var w = S.clubs[alive[0]];
      news(w.name + ' win the ' + CUPS[k].name + '!');
      w.cash += CUPS[k].win * 2; w.fin.prize += CUPS[k].win * 2;
      if (w.id === S.user) { S.trophies.push({ season: S.season, comp: CUPS[k].name, club: w.name }); S.board.conf = Math.min(100, S.board.conf + 15); w.fans = Math.round(w.fans * 1.05); }
      return;
    }
    var next = CUPS[k].weeks[cup.rounds.length];
    if (cup.waiting && cup.waiting[cup.rounds.length]) alive = alive.concat(cup.waiting[cup.rounds.length]);    // the bigger clubs join in
    drawRound(k, alive, next);
    var mine = cup.rounds[cup.rounds.length - 1].ties.filter(function (t) { return t.h === S.user || t.a === S.user; })[0];
    if (mine) news(CUPS[k].name + ' ' + roundLabel(cup.rounds[cup.rounds.length - 1]) + ' draw: ' + S.clubs[mine.h].name + ' v ' + S.clubs[mine.a].name + ' (week ' + next + ').');
  }
  function cupPrize(k, t) {
    var c = S.clubs[t.win], amt = CUPS[k].win * (S.cups[k].rounds.length);
    c.cash += amt; c.fin.prize += amt;
  }
  // Who plays where this season (first season: by club strength)
  function setupCups() {
    S.cups = {};
    var eng = ['ENG1', 'ENG2', 'ENG3', 'ENG4'].reduce(function (a, id) { return a.concat(S.leagues[id].clubs); }, []);
    startCup('FA', eng); startCup('LC', eng);
    Object.keys(CUPS).forEach(function (k) {
      if (!CUPS[k].lg || !S.leagues[CUPS[k].lg[0]]) return;
      startCup(k, CUPS[k].lg.reduce(function (a, id) { return a.concat(S.leagues[id].clubs); }, []).filter(function (c) { return !S.clubs[c].res; }));
    });
    setupEuro();
  }

  // ================= UEFA competitions: Champions League, Europa League, Conference League =================
  // Current format: 36-team league phase (8 games in the CL and EL, 6 in the Conference League, against
  // different opponents drawn from pots), then 1st-8th go to the round of 16, 9th-24th play two-legged
  // knockout play-offs and 25th-36th are out. Two-legged ties to the semi-finals, one-off final.
  var EURO_KEYS = ['UCL', 'UEL', 'UECL'];
  // European clubs from outside our five leagues: [name, country, strength, names]
  var FOREIGN = [
    ['Galatasaray', 'TURKEY', 78, 'tr'], ['Fenerbahce', 'TURKEY', 77, 'tr'], ['Besiktas', 'TURKEY', 74, 'tr'], ['Trabzonspor', 'TURKEY', 70, 'tr'],
    ['Club Brugge', 'BELGIUM', 75, 'nl'], ['Union SG', 'BELGIUM', 72, 'nl'], ['Anderlecht', 'BELGIUM', 71, 'nl'], ['Gent', 'BELGIUM', 68, 'nl'], ['Sint-Truidense', 'BELGIUM', 64, 'nl'],
    ['Olympiacos', 'GREECE', 74, 'gr'], ['AEK Athens', 'GREECE', 71, 'gr'], ['Panathinaikos', 'GREECE', 69, 'gr'], ['OFI Crete', 'GREECE', 62, 'gr'],
    ['Shakhtar Donetsk', 'UKRAINE', 73, 'sl'], ['Dynamo Kyiv', 'UKRAINE', 68, 'sl'],
    ['Bodo/Glimt', 'NORWAY', 73, 'nd'], ['Viking', 'NORWAY', 66, 'nd'], ['Brann', 'NORWAY', 64, 'nd'], ['Lillestrom', 'NORWAY', 61, 'nd'],
    ['Celtic', 'SCOTLAND', 72, 'en'], ['Rangers', 'SCOTLAND', 70, 'en'], ['Hearts', 'SCOTLAND', 65, 'en'],
    ['Salzburg', 'AUSTRIA', 72, 'de'], ['Sturm Graz', 'AUSTRIA', 69, 'de'], ['LASK', 'AUSTRIA', 68, 'de'],
    ['Slavia Praha', 'CZECHIA', 71, 'sl'], ['Sparta Praha', 'CZECHIA', 71, 'sl'], ['Viktoria Plzen', 'CZECHIA', 69, 'sl'], ['Jablonec', 'CZECHIA', 62, 'sl'],
    ['Copenhagen', 'DENMARK', 70, 'nd'], ['Midtjylland', 'DENMARK', 70, 'nd'], ['Aarhus', 'DENMARK', 65, 'nd'], ['Nordsjaelland', 'DENMARK', 64, 'nd'],
    ['Crvena Zvezda', 'SERBIA', 70, 'sl'], ['Dinamo Zagreb', 'CROATIA', 70, 'sl'], ['Hajduk Split', 'CROATIA', 66, 'sl'],
    ['Basel', 'SWITZERLAND', 67, 'de'], ['Young Boys', 'SWITZERLAND', 67, 'de'], ['Lugano', 'SWITZERLAND', 64, 'de'], ['Thun', 'SWITZERLAND', 60, 'de'],
    ['Ferencvaros', 'HUNGARY', 68, 'sl'], ['Slovan Bratislava', 'SLOVAKIA', 65, 'sl'], ['Qarabag', 'AZERBAIJAN', 66, 'sl'], ['Sabah', 'AZERBAIJAN', 63, 'sl'],
    ['Lech Poznan', 'POLAND', 66, 'sl'], ['Legia Warszawa', 'POLAND', 66, 'sl'], ['Jagiellonia', 'POLAND', 65, 'sl'],
    ['Ludogorets', 'BULGARIA', 65, 'sl'], ['Levski Sofia', 'BULGARIA', 63, 'sl'], ['CSKA Sofia', 'BULGARIA', 62, 'sl'],
    ['Malmo', 'SWEDEN', 65, 'nd'], ['Mjallby', 'SWEDEN', 60, 'nd'], ['KuPS Kuopio', 'FINLAND', 57, 'nd'],
    ['Maccabi Tel Aviv', 'ISRAEL', 64, 'xx'], ['Hapoel Beer-Sheva', 'ISRAEL', 63, 'xx'], ['Omonia', 'CYPRUS', 64, 'gr'], ['Pafos', 'CYPRUS', 64, 'gr'],
    ['Celje', 'SLOVENIA', 63, 'sl'], ['Universitatea Craiova', 'ROMANIA', 63, 'sl'], ['Ararat-Armenia', 'ARMENIA', 60, 'sl'], ['Kairat Almaty', 'KAZAKHSTAN', 59, 'sl'],
    ['Borac Banja Luka', 'BOSNIA', 56, 'sl'], ['Egnatia', 'ALBANIA', 56, 'sl'], ['Iberia 1999', 'GEORGIA', 55, 'sl'], ['RFS Riga', 'LATVIA', 56, 'sl'],
    ['Kauno Zalgiris', 'LITHUANIA', 55, 'sl'], ['Inter Club d\'Escaldes', 'ANDORRA', 50, 'es'], ['Lincoln Red Imps', 'GIBRALTAR', 48, 'en']
  ];
  // the real 2026/27 line-ups (big-five clubs by our names; the rest from FOREIGN)
  var EURO_2026 = {
    UCL: 'LASK,Sabah,Club Brugge,Slavia Praha,Arsenal,Aston Villa,Liverpool,Manchester City,Manchester United,Lens,Lille,Paris Saint-Germain,Bayern Munich,Borussia Dortmund,RB Leipzig,Stuttgart,AEK Athens,Como,Inter,Napoli,Roma,Feyenoord,PSV,Bodo/Glimt,Viking,Porto,Sporting CP,Slovan Bratislava,Atlético Madrid,Barcelona,Real Betis,Real Madrid,Villarreal,Fenerbahce,Galatasaray,Shakhtar Donetsk',
    UEL: 'Ararat-Armenia,Salzburg,Sturm Graz,Anderlecht,Union SG,Levski Sofia,Dinamo Zagreb,Omonia,Sparta Praha,Viktoria Plzen,Bournemouth,Crystal Palace,Sunderland,Lyon,Marseille,Rennes,Hoffenheim,Bayer Leverkusen,OFI Crete,Olympiacos,Ferencvaros,Hapoel Beer-Sheva,Milan,Juventus,AZ Alkmaar,N.E.C.,Lillestrom,Jagiellonia,Lech Poznan,Benfica,Torreense,Celtic,Celje,Real Sociedad,Celta Vigo,Besiktas',
    UECL: 'Egnatia,Inter Club d\'Escaldes,Gent,Sint-Truidense,Borac Banja Luka,CSKA Sofia,Hajduk Split,Pafos,Jablonec,Aarhus,Copenhagen,Midtjylland,Nordsjaelland,Brighton,KuPS Kuopio,Monaco,Iberia 1999,Freiburg,Lincoln Red Imps,Panathinaikos,Atalanta,Kairat Almaty,RFS Riga,Kauno Zalgiris,Ajax,Twente,Brann,Braga,Universitatea Craiova,Hearts,Crvena Zvezda,Getafe,Mjallby,Lugano,Thun,Trabzonspor'
  };
  function makeForeignClubs() {
    if (S.foreignMade) return;
    FOREIGN.forEach(function (f) {
      var club = { id: S.clubs.length, name: f[0], str: f[2], league: 'EUR', country: f[1], nat: f[3], squad: [], xi: null, formation: pick(['4-4-2', '4-3-3', '4-2-3-1', '4-5-1']),
        cash: 0, budget: 0, stadium: Math.round((12000 + Math.pow(Math.max(0, f[2] - 45), 2) * 30) / 100) * 100, stadLevel: 0, lastGate: 0, facil: 0, build: null,
        fin: { gate: 0, tv: 0, wages: 0, prize: 0, transfers: 0, other: 0 } };
      club.fans = Math.round(club.stadium * 1.05);
      S.clubs.push(club);
      var shape = [['G', 2, 0], ['D', 6, 0], ['M', 6, 0], ['F', 4, 0], ['G', 1, -5], ['D', 2, -6], ['M', 2, -6], ['F', 1, -6]];
      shape.forEach(function (x) { for (var i = 0; i < x[1]; i++) makePlayer(club, x[0], club.str + x[2], f[3], false); });
      assignRoles(club);
    });
    S.foreignMade = true;
  }
  function clubByName(n) { return S.clubs.filter(function (c) { return c.name === n; })[0]; }
  function euroMoney(k, what) {
    var m = CUPS[k].money, base = { entry: 6e6, win: 1.2e6, draw: 0.4e6, r16: 3e6, qf: 4e6, sf: 6e6, winner: 10e6 }[what];
    return roundMoney(base * m);
  }
  function payEuro(k, cid, what) { var c = S.clubs[cid], amt = euroMoney(k, what); c.cash += amt; c.fin.prize += amt; }
  // Who plays in Europe: first season = the real 2026/27 line-ups; after that from league positions
  function euroEntrants() {
    makeForeignClubs();
    var out = { UCL: [], UEL: [], UECL: [] }, used = {};
    if (S.season === 2026) {
      EURO_KEYS.forEach(function (k) { EURO_2026[k].split(',').forEach(function (n) { var c = clubByName(n); if (c && !used[c.id]) { out[k].push(c.id); used[c.id] = 1; } }); });
    } else {
      var lt = S.lastTables || {}, order = function (id) { return (lt[id] || seed(S.leagues[id].clubs)).slice(); };
      var add = function (k, c) { if (c != null && !used[c] && out[k].length < 36) { out[k].push(c); used[c] = 1; } };
      // holders
      var h = S.euroWinners || {};
      add('UCL', h.UCL); add('UCL', h.UEL); add('UEL', h.UECL);
      var cl = { ENG1: 4, ESP1: 4, ITA1: 4, GER1: 4, FRA1: 3, NED1: 2, POR1: 2 };
      var cw = S.lastCupWinners || { ENG1: S.lastCupWinner };
      Object.keys(cl).forEach(function (id) { var o = order(id), n = 0; o.forEach(function (c) { if (n < cl[id] && !used[c]) { add('UCL', c); n++; } }); });
      Object.keys(cl).forEach(function (id) {
        var o = order(id).filter(function (c) { return !used[c]; });
        if (cw[id] != null && !used[cw[id]]) add('UEL', cw[id]);          // the domestic cup winners
        while (out.UEL.filter(function (c) { return S.clubs[c].league === id; }).length < 2 && o.length) add('UEL', o.shift());
        o = o.filter(function (c) { return !used[c]; }); add('UECL', o[0]);
      });
      // the rest of Europe: by strength, with a bit of luck (domestic seasons we don't play)
      var rest = S.clubs.filter(function (c) { return c.league === 'EUR'; }).map(function (c) { return { id: c.id, v: c.str + rand(-4, 4) }; })
        .sort(function (a, b) { return b.v - a.v; }).map(function (x) { return x.id; });
      EURO_KEYS.forEach(function (k) { while (out[k].length < 36 && rest.length) { var c = rest.shift(); if (!used[c]) add(k, c); } });
      // top up from our leagues if Europe ran short
      var spare = seed(['ENG1', 'ESP1', 'ITA1', 'GER1', 'FRA1', 'NED1', 'POR1'].filter(function (id) { return S.leagues[id]; }).reduce(function (a, id) { return a.concat(S.leagues[id].clubs); }, []).filter(function (c) { return !used[c]; }));
      EURO_KEYS.forEach(function (k) { while (out[k].length < 36 && spare.length) add(k, spare.shift()); });
    }
    return out;
  }
  // League-phase draw: teams split into pots by strength; each team meets a set number from every pot
  function euroDraw(k, teams) {
    var ids = seed(teams), lp = CUPS[k].md.length, games = [];
    if (lp === 8) {
      var pots = [0, 1, 2, 3].map(function (p) { return shuffle(ids.slice(p * 9, p * 9 + 9)); });
      for (var a = 0; a < 4; a++) for (var b = a; b < 4; b++) {
        var A = pots[a], B = pots[b];
        if (a === b) { for (var i = 0; i < 9; i++) games.push([A[i], A[(i + 1) % 9]]); }           // a ring: one home, one away within the pot
        else {
          var k1 = irand(0, 8), k2 = irand(0, 8); while ((k1 + k2) % 9 === 0) k2 = irand(0, 8);
          for (var j = 0; j < 9; j++) { games.push([A[j], B[(j + k1) % 9]]); games.push([B[j], A[(j + k2) % 9]]); }
        }
      }
    } else {
      // Conference League: six pots of six, one opponent from each, three at home
      var P = [0, 1, 2, 3, 4, 5].map(function (p) { return shuffle(ids.slice(p * 6, p * 6 + 6)); });
      for (var x = 0; x < 6; x++) for (var y = x; y < 6; y++) {
        if (x === y) { for (var q = 0; q < 6; q += 2) games.push(Math.random() < 0.5 ? [P[x][q], P[x][q + 1]] : [P[x][q + 1], P[x][q]]); }
        else { var sh = irand(0, 5); for (var z = 0; z < 6; z++) games.push((z + x + y) % 2 ? [P[x][z], P[y][(z + sh) % 6]] : [P[y][(z + sh) % 6], P[x][z]]); }
      }
    }
    // spread the games over the matchdays so nobody plays twice on one matchday:
    // greedy, then repair clashes by moving games (and swapping chains of games) between matchdays
    var D = CUPS[k].md.length, best = null, bestBad = 1e9;
    for (var attempt = 0; attempt < 60 && bestBad > 0; attempt++) {
      var md = games.map(function () { return -1; }), busy = []; for (var d = 0; d < D; d++) busy.push({});
      var order = shuffle(games.map(function (g, i) { return i; }));
      order.forEach(function (i) {
        var g = games[i], free = [];
        for (var d = 0; d < D; d++) if (busy[d][g[0]] == null && busy[d][g[1]] == null) free.push(d);
        var dd = free.length ? free[Math.floor(Math.random() * free.length)] : -1;
        if (dd >= 0) { md[i] = dd; busy[dd][g[0]] = i; busy[dd][g[1]] = i; }
      });
      // repair: put each unplaced game on a matchday where it clashes with one game, and re-place that one
      for (var it = 0; it < 4000; it++) {
        var un = md.indexOf(-1); if (un < 0) break;
        var g = games[un], cand = [];
        for (var d2 = 0; d2 < D; d2++) { var c1 = busy[d2][g[0]], c2 = busy[d2][g[1]]; if (c1 == null || c2 == null || c1 === c2) cand.push(d2); }
        var dd2 = cand.length ? cand[Math.floor(Math.random() * cand.length)] : Math.floor(Math.random() * D);
        [busy[dd2][g[0]], busy[dd2][g[1]]].forEach(function (j) { if (j != null) { var gj = games[j]; delete busy[dd2][gj[0]]; delete busy[dd2][gj[1]]; md[j] = -1; } });
        md[un] = dd2; busy[dd2][g[0]] = un; busy[dd2][g[1]] = un;
      }
      var bad = md.filter(function (x) { return x < 0; }).length;
      if (bad < bestBad) { bestBad = bad; best = md.slice(); }
    }
    var mds = []; for (var d3 = 0; d3 < D; d3++) mds.push([]);
    games.forEach(function (g, i) { var d = best[i] >= 0 ? best[i] : Math.floor(Math.random() * D); mds[d].push(g); });
    return mds.map(function (m) { return m.map(function (g) { return { h: g[0], a: g[1], hg: null, ag: null, comp: k }; }); });
  }
  function startEuro(k, teams) {
    var t = {}; teams.forEach(function (c) { t[c] = { p: 0, w: 0, d: 0, l: 0, gf: 0, ga: 0, pts: 0, form: '' }; payEuro(k, c, 'entry'); });
    var sched = euroDraw(k, teams);
    S.cups[k] = { euro2: true, rounds: [{ week: CUPS[k].md[0], label: 'LEAGUE PHASE · MATCHDAY 1', lp: 1, ties: sched[0], byes: [] }], sched: sched, table: t, entrants: teams.slice(), winner: null };
    if (teams.indexOf(S.user) >= 0) news('You are in the ' + CUPS[k].name + ' league phase this season: ' + sched.length + ' games against ' + sched.length + ' different opponents. Top 8 go straight to the last 16, 9th-24th go into the play-offs.');
  }
  function euroTable(k) { var cup = S.cups[k]; return sortedTable({ clubs: cup.entrants, table: cup.table }); }
  // one finished game in a European competition
  function euroResult(k, t, res) {
    var cup = S.cups[k], r = cup.rounds[cup.rounds.length - 1];
    if (r.lp) {
      t.hg = res.hg; t.ag = res.ag;
      var th = cup.table[t.h], ta = cup.table[t.a];
      th.p++; ta.p++; th.gf += res.hg; th.ga += res.ag; ta.gf += res.ag; ta.ga += res.hg;
      if (res.hg > res.ag) { th.w++; th.pts += 3; ta.l++; th.form = (th.form + 'W').slice(-5); ta.form = (ta.form + 'L').slice(-5); payEuro(k, t.h, 'win'); }
      else if (res.hg < res.ag) { ta.w++; ta.pts += 3; th.l++; th.form = (th.form + 'L').slice(-5); ta.form = (ta.form + 'W').slice(-5); payEuro(k, t.a, 'win'); }
      else { th.d++; ta.d++; th.pts++; ta.pts++; th.form = (th.form + 'D').slice(-5); ta.form = (ta.form + 'D').slice(-5); payEuro(k, t.h, 'draw'); payEuro(k, t.a, 'draw'); }
    } else if (r.legs === 2) {
      t.hg = res.hg; t.ag = res.ag;
      var aggH = res.hg + t.first.ag, aggA = res.ag + t.first.hg;
      t.agg = [aggH, aggA];
      if (aggH === aggA && res.pen) { t.pen = res.pen; t.pens = res.pens; }
      else if (aggH === aggA) {
        var sh = strength(S.clubs[t.h]), sa = strength(S.clubs[t.a]);
        t.pen = Math.random() < clamp(0.5 + (sh - sa) / 60, 0.3, 0.7) ? 'h' : 'a';
        var x = irand(3, 5), y = Math.max(0, x - irand(1, 2)); t.pens = t.pen === 'h' ? [x, y] : [y, x];
      }
      t.win = aggH > aggA || t.pen === 'h' ? t.h : t.a;
    } else if (r.legs === 1) { t.hg = res.hg; t.ag = res.ag; }
    else finishTie(t, res);
  }
  function leg1(k, week, label, pairs) {   // pairs: [home in 1st leg, away in 1st leg]
    S.cups[k].rounds.push({ week: week, label: label + ' 1ST LEG', legs: 1, byes: [], ties: pairs.map(function (p) { return { h: p[0], a: p[1], hg: null, ag: null, comp: k }; }) });
  }
  function advanceEuro(k) {
    var cup = S.cups[k], r = cup.rounds[cup.rounds.length - 1], C = CUPS[k], me = S.user;
    if (r.lp) {
      if (r.lp < cup.sched.length) {
        cup.rounds.push({ week: C.md[r.lp], label: 'LEAGUE PHASE · MATCHDAY ' + (r.lp + 1), lp: r.lp + 1, ties: cup.sched[r.lp], byes: [] });
        return;
      }
      // league phase over
      var tb = euroTable(k); cup.final = tb.slice();
      var pos = tb.indexOf(me);
      if (pos >= 0) news(C.name + ': you finished ' + (pos + 1) + (pos === 0 ? 'ST' : pos === 1 ? 'ND' : pos === 2 ? 'RD' : 'TH') + ' in the league phase - ' + (pos < 8 ? 'straight into the round of 16!' : pos < 24 ? 'into the knockout play-offs.' : 'knocked out.'));
      cup.seeds = tb.slice(0, 8);
      // 9th v 24th ... 16th v 17th, the higher-placed side at home in the second leg
      leg1(k, C.ko[0][0], 'KNOCKOUT PLAY-OFF', [1, 2, 3, 4, 5, 6, 7, 8].map(function (j) { return [tb[25 - j - 1], tb[8 + j - 1]]; }));
      return;
    }
    if (r.legs === 1) {
      cup.rounds.push({ week: weekAfter(k, r.week), label: r.label.replace('1ST', '2ND'), legs: 2, byes: [],
        ties: r.ties.map(function (x) { return { h: x.a, a: x.h, hg: null, ag: null, comp: k, first: { hg: x.hg, ag: x.ag } }; }) });
      return;
    }
    var wins = r.ties.map(function (x) { return x.win; });
    if (r.label.indexOf('PLAY-OFF') >= 0) {
      // round of 16: 1st plays the winner of 16th v 17th, 2nd the winner of 15th v 18th ... (top 8 at home second)
      var bracket = [1, 8, 4, 5, 2, 7, 3, 6];
      leg1(k, C.ko[1][0], 'ROUND OF 16', bracket.map(function (s) { return [wins[8 - s], cup.seeds[s - 1]]; }));
      wins.forEach(function (w) { payEuro(k, w, 'r16'); }); cup.seeds.forEach(function (w) { payEuro(k, w, 'r16'); });
    } else if (r.label.indexOf('ROUND OF 16') >= 0) {
      leg1(k, C.ko[2][0], 'QUARTER-FINAL', [0, 2, 4, 6].map(function (i) { return Math.random() < 0.5 ? [wins[i], wins[i + 1]] : [wins[i + 1], wins[i]]; }));
      wins.forEach(function (w) { payEuro(k, w, 'qf'); });
    } else if (r.label.indexOf('QUARTER') >= 0) {
      leg1(k, C.ko[3][0], 'SEMI-FINAL', [0, 2].map(function (i) { return Math.random() < 0.5 ? [wins[i], wins[i + 1]] : [wins[i + 1], wins[i]]; }));
      wins.forEach(function (w) { payEuro(k, w, 'sf'); });
    } else if (r.label.indexOf('SEMI') >= 0) {
      cup.rounds.push({ week: C.final, label: 'FINAL', byes: [], ties: [{ h: wins[0], a: wins[1], hg: null, ag: null, comp: k, neutral: true }] });
      if (wins.indexOf(me) >= 0) news('YOU ARE IN THE ' + C.name + ' FINAL against ' + S.clubs[wins[0] === me ? wins[1] : wins[0]].name + ' (week ' + C.final + ')!');
    } else {
      cup.winner = wins[0];
      var w = S.clubs[wins[0]];
      payEuro(k, w.id, 'winner');
      S.euroWinners = S.euroWinners || {}; S.euroWinners[k] = w.id;
      news(w.name + ' win the ' + C.name + '!');
      if (w.id === me) { S.trophies.push({ season: S.season, comp: C.name, club: w.name }); S.board.conf = Math.min(100, S.board.conf + 25); w.fans = Math.round(w.fans * 1.1); }
      return;
    }
    var nr = cup.rounds[cup.rounds.length - 1], mine = nr.ties.filter(function (t) { return t.h === me || t.a === me; })[0];
    if (mine) news(C.name + ' ' + nr.label.replace(' 1ST LEG', '') + ': ' + S.clubs[mine.h].name + ' v ' + S.clubs[mine.a].name + ' (week ' + nr.week + ').');
  }
  function weekAfter(k, w) { var ko = CUPS[k].ko; for (var i = 0; i < ko.length; i++) if (ko[i][0] === w) return ko[i][1]; return w + 1; }
  function setupEuro() {
    var e = euroEntrants();
    EURO_KEYS.forEach(function (k) { startEuro(k, e[k]); });
  }
  // old saves: swap the old European cups for the new competitions, catching up any rounds already due
  function migrateEuro() {
    if (S.cups && S.cups.UCL) return;
    ['EC', 'UC', 'CW'].forEach(function (k) { if (S.cups) delete S.cups[k]; });
    var fitNow = {}; Object.keys(S.players).forEach(function (id) { fitNow[id] = S.players[id].fit; });
    setupEuro();
    EURO_KEYS.forEach(function (k) {
      var guard = 0;
      while (guard++ < 40) {
        var cup = S.cups[k], r = cup.rounds[cup.rounds.length - 1];
        if (cup.winner != null || r.week >= S.week) break;
        r.ties.forEach(function (t) { if (t.hg === null) { var res = simulate(t.h, t.a); euroResult(k, t, res); applyMatch(t, res); } });
        Object.keys(S.players).forEach(function (id) { S.players[id].fit = fitNow[id] != null ? fitNow[id] : 100; });
        advanceEuro(k);
      }
    });
    Object.keys(S.players).forEach(function (id) { if (fitNow[id] != null) S.players[id].fit = fitNow[id]; else S.players[id].fit = 100; });   // catching up mustn't tire anyone
    news('Europe now uses the real Champions League, Europa League and Conference League formats. Games already due this season have been played.');
  }

  // Older saves: add the Eredivisie, the second divisions and their cups. The Dutch clubs that were
  // only in Europe join their league; games already due this season are played straight away.
  function migrateLeagues() {
    var added = [], fitNow = {};
    Object.keys(S.players).forEach(function (id) { fitNow[id] = S.players[id].fit; });
    LEAGUE_DATA.forEach(function (ld) {
      if (S.leagues[ld.id]) { S.leagues[ld.id].short = ld.short; return; }
      var lg = newLeague(ld);
      ld.clubs.split(',').forEach(function (c) {
        var bits = c.split(':'), ex = S.clubs.filter(function (x) { return x.name === bits[0] && x.league === 'EUR'; })[0];
        if (ex) {
          ex.league = ld.id; delete ex.country;
          ex.cash = Math.max(ex.cash || 0, roundMoney(wageBill(ex) * 12)); ex.budget = Math.max(ex.budget || 0, roundMoney(2.5e6 * Math.pow(1.178, ex.str - 60) * 0.8));
          lg.clubs.push(ex.id);
        } else { var cl = makeClub(ld, bits[0], +bits[1]); assignRoles(cl); lg.clubs.push(cl.id); }
      });
      lg.rounds = roundRobin(lg.clubs);
      lg.clubs.forEach(function (c) { lg.table[c] = { p: 0, w: 0, d: 0, l: 0, gf: 0, ga: 0, pts: 0, form: '' }; });
      S.leagues[ld.id] = lg; added.push(lg);
    });
    if (!added.length) return;
    for (var w = 1; w < Math.min(S.week, WEEKS + 1); w++) added.forEach(function (lg) {
      var r = roundForWeek(lg, w);
      if (r >= 0) lg.rounds[r].forEach(function (f) { if (f.hg === null) applyLeague(f, simulate(f.h, f.a)); });
    });
    var ordered = {};
    LEAGUE_DATA.forEach(function (ld) { ordered[ld.id] = S.leagues[ld.id]; });
    Object.keys(S.leagues).forEach(function (id) { if (!ordered[id]) ordered[id] = S.leagues[id]; });
    S.leagues = ordered;
    Object.keys(CUPS).forEach(function (k) {
      if (!CUPS[k].lg || S.cups[k]) return;
      startCup(k, CUPS[k].lg.reduce(function (a, id) { return a.concat(S.leagues[id].clubs); }, []).filter(function (c) { return !S.clubs[c].res; }));
      var guard = 0;
      while (guard++ < 12) {
        var cup = S.cups[k], r = cup.rounds[cup.rounds.length - 1];
        if (!r || cup.winner != null || r.week >= S.week) break;
        r.ties.forEach(function (t) { if (t.hg === null) { var res = simulate(t.h, t.a); finishTie(t, res); applyMatch(t, res); cupPrize(k, t); } });
        advanceCup(k);
      }
    });
    Object.keys(S.players).forEach(function (id) { S.players[id].fit = fitNow[id] != null ? fitNow[id] : 100; });
    news('NEW: ' + added.map(function (l) { return l.name; }).join(', ') + ' added, with promotion and relegation and a domestic cup.');
  }

  // ---------- transfers ----------
  var WINDOWS = [[1, 4], [22, 25]];
  var MAX_SQUAD = 38;
  function windowOpen() { return WINDOWS.some(function (w) { return S.week >= w[0] && S.week <= w[1]; }); }
  function askingPrice(p, xiCache) {
    var c = S.clubs[p.c], xi = xiCache ? (xiCache[c.id] || (xiCache[c.id] = lineup(c))) : lineup(c);
    return roundMoney(Math.min(maxFee(), value(p) * (xi.indexOf(p.id) >= 0 ? 1.2 : 1.0) * (p.ct <= S.season ? 0.6 : 1)));
  }
  function weakestStarter(c, pos) {
    var xi = lineup(c), slots = slotList(c.formation), worst = null;
    xi.forEach(function (id, i) { if (slots[i] === pos && (worst === null || S.players[id].r < worst.r)) worst = S.players[id]; });
    return worst;
  }
  function movePlayer(p, to, fee) {
    var from = S.clubs[p.c];
    from.squad.splice(from.squad.indexOf(p.id), 1);
    if (from.xi) { var i = from.xi.indexOf(p.id); if (i >= 0) from.xi.splice(i, 1); if (from.xi.length !== 11) from.xi = null; }
    to.squad.push(p.id); p.c = to.id; p.ct = S.season + irand(2, 4); p.wm = 1; delete p.pre; delete p.prewm;
    from.cash += fee; from.budget += fee; from.fin.transfers += fee;
    to.cash -= fee; to.budget = Math.max(0, to.budget - fee); to.fin.transfers -= fee;
    S.transfers.unshift({ s: S.season, w: S.week, pid: p.id, n: p.n, from: from.id, to: to.id, fee: fee });
    S.transfers = S.transfers.slice(0, 80);
    if (from.squad.length < 18 && from.id !== S.user) makePlayer(from, p.p, from.str, natOf(from), true);
    if (to.squad.length > 30 && to.id !== S.user) {
      var worst = to.squad.map(function (id) { return S.players[id]; }).filter(function (q) { return q.id !== p.id; }).sort(function (a, b) { return a.r - b.r; })[0];
      to.squad.splice(to.squad.indexOf(worst.id), 1); delete S.players[worst.id];
    }
  }
  // ---------- who will sign for whom ----------
  // A player wants a club at least as big as he is (young talents aim higher) and won't drop down from a bigger club.
  // Short of that he wants extra wages; far short and he says no.
  function wageAsk(p, c) {
    var from = p.c >= 0 ? S.clubs[p.c] : null;
    var aim = Math.max(p.r - 7 + (p.a <= 23 ? Math.max(0, (p.pot - p.r)) * 0.3 : 0) - (p.a >= 31 ? 3 : 0), from ? from.str - 4 : 0);
    var gap = aim - c.str, greed = 0.9 + (p.id % 7) * 0.04;
    if (gap > 9) return { no: true, gap: gap };
    return { no: false, gap: gap, mult: Math.round(greed * (gap > 0 ? 1 + gap * 0.08 : 1) * 20) / 20 };
  }
  function isFree(p) { return p.c < 0; }
  function preEligible(p) { return p.c >= 0 && p.c !== S.user && p.ct <= S.season && S.week >= WINDOWS[1][0] && p.pre == null; }
  function signable(p) { return isFree(p) || preEligible(p) || (p.c >= 0 && p.c !== S.user && windowOpen() && p.pre == null && p.ct > S.season); }
  // other clubs that would also like him (they need him, can afford him, and are a fair fit for him)
  function rivalsFor(p, ask) {
    var out = [], wgt = {};
    S.clubs.forEach(function (c) {
      if (c.id === S.user || c.league === 'EUR' || c.id === p.c || c.squad.length >= 31) return;
      if (!isFree(p) && !preEligible(p) && c.budget < ask * 0.9) return;
      if (wageAsk(p, c).no) return;
      var ws = weakestStarter(c, p.p); if (!ws || ws.r >= p.r) return;
      out.push(c);
    });
    return out.sort(function (a, b) { return b.str - a.str; });
  }
  // Which of the interested clubs gets him: usually one at about his level, sometimes bigger or smaller,
  // and a club that has already pipped you this season is much less likely to do it again
  function pickRival(p, rivals) {
    if (!S.beat || S.beat.season !== S.season) S.beat = { season: S.season, n: {} };
    var nat = natOfP(p), w = rivals.map(function (c) {
      var d = (c.str - p.r - 4) / 5;
      return (1 / (1 + d * d)) * (natOf(c) === nat ? 1.5 : 1) / (1 + 3 * (S.beat.n[c.id] || 0));
    });
    var x = Math.random() * w.reduce(function (a, b) { return a + b; }, 0), i = 0;
    while (i < w.length - 1 && (x -= w[i]) > 0) i++;
    S.beat.n[rivals[i].id] = (S.beat.n[rivals[i].id] || 0) + 1;
    return rivals[i];
  }
  function pendingSignings() { return Object.keys(S.players).map(function (k) { return S.players[k]; }).filter(function (p) { return p.pre === S.user; }); }
  // How many players over the limit the squad would be once this summer's arrivals join
  function squadOver() {
    var me = userClub(), stay = me.squad.filter(function (id) { var p = S.players[id]; return p.ct > S.season; }).length;
    return Math.max(0, stay + pendingSignings().length - MAX_SQUAD);
  }
  // selling is allowed in a window, and at the end of the season to make room for arrivals
  function canSell() { return windowOpen() || (seasonOver() && squadOver() > 0); }
  // Can the user sign this player? Returns {ok, msg}. wm = wage offered as a multiple of his normal wage.
  // now = buy him for a fee today, even though his deal is nearly up (otherwise it's a pre-contract)
  function tryBuy(pid, fee, wm, now) {
    var p = S.players[pid], me = userClub(), free = isFree(p), pre = !free && !now && preEligible(p), from = free ? null : S.clubs[p.c];
    wm = wm || 1;
    if (!p) return { ok: false, msg: 'HE IS NOT AVAILABLE.' };
    if (!free && !pre && !windowOpen()) return { ok: false, msg: 'THE TRANSFER WINDOW IS SHUT.' };
    if (!free && p.pre != null) return { ok: false, msg: p.n + ' HAS ALREADY AGREED TO JOIN ' + S.clubs[p.pre].name + '.' };
    if (free || pre) fee = 0;
    if (fee > me.budget) return { ok: false, msg: 'YOU CAN\'T AFFORD THAT. BUDGET ' + money(me.budget) + '.' };
    // pre-contracts are allowed with a full squad: room has to be made before they arrive
    if (!pre && me.squad.length >= MAX_SQUAD) return { ok: false, msg: 'YOUR SQUAD IS FULL (' + MAX_SQUAD + '). SELL SOMEONE FIRST.' };
    S.refused = S.refused || {};
    if (from && S.refused[pid] === S.season * 100 + S.week) return { ok: false, msg: from.name + ' WON\'T TALK AGAIN THIS WEEK.' };
    // the player: is yours a big enough club, and is the wage right?
    var w = wageAsk(p, me);
    if (w.no) return { ok: false, msg: p.n + ' DOESN\'T THINK ' + me.name + ' ARE BIG ENOUGH FOR HIM.' };
    if (wm < w.mult - 0.001) return { ok: false, msg: p.n + ' WANTS AT LEAST ' + money(Math.round(baseWage(p) * w.mult / 50) * 50) + ' A WEEK. YOU OFFERED ' + money(Math.round(baseWage(p) * wm / 50) * 50) + '.' };
    // the selling club
    if (!free && !pre) {
      var ask = askingPrice(p);
      if (fee < ask && Math.random() > (fee >= ask * 0.85 ? 0.45 : 0.08)) { S.refused[pid] = S.season * 100 + S.week; return { ok: false, msg: from.name + ' TURN DOWN YOUR ' + money(fee) + ' BID.' }; }
    }
    // the competition: a bigger club that wants him too usually wins him
    var rivals = rivalsFor(p, fee || 0);
    if (rivals.length) {
      var d = rivals[0].str - me.str;   // how hard it is depends on the biggest club in for him
      var chance = (d > 2 ? 0.45 : d >= -2 ? 0.25 : 0.08) * Math.min(1.3, 0.7 + rivals.length * 0.1) * (p.r >= 70 ? 1.1 : 1);
      if (Math.random() < chance) {
        var R = pickRival(p, rivals);
        if (free) joinClub(p, R, 0);
        else if (pre) { p.pre = R.id; p.prewm = 1; }
        else movePlayer(p, R, askingPrice(p));
        news(R.name + ' HAVE BEATEN YOU TO ' + p.n + (pre ? ' - HE WILL JOIN THEM IN THE SUMMER.' : '.'));
        return { ok: false, msg: R.name.toUpperCase() + ' HAVE BEATEN YOU TO ' + p.n + '!' };
      }
    }
    if (pre) {
      p.pre = me.id; p.prewm = wm;
      news(p.n + ' has agreed to join ' + me.name + ' on a free transfer in the summer.');
      var over = squadOver();
      return { ok: true, msg: p.n + ' WILL JOIN YOU IN THE SUMMER ON A FREE TRANSFER!' + (over ? ' YOU WILL NEED TO SELL ' + over + ' BEFORE THE SEASON ENDS.' : '') };
    }
    if (free) {
      joinClub(p, me, 0); p.wm = wm;
      news(p.n + ' signs for ' + me.name + ' on a free transfer.');
      return { ok: true, msg: p.n + ' HAS SIGNED FOR ' + me.name + ' ON A FREE!' };
    }
    movePlayer(p, me, fee); p.wm = wm;
    news(p.n + ' signs from ' + from.name + ' for ' + money(fee) + '.');
    boardChange(fee > me.budget * 2 ? -2 : 1);
    return { ok: true, msg: p.n + ' HAS SIGNED FOR ' + me.name + '!' };
  }
  // A free agent joins a club
  function joinClub(p, to, fee) {
    p.c = to.id; p.ct = S.season + irand(1, 3); p.wm = 1; delete p.fy; delete p.pre; delete p.prewm;
    to.squad.push(p.id);
    if (to.squad.length > 30 && to.id !== S.user) {
      var worst = to.squad.map(function (id) { return S.players[id]; }).filter(function (q) { return q.id !== p.id; }).sort(function (a, b) { return a.r - b.r; })[0];
      to.squad.splice(to.squad.indexOf(worst.id), 1); delete S.players[worst.id];
      if (to.xi && to.xi.indexOf(worst.id) >= 0) to.xi = null;
    }
  }
  function makeFree(p) {
    var c = S.clubs[p.c];
    if (c) { var i = c.squad.indexOf(p.id); if (i >= 0) c.squad.splice(i, 1); if (c.xi && c.xi.indexOf(p.id) >= 0) c.xi = null; if (c.bench) c.bench = c.bench.filter(function (id) { return id !== p.id; }); }
    p.c = -1; p.fy = 0; p.wm = 1; delete p.pre; delete p.prewm;
  }
  // a pool of out-of-contract players, so there is always someone to sign
  function seedFreeAgents(n) {
    var pool = S.clubs.filter(function (c) { return c.league !== 'EUR' && !c.res; });
    for (var i = 0; i < n; i++) {
      var c = pick(pool), pos = pick(['G', 'D', 'D', 'M', 'M', 'F', 'F']);
      var p = makePlayer(c, pos, Math.min(c.str - irand(3, 12), 72), natOf(c), false);
      c.squad.pop(); p.c = -1; p.fy = 0; p.a = irand(22, 34); p.pot = p.r; p.ct = S.season;
    }
    S.fa = 1;
  }
  // the computer clubs sign free agents, and line up pre-contracts from January
  function aiFreeAgents() {
    var free = Object.keys(S.players).map(function (k) { return S.players[k]; }).filter(isFree);
    var chance = S.week <= 6 ? 0.05 : 0.012;
    free.forEach(function (p) {
      if (Math.random() > chance) return;
      for (var t = 0; t < 14; t++) {
        var c = S.clubs[Math.floor(Math.random() * S.clubs.length)];
        if (!c || c.id === S.user || c.league === 'EUR' || c.squad.length >= 30 || wageAsk(p, c).no) continue;
        var ws = weakestStarter(c, p.p); if (!ws || ws.r > p.r + 1) continue;
        joinClub(p, c, 0);
        if (p.r >= 62 && userClub().league === c.league) news('FREE TRANSFER: ' + p.n + ' joins ' + c.name + '.');
        return;
      }
    });
  }
  function aiPreContracts() {
    if (S.week < WINDOWS[1][0] || S.week > WEEKS - 2) return;
    var all = Object.keys(S.players).map(function (k) { return S.players[k]; }).filter(function (p) { return p.c >= 0 && p.ct <= S.season && p.pre == null && p.a <= 33; });
    if (!all.length) return;
    S.clubs.forEach(function (c) {
      if (c.id === S.user || c.league === 'EUR' || Math.random() > 0.012 || c.squad.length >= 30) return;
      var pos = pick(['G', 'D', 'D', 'M', 'M', 'F', 'F']), ws = weakestStarter(c, pos); if (!ws) return;
      var best = null;
      for (var i = 0; i < 80; i++) {
        var q = all[Math.floor(Math.random() * all.length)];
        if (!q || q.p !== pos || q.c === c.id || q.pre != null || !S.players[q.id] || q.r < ws.r + 3 || wageAsk(q, c).no) continue;
        if (!best || q.r > best.r) best = q;
      }
      if (!best) return;
      best.pre = c.id; best.prewm = 1;
      var mine = best.c === S.user, lg = userClub().league;
      if (mine) news(best.n + ' has agreed to join ' + c.name + ' in the summer - his contract is up and you did not renew it!');
      else if (best.r >= 70 && (c.league === lg || S.clubs[best.c].league === lg)) news('PRE-CONTRACT: ' + best.n + ' will join ' + c.name + ' on a free in the summer.');
    });
  }
  // Best bid from the other clubs for one of the user's players
  function bestBid(pid) {
    var p = S.players[pid], best = null;
    S.clubs.forEach(function (c) {
      if (c.id === S.user || c.squad.length >= 32) return;
      var ws = weakestStarter(c, p.p); if (!ws || ws.r >= p.r) return;
      var bid = roundMoney(value(p) * rand(0.75, 1.15));
      if (bid > c.budget) return;
      if (!best || bid > best.fee) best = { club: c.id, fee: bid };
    });
    return best;
  }
  function sellTo(pid, clubId, fee) {
    var p = S.players[pid], me = userClub();
    if (me.squad.length <= 16) return 'YOU NEED AT LEAST 16 PLAYERS.';
    movePlayer(p, S.clubs[clubId], fee);
    S.offers = (S.offers || []).filter(function (o) { return o.pid !== pid; });
    news(p.n + ' sold to ' + S.clubs[clubId].name + ' for ' + money(fee) + '.');
    return null;
  }
  function release(pid) {
    var me = userClub();
    if (me.squad.length <= 16) return 'YOU NEED AT LEAST 16 PLAYERS.';
    var p = S.players[pid];
    me.squad.splice(me.squad.indexOf(pid), 1);
    if (me.xi) { var i = me.xi.indexOf(pid); if (i >= 0) me.xi = null; }
    delete S.players[pid];
    news(p.n + ' has been released.');
    return null;
  }
  function offersForUser() {
    var me = userClub();
    if (Math.random() > 0.35) return;
    var stars = me.squad.map(function (id) { return S.players[id]; }).sort(function (a, b) { return b.r - a.r; }).slice(0, 8);
    var p = pick(stars), bid = p && bestBid(p.id);
    if (!bid || (S.offers || []).some(function (o) { return o.pid === p.id; })) return;
    S.offers.push({ pid: p.id, club: bid.club, fee: bid.fee });
    news(S.clubs[bid.club].name + ' have bid ' + money(bid.fee) + ' for ' + p.n + '. See TRANSFERS.');
  }
  // The computer clubs do their business
  function aiTransfers() {
    var all = Object.keys(S.players).map(function (k) { return S.players[k]; });
    S.clubs.forEach(function (c) {
      if (c.id === S.user || c.league === 'EUR' || Math.random() > 0.22 || c.budget < 20000) return;
      var pos = pick(['G', 'D', 'D', 'M', 'M', 'F', 'F']), ws = weakestStarter(c, pos);
      if (!ws) return;
      var best = null;
      for (var i = 0; i < 160; i++) {
        var q = all[Math.floor(Math.random() * all.length)];
        if (!q || q.c < 0 || q.p !== pos || q.c === c.id || q.c === S.user || q.a > 31 || q.inj > 0 || q.pre != null || !S.players[q.id]) continue;
        var from = S.clubs[q.c];
        if (from.squad.length <= 17 || q.r < ws.r + 2) continue;
        var fee = askingPrice(q);
        if (fee > c.budget) continue;
        if (!best || q.r > best.q.r) best = { q: q, fee: fee };
      }
      if (!best) return;
      var fromId = best.q.c;
      movePlayer(best.q, c, best.fee);
      var lg = userClub().league;
      if (best.fee >= 15e6 || c.league === lg || S.clubs[fromId].league === lg)
        news('TRANSFER: ' + best.q.n + ' joins ' + c.name + ' from ' + S.clubs[fromId].name + ' for ' + money(best.fee) + '.');
    });
  }

  // ---------- natural development ----------
  // part = 1 for a full season, 0.5 at the January check. Young players grow faster the more they play;
  // players past 30 lose a little each year, pace first.
  function develop(p, part) {
    var games = p.ap, d;
    if (p.a <= 21) d = irand(1, 3) + Math.min(4, games / 10);
    else if (p.a <= 24) d = irand(0, 2) + Math.min(3, games / 15);
    else if (p.a <= 28) d = irand(-1, 1) + (games > 30 ? 1 : 0);
    else if (p.a <= 31) d = irand(-2, 1);
    else d = -irand(1, 3);
    d = Math.round(d * part);
    if (d > 0) p.r = Math.min(p.pot, p.r + d); else p.r += d;
    p.r = clamp(p.r, 20, 95); if (p.pot < p.r) p.pot = p.r;
    if (!p.at) p.at = makeSkills(p.p);
    if (part === 1 && p.a >= 29) p.at.pc -= irand(0, 2);         // pace fades first
    if (part === 1 && p.a >= 31) p.at.pa += irand(0, 1);         // experience helps passing
  }
  function midSeasonGrowth() {
    S.clubs.forEach(function (c) { c.squad.forEach(function (id) { var p = S.players[id]; if (p.a <= 24) develop(p, 0.5); }); });
  }

  // ---------- contracts ----------
  // p.ct is the last season of a player's deal (e.g. 2027 = ends summer 2028)
  function yearsLeft(p) { return p.ct - S.season + 1; }
  // The least one of your own players will re-sign for, as a multiple of his normal wage (never a pay cut)
  function renewAsk(p) {
    var w = wageAsk(p, userClub());
    return Math.max(p.wm || 1, w.no ? 2.5 : Math.min(2.5, w.mult));
  }
  function renew(pid, years, wm) {
    var p = S.players[pid], want = renewAsk(p);
    wm = wm || want;
    if (p.pre != null) return p.n + ' HAS ALREADY AGREED TO JOIN ' + S.clubs[p.pre].name + '.';
    if (p.a >= 33 && years > 1) return p.n + ' IS ' + p.a + ' - HE CAN ONLY HAVE ONE YEAR.';
    if (wm < want - 0.001) return p.n + ' WANTS AT LEAST ' + money(Math.round(baseWage(p) * want / 50) * 50) + ' A WEEK TO STAY.';
    p.ct = S.season + years; p.wm = wm;
    news(p.n + ' signs a new ' + years + '-year contract.');
    return null;
  }
  function expiring(c) { return c.squad.map(function (id) { return S.players[id]; }).filter(function (p) { return p.ct <= S.season; }); }
  // End of season: deals that have run out
  function expireContracts() {
    var arrivals = [];
    S.clubs.forEach(function (c) {
      c.squad.slice().forEach(function (id) {
        var p = S.players[id];
        if (p.ct > S.season) return;
        // a pre-contract: he goes to the club he agreed with
        if (p.pre != null && S.clubs[p.pre] && p.pre !== c.id) {
          var to = S.clubs[p.pre], wm = p.prewm || 1;
          c.squad.splice(c.squad.indexOf(id), 1); if (c.xi && c.xi.indexOf(id) >= 0) c.xi = null;
          if (c.bench) c.bench = c.bench.filter(function (x) { return x !== id; });
          if (to.id === S.user) { arrivals.push({ p: p, wm: wm }); return; }   // once everyone leaving has gone
          to.squad.push(id); p.c = to.id; p.ct = S.season + irand(2, 4); p.wm = wm; delete p.pre; delete p.prewm;
          if (c.id === S.user) news(p.n + ' has left to join ' + to.name + '. His contract ran out.');
          return;
        }
        if (c.id === S.user) {
          if (c.squad.length <= 16) { p.ct = S.season + 1; news(p.n + "'s contract ran out, but you were short of players so he stayed for a year."); return; }
          news(p.n + ' has left on a free transfer. His contract ran out.');
        } else if (Math.random() < 0.75 && p.a < 34) { p.ct = S.season + irand(1, 3); return; }
        makeFree(p);
      });
    });
    // the out-of-contract pool ages: the unwanted drift away
    Object.keys(S.players).forEach(function (k) {
      var p = S.players[k]; if (!isFree(p)) return;
      p.fy = (p.fy || 0) + 1;
      if (p.fy >= 2 || p.a >= 34) delete S.players[k];
    });
    // only the best 120 stay on the market; the rest drift out of the game
    var fa = Object.keys(S.players).map(function (k) { return S.players[k]; }).filter(isFree).sort(function (a, b) { return b.r - a.r; });
    fa.slice(120).forEach(function (p) { delete S.players[p.id]; });
    seedFreeAgents(Math.max(0, 40 - Math.min(fa.length, 120)));
    // your pre-contract signings arrive, best first; no room means back to the free list
    arrivals.sort(function (a, b) { return b.p.r - a.p.r; }).forEach(function (x) {
      var p = x.p, me = userClub();
      if (me.squad.length >= MAX_SQUAD) {
        makeFree(p);
        news('NO ROOM FOR ' + p.n + ': your squad is full (' + MAX_SQUAD + '). He is back on the free transfer list.');
        return;
      }
      me.squad.push(p.id); p.c = me.id; p.ct = S.season + irand(2, 4); p.wm = x.wm; delete p.pre; delete p.prewm;
      news(p.n + ' has joined you on a free transfer.');
    });
  }
  function contractReminder() {
    var list = expiring(userClub());
    if (list.length) news('Contracts ending this season: ' + list.map(function (p) { return p.n; }).join(', ') + '. Renew them from the SQUAD screen or they will leave for free' + (S.week >= WINDOWS[1][0] ? ' - and rivals can now sign them on pre-contracts.' : '.'));
  }

  // ---------- stadium ----------
  function ticket(c) { return Math.round(ticketPrice(lgOf(c)) * (1 + 0.1 * (c.facil || 0))); }
  function seatOptions(c) {
    var step = Math.max(500, Math.round(c.stadium * 0.1 / 500) * 500);
    return [1, 2, 4].map(function (k) { var seats = step * k; return { seats: seats, cost: seats * 1800, weeks: 6 + k * 4 }; });
  }
  function facilCost(c) { return roundMoney(150000 * Math.pow((c.facil || 0) + 1, 2) * (lgOf(c).tier === 1 ? 6 : 1)); }
  function buildSeats(i) {
    var c = userClub(), o = seatOptions(c)[i];
    if (c.build) return 'BUILDING WORK IS ALREADY UNDER WAY.';
    if (o.cost > c.cash) return 'NOT ENOUGH MONEY IN THE BANK.';
    c.cash -= o.cost; c.fin.other -= o.cost; c.build = { seats: o.seats, weeks: o.weeks };
    news('Work starts on ' + o.seats.toLocaleString('en-GB') + ' new seats. Ready in ' + o.weeks + ' weeks.');
    return null;
  }
  function upgradeFacilities() {
    var c = userClub(), cost = facilCost(c);
    if ((c.facil || 0) >= 5) return 'FACILITIES ARE ALREADY THE BEST THEY CAN BE.';
    if (cost > c.cash) return 'NOT ENOUGH MONEY IN THE BANK.';
    c.cash -= cost; c.fin.other -= cost; c.facil = (c.facil || 0) + 1;
    news('New facilities open: ticket prices go up to £' + ticket(c) + '.');
    return null;
  }

  // ---------- the board ----------
  function boardChange(d) { S.board.conf = clamp(S.board.conf + d, 0, 100); }
  function setTarget() {
    var c = userClub(), lg = userLeague(), n = lg.clubs.length;
    var rank = seed(lg.clubs).indexOf(c.id) + 1;
    var up = swapCount(lg.id, 'up'), down = swapCount(lg.id, 'down') || 3;
    var t;
    if (rank <= 1 && lg.tier === 1) t = { pos: 2, text: 'CHALLENGE FOR THE TITLE' };
    else if (rank <= 2 && up) t = { pos: up + 1, text: 'WIN PROMOTION' };
    else if (rank <= 6) t = { pos: lg.tier === 1 ? 6 : 8, text: lg.tier === 1 ? 'QUALIFY FOR EUROPE' : 'REACH THE PLAY-OFF PLACES' };
    else if (rank <= n / 2) t = { pos: Math.ceil(n / 2), text: 'FINISH IN THE TOP HALF' };
    else t = { pos: n - down, text: 'AVOID RELEGATION' };
    S.board.target = t;
    news('The board want you to ' + t.text.toLowerCase() + ' this season.');
  }
  function boardAfterMatch(f) {
    var me = S.user, us = f.h === me ? f.hg : f.ag, them = f.h === me ? f.ag : f.hg;
    if (f.pen) { us = f.win === me ? 1 : 0; them = 1 - us; }
    var opp = S.clubs[f.h === me ? f.a : f.h], gap = (opp.str - userClub().str) / 5;
    boardChange(us > them ? 1 + Math.max(0, gap) : us < them ? -1.5 + Math.min(0, gap) * 0.5 : 0.2 + gap * 0.3);
  }
  function boardWeekly() {
    if (S.week < 8) return;
    var lg = userLeague(), pos = sortedTable(lg).indexOf(S.user) + 1, t = S.board.target;
    if (!t) return;
    boardChange(pos <= t.pos ? 0.6 : -Math.min(1.5, (pos - t.pos) * 0.15));
    if (userClub().cash < -5e5) boardChange(-1);
    if (S.board.conf < 25 && !S.board.warned) { S.board.warned = true; news('The board are unhappy. Results must improve, or else.'); }
    if (S.board.conf >= 35) S.board.warned = false;
    if (S.board.conf < 8 && S.week > 20) S.sacked = true;
    else inSeasonOffer();
  }
  // What the board can afford: the club must be making money, and they always keep about three months' wages in the bank
  function boardMoney() {
    var c = userClub(), f = c.fin, wk = wageBill(c);
    var running = f.gate + f.tv + f.prize - f.wages;                             // this season, before transfers and building work
    var perWeek = tvPerWeek(lgOf(c)) + (c.lastGate || c.stadium * 0.8) * ticket(c) / 2 - wk;      // what a normal week brings in
    var profitable = S.week >= 4 ? running > 0 : perWeek > 0;
    var reserve = roundMoney(wk * 12), spare = Math.max(0, roundMoney(c.cash - c.budget - reserve));
    return { profitable: profitable, running: running, perWeek: perWeek, reserve: reserve, spare: spare };
  }
  // At the start of each window the board hand over a budget from whatever the club can afford
  function windowBudget(which) {
    if (S.user == null) return;
    var c = userClub(), m = boardMoney();
    if (which === 'summer') {
      // the summer budget is set at the end of each season; a profitable club adds some spare cash on top
      var extra = m.profitable || c.cash > c.budget + m.reserve ? roundMoney(m.spare * 0.5) : 0;
      c.budget += extra;
      news('SUMMER TRANSFER BUDGET: ' + money(c.budget) + (extra ? ' (including ' + money(extra) + ' of spare cash).' : '.'));
      return;
    }
    if (!m.profitable) { news('JANUARY TRANSFER BUDGET: the club is losing money, so the board have no new money for you. You have ' + money(c.budget) + ' left.'); return; }
    var add = roundMoney(m.spare * clamp(0.35 + S.board.conf / 200, 0.35, 0.85));
    c.budget += add;
    news('JANUARY TRANSFER BUDGET: the board have added ' + money(add) + ' from the club\'s profits. You now have ' + money(c.budget) + ' to spend.');
  }
  function askBoard(kind) {
    var c = userClub(), b = S.board, m = boardMoney();
    var weeksSince = (S.season - (b.askS || 0)) * 46 + S.week - (b.askW || -99);
    if (weeksSince < 4) return { ok: false, msg: 'THE CHAIRMAN SAYS: "YOU ONLY ASKED ' + weeksSince + ' WEEK' + (weeksSince === 1 ? '' : 'S') + ' AGO. GIVE IT A MONTH."' };
    if (!m.profitable) { b.askS = S.season; b.askW = S.week; return { ok: false, msg: 'THE CHAIRMAN SAYS: "WE\'RE LOSING MONEY. THERE\'S NOTHING SPARE UNTIL THE BOOKS BALANCE."' }; }
    if (m.spare < 250000) { b.askS = S.season; b.askW = S.week; return { ok: false, msg: 'THE CHAIRMAN SAYS: "WE\'RE MAKING MONEY, BUT WE HAVE TO KEEP ' + money(m.reserve) + ' TO COVER THREE MONTHS OF WAGES. THERE\'S NOTHING LEFT OVER YET."' }; }
    if (b.conf < 25) { b.askS = S.season; b.askW = S.week; return { ok: false, msg: 'THE CHAIRMAN SAYS: "GET SOME RESULTS FIRST AND WE\'LL TALK."' }; }
    b.askS = S.season; b.askW = S.week;
    // the happier they are, the more of the spare cash they release
    var share = clamp(0.4 + b.conf / 160, 0.4, 1), amt = roundMoney(m.spare * share);
    if (kind === 'stadium') {
      // a profitable club's owners will match it with their own money for the ground
      amt = roundMoney(amt * 0.5); c.cash += amt; c.fin.other += amt;
      news('The owners have put ' + money(amt) + ' into the club for stadium work.');
      return { ok: true, msg: 'THE CHAIRMAN SAYS: "WE\'RE DOING WELL, SO THE OWNERS WILL PUT IN ' + money(amt) + ' FOR THE GROUND."' };
    }
    c.budget += amt;
    news('The board have added ' + money(amt) + ' from the club\'s profits to your transfer budget.');
    return { ok: true, msg: 'THE CHAIRMAN SAYS: "WE\'RE IN THE BLACK, SO HERE\'S ' + money(amt) + ' MORE FOR PLAYERS. WE\'RE KEEPING ' + money(m.reserve) + ' BACK FOR WAGES."' };
  }
  // Clubs offering the user a job (after a sacking: smaller clubs; after a good season: bigger ones)
  function jobOffers(bigger) {
    var me = userClub();
    var list = S.clubs.filter(function (c) { return c.id !== me.id && c.league !== 'EUR' && (bigger ? c.str >= me.str + 3 && c.str <= me.str + 12 : c.str <= me.str - 3 && c.str >= me.str - 18); });
    if (!bigger && list.length < 3) {
      // nobody much smaller (e.g. sacked at a tiny club): offer the closest clubs instead
      list = S.clubs.filter(function (c) { return c.id !== me.id && c.league !== 'EUR'; }).sort(function (a, b) { return Math.abs(a.str - me.str + 4) - Math.abs(b.str - me.str + 4); }).slice(0, 8);
    }
    shuffle(list);
    return list.slice(0, bigger ? 2 : 5).map(function (c) { return c.id; });
  }
  // A club comes in for you mid-season when you're doing well (one offer at a time; it stays open for 2 weeks)
  function inSeasonOffer() {
    if (S.user == null || S.sacked || S.week < 6 || S.week > WEEKS - 2) return;
    if (S.jobOffer && S.jobOffer.until >= S.week) return;
    S.jobOffer = null;
    if ((S.lastOfferWeek || -99) > S.week - 8 && S.lastOfferSeason === S.season) return;
    var me = userClub(), lg = lgOf(me), pos = sortedTable(lg).indexOf(me.id), n = lg.clubs.length;
    var expected = sortedTable({ clubs: lg.clubs.slice(), table: (function () { var t = {}; lg.clubs.forEach(function (c) { t[c] = { pts: S.clubs[c].str, gf: 0, ga: 0 }; }); return t; })() }).indexOf(me.id);
    var over = expected - pos;                 // places above where your squad "should" be
    var chance = S.board.conf >= 75 && over >= 3 ? 0.06 + over * 0.01 : S.board.conf >= 85 ? 0.04 : 0;
    if (Math.random() > chance) return;
    // a step up, usually in your own country
    var nat = natOf(me), list = shuffle(S.clubs.filter(function (c) { return c.id !== me.id && c.league !== 'EUR' && c.str >= me.str + 2 && c.str <= me.str + 8; }));
    list.sort(function (a, b) { return (natOf(b) === nat ? 1 : 0) - (natOf(a) === nat ? 1 : 0); });
    if (!list.length) return;
    var cid = list[Math.random() < 0.7 ? 0 : Math.floor(Math.random() * list.length)].id, c = S.clubs[cid];
    S.jobOffer = { club: cid, until: S.week + 2 }; S.lastOfferWeek = S.week; S.lastOfferSeason = S.season;
    news('JOB OFFER: ' + c.name + ' (' + lgOf(c).name + ') want you as their new manager! You have 2 weeks to decide.');
  }
  function takeJob(cid) {
    S.jobOffer = null;
    S.user = cid; S.sacked = false;
    S.board = { conf: 55, target: null };
    var c = S.clubs[cid]; c.xi = null; academyStart();
    news('You are the new manager of ' + c.name + '. Transfer budget: ' + money(c.budget) + '.');
    setTarget();
  }

  // ---------- end of season ----------
  function endSeason() {
    var summary = { season: S.season, tables: {}, moves: [], trophies: [], awards: [] };
    var prize = { 1: 2e6, 2: 4e5, 3: 1e5, 4: 5e4 };
    Object.keys(S.leagues).forEach(function (id) {
      var lg = S.leagues[id], t = sortedTable(lg);
      summary.tables[id] = t.slice();
      t.forEach(function (cid, i) {
        var c = S.clubs[cid], amt = Math.round((prize[lg.tier] || 2e6) * (t.length - i) / 2);
        c.cash += amt; c.fin.prize += amt;
      });
      // golden boot
      var top = null;
      lg.clubs.forEach(function (cid) { S.clubs[cid].squad.forEach(function (pid) { var p = S.players[pid]; if (!top || p.g > top.g) top = p; }); });
      if (top) summary.awards.push({ league: id, n: top.n, club: S.clubs[top.c].name, g: top.g });
    });
    var u = userClub(), ut = summary.tables[u.league];
    summary.userPos = ut.indexOf(u.id) + 1;
    summary.userLeague = u.league;
    if (summary.userPos === 1) { S.trophies.push({ season: S.season, comp: S.leagues[u.league].name, club: u.name }); boardChange(20); u.fans = Math.round(u.fans * 1.08); }
    summary.trophies = S.trophies.filter(function (t) { return t.season === S.season; });
    // board verdict
    var t = S.board.target, verdict;
    if (t) {
      var d = summary.userPos - t.pos;
      boardChange(d <= 0 ? 12 - d : -d * 4);
      verdict = d <= 0 ? 'THE BOARD ARE DELIGHTED. TARGET MET.' : d <= 3 ? 'THE BOARD ARE DISAPPOINTED. YOU MISSED THE TARGET.' : 'THE BOARD ARE FURIOUS. THAT WAS NOWHERE NEAR GOOD ENOUGH.';
    }
    // best player of the user's squad
    var best = u.squad.map(function (id) { return S.players[id]; }).sort(function (a, b) { return (b.g * 2 + b.ap * 0.3 + b.r) - (a.g * 2 + a.ap * 0.3 + a.r); })[0];
    if (best) summary.player = { n: best.n, g: best.g, ap: best.ap };
    S.history.push({ season: S.season, club: u.name, league: S.leagues[u.league].name, pos: summary.userPos, cups: summary.trophies.map(function (x) { return x.comp; }) });
    S.lastTables = summary.tables;
    S.lastCupWinner = S.cups.FA ? S.cups.FA.winner : null;
    S.lastCupWinners = {};
    Object.keys(CUP_OF).forEach(function (id) { var k = CUP_OF[id]; if (S.cups[k] && S.cups[k].winner != null) S.lastCupWinners[id] = S.cups[k].winner; });
    var relegated = [];
    SWAPS.forEach(function (sw) {
      var up = S.leagues[sw[0]], down = S.leagues[sw[1]], n = sw[2];
      if (!up || !down) return;
      var rel = summary.tables[sw[0]].slice(-n), pro = promoTable(sw[1], summary.tables[sw[1]]).slice(0, n);
      var pr = PROMO[sw[1]], poK = Object.keys(CUPS).filter(function (k) { return CUPS[k].po === sw[1]; })[0];
      if (pr && S.cups[poK] && S.cups[poK].winner != null) {
        pro = promoTable(sw[1], summary.tables[sw[1]]).slice(0, pr.auto);
        if (pro.indexOf(S.cups[poK].winner) < 0) pro.push(S.cups[poK].winner);
      }
      rel.forEach(function (c) { move(c, up, down); summary.moves.push({ c: c, to: sw[1], up: false }); S.clubs[c].fans = Math.round(S.clubs[c].fans * 0.9); relegated.push(c); });
      pro.forEach(function (c) { move(c, down, up); summary.moves.push({ c: c, to: sw[0], up: true }); S.clubs[c].fans = Math.round(S.clubs[c].fans * 1.15); });
    });
    summary.moves.forEach(function (m) { if (m.c === S.user) boardChange(m.up ? 25 : -30); });
    var promoted = summary.moves.filter(function (m) { return m.up; }).map(function (m) { return m.c; });
    relegated.forEach(function (c) { relegationSales(c, relegated, promoted); });
    if (S.board.conf < 15) { S.sacked = true; verdict = 'THE BOARD HAVE SACKED YOU.'; }
    summary.verdict = verdict;
    expireContracts();
    // ageing, development, retirements, youth, new budgets
    S.clubs.forEach(function (c) {
      c.squad.slice().forEach(function (id) {
        var p = S.players[id];
        p.a++;
        develop(p, 1);
        if (p.a >= 34 && Math.random() < 0.5 || p.a >= 37) {
          c.squad.splice(c.squad.indexOf(id), 1); delete S.players[id];
          if (c.xi && c.xi.indexOf(id) >= 0) c.xi = null;
          if (c.id === S.user) news(p.n + ' has retired.');
        }
      });
      if (c.id === S.user) {
        // your youngsters come through the academy now (see academySeason)
      } else {
        youthIntake(c);
        // computer clubs keep their five best prospects; the rest are let go
        var kidsAll = c.squad.map(function (id) { return S.players[id]; }).filter(function (p) { return p.a <= 20; }).sort(function (a, b) { return b.pot - a.pot; });
        kidsAll.slice(5).forEach(function (k) { if (c.squad.length > 20) { c.squad.splice(c.squad.indexOf(k.id), 1); delete S.players[k.id]; } });
      }
      if (c.id !== S.user) while (c.squad.length > 30) {
        var worst = c.squad.map(function (id) { return S.players[id]; }).sort(function (a, b) { return (a.r + (a.pot - a.r) * 0.5) - (b.r + (b.pot - b.r) * 0.5); })[0];
        c.squad.splice(c.squad.indexOf(worst.id), 1); delete S.players[worst.id];
      }
      var nat = natOf(c);
      while (c.squad.length < 20) makePlayer(c, pick(['G', 'D', 'D', 'M', 'M', 'F']), c.str, nat, true);
      var top = c.squad.map(function (id) { return S.players[id].r; }).sort(function (a, b) { return b - a; }).slice(0, 14);
      c.str = Math.round(top.reduce(function (a, b) { return a + b; }, 0) / top.length);
      var cap = 2.5e6 * Math.pow(1.178, c.str - 55) * (c.id === S.user ? 1.5 : 1);           // the most a club of this size would spend
      c.budget = roundMoney(c.cash <= 0 ? (c.id === S.user ? 0 : cap * 0.1) : Math.min(cap, Math.max(c.cash * 0.4, c.id === S.user ? 0 : cap * 0.15)));
    });
    if (!S.sacked && S.board.conf >= 70) summary.offers = jobOffers(true);
    S.season++;
    startSeason();
    return summary;
  }
  // Relegated clubs can't keep their best players: the ones far too good for the new division are sold
  // to clubs in the division above, so they don't walk the league the next season
  function relegationSales(cid, relegated, promoted) {
    var c = S.clubs[cid], lg = S.leagues[c.league];
    if (cid === S.user || !lg) return;
    var top14 = function (cl) { var r = cl.squad.map(function (id) { return S.players[id].r; }).sort(function (a, b) { return b - a; }).slice(0, 14); return r.reduce(function (a, b) { return a + b; }, 0) / Math.max(1, r.length); };
    var others = lg.clubs.filter(function (x) { return relegated.indexOf(x) < 0; }).map(function (x) { return top14(S.clubs[x]); }).sort(function (a, b) { return b - a; });
    var ceiling = (others[0] || c.str) - 0.5;                  // no better than the best side already there
    var upId = SWAPS.filter(function (x) { return x[1] === c.league; })[0], buyers = upId ? S.leagues[upId[0]].clubs.slice() : [];
    var sold = [];
    for (var n = 0; n < 6; n++) {
      var ps = c.squad.map(function (id) { return S.players[id]; }).sort(function (a, b) { return b.r - a.r; });
      if (top14(c) <= ceiling || c.squad.length <= 18) break;
      var p = ps[Math.random() < 0.7 ? 0 : 1];
      var ok = function (b) { var bc = S.clubs[b]; return bc.squad.length < 30 && bc.id !== S.user; };
      // newly promoted sides are first in the queue (they need the players), then clubs of about the same level
      var opts = buyers.filter(function (b) { return ok(b) && promoted.indexOf(b) >= 0 && S.clubs[b].str < p.r + 2; });
      if (!opts.length || Math.random() < 0.35) opts = buyers.filter(function (b) { return ok(b) && Math.abs(S.clubs[b].str - p.r) <= 5; }).concat(opts);
      var b = S.clubs[opts.length ? pick(opts) : pick(buyers.filter(function (x) { return x !== S.user; }))];
      if (!b) break;
      movePlayer(p, b, roundMoney(value(p) * rand(0.7, 0.9)));
      assignRoles(b);
      sold.push(p.n + ' (' + b.name + ')');
    }
    if (sold.length) { assignRoles(c); if (S.user != null && userClub().league === c.league) news('Relegated ' + c.name + ' have sold ' + sold.join(', ') + '.'); }
  }
  function move(cid, from, to) {
    from.clubs.splice(from.clubs.indexOf(cid), 1);
    to.clubs.push(cid);
    S.clubs[cid].league = to.id;
  }

  // ---------- news ----------
  function news(t) { S.news.unshift({ s: S.season, w: S.week, t: t }); S.news = S.news.slice(0, 60); }

  // ---------- saving ----------
  var SLOTS = ['fm_auto', 'fm_slot1', 'fm_slot2', 'fm_slot3'];
  // Saves are gzipped ("FM1:...") so the bigger world still fits in the phone's storage; older saves are plain JSON
  var saveSeq = {};
  function put(slot, v) { try { localStorage.setItem(slot, v); } catch (e) { localStorage.removeItem(slot); localStorage.setItem(slot, v); } }
  function save(slot) {
    try {
      var u = userClub(), json = JSON.stringify(S);
      var m = JSON.stringify({ club: u.name, season: S.season, week: S.week, manager: S.manager, at: Date.now() });
      if (typeof CompressionStream === 'undefined') { put(slot, json); localStorage.setItem(slot + '_meta', m); return true; }
      var seq = saveSeq[slot] = (saveSeq[slot] || 0) + 1;
      localStorage.setItem(slot + '_meta', m);
      gzip(json).then(function (code) { if (saveSeq[slot] === seq) put(slot, code); })
        .catch(function () { if (saveSeq[slot] === seq) { try { put(slot, json); } catch (e) { news('SAVING FAILED - THE PHONE\'S STORAGE IS FULL.'); } } });
      return true;
    } catch (e) { return false; }
  }
  function gzip(json) {
    var cs = new Blob([json]).stream().pipeThrough(new CompressionStream('gzip'));
    return new Response(cs).arrayBuffer().then(function (buf) { return 'FM1:' + b64(new Uint8Array(buf)); });
  }
  function gunzip(body) { return new Response(new Blob([unb64(body)]).stream().pipeThrough(new DecompressionStream('gzip'))).text(); }
  // load a slot: returns a promise of true/false
  function load(slot) {
    var raw; try { raw = localStorage.getItem(slot); } catch (e) { raw = null; }
    if (!raw) return Promise.resolve(false);
    var t = raw.slice(0, 4) === 'FM1:' ? gunzip(raw.slice(4)) : Promise.resolve(raw);
    return t.then(loadText).catch(function () { return false; });
  }
  function loadText(text) {
    try {
      var x = JSON.parse(text);
      if (x && x.clubs && x.v >= 2) {
        S = x;
        Object.keys(S.players).forEach(function (k) { var p = S.players[k]; if (p.ct == null) p.ct = S.season + irand(0, 3); if (!p.at) p.at = makeSkills(p.p); if (p.fit == null) p.fit = 100; });
        S.clubs.forEach(function (c) { if (c.squad.some(function (id) { return S.players[id] && !S.players[id].sp; })) assignRoles(c); });
        if (S.user != null && S.cups && !S.cups.UCL) migrateEuro();
        if (S.user != null && (!S.leagues.NED1 || !S.leagues.POR1)) migrateLeagues();
        if (S.user != null && !S.academy) academyStart();
        if (S.user != null && !S.fa) seedFreeAgents(40);
        // positions: real players always get their checked position (older saves had random ones)
        Object.keys(S.players).forEach(function (k) { var p = S.players[k]; if (p.real) useKnown(p); });
        return true;
      }
    } catch (e) {}
    return false;
  }
  // Moving a game between devices: the whole save, gzipped and written as text ("FM1:...")
  function b64(bytes) { var s = '', CH = 0x8000; for (var i = 0; i < bytes.length; i += CH) s += String.fromCharCode.apply(null, bytes.subarray(i, i + CH)); return btoa(s); }
  function unb64(t) { var s = atob(t), a = new Uint8Array(s.length); for (var i = 0; i < s.length; i++) a[i] = s.charCodeAt(i); return a; }
  function exportCode() {
    var json = JSON.stringify(S);
    if (typeof CompressionStream === 'undefined') return Promise.resolve('FM0:' + b64(new TextEncoder().encode(json)));
    return gzip(json);
  }
  function importCode(code) {
    code = (code || '').replace(/\s+/g, '');
    var kind = code.slice(0, 4), body = code.slice(4);
    var json;
    if (kind === 'FM0:') json = Promise.resolve(new TextDecoder().decode(unb64(body)));
    else if (kind === 'FM1:') json = gunzip(body);
    else return Promise.reject(new Error('THAT ISN\'T A FOOTBALL MANAGER SAVE CODE.'));
    return json.then(function (t) {
      var x = JSON.parse(t);
      if (!x || !x.clubs || !(x.v >= 2)) throw new Error('THAT SAVE IS FROM AN OLDER VERSION.');
      var ok = loadText(t);
      if (!ok) throw new Error('COULD NOT READ THAT SAVE.');
      save('fm_auto');
      return true;
    });
  }
  function meta(slot) { try { return JSON.parse(localStorage.getItem(slot + '_meta')); } catch (e) { return null; } }

  return {
    get S() { return S; }, WEEKS: WEEKS, restBeforeMatch: restBeforeMatch, dateOf: dateOf, wageAsk: wageAsk, baseWage: baseWage, rivalsFor: rivalsFor, isFree: isFree, preEligible: preEligible, squadOver: squadOver, canSell: canSell, MAX_SQUAD: MAX_SQUAD, pendingSignings: pendingSignings, ACAD_MOVES: ACAD_MOVES, promoteProspect: promoteProspect, academyNextChange: academyNextChange, natOf: natOfP, onDuty: onDuty, INTL_WEEKS: INTL_WEEKS, FORMATIONS: FORMATIONS, SLOTS: SLOTS, CUPS: CUPS, WINDOWS: WINDOWS,
    newGame: newGame, value: value, maxFee: maxFee, wage: wage, wageBill: wageBill, tvPerWeek: tvPerWeek, ticketPrice: ticketPrice, ticket: ticket,
    sortedTable: sortedTable, lgOf: lgOf, euroTable: euroTable, EURO_KEYS: EURO_KEYS, userClub: userClub, userLeague: userLeague, fixtureThisWeek: fixtureThisWeek, clubFixtures: clubFixtures,
    lineup: lineup, autoXI: autoXI, arrange: arrange, formRating: formRating, benchFor: benchFor, benchSize: benchSize, roleList: roleList, roleFit: roleFit, ROLE_GROUP: ROLE_GROUP,
    posOf: function (p) { return p.sp || ({ G: 'GK', D: 'CB', M: 'CM', F: 'ST' })[p.p]; }, slotList: slotList, assistantPick: assistantPick, skill: skill, SKILLS: SKILLS, eff: eff, available: available, expectedGoals: expectedGoals, strength: strength,
    simulate: simulate, playWeek: playWeek, seasonOver: seasonOver, endSeason: endSeason,
    userFixtures: userFixtures, CUP_OF: CUP_OF, swapCount: swapCount, nextUserFixture: nextUserFixture, needsWinner: needsWinner, livePreview: livePreview, recordUserResult: recordUserResult, roundName: roundName, roundLabel: roundLabel, PROMO: PROMO, PO_WEEKS: PO_WEEKS,
    windowOpen: windowOpen, askingPrice: askingPrice, tryBuy: tryBuy, bestBid: bestBid, sellTo: sellTo, release: release,
    seatOptions: seatOptions, facilCost: facilCost, buildSeats: buildSeats, upgradeFacilities: upgradeFacilities,
    askBoard: askBoard, boardMoney: boardMoney, aiPlan: aiPlan, yearsLeft: yearsLeft, renew: renew, renewAsk: renewAsk, expiring: expiring, jobOffers: jobOffers, takeJob: takeJob,
    news: news, save: save, load: load, meta: meta, exportCode: exportCode, importCode: importCode, roundForWeek: roundForWeek,
    chooseClub: function (id) {
      S.user = id; S.board = { conf: 60, target: null }; academyStart();
      news('Welcome to ' + S.clubs[id].name + ', boss. The board have given you ' + money(S.clubs[id].budget) + ' to spend.');
      setTarget();
      news('The summer transfer window is open until week ' + WINDOWS[0][1] + '.');
      EURO_KEYS.forEach(function (k) { if (S.cups[k] && S.cups[k].entrants.indexOf(id) >= 0) news('You are in the ' + CUPS[k].name + ' this season! League phase: ' + S.cups[k].sched.length + ' games against different opponents.'); });
    }
  };
})();

function money(v) {
  var s = v < 0 ? '-' : ''; v = Math.abs(v);
  if (v >= 1e6) return s + '£' + (v / 1e6).toFixed(v >= 1e7 ? 0 : 1).replace(/\.0$/, '') + 'M';
  if (v >= 1e3) return s + '£' + Math.round(v / 1e3) + 'K';
  return s + '£' + Math.round(v);
}
