"use client";

import { useState } from "react";
import { CurrencyInput } from "@/components/ui/currency-input";
import {
  centsToDecimalString,
  decimalStringToCents,
} from "@/lib/currency";
import type { DeliveryOrder } from "./DeliveriesTab";

export type ConfirmedDeliveryPayment = {
  type: "PREPAID" | "TO_COLLECT";
  method:
    | "CASH"
    | "PIX"
    | "PIX_DIRECT"
    | "CREDIT_CARD"
    | "DEBIT_CARD"
    | "DISCOUNT";
  amount: string;
};

type PaymentRow = {
  id: string;
  type: "PREPAID" | "TO_COLLECT";
  method:
    | "CASH"
    | "PIX"
    | "PIX_DIRECT"
    | "CREDIT_CARD"
    | "DEBIT_CARD"
    | "DISCOUNT";
  amountCents: number;
};

type CompleteDeliveryModalProps = {
  delivery: DeliveryOrder;
  isPending: boolean;
  onConfirm: (payments: ConfirmedDeliveryPayment[]) => Promise<void>;
  onClose: () => void;
};

const currency = new Intl.NumberFormat("pt-BR", {
  style: "currency",
  currency: "BRL",
});

const METHOD_OPTIONS: Array<{
  value: PaymentRow["method"];
  label: string;
}> = [
  { value: "PIX", label: "PIX Maquininha" },
  { value: "PIX_DIRECT", label: "PIX Direto" },
  { value: "CASH", label: "Dinheiro" },
  { value: "CREDIT_CARD", label: "Cartão de Crédito" },
  { value: "DEBIT_CARD", label: "Cartão de Débito" },
  { value: "DISCOUNT", label: "Desconto" },
];

