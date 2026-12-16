"use client";

import {
  useEffect,
  useState,
  useSyncExternalStore,
  useTransition,
} from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { PasswordInput } from "@/components/ui/password-input";
import { changePassword } from "@/lib/auth-client";
import { BackupCard } from "./backup-card";
import {
  PRINT_AGENT_DOWNLOAD_URL,
  PRINT_AGENT_REPO_URL,
  disablePrintAgentPermanently,
  downloadForceStopAgentScript,
  fetchPrintAgentPrinters,
  fetchPrintAgentStatus,
  loadPrintSettings,
  printAgentSupportsControl,
  savePrintSettings,
  sendPrintAgentTest,
  shutdownPrintAgent,
  type PrintSettings,
  type WindowsPrinter,
} from "@/lib/print-agent";

const subscribeNoop = () => () => {};

export function SettingsClient({
  canManageBackup,
  backupFeedback = "",
  backupError = "",
}: {
  canManageBackup: boolean;
  backupFeedback?: string;
  backupError?: string;
}) {
  // Lê o localStorage no cliente; o formulário só aparece depois da hidratação,
  // então o HTML do servidor (placeholder) continua igual ao primeiro render.
  const [settings, setSettings] = useState<PrintSettings>(loadPrintSettings);
  const hydrated = useSyncExternalStore(
    subscribeNoop,
    () => true,
    () => false,
  );
  const [online, setOnline] = useState(false);
  const [version, setVersion] = useState<string | null>(null);
  const [autostart, setAutostart] = useState(false);
  const [checking, setChecking] = useState(true);
  const [printers, setPrinters] = useState<WindowsPrinter[]>([]);
  const [feedback, setFeedback] = useState("");
  const [error, setError] = useState("");
  const [agentFeedback, setAgentFeedback] = useState("");
  const [agentError, setAgentError] = useState("");
  const [isSaving, startSaveTransition] = useTransition();
  const [isTesting, startTestTransition] = useTransition();
  const [isStoppingAgent, startStopAgent] = useTransition();
  const [isDisablingAgent, startDisableAgent] = useTransition();

  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [passwordFeedback, setPasswordFeedback] = useState("");
  const [passwordError, setPasswordError] = useState("");
  const [isChangingPassword, startChangePassword] = useTransition();

  useEffect(() => {
    let cancelled = false;

    async function refreshStatus() {
      const status = await fetchPrintAgentStatus();
      if (cancelled) return;

      setOnline(status.online);
      setVersion(status.version ?? null);
      setAutostart(Boolean(status.autostart));
      setChecking(false);

      if (status.online) {
        try {
          const list = await fetchPrintAgentPrinters();
          if (!cancelled) setPrinters(list);
        } catch {
          if (!cancelled) setPrinters([]);
        }
      } else if (!cancelled) {
        setPrinters([]);
      }
    }

    void refreshStatus();
    const timer = window.setInterval(() => {
      void refreshStatus();
    }, 5000);

    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, []);

  function updateSetting<K extends keyof PrintSettings>(
    key: K,
    value: PrintSettings[K],
  ) {
    setSettings((current) => ({ ...current, [key]: value }));
  }

  function handleSave() {
    startSaveTransition(() => {
      setError("");
      setFeedback("");
      savePrintSettings(settings);
      setFeedback("Configurações salvas neste computador.");
    });
  }

  function handleTestPrint() {
    startTestTransition(async () => {
      setError("");
      setFeedback("");

      try {
        await sendPrintAgentTest(settings);
        setFeedback("Teste enviado para a impressora.");
      } catch (err) {
        setError(
          err instanceof Error
            ? err.message
            : "Não foi possível imprimir o teste.",
        );
      }
    });
  }

  function handleChangePassword() {
    setPasswordFeedback("");
    setPasswordError("");

    if (newPassword.length < 8) {
      setPasswordError("A nova senha precisa ter no mínimo 8 caracteres.");
      return;
    }

    if (newPassword !== confirmPassword) {
      setPasswordError("A confirmação não coincide com a nova senha.");
      return;
    }

    startChangePassword(async () => {
      const result = await changePassword({
        currentPassword,
        newPassword,
        revokeOtherSessions: true,
      });

      if (result.error) {
        setPasswordError(
          result.error.message ||
            "Não foi possível alterar a senha. Confira a senha atual.",
        );
        return;
      }

      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      setPasswordFeedback("Senha alterada com sucesso.");
    });
  }

  return (
    <div className="grid gap-6 xl:grid-cols-2">
      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm md:p-6">
        <div>
          <h2 className="text-lg font-semibold text-slate-900">
            Alterar senha
          </h2>
          <p className="mt-1 text-sm text-slate-500">
            Troque a senha da sua conta. As outras sessões abertas serão
            encerradas.
          </p>
        </div>

        <div className="mt-5 grid gap-4">
          <div>
            <label className="mb-1.5 block text-sm font-medium text-slate-700">
              Senha atual
            </label>
            <PasswordInput
              value={currentPassword}
              onChange={(event) => setCurrentPassword(event.target.value)}
              autoComplete="current-password"
            />
          </div>
          <div>
            <label className="mb-1.5 block text-sm font-medium text-slate-700">
              Nova senha
            </label>
            <PasswordInput
              value={newPassword}
              onChange={(event) => setNewPassword(event.target.value)}
              autoComplete="new-password"
            />
          </div>
          <div>
            <label className="mb-1.5 block text-sm font-medium text-slate-700">
              Confirmar nova senha
            </label>
            <PasswordInput
              value={confirmPassword}
              onChange={(event) => setConfirmPassword(event.target.value)}
              autoComplete="new-password"
            />
          </div>
        </div>

        {passwordError ? (
          <p className="mt-3 text-sm text-red-600">{passwordError}</p>
        ) : null}
        {passwordFeedback ? (
          <p className="mt-3 text-sm text-emerald-700">{passwordFeedback}</p>
        ) : null}

        <Button
          type="button"
          className="mt-4 bg-emerald-600 hover:bg-emerald-700"
          disabled={
            isChangingPassword ||
            !currentPassword ||
            !newPassword ||
            !confirmPassword
          }
          onClick={handleChangePassword}
        >
          {isChangingPassword ? "Salvando..." : "Salvar nova senha"}
        </Button>
      </section>

      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm md:p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h2 className="text-lg font-semibold text-slate-900">
              Agente de impressão
            </h2>
            <p className="mt-1 text-sm text-slate-500">
              Baixe e deixe o agente rodando no PC do caixa. O sistema fala com
              ele em{" "}
              <code className="rounded bg-slate-100 px-1.5 py-0.5 text-xs">
                127.0.0.1:9013
              </code>
              .
            </p>
          </div>

          <div
            className={`rounded-full px-3 py-1.5 text-sm font-semibold ${
              checking
                ? "bg-slate-100 text-slate-600"
                : online
                  ? "bg-emerald-100 text-emerald-800"
                  : "bg-red-100 text-red-800"
            }`}
          >
            {checking
              ? "Verificando..."
              : online
                ? `Online${version ? ` · v${version}` : ""}`
                : "Offline"}
          </div>
        </div>

        <div className="mt-5 space-y-4">
          <div className="grid gap-2 sm:grid-cols-2">
            <Button
              asChild
              className="h-10 w-full bg-emerald-600 hover:bg-emerald-700"
            >
              <a href={PRINT_AGENT_DOWNLOAD_URL}>Baixar agente (.exe)</a>
            </Button>
            <Button
              type="button"
              variant="outline"
              className="h-10 w-full"
              disabled={checking}
              onClick={() => {
                setChecking(true);
                void fetchPrintAgentStatus().then((status) => {
                  setOnline(status.online);
                  setVersion(status.version ?? null);
                  setAutostart(Boolean(status.autostart));
                  setChecking(false);
                });
              }}
            >
              Atualizar status
            </Button>
          </div>

          <div className="rounded-xl border border-slate-200 bg-slate-50/80 p-3">
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                Controle do agente
              </p>
              {online && autostart ? (
                <span className="text-xs text-slate-500">
                  Inicia com o Windows
                </span>
              ) : null}
            </div>
            {online && !printAgentSupportsControl(version) ? (
              <p className="mb-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
                Agente {version ?? "antigo"} sem API de controle. Use os botões
                abaixo (baixam um `.bat`) ou baixe o agente 0.2.0+ e execute —
                ele encerra o antigo sozinho.
              </p>
            ) : null}
            <div className="grid gap-2 sm:grid-cols-2">
              <Button
                type="button"
                variant="outline"
                className="h-10 w-full"
                disabled={isStoppingAgent || isDisablingAgent || (!online && checking)}
                onClick={() => {
                  setAgentFeedback("");
                  setAgentError("");

                  if (online && printAgentSupportsControl(version)) {
                    startStopAgent(async () => {
                      try {
                        await shutdownPrintAgent();
                        setAgentFeedback(
                          "Agente encerrado. Baixe e execute de novo quando quiser imprimir.",
                        );
                        setOnline(false);
                        setVersion(null);
                        setPrinters([]);
                      } catch (err) {
                        setAgentError(
                          err instanceof Error
                            ? err.message
                            : "Falha ao encerrar o agente.",
                        );
                      }
                    });
                    return;
                  }

                  downloadForceStopAgentScript({ removeAutostart: false });
                  setAgentFeedback(
                    "Baixamos encerrar-agente-adega.bat. Execute o arquivo (duplo clique) para forçar o encerramento da versão antiga.",
                  );
                  window.setTimeout(() => {
                    void fetchPrintAgentStatus().then((status) => {
                      setOnline(status.online);
                      setVersion(status.version ?? null);
                      setAutostart(Boolean(status.autostart));
                      if (!status.online) setPrinters([]);
                    });
                  }, 2500);
                }}
              >
                {isStoppingAgent ? "Encerrando..." : "Encerrar"}
              </Button>
              <Button
                type="button"
                variant="outline"
                className="h-10 w-full border-red-200 text-red-700 hover:bg-red-50"
                disabled={isStoppingAgent || isDisablingAgent || (!online && checking)}
                onClick={() => {
                  const ok = window.confirm(
                    printAgentSupportsControl(version)
                      ? "Isso remove o agente do inicializar do Windows e encerra agora. Ele só volta se alguém baixar e executar o .exe de novo. Continuar?"
                      : "Vamos baixar um .bat que encerra qualquer versão do agente e remove do inicializar do Windows. Continuar?",
                  );
                  if (!ok) return;

                  setAgentFeedback("");
                  setAgentError("");

                  if (online && printAgentSupportsControl(version)) {
                    startDisableAgent(async () => {
                      try {
                        await disablePrintAgentPermanently();
                        setAgentFeedback(
                          "Agente parado permanentemente: removido do inicializar e encerrado.",
                        );
                        setOnline(false);
                        setVersion(null);
                        setAutostart(false);
                        setPrinters([]);
                      } catch (err) {
                        setAgentError(
                          err instanceof Error
                            ? err.message
                            : "Falha ao parar o agente permanentemente.",
                        );
                      }
                    });
                    return;
                  }

                  downloadForceStopAgentScript({ removeAutostart: true });
                  setAgentFeedback(
                    "Baixamos parar-agente-adega-permanente.bat. Execute o arquivo para encerrar e tirar do inicializar.",
                  );
                  window.setTimeout(() => {
                    void fetchPrintAgentStatus().then((status) => {
                      setOnline(status.online);
                      setVersion(status.version ?? null);
                      setAutostart(Boolean(status.autostart));
                      if (!status.online) setPrinters([]);
                    });
                  }, 2500);
                }}
              >
                {isDisablingAgent ? "Parando..." : "Parar permanentemente"}
              </Button>
            </div>
          </div>

          <a
            href={PRINT_AGENT_REPO_URL}
            target="_blank"
            rel="noreferrer"
            className="inline-block text-sm font-medium text-slate-500 underline-offset-2 hover:text-slate-800 hover:underline"
          >
            Ver código no GitHub
          </a>
        </div>

        {agentFeedback ? (
          <p className="mt-4 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-900">
            {agentFeedback}
          </p>
        ) : null}

        {agentError ? (
          <p className="mt-4 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">
            {agentError}
          </p>
        ) : null}

        <ol className="mt-5 list-decimal space-y-1 pl-5 text-sm text-slate-600">
          <li>Baixe o `.exe` e execute no computador do caixa.</li>
          <li>Deixe o agente aberto (ele pode iniciar com o Windows).</li>
          <li>
            Confirme o status <strong>Online</strong> nesta tela.
          </li>
          <li>Salve a impressora abaixo e faça um teste.</li>
          <li>
            Se sumir a janela: use <strong>Encerrar agente</strong> e execute o
            `.exe` de novo, ou <strong>Parar permanentemente</strong> para não
            abrir mais no boot.
          </li>
        </ol>

        {!online && !checking ? (
          <p className="mt-4 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">
            Agente offline. Se já baixou, abra o `.exe` neste PC. Para estes
            botões novos de encerrar/parar, use a versão <strong>0.2.0+</strong>{" "}
            do agente (gere um Release novo no GitHub se ainda estiver na 0.1.0).
          </p>
        ) : null}
      </section>

      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm md:p-6">
        <h2 className="text-lg font-semibold text-slate-900">
          Impressora deste computador
        </h2>
        <p className="mt-1 text-sm text-slate-500">
          Essas opções ficam salvas só neste navegador/PC do caixa.
        </p>

        {!hydrated ? (
          <p className="mt-6 text-sm text-slate-500">Carregando preferências...</p>
        ) : (
          <div className="mt-6 space-y-5">
            <div className="grid gap-4 sm:grid-cols-2">
              <label className="text-sm font-medium">
                Tipo de conexão
                <select
                  value={settings.connection}
                  onChange={(event) =>
                    updateSetting(
                      "connection",
                      event.target.value as PrintSettings["connection"],
                    )
                  }
                  className="mt-2 w-full rounded-lg border border-slate-300 bg-white p-3"
                >
                  <option value="tcp">Rede (TCP / IP)</option>
                  <option value="spooler">USB / Spooler Windows</option>
                </select>
              </label>

              <label className="text-sm font-medium">
                Largura da bobina
                <select
                  value={settings.columns}
                  onChange={(event) =>
                    updateSetting(
                      "columns",
                      Number(event.target.value) as PrintSettings["columns"],
                    )
                  }
                  className="mt-2 w-full rounded-lg border border-slate-300 bg-white p-3"
                >
                  <option value={32}>32 colunas</option>
                  <option value={42}>42 colunas</option>
                  <option value={48}>48 colunas</option>
                </select>
              </label>
            </div>

            {settings.connection === "tcp" ? (
              <div className="grid gap-4 sm:grid-cols-2">
                <label className="text-sm font-medium">
                  IP / host da impressora
                  <Input
                    value={settings.host}
                    onChange={(event) =>
                      updateSetting("host", event.target.value)
                    }
                    placeholder="Ex.: 192.168.0.50"
                    className="mt-2"
                  />
                </label>
                <label className="text-sm font-medium">
                  Porta
                  <Input
                    type="number"
                    min={1}
                    value={settings.port}
                    onChange={(event) =>
                      updateSetting("port", Number(event.target.value) || 9100)
                    }
                    className="mt-2"
                  />
                </label>
              </div>
            ) : (
              <div className="grid gap-4">
                <label className="text-sm font-medium">
                  Impressora do Windows
                  <select
                    value={settings.shareName}
                    onChange={(event) =>
                      updateSetting("shareName", event.target.value)
                    }
                    disabled={!online || printers.length === 0}
                    className="mt-2 w-full rounded-lg border border-slate-300 bg-white p-3 disabled:bg-slate-100"
                  >
                    <option value="">
                      {!online
                        ? "Agent offline — abra o agente para listar"
                        : printers.length === 0
                          ? "Nenhuma impressora detectada"
                          : "Selecione a impressora"}
                    </option>
                    {settings.shareName &&
                    !printers.some(
                      (printer) =>
                        (printer.shareName || printer.name) ===
                        settings.shareName,
                    ) ? (
                      <option value={settings.shareName}>
                        {settings.shareName} (salva neste PC)
                      </option>
                    ) : null}
                    {printers.map((printer) => {
                      const value = printer.shareName || printer.name;
                      return (
                        <option key={`${printer.name}:${value}`} value={value}>
                          {printer.name}
                          {printer.shareName
                            ? ` (${printer.shareName})`
                            : " — use o nome da impressora"}
                        </option>
                      );
                    })}
                  </select>
                </label>

                {!online ? (
                  <p className="text-sm text-amber-800">
                    Com o agente online, a lista de impressoras instaladas neste
                    Windows aparece automaticamente.
                  </p>
                ) : printers.some((printer) => !printer.shareName) ? (
                  <p className="text-sm text-slate-500">
                    Impressoras sem compartilhamento usam o próprio nome. Se o
                    teste falhar, compartilhe a impressora no Windows e
                    atualize o status.
                  </p>
                ) : null}
              </div>
            )}

            <label className="text-sm font-medium">
              Página de código
              <select
                value={settings.codePage}
                onChange={(event) =>
                  updateSetting(
                    "codePage",
                    event.target.value as PrintSettings["codePage"],
                  )
                }
                className="mt-2 w-full rounded-lg border border-slate-300 bg-white p-3 sm:max-w-xs"
              >
                <option value="CP860">CP860 (pt-BR)</option>
                <option value="CP850">CP850</option>
              </select>
            </label>

            <div className="grid gap-3 sm:grid-cols-2">
              <label className="flex items-center gap-3 rounded-lg border border-slate-200 p-3 text-sm font-medium">
                <input
                  type="checkbox"
                  checked={settings.printSales}
                  onChange={(event) =>
                    updateSetting("printSales", event.target.checked)
                  }
                  className="size-4"
                />
                Imprimir cupom de vendas
              </label>
              <label className="flex items-center gap-3 rounded-lg border border-slate-200 p-3 text-sm font-medium">
                <input
                  type="checkbox"
                  checked={settings.printDeliveries}
                  onChange={(event) =>
                    updateSetting("printDeliveries", event.target.checked)
                  }
                  className="size-4"
                />
                Imprimir notas de entrega
              </label>
            </div>

            {feedback ? (
              <p className="text-sm text-emerald-700">{feedback}</p>
            ) : null}
            {error ? <p className="text-sm text-red-600">{error}</p> : null}

            <div className="flex flex-wrap gap-3">
              <Button
                type="button"
                className="bg-emerald-600 hover:bg-emerald-700"
                disabled={isSaving}
                onClick={handleSave}
              >
                {isSaving ? "Salvando..." : "Salvar configurações"}
              </Button>
              <Button
                type="button"
                variant="outline"
                disabled={!online || isTesting}
                onClick={handleTestPrint}
              >
                {isTesting ? "Enviando..." : "Imprimir teste"}
              </Button>
            </div>
          </div>
        )}
      </section>

      <BackupCard
        canManage={canManageBackup}
        initialFeedback={backupFeedback}
        initialError={backupError}
      />
    </div>
  );
}
