# Football Manager

A football management game for Android phones and tablets (touch screen, portrait and landscape).

**Latest APK:** https://github.com/tomsgag-crypto/Football-manager/releases/download/latest-build/FootballManager.apk

Every push builds a signed APK with GitHub Actions, bumps the version (0.1.<build number>) and replaces the file at the link above.
The signing key lives in the repository secret `APK_KEYSTORE` (base64 of the keystore) so each build installs as an update.
