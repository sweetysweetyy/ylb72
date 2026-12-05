import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  ArrowUp,
  Download,
  FileText,
  LoaderCircle,
  Mic,
  Paperclip,
  Pause,
  Play,
  Send,
  Square,
  Trash2,
  Waves,
} from "lucide-react";
import { Button, type ButtonProps } from "@/components/ui/button";
import { toast } from "sonner";
import { SKT_BUCKETS, skt } from "@/skytalky/lib/db";
import { duration, fileSize, initials, type Message, type Profile } from "@/skytalky/lib/workspace";

export function IconButton({ label, children, ...props }: ButtonProps & { label: string; children: ReactNode }) {
  return (
    <Button type="button" variant="ghost" size="icon" title={label} aria-label={label} {...props}>
      {children}
    </Button>
  );
}

export function Avatar({
  profile,
  size = "normal",
  presence = false,
}: {
  profile: Profile | undefined;
  size?: "normal" | "small" | "large";
  presence?: boolean;
}) {
  return (
    <span className={`avatar avatar-${size}`}>
      <span className="avatar-fallback">{initials(profile?.full_name ?? "?")}</span>
      {profile?.avatar_url && <img src={profile.avatar_url} alt="" />}
      {presence && <i className={`presence ${profile?.is_online ? "online" : "offline"}`} />}
    </span>
  );
}

export function useMediaUrl(path: string | null, bucket: string) {
  const [url, setUrl] = useState("");
  useEffect(() => {
    let active = true;
    setUrl("");
    if (!path) return;
    if (path.startsWith("blob:") || path.startsWith("https://") || path.startsWith("http://")) {
      setUrl(path);
      return;
    }
    const client = skt();
    let refresh: ReturnType<typeof setTimeout> | undefined;
    const sign = () => {
      void client.storage
        .from(bucket)
        .createSignedUrl(path, 300)
        .then(({ data, error }) => {
          if (active && data && !error) {
            setUrl(data.signedUrl);
            refresh = setTimeout(sign, 240000);
          }
        });
    };
    sign();
    return () => {
      active = false;
      if (refresh) clearTimeout(refresh);
    };
  }, [path, bucket]);
  return url;
}

const defaultBars = [11, 24, 17, 31, 20, 36, 13, 28, 21, 34, 17, 27, 12, 22, 17, 30, 12, 24, 16, 29, 20, 13, 23, 17, 31, 22, 14, 26];

