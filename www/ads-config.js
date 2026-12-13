// Ad settings. These are Google's public SAMPLE ids, so only test ads ever show.
// Before a store release: create the app in AdMob, put your real app/ad-unit ids here, set test:false,
// and put the Android app id in android/app/src/main/res/values/strings.xml (admob_app_id).
window.ADS_CONFIG = {
  test: true,
  android: { rewarded: 'ca-app-pub-3940256099942544/5224354917', interstitial: 'ca-app-pub-3940256099942544/1033173712' },
  ios: { rewarded: 'ca-app-pub-3940256099942544/1712485313', interstitial: 'ca-app-pub-3940256099942544/4411468910' },
  minLevelForInterstitial: 8,   // never in the first levels
  everyNthLevel: 4,             // one full-screen ad per N completed levels, at most
  minGapMs: 180000,             // and never closer than 3 minutes apart
};
