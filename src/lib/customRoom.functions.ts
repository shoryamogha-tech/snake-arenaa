import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { matchScoreSchema } from "./game/matchScore";
import { capMatchStats, FINAL_REPORT_GRACE_MS, HOST_GRACE_MS } from "./game/roomRules";

const MAX_PLAYERS = 12;
// Phones freeze background tabs (for example while sharing the code), so be patient.
const PLAYER_TIMEOUT_MS = 90_000;

const playerSchema = z.object({
  playerId: z.string().trim().min(6).max(64),
  name: z.string().trim().min(1).max(16),
});
const accessTokenSchema = z.string().regex(/^[\da-f]{64}$/i);

function createRoomAccessToken() {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

async function hashRoomAccessToken(token: string) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

async function verifyRoomPlayer(supabaseAdmin: any, roomId: string, playerId: string, accessToken: string) {
  const tokenHash = await hashRoomAccessToken(accessToken);
  const { data, error } = await supabaseAdmin
    .from("custom_room_players")
    .select("id, name, is_host, last_seen")
    .eq("room_id", roomId)
    .eq("player_id", playerId)
    .eq("access_token_hash", tokenHash)
    .maybeSingle();
  // A database hiccup is not the same as losing membership.
  if (error) throw new Error("Could not check room access.");
  return data;
}

const CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

function randomCode() {
  let out = "";
  for (let i = 0; i < 6; i++) {
    out += CODE_ALPHABET[Math.floor(Math.random() * CODE_ALPHABET.length)];
  }
  return out;
}

export const createCustomRoom = createServerFn({ method: "POST" })
  .validator((input: unknown) =>
    playerSchema
      .extend({
        durationSeconds: z.union([z.literal(180), z.literal(300), z.literal(600)]),
        color: z.string().trim().max(16).default("#22c55e"),
      })
      .parse(input),
  )
  .handler(async ({ data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const accessToken = createRoomAccessToken();
    const accessTokenHash = await hashRoomAccessToken(accessToken);

    // purge stale rooms so codes stay reusable and lobbies don't pile up
    const stale = new Date(Date.now() - 2 * 60 * 60 * 1000).toISOString();
    await supabaseAdmin.from("custom_rooms").delete().lt("created_at", stale);

    for (let attempt = 0; attempt < 8; attempt++) {
      const code = randomCode();
      const { data: room, error } = await supabaseAdmin
        .from("custom_rooms")
        .insert({
          code,
          host_id: data.playerId,
          host_name: data.name,
          duration_seconds: data.durationSeconds,
          status: "lobby",
        })
        .select()
        .single();

      if (error) {
        if (error.code === "23505") continue; // code collision, retry
        return { ok: false as const, error: "Could not create the room. Try again." };
      }

      const { error: hostError } = await supabaseAdmin.from("custom_room_players").insert({
        room_id: room.id,
        player_id: data.playerId,
        name: data.name,
        color: data.color,
        is_host: true,
        access_token_hash: accessTokenHash,
      });
      if (hostError) {
        await supabaseAdmin.from("custom_rooms").delete().eq("id", room.id);
        return { ok: false as const, error: "Could not create the room. Try again." };
      }
      await supabaseAdmin.from("custom_room_events").insert({
        room_id: room.id,
        kind: "join",
        message: `${data.name} created the room`,
      });

      return { ok: true as const, room, accessToken };
    }

    return { ok: false as const, error: "Could not generate a free room code." };
  });

export const joinCustomRoom = createServerFn({ method: "POST" })
  .validator((input: unknown) =>
    playerSchema
      .extend({
        code: z
          .string()
          .trim()
          .toUpperCase()
          .regex(/^[A-Z0-9]{6}$/, "Room codes are 6 letters/numbers"),
        color: z.string().trim().max(16).default("#22c55e"),
        accessToken: accessTokenSchema.optional(),
      })
      .parse(input),
  )
  .handler(async ({ data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    const { data: room } = await supabaseAdmin
      .from("custom_rooms")
      .select()
      .eq("code", data.code)
      .maybeSingle();

    if (!room) return { ok: false as const, error: "No room found with that code." };
    if (room.status === "ended") return { ok: false as const, error: "That match has already finished." };

    const { count } = await supabaseAdmin
      .from("custom_room_players")
      .select("id", { count: "exact", head: true })
      .eq("room_id", room.id);

    const { data: existing } = await supabaseAdmin
      .from("custom_room_players")
      .select("id,access_token_hash")
      .eq("room_id", room.id)
      .eq("player_id", data.playerId)
      .maybeSingle();

    if (!existing && (count ?? 0) >= MAX_PLAYERS) {
      return { ok: false as const, error: "This room is full (12 players)." };
    }

    if (existing) {
      let accessToken = data.accessToken;
      if (accessToken) {
        if (!(await verifyRoomPlayer(supabaseAdmin, room.id, data.playerId, accessToken))) {
          return { ok: false as const, error: "This player is already in the room on another session." };
        }
      } else {
        return { ok: false as const, error: "This player is already in the room on another session." };
      }
      await supabaseAdmin
        .from("custom_room_players")
        .update({ name: data.name, color: data.color, last_seen: new Date().toISOString() })
        .eq("id", existing.id);
      return { ok: true as const, room, accessToken };
    } else {
      const accessToken = createRoomAccessToken();
      const accessTokenHash = await hashRoomAccessToken(accessToken);
      const { error: joinError } = await supabaseAdmin.from("custom_room_players").insert({
        room_id: room.id,
        player_id: data.playerId,
        name: data.name,
        color: data.color,
        is_host: room.host_id === data.playerId,
        access_token_hash: accessTokenHash,
      });
      if (joinError) return { ok: false as const, error: "Could not join the room. Try again." };
      // Several people can pass the count check at once, so check the seat again.
      const { data: seats } = await supabaseAdmin
        .from("custom_room_players").select("player_id").eq("room_id", room.id).order("joined_at");
      const seat = (seats ?? []).findIndex((row: { player_id: string }) => row.player_id === data.playerId);
      if (seat >= MAX_PLAYERS) {
        await supabaseAdmin.from("custom_room_players").delete().eq("room_id", room.id).eq("player_id", data.playerId);
        return { ok: false as const, error: "This room is full (12 players)." };
      }
      await supabaseAdmin.from("custom_room_events").insert({
        room_id: room.id,
        kind: "join",
        message: `${data.name} joined the room`,
      });
      return { ok: true as const, room, accessToken };
    }
  });

export const getCustomRoomState = createServerFn({ method: "POST" })
  .validator((input: unknown) => z.object({
    roomId: z.string().uuid(), playerId: playerSchema.shape.playerId, accessToken: accessTokenSchema,
  }).parse(input))
  .handler(async ({ data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: found, error: roomError } = await supabaseAdmin
      .from("custom_rooms").select("*").eq("id", data.roomId).maybeSingle();
    if (roomError) throw new Error("Could not load the room.");
    // Checked first: closing a room also removes its players.
    if (!found) return { ok: false as const, error: "The host closed this room." };
    const member = await verifyRoomPlayer(supabaseAdmin, data.roomId, data.playerId, data.accessToken);
    if (!member) return { ok: false as const, error: "You were disconnected. Join again with the room code." };

    const now = Date.now();
    if (now - Date.parse(member.last_seen) > 5000) {
      await supabaseAdmin.from("custom_room_players")
        .update({ last_seen: new Date(now).toISOString() }).eq("id", member.id);
    }

    const room = { ...found };
    if (room.status === "countdown" && room.ends_at && Date.parse(room.ends_at) <= now) {
      // The server ends the match, so a wrong device clock cannot leave it running.
      await supabaseAdmin.from("custom_rooms").update({ status: "ended" }).eq("id", room.id).eq("status", "countdown");
      room.status = "ended";
    } else if (room.status === "countdown" && room.started_at && Date.parse(room.started_at) <= now) {
      room.status = "active";
    }

    // If the host has gone quiet, the longest-seated active player takes over.
    if (!member.is_host) {
      const { data: host } = await supabaseAdmin.from("custom_room_players")
        .select("last_seen").eq("room_id", room.id).eq("is_host", true).maybeSingle();
      if (!host || now - Date.parse(host.last_seen) > HOST_GRACE_MS) {
        const { data: active } = await supabaseAdmin.from("custom_room_players")
          .select("id").eq("room_id", room.id).eq("is_host", false)
          .gt("last_seen", new Date(now - 15_000).toISOString()).order("joined_at").limit(1);
        // Only the chosen player claims the role, and only if nobody else has.
        if (active?.[0]?.id === member.id) {
          const { data: claimed } = await supabaseAdmin.from("custom_rooms")
            .update({ host_id: data.playerId, host_name: member.name })
            .eq("id", room.id).eq("host_id", room.host_id).select("id");
          if (claimed?.length) {
            await supabaseAdmin.from("custom_room_players").update({ is_host: false }).eq("room_id", room.id).eq("is_host", true);
            await supabaseAdmin.from("custom_room_players").update({ is_host: true }).eq("id", member.id);
            await supabaseAdmin.from("custom_room_events")
              .insert({ room_id: room.id, kind: "system", message: `${member.name} is now the host` });
            room.host_id = data.playerId;
            member.is_host = true;
          }
        }
      }
    }

    // Between matches, drop players who have gone away.
    if (room.status === "lobby" || room.status === "ended") {
      const { data: gone } = await supabaseAdmin.from("custom_room_players").delete()
        .eq("room_id", room.id).eq("is_host", false)
        .lt("last_seen", new Date(now - PLAYER_TIMEOUT_MS).toISOString()).select("name");
      for (const player of gone ?? []) {
        await supabaseAdmin.from("custom_room_events")
          .insert({ room_id: room.id, kind: "leave", message: `${player.name} disconnected` });
      }
    }

    const [{ data: players, error: playersError }, { data: events }] = await Promise.all([
      supabaseAdmin.from("custom_room_players").select("id,room_id,player_id,name,color,is_host,score,exact_score,kills,alive,last_seen,joined_at").eq("room_id", data.roomId).order("joined_at"),
      supabaseAdmin.from("custom_room_events").select("id,room_id,kind,message,created_at").eq("room_id", data.roomId).order("created_at", { ascending: false }).limit(8),
    ]);
    if (playersError) throw new Error("Could not load the players.");
    return { ok: true as const, room, serverNow: Date.now(), players: (players ?? []).map(player => ({ ...player, score: player.exact_score ?? player.score })), events: events ?? [] };
  });

export const startCustomMatch = createServerFn({ method: "POST" })
  .validator((input: unknown) =>
    z.object({ playerId: z.string().min(6).max(64), roomId: z.string().uuid(), accessToken: accessTokenSchema }).parse(input),
  )
  .handler(async ({ data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: room } = await supabaseAdmin
      .from("custom_rooms")
      .select()
      .eq("id", data.roomId)
      .maybeSingle();

    if (!room) return { ok: false as const, error: "Room no longer exists." };
    const member = await verifyRoomPlayer(supabaseAdmin, room.id, data.playerId, data.accessToken);
    if (room.host_id !== data.playerId || !member?.is_host) return { ok: false as const, error: "Only the host can start." };
    if (room.status !== "lobby") return { ok: false as const, error: "The match has already started." };

    const now = Date.now();
    const startedAt = new Date(now + 5000);
    const endsAt = new Date(now + 5000 + room.duration_seconds * 1000);

    const { data: updated, error } = await supabaseAdmin
      .from("custom_rooms")
      .update({
        status: "countdown",
        countdown_at: new Date(now).toISOString(),
        started_at: startedAt.toISOString(),
        ends_at: endsAt.toISOString(),
      })
      .eq("id", room.id)
      .select()
      .single();

    if (error) return { ok: false as const, error: "Could not start the match." };

    await supabaseAdmin
      .from("custom_room_players")
      .update({ score: 0, exact_score: 0, kills: 0, alive: true })
      .eq("room_id", room.id);

    return { ok: true as const, room: updated };
  });

export const rematchCustomRoom = createServerFn({ method: "POST" })
  .validator((input: unknown) =>
    z.object({ playerId: z.string().min(6).max(64), roomId: z.string().uuid(), accessToken: accessTokenSchema }).parse(input),
  )
  .handler(async ({ data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: room } = await supabaseAdmin
      .from("custom_rooms")
      .select()
      .eq("id", data.roomId)
      .maybeSingle();
    if (!room) return { ok: false as const, error: "Room no longer exists." };
    const member = await verifyRoomPlayer(supabaseAdmin, room.id, data.playerId, data.accessToken);
    if (room.host_id !== data.playerId || !member?.is_host) return { ok: false as const, error: "Only the host can rematch." };

    const { data: updated, error } = await supabaseAdmin
      .from("custom_rooms")
      .update({ status: "lobby", countdown_at: null, started_at: null, ends_at: null })
      .eq("id", room.id)
      .select()
      .single();
    if (error) return { ok: false as const, error: "Could not reset the room." };

    await supabaseAdmin
      .from("custom_room_players")
      .update({ score: 0, exact_score: 0, kills: 0, alive: true })
      .eq("room_id", room.id);
    await supabaseAdmin.from("custom_room_events").insert({
      room_id: room.id,
      kind: "system",
      message: "Host started a rematch",
    });

    return { ok: true as const, room: updated };
  });

export const leaveCustomRoom = createServerFn({ method: "POST" })
  .validator((input: unknown) =>
    z.object({ playerId: z.string().min(6).max(64), roomId: z.string().uuid(), accessToken: accessTokenSchema }).parse(input),
  )
  .handler(async ({ data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: room } = await supabaseAdmin
      .from("custom_rooms")
      .select()
      .eq("id", data.roomId)
      .maybeSingle();
    if (!room) return { ok: true as const, closed: true };

    const member = await verifyRoomPlayer(supabaseAdmin, room.id, data.playerId, data.accessToken);
    if (!member) return { ok: false as const, error: "Room access expired." };

    // host leaving terminates the room for everyone; no host reassignment
    if (room.host_id === data.playerId) {
      await supabaseAdmin.from("custom_rooms").delete().eq("id", room.id);
      return { ok: true as const, closed: true };
    }

    const { data: leaving } = await supabaseAdmin
      .from("custom_room_players")
      .select("name")
      .eq("room_id", room.id)
      .eq("player_id", data.playerId)
      .maybeSingle();

    await supabaseAdmin
      .from("custom_room_players")
      .delete()
      .eq("room_id", room.id)
      .eq("player_id", data.playerId);

    if (leaving) {
      await supabaseAdmin.from("custom_room_events").insert({
        room_id: room.id,
        kind: "leave",
        message: `${leaving.name} left the room`,
      });
    }
    return { ok: true as const, closed: false };
  });

export const updateCustomRoomPlayerStats = createServerFn({ method: "POST" })
  .validator((input: unknown) => z.object({
    roomId: z.string().uuid(), playerId: playerSchema.shape.playerId, accessToken: accessTokenSchema,
    score: matchScoreSchema, kills: z.number().int().min(0).max(100_000), alive: z.boolean(),
  }).parse(input))
  .handler(async ({ data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const member = await verifyRoomPlayer(supabaseAdmin, data.roomId, data.playerId, data.accessToken);
    if (!member) return { ok: false as const };
    const { data: room } = await supabaseAdmin
      .from("custom_rooms").select("status,started_at,ends_at").eq("id", data.roomId).maybeSingle();
    const now = Date.now();
    // Stats only count while this match is running, plus a moment for the last report.
    if (!room?.started_at || !room.ends_at || room.status === "lobby" || now > Date.parse(room.ends_at) + FINAL_REPORT_GRACE_MS) {
      return { ok: false as const };
    }
    const elapsed = (Math.min(now, Date.parse(room.ends_at)) - Date.parse(room.started_at)) / 1000;
    const { score, kills } = capMatchStats(data.score, data.kills, elapsed);
    const { error } = await supabaseAdmin.from("custom_room_players").update({
      score: Math.round(score), exact_score: score, kills, alive: data.alive, last_seen: new Date().toISOString(),
    }).eq("room_id", data.roomId).eq("player_id", data.playerId);
    return { ok: !error } as const;
  });

export const postCustomRoomEvent = createServerFn({ method: "POST" })
  .validator((input: unknown) => z.object({
    roomId: z.string().uuid(), playerId: playerSchema.shape.playerId, accessToken: accessTokenSchema,
    kind: z.enum(["kill", "respawn"]), message: z.string().trim().min(1).max(120),
  }).parse(input))
  .handler(async ({ data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const member = await verifyRoomPlayer(supabaseAdmin, data.roomId, data.playerId, data.accessToken);
    if (!member) return { ok: false as const };
    // Players may only post feed lines about themselves.
    if (!data.message.startsWith(member.name) && !data.message.endsWith(member.name)) return { ok: false as const };
    const { error } = await supabaseAdmin.from("custom_room_events").insert({
      room_id: data.roomId, kind: data.kind, message: data.message,
    });
    return { ok: !error } as const;
  });
