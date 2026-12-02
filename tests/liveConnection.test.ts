import { describe, expect, test } from "bun:test";
import { shouldFallbackToPractice, shouldStartPractice } from "../src/lib/game/liveConnection";

describe("Play Online fallback", () => {
  test("starts local AI immediately when no live server address is configured", () => {
    expect(shouldStartPractice(undefined)).toBe(true);
  });

  test("uses the shared live arena when a server address exists", () => {
    expect(shouldStartPractice("wss://arena.example/play")).toBe(false);
  });

  test("falls back after a terminal connection failure, but keeps matchmaking online", () => {
    expect(shouldFallbackToPractice("UNAVAILABLE")).toBe(true);
    expect(shouldFallbackToPractice("EXPIRED")).toBe(true);
    expect(shouldFallbackToPractice("MATCHMAKING")).toBe(false);
    expect(shouldFallbackToPractice("LIVE")).toBe(false);
  });
});