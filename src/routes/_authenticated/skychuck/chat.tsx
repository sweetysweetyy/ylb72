import { importedRouteHead } from "@/lib/imported-route-head";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { supabase } from "@/integrations/supabase/client";
import { useEffect, useMemo, useRef, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { listApps, createApp } from "@/skychuck/lib/apps.functions";
import {
  listConversations, createConversation, deleteConversation,
  listMessages, sendMessage, updateConversation,
} from "@/skychuck/lib/chat.functions";
import { toast } from "sonner";
import { Send, Plus, PlusCircle, Trash2, Sparkles, Loader2, Wrench, Search, FileText, Link2, LayoutGrid, ScrollText, Settings, ChevronDown, LogOut, X, Lock, Zap, BarChart3 } from "lucide-react";

export const Route = createFileRoute("/_authenticated/skychuck/chat")({
  head: () => importedRouteHead(({ meta: [{ title: "SKY Chuck" }, { name: "description", content: "Connecte vos apps. Exécute vos idées avec SKY Chuck." }] }), "skychuck · chat"),
  component: ChatPage,
});

interface Message { id: string; role: string; content: string; metadata: unknown; created_at: string }

function ChatPage() {
  const qc = useQueryClient();
  const listConvFn = useServerFn(listConversations);
  const createConvFn = useServerFn(createConversation);
  const deleteConvFn = useServerFn(deleteConversation);
  const updateConvFn = useServerFn(updateConversation);
  const listAppsFn = useServerFn(listApps);
  const listMsgsFn = useServerFn(listMessages);
  const sendFn = useServerFn(sendMessage);

  const convosQ = useQuery({ queryKey: ["convos"], queryFn: () => listConvFn() });
  const appsQ = useQuery({ queryKey: ["apps"], queryFn: () => listAppsFn() });

  const [activeId, setActiveId] = useState<string | null>(null);
  useEffect(() => {
    if (!activeId && convosQ.data?.[0]) setActiveId(convosQ.data[0].id);
  }, [convosQ.data, activeId]);

  const activeConv = convosQ.data?.find((c) => c.id === activeId);
  const msgsQ = useQuery({
    queryKey: ["msgs", activeId],
    queryFn: () => activeId ? listMsgsFn({ data: { conversation_id: activeId } }) : Promise.resolve([]),
    enabled: !!activeId,
  });

  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: "smooth" });
  }, [msgsQ.data, sending]);

  useEffect(() => { inputRef.current?.focus(); }, [activeId]);

  const newConversation = async () => {
    const c = await createConvFn({ data: { title: "Nouvelle conversation", selected_app_ids: [] } });
    await qc.invalidateQueries({ queryKey: ["convos"] });
    setActiveId(c.id);
  };

  const removeConv = async (id: string) => {
    await deleteConvFn({ data: { id } });
    await qc.invalidateQueries({ queryKey: ["convos"] });
    if (activeId === id) setActiveId(null);
  };

  const toggleApp = async (appId: string) => {
    if (!activeConv) return;
    const cur = activeConv.selected_app_ids ?? [];
    const next = cur.includes(appId) ? cur.filter((x) => x !== appId) : [...cur, appId];
    await updateConvFn({ data: { id: activeConv.id, selected_app_ids: next } });
    await qc.invalidateQueries({ queryKey: ["convos"] });
  };

  const send = async () => {
    if (!input.trim() || sending) return;
    let convId = activeId;
    if (!convId) {
      const c = await createConvFn({ data: { title: input.slice(0, 50), selected_app_ids: [] } });
      convId = c.id;
      await qc.invalidateQueries({ queryKey: ["convos"] });
      setActiveId(convId);
    }
    const userMsg = input.trim();
    setInput("");
    setSending(true);
    // optimistic
    qc.setQueryData<Message[]>(["msgs", convId], (old) => [
      ...(old ?? []),
      { id: "tmp-" + Date.now(), role: "user", content: userMsg, metadata: null, created_at: new Date().toISOString() },
    ]);
    try {
      await sendFn({ data: { conversation_id: convId, message: userMsg } });
      await qc.invalidateQueries({ queryKey: ["msgs", convId] });
      await qc.invalidateQueries({ queryKey: ["convos"] });
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Erreur");
    } finally {
      setSending(false);
      inputRef.current?.focus();
    }
  };

  const activeApps = useMemo(
    () => (appsQ.data ?? []).filter((a) => a.status === "active"),
    [appsQ.data],
  );
  const selectedIds = activeConv?.selected_app_ids ?? [];

  const [search, setSearch] = useState("");
  const [panelOpen, setPanelOpen] = useState(true);
  const [panelTab, setPanelTab] = useState<"list" | "add">("list");
  const [userEmail, setUserEmail] = useState("");
  const navigate = useNavigate();
  useEffect(() => {
    supabase.auth.getUser().then(({ data }) => setUserEmail(data.user?.email ?? ""));
  }, []);
  const signOut = async () => {
    await supabase.auth.signOut();
    navigate({ to: "/dashboard", replace: true });
  };

  const groups = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = (convosQ.data ?? []).filter((c) => !q || (c.title ?? "").toLowerCase().includes(q));
    const startToday = new Date(); startToday.setHours(0, 0, 0, 0);
    const t = startToday.getTime(); const day = 86400000;
    const out: Record<string, typeof list> = { "Aujourd'hui": [], Hier: [], "Cette semaine": [], "Plus ancien": [] };
    for (const c of list) {
      const d = new Date(c.updated_at ?? c.created_at).getTime();
      const key = d >= t ? "Aujourd'hui" : d >= t - day ? "Hier" : d >= t - 7 * day ? "Cette semaine" : "Plus ancien";
      out[key]!.push(c);
    }
    return Object.entries(out).filter(([, v]) => v.length > 0);
  }, [convosQ.data, search]);

  const messages = (msgsQ.data ?? []) as Message[];
  const isEmpty = messages.length === 0 && !sending;
  const usePrompt = (p: string) => { setInput(p); inputRef.current?.focus(); };

  return (
    <div className="flex h-screen bg-background">
      {/* Left sidebar */}
      <aside className="hidden w-64 shrink-0 flex-col border-r border-sidebar-border bg-sidebar md:flex">
        <div className="flex items-center gap-2 px-4 pt-5 pb-4">
          <img src="/sky-chuck.png" alt="" className="h-9 w-9 shrink-0 rounded-xl object-cover" />
          <div className="min-w-0">
            <div className="font-display text-lg leading-none"><span className="font-bold">SKY</span> Chuck</div>
            <div className="mt-1 truncate text-[10px] text-muted-foreground">Your apps. In one conversation.</div>
          </div>
        </div>
        <div className="px-3">
          <button onClick={newConversation} className="flex w-full items-center gap-2 rounded-xl bg-sidebar-accent px-3 py-2.5 text-sm font-medium text-sidebar-accent-foreground transition hover:brightness-95">
            <PlusCircle className="h-4 w-4" /> Nouvelle discussion
          </button>
          <label className="mt-3 flex items-center gap-2 rounded-xl px-3 py-2 text-sm text-muted-foreground focus-within:bg-card focus-within:ring-1 focus-within:ring-border">
            <Search className="h-4 w-4 shrink-0" />
            <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Discussions"
              className="min-w-0 flex-1 bg-transparent text-foreground outline-hidden placeholder:text-sidebar-foreground" />
          </label>
        </div>
        <div className="mt-2 flex-1 overflow-y-auto px-3 pb-3">
          {groups.map(([label, items]) => (
            <div key={label} className="mt-3">
              <div className="px-2 pb-1 text-xs text-muted-foreground">{label}</div>
              {items.map((c) => (
                <div key={c.id} className={`group flex items-center gap-1 rounded-lg pr-1 ${activeId === c.id ? "bg-sidebar-accent" : "hover:bg-muted"}`}>
                  <button onClick={() => setActiveId(c.id)} className="flex min-w-0 flex-1 items-center gap-2 px-2 py-2 text-left text-sm text-sidebar-foreground">
                    <FileText className="h-4 w-4 shrink-0 text-muted-foreground" />
                    <span className="truncate">{c.title || "Sans titre"}</span>
                  </button>
                  <button onClick={() => removeConv(c.id)} aria-label="Supprimer"
                    className="rounded p-1 text-muted-foreground opacity-60 hover:text-destructive md:opacity-0 md:group-hover:opacity-100">
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}
            </div>
          ))}
          {!groups.length && <div className="px-2 py-4 text-xs text-muted-foreground">Aucune discussion.</div>}
        </div>
        <div className="space-y-1 border-t border-sidebar-border p-3">
          <button onClick={() => setPanelOpen((v) => !v)} className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-sm text-sidebar-foreground hover:bg-sidebar-accent">
            <Link2 className="h-4 w-4" /> Connexions API
          </button>
          {[
            { to: "/skychuck/dashboard" as const, label: "Cockpit", icon: LayoutGrid },
            { to: "/skychuck/logs" as const, label: "Journaux", icon: ScrollText },
            { to: "/skychuck/settings" as const, label: "Paramètres", icon: Settings },
          ].map((n) => (
            <Link key={n.to} to={n.to} className="flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm text-sidebar-foreground hover:bg-sidebar-accent">
              <n.icon className="h-4 w-4" /> {n.label}
            </Link>
          ))}
        </div>
      </aside>

      {/* Main */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex items-center justify-between gap-3 px-6 py-4">
          <Link to="/skychuck/settings" className="flex items-center gap-2 rounded-xl border border-border bg-card px-4 py-2 text-sm font-medium shadow-xs">
            Lovable AI <ChevronDown className="h-4 w-4 text-muted-foreground" />
          </Link>
          <div className="flex items-center gap-2">
            {!panelOpen && (
              <button onClick={() => setPanelOpen(true)} className="flex items-center gap-2 rounded-xl border border-border bg-card px-3 py-2 text-sm shadow-xs">
                <Link2 className="h-4 w-4" /> Connexions
              </button>
            )}
            <div className="group relative">
              <button className="flex items-center gap-2 rounded-xl border border-border bg-card px-2 py-1.5 text-sm shadow-xs">
                <span className="flex h-7 w-7 items-center justify-center rounded-full text-xs font-semibold text-primary-foreground" style={{ background: "var(--gradient-holo)" }}>
                  {(userEmail[0] ?? "U").toUpperCase()}
                </span>
                <span className="hidden max-w-40 truncate sm:inline">{userEmail || "Utilisateur"}</span>
                <ChevronDown className="h-4 w-4 text-muted-foreground" />
              </button>
              <div className="invisible absolute right-0 z-20 mt-1 w-44 rounded-xl border border-border bg-popover p-1 shadow-lg group-focus-within:visible">
                <button onClick={signOut} className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-sm hover:bg-muted">
                  <LogOut className="h-4 w-4" /> Déconnexion
                </button>
              </div>
            </div>
          </div>
        </header>

        <div ref={scrollRef} className="flex-1 overflow-y-auto px-6 pb-6">
          <div className="mx-auto max-w-3xl">
            {isEmpty ? (
              <div className="pt-6 text-center">
                <div className="relative mx-auto h-28 w-28">
                  <div className="absolute -inset-8 rounded-full bg-halo" />
                  <img src="/sky-chuck.png" alt="SKY Chuck" className="relative h-28 w-28 object-contain" />
                </div>
                <h1 className="mt-4 font-display text-5xl"><span className="font-bold">SKY</span> <span className="font-normal">Chuck</span></h1>
                <p className="mt-2 text-lg text-muted-foreground">Connecte vos apps. Exécute vos idées.</p>
                <div className="mt-10 grid grid-cols-2 gap-4 text-left lg:grid-cols-4">
                  {CAPABILITIES.map((c) => (
                    <div key={c.title} className="bento-card bento-card-hover p-5">
                      <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-accent text-primary">
                        <c.icon className="h-5 w-5" />
                      </div>
                      <div className="mt-4 font-display font-semibold">{c.title}</div>
                      <p className="mt-1 text-xs text-muted-foreground">{c.desc}</p>
                    </div>
                  ))}
                </div>
              </div>
            ) : (
              <div className="space-y-6 pt-4">
                {messages.map((m) => <MessageBubble key={m.id} msg={m} />)}
                {sending && (
                  <div className="flex items-center gap-2 text-sm text-muted-foreground">
                    <Loader2 className="h-4 w-4 animate-spin" /> SKY Chuck réfléchit…
                  </div>
                )}
              </div>
            )}

            {/* Composer */}
            <div className={`${isEmpty ? "mt-8" : "sticky bottom-0 mt-6 bg-background pt-2"}`}>
              <div className="rounded-2xl border border-border bg-card p-3 shadow-[var(--shadow-glow)]">
                <textarea
                  ref={inputRef}
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); send(); } }}
                  rows={2}
                  placeholder="Posez votre question à SKY Chuck..."
                  className="max-h-40 w-full resize-none bg-transparent px-2 py-1 text-sm outline-hidden"
                />
                <div className="mt-2 flex items-center gap-2">
                  <button onClick={newConversation} aria-label="Nouvelle discussion" className="rounded-full border border-border p-2 text-muted-foreground hover:bg-muted">
                    <Plus className="h-4 w-4" />
                  </button>
                  <div className="relative">
                    <details className="group/tools">
                      <summary className="flex cursor-pointer list-none items-center gap-2 rounded-full border border-border px-3 py-1.5 text-sm hover:bg-muted">
                        <Wrench className="h-4 w-4" /> Outils
                        {selectedIds.length > 0 && <span className="rounded-full bg-accent px-1.5 text-xs text-accent-foreground">{selectedIds.length}</span>}
                      </summary>
                      <div className="absolute bottom-full left-0 z-20 mb-2 w-64 rounded-xl border border-border bg-popover p-2 shadow-lg">
                        <div className="px-2 pb-1 text-xs text-muted-foreground">Apps utilisées dans cette discussion</div>
                        {!activeConv && <div className="px-2 py-1 text-xs text-muted-foreground">Envoyez un premier message pour choisir des apps.</div>}
                        {activeConv && activeApps.length === 0 && <div className="px-2 py-1 text-xs text-muted-foreground">Aucune app connectée.</div>}
                        {activeConv && activeApps.map((a) => (
                          <label key={a.id} className="flex cursor-pointer items-center gap-2 rounded-lg px-2 py-1.5 text-sm hover:bg-muted">
                            <input type="checkbox" checked={selectedIds.includes(a.id)} onChange={() => toggleApp(a.id)} />
                            <span className="truncate">{a.app_name}</span>
                          </label>
                        ))}
                      </div>
                    </details>
                  </div>
                  <div className="flex-1" />
                  <button onClick={send} disabled={sending || !input.trim()} aria-label="Envoyer"
                    className="btn-holo rounded-full p-2.5 disabled:opacity-50">
                    <Send className="h-4 w-4" />
                  </button>
                </div>
              </div>
              {isEmpty && (
                <>
                  <div className="mt-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
                    {PROMPTS.map((p) => (
                      <button key={p} onClick={() => usePrompt(p)} className="rounded-xl border border-border bg-card px-3 py-3 text-xs text-foreground shadow-xs transition hover:bg-muted">
                        “{p}”
                      </button>
                    ))}
                  </div>
                  <div className="mt-8 flex items-center gap-4 text-xs text-muted-foreground">
                    <div className="h-px flex-1 bg-border" /> Des idées. Plus d'impact. <div className="h-px flex-1 bg-border" />
                  </div>
                </>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Right panel */}
      {panelOpen && (
        <aside className="hidden w-80 shrink-0 flex-col border-l border-border bg-card lg:flex">
          <div className="flex justify-end p-4">
            <button onClick={() => setPanelOpen(false)} aria-label="Fermer" className="rounded-lg p-1 text-muted-foreground hover:bg-muted">
              <X className="h-4 w-4" />
            </button>
          </div>
          <div className="px-5">
            <h2 className="font-display text-xl font-semibold">Connexions API</h2>
            <p className="mt-1 text-sm text-muted-foreground">Connectez vos outils pour décupler la puissance de SKY Chuck.</p>
            <div className="mt-5 grid grid-cols-2 border-b border-border text-sm">
              {(["list", "add"] as const).map((t) => (
                <button key={t} onClick={() => setPanelTab(t)}
                  className={`pb-3 ${panelTab === t ? "border-b-2 border-primary font-medium text-foreground" : "text-muted-foreground"}`}>
                  {t === "list" ? "Mes connexions" : "Ajouter une connexion"}
                </button>
              ))}
            </div>
          </div>
          <div className="flex-1 overflow-y-auto px-5 py-5">
            {panelTab === "list" ? (
              (appsQ.data ?? []).length === 0 ? (
                <div className="pt-10 text-center">
                  <div className="mx-auto flex h-10 w-10 items-center justify-center rounded-xl bg-muted"><Link2 className="h-5 w-5 text-muted-foreground" /></div>
                  <p className="mt-4 text-sm">Aucune connexion pour le moment</p>
                  <p className="mt-2 text-xs text-muted-foreground">Ajoutez vos clés API pour permettre à SKY Chuck d'interagir avec vos applications.</p>
                  <button onClick={() => setPanelTab("add")} className="btn-holo mt-6 flex w-full items-center justify-center gap-2 rounded-xl py-3 text-sm">
                    <Plus className="h-4 w-4" /> Ajouter une connexion
                  </button>
                </div>
              ) : (
                <div className="space-y-2">
                  {(appsQ.data ?? []).map((a) => (
                    <div key={a.id} className="rounded-xl border border-border p-3">
                      <div className="flex items-center justify-between gap-2">
                        <span className="truncate text-sm font-medium">{a.app_name}</span>
                        <span className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] ${a.status === "active" ? "bg-accent text-accent-foreground" : "bg-muted text-muted-foreground"}`}>{a.status}</span>
                      </div>
                      <p className="mt-1 truncate text-xs text-muted-foreground">{a.base_url}</p>
                    </div>
                  ))}
                  <Link to="/skychuck/apps" className="block pt-2 text-center text-xs text-primary hover:underline">Gérer mes applications</Link>
                </div>
              )
            ) : (
              <AddConnectionForm onDone={() => { setPanelTab("list"); qc.invalidateQueries({ queryKey: ["apps"] }); }} />
            )}
          </div>
          <div className="m-5 flex gap-3 rounded-xl bg-muted p-4">
            <Lock className="h-4 w-4 shrink-0 text-muted-foreground" />
            <div>
              <div className="text-sm font-medium">Vos données restent privées</div>
              <p className="mt-1 text-xs text-muted-foreground">Les clés API sont chiffrées et stockées de manière sécurisée.</p>
            </div>
          </div>
        </aside>
      )}
    </div>
  );
}

const CAPABILITIES = [
  { title: "Rechercher", desc: "Trouvez des informations dans vos apps connectées", icon: Search },
  { title: "Exécuter", desc: "Réalisez des actions directement dans vos apps", icon: Zap },
  { title: "Analyser", desc: "Obtenez des insights à partir de vos données", icon: BarChart3 },
  { title: "Automatiser", desc: "Simplifiez vos tâches récurrentes", icon: Sparkles },
];

const PROMPTS = [
  "Quelle est la dernière commande de mon client Martin ?",
  "Crée un rapport des ventes du mois dernier",
  "Ajoute une nouvelle tâche dans mon projet",
  "Trouve les tickets en attente et assigne-les à l'équipe",
];

function AddConnectionForm({ onDone }: { onDone: () => void }) {
  const createFn = useServerFn(createApp);
  const [name, setName] = useState("");
  const [url, setUrl] = useState("");
  const [key, setKey] = useState("");
  const [busy, setBusy] = useState(false);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      await createFn({ data: { app_name: name, base_url: url, api_key: key, auth_scheme: "bearer" } });
      toast.success("Connexion ajoutée");
      setName(""); setUrl(""); setKey("");
      onDone();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Erreur");
    } finally { setBusy(false); }
  };
  const field = "mt-1 w-full rounded-lg border border-input bg-background px-3 py-2 text-sm outline-hidden focus:ring-1 focus:ring-ring";
  return (
    <form onSubmit={submit} className="space-y-3">
      <label className="block text-xs text-muted-foreground">Nom de l'app
        <input required value={name} onChange={(e) => setName(e.target.value)} className={field} placeholder="Ex : Mon CRM" />
      </label>
      <label className="block text-xs text-muted-foreground">URL de l'API
        <input required type="url" value={url} onChange={(e) => setUrl(e.target.value)} className={field} placeholder="https://api.exemple.com" />
      </label>
      <label className="block text-xs text-muted-foreground">Clé API
        <input required type="password" value={key} onChange={(e) => setKey(e.target.value)} className={field} />
      </label>
      <button disabled={busy} className="btn-holo flex w-full items-center justify-center gap-2 rounded-xl py-3 text-sm disabled:opacity-50">
        {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />} Ajouter une connexion
      </button>
      <Link to="/skychuck/apps" className="block text-center text-xs text-primary hover:underline">Options avancées</Link>
    </form>
  );
}

function MessageBubble({ msg }: { msg: Message }) {
  const isUser = msg.role === "user";
  const tools = (msg.metadata && typeof msg.metadata === "object" && "tools" in msg.metadata)
    ? (msg.metadata as { tools: Array<{ name: string; args: string; result: string }> }).tools : [];
  return (
    <div className={`flex ${isUser ? "justify-end" : "justify-start"}`}>
      <div className={`max-w-[80%] rounded-2xl px-4 py-3 text-sm ${
        isUser ? "text-primary-foreground" : "bento-card"
      }`} style={isUser ? { background: "var(--gradient-holo)" } : undefined}>
        {tools.length > 0 && (
          <div className="mb-2 space-y-1">
            {tools.map((t, i) => (
              <div key={i} className="text-[10px] uppercase tracking-wider text-muted-foreground flex items-center gap-1">
                <Wrench className="h-3 w-3" /> {t.name}
              </div>
            ))}
          </div>
        )}
        <div className="whitespace-pre-wrap">{msg.content}</div>
      </div>
    </div>
  );
}
