import { expect, test } from "bun:test";
import { detectPlatform } from "../src/lib/platform";

test("the portal is detected from the address or the referrer", () => {
  expect(detectPlatform("", "games.crazygames.com", "")).toBe("crazygames");
  expect(detectPlatform("", "abc.poki-gdn.com", "")).toBe("poki");
  expect(detectPlatform("", "cdn.example.net", "https://poki.com/en/g/x")).toBe("poki");
  expect(detectPlatform("?platform=poki", "localhost", "")).toBe("poki");
  expect(detectPlatform("", "notcrazygames.example", "")).toBe("other");
});