export function AudioPlayer({ message }: { message: Message }) {
  const url = useMediaUrl(message.file_url, SKT_BUCKETS.audioNotes);
  const audio = useRef<HTMLAudioElement>(null);
  const [playing, setPlaying] = useState(false);
  const [position, setPosition] = useState(0);
  const [length, setLength] = useState(message.audio_duration ?? 0);
  const [bars, setBars] = useState(defaultBars);

  useEffect(() => {
    if (!url) return;
    let active = true;
    let ctx: AudioContext | undefined;
    void fetch(url)
      .then((r) => r.arrayBuffer())
      .then(async (buffer) => {
        ctx = new AudioContext();
        const decoded = await ctx.decodeAudioData(buffer);
        const samples = decoded.getChannelData(0);
        const count = 38;
        const step = Math.floor(samples.length / count);
        const values = Array.from({ length: count }, (_, i) => {
          let sum = 0;
          for (let j = 0; j < step; j += 25) sum += Math.abs(samples[i * step + j] ?? 0);
          return sum / Math.max(1, step / 25);
        });
        const peak = Math.max(...values, 0.01);
        if (active) setBars(values.map((v) => 8 + Math.round((v / peak) * 26)));
      })
      .catch(() => {})
      .finally(() => {
        void ctx?.close();
      });
    return () => {
      active = false;
    };
  }, [url]);

  async function toggle() {
    if (!audio.current || !url) {
      toast.error("Cette note vocale n’est pas encore accessible.");
      return;
    }
    try {
      if (playing) audio.current.pause();
      else await audio.current.play();
    } catch {
      toast.error("Lecture impossible. Réessayez.");
    }
  }

  return (
    <div className={`audio-player ${playing ? "is-playing" : ""}`}>
      <IconButton label={playing ? "Mettre en pause" : "Écouter la note vocale"} className="play-button" onClick={() => void toggle()}>
        {playing ? <Pause fill="currentColor" /> : <Play fill="currentColor" />}
      </IconButton>
      <div
        className="waveform"
        role="slider"
        tabIndex={0}
        aria-label="Progression de la note vocale"
        aria-valuemin={0}
        aria-valuemax={Math.round(length)}
        aria-valuenow={Math.round(position)}
        onClick={(e) => {
          const rect = e.currentTarget.getBoundingClientRect();
          if (audio.current && length) {
            audio.current.currentTime = Math.max(0, Math.min(length, ((e.clientX - rect.left) / rect.width) * length));
          }
        }}
        onKeyDown={(e) => {
          if (audio.current && (e.key === "ArrowRight" || e.key === "ArrowLeft")) {
            e.preventDefault();
            audio.current.currentTime = Math.max(0, Math.min(length, position + (e.key === "ArrowRight" ? 5 : -5)));
          }
        }}
      >
        {bars.map((height, i) => (
          <span key={i} className={`${length > 0 && position / length > i / bars.length ? "played" : ""} wave-height-${Math.round(height / 2) * 2}`} />
        ))}
      </div>
      <span className="audio-time">{duration(playing ? position : length)}</span>
      <audio
        ref={audio}
        src={url || undefined}
        preload="metadata"
        onLoadedMetadata={() => {
          const value = audio.current?.duration;
          if (value && Number.isFinite(value)) setLength(value);
        }}
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
        onEnded={() => {
          setPlaying(false);
          setPosition(0);
        }}
        onTimeUpdate={() => setPosition(audio.current?.currentTime ?? 0)}
      />
    </div>
  );
}

export function Attachment({ message, onPreview }: { message: Message; onPreview: (url: string, name: string) => void }) {
  const url = useMediaUrl(message.file_url, SKT_BUCKETS.attachments);
  const image = message.message_type === "image";
  const video = /\.(mp4|webm|mov)$/i.test(message.file_name ?? "");

  async function download() {
    if (!url) {
      toast.error("Fichier indisponible. Réessayez.");
      return;
    }
    try {
      const blob = await (await fetch(url)).blob();
      const href = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = href;
      a.download = message.file_name ?? "fichier";
      a.click();
      setTimeout(() => URL.revokeObjectURL(href), 10000);
    } catch {
      toast.error("Téléchargement impossible.");
    }
  }

  return (
    <div className={`attachment ${image ? "image-attachment" : ""}`}>
      {image ? (
        <Button
          variant="ghost"
          className="attachment-image-button"
          onClick={() => url && onPreview(url, message.file_name ?? "Image")}
          aria-label={`Agrandir ${message.file_name ?? "image"}`}
        >
          <img src={url || undefined} alt={message.file_name ?? "Image jointe"} />
        </Button>
      ) : video ? (
        <video controls preload="metadata" src={url || undefined} />
      ) : (
        <div className="document-icon">
          <FileText />
        </div>
      )}
      <div className="attachment-caption">
        <span>
          <b>{message.file_name}</b>
          {!image && <small>{fileSize(message.file_size ?? 0)}</small>}
        </span>
        <IconButton label="Télécharger le fichier" onClick={() => void download()}>
          <Download />
        </IconButton>
      </div>
    </div>
  );
}

