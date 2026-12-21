ALTER TABLE public.custom_room_players ADD COLUMN exact_score numeric;
ALTER TABLE public.custom_room_players ADD CONSTRAINT custom_room_players_exact_score_range CHECK (exact_score IS NULL OR (exact_score >= 0 AND exact_score <= 1000000));
COMMENT ON COLUMN public.custom_room_players.exact_score IS 'Exact fractional food score; legacy integer score remains compatible with older clients.';