"use client";

import { useEffect } from "react";

const currency = new Intl.NumberFormat("pt-BR", {
  style: "currency",
  currency: "BRL",
});

type CustomerAddress = {
  id: string;
  zipCode: string;
  street: string;
  number: string;
  complement: string | null;
  neighborhood: string;
  city: string;
  state: string;
  reference: string | null;
  deliveryFee: string;
  isDefault: boolean;
};

type DeliveryAddress = {
  zipCode: string;
  street: string;
  number: string;
  complement: string;
  neighborhood: string;
  city: string;
  state: string;
  reference: string;
  deliveryFee: string;
};

type DeliverySetupModalProps = {
  open: boolean;
  onClose: () => void;
  disabled?: boolean;
  customerName: string;
  addresses: CustomerAddress[];
  selectedAddressId: string;
  onSelectAddress: (addressId: string) => void;
  currentAddress: DeliveryAddress | null;
  isTemporaryAddress: boolean;
  onOpenTemporaryAddress: () => void;
  onUseRegisteredAddress: () => void;
};

export default function DeliverySetupModal({
  open,
  onClose,
  disabled = false,
  customerName,
  addresses,
  selectedAddressId,
  onSelectAddress,
  currentAddress,
  isTemporaryAddress,
  onOpenTemporaryAddress,
  onUseRegisteredAddress,
}: DeliverySetupModalProps) {
  useEffect(() => {
    if (!open) return;

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        event.preventDefault();
        onClose();
      }
    }

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="delivery-setup-title"
        className="flex max-h-[90vh] w-full max-w-lg flex-col overflow-hidden rounded-2xl bg-white shadow-2xl"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3 border-b border-slate-200 px-5 py-4">
          <div>
            <h2
              id="delivery-setup-title"
              className="text-lg font-bold text-slate-900"
            >
              Entrega
            </h2>
            <p className="mt-0.5 text-sm text-slate-500">
              Configure o endereço para {customerName}
            </p>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-slate-200 px-3 py-2 text-sm font-medium text-slate-700 transition hover:bg-slate-50"
          >
            Fechar (Esc)
          </button>
        </div>

        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-5">
          {!isTemporaryAddress && addresses.length > 1 ? (
            <label className="block text-sm font-medium text-slate-700">
              Endereço cadastrado
              <select
                value={selectedAddressId}
                disabled={disabled}
                onChange={(event) => onSelectAddress(event.target.value)}
                className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm outline-none focus:border-emerald-500"
              >
                {addresses.map((address) => (
                  <option key={address.id} value={address.id}>
                    {address.street}, {address.number}
                    {address.isDefault ? " (padrão)" : ""} — taxa{" "}
                    {currency.format(Number(address.deliveryFee))}
                  </option>
                ))}
              </select>
            </label>
          ) : null}

          {currentAddress ? (
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                {isTemporaryAddress
                  ? "Endereço temporário"
                  : "Endereço da entrega"}
              </p>

              <p className="mt-2 text-sm font-medium text-slate-900">
                {currentAddress.street}, {currentAddress.number}
                {currentAddress.complement
                  ? ` — ${currentAddress.complement}`
                  : ""}
              </p>

              {[
                currentAddress.neighborhood,
                [currentAddress.city, currentAddress.state]
                  .filter(Boolean)
                  .join("/"),
              ].filter(Boolean).length > 0 ? (
                <p className="mt-1 text-sm text-slate-600">
                  {[
                    currentAddress.neighborhood,
                    [currentAddress.city, currentAddress.state]
                      .filter(Boolean)
                      .join("/"),
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </p>
              ) : null}

              {currentAddress.zipCode ? (
                <p className="mt-1 text-sm text-slate-600">
                  CEP {currentAddress.zipCode}
                </p>
              ) : null}

              {currentAddress.reference ? (
                <p className="mt-1 text-sm text-slate-500">
                  Ref.: {currentAddress.reference}
                </p>
              ) : null}

              <p className="mt-3 text-sm font-semibold text-slate-900">
                Taxa: {currency.format(Number(currentAddress.deliveryFee))}
              </p>

              {isTemporaryAddress ? (
                <p className="mt-2 text-xs text-blue-700">
                  Usado só nesta venda — não altera o cadastro do cliente.
                </p>
              ) : null}
            </div>
          ) : (
            <p className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
              Este cliente não possui endereço cadastrado. Informe um endereço
              temporário para continuar.
            </p>
          )}

          <div className="flex flex-wrap gap-3">
            <button
              type="button"
              disabled={disabled}
              onClick={onOpenTemporaryAddress}
              className="rounded-xl border border-blue-200 bg-white px-3 py-2 text-sm font-semibold text-blue-700 transition hover:bg-blue-50 disabled:opacity-50"
            >
              {isTemporaryAddress
                ? "Editar endereço temporário"
                : "Informar endereço temporário"}
            </button>

            {isTemporaryAddress ? (
              <button
                type="button"
                disabled={disabled}
                onClick={onUseRegisteredAddress}
                className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-semibold text-slate-700 transition hover:bg-slate-50 disabled:opacity-50"
              >
                Usar endereço cadastrado
              </button>
            ) : null}
          </div>
        </div>

        <div className="border-t border-slate-200 px-5 py-4">
          <button
            type="button"
            onClick={onClose}
            disabled={!currentAddress}
            className="w-full rounded-xl bg-emerald-600 px-4 py-3 text-sm font-semibold text-white transition hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-50"
          >
            Confirmar entrega
          </button>
        </div>
      </div>
    </div>
  );
}
