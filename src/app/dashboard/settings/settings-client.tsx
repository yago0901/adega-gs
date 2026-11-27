"use client";

import Link from "next/link";
import { useEffect, useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  DEFAULT_PRINT_SETTINGS,
  PRINT_AGENT_DOWNLOAD_URL,
  PRINT_AGENT_REPO_URL,
  fetchPrintAgentPrinters,
  fetchPrintAgentStatus,
  loadPrintSettings,
  savePrintSettings,
  sendPrintAgentTest,
  type PrintSettings,
  type WindowsPrinter,
} from "@/lib/print-agent";

export function SettingsClient() {
  const [settings, setSettings] = useState<PrintSettings>(DEFAULT_PRINT_SETTINGS);
  const [hydrated, setHydrated] = useState(false);
  const [online, setOnline] = useState(false);
  const [version, setVersion] = useState<string | null>(null);
  const [checking, setChecking] = useState(true);
  const [printers, setPrinters] = useState<WindowsPrinter[]>([]);
  const [feedback, setFeedback] = useState("");
  const [error, setError] = useState("");
  const [isSaving, startSaveTransition] = useTransition();
  const [isTesting, startTestTransition] = useTransition();

  useEffect(() => {
    setSettings(loadPrintSettings());
    setHydrated(true);
  }, []);

  useEffect(() => {
    let cancelled = false;

    async function refreshStatus() {
      const status = await fetchPrintAgentStatus();
      if (cancelled) return;

      setOnline(status.online);
      setVersion(status.version ?? null);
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

  return (
    <div className="space-y-8">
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
                127.0.0.1:9101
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

        <div className="mt-5 flex flex-wrap gap-3">
          <a
            href={PRINT_AGENT_DOWNLOAD_URL}
            className="inline-flex items-center justify-center rounded-lg bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-700"
          >
            Baixar agente (.exe)
          </a>
          <a
            href={PRINT_AGENT_REPO_URL}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center justify-center rounded-lg border border-slate-300 px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50"
          >
            Ver no GitHub
          </a>
          <Button
            type="button"
            variant="outline"
            disabled={checking}
            onClick={() => {
              setChecking(true);
              void fetchPrintAgentStatus().then((status) => {
                setOnline(status.online);
                setVersion(status.version ?? null);
                setChecking(false);
              });
            }}
          >
            Atualizar status
          </Button>
        </div>

        <ol className="mt-5 list-decimal space-y-1 pl-5 text-sm text-slate-600">
          <li>Baixe o `.exe` e execute no computador do caixa.</li>
          <li>Deixe o agente aberto (ele pode iniciar com o Windows).</li>
          <li>
            Confirme o status <strong>Online</strong> nesta tela.
          </li>
          <li>Salve a impressora abaixo e faça um teste.</li>
        </ol>

        {!online && !checking ? (
          <p className="mt-4 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">
            Agente offline. Se já baixou, abra o `.exe` neste PC. O download
            precisa de um Release no GitHub com o arquivo{" "}
            <code>adega-print-agent.exe</code>.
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

      <p className="text-sm text-slate-500">
        Voltar ao{" "}
        <Link href="/dashboard" className="font-semibold text-emerald-700 hover:underline">
          Dashboard
        </Link>
        .
      </p>
    </div>
  );
}
