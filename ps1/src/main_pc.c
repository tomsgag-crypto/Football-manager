/* PC test platform: type letters + Enter. w/s=up/down a/d=left/right x=select o=back p=start t=save */
#include <stdio.h>
#include <stdlib.h>
#include "ui.h"
static int lines;
void plat_clear(void) { if (lines) puts("-----------------------------"); lines = 0; }
void plat_print(const char *l) { puts(l); lines++; }
int plat_buttons(void) { int c = getchar(); if (c == EOF) exit(0); switch (c) { case 'w': return BTN_UP; case 's': return BTN_DOWN; case 'a': return BTN_LEFT; case 'd': return BTN_RIGHT;
    case 'x': return BTN_X; case 'o': return BTN_O; case 'p': return BTN_START; case 't': return BTN_TRI; } return 0; }
int plat_save(const void *d, unsigned n) { FILE *f = fopen("fm.sav", "wb"); if (!f) return 0; fwrite(d, 1, n, f); fclose(f); return 1; }
int plat_load(void *d, unsigned n) { FILE *f = fopen("fm.sav", "rb"); size_t r; if (!f) return 0; r = fread(d, 1, n, f); fclose(f); return r == n; }
void plat_wait_frames(int n) { (void)n; }
int main(void) { ui_run(); return 0; }
