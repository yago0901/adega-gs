export const PRINT_AGENT_BASE_URL = "http://127.0.0.1:9101";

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
    };

    return {
      online: Boolean(data.online ?? true),
      version: data.version,
    };
  } catch {
    return { online: false };
  }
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
