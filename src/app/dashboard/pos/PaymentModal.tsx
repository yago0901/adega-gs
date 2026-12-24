"use client";

import { useEffect } from "react";
import { CurrencyInput } from "@/components/ui/currency-input";
import {
  centsToDecimalString,
  decimalStringToCents,
} from "@/lib/currency";

const currency = new Intl.NumberFormat("pt-BR", {
  style: "currency",
  currency: "BRL",
});

export type PaymentMethodValue =
  | "CASH"
  | "PIX"
  | "PIX_DIRECT"
  | "CREDIT_CARD"
  | "DEBIT_CARD"
  | "DISCOUNT";

export type SalePaymentRequest = {
  paymentMethod: PaymentMethodValue;
  amount: string;
};

export type DeliveryPaymentRequest = {
  type: "PREPAID" | "TO_COLLECT";
  method: PaymentMethodValue;
  amount: string;
};

type CartSummaryItem = {
  id: string;
  name: string;
  quantity: number;
  lineTotal: number;
};

type PaymentModalProps = {
  open: boolean;
  onClose: () => void;
  isDelivery: boolean;
  isPending: boolean;
  isSaleAwaitingConfirmation: boolean;
  hasIncompleteComposition: boolean;
  isPaymentValid: boolean;
  cartItems: CartSummaryItem[];
  itemsTotal: number;
  deliveryFeeAmount: number;
  total: number;
  selectedCustomerName: string | null;
  // Balcão
  payments: SalePaymentRequest[];
  accountAmount: string;
  hasCustomer: boolean;
  paidTotal: number;
  accountAmountCents: number | null;
  distributedTotalCents: number;
  remainingAmount: number;
  changeAmount: number;
  changeAmountCents: number;
  hasInvalidChange: boolean;
  onPaymentChange: (
    index: number,
    field: "paymentMethod" | "amount",
    value: string,
  ) => void;
  onAddPayment: () => void;
  onRemovePayment: (index: number) => void;
  onAccountAmountChange: (value: string) => void;
  // Entrega
  deliveryPayments: DeliveryPaymentRequest[];
  deliveryTotalCents: number;
  deliveryChangeCents: number;
  deliveryCashToCollectCents: number;
  deliveryNonCashCents: number;
  hasDuplicateDeliveryPayments: boolean;
  onDeliveryPaymentChange: (
    index: number,
    field: "type" | "method" | "amount",
    value: string,
  ) => void;
  onAddDeliveryPayment: () => void;
  onRemoveDeliveryPayment: (index: number) => void;
  onFinalize: () => void;
};

