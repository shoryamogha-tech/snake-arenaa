/* Offline stand-ins: progress stays on the device. */
export const getRankedProfile = async (_: unknown) => ({ profile: null as any });
export const getRankedLeaderboard = async () => ({ players: [] as any[] }) as any;
export const submitRankedResult = async (_: unknown) => ({ ok: false as const }) as any;
export const syncRankedCoins = async (_: unknown) => ({ ok: false as const }) as any;
