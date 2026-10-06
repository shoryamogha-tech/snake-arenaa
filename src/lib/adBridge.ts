import { setAdAudioMuted } from "./sfx";

/** Native Android owns consent, loading, presentation, and earned-reward callbacks. */
export type AdResult = { rewarded: boolean; reason?: string };
type NativeBridge = {
  showRewardedAd?: (requestId: string) => void;
  preloadRewardedAd?: () => void;
};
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
/** Simulation is explicit and only available in a development build. */
export function isTestAdMode() {
  return Boolean(import.meta.env?.DEV) && typeof window !== "undefined" && window.__SNAKE_ARENA_TEST_ADS__ === true;
}
export function canShowRewardedAd() { return hasNativeAds() || isTestAdMode(); }
export function preloadRewardedAd() {
  if (typeof window === "undefined") return;
  installCallbacks();
  try { window.AndroidAdMob?.preloadRewardedAd?.(); } catch { /* Showing reports failure. */ }
}
let active: { id: string; finish: (result: AdResult) => void } | undefined;
let installed = false;
function settle(id: string | undefined, result: AdResult) {
  if (!id || active?.id !== id) return;
  active.finish(result);
}
function installCallbacks() {
  if (installed || typeof window === "undefined") return;
  installed = true;
  window.SnakeArenaAds = {
    onRewardEarned: (id) => settle(id, { rewarded: true }),
    onAdClosed: (id) => settle(id, { rewarded: false, reason: "closed" }),
    onAdFailed: (id, message) => settle(id, { rewarded: false, reason: message || "failed" }),
  };
  for (const [event, rewarded, reason] of [
    ["admob:reward", true, undefined], ["admob:closed", false, "closed"], ["admob:failed", false, "failed"],
  ] as const) {
    window.addEventListener(event, (e) => {
      const detail = (e as CustomEvent<{ requestId?: string; message?: string }>).detail;
      settle(detail?.requestId, { rewarded, reason: detail?.message || reason });
    });
  }
}
export function showRewardedAd(onProgress?: (secondsLeft: number) => void, signal?: AbortSignal): Promise<AdResult> {
  if (typeof window === "undefined" || !canShowRewardedAd()) return Promise.resolve({ rewarded: false, reason: "unavailable" });
  if (active) return Promise.resolve({ rewarded: false, reason: "busy" });
  if (signal?.aborted) return Promise.resolve({ rewarded: false, reason: "cancelled" });
  installCallbacks();
  const id = `ad_${crypto.randomUUID()}`;
  return new Promise((resolve) => {
    let timeout: ReturnType<typeof setTimeout> | undefined;
    let interval: ReturnType<typeof setInterval> | undefined;
    const abort = () => settle(id, { rewarded: false, reason: "cancelled" });
    active = { id, finish: (result) => {
      if (active?.id !== id) return;
      clearTimeout(timeout); clearInterval(interval);
      signal?.removeEventListener("abort", abort);
      active = undefined;
      setAdAudioMuted(false);
      resolve(result);
      preloadRewardedAd();
    } };
    setAdAudioMuted(true);
    signal?.addEventListener("abort", abort, { once: true });
    timeout = setTimeout(() => settle(id, { rewarded: false, reason: "timeout" }), 90_000);
    if (isTestAdMode()) {
      let left = 5; onProgress?.(left);
      interval = setInterval(() => {
        onProgress?.(--left);
        if (left <= 0) settle(id, { rewarded: true });
      }, 1000);
      return;
    }
    const show = window.AndroidAdMob?.showRewardedAd;
    if (!show) { settle(id, { rewarded: false, reason: "unavailable" }); return; }
    try { show.call(window.AndroidAdMob, id); }
    catch { settle(id, { rewarded: false, reason: "failed" }); }
  });
}
