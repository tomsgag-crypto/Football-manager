"""Turn tools/squads/*.txt (fetched from Wikipedia) and tools/stars.txt into assets/js/squads.js."""
import json, pathlib, re
T = pathlib.Path(__file__).resolve().parent
OUT = T.parent / 'app/src/main/assets/js/squads.js'
POS = {'GK': 'G', 'DF': 'D', 'MF': 'M', 'FW': 'F'}
stars = {}
for line in (T / 'stars.txt').read_text(encoding='utf8').splitlines():
    if not line.strip() or line.startswith('#'): continue
    n, a, r = line.split('|'); stars[n.strip()] = [int(a), int(r)]
squads, seen, dup = {}, set(), 0
for lid in ['ENG1', 'ENG2', 'ENG3', 'ENG4', 'ESP1', 'ITA1', 'GER1', 'FRA1']:
    for line in (T / 'squads' / (lid + '.txt')).read_text(encoding='utf8').strip().splitlines():
        club, rest = line.split('|', 1)
        out = []
        for e in rest.split(';'):
            m = re.match(r'\s*(\d+)\s+(GK|DF|MF|FW)\s+(.+?)\s*$', e)
            if not m: continue
            name = m.group(3)
            if name in seen: dup += 1; continue        # player listed by two clubs (loans): keep the first
            seen.add(name)
            p = [int(m.group(1)), POS[m.group(2)], name]
            if name in stars: p += stars[name]
            out.append(p)
        squads[club] = out
OUT.write_text('// Real squads (Wikipedia, November 2026). [shirt, position, name, age?, rating?]; age/rating only for well-known players.\n'
               'var REAL_SQUADS = ' + json.dumps(squads, ensure_ascii=False, separators=(',', ':')) + ';\n', encoding='utf8')
known = sum(1 for c in squads.values() for p in c if len(p) > 3)
print(OUT.name, len(squads), 'clubs', sum(len(c) for c in squads.values()), 'players', known, 'with known age/rating', dup, 'duplicates dropped')
missing = [s for s in stars if s not in seen]
print('stars not found in squads:', missing)
