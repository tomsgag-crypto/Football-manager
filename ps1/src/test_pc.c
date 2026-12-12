#include <stdio.h>
#include <string.h>
#include "game.h"
int main(void) {
    Game g, h; static unsigned char buf[sizeof(Game)]; int s, r, i, goals = 0, shots = 0, games = 0, order[NCLUBS];
    long totalpts_top = 0, seasons = 40; long champs[NCLUBS] = {0};
    for (s = 0; s < seasons; s++) {
        g_new(&g, 1234u + s * 7919u, 0);
        for (r = 0; r < ROUNDS; r++) { Match m; g_play_round(&g, &m); }
        for (i = 0; i < NCLUBS; i++) { goals += g.table[i].gf; games += g.table[i].pld; }
        g_sorted_table(&g, order); champs[order[0]]++; totalpts_top += g.table[order[0]].pts;
    }
    printf("goals per match %.2f, avg champion pts %.1f\n", goals / (double)games, totalpts_top / (double)seasons);
    printf("titles over %ld seasons: Arsenal %ld, Man City %ld, Hull %ld\n", seasons, champs[0], champs[2], champs[19]);
    /* fixtures sanity: every club plays 19 home and 19 away, each pairing twice */
    g_new(&g, 99, 4); { int home[NCLUBS] = {0}, pair[NCLUBS][NCLUBS]; memset(pair, 0, sizeof pair);
        for (r = 0; r < ROUNDS; r++) { int seen[NCLUBS] = {0}; for (i = 0; i < 10; i++) { int a = g.fix[r][i][0], b = g.fix[r][i][1]; home[a]++; pair[a][b]++; if (seen[a]++ || seen[b]++) { puts("FIXTURE CLASH"); return 1; } } }
        for (i = 0; i < NCLUBS; i++) if (home[i] != 19) { puts("HOME COUNT BAD"); return 1; }
        for (i = 0; i < NCLUBS; i++) for (s = 0; s < NCLUBS; s++) if (i != s && pair[i][s] != 1) { puts("PAIR BAD"); return 1; }
        puts("fixtures ok"); }
    g_play_round(&g, NULL); g_set_formation(&g, 1);
    printf("save bytes %u\n", g_serialize(&g, buf, sizeof buf));
    if (!g_deserialize(&h, buf, sizeof buf) || h.round != g.round || memcmp(&h.table, &g.table, sizeof g.table)) { puts("SAVE BAD"); return 1; }
    buf[100] ^= 1; if (g_deserialize(&h, buf, sizeof buf)) { puts("CORRUPT NOT DETECTED"); return 1; }
    puts("save ok"); (void)shots; return 0;
}
