"use client";

import { useState } from "react";
import { DeliveryDetailsModal } from "./DeliveryDetailsModal";
import {
  CompleteDeliveryModal,
  type ConfirmedDeliveryPayment,
} from "./CompleteDeliveryModal";
import {
  CancelDeliveryModal,
  type CancellationResolution,
} from "./CancelDeliveryModal";
import { useRouter } from "next/navigation";
import {
  cancelDelivery,
  completeDelivery,
  dispatchDelivery,
} from "@/app/dashboard/pos/actions";
import { printCompletedDelivery } from "@/lib/print-sale";
import { pushPosToast } from "../../pos-toast";

export type DeliveryOrder = {
  id: string;
  status: "PENDING" | "OUT_FOR_DELIVERY";
  fee: string;
  predictedCashReceived: string;
  predictedChangeAmount: string;
  payments: {
    id: string;
    type: "PREPAID" | "TO_COLLECT";
    method:
      | "CASH"
      | "PIX"
      | "PIX_DIRECT"
      | "CREDIT_CARD"
      | "DEBIT_CARD"
      | "DISCOUNT";
    amount: string;
  }[];
  createdAt: string;
  dispatchedAt: string | null;
  motoboy: {
    id: string;
    name: string;
    phone: string;
  } | null;
  sale: {
    id: string;
    total: string;
    deliveryFee: string;
    customerId: string | null;
    customer: {
      id?: string;
      name: string;
      phone: string;
    } | null;
    deliveryZipCode: string | null;
    deliveryStreet: string | null;
    deliveryNumber: string | null;
    deliveryComplement: string | null;
    deliveryNeighborhood: string | null;
    deliveryCity: string | null;
    deliveryState: string | null;
    deliveryReference: string | null;
    items: {
      id: string;
      productName: string;
      productCode: string;
      unit: string;
      quantity: string;
      unitPrice: string;
      total: string;
    }[];
  };
};

type Motoboy = {
  id: string;
  name: string;
  phone: string;
};

export type DeliveryDraftItem = {
  id: string;
  customerId: string | null;
  customerName: string | null;
  customerPhone: string | null;
  selectedAddressId: string | null;
  temporaryAddress: unknown;
  origin: string;
  aiPaymentPreference: string | null;
  items: unknown[];
  createdAt: string;
  updatedAt: string;
  createdByName: string;
};

type DeliveriesTabProps = {
  deliveries: DeliveryOrder[];
  motoboys: Motoboy[];
  cashRegisterId: string;
  drafts: DeliveryDraftItem[];
  onEditDraft: (draft: DeliveryDraftItem) => void;
  onDeleteDraft: (draftId: string) => Promise<void>;
};

const currency = new Intl.NumberFormat("pt-BR", {
  style: "currency",
  currency: "BRL",
});

function matchesCustomerSearch(
  query: string,
  name: string | null | undefined,
  phone: string | null | undefined,
) {
  const normalizedQuery = query
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");

  if (!normalizedQuery) return true;

  const normalizedName = (name ?? "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");

  if (normalizedName.includes(normalizedQuery)) return true;

  const normalizedPhone = (phone ?? "").toLowerCase();
  if (normalizedPhone.includes(normalizedQuery)) return true;

  const queryDigits = normalizedQuery.replace(/\D/g, "");
  if (queryDigits.length > 0) {
    const phoneDigits = (phone ?? "").replace(/\D/g, "");
    if (phoneDigits.includes(queryDigits)) return true;
  }

  return false;
}

