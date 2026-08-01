import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";

const bodySchema = z.object({
  roomId: z.string().uuid(),
  playerId: z.string().min(6).max(64),
});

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
        await supabaseAdmin.from("custom_rooms").delete().eq("id", room.id);
        return new Response("ok");
      },
    },
  },
});
