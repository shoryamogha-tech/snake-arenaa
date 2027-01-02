import { expect, test } from "bun:test";
import { crazyGamesAds, h5Ads, hasAds, pokiAds, registerAds, showInterstitial, showReward } from "../src/lib/ads";

test("no provider means no ads and no reward", async () => {
  registerAds(null);
  expect(hasAds()).toBe(false);
  expect(await showReward()).toBe(false);
});

test("each platform reports rewards correctly", async () => {
  registerAds(crazyGamesAds({ ad: { requestAd: (_: string, cb: any) => { cb.adStarted(); cb.adFinished(); } } }));
  expect(await showReward()).toBe(true);
  registerAds(crazyGamesAds({ ad: { requestAd: (_: string, cb: any) => cb.adError() } }));
  expect(await showReward()).toBe(false);
  registerAds(pokiAds({ rewardedBreak: async () => true, commercialBreak: async () => {} }));
  expect(await showReward()).toBe(true);
  registerAds(h5Ads((o) => o.adBreakDone()));
  expect(await showReward()).toBe(false);
});

test("a hanging or broken ad cannot freeze the game", async () => {
  registerAds({ interstitial: () => new Promise(() => {}), rewarded: () => Promise.reject(new Error("x")) });
  await showInterstitial(20);
  expect(await showReward(20)).toBe(false);
});
