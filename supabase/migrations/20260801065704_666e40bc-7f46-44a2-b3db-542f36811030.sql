CREATE TABLE public.custom_rooms (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code text NOT NULL UNIQUE,
  host_id text NOT NULL,
  host_name text NOT NULL DEFAULT 'Host',
  duration_seconds integer NOT NULL DEFAULT 300,
  status text NOT NULL DEFAULT 'lobby',
  countdown_at timestamptz,
  started_at timestamptz,
  ends_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE public.custom_room_players (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  room_id uuid NOT NULL REFERENCES public.custom_rooms(id) ON DELETE CASCADE,
  player_id text NOT NULL,
  name text NOT NULL DEFAULT 'Player',
  color text NOT NULL DEFAULT '#22c55e',
  is_host boolean NOT NULL DEFAULT false,
  score integer NOT NULL DEFAULT 0,
  kills integer NOT NULL DEFAULT 0,
  alive boolean NOT NULL DEFAULT true,
  last_seen timestamptz NOT NULL DEFAULT now(),
  joined_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (room_id, player_id)
);

CREATE TABLE public.custom_room_events (
  id bigserial PRIMARY KEY,
  room_id uuid NOT NULL REFERENCES public.custom_rooms(id) ON DELETE CASCADE,
  kind text NOT NULL,
  message text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX idx_custom_room_players_room ON public.custom_room_players(room_id);
CREATE INDEX idx_custom_room_events_room ON public.custom_room_events(room_id, created_at DESC);

GRANT SELECT ON public.custom_rooms TO anon, authenticated;
GRANT SELECT, UPDATE ON public.custom_room_players TO anon, authenticated;
GRANT SELECT, INSERT ON public.custom_room_events TO anon, authenticated;
GRANT USAGE, SELECT ON SEQUENCE public.custom_room_events_id_seq TO anon, authenticated;
GRANT ALL ON public.custom_rooms TO service_role;
GRANT ALL ON public.custom_room_players TO service_role;
GRANT ALL ON public.custom_room_events TO service_role;
GRANT ALL ON SEQUENCE public.custom_room_events_id_seq TO service_role;

ALTER TABLE public.custom_rooms ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.custom_room_players ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.custom_room_events ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Rooms are viewable by everyone" ON public.custom_rooms FOR SELECT TO anon, authenticated USING (true);
CREATE POLICY "Room players are viewable by everyone" ON public.custom_room_players FOR SELECT TO anon, authenticated USING (true);
CREATE POLICY "Room events are viewable by everyone" ON public.custom_room_events FOR SELECT TO anon, authenticated USING (true);

CREATE POLICY "Players can update their live stats" ON public.custom_room_players FOR UPDATE TO anon, authenticated USING (true) WITH CHECK (true);
CREATE POLICY "Players can post room events" ON public.custom_room_events FOR INSERT TO anon, authenticated WITH CHECK (true);

ALTER TABLE public.custom_rooms REPLICA IDENTITY FULL;
ALTER TABLE public.custom_room_players REPLICA IDENTITY FULL;
ALTER TABLE public.custom_room_events REPLICA IDENTITY FULL;

ALTER PUBLICATION supabase_realtime ADD TABLE public.custom_rooms;
ALTER PUBLICATION supabase_realtime ADD TABLE public.custom_room_players;
ALTER PUBLICATION supabase_realtime ADD TABLE public.custom_room_events;