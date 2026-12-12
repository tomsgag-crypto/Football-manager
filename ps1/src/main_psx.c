/* PlayStation 1 platform layer for PSn00bSDK.  COMPILES against the real PSn00bSDK headers; final executable not yet produced or run - written from the SDK's
   hello-world / pad examples. Expect small API fixes on first build. Memory card saving uses the BIOS file API (untested). */
#include <stdio.h>
#include <string.h>
#include <sys/types.h>
#include <psxgpu.h>
#include <psxapi.h>
#include <psxpad.h>
#include <sys/fcntl.h>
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
/* Memory card: one 8 KB block, file "FMPS1" on card 1. Block starts with the standard 'SC' header and a blank icon frame
   (so the console memory manager shows it as a normal save); our data starts at byte 0x100. */
#define CARD_FILE "bu00:FMPS1"
#define DATA_OFF 0x100
static unsigned char cardbuf[8192];
int plat_save(const void *d, unsigned n) {
    int fd;
    if (n + DATA_OFF > sizeof cardbuf) return 0;
    memset(cardbuf, 0, sizeof cardbuf);
    cardbuf[0] = 'S'; cardbuf[1] = 'C'; cardbuf[2] = 0x11; cardbuf[3] = 1;   /* 1 icon frame, 1 block */
    memcpy(cardbuf + 4, "FOOTBALL MANAGER", 16);                            /* title (ASCII) */
    cardbuf[0x60] = 0xFF; cardbuf[0x61] = 0x7F;                              /* palette: colour 1 = white */
    memset(cardbuf + 0x80, 0x11, 128);                                       /* solid icon */
    memcpy(cardbuf + DATA_OFF, d, n);
    fd = open(CARD_FILE, FWRITE);
    if (fd < 0) fd = open(CARD_FILE, FCREATE | FNBLOCKS(1) | FWRITE);
    if (fd < 0) return 0;
    n = (unsigned)write(fd, cardbuf, sizeof cardbuf); close(fd);
    return n == sizeof cardbuf;
}
int plat_load(void *d, unsigned n) {
    int fd = open(CARD_FILE, FREAD), r;
    if (fd < 0) return 0;
    r = read(fd, cardbuf, sizeof cardbuf); close(fd);
    if (r < (int)(DATA_OFF + n) || cardbuf[0] != 'S' || cardbuf[1] != 'C') return 0;
    memcpy(d, cardbuf + DATA_OFF, n); return 1;
}

int main(void) {
    DISPENV disp; DRAWENV draw;
    ResetGraph(0);
    SetDefDispEnv(&disp, 0, 0, 320, 240); SetDefDrawEnv(&draw, 0, 0, 320, 240);
    setRGB0(&draw, 0, 0, 40); draw.isbg = 1; PutDispEnv(&disp); PutDrawEnv(&draw); SetDispMask(1);
    FntLoad(960, 0); FntOpen(8, 8, 304, 224, 0, 2048);
    InitPAD(pad0, 34, pad1, 34); StartPAD(); ChangeClearPAD(0);
    InitCARD(1); StartCARD(); _bu_init();
    ui_run(); return 0;
}
