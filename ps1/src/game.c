#include <string.h>
#include "game.h"

const char *SURNAME[] = {"SMITH","JONES","TAYLOR","BROWN","WILSON","EVANS","WALKER","WRIGHT","ROBSON","HALL","GREEN","WOOD",
 "CLARKE","HUGHES","EDWARDS","COLE","BELL","SHAW","COOK","BAKER","PARKER","MORGAN","BENNETT","GRAY","PRICE","FOX","WARD",
 "HUNT","MASON","KING","LEWIS","PALMER","REID","DIXON","HAYES","FORD","NASH","STONE","BURNS","WEBB","LOWE","KANE","RICE",
 "SILVA","DIAZ","MARTIN","COSTA","LOPEZ","MULLER","ROSSI","DIALLO","OKAFOR","JENSEN","KOVAC","MENDES","SOUZA","TOURE"};
const int NSURNAME = sizeof(SURNAME) / sizeof(SURNAME[0]);
const char *FORMATION_NAME[3] = {"4-4-2", "4-3-3", "5-3-2"};

static unsigned int rnd(Game *g) { unsigned int x = g->rng; x ^= x << 13; x ^= x >> 17; x ^= x << 5; return g->rng = x; }
static int rn(Game *g, int n) { return (int)(rnd(g) % (unsigned)n); }

/* 1 GK, 5 DF, 5 MF, 4 FW, 1 spare GK. XI chosen by formation. */
static const unsigned char LAYOUT[SQUAD] = {POS_GK,POS_DF,POS_DF,POS_DF,POS_DF,POS_MF,POS_MF,POS_MF,POS_MF,POS_FW,POS_FW,
                                            POS_GK,POS_DF,POS_MF,POS_FW,POS_FW};
static const unsigned char FORM[3][3] = {{4,4,2},{4,3,3},{5,3,2}};

static void pick_xi(Squad *s, int f) {
    /* stable-sort by position group then rating so p[0..10] is a valid XI for the formation */
    int need[4] = {1, FORM[f][0], FORM[f][1], FORM[f][2]};
    Squad out; int n = 0, i, pos, best, k;
    unsigned char used[SQUAD]; memset(used, 0, sizeof used);
    for (pos = 0; pos < 4; pos++)
        for (k = 0; k < need[pos]; k++) {
            best = -1;
            for (i = 0; i < SQUAD; i++)
                if (!used[i] && s->p[i].pos == pos && !s->p[i].injured && (best < 0 || s->p[i].rating > s->p[best].rating)) best = i;
            if (best < 0) for (i = 0; i < SQUAD; i++) if (!used[i] && (best < 0 || s->p[i].rating > s->p[best].rating)) best = i;
            used[best] = 1; out.p[n++] = s->p[best];
        }
    for (i = 0; i < SQUAD; i++) if (!used[i]) out.p[n++] = s->p[i];
    *s = out;
}

void g_new(Game *g, unsigned int seed, int club) {
    int c, i, r, n = NCLUBS;
    memset(g, 0, sizeof *g);
    g->magic = SAVE_MAGIC; g->seed = seed; g->rng = seed ? seed : 1; g->club = (unsigned char)club; g->started = 1;
    for (c = 0; c < NCLUBS; c++) {
        for (i = 0; i < SQUAD; i++) {
            Player *p = &g->squad[c].p[i];
            int base = CLUB_STR[c] + (i < 11 ? 2 : -7) + rn(g, 9) - 4;
            p->pos = LAYOUT[i]; p->rating = (unsigned char)(base < 35 ? 35 : base > 95 ? 95 : base);
            p->surname = (unsigned char)rn(g, NSURNAME); p->inits = (unsigned char)('A' + rn(g, 26)); p->fitness = 100;
        }
        pick_xi(&g->squad[c], 0);
    }
    /* circle-method double round robin */
    {
        int t[NCLUBS]; for (i = 0; i < n; i++) t[i] = i;
        for (r = 0; r < n - 1; r++) {
            for (i = 0; i < n / 2; i++) {
                int a = t[i], b = t[n - 1 - i];
                if ((r + i) & 1) { int x = a; a = b; b = x; }
                g->fix[r][i][0] = (unsigned char)a; g->fix[r][i][1] = (unsigned char)b;
                g->fix[r + n - 1][i][0] = (unsigned char)b; g->fix[r + n - 1][i][1] = (unsigned char)a;
            }
            { int last = t[n - 1]; for (i = n - 1; i > 1; i--) t[i] = t[i - 1]; t[1] = last; }
        }
    }
}

int g_finished(const Game *g) { return g->round >= ROUNDS; }

void g_set_formation(Game *g, int f) { g->formation = (unsigned char)f; pick_xi(&g->squad[g->club], f); }

void g_swap(Game *g, int a, int b) { Player t = g->squad[g->club].p[a]; g->squad[g->club].p[a] = g->squad[g->club].p[b]; g->squad[g->club].p[b] = t; }

void g_player_name(const Player *p, char *out) {
    const char *s = SURNAME[p->surname]; int k = 0;
    out[k++] = (char)p->inits; out[k++] = ' ';
    while (*s && k < 14) out[k++] = *s++;
    out[k] = 0;
}

int g_find_user_game(const Game *g, int round) {
    int i; if (round >= ROUNDS) return -1;
    for (i = 0; i < NCLUBS / 2; i++) if (g->fix[round][i][0] == g->club || g->fix[round][i][1] == g->club) return i;
    return -1;
}

