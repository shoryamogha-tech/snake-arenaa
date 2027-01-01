/*
 * Short-lived cache. Uses Upstash Redis (free tier available) when both
 * UPSTASH_REDIS_REST_URL and UPSTASH_REDIS_REST_TOKEN are set, otherwise memory.
 * A cache failure never breaks a request.
 */
const memory = new Map<string, { value: unknown; until: number }>();

async function redis(command: (string | number)[]): Promise<unknown> {
  const url = process.env["UPSTASH_REDIS_REST_URL"], token = process.env["UPSTASH_REDIS_REST_TOKEN"];
  if (!url || !token) return undefined;
  const response = await fetch(url, {
    method: "POST", headers: { Authorization: `Bearer ${token}` },
    body: JSON.stringify(command), signal: AbortSignal.timeout(1500),
  });
  if (!response.ok) throw new Error("Cache unavailable");
  return ((await response.json()) as { result: unknown }).result;
}

export async function cached<T>(key: string, seconds: number, load: () => Promise<T>): Promise<T> {
  const local = memory.get(key);
  if (local && local.until > Date.now()) return local.value as T;
  try {
    const stored = await redis(["GET", key]);
    if (typeof stored === "string") return JSON.parse(stored) as T;
  } catch { /* fall through to the source */ }
  try {
    const value = await load();
    memory.set(key, { value, until: Date.now() + seconds * 1000 });
    await redis(["SET", key, JSON.stringify(value), "EX", seconds]).catch(() => undefined);
    return value;
  } catch (error) {
    if (local) return local.value as T; // slightly old beats an error
    throw error;
  }
}

export async function forget(key: string) {
  memory.delete(key);
  await redis(["DEL", key]).catch(() => undefined);
}
