CREATE VIEW public.ranked_leaderboard WITH (security_barrier = true) AS
SELECT display_name, best_score, most_kills, games_played, xp, updated_at
FROM public.ranked_player_profiles;
COMMENT ON VIEW public.ranked_leaderboard IS 'Public read-only leaderboard projection; excludes player keys, coin balances and private profile fields.';
REVOKE ALL ON public.ranked_leaderboard FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.ranked_leaderboard TO anon, authenticated;
GRANT SELECT ON public.ranked_leaderboard TO service_role;
DROP POLICY "Public ranked leaderboard is readable" ON public.ranked_player_profiles;
REVOKE SELECT ON public.ranked_player_profiles FROM PUBLIC, anon, authenticated;
DROP POLICY "Rooms are viewable by everyone" ON public.custom_rooms;
REVOKE SELECT ON public.custom_rooms FROM PUBLIC, anon, authenticated;