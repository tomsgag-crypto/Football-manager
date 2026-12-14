// Leagues and clubs. The number after each club is its strength (roughly the average rating of its first team).
// Club line-ups are the 2026/27 divisions (after 2025/26 promotions and relegations); edit here to move clubs between leagues.
var LEAGUE_DATA = [
  { id: 'ENG1', name: 'PREMIER LEAGUE', short: 'PREMIER LG', country: 'ENGLAND', tier: 1, nat: 'en', clubs:
    'Arsenal:86,Liverpool:86,Manchester City:86,Chelsea:83,Newcastle United:80,Aston Villa:80,Manchester United:79,Tottenham Hotspur:79,' +
    'Brighton:77,Crystal Palace:77,Nottingham Forest:76,Bournemouth:76,Brentford:75,Fulham:75,Everton:74,Leeds United:72,' +
    'Sunderland:71,Coventry City:71,Ipswich Town:70,Hull City:69' },
  { id: 'ENG2', name: 'CHAMPIONSHIP', short: 'CHAMPIONSHIP', country: 'ENGLAND', tier: 2, nat: 'en', clubs:
    'West Ham United:72,Burnley:69,Wolves:68,Southampton:67,Sheffield United:65,Middlesbrough:65,Norwich City:64,West Brom:64,' +
    'Watford:63,Bristol City:63,Wrexham:63,Birmingham City:63,Stoke City:62,Swansea City:62,Millwall:62,Blackburn Rovers:62,' +
    'Derby County:61,Preston North End:60,QPR:61,Portsmouth:60,Charlton Athletic:60,Cardiff City:60,Lincoln City:59,Bolton Wanderers:59' },
  { id: 'ENG3', name: 'LEAGUE ONE', short: 'LEAGUE ONE', country: 'ENGLAND', tier: 3, nat: 'en', clubs:
    'Leicester City:63,Oxford United:58,Luton Town:58,Huddersfield Town:57,Stockport County:56,Sheffield Wednesday:55,Wigan Athletic:55,Plymouth Argyle:55,' +
    'Wycombe Wanderers:55,Reading:54,Barnsley:54,Blackpool:53,Bradford City:53,Leyton Orient:53,Peterborough United:52,Mansfield Town:52,' +
    'Stevenage:52,Doncaster Rovers:52,AFC Wimbledon:51,MK Dons:51,Burton Albion:50,Bromley:50,Cambridge United:50,Notts County:50' },
  { id: 'ENG4', name: 'LEAGUE TWO', short: 'LEAGUE TWO', country: 'ENGLAND', tier: 4, nat: 'en', clubs:
    'Rotherham United:51,Exeter City:50,Port Vale:50,Northampton Town:49,Chesterfield:48,Walsall:48,Salford City:48,Swindon Town:47,' +
    'Grimsby Town:47,Gillingham:47,Crewe Alexandra:46,Bristol Rovers:46,Colchester United:45,Fleetwood Town:45,Shrewsbury Town:45,Oldham Athletic:45,' +
    'York City:45,Rochdale:45,Barnet:44,Tranmere Rovers:44,Crawley Town:44,Cheltenham Town:43,Newport County:42,Accrington Stanley:42' },
  { id: 'ESP1', name: 'LA LIGA', short: 'LA LIGA', country: 'SPAIN', tier: 1, nat: 'es', clubs:
    'Real Madrid:87,Barcelona:87,Atlético Madrid:83,Athletic Club:79,Villarreal:79,Real Betis:77,Real Sociedad:76,Valencia:74,' +
    'Celta Vigo:74,Sevilla:74,Osasuna:73,Rayo Vallecano:73,Getafe:72,Espanyol:72,Alavés:71,Elche:69,Levante:69,' +
    'Racing Santander:69,Deportivo La Coruña:69,Málaga:68' },
  { id: 'ESP2', name: 'LA LIGA 2', short: 'LA LIGA 2', country: 'SPAIN', tier: 2, nat: 'es', clubs:
    'Girona:67,Mallorca:67,Oviedo:66,Almería:65,Las Palmas:65,Granada:63,Sporting Gijón:63,Valladolid:63,Cádiz:62,Eibar:62,Leganés:62,' +
    'Castellón:62,Burgos:61,Albacete:60,Córdoba:60,Tenerife:60,Andorra:60,Eldense:58,Sabadell:58,Ceuta:57,Real Sociedad B:57,Celta Fortuna:56' },
  { id: 'ITA1', name: 'SERIE A', short: 'SERIE A', country: 'ITALY', tier: 1, nat: 'it', clubs:
    'Inter:85,Napoli:84,Juventus:82,Milan:82,Atalanta:80,Roma:80,Lazio:77,Fiorentina:77,Bologna:77,Como:76,' +
    'Torino:73,Udinese:72,Genoa:71,Sassuolo:71,Parma:70,Cagliari:70,Lecce:69,Venezia:69,Frosinone:68,Monza:68' },
  { id: 'ITA2', name: 'SERIE B', short: 'SERIE B', country: 'ITALY', tier: 2, nat: 'it', clubs:
    'Hellas Verona:66,Pisa:66,Cremonese:66,Palermo:66,Sampdoria:63,Modena:63,Empoli:63,Catanzaro:62,Cesena:61,Südtirol:61,' +
    'Padova:60,Avellino:60,Mantova:60,Juve Stabia:60,Benevento:60,Carrarese:59,Vicenza:59,Ascoli:59,Arezzo:58,Virtus Entella:58' },
  { id: 'GER1', name: 'BUNDESLIGA', short: 'BUNDESLIGA', country: 'GERMANY', tier: 1, nat: 'de', clubs:
    'Bayern Munich:87,Borussia Dortmund:82,Bayer Leverkusen:81,RB Leipzig:80,Eintracht Frankfurt:79,Stuttgart:78,Freiburg:76,Hoffenheim:75,' +
    "Borussia M'gladbach:74,Mainz:73,Werder Bremen:73,Union Berlin:72,Augsburg:72,Köln:71,Hamburg:71,Schalke 04:70,Elversberg:68,Paderborn:68" },
  { id: 'GER2', name: '2. BUNDESLIGA', short: '2. BUNDESLIGA', country: 'GERMANY', tier: 2, nat: 'de', clubs:
    'Wolfsburg:70,St. Pauli:68,Heidenheim:67,Hertha BSC:66,Hannover 96:65,VfL Bochum:64,Nürnberg:64,Kaiserslautern:64,Darmstadt 98:63,' +
    'Magdeburg:63,Holstein Kiel:63,Arminia Bielefeld:62,Karlsruher SC:62,Greuther Fürth:61,Eintracht Braunschweig:61,Dynamo Dresden:61,Energie Cottbus:59,VfL Osnabrück:59' },
  { id: 'FRA1', name: 'LIGUE 1', short: 'LIGUE 1', country: 'FRANCE', tier: 1, nat: 'fr', clubs:
    'Paris Saint-Germain:87,Marseille:80,Monaco:80,Lens:78,Lille:78,Lyon:78,Nice:75,Rennes:76,Strasbourg:75,' +
    'Brest:73,Toulouse:72,Paris FC:70,Auxerre:70,Angers:69,Le Havre:69,Lorient:69,Troyes:68,Le Mans:67' },
  { id: 'FRA2', name: 'LIGUE 2', short: 'LIGUE 2', country: 'FRANCE', tier: 2, nat: 'fr', clubs:
    'Nantes:66,Saint-Étienne:66,Montpellier:64,Metz:64,Reims:64,Red Star:60,Guingamp:60,Pau:59,Annecy:59,Dunkerque:59,Clermont:59,' +
    'Nancy:58,Laval:58,Rodez:58,Grenoble:58,Boulogne:57,Dijon:57,Sochaux:57' },
  { id: 'NED1', name: 'EREDIVISIE', short: 'EREDIVISIE', country: 'NETHERLANDS', tier: 1, nat: 'nl', clubs:
    'PSV:77,Feyenoord:75,Ajax:74,AZ Alkmaar:72,Twente:69,Utrecht:68,N.E.C.:67,Go Ahead Eagles:65,Heerenveen:65,Groningen:64,' +
    'Sparta Rotterdam:63,Fortuna Sittard:63,PEC Zwolle:62,Excelsior:61,Telstar:60,Cambuur:60,ADO Den Haag:60,Willem II:59' },
  { id: 'NED2', name: 'EERSTE DIVISIE', short: 'EERSTE DIV', country: 'NETHERLANDS', tier: 2, nat: 'nl', clubs:
    'NAC Breda:59,Heracles Almelo:59,Volendam:58,Almere City:56,De Graafschap:55,Jong Ajax:55,Jong PSV:55,Vitesse:54,Roda JC:54,RKC Waalwijk:53,' +
    'Jong AZ:53,Emmen:52,Den Bosch:52,Dordrecht:51,FC Eindhoven:51,VVV-Venlo:51,Jong Utrecht:51,Helmond Sport:50,MVV Maastricht:50,TOP Oss:49' },
  { id: 'POR1', name: 'PRIMEIRA LIGA', short: 'PRIMEIRA', country: 'PORTUGAL', tier: 1, nat: 'pt', clubs:
    'Sporting CP:79,Benfica:79,Porto:78,Braga:72,Vitória Guimarães:66,Famalicão:64,Gil Vicente:62,Estoril:62,Moreirense:60,Santa Clara:59,' +
    'Arouca:58,Rio Ave:58,Nacional:58,Casa Pia:57,Estrela Amadora:56,Alverca:55,Marítimo:54,Académico de Viseu:53' },
  { id: 'POR2', name: 'LIGA PORTUGAL 2', short: 'LIGA PT 2', country: 'PORTUGAL', tier: 2, nat: 'pt', clubs:
    'Torreense:60,Tondela:51,AVS:50,Vizela:50,Porto B:50,Benfica B:50,União de Leiria:49,Farense:49,Sporting CP B:49,Chaves:48,' +
    'Feirense:48,Portimonense:48,Leixões:47,Académica:47,Penafiel:46,Lusitânia Lourosa:45,Felgueiras:44,Amarante:43' }
];

