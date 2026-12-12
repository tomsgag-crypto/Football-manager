cmake_minimum_required(VERSION 3.20)
project(FootballManagerPS1 LANGUAGES C ASM)
# Build with PSn00bSDK's toolchain file. No disc image is made here on purpose (not wanted yet).
psn00bsdk_add_executable(fm GPREL src/main_psx.c src/ui.c src/game.c)
psn00bsdk_add_cd_image(iso FootballManager iso.xml DEPENDS fm system.cnf)
