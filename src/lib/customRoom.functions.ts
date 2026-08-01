import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

const playerSchema = z.object({
  playerId: z.string().trim().min(6).max(64),
  name: z.string().trim().min(1).max(16),
});

const CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

function randomCode() {
  let out = "";
  for (let i = 0; i < 6; i++) {
    out += CODE_ALPHABET[Math.floor(Math.random() * CODE_ALPHABET.length)];
  }
  return out;
}

export const createCustomRoom = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) =>
    playerSchema
      .extend({
        durationSeconds: z.union([z.literal(180), z.literal(300), z.literal(600)]),
        color: z.string().trim().max(16).default("#22c55e"),
      })
      .parse(input),
  )
  .handler(async ({ data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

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

      await supabaseAdmin.from("custom_room_players").insert({
        room_id: room.id,
        player_id: data.playerId,
        name: data.name,
        color: data.color,
        is_host: true,
      });
      await supabaseAdmin.from("custom_room_events").insert({
        room_id: room.id,
        kind: "join",
        message: `${data.name} created the room`,
      });

      return { ok: true as const, room };
    }

    return { ok: false as const, error: "Could not generate a free room code." };
  });

export const joinCustomRoom = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) =>
    playerSchema
      .extend({
        code: z
          .string()
          .trim()
          .toUpperCase()
          .regex(/^[A-Z0-9]{6}$/, "Room codes are 6 letters/numbers"),
        color: z.string().trim().max(16).default("#22c55e"),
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
      .select("id")
      .eq("room_id", room.id)
      .eq("player_id", data.playerId)
      .maybeSingle();

    if (!existing && (count ?? 0) >= 12) {
      return { ok: false as const, error: "This room is full (12 players)." };
    }

    if (existing) {
      await supabaseAdmin
        .from("custom_room_players")
        .update({ name: data.name, color: data.color, last_seen: new Date().toISOString() })
        .eq("id", existing.id);
    } else {
      await supabaseAdmin.from("custom_room_players").insert({
        room_id: room.id,
        player_id: data.playerId,
        name: data.name,
        color: data.color,
        is_host: room.host_id === data.playerId,
      });
      await supabaseAdmin.from("custom_room_events").insert({
        room_id: room.id,
        kind: "join",
        message: `${data.name} joined the room`,
      });
    }

    return { ok: true as const, room };
  });

export const startCustomMatch = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) =>
    z.object({ playerId: z.string().min(6).max(64), roomId: z.string().uuid() }).parse(input),
  )
  .handler(async ({ data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: room } = await supabaseAdmin
      .from("custom_rooms")
      .select()
      .eq("id", data.roomId)
      .maybeSingle();

    if (!room) return { ok: false as const, error: "Room no longer exists." };
    if (room.host_id !== data.playerId) return { ok: false as const, error: "Only the host can start." };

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
      .update({ score: 0, kills: 0, alive: true })
      .eq("room_id", room.id);

    return { ok: true as const, room: updated };
  });

export const rematchCustomRoom = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) =>
    z.object({ playerId: z.string().min(6).max(64), roomId: z.string().uuid() }).parse(input),
  )
  .handler(async ({ data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: room } = await supabaseAdmin
      .from("custom_rooms")
      .select()
      .eq("id", data.roomId)
      .maybeSingle();
    if (!room) return { ok: false as const, error: "Room no longer exists." };
    if (room.host_id !== data.playerId) return { ok: false as const, error: "Only the host can rematch." };

    const { data: updated, error } = await supabaseAdmin
      .from("custom_rooms")
      .update({ status: "lobby", countdown_at: null, started_at: null, ends_at: null })
      .eq("id", room.id)
      .select()
      .single();
    if (error) return { ok: false as const, error: "Could not reset the room." };

    await supabaseAdmin
      .from("custom_room_players")
      .update({ score: 0, kills: 0, alive: true })
      .eq("room_id", room.id);
    await supabaseAdmin.from("custom_room_events").insert({
      room_id: room.id,
      kind: "system",
      message: "Host started a rematch",
    });

    return { ok: true as const, room: updated };
  });

export const endCustomMatch = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) => z.object({ roomId: z.string().uuid() }).parse(input))
  .handler(async ({ data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: room } = await supabaseAdmin
      .from("custom_rooms")
      .select()
      .eq("id", data.roomId)
      .maybeSingle();
    if (!room) return { ok: false as const, error: "Room no longer exists." };
    // authoritative: only end once the server clock passes ends_at
    if (room.ends_at && Date.parse(room.ends_at) > Date.now()) {
      return { ok: false as const, error: "Match still running." };
    }
    await supabaseAdmin.from("custom_rooms").update({ status: "ended" }).eq("id", room.id);
    return { ok: true as const };
  });

export const leaveCustomRoom = createServerFn({ method: "POST" })
  .inputValidator((input: unknown) =>
    z.object({ playerId: z.string().min(6).max(64), roomId: z.string().uuid() }).parse(input),
  )
  .handler(async ({ data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: room } = await supabaseAdmin
      .from("custom_rooms")
      .select()
      .eq("id", data.roomId)
      .maybeSingle();
    if (!room) return { ok: true as const, closed: true };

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
