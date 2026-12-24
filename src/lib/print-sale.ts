import { getSaleCode } from "@/lib/sale-code";
import { loadPrintSettings, sendPrintJobs } from "@/lib/print-agent";

const STORE_NAME = "Adega GS";

const METHOD_LABEL: Record<string, string> = {
  CASH: "Dinheiro",
  PIX: "PIX Maquininha",
  PIX_DIRECT: "PIX Direto",
  CREDIT_CARD: "Crédito",
  DEBIT_CARD: "Débito",
  DISCOUNT: "Desconto",
};

type PrintLine = {
  descricao: string;
  valor: number;
};

type PrintItem = {
  name: string;
  qty: number;
  unitPrice: number;
};

type PrintAddress = {
  street: string;
  number: string;
  complement?: string | null;
  neighborhood: string;
  city: string;
  state: string;
  zipCode?: string | null;
  reference?: string | null;
};

export type SalePrintInput = {
  saleId: string;
  createdAt?: string;
  customerName: string;
  customerPhone?: string | null;
  items: PrintItem[];
  total: number;
  counterPayments?: { method: string; amount: number }[];
  deliveryPayments?: { type: string; method: string; amount: number }[];
  cashReceived?: number;
  changeAmount?: number;
  accountAmount?: number;
  deliveryFee?: number;
  address?: PrintAddress | null;
  motoboyName?: string | null;
  isDelivery: boolean;
};

export type CompletedDeliveryPrintInput = {
  saleId: string;
  customerName: string;
  customerPhone?: string | null;
  address?: PrintAddress | null;
  motoboyName?: string | null;
  items: PrintItem[];
  total: number;
  payments: { type: string; method: string; amount: number }[];
  cashReceived?: number | null;
  changeAmount?: number | null;
  deliveryFee?: number | null;
};

function money(value: number) {
  return Math.round(value * 100) / 100;
}

export function formatPrintAddress(address: PrintAddress) {
  return [
    [address.street, address.number].filter(Boolean).join(", "),
    address.complement ?? "",
    address.neighborhood,
    [address.city, address.state].filter(Boolean).join("/"),
    address.zipCode ? `CEP ${address.zipCode}` : "",
    address.reference ? `Ref: ${address.reference}` : "",
  ]
    .map((line) => line.trim())
    .filter(Boolean)
    .join("\n");
}

function paymentLines(
  payments: { type?: string; method: string; amount: number }[],
): PrintLine[] {
  return payments
    .filter((payment) => payment.amount > 0)
    .map((payment) => {
      const method = METHOD_LABEL[payment.method] ?? payment.method;
      const moment =
        payment.type === "PREPAID"
          ? "Já pago"
          : payment.type === "TO_COLLECT"
            ? "Receber"
            : method;
      return {
        descricao: payment.type ? `${moment} · ${method}` : method,
        valor: money(payment.amount),
      };
    });
}

function basePayload(input: {
  saleId: string;
  createdAt?: string;
  customerName: string;
  customerPhone?: string | null;
  items: PrintItem[];
  total: number;
  address?: PrintAddress | null;
  motoboyName?: string | null;
}) {
  return {
    loja: STORE_NAME,
    numero: getSaleCode(input.saleId),
    criadoEm: input.createdAt ?? new Date().toISOString(),
    cliente: {
      nome: input.customerName || "Consumidor",
      telefone: input.customerPhone || undefined,
    },
    endereco: input.address ? formatPrintAddress(input.address) : undefined,
    itens: input.items,
    total: money(input.total),
    motoboy: input.motoboyName || undefined,
  };
}

export async function printRegisteredSale(input: SalePrintInput) {
  const settings = loadPrintSettings();
  const jobs: Array<{
    type: "cupom" | "entrega";
    payload: Record<string, unknown>;
  }> = [];

  const pagamentos = input.isDelivery
    ? paymentLines(input.deliveryPayments ?? [])
    : paymentLines(input.counterPayments ?? []);

  if (input.accountAmount && input.accountAmount > 0) {
    pagamentos.push({
      descricao: "Fiado",
      valor: money(input.accountAmount),
    });
  }

  const shared = {
    ...basePayload(input),
    pagamentos,
    troco: money(input.changeAmount ?? 0),
    recebido:
      (input.changeAmount ?? 0) > 0 ? money(input.cashReceived ?? 0) : 0,
    taxaEntrega: money(input.deliveryFee ?? 0),
  };

  if (settings.printSales) {
    jobs.push({ type: "cupom", payload: shared });
  }

  if (input.isDelivery && settings.printDeliveries) {
    const toCollect = (input.deliveryPayments ?? []).filter(
      (payment) => payment.type === "TO_COLLECT",
    );
    jobs.push({
      type: "entrega",
      payload: {
        ...shared,
        aCobrar: money(
          toCollect.reduce((sum, payment) => sum + payment.amount, 0),
        ),
        levarMaquininha: toCollect.some(
          (payment) =>
            payment.method === "CREDIT_CARD" ||
            payment.method === "DEBIT_CARD" ||
            payment.method === "PIX",
        ),
      },
    });
  }

  if (jobs.length === 0) return;

  await sendPrintJobs(jobs);
}

export async function printCompletedDelivery(input: CompletedDeliveryPrintInput) {
  if (!loadPrintSettings().printDeliveries) return;

  const pagamentos = paymentLines(input.payments);

  await sendPrintJobs([
    {
      type: "entrega_concluida",
      payload: {
        ...basePayload(input),
        pagamentos,
        troco: money(Number(input.changeAmount ?? 0)),
        recebido:
          Number(input.changeAmount ?? 0) > 0
            ? money(Number(input.cashReceived ?? 0))
            : 0,
        taxaEntrega: money(Number(input.deliveryFee ?? 0)),
      },
    },
  ]);
}
