/** Text models offered in the editor's model picker (all support the chat-completions surface). */
export const AI_MODELS = [
  { id: "openai/gpt-6-astra", label: "GPT-6 Astra", tier: "Premium" },
  { id: "openai/gpt-5.6-sol", label: "GPT-5.6 Sol", tier: "Équilibré" },
  { id: "openai/gpt-5.6-terra", label: "GPT-5.6 Terra", tier: "Équilibré" },
  { id: "openai/gpt-5.6-luna", label: "GPT-5.6 Luna", tier: "Équilibré" },
  { id: "openai/gpt-5.5", label: "GPT-5.5", tier: "Équilibré" },
  { id: "openai/gpt-5.4", label: "GPT-5.4", tier: "Équilibré" },
  { id: "openai/chat-latest", label: "ChatGPT Latest", tier: "Équilibré" },
  { id: "openai/gpt-5.4-mini", label: "GPT-5.4 Mini", tier: "Rapide" },
  { id: "google/gemini-3.1-pro-preview", label: "Gemini 3.1 Pro", tier: "Premium" },
  { id: "google/gemini-3.8-flash", label: "Gemini 3.8 Flash", tier: "Rapide" },
  { id: "google/gemini-3-flash-preview", label: "Gemini 3 Flash", tier: "Rapide" },
  { id: "google/gemini-3.1-flash-lite", label: "Gemini 3.1 Flash Lite", tier: "Rapide" },
] as const;

export type AIModelId = (typeof AI_MODELS)[number]["id"];
export const AI_MODEL_IDS = AI_MODELS.map((m) => m.id) as [AIModelId, ...AIModelId[]];
export const DEFAULT_AI_MODEL: AIModelId = "openai/gpt-6-astra";
