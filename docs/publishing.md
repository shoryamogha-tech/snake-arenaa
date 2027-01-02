# Publishing guide

## Store listing text
**Name:** Snake Arena
**Short:** Eat, grow and trap rival snakes. Unlock skins, themes and avatars.
**Long:** Steer your snake around a huge arena, collect food and make rivals crash into your body. Level up from Beginner to Legend, unlock skins, themes, effects and avatars, or open a private room and play with friends.
**Controls:** Phone: drag to steer; second finger or ⚡ to boost. Computer: mouse to steer; click, Space or ⚡ to boost.

## Before you submit (you)
- [ ] Put your contact email in `public/privacy.html`.
- [ ] Test on a real Android phone for 15 minutes.
- [ ] Take 3-5 screenshots and a 20-30 second video.
- [ ] Confirm you have rights to the logo, art and eating sound.
- [ ] Do not advertise real online multiplayer until a game server is hosted.
- [ ] Opponents in Offline and practice matches are computer-controlled; do not describe them as real people.

## Platform status
- **Your own website:** ready once published.
- **CrazyGames / Poki:** NOT ready to upload. They take a static build; this app also needs a server (leaderboard, rooms, sync). A portal build with an offline-only entry, plus their SDK, is still to be built.
- **Google Play:** NOT ready. Needs an Android project (for example a Trusted Web Activity of the published site), signed `.aab`, data safety form, and 12 testers for 14 days on new personal accounts. Ads need your AdMob IDs.

## Portal and app build (offline play against computer players)
Replaces the "NOT ready" notes above for the build itself. Online and Custom rooms are not in it.

    npm install
    npm run build:portal      # output: dist-portal/

- **CrazyGames / Poki:** upload the contents of `dist-portal` (index.html at the top level). The SDK is detected automatically. Test in each portal's own preview tool before submitting. Ads are not added yet.
- **Google Play:** needs Android Studio on your computer:

      npm install --no-save @capacitor/core @capacitor/cli @capacitor/android
      npm run build:portal
      npx cap add android
      npx cap sync
      npx cap open android    # then Build > Generate Signed App Bundle

  Change `appId` in `capacitor.config.json` before your first release; it cannot be changed later. This Android step has not been tested.
