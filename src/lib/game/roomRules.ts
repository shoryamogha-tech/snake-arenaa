/*
 * Custom Matches run in each browser, so the server cannot replay them. These
 * limits only reject values that no real match could reach by this point.
 */
const SCORE_ALLOWANCE = 300;
const SCORE_PER_SECOND = 60;
const KILL_ALLOWANCE = 3;
const SECONDS_PER_KILL = 3;
/** Final results may arrive slightly after the clock runs out. */
export const FINAL_REPORT_GRACE_MS = 10_000;
/** How long a silent host keeps the role before another player takes over. */
export const HOST_GRACE_MS = 45_000;

export function capMatchStats(score: number, kills: number, elapsedSeconds: number) {
  const seconds = Math.max(0, elapsedSeconds);
  return {
    score: Math.min(score, SCORE_ALLOWANCE + SCORE_PER_SECOND * seconds),
    kills: Math.min(kills, KILL_ALLOWANCE + Math.floor(seconds / SECONDS_PER_KILL)),
  };
}
