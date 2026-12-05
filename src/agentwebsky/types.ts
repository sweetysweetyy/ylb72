export type AwsStep = {
  thought?: string;
  action: string;
  detail?: string;
  error?: string;
  at?: string;
};

export type AwsSiteRow = {
  id: string;
  user_id: string;
  name: string;
  url: string;
  login_email: string | null;
  password_encrypted: string | null;
  notes: string | null;
  cookies_encrypted: string | null;
  auto_created: boolean;
  created_at: string;
};

export type AwsTaskRow = {
  id: string;
  user_id: string;
  site_id: string | null;
  command: string;
  goal: string | null;
  status: string;
  steps: AwsStep[];
  result: string | null;
  last_screenshot: string | null;
  session_endpoint: string | null;
  step_count: number;
  last_observation: string | null;
  start_url: string | null;
  timezone: string | null;
  signup_at: string | null;
  cookies_encrypted: string | null;
  last_url: string | null;
  created_at: string;
  updated_at: string;
};

export type AwsAgentSettingsRow = {
  user_id: string;
  signup_email: string | null;
  signup_password_encrypted: string | null;
  google_email: string | null;
  google_refresh_token_encrypted: string | null;
  model: string;
  profile: Record<string, string>;
  card_encrypted: string | null;
  card_last4: string | null;
  updated_at: string;
};

export type Database = {
  public: {
    Tables: {
      aws_sites: {
        Row: AwsSiteRow;
        Insert: Partial<AwsSiteRow> & { name: string; url: string };
        Update: Partial<AwsSiteRow>;
        Relationships: [];
      };
      aws_tasks: {
        Row: AwsTaskRow;
        Insert: Partial<AwsTaskRow> & { command: string };
        Update: Partial<AwsTaskRow>;
        Relationships: [];
      };
      aws_agent_settings: {
        Row: AwsAgentSettingsRow;
        Insert: Partial<AwsAgentSettingsRow>;
        Update: Partial<AwsAgentSettingsRow>;
        Relationships: [];
      };
    };
    Views: Record<string, never>;
    Functions: Record<string, never>;
    Enums: Record<string, never>;
    CompositeTypes: Record<string, never>;
  };
};