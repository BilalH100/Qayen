"use client";

import { useEffect, useState, type FormEvent } from "react";
import { Send, X } from "lucide-react";
import { useAutoTranslation } from "@/contexts/auto-translation-context";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { AssistantAvatar } from "@/components/assistant-avatar";

type ChatMessage = {
  role: "user" | "assistant";
  content: string;
};
type UserLocation = {
  latitude: number;
  longitude: number;
};

const copy = {
  en: {
    title: "Qayen assistant",
    assistantLabel: "AI healthcare assistant",
    promptTitle: "Qayen AI assistant",
    promptText: "Have a question? Ask me.",
    welcome: "Hi! I can explain how to use Qayen, search for medicines and pharmacies, and create alerts. How can I help?",
    placeholder: "Ask about Qayen...",
    send: "Send message",
    open: "Open Qayen assistant",
    close: "Close Qayen assistant",
    dismissPrompt: "Dismiss assistant invitation",
    unavailable: "The assistant is not available right now. Please try again later.",
    safety: "For medical emergencies, contact local emergency services.",
    locationPrivacy: "Your location is requested only when you ask for nearby pharmacies.",
  },
  fr: {
    title: "Assistant Qayen",
    assistantLabel: "Assistant de santé IA",
    promptTitle: "Assistant IA Qayen",
    promptText: "Une question ? Je peux vous aider.",
    welcome: "Bonjour ! Je peux expliquer comment utiliser Qayen, rechercher des médicaments et des pharmacies, et créer des alertes. Comment puis-je vous aider ?",
    placeholder: "Posez une question sur Qayen...",
    send: "Envoyer le message",
    open: "Ouvrir l’assistant Qayen",
    close: "Fermer l’assistant Qayen",
    dismissPrompt: "Masquer l’invitation de l’assistant",
    unavailable: "L’assistant n’est pas disponible pour le moment. Réessayez plus tard.",
    safety: "En cas d’urgence médicale, contactez les services d’urgence locaux.",
    locationPrivacy: "Votre position est demandée uniquement si vous cherchez des pharmacies à proximité.",
  },
  ar: {
    title: "مساعد قايِن",
    assistantLabel: "مساعد صحي بالذكاء الاصطناعي",
    promptTitle: "مساعد قايِن الذكي",
    promptText: "هل لديك سؤال؟ أنا هنا للمساعدة.",
    welcome: "مرحبًا! يمكنني شرح طريقة استخدام قايِن والبحث عن الأدوية والصيدليات وإنشاء التنبيهات. كيف يمكنني مساعدتك؟",
    placeholder: "اسأل عن قايِن...",
    send: "إرسال الرسالة",
    open: "فتح مساعد قايِن",
    close: "إغلاق مساعد قايِن",
    dismissPrompt: "إخفاء دعوة المساعد",
    unavailable: "المساعد غير متاح حاليًا. يرجى المحاولة لاحقًا.",
    safety: "في حالات الطوارئ الطبية، اتصل بخدمات الطوارئ المحلية.",
    locationPrivacy: "يُطلب موقعك فقط عند البحث عن صيدليات قريبة.",
  },
} as const;

function requestsNearbyLocation(message: string, language: "en" | "fr" | "ar"): boolean {
  const normalized = message.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  const requestsNearby = language === "ar"
    ? /بالقرب مني|قريب مني|قريبة مني|اقرب صيدليه|أقرب صيدلية/.test(message)
    : language === "fr"
      ? /pres de moi|proches? de moi|autour de moi|a proximite|pharmacies proches|plus proche/.test(normalized)
      : /near me|nearby|closest|close to me|around me/.test(normalized);
  if (!requestsNearby) return false;
  const includesNamedArea = language === "fr"
    ? /\b(?:a|dans)\s+(?!proximite\b)\p{L}{3,}/u.test(normalized)
    : language === "en"
      ? /\b(?:in|at)\s+(?!the\b)\p{L}{3,}/u.test(normalized)
      : /في\s+(?!موقعي|محيطي)\S+/.test(message);
  return !includesNamedArea;
}

function requestUserLocation(): Promise<UserLocation | undefined> {
  if (!navigator.geolocation) return Promise.resolve(undefined);
  return new Promise((resolve) => {
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => resolve({ latitude: coords.latitude, longitude: coords.longitude }),
      () => resolve(undefined),
      { enableHighAccuracy: false, timeout: 8_000, maximumAge: 60_000 },
    );
  });
}

