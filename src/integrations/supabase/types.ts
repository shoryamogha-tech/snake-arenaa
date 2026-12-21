export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "14.18"
  }
  public: {
    Tables: {
      custom_room_events: {
        Row: {
          created_at: string
          id: number
          kind: string
          message: string
          room_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: number
          kind: string
          message: string
          room_id: string
        }
        Update: {
          created_at?: string
          id?: number
          kind?: string
          message?: string
          room_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "custom_room_events_room_id_fkey"
            columns: ["room_id"]
            isOneToOne: false
            referencedRelation: "custom_rooms"
            referencedColumns: ["id"]
          },
        ]
      }
      custom_room_players: {
        Row: {
          access_token_hash: string | null
          alive: boolean
          color: string
          exact_score: number | null
          id: string
          is_host: boolean
          joined_at: string
          kills: number
          last_seen: string
          name: string
          player_id: string
          room_id: string
          score: number
        }
        ComputedFields: never
        Insert: {
          access_token_hash?: string | null
          alive?: boolean
          color?: string
          exact_score?: number | null
          id?: string
          is_host?: boolean
          joined_at?: string
          kills?: number
          last_seen?: string
          name?: string
          player_id: string
          room_id: string
          score?: number
        }
        Update: {
          access_token_hash?: string | null
          alive?: boolean
          color?: string
          exact_score?: number | null
          id?: string
          is_host?: boolean
          joined_at?: string
          kills?: number
          last_seen?: string
          name?: string
          player_id?: string
          room_id?: string
          score?: number
        }
        Relationships: [
          {
            foreignKeyName: "custom_room_players_room_id_fkey"
            columns: ["room_id"]
            isOneToOne: false
            referencedRelation: "custom_rooms"
            referencedColumns: ["id"]
          },
        ]
      }
      custom_rooms: {
        Row: {
          code: string
          countdown_at: string | null
          created_at: string
          duration_seconds: number
          ends_at: string | null
          host_id: string
          host_name: string
          id: string
          started_at: string | null
          status: string
        }
        ComputedFields: never
        Insert: {
          code: string
          countdown_at?: string | null
          created_at?: string
          duration_seconds?: number
          ends_at?: string | null
          host_id: string
          host_name?: string
          id?: string
          started_at?: string | null
          status?: string
        }
        Update: {
          code?: string
          countdown_at?: string | null
          created_at?: string
          duration_seconds?: number
          ends_at?: string | null
          host_id?: string
          host_name?: string
          id?: string
          started_at?: string | null
          status?: string
        }
        Relationships: []
      }
      online_arenas: {
        Row: {
          created_at: string
          id: string
          state: NonNullable<Json>
          tick_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          state?: NonNullable<Json>
          tick_at?: string
        }
        Update: {
          created_at?: string
          id?: string
          state?: NonNullable<Json>
          tick_at?: string
        }
        Relationships: []
      }
      online_sessions: {
        Row: {
          boosting: boolean
          color: string
          heading: number
          id: string
          name: string
          room_id: string
          seen_at: string
          token_hash: string
        }
        ComputedFields: never
        Insert: {
          boosting?: boolean
          color?: string
          heading?: number
          id?: string
          name?: string
          room_id: string
          seen_at?: string
          token_hash: string
        }
        Update: {
          boosting?: boolean
          color?: string
          heading?: number
          id?: string
          name?: string
          room_id?: string
          seen_at?: string
          token_hash?: string
        }
        Relationships: [
          {
            foreignKeyName: "online_sessions_room_id_fkey"
            columns: ["room_id"]
            isOneToOne: false
            referencedRelation: "online_arenas"
            referencedColumns: ["id"]
          },
        ]
      }
      ranked_player_profiles: {
        Row: {
          best_score: number
          coins: number
          created_at: string
          display_name: string
          games_played: number
          id: string
          longest_snake: number
          most_kills: number
          player_key_hash: string
          updated_at: string
          xp: number
        }
        ComputedFields: never
        Insert: {
          best_score?: number
          coins?: number
          created_at?: string
          display_name?: string
          games_played?: number
          id?: string
          longest_snake?: number
          most_kills?: number
          player_key_hash: string
          updated_at?: string
          xp?: number
        }
        Update: {
          best_score?: number
          coins?: number
          created_at?: string
          display_name?: string
          games_played?: number
          id?: string
          longest_snake?: number
          most_kills?: number
          player_key_hash?: string
          updated_at?: string
          xp?: number
        }
        Relationships: []
      }
    }
    Views: {
      ranked_leaderboard: {
        Row: {
          best_score: number | null
          display_name: string | null
          games_played: number | null
          most_kills: number | null
          updated_at: string | null
          xp: number | null
        }
        ComputedFields: never
        Insert: {
          best_score?: number | null
          display_name?: string | null
          games_played?: number | null
          most_kills?: number | null
          updated_at?: string | null
          xp?: number | null
        }
        Update: {
          best_score?: number | null
          display_name?: string | null
          games_played?: number | null
          most_kills?: number | null
          updated_at?: string | null
          xp?: number | null
        }
        Relationships: []
      }
    }
    Functions: {
      online_food: { Args: Record<PropertyKey, never>; Returns: Json }
      online_join: { Args: { _color: string; _name: string }; Returns: Json }
      online_spawn: {
        Args: {
          _bot: boolean
          _color: string
          _id: string
          _name: string
          _snakes: Json
        }
        Returns: Json
      }
      online_step: {
        Args: { _dt: number; _room: string; _state: Json }
        Returns: Json
      }
      online_sync: {
        Args: {
          _action?: string
          _boost: boolean
          _heading: number
          _token: string
        }
        Returns: Json
      }
    }
    Enums: {
      [_ in never]: never
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {},
  },
} as const