function describeAiPaymentPreference(raw: string | null): string | null {
  if (!raw) return null;

  try {
    const parsed = JSON.parse(raw) as {
      pagamento?: string;
      metodoNaEntrega?: string | null;
      trocoPara?: number | null;
      observacao?: string | null;
    };

    const parts: string[] = [];
    if (parsed.pagamento === "PIX_ANTECIPADO") {
      parts.push("Pix antecipado (conferir comprovante)");
    } else if (parsed.pagamento === "PAGAR_NA_ENTREGA") {
      const methodLabels: Record<string, string> = {
        DINHEIRO: "dinheiro",
        CARTAO: "cartão",
        PIX_MAQUININHA: "Pix na maquininha",
      };
      const method = parsed.metodoNaEntrega
        ? methodLabels[parsed.metodoNaEntrega]
        : null;
      parts.push(`Pagar na entrega${method ? ` (${method})` : ""}`);
    }

    if (parsed.trocoPara && parsed.trocoPara > 0) {
      parts.push(
        `troco para R$ ${parsed.trocoPara.toFixed(2).replace(".", ",")}`,
      );
    }
    if (parsed.observacao) {
      parts.push(`Obs.: ${parsed.observacao}`);
    }

    return parts.length > 0 ? parts.join(" · ") : null;
  } catch {
    return null;
  }
}