export function QayenAssistant() {
  const { language } = useAutoTranslation();
  const labels = copy[language];
  const [open, setOpen] = useState(false);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showPrompt, setShowPrompt] = useState(true);
  const [messages, setMessages] = useState<ChatMessage[]>([{ role: "assistant", content: labels.welcome }]);

  useEffect(() => {
    setMessages([{ role: "assistant", content: labels.welcome }]);
    setError(null);
  }, [language, labels.welcome]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const content = input.trim();
    if (!content || loading) return;

    const nextMessages = [...messages, { role: "user" as const, content }];
    setMessages(nextMessages);
    setInput("");
    setError(null);
    setLoading(true);

    try {
      const location = requestsNearbyLocation(content, language) ? await requestUserLocation() : undefined;
      const response = await fetch("/api/assistant", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ language, messages: nextMessages.slice(-12), location }),
      });
      const result = (await response.json()) as { reply?: unknown; error?: unknown };
      if (!response.ok || typeof result.reply !== "string") {
        throw new Error(typeof result.error === "string" ? result.error : labels.unavailable);
      }
      const reply = result.reply;
      setMessages((current) => [...current, { role: "assistant", content: reply }]);
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : labels.unavailable);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div data-translate-ignore translate="no" className="fixed bottom-5 right-5 z-50" dir={language === "ar" ? "rtl" : "ltr"}>
      {open ? (
        <section className="flex h-[min(34rem,calc(100dvh-2.5rem))] w-[min(380px,calc(100vw-2rem))] flex-col overflow-hidden rounded-2xl border border-teal-100 bg-background shadow-2xl shadow-slate-900/15">
          <header className="flex shrink-0 items-center justify-between bg-gradient-to-r from-cyan-700 via-teal-700 to-teal-600 px-4 py-3 text-white">
            <div className="flex min-w-0 items-center gap-3 font-semibold">
              <span className="relative h-12 w-12 shrink-0 overflow-hidden">
                <AssistantAvatar size={48} className="h-full w-full object-contain" />
              </span>
              <span className="min-w-0">
                <span className="block truncate">{labels.title}</span>
                <span className="block truncate text-xs font-medium text-teal-50/90">{labels.assistantLabel}</span>
              </span>
            </div>
            <Button variant="ghost" size="icon" className="shrink-0 text-white hover:bg-white/15 hover:text-white" onClick={() => setOpen(false)} aria-label={labels.close}>
              <X className="h-5 w-5" />
            </Button>
          </header>
          <p className="shrink-0 px-4 pt-3 text-xs text-muted-foreground">{labels.locationPrivacy}</p>
          <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto p-4 text-sm">
            {messages.map((message, index) => (
              <div
                key={`${message.role}-${index}`}
                className={`flex items-end gap-2 ${message.role === "user" ? "justify-end" : "justify-start"}`}
              >
                {message.role === "assistant" ? (
                  <span className="mb-1 h-8 w-8 shrink-0 overflow-hidden">
                    <AssistantAvatar size={32} className="h-full w-full object-contain" />
                  </span>
                ) : null}
                <div className={`max-w-[82%] whitespace-pre-wrap rounded-2xl px-3.5 py-2.5 leading-relaxed ${
                  message.role === "user"
                    ? "rounded-br-md bg-primary text-primary-foreground shadow-sm"
                    : "rounded-bl-md border border-slate-100 bg-muted text-foreground"
                }`}>
                  {message.content}
                </div>
              </div>
            ))}
            {loading ? (
              <div className="flex items-end gap-2">
                <span className="mb-1 h-8 w-8 shrink-0 overflow-hidden">
                  <AssistantAvatar size={32} className="h-full w-full object-contain" />
                </span>
                <div className="rounded-2xl rounded-bl-md border border-slate-100 bg-muted px-3.5 py-2.5 text-muted-foreground">
                  {language === "ar" ? "جارٍ الكتابة..." : language === "fr" ? "Écriture..." : "Typing..."}
                </div>
              </div>
            ) : null}
            {error ? <div className="rounded-xl border border-destructive/40 bg-destructive/10 px-3 py-2 text-destructive">{error}</div> : null}
          </div>
          <p className="shrink-0 px-4 pb-2 text-xs text-muted-foreground">{labels.safety}</p>
          <form onSubmit={submit} className="flex shrink-0 gap-2 border-t p-3">
            <Input value={input} onChange={(event) => setInput(event.target.value)} maxLength={1000} placeholder={labels.placeholder} aria-label={labels.placeholder} disabled={loading} />
            <Button type="submit" size="icon" aria-label={labels.send} disabled={loading || !input.trim()}><Send className="h-4 w-4" /></Button>
          </form>
        </section>
      ) : (
        <>
          {showPrompt ? (
            <div className="absolute bottom-4 right-[124px] flex w-[min(260px,calc(100vw-10rem))] items-center gap-2 rounded-2xl border border-teal-100 bg-white/95 px-3 py-2 shadow-lg shadow-slate-900/15 backdrop-blur">
              <button
                type="button"
                onClick={() => setOpen(true)}
                className="min-w-0 flex-1 text-start"
                aria-label={labels.open}
              >
                <span className="block truncate text-[11px] font-bold uppercase tracking-wide text-slate-900 [text-shadow:0_0_3px_white,0_0_5px_white,1px_1px_5px_rgba(0,0,0,0.35)]">
                  {labels.promptTitle}
                </span>
                <span className="block text-sm font-semibold leading-snug text-slate-900 [text-shadow:0_0_3px_white,0_0_5px_white,1px_1px_5px_rgba(0,0,0,0.35)]">
                  {labels.promptText}
                </span>
              </button>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="h-7 w-7 shrink-0 rounded-full bg-white/70 text-slate-700 shadow-sm hover:bg-white"
                onClick={() => setShowPrompt(false)}
                aria-label={labels.dismissPrompt}
              >
                <X className="h-4 w-4" />
              </Button>
            </div>
          ) : null}
          <Button
            onClick={() => setOpen(true)}
            size="icon"
            className="relative h-[112px] w-[112px] rounded-none border-0 bg-transparent p-0 shadow-none hover:bg-transparent focus-visible:ring-teal-500"
            aria-label={labels.open}
          >
            <span className="relative block h-[112px] w-[112px] overflow-visible">
              <AssistantAvatar size={112} priority className="h-full w-full object-contain drop-shadow-[0_8px_10px_rgba(15,23,42,0.2)]" />
            </span>
          </Button>
        </>
      )}
    </div>
  );
}
