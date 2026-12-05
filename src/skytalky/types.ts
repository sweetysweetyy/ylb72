export type SktProfileRow = {
  id: string;
  full_name: string;
  avatar_url: string | null;
  status_text: string | null;
  is_online: boolean;
  last_seen_at: string;
  created_at: string;
  updated_at: string;
};

export type SktChannelRow = {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  type: "public" | "private" | "direct";
  created_by: string | null;
  created_at: string;
  updated_at: string;
};

export type SktChannelMemberRow = {
  id: string;
  channel_id: string;
  user_id: string;
  role: "owner" | "admin" | "member";
  joined_at: string;
};

export type SktMessageRow = {
  id: string;
  channel_id: string;
  user_id: string;
  parent_id: string | null;
  content: string | null;
  message_type: "text" | "audio" | "file" | "image";
  file_url: string | null;
  file_name: string | null;
  file_size: number | null;
  audio_duration: number | null;
  is_edited: boolean;
  created_at: string;
  updated_at: string;
};

export type SktMessageReactionRow = {
  id: string;
  message_id: string;
  user_id: string;
  emoji: string;
  created_at: string;
};

export type Database = {
  public: {
    Tables: {
      skt_profiles: {
        Row: SktProfileRow;
        Insert: {
          id: string;
          full_name: string;
          avatar_url?: string | null;
          status_text?: string | null;
          is_online?: boolean;
          last_seen_at?: string;
        };
        Update: {
          full_name?: string;
          avatar_url?: string | null;
          status_text?: string | null;
          is_online?: boolean;
          last_seen_at?: string;
        };
        Relationships: [];
      };
      skt_channels: {
        Row: SktChannelRow;
        Insert: {
          id?: string;
          name: string;
          slug: string;
          description?: string | null;
          type: "public" | "private" | "direct";
          created_by?: string | null;
        };
        Update: {
          name?: string;
          description?: string | null;
        };
        Relationships: [];
      };
      skt_channel_members: {
        Row: SktChannelMemberRow;
        Insert: {
          id?: string;
          channel_id: string;
          user_id: string;
          role?: "owner" | "admin" | "member";
        };
        Update: {
          role?: "owner" | "admin" | "member";
        };
        Relationships: [];
      };
      skt_messages: {
        Row: SktMessageRow;
        Insert: {
          id?: string;
          channel_id: string;
          user_id: string;
          parent_id?: string | null;
          content?: string | null;
          message_type?: "text" | "audio" | "file" | "image";
          file_url?: string | null;
          file_name?: string | null;
          file_size?: number | null;
          audio_duration?: number | null;
          is_edited?: boolean;
        };
        Update: {
          content?: string | null;
          is_edited?: boolean;
        };
        Relationships: [];
      };
      skt_message_reactions: {
        Row: SktMessageReactionRow;
        Insert: {
          id?: string;
          message_id: string;
          user_id: string;
          emoji: string;
        };
        Update: Record<string, never>;
        Relationships: [];
      };
    };
    Views: Record<string, never>;
    Functions: {
      skt_create_workspace_channel: {
        Args: { channel_name: string; channel_type: string; participant_ids?: string[] };
        Returns: string;
      };
      skt_open_direct_channel: {
        Args: { other_user: string };
        Returns: string;
      };
      skt_invite_channel_members: {
        Args: { target_channel: string; participant_ids: string[] };
        Returns: undefined;
      };
    };
    Enums: Record<string, never>;
    CompositeTypes: Record<string, never>;
  };
};