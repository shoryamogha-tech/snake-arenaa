import { describe, expect, test } from "bun:test";

const url = process.env["SUPABASE_URL"];
const key = process.env["SUPABASE_PUBLISHABLE_KEY"];

async function publicRead(path: string) {
  if (!url || !key) throw new Error("Cloud public connection is required for these integration tests.");
  return fetch(`${url}/rest/v1/${path}`, { headers: { apikey: key } });
}

describe("public access to rankings and private rooms", () => {
  for (const table of ["ranked_player_profiles", "custom_rooms"]) {
    test(`public callers cannot read ${table}`, async () => {
      const response = await publicRead(`${table}?select=*&limit=1`);
      expect([401, 403]).toContain(response.status);
    });
  }

  test("public rankings expose only the approved leaderboard fields", async () => {
    const response = await publicRead("ranked_leaderboard?select=*&limit=50");
    expect(response.status).toBe(200);
    const rows = await response.json() as Record<string, unknown>[];
    expect(rows.length).toBeGreaterThan(0);
    const fields = ["display_name", "best_score", "most_kills", "games_played", "xp", "updated_at"].sort();
    for (const row of rows) expect(Object.keys(row).sort()).toEqual(fields);
  });

  for (const field of ["player_key_hash", "coins"]) {
    test(`public rankings cannot request private ${field}`, async () => {
      const response = await publicRead(`ranked_leaderboard?select=${field}&limit=1`);
      expect(response.status).toBe(400);
    });
  }
});