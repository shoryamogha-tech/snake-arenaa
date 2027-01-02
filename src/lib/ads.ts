/*
 * One ad interface for every place the game runs. Nothing is shown unless a
 * provider registers: a portal SDK, Google H5 Games Ads on your own website, or
 * the AdMob plugin inside the Android app.
 */
import { setAdAudioMuted } from "./sfx";

export type AdProvider = {
  /** Call `started` when an ad actually appears. Resolve when it is over. */
  interstitial: (started: () => void) => Promise<void>;
  /** Resolve true only if the player earned the reward. */
  rewarded: (started: () => void) => Promise<boolean>;
};

let provider: AdProvider | null = null;
let busy = false;
export const registerAds = (next: AdProvider | null) => { provider = next; };
export const hasAds = () => provider !== null;

/** Runs an ad with sound off; an ad that never starts or never ends cannot freeze the game. */
async function run<T>(show: (started: () => void) => Promise<T>, fallback: T, wait = 8000, limit = 120_000) {
  if (busy) return fallback;
  busy = true;
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await new Promise<T>((resolve) => {
      timer = setTimeout(() => resolve(fallback), wait);
      const started = () => {
        clearTimeout(timer);
        timer = setTimeout(() => resolve(fallback), limit);
        setAdAudioMuted(true);
      };
      show(started).then(resolve, () => resolve(fallback));
    });
  } finally {
    clearTimeout(timer);
    setAdAudioMuted(false);
    busy = false;
  }
}

export const showInterstitial = async (wait?: number) => {
  if (provider) await run(provider.interstitial, undefined, wait);
};
export const showReward = async (wait?: number) => (provider ? run(provider.rewarded, false, wait) : false);

type Any = any; // third-party SDKs ship no types

export function crazyGamesAds(sdk: Any): AdProvider {
  const request = (type: "midgame" | "rewarded", started: () => void) =>
    new Promise<boolean>((resolve) => sdk.ad.requestAd(type, { adStarted: started, adFinished: () => resolve(true), adError: () => resolve(false) }));
  return { interstitial: async (s) => void (await request("midgame", s)), rewarded: (s) => request("rewarded", s) };
}

export function pokiAds(sdk: Any): AdProvider {
  return {
    interstitial: async (s) => void (await sdk.commercialBreak(s)),
    rewarded: async (s) => Boolean(await sdk.rewardedBreak(s)),
  };
}

/** Google H5 Games Ads: `adBreak` calls adBreakDone whether or not an ad was available. */
export function h5Ads(adBreak: (options: Any) => void): AdProvider {
  return {
    interstitial: (started) => new Promise((resolve) => adBreak({ type: "next", name: "between-matches", beforeAd: started, adBreakDone: () => resolve() })),
    rewarded: (started) => new Promise((resolve) => {
      let earned = false;
      adBreak({
        type: "reward", name: "double-coins", beforeAd: started,
        beforeReward: (show: () => void) => show(),
        adViewed: () => { earned = true; }, adDismissed: () => {},
        adBreakDone: () => resolve(earned),
      });
    }),
  };
}

/** Google's public test ad units. Replace them through .env when building the real app. */
export const ADMOB_TEST = { interstitial: "ca-app-pub-3940256099942544/1033173712", rewarded: "ca-app-pub-3940256099942544/5224354917" };

export function admobAds(AdMob: Any, ids = ADMOB_TEST, testing = ids === ADMOB_TEST): AdProvider {
  return {
    interstitial: async (started) => {
      await AdMob.prepareInterstitial({ adId: ids.interstitial, isTesting: testing });
      started();
      await AdMob.showInterstitial();
    },
    rewarded: async (started) => {
      await AdMob.prepareRewardVideoAd({ adId: ids.rewarded, isTesting: testing });
      let earned = false, closed = () => {};
      const dismissed = new Promise<void>((resolve) => { closed = resolve; });
      const listeners = [
        await AdMob.addListener("onRewardedVideoAdReward", () => { earned = true; }),
        await AdMob.addListener("onRewardedVideoAdDismissed", () => closed()),
        await AdMob.addListener("onRewardedVideoAdFailedToShow", () => closed()),
      ];
      started();
      void AdMob.showRewardVideoAd().then(() => { earned = true; }, () => closed());
      await dismissed;
      for (const listener of listeners) void listener?.remove?.();
      return earned;
    },
  };
}

const addScript = (src: string, attributes: Record<string, string> = {}) => {
  const script = document.createElement("script");
  script.async = true;
  script.src = src;
  for (const [key, value] of Object.entries(attributes)) script.setAttribute(key, value);
  document.head.append(script);
};

/** Website and Android app. Portals register their own provider in platform.ts. */
export async function initOwnAds() {
  if (typeof window === "undefined" || provider) return;
  const w = window as Any, env = import.meta.env ?? {};
  try {
    const AdMob = w.Capacitor?.isNativePlatform?.() ? w.Capacitor.Plugins?.AdMob : undefined;
    if (AdMob) {
      await AdMob.initialize();
      // Consent form for regions that require it.
      const consent = await AdMob.requestConsentInfo?.();
      if (consent?.isConsentFormAvailable && consent.status === "REQUIRED") await AdMob.showConsentForm();
      const own = env["VITE_ADMOB_INTERSTITIAL"] && env["VITE_ADMOB_REWARDED"]
        ? { interstitial: env["VITE_ADMOB_INTERSTITIAL"], rewarded: env["VITE_ADMOB_REWARDED"] } : undefined;
      registerAds(admobAds(AdMob, own));
    } else if (env["VITE_ADSENSE_CLIENT"] && env["VITE_PORTAL"] !== "1") {
      w.adsbygoogle = w.adsbygoogle || [];
      const adBreak = (options: Any) => w.adsbygoogle.push(options);
      addScript(`https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${env["VITE_ADSENSE_CLIENT"]}`,
        env["VITE_ADSENSE_TEST"] === "1" ? { "data-adbreak-test": "on", crossorigin: "anonymous" } : { crossorigin: "anonymous" });
      adBreak({ preloadAdBreaks: "on", sound: "on" });
      registerAds(h5Ads(adBreak));
    }
  } catch { /* the game works without ads */ }
}