/* Team strengths from the XI. Out-of-position / low fitness is simply reflected in rating. */
static void strengths(const Squad *s, int *att, int *mid, int *def, int *gk) {
    int i, a = 0, m = 0, d = 0, na = 0, nm = 0, nd = 0; *gk = s->p[0].rating;
    for (i = 1; i < 11; i++) {
        int r = s->p[i].rating * (50 + s->p[i].fitness / 2) / 100;
        if (s->p[i].pos == POS_FW) { a += r; na++; } else if (s->p[i].pos == POS_MF) { m += r; nm++; } else { d += r; nd++; }
    }
    *att = na ? a / na : 50; *mid = nm ? m / nm : 50; *def = nd ? d / nd : 50;
}

static void add_ev(Match *m, int min, int type, int side, int who) {
    if (m->nev < MAXEV) { Event *e = &m->ev[m->nev++]; e->minute = (short)min; e->type = (unsigned char)type; e->side = (unsigned char)side; e->who = (unsigned char)who; }
}

void g_play_match(Game *g, int home, int away, Match *m) {
    int min, side, att[2], mid[2], def[2], gk[2], i;
    memset(m, 0, sizeof *m); m->home = (unsigned char)home; m->away = (unsigned char)away;
    strengths(&g->squad[home], &att[0], &mid[0], &def[0], &gk[0]);
    strengths(&g->squad[away], &att[1], &mid[1], &def[1], &gk[1]);
    att[0] += 2; mid[0] += 2; /* home advantage */
    for (min = 1; min <= 90; min++) {
        int share = 50 + (mid[0] - mid[1]) * 2; if (share < 25) share = 25; if (share > 75) share = 75;
        for (side = 0; side < 2; side++) {
            int s = side ? 100 - share : share, o = 1 - side, q;
            if (rn(g, 1000) >= s * 2 + 40 - 0) continue;       /* ~ one chance a team every 9 min on average */
            if (rn(g, 100) >= 55) continue;
            q = att[side] - def[o];                             /* chance quality */
            {   /* who shoots: weighted to forwards, then mids, then defenders */
                int pick = rn(g, 100), who = pick < 55 ? 8 + rn(g, 3) : pick < 90 ? 4 + rn(g, 4) : 1 + rn(g, 4);
                int pg = 18 + q / 2 - (gk[o] - 70) / 2 + (g->squad[side ? away : home].p[who].rating - 70) / 3;
                int r = rn(g, 100);
                int club = side ? away : home;
                if (r < pg) { add_ev(m, min, EV_GOAL, side, who); if (side) m->ag++; else m->hg++; g->squad[club].p[who].goals++; }
                else if (r < pg + 25) add_ev(m, min, EV_SAVE, side, who);
                else add_ev(m, min, EV_MISS, side, who);
            }
        }
        if (rn(g, 1000) < 11) { int sd = rn(g, 2); add_ev(m, min, EV_YELLOW, sd, 1 + rn(g, 10)); }
    }
    (void)i;
}

static void record(Game *g, const Match *m) {
    Row *h = &g->table[m->home], *a = &g->table[m->away];
    h->pld++; a->pld++; h->gf += m->hg; h->ga += m->ag; a->gf += m->ag; a->ga += m->hg;
    if (m->hg > m->ag) { h->w++; h->pts += 3; a->l++; } else if (m->hg < m->ag) { a->w++; a->pts += 3; h->l++; }
    else { h->d++; a->d++; h->pts++; a->pts++; }
}

void g_play_round(Game *g, Match *user_match) {
    int i, ug = g_find_user_game(g, g->round);
    if (g_finished(g)) return;
    for (i = 0; i < NCLUBS / 2; i++) {
        Match m; g_play_match(g, g->fix[g->round][i][0], g->fix[g->round][i][1], &m);
        record(g, &m); if (i == ug && user_match) *user_match = m;
    }
    { int c; for (c = 0; c < NCLUBS; c++) { int j; for (j = 0; j < SQUAD; j++) { Player *p = &g->squad[c].p[j];
        p->fitness = (unsigned char)(j < 11 ? (p->fitness > 8 ? p->fitness - 8 : 0) : (p->fitness < 95 ? p->fitness + 5 : 100));
        if (j < 11 && p->fitness < 100) p->fitness = (unsigned char)(p->fitness + 6 > 100 ? 100 : p->fitness + 6); } } }
    g->round++;
}

void g_sorted_table(const Game *g, int *o) {
    int i, j; for (i = 0; i < NCLUBS; i++) o[i] = i;
    for (i = 1; i < NCLUBS; i++) { int c = o[i];
        for (j = i - 1; j >= 0; j--) { const Row *x = &g->table[o[j]], *y = &g->table[c];
            int xs = x->pts * 10000 + (x->gf - x->ga + 200) * 100 + x->gf, ys = y->pts * 10000 + (y->gf - y->ga + 200) * 100 + y->gf;
            if (xs >= ys) break; o[j + 1] = o[j]; }
        o[j + 1] = c; }
}

static unsigned int checksum(const unsigned char *b, unsigned int n) { unsigned int h = 2166136261u; while (n--) h = (h ^ *b++) * 16777619u; return h; }

unsigned int g_serialize(Game *g, unsigned char *buf, unsigned int cap) {
    if (cap < sizeof(Game)) return 0;
    g->check = 0; g->check = checksum((const unsigned char *)g, sizeof(Game));
    memcpy(buf, g, sizeof(Game)); return sizeof(Game);
}

int g_deserialize(Game *g, const unsigned char *buf, unsigned int len) {
    Game t; unsigned int c;
    if (len < sizeof(Game)) return 0;
    memcpy(&t, buf, sizeof t); c = t.check; t.check = 0;
    if (t.magic != SAVE_MAGIC || checksum((const unsigned char *)&t, sizeof t) != c) return 0;
    t.check = c; *g = t; return 1;
}
