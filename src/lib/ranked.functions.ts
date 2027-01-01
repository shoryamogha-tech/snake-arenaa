import { createHash } from "crypto";
import { resilientFetch } from "./resilience";
import { createServerFn } from "@tanstack/react-start";
import { createClient } from "@supabase/supabase-js";
import { z } from "zod";
import type { Database } from "@/integrations/supabase/types";
import { matchReward } from "./economy";

const playerKeySchema = z.string().min(32).max(160);

function hashPlayerKey(playerKey: string) {
  return createHash("sha256").update(playerKey).digest("hex");
}

const LEADERBOARD_KEY = "snake:leaderboard:v1";

async function loadLeaderboard() {
  const key = process.env["SUPABASE_PUBLISHABLE_KEY"]!;
  const supabasePublic = createClient<Database>(process.env["SUPABASE_URL"]!, key, {
    auth: { persistSession: false },
    global: {
      fetch: (input, init) => {
        const headers = new Headers(init?.headers);
        if (key.startsWith("sb_") && headers.get("Authorization") === `Bearer ${key}`) {
          headers.delete("Authorization");
        }
        headers.set("apikey", key);
        return resilientFetch(input, { ...init, headers });
      },
    },
  });

  const { data, error } = await supabasePublic
    .from("ranked_leaderboard")
    .select("display_name,best_score,most_kills,games_played,xp,updated_at")
    .order("best_score", { ascending: false })
    .order("updated_at", { ascending: true })
    .limit(50)
    .returns<Pick<Database["public"]["Tables"]["ranked_player_profiles"]["Row"],
      "display_name" | "best_score" | "most_kills" | "games_played" | "xp" | "updated_at"
    >[]>();

  if (error) throw new Error(error.message);
  return data;
}

export const getRankedLeaderboard = createServerFn({ method: "GET" }).handler(async () => {
  const { cached } = await import("./cache.server");
  try {
    return { players: await cached(LEADERBOARD_KEY, 15, loadLeaderboard), error: null };
  } catch {
    return { players: [], error: "Rankings are temporarily unavailable." };
  }
});

export const getRankedProfile = createServerFn({ method: "POST" })
  .validator((input: unknown) => z.object({ playerKey: playerKeySchema }).parse(input))
  .handler(async ({ data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: profile, error } = await supabaseAdmin
      .from("ranked_player_profiles")
      .select("display_name,best_score,longest_snake,most_kills,games_played,coins,xp")
      .eq("player_key_hash", hashPlayerKey(data.playerKey))
      .maybeSingle();
    // A failed read must not look like a new player, or local coins would be added twice.
    if (error) throw new Error("Could not load the ranked profile.");
    return { profile: profile ?? null };
  });

export const submitRankedResult = createServerFn({ method: "POST" })
  .validator((input: unknown) =>
    z.object({
      playerKey: playerKeySchema,
      displayName: z.string().trim().min(1).max(16),
      score: z.number().int().min(0).max(1_000_000),
      length: z.number().int().min(0).max(1_000_100),
      kills: z.number().int().min(0).max(500),
      coinsEarned: z.number().int().min(0).max(matchReward(1_000_000, 500)),
    }).parse(input),
  )
  .handler(async ({ data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const keyHash = hashPlayerKey(data.playerKey);
    const { data: existing, error: readError } = await supabaseAdmin
      .from("ranked_player_profiles")
      .select("best_score,longest_snake,most_kills,games_played,coins,xp")
      .eq("player_key_hash", keyHash)
      .maybeSingle();
    // Saving over an unread profile would reset its coins and records.
    if (readError) return { ok: false as const, error: "Could not save this ranked result." };

    const next = {
      player_key_hash: keyHash,
      display_name: data.displayName,
      best_score: Math.max(existing?.best_score ?? 0, data.score),
      longest_snake: Math.max(existing?.longest_snake ?? 0, data.length),
      most_kills: Math.max(existing?.most_kills ?? 0, data.kills),
      games_played: (existing?.games_played ?? 0) + 1,
      coins: (existing?.coins ?? 0) + matchReward(data.score, data.kills),
      xp: (existing?.xp ?? 0) + Math.floor(data.score / 10) + data.kills * 50,
      updated_at: new Date().toISOString(),
    };

    const { data: profile, error } = await supabaseAdmin
      .from("ranked_player_profiles")
      .upsert(next, { onConflict: "player_key_hash" })
      .select("display_name,best_score,longest_snake,most_kills,games_played,coins,xp")
      .single();

    if (error) return { ok: false as const, error: "Could not save this ranked result." };
    await (await import("./cache.server")).forget(LEADERBOARD_KEY);
    return { ok: true as const, profile };
  });

/** Records purchases and other coin changes made outside a ranked result. */
export const syncRankedCoins = createServerFn({ method: "POST" })
  .validator((input: unknown) =>
    z.object({ playerKey: playerKeySchema, delta: z.number().int().min(-10_000_000).max(10_000_000) }).parse(input),
  )
  .handler(async ({ data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const keyHash = hashPlayerKey(data.playerKey);
    const { data: existing } = await supabaseAdmin
      .from("ranked_player_profiles")
      .select("coins")
      .eq("player_key_hash", keyHash)
      .maybeSingle();
    // No profile yet: the client keeps the change until its first ranked result.
    if (!existing) return { ok: false as const };

    // Matching on the old balance stops two requests overwriting each other.
    const { data: updated } = await supabaseAdmin
      .from("ranked_player_profiles")
      .update({ coins: Math.max(0, existing.coins + data.delta) })
      .eq("player_key_hash", keyHash)
      .eq("coins", existing.coins)
      .select("coins")
      .maybeSingle();
    return updated ? { ok: true as const, coins: updated.coins } : { ok: false as const };
  });
