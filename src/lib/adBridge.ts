/**
 * Bridge between the web game and the Android native layer (Google AdMob).
 *
 * Android side implements:
 *   window.AndroidAdMob.showRewardedAd(requestId: string): void
 * and calls back into the page with either:
 *   window.SnakeArenaAds.onRewardEarned(requestId)
 *   window.SnakeArenaAds.onAdClosed(requestId)     // dismissed, no reward
 *   window.SnakeArenaAds.onAdFailed(requestId, msg)
 * or by dispatching a CustomEvent named "admob:reward" / "admob:closed" / "admob:failed"
 * with detail = { requestId, message? }.
 *
 * If no native bridge is present (browser / dev), a test ad runs locally so the
 * whole flow stays testable without real ads.
 */

export type AdResult = { rewarded: boolean; reason?: string };

type NativeBridge = { showRewardedAd?: (requestId: string) => void };

declare global {
  interface Window {
    AndroidAdMob?: NativeBridge;
    SnakeArenaAds?: {
      onRewardEarned: (requestId?: string) => void;
      onAdClosed: (requestId?: string) => void;
      onAdFailed: (requestId?: string, message?: string) => void;
    };
    __SNAKE_ARENA_TEST_ADS__?: boolean;
  }
}

export function hasNativeAds() {
  return typeof window !== "undefined" && typeof window.AndroidAdMob?.showRewardedAd === "function";
}

/** Dev/test mode: no native bridge, or explicitly forced with window.__SNAKE_ARENA_TEST_ADS__ = true */
export function isTestAdMode() {
  if (typeof window === "undefined") return true;
  return window.__SNAKE_ARENA_TEST_ADS__ === true || !hasNativeAds();
}

const pending = new Map<string, (r: AdResult) => void>();

function settle(requestId: string | undefined, result: AdResult) {
  if (requestId && pending.has(requestId)) {
    pending.get(requestId)!(result);
    pending.delete(requestId);
    return;
  }
  // no id supplied by native -> settle the oldest pending request
  const first = pending.keys().next();
  if (!first.done) {
    pending.get(first.value)!(result);
    pending.delete(first.value);
  }
}

let installed = false;
function installCallbacks() {
  if (installed || typeof window === "undefined") return;
  installed = true;
  window.SnakeArenaAds = {
    onRewardEarned: (id) => settle(id, { rewarded: true }),
    onAdClosed: (id) => settle(id, { rewarded: false, reason: "closed" }),
    onAdFailed: (id, message) => settle(id, { rewarded: false, reason: message || "failed" }),
  };
  window.addEventListener("admob:reward", (e) =>
    settle((e as CustomEvent).detail?.requestId, { rewarded: true }),
  );
  window.addEventListener("admob:closed", (e) =>
    settle((e as CustomEvent).detail?.requestId, { rewarded: false, reason: "closed" }),
  );
  window.addEventListener("admob:failed", (e) =>
    settle((e as CustomEvent).detail?.requestId, {
      rewarded: false,
      reason: (e as CustomEvent).detail?.message || "failed",
    }),
  );
}

/**
 * Shows a rewarded ad and resolves ONLY after the native layer reports the
 * outcome. `rewarded: true` means the user actually earned the reward.
 */
export function showRewardedAd(onProgress?: (secondsLeft: number) => void): Promise<AdResult> {
  installCallbacks();
  const requestId = `ad_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;

  return new Promise<AdResult>((resolve) => {
    pending.set(requestId, resolve);

    if (!isTestAdMode()) {
      try {
        window.AndroidAdMob!.showRewardedAd!(requestId);
      } catch (err) {
        settle(requestId, { rewarded: false, reason: String(err) });
      }
      // safety net: never hang forever if native goes silent
      setTimeout(() => settle(requestId, { rewarded: false, reason: "timeout" }), 90_000);
      return;
    }

    // ---- dev/test ad: simulated 5s rewarded video ----
    let left = 5;
    onProgress?.(left);
    const t = setInterval(() => {
      left -= 1;
      onProgress?.(Math.max(0, left));
      if (left <= 0) {
        clearInterval(t);
        settle(requestId, { rewarded: true });
      }
    }, 1000);
  });
}
