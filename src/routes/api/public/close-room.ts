import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";

const bodySchema = z.object({
  roomId: z.string().uuid(),
  playerId: z.string().min(6).max(64),
  accessToken: z.string().regex(/^[\da-f]{64}$/i),
});

async function hashRoomAccessToken(token: string) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

// Called via navigator.sendBeacon when a host closes the tab: the room is
// host-dependent, so it must be terminated for everyone.
export const Route = createFileRoute("/api/public/close-room")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        let parsed;
        try {
          parsed = bodySchema.parse(await request.json());
        } catch {
          return new Response("Bad request", { status: 400 });
        }
        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        const { data: room } = await supabaseAdmin
          .from("custom_rooms")
          .select("id, host_id")
          .eq("id", parsed.roomId)
          .maybeSingle();
        if (!room) return new Response("ok");
        if (room.host_id !== parsed.playerId) return new Response("Forbidden", { status: 403 });
        const { data: host } = await supabaseAdmin.from("custom_room_players")
          .select("access_token_hash")
          .eq("room_id", room.id)
          .eq("player_id", parsed.playerId)
          .maybeSingle();
        if (!host?.access_token_hash || host.access_token_hash !== await hashRoomAccessToken(parsed.accessToken)) {
          return new Response("Forbidden", { status: 403 });
        }
        await supabaseAdmin.from("custom_rooms").delete().eq("id", room.id);
        return new Response("ok");
      },
    },
  },
});
