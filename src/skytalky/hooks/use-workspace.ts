import { useCallback, useEffect, useRef, useState } from "react";
import type { User } from "@supabase/supabase-js";
import { toast } from "sonner";
import { SKT_BUCKETS, skt } from "@/skytalky/lib/db";
import type { Channel, Member, Message, Profile, Reaction } from "@/skytalky/lib/workspace";

export function useWorkspace(initialUser?: User | null) {
  const [user, setUser] = useState<User | null>(initialUser ?? null);
  const [ready, setReady] = useState(!!initialUser);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [profiles, setProfiles] = useState<Profile[]>([]);
  const [channels, setChannels] = useState<Channel[]>([]);
  const [members, setMembers] = useState<Member[]>([]);
  const [messages, setMessages] = useState<Message[]>([]);
  const [reactions, setReactions] = useState<Reaction[]>([]);
  const [channelId, setChannelId] = useState("");
  const [hasMore, setHasMore] = useState(false);
  const [uploading, setUploading] = useState(false);
  const client = skt();
  const generation = useRef(0);

  const loadWorkspace = useCallback(async () => {
    setLoading(true);
    setError("");
    const [p, c, m] = await Promise.all([
      client.from("skt_profiles").select("*").order("full_name").limit(500),
      client.from("skt_channels").select("*").order("created_at").limit(500),
      client.from("skt_channel_members").select("*").limit(2000),
    ]);
    if (p.error || c.error || m.error) {
      setError("Impossible de charger votre espace. Vérifiez la connexion et les droits d’accès.");
      setLoading(false);
      return;
    }
    const nextProfiles = (p.data ?? []) as Profile[];
    const nextChannels = (c.data ?? []) as Channel[];
    const nextMembers = (m.data ?? []) as Member[];
    setProfiles(nextProfiles);
    setChannels(nextChannels);
    setMembers(nextMembers);
    setChannelId((old) =>
      nextChannels.some((row) => row.id === old)
        ? old
        : String(nextChannels.find((row) => row.slug === "general")?.id ?? nextChannels[0]?.id ?? ""),
    );
    setLoading(false);
  }, [client]);

  useEffect(() => {
    let active = true;
    const {
      data: { subscription },
    } = client.auth.onAuthStateChange((event, session) => {
      if (!active) return;
      if (event === "SIGNED_OUT") {
        setUser(null);
        setMessages([]);
        setChannels([]);
        setProfiles([]);
        setMembers([]);
        setReactions([]);
        generation.current++;
      }
      if (event === "SIGNED_IN" || event === "USER_UPDATED" || event === "TOKEN_REFRESHED") {
        setUser(session?.user ?? null);
        setReady(true);
      }
    });
    if (!initialUser) {
      void client.auth.getUser().then(({ data }) => {
        if (active) {
          setUser(data.user);
          setReady(true);
        }
      });
    }
    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, [client, initialUser]);

  useEffect(() => {
    if (user) void loadWorkspace();
  }, [user?.id, loadWorkspace]);

  const loadMessages = useCallback(
    async (older = false) => {
      if (!user || !channelId) return;
      const token = ++generation.current;
      let query = client
        .from("skt_messages")
        .select("*")
        .eq("channel_id", channelId)
        .order("created_at", { ascending: false })
        .limit(100);
      const oldest = messages[0];
      if (older && oldest) query = query.lt("created_at", oldest.created_at);
      const { data, error: err } = await query;
      if (token !== generation.current) return;
      if (err) {
        setError("Les messages ne sont pas accessibles. Réessayez.");
        return;
      }
      const rows = ((data ?? []) as Message[]).reverse();
      setMessages((prev) => (older ? [...rows, ...prev] : rows));
      setHasMore(rows.length === 100);
      const ids = rows.map((m) => m.id);
      if (ids.length) {
        const r = await client.from("skt_message_reactions").select("*").in("message_id", ids).limit(2000);
        if (token === generation.current) setReactions((r.data ?? []) as Reaction[]);
      }
    },
    [client, user?.id, channelId, messages],
  );

  const reloadRef = useRef(loadMessages);
  reloadRef.current = loadMessages;

  useEffect(() => {
    if (!user || !channelId) return;
    setMessages([]);
    setReactions([]);
    void reloadRef.current();
    const sub = client
      .channel(`skt-messages:${channelId}`)
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "skt_messages", filter: `channel_id=eq.${channelId}` },
        () => void reloadRef.current(),
      )
      .on("postgres_changes", { event: "*", schema: "public", table: "skt_message_reactions" }, () => void reloadRef.current())
      .on("postgres_changes", { event: "*", schema: "public", table: "skt_channel_members" }, () => void loadWorkspace())
      .on("postgres_changes", { event: "*", schema: "public", table: "skt_channels" }, () => void loadWorkspace())
      .on("postgres_changes", { event: "*", schema: "public", table: "skt_profiles" }, () => void loadWorkspace())
      .subscribe();
    return () => {
      generation.current++;
      void client.removeChannel(sub);
    };
  }, [channelId, user?.id, client, loadWorkspace]);

  useEffect(() => {
    if (!user) return;
    const presence = client.channel("skt-workspace-presence", { config: { presence: { key: user.id } } });
    presence
      .on("presence", { event: "sync" }, () => {
        const ids = new Set(Object.keys(presence.presenceState()));
        setProfiles((prev) => prev.map((p) => ({ ...p, is_online: ids.has(p.id) })));
      })
      .subscribe((status) => {
        if (status === "SUBSCRIBED") void presence.track({ online_at: new Date().toISOString() });
      });
    void client.from("skt_profiles").update({ is_online: true, last_seen_at: new Date().toISOString() }).eq("id", user.id);
    return () => {
      void client.removeChannel(presence);
    };
  }, [client, user?.id]);

  async function send(content: string, parentId: string | null = null, attachment?: Partial<Message>) {
    if (!user) throw new Error("Connectez-vous pour envoyer un message.");
    const { error: err } = await client.from("skt_messages").insert({
      channel_id: channelId,
      user_id: user.id,
      parent_id: parentId,
      content: content.trim() || null,
      message_type: attachment?.message_type ?? "text",
      file_url: attachment?.file_url ?? null,
      file_name: attachment?.file_name ?? null,
      file_size: attachment?.file_size ?? null,
      audio_duration: attachment?.audio_duration ?? null,
    });
    if (err) throw new Error("Message non envoyé. Votre texte est conservé ; réessayez.");
    await reloadRef.current();
  }

  async function upload(file: File, parentId: string | null = null, audioDuration?: number) {
    if (!user) throw new Error("Connectez-vous pour partager un fichier.");
    if (file.size > 50 * 1024 * 1024) throw new Error("Le fichier dépasse la limite de 50 Mo.");
    setUploading(true);
    const audio = audioDuration !== undefined;
    const bucket = audio ? SKT_BUCKETS.audioNotes : SKT_BUCKETS.attachments;
    const safeName = file.name.replace(/[^\p{L}\p{N}._-]/gu, "_");
    const path = `${channelId}/${user.id}/${crypto.randomUUID()}-${safeName}`;
    try {
      const { error: err } = await client.storage.from(bucket).upload(path, file, { contentType: file.type });
      if (err) throw new Error("Le transfert a échoué. Vérifiez le stockage et vos droits d’accès.");
      try {
        await send("", parentId, {
          message_type: audio ? "audio" : file.type.startsWith("image/") ? "image" : "file",
          file_url: path,
          file_name: file.name,
          file_size: file.size,
          audio_duration: audioDuration ?? null,
        });
      } catch (e) {
        await client.storage.from(bucket).remove([path]);
        throw e;
      }
    } finally {
      setUploading(false);
    }
  }

  async function createChannel(name: string, type: "public" | "private", people: string[]) {
    if (!user) throw new Error("Connectez-vous pour créer un canal.");
    const { data, error: err } = await client.rpc("skt_create_workspace_channel", {
      channel_name: name,
      channel_type: type,
      participant_ids: people,
    });
    if (err) throw new Error(err.message || "Création impossible.");
    await loadWorkspace();
    setChannelId(String(data));
    return String(data);
  }

  async function openDirect(profileId: string) {
    if (!user) throw new Error("Connectez-vous pour démarrer une conversation.");
    const { data, error: err } = await client.rpc("skt_open_direct_channel", { other_user: profileId });
    if (err) throw new Error(err.message || "Conversation indisponible.");
    await loadWorkspace();
    setChannelId(String(data));
  }

  async function react(messageId: string, emoji: string) {
    if (!user) throw new Error("Connectez-vous pour réagir.");
    const existing = reactions.find((r) => r.message_id === messageId && r.user_id === user.id && r.emoji === emoji);
    const { error: err } = existing
      ? await client.from("skt_message_reactions").delete().eq("id", existing.id)
      : await client.from("skt_message_reactions").insert({ message_id: messageId, user_id: user.id, emoji });
    if (err) throw new Error("La réaction n’a pas été enregistrée.");
    await reloadRef.current();
  }

  async function signOut() {
    if (user?.id) {
      await client.from("skt_profiles").update({ is_online: false, last_seen_at: new Date().toISOString() }).eq("id", user.id);
    }
    const { error: err } = await client.auth.signOut();
    if (err) toast.error("Déconnexion impossible. Réessayez.");
  }

  return {
    client,
    user,
    ready,
    loading,
    error,
    profiles,
    channels,
    members,
    messages,
    reactions,
    channelId,
    setChannelId,
    send,
    upload,
    uploading,
    createChannel,
    openDirect,
    react,
    signOut,
    refresh: loadWorkspace,
    hasMore,
    loadOlder: () => loadMessages(true),
    reloadMessages: () => reloadRef.current(),
  };
}

export type Workspace = ReturnType<typeof useWorkspace>;