export default function PaymentModal({
  open,
  onClose,
  isDelivery,
  isPending,
  isSaleAwaitingConfirmation,
  hasIncompleteComposition,
  isPaymentValid,
  cartItems,
  itemsTotal,
  deliveryFeeAmount,
  total,
  selectedCustomerName,
  payments,
  accountAmount,
  hasCustomer,
  paidTotal,
  accountAmountCents,
  distributedTotalCents,
  remainingAmount,
  changeAmount,
  changeAmountCents,
  hasInvalidChange,
  onPaymentChange,
  onAddPayment,
  onRemovePayment,
  onAccountAmountChange,
  deliveryPayments,
  deliveryTotalCents,
  deliveryChangeCents,
  deliveryCashToCollectCents,
  deliveryNonCashCents,
  hasDuplicateDeliveryPayments,
  onDeliveryPaymentChange,
  onAddDeliveryPayment,
  onRemoveDeliveryPayment,
  onFinalize,
}: PaymentModalProps) {
  useEffect(() => {
    if (!open) return;

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        event.preventDefault();
        onClose();
        return;
      }

      if (
        event.key === "F9" &&
        !isPending &&
        !hasIncompleteComposition &&
        !isSaleAwaitingConfirmation &&
        isPaymentValid
      ) {
        event.preventDefault();
        onFinalize();
      }
    }

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [
    open,
    onClose,
    onFinalize,
    isPending,
    hasIncompleteComposition,
    isSaleAwaitingConfirmation,
    isPaymentValid,
  ]);

  if (!open) return null;

  const itemCount = cartItems.reduce((sum, item) => sum + item.quantity, 0);
  const totalCents = Math.round(total * 100);
  const deliveryDistributedCents =
    deliveryTotalCents + (accountAmountCents ?? 0);
  const paidOrDestined = isDelivery
    ? deliveryDistributedCents / 100
    : distributedTotalCents / 100;
  const falta = isDelivery
    ? Math.max(0, totalCents - deliveryDistributedCents) / 100
    : remainingAmount;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="payment-modal-title"
        className="flex max-h-[92vh] w-full max-w-5xl flex-col overflow-hidden rounded-2xl bg-white shadow-2xl"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-5 py-4">
          <div>
            <h2
              id="payment-modal-title"
              className="text-lg font-bold text-slate-900"
            >
              Pagamento
            </h2>
            <p className="mt-0.5 text-sm text-slate-500">
              {isDelivery
                ? "Configure os pagamentos da entrega"
                : "Informe as formas de pagamento e finalize a venda"}
            </p>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-slate-200 px-3 py-2 text-sm font-medium text-slate-700 transition hover:bg-slate-50"
          >
            ← Voltar à venda (Esc)
          </button>
        </div>

        <div className="grid min-h-0 flex-1 gap-0 overflow-hidden lg:grid-cols-[1.4fr_1fr]">
          <div className="min-h-0 space-y-5 overflow-y-auto border-b border-slate-200 p-5 lg:border-b-0 lg:border-r">
            <div className="flex items-center justify-between gap-3">
              <div>
                <h3 className="font-semibold text-slate-900">
                  {isDelivery
                    ? "Pagamentos da entrega"
                    : "Formas de pagamento"}
                </h3>
                {isDelivery ? (
                  <p className="mt-0.5 text-xs text-slate-500">
                    Antecipado ou a receber no local — entra no caixa só quando
                    a entrega for concluída.
                  </p>
                ) : (
                  <p className="mt-0.5 text-xs text-slate-500">
                    Para dividir a conta, adicione uma forma de cada vez.
                  </p>
                )}
              </div>

              <button
                type="button"
                onClick={isDelivery ? onAddDeliveryPayment : onAddPayment}
                disabled={
                  isSaleAwaitingConfirmation ||
                  (isDelivery
                    ? deliveryPayments.length >= 4
                    : payments.length >= 4)
                }
                className="shrink-0 rounded-xl border border-emerald-300 px-3 py-2 text-sm font-semibold text-emerald-700 transition hover:bg-emerald-50 disabled:opacity-50"
              >
                + Adicionar
              </button>
            </div>

            {isDelivery ? (
              <div className="space-y-3">
                {deliveryPayments.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-slate-300 px-4 py-8 text-center text-sm text-slate-500">
                    Nenhum pagamento lançado. Adicione uma forma ou use fiado
                    para cobrir o total.
                  </div>
                ) : null}

                {deliveryPayments.map((payment, index) => (
                  <div
                    key={index}
                    className="space-y-2 rounded-xl border border-slate-200 p-3"
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-sm font-medium text-slate-800">
                        Pagamento {index + 1}
                      </span>

                      <button
                        type="button"
                        onClick={() => onRemoveDeliveryPayment(index)}
                        disabled={isSaleAwaitingConfirmation}
                        className="text-xs text-red-600 hover:underline disabled:opacity-50"
                      >
                        Remover
                      </button>
                    </div>

                    <select
                      value={payment.type}
                      disabled={isSaleAwaitingConfirmation}
                      onChange={(event) =>
                        onDeliveryPaymentChange(
                          index,
                          "type",
                          event.target.value,
                        )
                      }
                      className="w-full rounded-lg border border-slate-300 bg-white p-2.5 text-sm"
                    >
                      <option value="PREPAID">Já pago antecipadamente</option>
                      <option value="TO_COLLECT">Receber na entrega</option>
                    </select>

                    <div className="flex items-center gap-2">
                      <select
                        value={payment.method}
                        disabled={isSaleAwaitingConfirmation}
                        onChange={(event) =>
                          onDeliveryPaymentChange(
                            index,
                            "method",
                            event.target.value,
                          )
                        }
                        className="min-w-0 flex-1 rounded-lg border border-slate-300 bg-white p-2.5 text-sm"
                      >
                        <option value="CASH">Dinheiro</option>
                        <option value="PIX">PIX Maquininha</option>
                        <option value="PIX_DIRECT">PIX Direto</option>
                        <option value="CREDIT_CARD">Crédito</option>
                        <option value="DEBIT_CARD">Débito</option>
                        <option value="DISCOUNT">Desconto</option>
                      </select>

                      <CurrencyInput
                        value={decimalStringToCents(payment.amount)}
                        disabled={isSaleAwaitingConfirmation}
                        onValueChange={(cents) =>
                          onDeliveryPaymentChange(
                            index,
                            "amount",
                            centsToDecimalString(cents),
                          )
                        }
                        className="w-28 rounded-lg border border-slate-300 p-2.5 text-sm"
                      />
                    </div>

                    {payment.type === "TO_COLLECT" &&
                      (payment.method === "CREDIT_CARD" ||
                        payment.method === "DEBIT_CARD" ||
                        payment.method === "PIX") && (
                        <p className="text-xs text-amber-700">
                          Motoboy precisa levar a maquininha.
                        </p>
                      )}
                  </div>
                ))}

                <div>
                  <label
                    htmlFor="deliveryAccountAmount"
                    className="mb-1 block text-sm font-medium text-slate-700"
                  >
                    Fiado (R$)
                  </label>

                  <CurrencyInput
                    id="deliveryAccountAmount"
                    value={decimalStringToCents(accountAmount)}
                    onValueChange={(cents) =>
                      onAccountAmountChange(
                        centsToDecimalString(cents) || "0.00",
                      )
                    }
                    allowZero
                    disabled={isSaleAwaitingConfirmation}
                    className="w-full rounded-lg border border-slate-300 p-2.5 text-sm disabled:bg-slate-100"
                  />
                  <p className="mt-1 text-xs text-slate-500">
                    Parte da entrega pode ficar em aberto no cliente.
                  </p>
                </div>

                <div className="space-y-2 rounded-xl bg-slate-50 p-3 text-sm">
                  <div className="flex justify-between">
                    <span>Total dos pagamentos</span>
                    <span>
                      {currency.format(deliveryTotalCents / 100)}
                    </span>
                  </div>

                  <div className="flex justify-between">
                    <span>Fiado:</span>
                    <span>
                      {currency.format((accountAmountCents ?? 0) / 100)}
                    </span>
                  </div>

                  <div className="flex justify-between border-t border-slate-200 pt-2 font-semibold">
                    <span>Total destinado:</span>
                    <span>
                      {currency.format(deliveryDistributedCents / 100)}
                    </span>
                  </div>

                  {falta > 0 && (
                    <p className="text-xs font-medium text-amber-700">
                      Faltam {currency.format(falta)} para completar o total.
                    </p>
                  )}

                  {deliveryNonCashCents > totalCents && (
                    <p className="text-xs font-medium text-red-700">
                      Antecipados e pagamentos sem dinheiro não podem ultrapassar
                      o total.
                    </p>
                  )}

                  {deliveryChangeCents > deliveryCashToCollectCents && (
                    <p className="text-xs font-medium text-red-700">
                      Dinheiro a receber insuficiente para o troco.
                    </p>
                  )}

                  {deliveryChangeCents > 0 &&
                    deliveryChangeCents <= deliveryCashToCollectCents && (
                      <div className="flex justify-between rounded-lg bg-emerald-50 p-3 font-bold text-emerald-700">
                        <span>Troco do motoboy</span>
                        <span>
                          {currency.format(deliveryChangeCents / 100)}
                        </span>
                      </div>
                    )}

                  {hasDuplicateDeliveryPayments && (
                    <p className="text-xs text-red-700">
                      Não repita a mesma forma na mesma situação.
                    </p>
                  )}
                </div>
              </div>
            ) : (
              <div className="space-y-3">
                {payments.map((payment, index) => (
                  <div
                    key={index}
                    className="flex flex-wrap items-center gap-2 rounded-xl border border-slate-200 p-3"
                  >
                    <select
                      value={payment.paymentMethod}
                      disabled={isSaleAwaitingConfirmation}
                      onChange={(event) =>
                        onPaymentChange(
                          index,
                          "paymentMethod",
                          event.target.value,
                        )
                      }
                      className="min-w-0 flex-1 rounded-lg border border-slate-300 bg-white p-2.5 text-sm"
                    >
                      <option value="CASH">Dinheiro</option>
                      <option value="PIX">PIX Maquininha</option>
                      <option value="PIX_DIRECT">PIX Direto</option>
                      <option value="CREDIT_CARD">Cartão de crédito</option>
                      <option value="DEBIT_CARD">Cartão de débito</option>
                      <option value="DISCOUNT">Desconto</option>
                    </select>

                    <CurrencyInput
                      value={decimalStringToCents(payment.amount)}
                      onValueChange={(cents) =>
                        onPaymentChange(
                          index,
                          "amount",
                          centsToDecimalString(cents),
                        )
                      }
                      disabled={isSaleAwaitingConfirmation}
                      className="w-28 rounded-lg border border-slate-300 p-2.5 text-sm"
                    />

                    {payments.length > 1 && (
                      <button
                        type="button"
                        onClick={() => onRemovePayment(index)}
                        disabled={isSaleAwaitingConfirmation}
                        className="text-sm text-red-600 hover:underline disabled:opacity-50"
                        aria-label="Remover pagamento"
                      >
                        Remover
                      </button>
                    )}
                  </div>
                ))}

                {hasCustomer ? (
                  <div>
                    <label
                      htmlFor="accountAmount"
                      className="mb-1 block text-sm font-medium text-slate-700"
                    >
                      Fiado (R$)
                    </label>

                    <CurrencyInput
                      id="accountAmount"
                      value={decimalStringToCents(accountAmount)}
                      onValueChange={(cents) =>
                        onAccountAmountChange(
                          centsToDecimalString(cents) || "0.00",
                        )
                      }
                      allowZero
                      disabled={isSaleAwaitingConfirmation}
                      className="w-full rounded-lg border border-slate-300 p-2.5 text-sm disabled:bg-slate-100"
                    />
                    <p className="mt-1 text-xs text-slate-500">
                      Parte da venda pode ficar em aberto no cliente.
                    </p>
                  </div>
                ) : (
                  <p className="rounded-xl border border-dashed border-slate-300 px-3 py-3 text-xs text-slate-500">
                    Para usar fiado, selecione um cliente na venda antes de
                    pagar.
                  </p>
                )}

                <div className="space-y-2 rounded-xl bg-slate-50 p-3 text-sm">
                  <div className="flex justify-between">
                    <span>Total informado:</span>
                    <span>{currency.format(paidTotal)}</span>
                  </div>

                  {hasCustomer ? (
                    <div className="flex justify-between">
                      <span>Fiado:</span>
                      <span>
                        {currency.format((accountAmountCents ?? 0) / 100)}
                      </span>
                    </div>
                  ) : null}

                  <div className="flex justify-between border-t border-slate-200 pt-2 font-semibold">
                    <span>Total destinado:</span>
                    <span>
                      {currency.format(distributedTotalCents / 100)}
                    </span>
                  </div>

                  {remainingAmount > 0 ? (
                    <div className="flex justify-between text-amber-700">
                      <span>Restante:</span>
                      <span>{currency.format(remainingAmount)}</span>
                    </div>
                  ) : null}

                  {changeAmountCents > 0 && !hasInvalidChange ? (
                    <div className="flex justify-between rounded-lg bg-emerald-50 p-3 font-bold text-emerald-700">
                      <span>Troco:</span>
                      <span>{currency.format(changeAmount)}</span>
                    </div>
                  ) : null}

                  {hasInvalidChange ? (
                    <p className="rounded-lg bg-red-50 p-3 text-red-700">
                      O troco de {currency.format(changeAmount)} precisa ser
                      coberto integralmente pelo pagamento em dinheiro. PIX e
                      cartões não podem gerar troco.
                    </p>
                  ) : null}
                </div>
              </div>
            )}
          </div>

          <aside className="flex min-h-0 flex-col bg-slate-50 p-5">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="font-semibold text-slate-900">Venda atual</h3>
                <p className="mt-0.5 text-xs text-slate-500">
                  {itemCount} {itemCount === 1 ? "item" : "itens"}
                  {isDelivery ? " · Entrega" : " · Balcão"}
                </p>
              </div>
            </div>

            {selectedCustomerName ? (
              <p className="mt-3 text-sm text-slate-700">
                Cliente:{" "}
                <span className="font-medium">{selectedCustomerName}</span>
              </p>
            ) : null}

            <ul className="mt-4 min-h-0 flex-1 space-y-2 overflow-y-auto text-sm">
              {cartItems.map((item) => (
                <li
                  key={item.id}
                  className="flex items-start justify-between gap-3 border-b border-slate-200/80 pb-2"
                >
                  <span className="text-slate-700">
                    {item.name}{" "}
                    <span className="text-slate-400">×{item.quantity}</span>
                  </span>
                  <span className="shrink-0 font-medium text-slate-900">
                    {currency.format(item.lineTotal)}
                  </span>
                </li>
              ))}
            </ul>

            <div className="mt-4 space-y-2 border-t border-slate-200 pt-4 text-sm">
              {isDelivery ? (
                <>
                  <div className="flex justify-between text-slate-600">
                    <span>Produtos</span>
                    <span>{currency.format(itemsTotal)}</span>
                  </div>
                  <div className="flex justify-between text-slate-600">
                    <span>Taxa de entrega</span>
                    <span>{currency.format(deliveryFeeAmount)}</span>
                  </div>
                </>
              ) : null}

              <div className="flex items-center justify-between">
                <span className="font-medium text-slate-600">Total</span>
                <span className="text-2xl font-bold text-slate-900">
                  {currency.format(total)}
                </span>
              </div>

              <div className="flex justify-between text-slate-600">
                <span>{isDelivery ? "Pago / lançado" : "Destinado"}</span>
                <span>{currency.format(paidOrDestined)}</span>
              </div>

              {falta > 0 ? (
                <div className="flex justify-between font-medium text-amber-700">
                  <span>Falta</span>
                  <span>{currency.format(falta)}</span>
                </div>
              ) : null}
            </div>

            {hasIncompleteComposition ? (
              <p className="mt-3 text-sm text-amber-700">
                Configure as doses obrigatórias antes de finalizar.
              </p>
            ) : null}

            <button
              type="button"
              onClick={onFinalize}
              disabled={
                cartItems.length === 0 ||
                isPending ||
                hasIncompleteComposition ||
                isSaleAwaitingConfirmation ||
                !isPaymentValid
              }
              className="mt-4 w-full rounded-xl bg-blue-600 px-4 py-3 font-semibold text-white transition hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {isPending
                ? isDelivery
                  ? "Enviando entrega..."
                  : "Registrando venda..."
                : isDelivery
                  ? "Enviar entrega (F9)"
                  : "Finalizar venda (F9)"}
            </button>
          </aside>
        </div>
      </div>
    </div>
  );
}
