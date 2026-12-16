export const PRINT_AGENT_BASE_URL = "http://127.0.0.1:9013";

export const PRINT_AGENT_DOWNLOAD_URL =
  process.env.NEXT_PUBLIC_PRINT_AGENT_DOWNLOAD_URL ??
  "https://github.com/yago0901/adega-print-agent/releases/latest/download/adega-print-agent.exe";

export const PRINT_AGENT_REPO_URL =
  "https://github.com/yago0901/adega-print-agent";

export const PRINT_SETTINGS_STORAGE_KEY = "adega-gs.print-settings";

export type PrintColumns = 32 | 42 | 48;
export type PrintCodePage = "CP860" | "CP850";
export type PrintConnection = "tcp" | "spooler";

export type PrintSettings = {
  connection: PrintConnection;
  host: string;
  port: number;
  shareName: string;
  columns: PrintColumns;
  codePage: PrintCodePage;
  printSales: boolean;
  printDeliveries: boolean;
};

export type PrintAgentStatus = {
  online: boolean;
  version?: string;
  autostart?: boolean;
};

export type WindowsPrinter = {
  name: string;
  shareName: string | null;
};

export type AgentPrinterConfig = {
  connection: PrintConnection;
  host?: string;
  port: number;
  shareName?: string;
  columns: PrintColumns;
  codePage: PrintCodePage;
};

export const DEFAULT_PRINT_SETTINGS: PrintSettings = {
  connection: "tcp",
  host: "192.168.0.50",
  port: 9100,
  shareName: "",
  columns: 48,
  codePage: "CP860",
  printSales: true,
  printDeliveries: true,
};

export function loadPrintSettings(): PrintSettings {
  if (typeof window === "undefined") {
    return DEFAULT_PRINT_SETTINGS;
  }

  try {
    const raw = window.localStorage.getItem(PRINT_SETTINGS_STORAGE_KEY);
    if (!raw) return DEFAULT_PRINT_SETTINGS;
    const parsed = JSON.parse(raw) as Partial<PrintSettings>;
    return {
      ...DEFAULT_PRINT_SETTINGS,
      ...parsed,
      columns: ([32, 42, 48] as const).includes(
        Number(parsed.columns) as PrintColumns,
      )
        ? (Number(parsed.columns) as PrintColumns)
        : DEFAULT_PRINT_SETTINGS.columns,
      codePage:
        parsed.codePage === "CP850" || parsed.codePage === "CP860"
          ? parsed.codePage
          : DEFAULT_PRINT_SETTINGS.codePage,
      connection:
        parsed.connection === "spooler" || parsed.connection === "tcp"
          ? parsed.connection
          : DEFAULT_PRINT_SETTINGS.connection,
      port: Number(parsed.port) || DEFAULT_PRINT_SETTINGS.port,
    };
  } catch {
    return DEFAULT_PRINT_SETTINGS;
  }
}

export function savePrintSettings(settings: PrintSettings) {
  window.localStorage.setItem(
    PRINT_SETTINGS_STORAGE_KEY,
    JSON.stringify(settings),
  );
}

export function toAgentPrinterConfig(
  settings: PrintSettings,
): AgentPrinterConfig {
  if (settings.connection === "spooler") {
    return {
      connection: "spooler",
      shareName: settings.shareName.trim(),
      port: settings.port || 9100,
      columns: settings.columns,
      codePage: settings.codePage,
    };
  }

  return {
    connection: "tcp",
    host: settings.host.trim(),
    port: settings.port || 9100,
    columns: settings.columns,
    codePage: settings.codePage,
  };
}

async function agentFetch(path: string, init?: RequestInit) {
  return fetch(`${PRINT_AGENT_BASE_URL}${path}`, {
    ...init,
    headers: {
      "Content-Type": "application/json",
      ...(init?.headers ?? {}),
    },
  });
}

export async function fetchPrintAgentStatus(): Promise<PrintAgentStatus> {
  try {
    const response = await agentFetch("/status", {
      method: "GET",
      cache: "no-store",
      signal: AbortSignal.timeout(2500),
    });

    if (!response.ok) {
      return { online: false };
    }

    const data = (await response.json()) as {
      online?: boolean;
      version?: string;
      autostart?: boolean;
    };

    return {
      online: Boolean(data.online ?? true),
      version: data.version,
      autostart: data.autostart,
    };
  } catch {
    return { online: false };
  }
}

async function readAgentError(response: Response, fallback: string) {
  const data = (await response.json().catch(() => null)) as {
    error?: string;
  } | null;

  if (response.status === 404) {
    return "Este agente é antigo (sem Encerrar/Parar). Baixe e execute a versão 0.2.0+.";
  }

  return data?.error || fallback;
}

