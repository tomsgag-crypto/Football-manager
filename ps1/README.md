# Football Manager - PlayStation port (slice 1)
Done: game core (20 Premier League clubs, squads, formations, fixtures, match sim, table, save format), screen flow.
Tested on PC only (`make test`, `make pc`). `src/main_psx.c` is untested; memory card saving is a stub. No disc image yet.

## Building for PS1
PSn00bSDK was built here with Ubuntu's mipsel-linux-gnu cross compiler (the SDK normally wants mipsel-none-elf; the official
prebuilt toolchain download was blocked). All three source files compile against the real SDK headers. The final link/convert step crashes with this substitute compiler,
so no executable exists yet. Needs the proper mipsel-none-elf toolchain (blocked from download here; a GitHub Actions build could fetch it).
Configure with: -DCMAKE_TOOLCHAIN_FILE=<sdk>/lib/libpsn00b/cmake/sdk.cmake -DPSN00BSDK_TARGET=mipsel-linux-gnu
