-- Removes rights the app does not use. All game data goes through server functions
-- with the service role, which these statements do not affect.
-- Take a backup first. Run in the Supabase / Lovable Cloud SQL editor.
BEGIN;
-- Leftover online mode: these let any visitor with the public key write to the database.
REVOKE EXECUTE ON FUNCTION public.online_join(text, text) FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.online_sync(text, double precision, boolean, text) FROM PUBLIC, anon, authenticated;
-- Row level security already blocks these; TRUNCATE is not covered by it.
REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON public.custom_rooms, public.custom_room_players, public.custom_room_events,
  public.ranked_player_profiles, public.online_arenas, public.online_sessions FROM anon, authenticated;
COMMIT;

-- To undo the function change:
-- GRANT EXECUTE ON FUNCTION public.online_join(text, text) TO anon, authenticated;
-- GRANT EXECUTE ON FUNCTION public.online_sync(text, double precision, boolean, text) TO anon, authenticated;
