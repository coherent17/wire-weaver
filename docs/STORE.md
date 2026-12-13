# Shipping Wire Weaver to Google Play and the App Store, and earning from ads

Everything here that needs an account, a payment or a password is **yours to do**; the code is already prepared for it.

## What is already in the repo
- Android project (Capacitor) with the AdMob plugin. Ads use Google's **sample ids**, so only test ads show until you replace them.
- `www/ads-config.js`: ad ids and pacing (no full-screen ad before level 8, at most one per 4 finished levels, at least 3 minutes apart, never in Rush). Rewarded video is opt-in only (more hints).
- `www/privacy.html`: privacy policy, served at `https://coherent17.github.io/wire-weaver/privacy.html` (needed for both stores).
- Release signing hook in `android/app/build.gradle` (reads `android/keystore.properties`, git-ignored).

## Google Play (Android) — what you do
1. Create a Google Play Developer account (one-time fee, US$25) and complete identity verification.
2. Create an **upload keystore** on your machine (keep it and its passwords safe, never commit or paste them anywhere):
   `keytool -genkeypair -v -keystore upload-keystore.jks -alias upload -keyalg RSA -keysize 2048 -validity 10000`
3. Create `android/keystore.properties` (git-ignored) with `storeFile`, `storePassword`, `keyAlias`, `keyPassword`.
4. Build the bundle: `npx cap sync android && cd android && ./gradlew bundleRelease` -> `android/app/build/outputs/bundle/release/app-release.aab`.
5. In Play Console: create the app, upload the .aab to an internal test track first, fill in the store listing (icon 512x512, feature graphic 1024x500, 2+ phone screenshots), content rating, Data safety form (declares AdMob ad data), target audience (not for children), and the privacy policy URL above.
6. New personal developer accounts must run a closed test with at least 12 testers for 14 days before production access; check the current Play rules when you start.

## Ads (AdMob) — what you do
1. Create an AdMob account, add an Android app, create two ad units: **Rewarded** and **Interstitial**.
2. Put the real ids in `www/ads-config.js` (`test:false`) and the **app id** in `android/app/src/main/res/values/strings.xml` (`admob_app_id`).
3. Never click your own live ads. While developing keep `test:true`.
4. Configure the EU/UK consent message in AdMob > Privacy & messaging (the app already requests it on start when required).
5. Optional later: a one-time "Remove ads" purchase (needs Play Billing; `save.noAds` is already respected by the full-screen ads).

## Apple App Store (iPhone) — what you do
iOS builds need a Mac (or a macOS CI runner) and an Apple Developer Program membership (US$99/year).
1. `npx cap add ios`, open in Xcode, set the team and bundle id `com.wireweaver.game`.
2. Add the AdMob app id and SKAdNetwork items to Info.plist (see the plugin README in `node_modules/@capacitor-community/admob`), plus `NSUserTrackingUsageDescription`.
3. Archive and upload to App Store Connect; fill in listing, privacy "nutrition labels", and review notes.
Until then iPhone players can use the web version (Add to Home Screen) with no ads.

## Expectations (honest)
Puzzle revenue per player is small and the category is crowded. Third-party estimates put Flow Free at roughly 30M installs with ad-driven revenue. Plan on needing many thousands of daily players before ads matter; retention (daily puzzle, Rush, Race, challenge links) is what drives it.
