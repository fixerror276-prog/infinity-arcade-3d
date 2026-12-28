# Infinity Arcade 3D
Offline 3D arcade: 18 endless games (racing, fighting, survival, brain) with Jolt, Recast, Effekseer + Infinity Run (three.js + Capacitor).

**Adult Edition:** animated app-open intro with Infinity logo, dark neon menu, and adult hero jacket skins (Sunny, Mint, Rose, Sky, Violet, Snow). Intro is inline SVG/CSS, so the game still works fully offline.

## Test APK
GitHub → Actions → "Android build" → latest run → Artifacts → `test-apk`. Unzip, install `app-debug.apk` on an Android phone.

## Play Store AAB
Create a keystore once and keep it safe (never commit it):

    keytool -genkeypair -v -keystore release.jks -alias upload -keyalg RSA -keysize 2048 -validity 10000
    base64 -w0 release.jks

Add repo secrets `KEYSTORE_BASE64`, `KEYSTORE_PASSWORD`, `KEY_ALIAS`, `KEY_PASSWORD`, then run the workflow → artifact `release-aab`.
Before each new upload, raise `versionCode` in `android/app/build.gradle`.

## Local
    npm ci && npm run sync
