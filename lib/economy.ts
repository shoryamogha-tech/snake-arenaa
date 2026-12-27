// Gold coin economy: earn coins from kills and match performance, spend on cosmetics.
export const COINS_KEY = "slitherCoins";
export const OWNED_KEY = "slitherOwned";

/** Coins granted instantly for every snake you take down. */
export const COINS_PER_KILL = 30;

/** Five coins are granted for every three complete score points. */
export const SCORE_PER_COIN = 3;
export const MATCH_SCORE_MULTIPLIER = 5;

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

/*
 * Coin changes the ranked server does not know about yet (purchases, Custom Match
 * earnings, unsaved results). The shown balance is server coins + this amount, so
 * loading the server profile can no longer undo them.
 */
export const PENDING_KEY = "slitherCoinsPending";

export function readPending(): number {
  if (typeof window === "undefined") return 0;
  const value = Number(localStorage.getItem(PENDING_KEY) || 0);
  return Number.isFinite(value) ? Math.round(value) : 0;
}

export function addPending(delta: number) {
  if (typeof window === "undefined" || !delta) return;
  localStorage.setItem(PENDING_KEY, String(readPending() + Math.round(delta)));
}

/** Change the wallet for something the ranked result submission does not cover. */
export function adjustCoins(delta: number) {
  addPending(delta);
  addCoins(delta);
}

/** Apply a server balance without losing changes that are still waiting to sync. */
export function writeServerCoins(serverCoins: number) {
  writeCoins(serverCoins + readPending());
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

/* ------------------------------------------------------------------ */
/* Rarity tiers — a proper progression ladder instead of a flat price  */
/* ------------------------------------------------------------------ */

export type Rarity = "starter" | "common" | "rare" | "epic" | "legendary" | "mythic";

export const RARITY: Record<
  Rarity,
  { label: string; price: number; color: string; ring: string }
> = {
  starter: { label: "STARTER", price: 0, color: "#e5e7eb", ring: "rgba(229,231,235,0.5)" },
  common: { label: "COMMON", price: 2000, color: "#9ae6b4", ring: "rgba(154,230,180,0.5)" },
  rare: { label: "RARE", price: 2000, color: "#60a5fa", ring: "rgba(96,165,250,0.6)" },
  epic: { label: "EPIC", price: 2000, color: "#c084fc", ring: "rgba(192,132,252,0.6)" },
  legendary: { label: "LEGENDARY", price: 2000, color: "#fbbf24", ring: "rgba(251,191,36,0.7)" },
  mythic: { label: "MYTHIC", price: 2000, color: "#fb7185", ring: "rgba(251,113,133,0.7)" },
};

/** Signature skull avatars are legendary tier for display. */
export const RARITY_OVERRIDES: Record<string, Rarity> = {
  "avatar:skull": "legendary",
  "avatar:skull-bones": "legendary",
};

/** Skull avatars have a base price of 3000 coins. */
export const PRICE_OVERRIDES: Record<string, number> = {
  "avatar:skull": 3000,
  "avatar:skull-bones": 3000,
};

/** Later entries in a cosmetic list are rarer (and pricier). */
export function rarityFor(index: number, total: number, key?: string): Rarity {
  if (key && RARITY_OVERRIDES[key]) return RARITY_OVERRIDES[key];
  if (index <= 0) return "starter";
  const t = total <= 1 ? 0 : index / (total - 1);
  if (t <= 0.25) return "common";
  if (t <= 0.5) return "rare";
  if (t <= 0.72) return "epic";
  if (t <= 0.9) return "legendary";
  return "mythic";
}

export function priceFor(index: number, total: number, key?: string): number {
  if (index <= 0) return 0;
  const base = (key && PRICE_OVERRIDES[key]) || RARITY[rarityFor(index, total, key)].price;
  const inLastFive = index >= Math.max(1, total - 5) && index < total;
  return inLastFive ? Math.round(base * 1.5) : base;
}

/**
 * End-of-match score payout. Kills already pay out live at COINS_PER_KILL each.
 */
export function matchPayout(score: number, _kills = 0): number {
  if (!Number.isFinite(score)) return 0;
  return Math.floor(Math.max(0, score) / SCORE_PER_COIN) * MATCH_SCORE_MULTIPLIER;
}

export function remainingScorePayout(score: number, alreadyPaid: number): number {
  return Math.max(0, matchPayout(score) - Math.max(0, alreadyPaid));
}

/** Total persisted earnings; kill coins are not multiplied a second time. */
export function matchReward(score: number, kills: number): number {
  return matchPayout(score) + Math.max(0, Math.floor(kills)) * COINS_PER_KILL;
}

export function itemKey(kind: string, id: string) {
  return `${kind}:${id}`;
}
