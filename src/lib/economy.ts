// Gold coin economy: earn coins from kills and match performance, spend on cosmetics.
export const COINS_KEY = "slitherCoins";
export const OWNED_KEY = "slitherOwned";

/** Coins granted instantly for every snake you take down. */
export const COINS_PER_KILL = 30;

/** Coins granted per full 1000 score at the end of a match. */
export const COINS_PER_1000_SCORE = 15;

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

/* ------------------------------------------------------------------ */
/* Rarity tiers — a proper progression ladder instead of a flat price  */
/* ------------------------------------------------------------------ */

export type Rarity = "starter" | "common" | "rare" | "epic" | "legendary" | "mythic";

export const RARITY: Record<
  Rarity,
  { label: string; price: number; color: string; ring: string }
> = {
  starter: { label: "STARTER", price: 0, color: "#e5e7eb", ring: "rgba(229,231,235,0.5)" },
  common: { label: "COMMON", price: 400, color: "#9ae6b4", ring: "rgba(154,230,180,0.5)" },
  rare: { label: "RARE", price: 1200, color: "#60a5fa", ring: "rgba(96,165,250,0.6)" },
  epic: { label: "EPIC", price: 3000, color: "#c084fc", ring: "rgba(192,132,252,0.6)" },
  legendary: { label: "LEGENDARY", price: 6000, color: "#fbbf24", ring: "rgba(251,191,36,0.7)" },
  mythic: { label: "MYTHIC", price: 9000, color: "#fb7185", ring: "rgba(251,113,133,0.7)" },
};

/** Hand-tuned tiers for signature items (skull faces are legendary, 6000 🪙). */
export const RARITY_OVERRIDES: Record<string, Rarity> = {
  "avatar:skull": "legendary",
  "avatar:skull-bones": "legendary",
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
  return RARITY[rarityFor(index, total, key)].price;
}

/**
 * End-of-match payout: 15 coins per full 1000 score, plus a streak bonus.
 * (Kills already pay out live at COINS_PER_KILL each.)
 */
export function matchPayout(score: number, kills: number): number {
  const base = Math.floor(score / 1000) * COINS_PER_1000_SCORE;
  const streak = kills >= 5 ? 100 : kills >= 3 ? 40 : 0;
  return Math.max(5, base + streak);
}

export function itemKey(kind: string, id: string) {
  return `${kind}:${id}`;
}