export function DeliveriesTab({
  deliveries,
  motoboys,
  cashRegisterId,
  drafts,
  onEditDraft,
  onDeleteDraft,
}: DeliveriesTabProps) {
  const [deletingDraftId, setDeletingDraftId] = useState<string | null>(null);
  const [draftSearch, setDraftSearch] = useState("");
  const [deliverySearch, setDeliverySearch] = useState("");
  const [selectedDelivery, setSelectedDelivery] =
    useState<DeliveryOrder | null>(null);
  const [cancellingDelivery, setCancellingDelivery] =
    useState<DeliveryOrder | null>(null);
  const [completingDelivery, setCompletingDelivery] =
    useState<DeliveryOrder | null>(null);
  const router = useRouter();
  const [dispatchingId, setDispatchingId] = useState<string | null>(null);
  const [completingId, setCompletingId] = useState<string | null>(null);
  const [isCancelling, setIsCancelling] = useState(false);

  const [selectedMotoboys, setSelectedMotoboys] = useState<
    Record<string, string>
  >(() =>
    Object.fromEntries(
      deliveries.map((delivery) => [
        delivery.id,
        delivery.motoboy?.id ?? "",
      ]),
    ),
  );

  const [errors, setErrors] = useState<Record<string, string>>({});

  async function handleDispatch(delivery: DeliveryOrder) {
    const motoboyId = selectedMotoboys[delivery.id];

    if (!motoboyId) {
      setErrors((prev) => ({
        ...prev,
        [delivery.id]: "Selecione um motoboy.",
      }));
      return;
    }

    setDispatchingId(delivery.id);
    setErrors((prev) => ({ ...prev, [delivery.id]: "" }));

    try {
      const result = await dispatchDelivery(delivery.id, motoboyId);

      if (!result.success) {
        setErrors((prev) => ({
          ...prev,
          [delivery.id]: result.error,
        }));
        return;
      }

      router.refresh();
    } catch {
      setErrors((prev) => ({
        ...prev,
        [delivery.id]: "Erro de comunicação ao despachar. Atualize a página.",
      }));
    } finally {
      setDispatchingId(null);
    }
  }

  async function handleComplete(
    delivery: DeliveryOrder,
    confirmedPayments: ConfirmedDeliveryPayment[],
  ) {
    setCompletingId(delivery.id);
    setErrors((prev) => ({ ...prev, [delivery.id]: "" }));

    try {
      const result = await completeDelivery(
        cashRegisterId,
        delivery.id,
        confirmedPayments,
      );

      if (!result.success) {
        throw new Error(result.error);
      }

      const address =
        delivery.sale.deliveryStreet && delivery.sale.deliveryNumber
          ? {
              street: delivery.sale.deliveryStreet,
              number: delivery.sale.deliveryNumber,
              complement: delivery.sale.deliveryComplement,
              neighborhood: delivery.sale.deliveryNeighborhood ?? "",
              city: delivery.sale.deliveryCity ?? "",
              state: delivery.sale.deliveryState ?? "",
              zipCode: delivery.sale.deliveryZipCode,
              reference: delivery.sale.deliveryReference,
            }
          : null;

      const totalNumber = Number(delivery.sale.total);
      const paidTotal = confirmedPayments.reduce(
        (sum, payment) => sum + Number(payment.amount),
        0,
      );
      const cashReceived = confirmedPayments.reduce(
        (sum, payment) =>
          payment.method === "CASH" ? sum + Number(payment.amount) : sum,
        0,
      );
      const changeAmount = Math.max(0, paidTotal - totalNumber);

      try {
        await printCompletedDelivery({
          saleId: delivery.sale.id,
          customerName: delivery.sale.customer?.name ?? "Consumidor",
          customerPhone: delivery.sale.customer?.phone,
          address,
          motoboyName: delivery.motoboy?.name,
          items: delivery.sale.items.map((item) => ({
            name: item.productName,
            qty: Number(item.quantity),
            unitPrice: Number(item.unitPrice),
          })),
          total: totalNumber,
          payments: confirmedPayments.map((payment) => ({
            type: payment.type,
            method: payment.method,
            amount: Number(payment.amount),
          })),
          cashReceived,
          changeAmount,
          deliveryFee: Number(delivery.sale.deliveryFee),
        });
      } catch (error) {
        pushPosToast(
          error instanceof Error
            ? `Entrega concluída, mas a impressão falhou: ${error.message}`
            : "Entrega concluída, mas a impressão falhou.",
          "error",
        );
      }

      setCompletingDelivery(null);
      router.refresh();
    } finally {
      setCompletingId(null);
    }
  }

  function getPrepaidAmount(delivery: DeliveryOrder) {
    return delivery.payments.reduce((sum, payment) => {
      if (payment.type !== "PREPAID") return sum;
      return sum + Number(payment.amount);
    }, 0);
  }

  async function handleConfirmCancel(input: {
    resolution: CancellationResolution;
    reason: string;
    applyCreditToDebts: boolean;
  }) {
    if (!cancellingDelivery) return;

    setIsCancelling(true);
    setErrors((prev) => ({ ...prev, [cancellingDelivery.id]: "" }));

    try {
      const result = await cancelDelivery(
        cancellingDelivery.id,
        input.resolution,
        input.reason,
        input.applyCreditToDebts,
      );

      if (!result.success) {
        throw new Error(result.error);
      }

      setCancellingDelivery(null);
      router.refresh();
    } finally {
      setIsCancelling(false);
    }
  }

  const filteredDrafts = drafts.filter((draft) =>
    matchesCustomerSearch(draftSearch, draft.customerName, draft.customerPhone),
  );

  const filteredDeliveries = deliveries.filter((delivery) =>
    matchesCustomerSearch(
      deliverySearch,
      delivery.sale.customer?.name,
      delivery.sale.customer?.phone,
    ),
  );

  return (
    <section className="grid gap-4 xl:grid-cols-[minmax(340px,2fr)_5fr]">
      <div className="flex h-[calc(100vh-13rem)] min-h-[420px] flex-col gap-3 rounded-xl border border-amber-200 bg-amber-50/50 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-lg font-bold text-amber-950">
              Rascunhos de entrega
            </h2>
            <p className="text-xs text-amber-800">
              Ainda não baixaram estoque nem foram impressos.
            </p>
          </div>
          <span className="rounded-full bg-amber-100 px-3 py-1 text-xs font-semibold text-amber-900">
            {draftSearch.trim()
              ? `${filteredDrafts.length} de ${drafts.length}`
              : `${drafts.length} ${drafts.length === 1 ? "rascunho" : "rascunhos"}`}
          </span>
        </div>

        <input
          type="search"
          value={draftSearch}
          onChange={(event) => setDraftSearch(event.target.value)}
          placeholder="Pesquisar por nome ou telefone..."
          className="w-full rounded-lg border border-amber-200 bg-white px-3 py-2 text-sm text-gray-800 outline-none placeholder:text-gray-400 focus:border-amber-400 focus:ring-2 focus:ring-amber-100"
        />

        {drafts.length === 0 ? (
          <div className="flex flex-1 items-center justify-center rounded-xl border border-dashed border-amber-300 bg-white p-6 text-center">
            <p className="text-sm text-gray-500">
              Nenhum rascunho. Na tela de vendas, marque Entrega e clique em
              Criar rascunho.
            </p>
          </div>
        ) : filteredDrafts.length === 0 ? (
          <div className="flex flex-1 items-center justify-center rounded-xl border border-dashed border-amber-300 bg-white p-6 text-center">
            <p className="text-sm text-gray-500">
              Nenhum rascunho encontrado para &ldquo;{draftSearch}&rdquo;.
            </p>
          </div>
        ) : (
          <div className="min-h-0 flex-1 overflow-auto rounded-xl border border-amber-200 bg-white">
            <table className="w-full text-left text-sm">
              <thead className="sticky top-0 z-10 bg-amber-50 text-xs uppercase text-amber-900">
                <tr>
                  <th className="px-3 py-3">Rascunho</th>
                  <th className="px-3 py-3 text-right">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {filteredDrafts.map((draft) => {
                  const itemsList = Array.isArray(draft.items)
                    ? (draft.items as Array<{
                        product?: { name?: string };
                        quantity?: number;
                      }>)
                    : [];
                  const itemsSummary = itemsList
                    .map(
                      (item) =>
                        `${item.quantity ?? 1}× ${item.product?.name ?? "Item"}`,
                    )
                    .join(", ");
                  const aiPaymentLabel =
                    draft.origin === "WHATSAPP_AI"
                      ? describeAiPaymentPreference(draft.aiPaymentPreference)
                      : null;

                  return (
                    <tr key={draft.id} className="align-top">
                      <td className="px-3 py-3">
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="font-semibold text-gray-900">
                            {draft.customerName || "Cliente não definido"}
                          </p>
                          {draft.origin === "WHATSAPP_AI" ? (
                            <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold tracking-wide text-emerald-800 uppercase">
                              WhatsApp · IA
                            </span>
                          ) : null}
                          <span className="text-xs text-gray-400">
                            {new Date(draft.updatedAt).toLocaleTimeString(
                              "pt-BR",
                              { hour: "2-digit", minute: "2-digit" },
                            )}
                          </span>
                        </div>
                        {draft.customerPhone && (
                          <p className="text-xs text-gray-500">
                            {draft.customerPhone}
                          </p>
                        )}
                        <p className="mt-1 line-clamp-2 text-xs text-gray-600">
                          {itemsSummary || "Sem itens"}
                        </p>
                        {aiPaymentLabel ? (
                          <p className="mt-1 text-[11px] font-medium text-emerald-700">
                            {aiPaymentLabel}
                          </p>
                        ) : null}
                        <p className="mt-1 text-[11px] text-gray-400">
                          Criado por {draft.createdByName}
                        </p>
                      </td>
                      <td className="px-3 py-3">
                        <div className="flex flex-col items-end gap-2">
                          <button
                            type="button"
                            onClick={() => onEditDraft(draft)}
                            className="whitespace-nowrap rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-700"
                          >
                            Editar / Finalizar
                          </button>
                          <button
                            type="button"
                            disabled={deletingDraftId === draft.id}
                            onClick={async () => {
                              setDeletingDraftId(draft.id);
                              try {
                                await onDeleteDraft(draft.id);
                              } finally {
                                setDeletingDraftId(null);
                              }
                            }}
                            className="rounded-lg px-3 py-1.5 text-xs font-medium text-red-600 hover:bg-red-50 disabled:opacity-50"
                          >
                            {deletingDraftId === draft.id
                              ? "Excluindo..."
                              : "Excluir"}
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <div className="flex h-[calc(100vh-13rem)] min-h-[420px] min-w-0 flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-gray-900">
            Pedidos de entrega
          </h2>
          <p className="text-sm text-gray-500">
            Selecione o motoboy e despache o pedido. A taxa já foi definida na
            venda.
          </p>
        </div>

        <span className="rounded-full bg-blue-50 px-3 py-1 text-sm font-semibold text-blue-700">
          {deliverySearch.trim()
            ? `${filteredDeliveries.length} de ${deliveries.length}`
            : `${deliveries.length} ${deliveries.length === 1 ? "pedido" : "pedidos"}`}
        </span>
      </div>

      <input
        type="search"
        value={deliverySearch}
        onChange={(event) => setDeliverySearch(event.target.value)}
        placeholder="Pesquisar por nome ou telefone..."
        className="w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm text-gray-800 outline-none placeholder:text-gray-400 focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
      />

      {deliveries.length === 0 ? (
        <div className="flex flex-1 flex-col items-center justify-center rounded-xl border border-dashed border-gray-300 bg-white p-12 text-center">
          <h3 className="font-semibold text-gray-800">
            Nenhuma entrega pendente
          </h3>
          <p className="mt-2 text-sm text-gray-500">
            Quando uma venda para entrega for registrada, ela aparecerá aqui.
          </p>
        </div>
      ) : filteredDeliveries.length === 0 ? (
        <div className="flex flex-1 flex-col items-center justify-center rounded-xl border border-dashed border-gray-300 bg-white p-12 text-center">
          <h3 className="font-semibold text-gray-800">
            Nenhuma entrega encontrada
          </h3>
          <p className="mt-2 text-sm text-gray-500">
            Nenhum pedido encontrado para &ldquo;{deliverySearch}&rdquo;.
          </p>
        </div>
      ) : (
        <div className="min-h-0 flex-1 overflow-auto rounded-xl border border-gray-200 bg-white">
          <table className="w-full min-w-[820px] text-left text-sm">
            <thead className="sticky top-0 z-10 bg-gray-50 text-xs uppercase text-gray-500">
              <tr>
                <th className="px-4 py-3">Pedido</th>
                <th className="px-4 py-3">Cliente</th>
                <th className="px-4 py-3">Total</th>
                <th className="px-4 py-3">Motoboy</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Ações</th>
              </tr>
            </thead>

            <tbody className="divide-y divide-gray-100">
              {filteredDeliveries.map((delivery) => {
                const isPending = delivery.status === "PENDING";
                const selectedMotoboy =
                  selectedMotoboys[delivery.id] ?? "";

                return (
                  <tr key={delivery.id} className="align-top">
                    <td className="whitespace-nowrap px-4 py-4">
                      <p className="font-semibold text-gray-900">
                        #{delivery.sale.id.slice(-6).toUpperCase()}
                      </p>
                      <p className="mt-1 text-xs text-gray-500">
                        {new Date(delivery.createdAt).toLocaleString(
                          "pt-BR",
                        )}
                      </p>
                    </td>

                    <td className="px-4 py-4">
                      <p className="font-medium text-gray-900">
                        {delivery.sale.customer?.name ??
                          "Cliente não informado"}
                      </p>
                      <p className="mt-1 text-xs text-gray-500">
                        {delivery.sale.customer?.phone ?? "—"}
                      </p>
                    </td>

                    <td className="whitespace-nowrap px-4 py-4">
                      <p className="font-semibold text-gray-900">
                        {currency.format(Number(delivery.sale.total))}
                      </p>
                      <button
                        type="button"
                        onClick={() => setSelectedDelivery(delivery)}
                        className="mt-1 text-xs font-medium text-blue-600 hover:text-blue-800"
                      >
                        Ver detalhes
                      </button>
                    </td>

                    <td className="px-4 py-4">
                      {isPending ? (
                        <select
                          value={selectedMotoboy}
                          onChange={(event) => {
                            setSelectedMotoboys((current) => ({
                              ...current,
                              [delivery.id]: event.target.value,
                            }));
                            setErrors((current) => ({
                              ...current,
                              [delivery.id]: "",
                            }));
                          }}
                          className="w-44 rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm text-gray-800 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
                        >
                          <option value="">Selecionar motoboy</option>
                          {motoboys.map((motoboy) => (
                            <option
                              key={motoboy.id}
                              value={motoboy.id}
                            >
                              {motoboy.name}
                            </option>
                          ))}
                        </select>
                      ) : (
                        <div>
                          <p className="font-medium text-gray-800">
                            {delivery.motoboy?.name ?? "Não informado"}
                          </p>
                          <p className="mt-1 text-xs text-gray-500">
                            {delivery.motoboy?.phone ?? ""}
                          </p>
                        </div>
                      )}
                    </td>

                    <td className="whitespace-nowrap px-4 py-4">
                      {isPending ? (
                        <span className="rounded-full bg-amber-50 px-2 py-1 text-xs font-semibold text-amber-700">
                          Pendente
                        </span>
                      ) : (
                        <span className="rounded-full bg-blue-50 px-2 py-1 text-xs font-semibold text-blue-700">
                          Em entrega
                        </span>
                      )}
                    </td>

                    <td className="px-4 py-4">
                      <div className="flex min-w-[190px] flex-row flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setSelectedDelivery(delivery)}
                          className="text-xs font-semibold text-blue-600 hover:text-blue-800"
                        >
                          Detalhes
                        </button>

                        {isPending ? (
                          <>
                            <button
                              type="button"
                              onClick={() => handleDispatch(delivery)}
                              disabled={dispatchingId === delivery.id}
                              className="rounded-lg bg-blue-600 px-3 py-2 text-xs font-semibold text-white hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50"
                            >
                              {dispatchingId === delivery.id
                                ? "Despachando..."
                                : "Despachar"}
                            </button>

                            <button
                              type="button"
                              onClick={() => setCancellingDelivery(delivery)}
                              className="text-xs font-medium text-red-600 hover:text-red-800"
                            >
                              Cancelar
                            </button>
                          </>
                        ) : (
                          <>
                            <button
                              type="button"
                              onClick={() => setCompletingDelivery(delivery)}
                              disabled={completingId === delivery.id}
                              className="rounded-lg bg-emerald-600 px-3 py-2 text-xs font-semibold text-white hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-50"
                            >
                              {completingId === delivery.id
                                ? "Concluindo..."
                                : "Concluir"}
                            </button>

                            <button
                              type="button"
                              onClick={() => setCancellingDelivery(delivery)}
                              className="text-xs font-medium text-red-600 hover:text-red-800"
                            >
                              Cancelar
                            </button>
                          </>
                        )}
                      </div>

                      {errors[delivery.id] && (
                        <p className="mt-2 max-w-[190px] text-xs text-red-600">
                          {errors[delivery.id]}
                        </p>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      </div>

      {selectedDelivery && (
        <DeliveryDetailsModal
          delivery={selectedDelivery}
          onClose={() => setSelectedDelivery(null)}
        />
      )}

      {completingDelivery && (
        <CompleteDeliveryModal
          delivery={completingDelivery}
          isPending={completingId === completingDelivery.id}
          onConfirm={(payments) => handleComplete(completingDelivery, payments)}
          onClose={() => {
            if (!completingId) {
              setCompletingDelivery(null);
            }
          }}
        />
      )}

      {cancellingDelivery && (
        <CancelDeliveryModal
          saleCode={cancellingDelivery.sale.id.slice(-6).toUpperCase()}
          prepaidAmount={getPrepaidAmount(cancellingDelivery)}
          customerId={
            cancellingDelivery.sale.customerId ??
            cancellingDelivery.sale.customer?.id ??
            null
          }
          customerName={cancellingDelivery.sale.customer?.name ?? null}
          isPending={isCancelling}
          onConfirm={handleConfirmCancel}
          onClose={() => {
            if (!isCancelling) {
              setCancellingDelivery(null);
            }
          }}
        />
      )}
    </section>
  );
}
