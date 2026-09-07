CREATE TABLE public.ranked_player_profiles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  player_key_hash text NOT NULL UNIQUE,
  display_name text NOT NULL DEFAULT 'Player',
  best_score integer NOT NULL DEFAULT 0 CHECK (best_score >= 0),
  longest_snake integer NOT NULL DEFAULT 0 CHECK (longest_snake >= 0),
  most_kills integer NOT NULL DEFAULT 0 CHECK (most_kills >= 0),
  games_played integer NOT NULL DEFAULT 0 CHECK (games_played >= 0),
  coins integer NOT NULL DEFAULT 0 CHECK (coins >= 0),
  xp integer NOT NULL DEFAULT 0 CHECK (xp >= 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.ranked_player_profiles TO anon, authenticated;
GRANT ALL ON public.ranked_player_profiles TO service_role;
ALTER TABLE public.ranked_player_profiles ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Public ranked leaderboard is readable"
ON public.ranked_player_profiles
FOR SELECT
TO anon, authenticated
USING (true);
CREATE INDEX ranked_player_profiles_best_score_idx ON public.ranked_player_profiles (best_score DESC, updated_at ASC);
CREATE INDEX ranked_player_profiles_weekly_idx ON public.ranked_player_profiles (updated_at DESC, best_score DESC);