// Promotion and relegation: how many clubs swap between each pair of divisions
var SWAPS = [ ['ENG1', 'ENG2', 3], ['ENG2', 'ENG3', 3], ['ENG3', 'ENG4', 4],
  ['ESP1', 'ESP2', 3], ['ITA1', 'ITA2', 3], ['GER1', 'GER2', 3], ['FRA1', 'FRA2', 3], ['NED1', 'NED2', 3], ['POR1', 'POR2', 2] ];
// Reserve sides can't be promoted or play in the cup
var RESERVES = ['Real Sociedad B', 'Celta Fortuna', 'Jong Ajax', 'Jong PSV', 'Jong AZ', 'Jong Utrecht', 'Porto B', 'Benfica B', 'Sporting CP B'];

var NAMES = {
  pt: { f: 'João,Diogo,Rafael,Tiago,Gonçalo,Rúben,Nuno,Ricardo,Bruno,André,Pedro,Francisco,Vasco,Rodrigo,Miguel,Fábio,Hugo,Leandro', l: 'Silva,Santos,Ferreira,Pereira,Oliveira,Costa,Rodrigues,Martins,Sousa,Fernandes,Gonçalves,Gomes,Lopes,Marques,Alves,Almeida,Ribeiro,Pinto,Carvalho,Teixeira' },
  nl: { f: 'Daan,Sem,Lucas,Milan,Thijs,Jesse,Bram,Ruben,Stijn,Joris,Wout,Niels,Sander,Bas,Kevin,Jens,Lars,Tim,Joost,Dries', l: 'de Jong,Jansen,de Vries,van den Berg,Bakker,Visser,Smit,Meijer,Mulder,de Boer,Bos,Vos,Peters,Hendriks,Dekker,Willems,Maes,Peeters,Claes,Wouters' },
  tr: { f: 'Emre,Burak,Mert,Can,Kerem,Arda,Yusuf,Ozan,Cenk,Hakan,Serkan,Onur,Baris,Umut,Tolga,Kaan,Efe,Oguz', l: 'Yilmaz,Kaya,Demir,Sahin,Celik,Yildiz,Ozturk,Aydin,Arslan,Dogan,Kilic,Aslan,Korkmaz,Ozdemir,Kurt,Erdogan,Polat,Tekin' },
  nd: { f: 'Magnus,Erik,Lars,Anders,Jonas,Mikkel,Oskar,Emil,Kristian,Henrik,Sander,Mathias,Viktor,Aksel,Jesper,Rasmus,Eero,Niko', l: 'Hansen,Johansen,Olsen,Larsen,Andersen,Nielsen,Pedersen,Berg,Lindqvist,Karlsson,Nilsson,Eriksson,Holm,Dahl,Strand,Virtanen,Korhonen,Lund' },
  sl: { f: 'Luka,Marko,Ivan,Petr,Tomas,Jakub,Filip,Nikola,Stefan,Dmytro,Andriy,Mateusz,Kamil,Bogdan,Andrei,Gergő,Ádám,Aleksandar,Davit,Arman,Elvin,Lukas,Dominik,Milan', l: 'Novak,Horvat,Kovac,Petrovic,Jovanovic,Nowak,Kowalski,Dvorak,Svoboda,Popescu,Ionescu,Nagy,Szabo,Shevchenko,Bondarenko,Kravets,Ivanov,Dimitrov,Kuznetsov,Babic,Hodzic,Beridze,Aliyev,Mammadov,Petrosyan' },
  gr: { f: 'Giorgos,Kostas,Nikos,Dimitris,Yannis,Christos,Panagiotis,Vasilis,Stelios,Andreas,Petros,Manolis', l: 'Papadopoulos,Papadakis,Georgiou,Nikolaidis,Pappas,Konstantinou,Christodoulou,Karagiannis,Vlachos,Angelou,Ioannou,Mavros' },
  en: { f: 'Jack,Harry,Charlie,George,Oliver,James,Tom,Sam,Ben,Joe,Dan,Luke,Josh,Ryan,Callum,Lewis,Jordan,Kyle,Jamie,Liam,Connor,Mason,Reece,Alfie,Billy,Archie,Kieran,Nathan,Max,Ollie,Danny,Lee,Scott,Ashley,Mark,Jake,Tyler,Leon,Dean,Marcus',
        l: 'Smith,Jones,Taylor,Brown,Williams,Wilson,Johnson,Davies,Robinson,Wright,Thompson,Evans,Walker,White,Roberts,Green,Hall,Wood,Jackson,Clarke,Hughes,Edwards,Turner,Hill,Moore,Cooper,Ward,Morris,King,Watson,Harrison,Morgan,Baker,Shaw,Bell,Barnes,Kelly,Cole,Hart,Mills,Lowe,Fletcher,Webb,Pearce,Butler,Dixon,Holmes,Kane,Bennett,Carter' },
  es: { f: 'Pablo,Sergio,Alejandro,Javier,Dani,Carlos,Álvaro,Iker,Raúl,Marcos,Diego,Adrián,Rubén,Hugo,Mario,Jorge,Óscar,Nacho,Pedro,Gonzalo,Unai,Mikel,Borja,Fran,Isco',
        l: 'García,Fernández,González,Rodríguez,López,Martínez,Sánchez,Pérez,Gómez,Martín,Jiménez,Ruiz,Hernández,Díaz,Moreno,Álvarez,Muñoz,Romero,Navarro,Torres,Domínguez,Vázquez,Ramos,Gil,Serrano,Molina,Ortega,Castro,Rubio,Iglesias' },
  it: { f: 'Marco,Luca,Andrea,Matteo,Lorenzo,Alessandro,Davide,Federico,Simone,Francesco,Riccardo,Giorgio,Stefano,Nicolò,Gianluca,Fabio,Paolo,Daniele,Antonio,Ciro,Manuel,Emanuele,Filippo,Mattia,Tommaso',
        l: 'Rossi,Russo,Ferrari,Esposito,Bianchi,Romano,Colombo,Ricci,Marino,Greco,Bruno,Gallo,Conti,De Luca,Mancini,Costa,Giordano,Rizzo,Lombardi,Moretti,Barbieri,Fontana,Santoro,Mariani,Rinaldi,Caruso,Ferri,Galli,Leone,Serra' },
  de: { f: 'Lukas,Leon,Felix,Jonas,Max,Paul,Niklas,Tim,Jan,Florian,Kai,Julian,Marco,Timo,Leroy,Thomas,Mats,Benedikt,Robin,Kevin,Joshua,Nico,Maximilian,Lennart,Tobias',
        l: 'Müller,Schmidt,Schneider,Fischer,Weber,Meyer,Wagner,Becker,Schulz,Hoffmann,Koch,Richter,Klein,Wolf,Schröder,Neumann,Schwarz,Braun,Zimmermann,Krüger,Hartmann,Lange,Werner,Krause,Lehmann,Köhler,Maier,Fuchs,Brandt,Vogel' },
  fr: { f: 'Hugo,Lucas,Théo,Antoine,Kylian,Ousmane,Jules,Benjamin,Raphaël,Adrien,Mathis,Lucas,Kingsley,Aurélien,Eduardo,Randal,Marcus,Warren,Youssouf,Maxence,Corentin,Clément,Rayan,Bradley,Dayot',
        l: 'Martin,Bernard,Dubois,Thomas,Robert,Richard,Petit,Durand,Leroy,Moreau,Simon,Laurent,Lefebvre,Michel,Garcia,David,Bertrand,Roux,Vincent,Fournier,Morel,Girard,André,Mercier,Dupont,Lambert,Bonnet,François,Martinez,Diallo' },
  xx: { f: 'João,Bruno,Rafael,Gabriel,Thiago,Mohamed,Ibrahim,Moussa,Viktor,Andrej,Luka,Mateo,Enzo,Julián,Takumi,Kenji,Christian,Rasmus,Dominik,Piotr,Yassine,Sadio,Emil,Joel,Lars,Stefan,Nikola,Kwame,Oscar,Felipe',
        l: 'Silva,Santos,Costa,Pereira,Oliveira,Souza,Traoré,Diallo,Mendy,Koné,Novak,Kovač,Petrović,Jovanović,Horvat,Acosta,Benítez,Sosa,Tanaka,Suzuki,Nakamura,Larsen,Nielsen,Hansen,Berg,Lund,Nowak,Wiśniewski,Mensah,Boateng' }
};
