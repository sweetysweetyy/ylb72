import { useEffect, useRef, useState } from "react";
import { Link } from "@tanstack/react-router";
import type { User } from "@supabase/supabase-js";
import {
  ArrowLeft,
  ArrowUpRight,
  Bell,
  Check,
  ChevronLeft,
  ChevronRight,
  Hash,
  LoaderCircle,
  LockKeyhole,
  MessageCircle,
  PanelLeftOpen,
  PanelRightOpen,
  Plus,
  RefreshCw,
  Search,
  ShieldCheck,
  SmilePlus,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useWorkspace } from "@/skytalky/hooks/use-workspace";
import { clock, duration, type Message } from "@/skytalky/lib/workspace";
import { AccountDialog } from "./account";
import { Attachment, AudioPlayer, Avatar, Composer, IconButton } from "./controls";
import { toast } from "sonner";

export function WorkspaceScreen({ initialUser }: { initialUser?: User | null }) {
  const ws = useWorkspace(initialUser);
  const [collapsed, setCollapsed] = useState(false);
  const [mobileNav, setMobileNav] = useState(false);
  const [threadId, setThreadId] = useState<string | null>(null);
  const [account, setAccount] = useState(false);
  const [create, setCreate] = useState(false);
  const [channelName, setChannelName] = useState("");
  const [privateChannel, setPrivateChannel] = useState(false);
  const [selectedPeople, setSelectedPeople] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState("");
  const [showMembers, setShowMembers] = useState(false);
  const [notifications, setNotifications] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchText, setSearchText] = useState("");
  const [searchResults, setSearchResults] = useState<Message[]>([]);
  const [searching, setSearching] = useState(false);
  const [preview, setPreview] = useState<{ url: string; name: string } | null>(null);
  const [reactionFor, setReactionFor] = useState<string | null>(null);
  const [drag, setDrag] = useState(false);
  const scroll = useRef<HTMLDivElement>(null);
  const threadScroll = useRef<HTMLDivElement>(null);
  const searchInput = useRef<HTMLInputElement>(null);

  const profile = ws.profiles.find((p) => p.id === ws.user?.id);
  const channel = ws.channels.find((c) => c.id === ws.channelId);
  const people = ws.profiles.filter((p) => p.id !== ws.user?.id);
  const displayMessages = ws.messages;
  const roots = displayMessages.filter((m) => !m.parent_id);
  const thread = displayMessages.find((m) => m.id === threadId);
  const replies = displayMessages.filter((m) => m.parent_id === threadId);
  const channelMembers = ws.members.filter((m) => m.channel_id === ws.channelId);
  const directChannels = ws.channels.filter((c) => c.type === "direct");
  const selectedDirectOther =
    channel?.type === "direct"
      ? ws.members.find((m) => m.channel_id === channel.id && m.user_id !== ws.user?.id)?.user_id
      : undefined;
  const currentName =
    channel?.type === "direct"
      ? (ws.profiles.find((p) => p.id === selectedDirectOther)?.full_name ?? channel.name)
      : (channel?.name ?? "général");

  useEffect(() => {
    setThreadId(null);
    setMobileNav(false);
    setReactionFor(null);
  }, [ws.channelId]);

  useEffect(() => {
    if (scroll.current) scroll.current.scrollTop = scroll.current.scrollHeight;
  }, [ws.messages.length, ws.channelId]);

  useEffect(() => {
    if (threadScroll.current) threadScroll.current.scrollTop = threadScroll.current.scrollHeight;
  }, [replies.length, threadId]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setSearchOpen((v) => !v);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  useEffect(() => {
    if (!searchOpen) return;
    const id = setTimeout(() => searchInput.current?.focus(), 100);
    return () => clearTimeout(id);
  }, [searchOpen]);

  useEffect(() => {
    if (!searchText.trim()) {
      setSearchResults([]);
      return;
    }
    let live = true;
    const id = setTimeout(async () => {
      setSearching(true);
      if (!ws.user) {
        setSearching(false);
        return;
      }
      const { data, error } = await ws.client
        .from("skt_messages")
        .select("*")
        .ilike("content", `%${searchText.replace(/[%_]/g, "")}%`)
        .order("created_at", { ascending: false })
        .limit(50);
      if (live) {
        setSearchResults((data ?? []) as Message[]);
        setSearching(false);
        if (error) toast.error("Recherche indisponible.");
      }
    }, 300);
    return () => {
      live = false;
      clearTimeout(id);
    };
  }, [searchText, ws.user?.id, searchOpen, ws.client]);

  async function attempt(action: () => Promise<unknown>) {
    try {
      await action();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Action impossible.");
    }
  }

  function selectChannel(id: string) {
    ws.setChannelId(id);
    setMobileNav(false);
  }

  async function createChannel(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setFormError("");
    try {
      await ws.createChannel(channelName.trim(), privateChannel ? "private" : "public", selectedPeople);
      setCreate(false);
      setChannelName("");
      setSelectedPeople([]);
      toast.success("Votre canal est créé.");
    } catch (e) {
      setFormError(e instanceof Error ? e.message : "Création impossible.");
    } finally {
      setBusy(false);
    }
  }

  async function openThread(message: Message) {
    setThreadId(message.id);
    if (!ws.user) return;
    const { data, error } = await ws.client
      .from("skt_messages")
      .select("*")
      .eq("parent_id", message.id)
      .order("created_at")
      .limit(200);
    if (error) toast.error("Impossible de charger le fil.");
    else if (data?.some((row) => !ws.messages.some((m) => m.id === row.id))) await ws.reloadMessages();
  }

  async function invite() {
    if (!selectedPeople.length) return;
    setBusy(true);
    const { error } = await ws.client.rpc("skt_invite_channel_members", {
      target_channel: ws.channelId,
      participant_ids: selectedPeople,
    });
    setBusy(false);
    if (error) {
      toast.error("Seul le responsable du canal peut ajouter des participants.");
      return;
    }
    await ws.refresh();
    setSelectedPeople([]);
    toast.success("Participants ajoutés.");
  }

  function renderMessage(message: Message, inThread = false) {
    const author = ws.profiles.find((p) => p.id === message.user_id);
    const responseCount = displayMessages.filter((m) => m.parent_id === message.id).length;
    const reactions = ws.reactions.filter((r) => r.message_id === message.id);
    const emojis = Array.from(new Set(reactions.map((r) => r.emoji)));
    return (
      <article key={message.id} className={`message ${inThread ? "thread-message" : ""}`} id={`message-${message.id}`}>
        <Avatar profile={author} size={inThread ? "small" : "normal"} />
        <div className="message-body">
          <div className="message-meta">
            <strong>{inThread ? (author?.full_name.split(" ")[0] ?? "Collaborateur") : (author?.full_name ?? "Collaborateur")}</strong>
            <time>{clock(message.created_at)}</time>
            {message.is_edited && <span className="edited">modifié</span>}
          </div>
          {message.content && <div className="message-bubble">{message.content}</div>}
          {message.message_type === "audio" && <AudioPlayer message={message} />}
          {message.file_url && message.message_type !== "audio" && (
            <Attachment message={message} onPreview={(url, name) => setPreview({ url, name })} />
          )}
          {!inThread && responseCount > 0 && (
            <Button variant="ghost" className="thread-link" onClick={() => void openThread(message)}>
              {responseCount} {responseCount > 1 ? "réponses" : "réponse"} dans le fil <ChevronRight />
            </Button>
          )}
          {emojis.length > 0 && (
            <div className="reactions">
              {emojis.map((emoji) => (
                <Button
                  variant="ghost"
                  key={emoji}
                  className={reactions.some((r) => r.emoji === emoji && r.user_id === ws.user?.id) ? "own-reaction" : ""}
                  onClick={() => void attempt(() => ws.react(message.id, emoji))}
                >
                  {emoji} {reactions.filter((r) => r.emoji === emoji).length}
                </Button>
              ))}
            </div>
          )}
          <div className="message-tools">
            <IconButton label="Ajouter une réaction" onClick={() => setReactionFor(reactionFor === message.id ? null : message.id)}>
              <SmilePlus />
            </IconButton>
            {!inThread && (
              <IconButton label="Ouvrir le fil de discussion" onClick={() => void openThread(message)}>
                <MessageCircle />
              </IconButton>
            )}
            {message.user_id === ws.user?.id && (
              <IconButton
                label="Supprimer mon message"
                onClick={() => {
                  if (window.confirm("Supprimer ce message définitivement ?")) {
                    void attempt(async () => {
                      const { error } = await ws.client.from("skt_messages").delete().eq("id", message.id);
                      if (error) throw new Error("Suppression impossible.");
                      await ws.reloadMessages();
                    });
                  }
                }}
              >
                <X />
              </IconButton>
            )}
          </div>
          {reactionFor === message.id && (
            <div className="emoji-picker">
              {["👍", "❤️", "✅", "🎉", "👀", "🙏"].map((emoji) => (
                <Button
                  key={emoji}
                  variant="ghost"
                  onClick={() => {
                    void attempt(() => ws.react(message.id, emoji));
                    setReactionFor(null);
                  }}
                >
                  {emoji}
                </Button>
              ))}
            </div>
          )}
        </div>
      </article>
    );
  }

  if (!ws.ready) {
    return (
      <main className="reset-page">
        <LoaderCircle className="spin" aria-label="Chargement" />
      </main>
    );
  }

  return (
    <main className={`workspace ${collapsed ? "nav-collapsed" : ""} ${thread ? "with-thread" : ""} ${mobileNav ? "mobile-nav-open" : ""}`}>
      {mobileNav && <div className="mobile-scrim" onClick={() => setMobileNav(false)} />}
      <aside className="navigation glass" aria-label="Navigation de l’espace">
        <div className="profile-row">
          <Button variant="ghost" className="profile-button" onClick={() => setAccount(true)} aria-label="Ouvrir mon profil">
            <Avatar profile={profile} presence />
            <span className="profile-copy">
              <strong>{profile?.full_name ?? ws.user?.email ?? "Mon compte"}</strong>
              <small>{profile?.status_text ?? "Disponible"}</small>
            </span>
          </Button>
          <IconButton label="Notifications" className="notification-button" onClick={() => setNotifications(true)}>
            <Bell />
          </IconButton>
          <IconButton
            label={collapsed ? "Déplier la navigation" : "Replier en rail 60px"}
            className="collapse-nav"
            onClick={() => {
              setCollapsed(!collapsed);
              setMobileNav(false);
            }}
          >
            {collapsed ? <ChevronRight /> : <ChevronLeft />}
          </IconButton>
        </div>

        <div className="quick-access">
          <span className="quick-label">Rail 60px</span>
          <Button
            variant="ghost"
            className={`quick-channel ${channel?.slug === "general" ? "active" : ""}`}
            title="#général"
            onClick={() => {
              const c = ws.channels.find((ch) => ch.slug === "general");
              if (c) selectChannel(c.id);
            }}
          >
            #g
          </Button>
          <Button
            variant="ghost"
            className={`quick-channel ${channel?.type === "private" ? "active" : ""}`}
            title="Canaux privés"
            onClick={() => {
              const c = ws.channels.find((ch) => ch.type === "private");
              if (c) selectChannel(c.id);
              else setCreate(true);
            }}
          >
            <LockKeyhole />
            <span className="cyan-dot" />
          </Button>
          <Button
            variant="ghost"
            className={`quick-channel ${channel?.slug === "annonces" ? "active" : ""}`}
            title="#annonces"
            onClick={() => {
              const c = ws.channels.find((ch) => ch.slug === "annonces");
              if (c) selectChannel(c.id);
            }}
          >
            #a
          </Button>
        </div>

        <Button variant="ghost" className="search-button" onClick={() => setSearchOpen(true)}>
          <Search />
          <span>Rechercher...</span>
          <kbd>⌘ K</kbd>
        </Button>

        <div className="nav-scroll">
          <div className="nav-section-heading">
            <span>Canaux</span>
            <IconButton label="Nouveau canal" onClick={() => setCreate(true)}>
              <Plus />
            </IconButton>
          </div>
          <nav className="channel-list">
            {ws.channels
              .filter((c) => c.type !== "direct")
              .map((c) => (
                <Button
                  key={c.id}
                  variant="ghost"
                  title={`# ${c.name}`}
                  className={`channel-button ${ws.channelId === c.id ? "selected" : ""}`}
                  onClick={() => selectChannel(c.id)}
                >
                  {c.type === "private" ? <LockKeyhole /> : <Hash />}
                  <span>{c.name}</span>
                  {ws.channelId === c.id && <i />}
                </Button>
              ))}
          </nav>

          <div className="nav-section-heading direct-heading">
            <span>Messages directs</span>
            <IconButton
              label="Nouvelle discussion directe"
              onClick={() => {
                setSelectedPeople([]);
                setShowMembers(true);
              }}
            >
              <Plus />
            </IconButton>
          </div>
          <nav className="direct-list">
            {people.map((p) => {
              const direct = directChannels.find((c) => ws.members.some((m) => m.channel_id === c.id && m.user_id === p.id));
              return (
                <Button
                  key={p.id}
                  variant="ghost"
                  className={`direct-button ${direct?.id === ws.channelId ? "selected" : ""}`}
                  title={p.full_name}
                  onClick={() => void attempt(() => ws.openDirect(p.id))}
                >
                  <Avatar profile={p} size="small" />
                  <span>{p.full_name}</span>
                  <i
                    className={`person-status ${
                      p.is_online ? (p.status_text === "Absent" || p.status_text === "En réunion" ? "away" : "online") : "offline"
                    }`}
                  />
                </Button>
              );
            })}
            {people.length === 0 && <p className="nav-empty">Aucun autre collaborateur pour le moment.</p>}
          </nav>
        </div>

        <div className="nav-bottom">
          <Button variant="outline" className="new-channel" onClick={() => setCreate(true)}>
            <Plus />
            <span>Nouveau canal</span>
          </Button>
          <Link to="/dashboard" className="lab-back-link" title="Retour au Laboratoire">
            <ArrowLeft />
            <span>Retour au Laboratoire</span>
          </Link>
          <Button variant="ghost" className="session-button" onClick={() => setAccount(true)}>
            <ShieldCheck />
            <span>Espace sécurisé</span>
          </Button>
        </div>
      </aside>

      <section className="conversation" aria-label={`Conversation ${currentName}`}>
        <header className="channel-header glass">
          <IconButton label="Afficher les canaux" className="mobile-menu" onClick={() => setMobileNav(true)}>
            <PanelLeftOpen />
          </IconButton>
          <div className="channel-title">
            <h1>
              {channel?.type === "private" ? <LockKeyhole /> : channel?.type === "direct" ? null : "#"}
              {currentName}
            </h1>
            <Button
              variant="ghost"
              className="members-count"
              onClick={() => {
                setSelectedPeople([]);
                setShowMembers(true);
              }}
            >
              · {channelMembers.length} {channelMembers.length > 1 ? "membres" : "membre"}
            </Button>
            <ShieldCheck className="channel-shield" aria-label="Accès réservé aux participants" />
          </div>
          <div className="channel-header-actions">
            <IconButton label={collapsed ? "Déplier le volet gauche" : "Replier le volet gauche"} onClick={() => setCollapsed(!collapsed)}>
              {collapsed ? <PanelLeftOpen /> : <ChevronLeft />}
            </IconButton>
            <IconButton
              label={thread ? "Fermer le fil" : "Ouvrir un fil"}
              onClick={() => (thread ? setThreadId(null) : setThreadId(roots.find((m) => m.message_type === "audio")?.id ?? roots[0]?.id ?? null))}
            >
              {thread ? <ChevronRight /> : <PanelRightOpen />}
            </IconButton>
          </div>
        </header>

        <div
          className={`message-stream glass ${drag ? "dragging" : ""}`}
          onDragOver={(e) => {
            e.preventDefault();
            setDrag(true);
          }}
          onDragLeave={(e) => {
            if (!e.currentTarget.contains(e.relatedTarget as Node)) setDrag(false);
          }}
          onDrop={(e) => {
            e.preventDefault();
            setDrag(false);
            Array.from(e.dataTransfer.files).forEach((file) => void attempt(() => ws.upload(file)));
          }}
          ref={scroll}
        >
          {drag && (
            <div className="drop-target">
              <Plus />
              <strong>Déposer vos fichiers</strong>
            </div>
          )}
          {ws.error && (
            <div className="error-banner" role="alert">
              <span>{ws.error}</span>
              <IconButton label="Réessayer" onClick={() => void ws.refresh()}>
                <RefreshCw />
              </IconButton>
            </div>
          )}
          {ws.loading ? (
            <div className="loading-messages">
              <span />
              <span />
              <span />
            </div>
          ) : (
            <>
              {ws.hasMore && (
                <Button className="load-more" variant="ghost" onClick={() => void ws.loadOlder()}>
                  Charger les messages précédents
                </Button>
              )}
              {roots.map((m) => renderMessage(m))}
              {roots.length === 0 && !ws.error && (
                <div className="empty-conversation">
                  <span className="empty-symbol">{channel?.type === "private" ? <LockKeyhole /> : <Hash />}</span>
                  <h2>{channel?.type === "direct" ? currentName : `#${currentName}`}</h2>
                  <p>{channel?.description ?? "Le début de votre conversation."}</p>
                  <small>Aucun message pour le moment.</small>
                </div>
              )}
            </>
          )}
        </div>

        <Composer
          key={ws.channelId}
          channelName={currentName}
          authenticated={!!ws.user}
          onRequireAuth={() => setAccount(true)}
          onSend={(value) => ws.send(value)}
          onUpload={(file, seconds) => ws.upload(file, null, seconds)}
          uploading={ws.uploading}
        />
      </section>

      {thread && (
        <aside className="thread-panel glass" aria-label="Fil de discussion">
          <header className="thread-header">
            <h2>
              Fil <span>#{currentName}</span>
            </h2>
            <IconButton label="Fermer le fil de discussion" onClick={() => setThreadId(null)}>
              <ChevronRight />
            </IconButton>
          </header>
          <div className="thread-scroll" ref={threadScroll}>
            <div className="thread-root">
              <strong>{ws.profiles.find((p) => p.id === thread.user_id)?.full_name ?? "Collaborateur"}</strong>
              <p>{thread.message_type === "audio" ? `Note vocale · ${duration(thread.audio_duration ?? 0)}` : thread.content}</p>
            </div>
            <div className="thread-replies">
              {replies.map((m) => renderMessage(m, true))}
              {!replies.length && <p className="empty-thread">Aucune réponse pour le moment.</p>}
            </div>
          </div>
          <Composer
            compact
            authenticated={!!ws.user}
            onRequireAuth={() => setAccount(true)}
            onSend={(value) => ws.send(value, thread.id)}
            onUpload={(file, seconds) => ws.upload(file, thread.id, seconds)}
            uploading={ws.uploading}
          />
        </aside>
      )}

      <nav className="mobile-bottom" aria-label="Navigation mobile">
        <Button
          variant="ghost"
          onClick={() => {
            setThreadId(null);
            setMobileNav(true);
          }}
        >
          <Hash />
          <span>Canaux</span>
        </Button>
        <Button variant="ghost" className="selected" onClick={() => setMobileNav(false)}>
          <MessageCircle />
          <span>Messages</span>
        </Button>
        <Button variant="ghost" onClick={() => setSearchOpen(true)}>
          <Search />
          <span>Recherche</span>
        </Button>
        <Button variant="ghost" onClick={() => setAccount(true)}>
          <Avatar profile={profile} size="small" />
          <span>Profil</span>
        </Button>
      </nav>

      <AccountDialog open={account} onOpenChange={setAccount} workspace={ws} />

      <Dialog open={create} onOpenChange={setCreate}>
        <DialogContent className="workspace-dialog">
          <DialogHeader>
            <DialogTitle>Nouveau canal</DialogTitle>
            <DialogDescription>Un espace dédié à une équipe ou à un projet.</DialogDescription>
          </DialogHeader>
          <form className="form-stack" onSubmit={(e) => void createChannel(e)}>
            <label>
              Nom du canal
              <div className="input-with-icon">
                <Hash />
                <input
                  required
                  maxLength={60}
                  value={channelName}
                  onChange={(e) => setChannelName(e.target.value)}
                  placeholder="ex. projet-cristal"
                />
              </div>
            </label>
            <div className="visibility-options">
              <Button type="button" variant="outline" className={!privateChannel ? "chosen" : ""} onClick={() => setPrivateChannel(false)}>
                <Hash />
                <strong>Public</strong>
                <small>Toute l’entreprise</small>
                {!privateChannel && <Check />}
              </Button>
              <Button type="button" variant="outline" className={privateChannel ? "chosen" : ""} onClick={() => setPrivateChannel(true)}>
                <LockKeyhole />
                <strong>Privé</strong>
                <small>Sur invitation</small>
                {privateChannel && <Check />}
              </Button>
            </div>
            {privateChannel && (
              <div className="people-select">
                <label>Participants</label>
                {people.map((p) => (
                  <label key={p.id}>
                    <input
                      type="checkbox"
                      checked={selectedPeople.includes(p.id)}
                      onChange={(e) =>
                        setSelectedPeople((prev) => (e.target.checked ? [...prev, p.id] : prev.filter((id) => id !== p.id)))
                      }
                    />
                    <Avatar profile={p} size="small" />
                    {p.full_name}
                  </label>
                ))}
              </div>
            )}
            {formError && (
              <p className="form-error" role="alert">
                {formError}
              </p>
            )}
            <Button type="submit" disabled={busy}>
              {busy ? <LoaderCircle className="spin" /> : <Plus />}
              Créer le canal
            </Button>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={showMembers} onOpenChange={setShowMembers}>
        <DialogContent className="workspace-dialog">
          <DialogHeader>
            <DialogTitle>{channel?.type === "direct" ? "Collaborateurs" : `Membres de #${currentName}`}</DialogTitle>
            <DialogDescription>{channelMembers.length} participants · Accès réservé aux membres</DialogDescription>
          </DialogHeader>
          <div className="member-list">
            {ws.profiles
              .filter((p) => channelMembers.some((m) => m.user_id === p.id))
              .map((p) => (
                <div key={p.id}>
                  <Avatar profile={p} presence />
                  <span>
                    <strong>{p.full_name}</strong>
                    <small>{p.is_online ? "En ligne" : (p.status_text ?? "Hors ligne")}</small>
                  </span>
                  {p.id !== ws.user?.id && (
                    <IconButton
                      label={`Écrire à ${p.full_name}`}
                      onClick={() =>
                        void attempt(async () => {
                          await ws.openDirect(p.id);
                          setShowMembers(false);
                        })
                      }
                    >
                      <MessageCircle />
                    </IconButton>
                  )}
                </div>
              ))}
          </div>
          <h3 className="section-label">Collaborateurs</h3>
          <div className="people-select">
            {people.map((p) => (
              <div className="invite-person" key={p.id}>
                <label>
                  <input
                    type="checkbox"
                    checked={selectedPeople.includes(p.id)}
                    onChange={(e) =>
                      setSelectedPeople((prev) => (e.target.checked ? [...prev, p.id] : prev.filter((id) => id !== p.id)))
                    }
                  />
                  <Avatar profile={p} size="small" />
                  {p.full_name}
                </label>
                <IconButton
                  label={`Discussion avec ${p.full_name}`}
                  onClick={() =>
                    void attempt(async () => {
                      await ws.openDirect(p.id);
                      setShowMembers(false);
                    })
                  }
                >
                  <MessageCircle />
                </IconButton>
              </div>
            ))}
          </div>
          <Button disabled={!selectedPeople.length || busy} onClick={() => void invite()}>
            <Plus />
            Ajouter au canal
          </Button>
        </DialogContent>
      </Dialog>

      <Dialog open={notifications} onOpenChange={setNotifications}>
        <DialogContent className="workspace-dialog">
          <DialogHeader>
            <DialogTitle>Notifications</DialogTitle>
            <DialogDescription>Les dernières réponses dans vos conversations.</DialogDescription>
          </DialogHeader>
          <div className="notification-list">
            {displayMessages
              .filter((m) => m.parent_id && m.user_id !== ws.user?.id)
              .slice(-20)
              .reverse()
              .map((m) => (
                <Button
                  key={m.id}
                  variant="ghost"
                  onClick={() => {
                    setThreadId(m.parent_id);
                    setNotifications(false);
                  }}
                >
                  <Avatar profile={ws.profiles.find((p) => p.id === m.user_id)} size="small" />
                  <span>
                    <strong>{ws.profiles.find((p) => p.id === m.user_id)?.full_name ?? "Collaborateur"}</strong>
                    <p>{m.content}</p>
                    <small>{clock(m.created_at)}</small>
                  </span>
                  <ChevronRight />
                </Button>
              ))}
            {!displayMessages.some((m) => m.parent_id && m.user_id !== ws.user?.id) && (
              <div className="dialog-empty">
                <Bell />
                <p>Vous êtes à jour.</p>
              </div>
            )}
          </div>
        </DialogContent>
      </Dialog>

      <Dialog open={searchOpen} onOpenChange={setSearchOpen}>
        <DialogContent className="search-dialog">
          <DialogHeader>
            <DialogTitle>Rechercher</DialogTitle>
            <DialogDescription>Uniquement dans les conversations auxquelles vous avez accès.</DialogDescription>
          </DialogHeader>
          <div className="input-with-icon">
            <Search />
            <input
              ref={searchInput}
              value={searchText}
              onChange={(e) => setSearchText(e.target.value)}
              placeholder="Rechercher un message…"
              aria-label="Rechercher un message"
            />
            {searching && <LoaderCircle className="spin" />}
          </div>
          <div className="search-results">
            {searchResults.map((m) => (
              <Button
                key={m.id}
                variant="ghost"
                onClick={() => {
                  selectChannel(m.channel_id);
                  setTimeout(() => {
                    if (m.parent_id) setThreadId(m.parent_id);
                    document.getElementById(`message-${m.id}`)?.scrollIntoView({ block: "center", behavior: "smooth" });
                  }, 100);
                  setSearchOpen(false);
                }}
              >
                <Avatar profile={ws.profiles.find((p) => p.id === m.user_id)} size="small" />
                <span>
                  <small>
                    #{ws.channels.find((c) => c.id === m.channel_id)?.name} · {clock(m.created_at)}
                  </small>
                  <p>{m.content}</p>
                </span>
                <ArrowUpRight />
              </Button>
            ))}
            {searchText.trim() && !searching && !searchResults.length && (
              <div className="dialog-empty">
                <Search />
                <p>Aucun message trouvé.</p>
              </div>
            )}
            {!searchText.trim() && (
              <div className="dialog-empty">
                <Search />
                <p>Rechercher dans les messages de votre équipe.</p>
              </div>
            )}
          </div>
        </DialogContent>
      </Dialog>

      <Dialog open={!!preview} onOpenChange={(open) => !open && setPreview(null)}>
        <DialogContent className="image-preview">
          <DialogHeader>
            <DialogTitle>{preview?.name}</DialogTitle>
            <DialogDescription>Pièce jointe partagée dans votre conversation.</DialogDescription>
          </DialogHeader>
          {preview && <img src={preview.url} alt={preview.name} />}
        </DialogContent>
      </Dialog>
    </main>
  );
}