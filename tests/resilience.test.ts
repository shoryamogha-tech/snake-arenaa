import { expect, test } from "bun:test";
import { createBreaker, resilientFetch, withTimeout } from "../src/lib/resilience";
import { cached, forget } from "../src/lib/cache.server";

const options = (fetcher: unknown) => ({ breaker: createBreaker(99), fetcher: fetcher as typeof fetch, timeoutMs: 50, writeTimeoutMs: 50 });

test("reads are retried, writes are sent once", async () => {
  let calls = 0;
  const failing = async () => { calls++; return new Response("", { status: 503 }); };
  await resilientFetch("http://x", {}, options(failing));
  expect(calls).toBe(3);
  calls = 0;
  await resilientFetch("http://x", { method: "POST" }, options(failing));
  expect(calls).toBe(1);
});

test("a hung request times out", async () => {
  const hung = (_: unknown, init: RequestInit) => new Promise((_r, reject) => init.signal!.addEventListener("abort", () => reject(new Error("aborted"))));
  await expect(resilientFetch("http://x", { method: "POST" }, options(hung))).rejects.toThrow("aborted");
  await expect(withTimeout(new Promise(() => {}), 20)).rejects.toThrow("timed out");
});

test("the breaker opens, then recovers after one trial", async () => {
  let time = 0;
  const breaker = createBreaker(2, 1000, () => time);
  const fail = () => Promise.reject(new Error("down"));
  await expect(breaker.run(fail)).rejects.toThrow("down");
  await expect(breaker.run(fail)).rejects.toThrow("down");
  await expect(breaker.run(async () => 1)).rejects.toThrow("temporarily unavailable");
  time = 1001;
  expect(await breaker.run(async () => 1)).toBe(1);
  expect(await breaker.run(async () => 2)).toBe(2);
});

test("the cache reuses a value, serves stale data on failure and can be cleared", async () => {
  let loads = 0;
  const load = async () => ++loads;
  expect(await cached("k", 60, load)).toBe(1);
  expect(await cached("k", 60, load)).toBe(1);
  await forget("k");
  expect(await cached("k", 0, load)).toBe(2);
  expect(await cached("k", 0, () => Promise.reject(new Error("db")))).toBe(2);
});
