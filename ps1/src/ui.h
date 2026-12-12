/* Screen flow shared by every platform. A platform supplies the 4 functions below. */
#ifndef UI_H
#define UI_H
#include "game.h"
enum { BTN_UP = 1, BTN_DOWN = 2, BTN_LEFT = 4, BTN_RIGHT = 8, BTN_X = 16 /*select*/, BTN_O = 32 /*back*/, BTN_START = 64, BTN_TRI = 128 /*save*/ };
void plat_clear(void);
void plat_print(const char *line);          /* one line of text, appended */
int  plat_buttons(void);                    /* returns newly pressed buttons, blocks one frame */
int  plat_save(const void *data, unsigned n);   /* returns 1 ok */
int  plat_load(void *data, unsigned n);         /* returns 1 ok */
void plat_wait_frames(int n);
void ui_run(void);                          /* never returns on PS1 */
#endif
