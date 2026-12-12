/* PlayStation 1 platform layer for PSn00bSDK.  COMPILES against the real PSn00bSDK headers; final executable not yet produced or run - written from the SDK's
   hello-world / pad examples. Expect small API fixes on first build. Memory card saving is a stub. */
#include <stdio.h>
#include <string.h>
#include <sys/types.h>
#include <psxgpu.h>
#include <psxapi.h>
#include <psxpad.h>
#include "ui.h"

static unsigned char pad0[34], pad1[34];
static char screen[2048]; static int prev;

void plat_clear(void) { screen[0] = 0; }
void plat_print(const char *l) { strncat(screen, l, sizeof screen - strlen(screen) - 2); strcat(screen, "\n"); }
static void present(void) { FntPrint(-1, "%s", screen); FntFlush(-1); DrawSync(0); VSync(0); }
int plat_buttons(void) {
    PADTYPE *p = (PADTYPE *)pad0; int now = 0, newp;
    present();
    if (p->stat == 0) { unsigned short b = (unsigned short)~p->btn; /* active low */
        if (b & PAD_UP) now |= BTN_UP; if (b & PAD_DOWN) now |= BTN_DOWN; if (b & PAD_LEFT) now |= BTN_LEFT; if (b & PAD_RIGHT) now |= BTN_RIGHT;
        if (b & PAD_CROSS) now |= BTN_X; if (b & PAD_CIRCLE) now |= BTN_O; if (b & PAD_START) now |= BTN_START; if (b & PAD_TRIANGLE) now |= BTN_TRI; }
    newp = now & ~prev; prev = now; return newp;
}
void plat_wait_frames(int n) { while (n-- > 0) present(); }
int plat_save(const void *d, unsigned n) { (void)d; (void)n; return 0; } /* TODO: memory card via BIOS _card_write */
int plat_load(void *d, unsigned n) { (void)d; (void)n; return 0; }

int main(void) {
    DISPENV disp; DRAWENV draw;
    ResetGraph(0);
    SetDefDispEnv(&disp, 0, 0, 320, 240); SetDefDrawEnv(&draw, 0, 0, 320, 240);
    setRGB0(&draw, 0, 0, 40); draw.isbg = 1; PutDispEnv(&disp); PutDrawEnv(&draw); SetDispMask(1);
    FntLoad(960, 0); FntOpen(8, 8, 304, 224, 0, 2048);
    InitPAD(pad0, 34, pad1, 34); StartPAD(); ChangeClearPAD(0);
    ui_run(); return 0;
}