interface SpeechResult {
  isFinal: boolean;
  [index: number]: { transcript: string };
}
interface SpeechEvent {
  resultIndex: number;
  results: { length: number; [index: number]: SpeechResult };
}
interface Recognition {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((event: SpeechEvent) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
}
type SpeechWindow = Window & {
  SpeechRecognition?: new () => Recognition;
  webkitSpeechRecognition?: new () => Recognition;
};

export function Composer({
  onSend,
  onUpload,
  compact = false,
  onRequireAuth,
  authenticated = false,
  channelName,
  uploading = false,
}: {
  onSend: (value: string) => Promise<void>;
  onUpload: (file: File, seconds?: number) => Promise<void>;
  compact?: boolean;
  onRequireAuth: () => void;
  authenticated?: boolean;
  channelName?: string;
  uploading?: boolean;
}) {
  const [value, setValue] = useState("");
  const [sending, setSending] = useState(false);
  const [dictating, setDictating] = useState(false);
  const [recording, setRecording] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const [audioBlob, setAudioBlob] = useState<Blob | null>(null);
  const [recordUrl, setRecordUrl] = useState("");
  const input = useRef<HTMLInputElement>(null);
  const textarea = useRef<HTMLTextAreaElement>(null);
  const recorder = useRef<MediaRecorder | null>(null);
  const stream = useRef<MediaStream | null>(null);
  const recognition = useRef<Recognition | null>(null);
  const chunks = useRef<Blob[]>([]);
  const started = useRef(0);
  const dictationBase = useRef("");
  const cancelRecording = useRef(false);

  useEffect(
    () => () => {
      recognition.current?.abort();
      if (recorder.current?.state === "recording") {
        cancelRecording.current = true;
        recorder.current.stop();
      }
      stream.current?.getTracks().forEach((t) => t.stop());
    },
    [],
  );

  useEffect(() => {
    if (!recording) return;
    const id = setInterval(() => setSeconds(Math.floor((Date.now() - started.current) / 1000)), 250);
    return () => clearInterval(id);
  }, [recording]);

  useEffect(() => {
    if (!audioBlob) {
      setRecordUrl("");
      return;
    }
    const url = URL.createObjectURL(audioBlob);
    setRecordUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [audioBlob]);

  async function submit() {
    if (!authenticated) {
      onRequireAuth();
      return;
    }
    if ((!value.trim() && !audioBlob) || sending) return;
    setSending(true);
    try {
      if (audioBlob) {
        await onUpload(
          new File([audioBlob], `note-vocale-${Date.now()}.${audioBlob.type.includes("mp4") ? "m4a" : "webm"}`, {
            type: audioBlob.type,
          }),
          Math.max(1, seconds),
        );
        setAudioBlob(null);
      } else {
        await onSend(value);
        setValue("");
      }
      textarea.current?.focus();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Envoi impossible.");
    } finally {
      setSending(false);
    }
  }

  function dictate() {
    if (dictating) {
      recognition.current?.stop();
      setDictating(false);
      return;
    }
    const Speech = (window as SpeechWindow).SpeechRecognition ?? (window as SpeechWindow).webkitSpeechRecognition;
    if (!Speech) {
      toast.error("La dictée nécessite Chrome ou Safari et l’autorisation du microphone.");
      return;
    }
    const r = new Speech();
    r.lang = "fr-FR";
    r.continuous = true;
    r.interimResults = true;
    dictationBase.current = value;
    r.onresult = (e) => {
      let text = "";
      for (let i = 0; i < e.results.length; i++) text += e.results[i]?.[0]?.transcript ?? "";
      setValue(`${dictationBase.current}${dictationBase.current ? " " : ""}${text}`);
    };
    r.onerror = (e) => {
      setDictating(false);
      toast.error(
        e.error === "not-allowed"
          ? "Autorisez le microphone pour dicter."
          : "La dictée s’est interrompue ; votre texte est conservé.",
      );
    };
    r.onend = () => setDictating(false);
    recognition.current = r;
    try {
      r.start();
      setDictating(true);
    } catch {
      toast.error("Impossible de démarrer la dictée.");
    }
  }

  async function record() {
    if (recording) {
      recorder.current?.stop();
      return;
    }
    if (!authenticated) {
      onRequireAuth();
      return;
    }
    if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) {
      toast.error("L’enregistrement audio n’est pas pris en charge par ce navigateur.");
      return;
    }
    try {
      const media = await navigator.mediaDevices.getUserMedia({ audio: true });
      stream.current = media;
      const mime = ["audio/webm;codecs=opus", "audio/mp4", "audio/webm"].find((t) => MediaRecorder.isTypeSupported(t));
      const r = new MediaRecorder(media, mime ? { mimeType: mime } : undefined);
      recorder.current = r;
      chunks.current = [];
      cancelRecording.current = false;
      r.ondataavailable = (e) => {
        if (e.data.size) chunks.current.push(e.data);
      };
      r.onstop = () => {
        media.getTracks().forEach((t) => t.stop());
        setRecording(false);
        if (!cancelRecording.current) setAudioBlob(new Blob(chunks.current, { type: r.mimeType }));
      };
      started.current = Date.now();
      setSeconds(0);
      r.start(250);
      setRecording(true);
    } catch {
      toast.error("Autorisez l’accès au microphone pour enregistrer une note vocale.");
    }
  }

  async function files(list: FileList | null) {
    if (!list?.length) return;
    if (!authenticated) {
      onRequireAuth();
      return;
    }
    for (const file of Array.from(list)) {
      try {
        await onUpload(file);
      } catch (e) {
        toast.error(e instanceof Error ? e.message : "Transfert impossible.");
      }
    }
    if (input.current) input.current.value = "";
  }

  return (
    <div
      className={`composer-wrap ${compact ? "compact" : ""} ${dictating ? "dictating" : ""}`}
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => {
        e.preventDefault();
        void files(e.dataTransfer.files);
      }}
    >
      <div className="composer">
        <input ref={input} type="file" multiple hidden onChange={(e) => void files(e.target.files)} />
        {audioBlob ? (
          <div className="record-review">
            <audio src={recordUrl} controls />
            <IconButton label="Supprimer l’enregistrement" onClick={() => setAudioBlob(null)}>
              <Trash2 />
            </IconButton>
          </div>
        ) : recording ? (
          <div className="recording-status">
            <span className="recording-dot" />
            Enregistrement <b>{duration(seconds)}</b>
            <span className="recording-wave">
              <Waves />
            </span>
            <IconButton label="Arrêter l’enregistrement" onClick={() => void record()}>
              <Square fill="currentColor" />
            </IconButton>
          </div>
        ) : (
          <>
            {!compact && (
              <IconButton
                label="Joindre un fichier"
                className="attach-button"
                onClick={() => (authenticated ? input.current?.click() : onRequireAuth())}
              >
                {uploading ? <LoaderCircle className="spin" /> : <Paperclip />}
              </IconButton>
            )}
            <div className="composer-input">
              {dictating && <span className="dictation-label">Dictée IA · en direct</span>}
              <textarea
                ref={textarea}
                aria-label={compact ? "Répondre dans le fil" : `Message dans ${channelName ?? "le canal"}`}
                placeholder={compact ? "Répondre…" : `Écrire dans #${channelName ?? "général"}…`}
                rows={1}
                value={value}
                onChange={(e) => setValue(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                    e.preventDefault();
                    void submit();
                  }
                }}
              />
            </div>
            {!compact && (
              <>
                <IconButton
                  label={dictating ? "Arrêter la dictée" : "Dictée IA en direct"}
                  className={`dictation-button ${dictating ? "active" : ""}`}
                  onClick={dictate}
                >
                  <Mic />
                </IconButton>
                <IconButton label="Enregistrer une note vocale" className="record-button" onClick={() => void record()}>
                  <Waves />
                </IconButton>
              </>
            )}
          </>
        )}
        <Button
          className="send-button"
          disabled={sending || uploading || recording || (authenticated && !value.trim() && !audioBlob)}
          title={compact ? "Répondre" : "Envoyer"}
          aria-label={compact ? "Envoyer la réponse" : "Envoyer le message"}
          onClick={() => void submit()}
        >
          {sending ? (
            <LoaderCircle className="spin" />
          ) : compact ? (
            <ArrowUp />
          ) : (
            <>
              <span>Envoyer</span>
              <Send className="send-icon" />
            </>
          )}
        </Button>
      </div>
    </div>
  );
}