/** Player levels 1–50. XP = ranked server XP (cached) + XP earned in Custom, Online or unsaved matches. */
export const MAX_LEVEL = 50;
export const LEVEL_EVENT = "slither-level";
const SERVER_KEY = "slitherXpServer", LOCAL_KEY = "slitherXpLocal", AWARDED_KEY = "slitherXpAwarded";
const TIERS = [["Beginner", "Easy"], ["Challenger", "Medium"], ["Expert", "Hard"], ["Master", "Very Hard"], ["Legend", "Extreme"]] as const;
const ROMAN = ["I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X"];

export const xpToNext = (level: number) => 50 + 25 * (level - 1);
export const matchXp = (score: number, kills: number) => Math.floor(Math.max(0, score) / 10) + Math.max(0, kills) * 50;

export function levelName(level: number) {
  const n = Math.min(MAX_LEVEL, Math.max(1, Math.floor(level)));
  return `Lv. ${n} ${TIERS[Math.floor((n - 1) / 10)]![0]} ${ROMAN[(n - 1) % 10]}`;
}

export function levelInfo(xp: number) {
  let level = 1, into = Math.max(0, Math.floor(xp));
  while (level < MAX_LEVEL && into >= xpToNext(level)) into -= xpToNext(level++);
  const needed = level < MAX_LEVEL ? xpToNext(level) : 0;
  return { level, into: needed ? into : 0, needed, name: levelName(level), difficulty: TIERS[Math.floor((level - 1) / 10)]![1] };
}

const read = (key: string) => (typeof localStorage === "undefined" ? 0 : Number(localStorage.getItem(key)) || 0);
export const totalXp = () => read(SERVER_KEY) + read(LOCAL_KEY);

function change(write: () => void, announce: boolean) {
  const from = levelInfo(totalXp()).level;
  write();
  window.dispatchEvent(new CustomEvent(LEVEL_EVENT, { detail: { from: announce ? from : MAX_LEVEL, to: levelInfo(totalXp()).level } }));
}

export function setServerXp(xp: number, announce: boolean) {
  change(() => localStorage.setItem(SERVER_KEY, String(Math.max(0, Math.floor(xp)))), announce);
}

/** Pass a match id so the same result can never be awarded twice. */
export function addLocalXp(amount: number, matchId?: string) {
  if (typeof localStorage === "undefined" || !(amount > 0)) return false;
  let done: string[] = [];
  try { done = JSON.parse(localStorage.getItem(AWARDED_KEY) || "[]"); } catch { /* start again */ }
  if (matchId && done.includes(matchId)) return false;
  if (matchId) localStorage.setItem(AWARDED_KEY, JSON.stringify([...done, matchId].slice(-40)));
  change(() => localStorage.setItem(LOCAL_KEY, String(read(LOCAL_KEY) + Math.floor(amount))), true);
  return true;
}
