/** Timeouts, safe retries and a circuit breaker for calls to outside services. */
export function createBreaker(threshold = 5, cooldownMs = 15_000, now: () => number = Date.now) {
  let failures = 0, openUntil = 0, probing = false;
  return {
    async run<T>(task: () => Promise<T>, failed: (result: T) => boolean = () => false): Promise<T> {
      const open = failures >= threshold;
      // While open, fail at once; after the cooldown let a single trial through.
      if (open && (now() < openUntil || probing)) throw new Error("Service temporarily unavailable.");
      if (open) probing = true;
      const record = (ok: boolean) => {
        probing = false;
        failures = ok ? 0 : failures + 1;
        if (failures >= threshold) openUntil = now() + cooldownMs;
      };
      try {
        const result = await task();
        record(!failed(result));
        return result;
      } catch (error) {
        record(false);
        throw error;
      }
    },
  };
}

const database = createBreaker();

/** Only reads are retried: repeating a write could pay a reward twice. */
export async function resilientFetch(
  input: RequestInfo | URL, init: RequestInit = {},
  { timeoutMs = 8000, writeTimeoutMs = 20_000, retries = 2, breaker = database, fetcher = fetch as typeof fetch } = {},
): Promise<Response> {
  const method = (init.method ?? (input instanceof Request ? input.method : "GET")).toUpperCase();
  const read = method === "GET" || method === "HEAD";
  const attempts = read ? retries + 1 : 1;
  // Cutting a write off early could report failure for a reward that was saved.
  const limit = read ? timeoutMs : Math.max(timeoutMs, writeTimeoutMs);
  for (let attempt = 1; ; attempt++) {
    try {
      const signal = init.signal ? AbortSignal.any([init.signal, AbortSignal.timeout(limit)]) : AbortSignal.timeout(limit);
      const response = await breaker.run(() => fetcher(input, { ...init, signal }), (r) => r.status >= 500);
      if (response.status < 500 || attempt >= attempts) return response;
    } catch (error) {
      if (attempt >= attempts) throw error;
    }
    await new Promise((resolve) => setTimeout(resolve, 200 * 2 ** (attempt - 1)));
  }
}

/** Stops the screen waiting for ever. The request itself is not cancelled, so use it for reads. */
export function withTimeout<T>(promise: Promise<T>, ms = 10_000): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("The request timed out.")), ms);
    promise.then(resolve, reject).finally(() => clearTimeout(timer));
  });
}
