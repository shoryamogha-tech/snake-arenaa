import { beforeEach, describe, expect, test } from "bun:test";
import { addPending, adjustCoins, readCoins, readPending, writeServerCoins } from "../src/lib/economy";

const store = new Map<string, string>();
Object.assign(globalThis, {
  window: { dispatchEvent: () => true },
  localStorage: {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => void store.set(key, value),
  },
});

describe("wallet survives server reloads", () => {
  beforeEach(() => store.clear());

  test("an unsynced purchase is not refunded by the server balance", () => {
    writeServerCoins(5000);
    adjustCoins(-2000);
    writeServerCoins(5000);
    expect(readCoins()).toBe(3000);
  });

  test("syncing clears only what was sent", () => {
    adjustCoins(500);
    const sent = readPending();
    adjustCoins(30);
    addPending(-sent);
    writeServerCoins(1500);
    expect(readPending()).toBe(30);
    expect(readCoins()).toBe(1530);
  });
});
