
"use client";

import { useState, useSyncExternalStore } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import {
  getSelectedCashRegisterId,
  getSelectedCashRegisterServerSnapshot,
  subscribeSelectedCashRegister,
} from "@/lib/cash-register-selection";
import ReceiveDebtModal from "../../pos/ReceiveDebtModal";

type Customer = {
  id: string;
  name: string;
  phone: string;
};

export function FiadoActions({
  customer,
  showDetailsLink = true,
}: {
  customer: Customer;
  showDetailsLink?: boolean;
}) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const [showModal, setShowModal] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const cashRegisterId = useSyncExternalStore(
    subscribeSelectedCashRegister,
    getSelectedCashRegisterId,
    getSelectedCashRegisterServerSnapshot,
  );

  const currency = new Intl.NumberFormat("pt-BR", {
    style: "currency",
    currency: "BRL",
  });

  return (
    <div className="flex flex-wrap items-center gap-3">
      {showDetailsLink && (
        <a
          href={`/dashboard/fiados/${customer.id}`}
          className="font-medium text-emerald-700 hover:underline"
        >
          Ver detalhes
        </a>
      )}

      <button
        type="button"
        onClick={() => {
          setMessage("");

          if (!cashRegisterId) {
            setError(
              "Escolha um caixa no PDV deste computador antes de receber.",
            );
            return;
          }

          setError("");
          setShowModal(true);
        }}
        className="rounded-lg bg-blue-600 px-3 py-2 text-xs font-semibold text-white hover:bg-blue-700"
      >
        Pagar
      </button>

      {message && (
        <p className="w-full text-xs text-emerald-700">
          {message}
        </p>
      )}

      {error && (
        <p role="alert" className="w-full text-xs text-red-600">
          {error}
        </p>
      )}

      {showModal && cashRegisterId && (
        <ReceiveDebtModal
          cashRegisterId={cashRegisterId}
          customers={[customer]}
          initialCustomerId={customer.id}
          onClose={() => setShowModal(false)}
          onSuccess={(result) => {
            setShowModal(false);

            setMessage(
              `Recebimento de ${currency.format(Number(result.amountPaid))} registrado com sucesso!${
                Number(result.changeAmount) > 0
                  ? ` Troco: ${currency.format(Number(result.changeAmount))}`
                  : ""
              }`,
            );

            void queryClient.invalidateQueries({ queryKey: ["fiados"] });
            router.refresh();
          }}
        />
      )}
    </div>
  );
}
