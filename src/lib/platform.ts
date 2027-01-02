/*
 * One offline build serves CrazyGames, Poki and the Android app. The platform is
 * detected when the game runs; on your own website all of this does nothing.
 */
export const isPortalBuild = import.meta.env.VITE_PORTAL === "1";

export type Platform = "crazygames" | "poki" | "other";

export function detectPlatform(search: string, host: string, referrer: string): Platform {
  const asked = new URLSearchParams(search).get("platform");
  if (asked === "crazygames" || asked === "poki") return asked;
  let from = "";
  try { from = new URL(referrer).hostname; } catch { /* no referrer */ }
  const names = `${host} ${from}`;
  if (/(^|\.|\s)crazygames\./.test(names)) return "crazygames";
  if (/(^|\.|\s)(poki\.|poki-gdn\.)/.test(names)) return "poki";
  return "other";
}

import { crazyGamesAds, pokiAds, registerAds } from "./ads";

type Hooks = { loaded: () => void; start: () => void; stop: () => void };
let hooks: Hooks | null = null;
let playing = false, wanted = false;

function apply() {
  if (!hooks || playing === wanted) return; // the portals expect start and stop in pairs
  playing = wanted;
  try { (playing ? hooks.start : hooks.stop)(); } catch { /* never let an SDK break the game */ }
}

export function setPlaying(value: boolean) {
  wanted = value;
  apply();
}

const SCRIPTS = {
  crazygames: "https://sdk.crazygames.com/crazygames-sdk-v3.js",
  poki: "https://game-cdn.poki.com/scripts/v2/poki-sdk.js",
};

export async function initPlatform() {
  if (!isPortalBuild) return;
  const platform = detectPlatform(location.search, location.hostname, document.referrer);
  if (platform === "other") return;
  try {
    await new Promise<void>((resolve, reject) => {
      const script = document.createElement("script");
      script.src = SCRIPTS[platform];
      script.onload = () => resolve();
      script.onerror = () => reject(new Error("SDK blocked"));
      document.head.append(script);
    });
    const w = window as unknown as Record<string, any>;
    if (platform === "poki") {
      // Poki asks games to continue even if init fails (for example with an ad blocker).
      await w.PokiSDK.init().catch(() => undefined);
      registerAds(pokiAds(w.PokiSDK));
      hooks = { loaded: () => w.PokiSDK.gameLoadingFinished(), start: () => w.PokiSDK.gameplayStart(), stop: () => w.PokiSDK.gameplayStop() };
    } else {
      const sdk = w.CrazyGames.SDK;
      await sdk.init();
      sdk.game.loadingStart();
      registerAds(crazyGamesAds(sdk));
      hooks = { loaded: () => sdk.game.loadingStop(), start: () => sdk.game.gameplayStart(), stop: () => sdk.game.gameplayStop() };
    }
    hooks.loaded();
    apply();
  } catch { /* play without the SDK */ }
}
