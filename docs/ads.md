# Ads: what to do on your side

Ads show only after a match (not the first one), and as an optional "double coins" button. Never during play.

## CrazyGames and Poki
Nothing to configure: upload the portal build. The SDK and ads switch on automatically. CrazyGames pays only after "full launch".

## Your own website (Google H5 Games Ads)
1. Buy a domain, connect it in Lovable, apply for AdSense and H5 Games Ads.
2. Add to the web build settings: `VITE_ADSENSE_CLIENT=ca-pub-XXXXXXXXXXXXXXXX` (while testing also `VITE_ADSENSE_TEST=1`).
3. Create `public/ads.txt` containing: `google.com, pub-XXXXXXXXXXXXXXXX, DIRECT, f08c47fec0942fa0`
4. Google requires a certified consent message for Europe/UK visitors: enable it in AdSense "Privacy & messaging".

## Android app (AdMob) - not tested on a device
1. `npm install --no-save @capacitor/core @capacitor/cli @capacitor/android @capacitor-community/admob`
2. `npm run build:portal && npx cap add android && npx cap sync`
3. In `android/app/src/main/AndroidManifest.xml`, inside `<application>`, add your AdMob app ID (test ID shown):
   `<meta-data android:name="com.google.android.gms.ads.APPLICATION_ID" android:value="ca-app-pub-3940256099942544~3347511713"/>`
4. The game uses Google's TEST ad units until you set `VITE_ADMOB_INTERSTITIAL` and `VITE_ADMOB_REWARDED` in `portal/.env` and rebuild.
5. Put `app-ads.txt` (same line as ads.txt) on the website named in your Play listing.

Never tap your own real ads.
