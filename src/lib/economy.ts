// Gold coin economy: earn coins from kills and rewarded ads, spend on cosmetics.
export const COINS_KEY = "slitherCoins";
export const OWNED_KEY = "slitherOwned";
export const AD_KEY = "slitherLastAd";

export const COINS_PER_KILL = 10;
export const AD_REWARD = 50;
export const AD_COOLDOWN_MS = 90_000; // a new ad becomes available every 90s

export const COIN_EVENT = "slither-coins";

export function readCoins(): number {
  if (typeof window === "undefined") return 0;
  return Number(localStorage.getItem(COINS_KEY) || 0);
}

export function writeCoins(v: number) {
  if (typeof window === "undefined") return;
  const safe = Math.max(0, Math.round(v));
  localStorage.setItem(COINS_KEY, String(safe));
  window.dispatchEvent(new CustomEvent(COIN_EVENT, { detail: safe }));
}

export function addCoins(delta: number) {
  writeCoins(readCoins() + delta);
}

export function readOwned(): string[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = JSON.parse(localStorage.getItem(OWNED_KEY) || "[]");
    return Array.isArray(raw) ? (raw as string[]) : [];
  } catch {
    return [];
  }
}

export function writeOwned(list: string[]) {
  if (typeof window === "undefined") return;
  localStorage.setItem(OWNED_KEY, JSON.stringify(Array.from(new Set(list))));
  window.dispatchEvent(new CustomEvent(COIN_EVENT, { detail: readCoins() }));
}

/**
 * Price ladder for a cosmetic list: the first entry is free, then prices climb
 * from 200 coins up to 3000 coins for the very last (best) item.
 */
export function priceFor(index: number, total: number): number {
  if (index <= 0) return 0;
  if (total <= 2) return 200;
  const t = (index - 1) / (total - 2);
  return Math.round((200 + (3000 - 200) * t) / 50) * 50;
}

export function itemKey(kind: string, id: string) {
  return `${kind}:${id}`;
}
