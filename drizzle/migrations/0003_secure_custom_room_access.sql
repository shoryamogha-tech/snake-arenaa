ALTER TABLE public.custom_room_players ADD COLUMN access_token_hash text;

DROP POLICY IF EXISTS "Players can update their live stats" ON public.custom_room_players;
DROP POLICY IF EXISTS "Room players are viewable by everyone" ON public.custom_room_players;

DROP POLICY IF EXISTS "Players can post room events" ON public.custom_room_events;
DROP POLICY IF EXISTS "Room events are viewable by everyone" ON public.custom_room_events;