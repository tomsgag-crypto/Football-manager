/* Football Manager PS1 - portable game core (no platform code in here) */
#ifndef GAME_H
#define GAME_H
#include "clubs.h"
#define SQUAD 16
#define ROUNDS 38
#define MAXEV 24
#define SAVE_MAGIC 0x464D5031u /* FMP1 */

enum { POS_GK, POS_DF, POS_MF, POS_FW };
enum { EV_GOAL, EV_SAVE, EV_MISS, EV_YELLOW, EV_INJURY };

typedef struct { unsigned char pos, rating, surname, inits, fitness, injured, goals; } Player;
typedef struct { Player p[SQUAD]; } Squad; /* p[0..10] are the starting XI */
typedef struct { short minute; unsigned char type, side, who; } Event; /* side 0=home 1=away */
typedef struct { unsigned char home, away, hg, ag, nev; Event ev[MAXEV]; } Match;
typedef struct { unsigned char pld, w, d, l, gf, ga, pts; } Row;

typedef struct {
    unsigned int magic, seed, rng;
    unsigned char club, formation, round, started;
    Squad squad[NCLUBS];
    Row table[NCLUBS];
    unsigned char fix[ROUNDS][NCLUBS / 2][2]; /* [round][game] = {home, away} */
    unsigned char pcount, _pad[3];
    unsigned int check;
} Game;

extern const char *SURNAME[]; extern const int NSURNAME;
extern const char *FORMATION_NAME[3];

void g_new(Game *g, unsigned int seed, int club);
int  g_finished(const Game *g);
void g_set_formation(Game *g, int f);
void g_swap(Game *g, int a, int b);                 /* swap two players in your squad */
void g_player_name(const Player *p, char *out);      /* e.g. "J SMITH" */
int  g_find_user_game(const Game *g, int round);     /* index into fix[round] or -1 */
void g_play_match(Game *g, int home, int away, Match *m); /* simulate + record events (no table update) */
void g_play_round(Game *g, Match *user_match);       /* plays every game, updates table, advances round */
void g_sorted_table(const Game *g, int *order);
unsigned int g_serialize(Game *g, unsigned char *buf, unsigned int cap);
int  g_deserialize(Game *g, const unsigned char *buf, unsigned int len);
#endif
