#include <stdio.h>
#include <string.h>
#include "ui.h"
static Game G; static char ln[48];
static int menu_pick(const char *title, int n, const char *(*label)(int), int start) {
    int cur = start, top = 0, b, i;
    for (;;) {
        plat_clear(); plat_print(title); plat_print("");
        if (cur < top) top = cur; if (cur > top + 15) top = cur - 15;
        for (i = top; i < n && i < top + 16; i++) { snprintf(ln, sizeof ln, "%c %s", i == cur ? '>' : ' ', label(i)); plat_print(ln); }
        b = plat_buttons();
        if (b & BTN_UP) cur = cur ? cur - 1 : n - 1; if (b & BTN_DOWN) cur = cur < n - 1 ? cur + 1 : 0;
        if (b & (BTN_X | BTN_START)) return cur; if (b & BTN_O) return -1;
    }
}
static const char *club_label(int i) { return CLUB_NAME[i]; }
static const char *main_label(int i) { static const char *t[] = {"PLAY NEXT MATCH", "LEAGUE TABLE", "SQUAD / SWAP PLAYERS", "FORMATION", "SAVE GAME", "NEW GAME"}; return t[i]; }
static const char *form_label(int i) { return FORMATION_NAME[i]; }
static const char *POSN[] = {"GK", "DF", "MF", "FW"};

static void show_table(void) {
    int o[NCLUBS], i; g_sorted_table(&G, o); plat_clear(); plat_print("POS CLUB            P  W  D  L  GD PTS");
    for (i = 0; i < NCLUBS; i++) { const Row *r = &G.table[o[i]];
        snprintf(ln, sizeof ln, "%c%2d %-15.15s %2d %2d %2d %2d %3d %3d", o[i] == G.club ? '>' : ' ', i + 1, CLUB_NAME[o[i]], r->pld, r->w, r->d, r->l, r->gf - r->ga, r->pts); plat_print(ln); }
    plat_print(""); plat_print("O = BACK"); while (!(plat_buttons() & (BTN_O | BTN_X | BTN_START))) {}
}
static const char *sq_label(int i) { static char b[40], nm[16]; const Player *p = &G.squad[G.club].p[i]; g_player_name(p, nm);
    snprintf(b, sizeof b, "%s%-15s %s %2d %s", i == 11 ? "SUBS " : "", nm, POSN[p->pos], p->rating, p->fitness < 70 ? "TIRED" : ""); return b; }
static void squad_screen(void) {
    int a = menu_pick("SQUAD - PICK PLAYER", SQUAD, sq_label, 0), b;
    while (a >= 0) { b = menu_pick("SWAP WITH...", SQUAD, sq_label, a); if (b >= 0 && b != a) g_swap(&G, a, b); a = menu_pick("SQUAD - PICK PLAYER", SQUAD, sq_label, a); }
}
static void play_match(void) {
    Match m; int i, min, shown = 0, hg = 0, ag = 0, fg;
    if (g_finished(&G)) { plat_clear(); plat_print("SEASON OVER"); plat_wait_frames(120); return; }
    g_play_round(&G, &m); (void)fg; plat_buttons();
    { int ug = 0; (void)ug; }
    /* the user's match was recorded in m; replay its events minute by minute */
    for (min = 1; min <= 90; min += 1) {
        while (shown < m.nev && m.ev[shown].minute <= min) {
            const Event *e = &m.ev[shown++]; if (e->type == EV_GOAL) { if (e->side) ag++; else hg++; } }
        plat_clear(); snprintf(ln, sizeof ln, "%s %d - %d %s", CLUB_NAME[m.home], hg, ag, CLUB_NAME[m.away]); plat_print(ln);
        snprintf(ln, sizeof ln, "MINUTE %d   (X = SKIP)", min); plat_print(ln); plat_print("");
        for (i = 0; i < shown; i++) { const Event *e = &m.ev[i]; char nm[16]; static const char *T[] = {"GOAL!", "SAVED", "MISSED", "YELLOW", "INJURY"};
            if (e->type == EV_MISS || e->type == EV_SAVE) continue;
            g_player_name(&G.squad[e->side ? m.away : m.home].p[e->who], nm);
            snprintf(ln, sizeof ln, "%2d' %s %s (%.3s)", e->minute, T[e->type], nm, CLUB_NAME[e->side ? m.away : m.home]); plat_print(ln); }
        plat_wait_frames(2); if (plat_buttons() & BTN_X) min = 90;
    }
    plat_clear(); snprintf(ln, sizeof ln, "FULL TIME  %s %d - %d %s", CLUB_NAME[m.home], m.hg, m.ag, CLUB_NAME[m.away]); plat_print(ln);
    plat_print(""); plat_print("X = CONTINUE"); while (!(plat_buttons() & (BTN_X | BTN_START))) {}
    show_table();
}
static void do_save(void) {
    static unsigned char buf[sizeof(Game)]; unsigned n = g_serialize(&G, buf, sizeof buf);
    plat_clear(); plat_print(n && plat_save(buf, n) ? "SAVED TO MEMORY CARD" : "SAVE FAILED - CHECK CARD"); plat_wait_frames(90);
}
void ui_run(void) {
    static unsigned char buf[sizeof(Game)]; int c, m;
    for (;;) {
        int has = plat_load(buf, sizeof buf) && g_deserialize(&G, buf, sizeof buf);
        plat_clear(); plat_print("FOOTBALL MANAGER"); plat_print("PREMIER LEAGUE EDITION"); plat_print("");
        plat_print(has ? "START = CONTINUE SAVED GAME" : ""); plat_print("X = NEW GAME");
        for (;;) { int b = plat_buttons(); if ((b & BTN_START) && has) goto play; if (b & BTN_X) break; }
        c = menu_pick("CHOOSE YOUR CLUB", NCLUBS, club_label, 0); if (c < 0) continue;
        g_new(&G, 20260101u + (unsigned)c * 977u + (unsigned)plat_buttons(), c);
    play:
        for (;;) {
            snprintf(ln, sizeof ln, "%s  ROUND %d/%d", CLUB_NAME[G.club], G.round + 1 > ROUNDS ? ROUNDS : G.round + 1, ROUNDS);
            m = menu_pick(ln, 6, main_label, 0); if (m < 0) continue;
            if (m == 0) play_match(); else if (m == 1) show_table(); else if (m == 2) squad_screen();
            else if (m == 3) { int f = menu_pick("FORMATION", 3, form_label, G.formation); if (f >= 0) g_set_formation(&G, f); }
            else if (m == 4) do_save(); else break;
        }
    }
}