export function CompleteDeliveryModal({
  delivery,
  isPending,
  onConfirm,
  onClose,
}: CompleteDeliveryModalProps) {
  const totalCents = decimalStringToCents(delivery.sale.total) ?? 0;

  const [rows, setRows] = useState<PaymentRow[]>(() =>
    delivery.payments.length > 0
      ? delivery.payments.map((payment) => ({
          id: payment.id,
          type: payment.type,
          method: payment.method,
          amountCents: decimalStringToCents(payment.amount) ?? 0,
        }))
      : [
          {
            id: crypto.randomUUID(),
            type: "TO_COLLECT",
            method: "PIX",
            amountCents: totalCents,
          },
        ],
  );
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const paidCents = rows.reduce((sum, row) => sum + row.amountCents, 0);
  const cashCents = rows.reduce(
    (sum, row) => (row.method === "CASH" ? sum + row.amountCents : sum),
    0,
  );
  const missingCents = Math.max(0, totalCents - paidCents);
  const changeCents = Math.max(0, paidCents - totalCents);
  const hasInvalidChange = changeCents > 0 && cashCents < changeCents;
  const hasZeroAmount = rows.some((row) => row.amountCents <= 0);
  const canSubmit =
    rows.length > 0 &&
    !hasZeroAmount &&
    missingCents === 0 &&
    !hasInvalidChange &&
    !submitting &&
    !isPending;

  function handleAddPayment() {
    setRows((current) => [
      ...current,
      {
        id: crypto.randomUUID(),
        type: "TO_COLLECT",
        method: "PIX",
        amountCents: missingCents > 0 ? missingCents : 0,
      },
    ]);
  }

  async function handleSubmit() {
    if (!canSubmit) return;
    setSubmitting(true);
    setError("");

    try {
      await onConfirm(
        rows.map((row) => ({
          type: row.type,
          method: row.method,
          amount: centsToDecimalString(row.amountCents) || "0.00",
        })),
      );
    } catch (submitError) {
      setError(
        submitError instanceof Error
          ? submitError.message
          : "Não foi possível concluir a entrega.",
      );
      setSubmitting(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-[80] flex items-center justify-center bg-black/50 p-4"
      onClick={() => {
        if (!submitting && !isPending) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="complete-delivery-title"
        className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl bg-white shadow-xl"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="border-b border-gray-200 px-6 py-4">
          <h2
            id="complete-delivery-title"
            className="text-lg font-bold text-gray-900"
          >
            Confirmar pagamento — Entrega #{delivery.sale.id.slice(-6).toUpperCase()}
          </h2>
          <p className="mt-1 text-sm text-gray-500">
            Confirme se o cliente pagou como previsto ou ajuste a forma de
            pagamento antes de concluir.
          </p>
        </div>

        <div className="space-y-4 px-6 py-5">
          <div className="flex items-center justify-between rounded-xl bg-gray-50 p-4 text-sm">
            <div>
              <p className="font-medium text-gray-900">
                {delivery.sale.customer?.name ?? "Cliente não informado"}
              </p>
              {delivery.motoboy ? (
                <p className="mt-0.5 text-xs text-gray-500">
                  Motoboy: {delivery.motoboy.name}
                </p>
              ) : null}
            </div>
            <div className="text-right">
              <p className="text-xs text-gray-500">Total da entrega</p>
              <p className="text-xl font-bold text-gray-900">
                {currency.format(totalCents / 100)}
              </p>
            </div>
          </div>

          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <p className="text-sm font-semibold text-gray-800">
                Formas de pagamento
              </p>
              <button
                type="button"
                onClick={handleAddPayment}
                disabled={submitting || isPending}
                className="text-xs font-semibold text-blue-600 hover:text-blue-800 disabled:opacity-50"
              >
                + Adicionar forma
              </button>
            </div>

            {rows.map((row) => (
              <div
                key={row.id}
                className="grid grid-cols-[1fr_140px_auto] items-center gap-2 rounded-xl border border-gray-200 p-3"
              >
                <div>
                  <select
                    value={row.method}
                    disabled={submitting || isPending}
                    onChange={(event) => {
                      const nextMethod = event.target
                        .value as PaymentRow["method"];
                      setRows((current) =>
                        current.map((item) =>
                          item.id === row.id
                            ? { ...item, method: nextMethod }
                            : item,
                        ),
                      );
                    }}
                    className="w-full rounded-lg border border-gray-300 bg-white px-2.5 py-2 text-sm text-gray-800 outline-none focus:border-blue-500"
                  >
                    {METHOD_OPTIONS.map((option) => (
                      <option key={option.value} value={option.value}>
                        {option.label}
                      </option>
                    ))}
                  </select>
                  <p className="mt-1 text-[11px] text-gray-500">
                    {row.type === "PREPAID"
                      ? "Antecipado (já pago)"
                      : "Recebido na entrega"}
                  </p>
                </div>

                <CurrencyInput
                  value={row.amountCents}
                  disabled={submitting || isPending}
                  onValueChange={(cents) => {
                    setRows((current) =>
                      current.map((item) =>
                        item.id === row.id
                          ? { ...item, amountCents: cents ?? 0 }
                          : item,
                      ),
                    );
                  }}
                  className="w-full rounded-lg border border-gray-300 px-3 py-2 text-right text-sm font-medium outline-none focus:border-blue-500"
                />

                {rows.length > 1 ? (
                  <button
                    type="button"
                    disabled={submitting || isPending}
                    onClick={() =>
                      setRows((current) =>
                        current.filter((item) => item.id !== row.id),
                      )
                    }
                    className="rounded-lg px-2 py-1 text-sm text-red-600 hover:bg-red-50 disabled:opacity-50"
                    aria-label="Remover forma de pagamento"
                  >
                    ×
                  </button>
                ) : (
                  <span className="w-6" />
                )}
              </div>
            ))}
          </div>

          <div className="space-y-1 rounded-xl border border-gray-100 bg-gray-50 p-3 text-sm">
            <div className="flex justify-between">
              <span className="text-gray-600">Total informado</span>
              <span className="font-semibold text-gray-900">
                {currency.format(paidCents / 100)}
              </span>
            </div>
            {missingCents > 0 ? (
              <div className="flex justify-between text-red-600">
                <span>Falta</span>
                <span className="font-semibold">
                  {currency.format(missingCents / 100)}
                </span>
              </div>
            ) : null}
            {changeCents > 0 && !hasInvalidChange ? (
              <div className="flex justify-between text-emerald-700">
                <span>Troco em dinheiro</span>
                <span className="font-semibold">
                  {currency.format(changeCents / 100)}
                </span>
              </div>
            ) : null}
            {hasInvalidChange ? (
              <p className="text-xs font-medium text-red-600">
                O valor excede o total da entrega. Troco só é permitido em
                dinheiro.
              </p>
            ) : null}
          </div>

          {error ? (
            <p className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">
              {error}
            </p>
          ) : null}
        </div>

        <div className="flex justify-end gap-3 border-t border-gray-200 px-6 py-4">
          <button
            type="button"
            onClick={onClose}
            disabled={submitting || isPending}
            className="rounded-lg border border-gray-300 px-4 py-2 text-sm font-semibold text-gray-700 hover:bg-gray-50 disabled:opacity-50"
          >
            Voltar
          </button>

          <button
            type="button"
            onClick={handleSubmit}
            disabled={!canSubmit}
            className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {submitting || isPending
              ? "Concluindo..."
              : "Confirmar e concluir"}
          </button>
        </div>
      </div>
    </div>
  );
}
