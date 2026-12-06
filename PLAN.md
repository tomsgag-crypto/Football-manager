# Football Manager — game plan

Retro (Commodore 64 / Spectrum style) football management game for Android phones and tablets.
Touch screen, works in portrait and landscape. Built as a web page inside an Android app shell.

## Agreed features

- **Look**: C64 colours, pixel font (VT323), big finger-sized buttons. Basic, like the 80s classics.
- **World**: English Premier League, Championship, League One, League Two (real club names, 3/3/4 up and down),
  plus La Liga, Serie A, Bundesliga and Ligue 1. Players are made up. Money in pounds everywhere.
- **Start**: pick any club; budgets depend on club size.
- **Matches**: about 2 minutes. Stick-figure players on a 2D pitch, lines drawn for passes and shots,
  each player's rating shown above his head so subs are easy. Speed up / skip buttons.
- **Tactics**: touch tactics board — drag players into a formation; subs and changes during matches.
- **Injuries**: players get injured in matches and miss weeks.
- **Transfers**: summer and January windows; every club buys and sells, not just yours.
- **Money**: gate money, TV money, prize money, wages. No sponsorship.
- **Stadium**: pay to upgrade capacity (and facilities) to earn more on match days.
- **Board**: can put money into the club for stadium work or new signings; sets targets; can sack you.
- **Career**: job offers from other clubs; move clubs over the years.
- **Cups**: FA Cup, League Cup, and three European competitions (European Cup, UEFA Cup, Cup Winners' Cup style, generic names).
- **Saves**: autosave after every match, plus 3 save slots.

## Milestones

1. ✅ App shell, signed APK on every push, retro UI, all leagues, pick a club, play seasons
   (results, tables, fixtures, finances, injuries, promotion/relegation, ageing, youth, save slots).
2. ✅ Match day: stick-figure pitch, pass/shot lines, ratings above heads, live subs, 2-minute matches.
3. ✅ Tactics board (drag players, formations) and squad picking.
4. ✅ Transfer windows: buying, selling, loans, AI clubs trading, contracts.
5. ✅ Stadium upgrades and board investment.
6. ✅ Domestic cups and European competitions.
7. ✅ Board targets, sackings and job offers.
8. ✅ Polish: sounds, end-of-season awards, history.

## Version 1 notes

- Not in v1: loans and player contracts (wages are fixed by rating).
- Web version: `python3 tools/build_web.py out.html` bundles everything into one HTML file.
