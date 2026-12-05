export type Profile = {
  id: string;
  full_name: string;
  avatar_url: string | null;
  status_text: string | null;
  is_online: boolean;
  last_seen_at?: string;
};

export type Channel = {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  type: "public" | "private" | "direct";
  created_by?: string | null;
};

export type Message = {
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
  created_at: string;
  is_edited?: boolean;
};

export type Reaction = { id: string; message_id: string; user_id: string; emoji: string };
export type Member = { channel_id: string; user_id: string; role: string };

export const initials = (name: string) =>
  name
    .split(" ")
    .filter(Boolean)
    .map((p) => p[0] ?? "")
    .slice(0, 2)
    .join("")
    .toUpperCase() || "?";

export const clock = (date: string) =>
  new Date(date).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" });

export const duration = (value: number) =>
  `${Math.floor(value / 60)}:${String(Math.floor(value % 60)).padStart(2, "0")}`;

export const fileSize = (value: number) =>
  value > 1000000 ? `${(value / 1000000).toFixed(1)} Mo` : `${Math.max(1, Math.round(value / 1000))} Ko`;

export function canReadChannel(channelId: string, userId: string, members: Member[]) {
  return members.some((m) => m.channel_id === channelId && m.user_id === userId);
}

export function validThread(parent: Pick<Message, "channel_id" | "parent_id">, channelId: string) {
  return parent.channel_id === channelId && parent.parent_id === null;
}