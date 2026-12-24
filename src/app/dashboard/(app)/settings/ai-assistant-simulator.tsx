"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { Mic, Paperclip, RotateCcw, Send, Square } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  getAiAssistantSimulatorStateAction,
  resetAiSimulatorAction,
  saveAiAssistantConfigAction,
  sendAiSimulatorMessageAction,
} from "./ai-assistant-actions";

type ChatMessage = {
  id: number;
  role: "me" | "bot";
  text: string;
  detail?: string;
};

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = String(reader.result ?? "");
      resolve(dataUrl.split(",")[1] ?? "");
    };
    reader.onerror = () => reject(new Error("Não consegui ler o áudio."));
    reader.readAsDataURL(blob);
  });
}

export function AiAssistantSimulator() {
  const [allowed, setAllowed] = useState<boolean | null>(null);
  const [hasGeminiKey, setHasGeminiKey] = useState(false);
  const [enabled, setEnabled] = useState(false);
  const [welcomeMessage, setWelcomeMessage] = useState("");
  const [pixKey, setPixKey] = useState("");
  const [openTime, setOpenTime] = useState("11:00");
  const [closeTime, setCloseTime] = useState("03:00");

  const [phone, setPhone] = useState("");
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [draft, setDraft] = useState("");
  const [error, setError] = useState("");
  const [feedback, setFeedback] = useState("");
  const [recording, setRecording] = useState(false);

  const [isSavingConfig, startSaveConfig] = useTransition();
  const [isSending, startSend] = useTransition();
  const [isResetting, startReset] = useTransition();

  const messageSeq = useRef(0);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const streamRef = useRef<MediaStream | null>(null);
  const audioInputRef = useRef<HTMLInputElement>(null);
  const chatEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let cancelled = false;

    async function loadState() {
      try {
        const state = await getAiAssistantSimulatorStateAction();
        if (cancelled) return;
        setAllowed(state.allowed);
        setHasGeminiKey(state.hasGeminiKey);
        if (state.config) {
          setEnabled(state.config.enabled);
          setWelcomeMessage(state.config.welcomeMessage);
          setPixKey(state.config.pixKey);
          setOpenTime(state.config.openTime);
          setCloseTime(state.config.closeTime);
        }
      } catch {
        if (!cancelled) setAllowed(false);
      }
    }

    void loadState();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, isSending]);

  function pushMessage(role: ChatMessage["role"], text: string, detail?: string) {
    messageSeq.current += 1;
    const id = messageSeq.current;
    setMessages((current) => [...current, { id, role, text, detail }]);
  }

  function validatePhone(): boolean {
    const digits = phone.replace(/\D/g, "");
    if (digits.length < 10 || digits.length > 13) {
      setError("Informe o telefone do cliente de teste (com DDD) antes de enviar.");
      return false;
    }
    setError("");
    return true;
  }

  function describeResult(
    result: Awaited<ReturnType<typeof sendAiSimulatorMessageAction>>,
    wasAudio: boolean,
  ) {
    const parts: string[] = [];
    if (wasAudio && result.inboundText) {
      parts.push(`Transcrição do áudio: ${result.inboundText}`);
    }
    const toolNames = result.toolCalls.map((call) => call.name);
    if (toolNames.length > 0) {
      parts.push(`Ferramentas: ${toolNames.join(" → ")}`);
    }
    if (result.createdDraftId) {
      parts.push(
        "Rascunho criado! Confira na aba Entregas do PDV (selo WhatsApp · IA).",
      );
    }
    if (result.reason === "human_paused" || result.conversationStatus === "HUMAN_PAUSED") {
      parts.push("Conversa pausada para atendimento humano. Use 'Nova conversa' para testar de novo.");
    }
    return parts.join("\n");
  }

  function handleSendText() {
    const text = draft.trim();
    if (!text || isSending) return;
    if (!validatePhone()) return;

    pushMessage("me", text);
    setDraft("");
    setFeedback("");

    startSend(async () => {
      try {
        const result = await sendAiSimulatorMessageAction({ phone, text });
        pushMessage(
          "bot",
          result.replyText || "(sem resposta do atendente)",
          describeResult(result, false) || undefined,
        );
      } catch (err) {
        pushMessage(
          "bot",
          err instanceof Error ? err.message : "Erro ao falar com o atendente.",
        );
      }
    });
  }

  function handleSendAudioBlob(blob: Blob) {
    if (!validatePhone()) return;
    pushMessage("me", "(áudio enviado)");
    setFeedback("");

    startSend(async () => {
      try {
        const base64 = await blobToBase64(blob);
        const result = await sendAiSimulatorMessageAction({
          phone,
          audioBase64: base64,
          audioMimeType: blob.type || "audio/ogg",
        });
        pushMessage(
          "bot",
          result.replyText || "(sem resposta do atendente)",
          describeResult(result, true) || undefined,
        );
      } catch (err) {
        pushMessage(
          "bot",
          err instanceof Error ? err.message : "Erro ao enviar o áudio.",
        );
      }
    });
  }

  function handleToggleRecording() {
    if (recording) {
      recorderRef.current?.stop();
      setRecording(false);
      return;
    }

    if (!validatePhone()) return;

    void (async () => {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        streamRef.current = stream;
        const recorder = new MediaRecorder(stream);
        chunksRef.current = [];
        recorder.ondataavailable = (event) => {
          if (event.data.size > 0) chunksRef.current.push(event.data);
        };
        recorder.onstop = () => {
          stream.getTracks().forEach((track) => track.stop());
          const blob = new Blob(chunksRef.current, {
            type: recorder.mimeType || "audio/webm",
          });
          if (blob.size > 0) handleSendAudioBlob(blob);
        };
        recorderRef.current = recorder;
        recorder.start();
        setRecording(true);
        setError("");
      } catch {
        setError("Não consegui acessar o microfone deste navegador.");
      }
    })();
  }

  function handleSaveConfig() {
    startSaveConfig(async () => {
      setError("");
      setFeedback("");
      try {
        const saved = await saveAiAssistantConfigAction({
          enabled,
          welcomeMessage,
          pixKey,
          openTime,
          closeTime,
        });
        setEnabled(saved.enabled);
        setWelcomeMessage(saved.welcomeMessage);
        setPixKey(saved.pixKey);
        setOpenTime(saved.openTime);
        setCloseTime(saved.closeTime);
        setFeedback("Configurações do atendente salvas.");
      } catch (err) {
        setError(
          err instanceof Error ? err.message : "Não foi possível salvar.",
        );
      }
    });
  }

  function handleReset() {
    if (!validatePhone()) return;
    startReset(async () => {
      try {
        await resetAiSimulatorAction(phone);
        setMessages([]);
        setFeedback("Conversa de teste limpa. Pode começar de novo.");
      } catch (err) {
        setError(
          err instanceof Error ? err.message : "Não foi possível limpar a conversa.",
        );
      }
    });
  }

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm md:p-6 xl:col-span-2">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-slate-900">
            Atendente virtual (IA) — simulador
          </h2>
          <p className="mt-1 max-w-2xl text-sm text-slate-500">
            Teste o atendente por texto ou áudio, sem WhatsApp real. Os pedidos
            que ele montar viram <strong>rascunhos na aba Entregas</strong>{" "}
            (selo WhatsApp · IA), aguardando aprovação. A conexão com o número
            real da adega (conta Meta) vem na próxima etapa.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <span
            className={`rounded-full px-3 py-1.5 text-xs font-semibold ${
              hasGeminiKey
                ? "bg-emerald-100 text-emerald-800"
                : "bg-amber-100 text-amber-800"
            }`}
          >
            {hasGeminiKey ? "Gemini conectado" : "Chave do Gemini não configurada"}
          </span>
          <span
            className={`rounded-full px-3 py-1.5 text-xs font-semibold ${
              enabled
                ? "bg-emerald-100 text-emerald-800"
                : "bg-slate-100 text-slate-600"
            }`}
          >
            {enabled ? "Bot ligado (WhatsApp)" : "Bot desligado (WhatsApp)"}
          </span>
        </div>
      </div>

      {allowed === null ? (
        <p className="mt-6 text-sm text-slate-500">Carregando atendente virtual...</p>
      ) : !allowed ? (
        <p className="mt-6 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">
          O simulador fica disponível apenas para administradores durante os
          testes.
        </p>
      ) : (
        <div className="mt-6 space-y-5">
          {!hasGeminiKey ? (
            <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">
              Configure <code className="rounded bg-white px-1">GEMINI_API_KEY</code>{" "}
              no arquivo <code className="rounded bg-white px-1">.env</code> deste
              computador (e nas variáveis da Vercel ao publicar) para o
              atendente responder.
            </p>
          ) : null}

          <div className="grid gap-4 rounded-xl border border-slate-200 bg-slate-50/70 p-4">
            <label className="flex items-center gap-3 text-sm font-medium">
              <input
                type="checkbox"
                checked={enabled}
                onChange={(event) => setEnabled(event.target.checked)}
                className="size-4"
              />
              Ligar o atendente no WhatsApp (vale quando a conexão com a Meta
              for concluída)
            </label>
            <div className="grid gap-4 sm:grid-cols-3">
              <label className="text-sm font-medium">
                Abre às
                <Input
                  type="time"
                  value={openTime}
                  onChange={(event) => setOpenTime(event.target.value)}
                  className="mt-2"
                />
              </label>
              <label className="text-sm font-medium">
                Fecha às
                <Input
                  type="time"
                  value={closeTime}
                  onChange={(event) => setCloseTime(event.target.value)}
                  className="mt-2"
                />
              </label>
              <label className="text-sm font-medium">
                Chave Pix (pagamento antecipado)
                <Input
                  value={pixKey}
                  onChange={(event) => setPixKey(event.target.value)}
                  placeholder="CPF/CNPJ, e-mail, telefone ou chave aleatória"
                  className="mt-2"
                />
              </label>
            </div>
            <label className="text-sm font-medium">
              Mensagem de boas-vindas
              <textarea
                value={welcomeMessage}
                onChange={(event) => setWelcomeMessage(event.target.value)}
                placeholder="Ex.: Boa noite! Sou o atendente virtual da Adega GS. O que você quer pedir hoje?"
                rows={2}
                className="mt-2 w-full rounded-lg border border-slate-300 bg-white p-3 text-sm"
              />
            </label>
            <div>
              <Button
                type="button"
                variant="outline"
                disabled={isSavingConfig}
                onClick={handleSaveConfig}
              >
                {isSavingConfig ? "Salvando..." : "Salvar configurações do atendente"}
              </Button>
            </div>
          </div>

          <label className="block max-w-md text-sm font-medium">
            Telefone do cliente (teste)
            <Input
              type="tel"
              value={phone}
              onChange={(event) => setPhone(event.target.value)}
              placeholder="Ex.: 11999999999 — use um número de cliente cadastrado para testar memória e 'o de sempre'"
              className="mt-2"
            />
          </label>

          <div className="flex h-80 flex-col gap-2 overflow-y-auto rounded-xl border border-slate-200 bg-slate-50 p-3">
            {messages.length === 0 ? (
              <p className="m-auto max-w-sm text-center text-sm text-slate-400">
                Escreva como um cliente (&ldquo;manda o de sempre&rdquo;,
                &ldquo;quero uma dose com Red Bull&rdquo;) ou grave um áudio
                para testar.
              </p>
            ) : (
              messages.map((message) => (
                <div
                  key={message.id}
                  className={`max-w-[85%] rounded-2xl px-3 py-2 text-sm whitespace-pre-wrap ${
                    message.role === "me"
                      ? "ml-auto bg-emerald-600 text-white"
                      : "mr-auto border border-slate-200 bg-white text-slate-800"
                  }`}
                >
                  <p>{message.text}</p>
                  {message.detail ? (
                    <p className="mt-1 text-[11px] leading-snug opacity-75">
                      {message.detail}
                    </p>
                  ) : null}
                </div>
              ))
            )}
            {isSending ? (
              <p className="mr-auto rounded-2xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-500 italic">
                O atendente está digitando...
              </p>
            ) : null}
            <div ref={chatEndRef} />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Input
              value={draft}
              onChange={(event) => setDraft(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter") {
                  event.preventDefault();
                  handleSendText();
                }
              }}
              placeholder="Mensagem do cliente..."
              className="min-w-52 flex-1"
            />
            <Button
              type="button"
              variant={recording ? "destructive" : "outline"}
              disabled={isSending}
              onClick={handleToggleRecording}
              title={recording ? "Parar e enviar o áudio" : "Gravar áudio"}
            >
              {recording ? <Square className="size-4" /> : <Mic className="size-4" />}
              {recording ? "Enviar áudio" : "Gravar"}
            </Button>
            <Button
              type="button"
              variant="outline"
              disabled={isSending}
              onClick={() => audioInputRef.current?.click()}
              title="Enviar um arquivo de áudio"
            >
              <Paperclip className="size-4" />
              Áudio
            </Button>
            <input
              ref={audioInputRef}
              type="file"
              accept="audio/*"
              className="hidden"
              onChange={(event) => {
                const file = event.target.files?.[0];
                event.target.value = "";
                if (file) handleSendAudioBlob(file);
              }}
            />
            <Button
              type="button"
              className="bg-emerald-600 hover:bg-emerald-700"
              disabled={!draft.trim() || isSending}
              onClick={handleSendText}
            >
              <Send className="size-4" />
              Enviar
            </Button>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <Button
              type="button"
              variant="ghost"
              disabled={isResetting}
              onClick={handleReset}
            >
              <RotateCcw className="size-4" />
              Nova conversa (limpa o teste)
            </Button>
            {recording ? (
              <span className="text-sm font-medium text-red-600">
                Gravando... clique em &ldquo;Enviar áudio&rdquo; para parar.
              </span>
            ) : null}
          </div>

          {feedback ? <p className="text-sm text-emerald-700">{feedback}</p> : null}
          {error ? <p className="text-sm text-red-600">{error}</p> : null}
        </div>
      )}
    </section>
  );
}