export async function shutdownPrintAgent(): Promise<void> {
  const response = await agentFetch("/shutdown", {
    method: "POST",
    body: "{}",
    signal: AbortSignal.timeout(4000),
  });

  if (!response.ok) {
    throw new Error(
      await readAgentError(response, "Não foi possível encerrar o agente."),
    );
  }
}

/** Remove do inicializar do Windows e encerra o processo. */
export async function disablePrintAgentPermanently(): Promise<void> {
  const response = await agentFetch("/disable", {
    method: "POST",
    body: "{}",
    signal: AbortSignal.timeout(5000),
  });

  if (!response.ok) {
    throw new Error(
      await readAgentError(
        response,
        "Não foi possível parar o agente permanentemente.",
      ),
    );
  }
}

/** True quando o agente em execução já tem as rotas de controle (0.2+). */
export function printAgentSupportsControl(version?: string | null): boolean {
  if (!version) return false;
  const major = Number(String(version).split(".")[0]);
  const minor = Number(String(version).split(".")[1] ?? "0");
  if (Number.isNaN(major) || Number.isNaN(minor)) return false;
  return major > 0 || minor >= 2;
}

/**
 * Script Windows para forçar parada mesmo com agente antigo (sem /shutdown).
 * Encerra o processo e, se pedido, remove do inicializar.
 */
export function buildForceStopAgentScript(options?: {
  removeAutostart?: boolean;
}): string {
  const remove = options?.removeAutostart ?? false;
  const lines = [
    "@echo off",
    "chcp 65001 >nul",
    "echo Encerrando Adega Print Agent...",
    "taskkill /IM adega-print-agent.exe /F >nul 2>&1",
    "taskkill /IM adega-print-agent-0.2.0.exe /F >nul 2>&1",
  ];

  if (remove) {
    lines.push(
      'reg delete "HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Run" /v AdegaPrintAgent /f >nul 2>&1',
      "echo Removido do inicializar do Windows.",
    );
  }

  lines.push(
    "echo Pronto. Pode fechar esta janela.",
    "timeout /t 3 >nul",
  );

  return `${lines.join("\r\n")}\r\n`;
}

export function downloadForceStopAgentScript(options?: {
  removeAutostart?: boolean;
}): void {
  const content = buildForceStopAgentScript(options);
  const blob = new Blob([content], { type: "application/octet-stream" });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = options?.removeAutostart
    ? "parar-agente-adega-permanente.bat"
    : "encerrar-agente-adega.bat";
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
}

export async function fetchPrintAgentPrinters(): Promise<WindowsPrinter[]> {
  const response = await agentFetch("/printers", {
    method: "GET",
    cache: "no-store",
    signal: AbortSignal.timeout(4000),
  });

  if (!response.ok) {
    throw new Error("Não foi possível listar as impressoras do Windows.");
  }

  const data = (await response.json()) as {
    printers?: WindowsPrinter[];
  };

  return data.printers ?? [];
}

export async function sendPrintJobs(
  jobs: Array<{ type: "cupom" | "entrega" | "entrega_concluida"; payload: unknown }>,
) {
  const settings = loadPrintSettings();
  const printer = toAgentPrinterConfig(settings);

  if (printer.connection === "tcp" && !printer.host) {
    throw new Error("Informe o IP da impressora em Preferências.");
  }

  if (printer.connection === "spooler" && !printer.shareName) {
    throw new Error("Selecione a impressora em Preferências.");
  }

  for (const job of jobs) {
    const response = await agentFetch("/print", {
      method: "POST",
      body: JSON.stringify({
        id: crypto.randomUUID(),
        type: job.type,
        printer,
        payload: job.payload,
      }),
      signal: AbortSignal.timeout(20000),
    });

    const data = (await response.json().catch(() => null)) as {
      error?: string;
    } | null;

    if (!response.ok) {
      throw new Error(data?.error || "Falha ao imprimir.");
    }
  }
}

export async function sendPrintAgentTest(settings: PrintSettings) {
  const printer = toAgentPrinterConfig(settings);

  if (printer.connection === "tcp" && !printer.host) {
    throw new Error("Informe o IP/host da impressora.");
  }

  if (printer.connection === "spooler" && !printer.shareName) {
    throw new Error("Informe o nome do compartilhamento da impressora.");
  }

  const response = await agentFetch("/print", {
    method: "POST",
    body: JSON.stringify({
      id: crypto.randomUUID(),
      type: "teste",
      printer,
    }),
    signal: AbortSignal.timeout(15000),
  });

  const data = (await response.json().catch(() => null)) as {
    status?: string;
    error?: string;
  } | null;

  if (!response.ok) {
    throw new Error(data?.error || "Falha ao enviar teste de impressão.");
  }

  return data;
}
