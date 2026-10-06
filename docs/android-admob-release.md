# SnakeArena — Android AdMob and Google Play release handoff

## Current status

This repository is a web game, not an Android Gradle project. It does not yet contain an Android shell, Google Mobile Ads SDK, signed Android App Bundle, or production ad IDs. Google Play Console distributes Android apps; AdMob serves ads. A PWA alone cannot call the Android AdMob SDK.

Implemented here: shared textured skins, shop purchase/equip flow, custom-room rewarded-respawn bridge, optional preload signal, one active ad request, exact request-ID matching, timeout/cancellation, procedural audio muting, and rejection of rewards from an ended/different match. No automatic fake rewards when the native bridge is missing.

Classic AI matches currently do not offer rewarded respawn. Only Custom Match has that flow. Do not advertise an ad feature outside the mode that implements it.

## Native bridge contract

Expose these methods from a trusted Android WebView, restricted to the app's own HTTPS origin:

```ts
window.AndroidAdMob.preloadRewardedAd(): void // optional; never displays an ad
window.AndroidAdMob.showRewardedAd(requestId: string): void
```

Invoke JavaScript callbacks on the WebView's UI thread with the exact original ID (serialize values as JSON; never concatenate unescaped strings):

```ts
window.SnakeArenaAds.onRewardEarned(requestId)
window.SnakeArenaAds.onAdClosed(requestId)
window.SnakeArenaAds.onAdFailed(requestId, "no_fill")
```

Reward callback must come from the Google Mobile Ads SDK `OnUserEarnedRewardListener`, never from a timer, dismissal, load success, or `onAdShowedFullScreenContent`. Send `onRewardEarned` before a later close callback when a reward has been earned. Unknown/missing IDs are deliberately ignored. Native code must refuse a second concurrent presentation.

Use `RewardedAd.load` after consent permits requests. Keep at most one ready ad; clear the consumed reference, attach `FullScreenContentCallback`, and call `RewardedAd.show` on the Activity/UI thread. On dismissal or presentation failure, clean up and preload the next ad. If no ad is loaded, fail with `not_ready`; do not grant a reward. Native SDK owns the loading/presentation state and must stop its video/audio when the Activity is destroyed.

The web layer waits at most 90 seconds. Native must report load/show failures promptly, not wait for this timeout. Web procedural audio is muted during the request; any additional native/media audio must be paused by the Android shell. Keep room networking alive during ads, but do not extend the synchronized match clock.

Do not enable WebView debugging in a release build. Do not expose the bridge to third-party pages or allow untrusted navigation, mixed content, or arbitrary JS execution. Client callbacks protect flow correctness, not anti-cheat: valuable persistent rewards require server-side verification with AdMob SSV, authenticated user IDs, nonce/transaction deduplication, and server-validated match state. That server verification is not implemented here.

## Development testing

In a development build only, explicitly set `window.__SNAKE_ARENA_TEST_ADS__ = true` to exercise the five-second simulation. Production builds ignore this flag. A normal browser without the native bridge shows ads as unavailable.

For native testing use Google's official test IDs, never production ad units while developing:

- Android sample application ID: `ca-app-pub-3940256099942544~3347511713`
- Android rewarded test unit: `ca-app-pub-3940256099942544/5224354917`

Official references:
- https://developers.google.com/admob/android/rewarded
- https://developers.google.com/admob/android/test-ads
- https://developers.google.com/admob/android/privacy
- https://developers.google.com/admob/android/ssv

## Required account and native setup

1. Supply the Android package name and create the native shell project using the same package throughout Google Play and AdMob.
2. Register the Android app in AdMob and create a rewarded ad unit. Configure the real AdMob application ID in the Android manifest; keep ad unit IDs in native build configuration.
3. Integrate the current supported Google Mobile Ads SDK and Google UMP SDK. Refresh consent information on launch, show required consent forms, request ads only when allowed, and provide a privacy-options entry when required. Set child-directed/under-age flags appropriately for the real audience; never infer consent or age.
4. Host a genuine privacy policy and complete Google Play Data Safety, target audience, content rating, and “contains ads” declarations according to the native SDKs and actual data collection. Complete AdMob app verification and app-ads.txt for your developer website where required.
5. Configure signing/upload key, Play App Signing, version code/name, current target API requirements, app icons, store screenshots, support contact, and account deletion where accounts are created.
6. Produce a signed AAB in Android tooling and use Google Play internal testing before production rollout. This repository currently supplies no AAB or signing key.

## Release acceptance checks

- Consent declined/required, offline, no-fill, SDK initialization failure: no reward; game remains usable.
- Skip/close before earned reward: no respawn.
- Earn reward: same active room, score/kills retained, one rewarded respawn per match, three-second shield.
- Duplicate, missing, stale, or unrelated request IDs: no extra respawn.
- Match ends, rematch begins, room exit, app background/Activity recreation while an ad is open: no stale revival.
- Test two physical Android clients in the same room through a complete match and an ad interruption. Browser-only checks cannot prove Android SDK or room reconnect behavior.
- Confirm actual rewarded video, ad audio lifecycle, SSV (if used), privacy options, and production ID configuration before public release.

## Other production blockers

Public authoritative matchmaking, secure server-validated scores/coins/ownership, and custom-room ownership/anti-cheat rules still need the broader upgrade work listed in `roadmap.md`. Existing cloud profiles/private-room networking are preserved, but not certified production-safe by these cosmetic/ad changes. Do not describe this release as fully production-ready until those issues and real-device QA are completed.