import { afterEach, describe, expect, test } from "bun:test";
import { canShowRewardedAd, showRewardedAd } from "../src/lib/adBridge";

const target = new EventTarget() as EventTarget & {
  AndroidAdMob?: { showRewardedAd: (id: string) => void };
  SnakeArenaAds?: { onRewardEarned: (id?: string) => void; onAdClosed: (id?: string) => void; onAdFailed: (id?: string, message?: string) => void };
};
Object.assign(globalThis, { window: target });
afterEach(() => { delete target.AndroidAdMob; });

describe("native rewarded-ad rules", () => {
  test("missing native SDK does not simulate or award a reward", async () => {
    expect(canShowRewardedAd()).toBe(false);
    expect(await showRewardedAd()).toEqual({ rewarded: false, reason: "unavailable" });
  });
  test("only an exact native earned-reward callback completes the active request", async () => {
    let requestId = "";
    target.AndroidAdMob = { showRewardedAd: (id) => { requestId = id; } };
    const result = showRewardedAd();
    target.SnakeArenaAds?.onRewardEarned();
    target.SnakeArenaAds?.onRewardEarned("unrelated");
    expect(await showRewardedAd()).toEqual({ rewarded: false, reason: "busy" });
    target.SnakeArenaAds?.onRewardEarned(requestId);
    expect(await result).toEqual({ rewarded: true });
  });
  test("closing an ad without a reward never grants respawn", async () => {
    target.AndroidAdMob = { showRewardedAd: (id) => target.SnakeArenaAds?.onAdClosed(id) };
    expect(await showRewardedAd()).toEqual({ rewarded: false, reason: "closed" });
  });
  test("a stale callback cannot reward a later request", async () => {
    let firstId = "";
    target.AndroidAdMob = { showRewardedAd: (id) => { firstId = id; target.SnakeArenaAds?.onAdClosed(id); } };
    await showRewardedAd();
    let secondId = "";
    target.AndroidAdMob = { showRewardedAd: (id) => { secondId = id; } };
    const controller = new AbortController();
    const result = showRewardedAd(undefined, controller.signal);
    target.SnakeArenaAds?.onRewardEarned(firstId);
    expect(await showRewardedAd()).toEqual({ rewarded: false, reason: "busy" });
    controller.abort();
    expect(await result).toEqual({ rewarded: false, reason: "cancelled" });
    target.SnakeArenaAds?.onRewardEarned(secondId);
  });
});