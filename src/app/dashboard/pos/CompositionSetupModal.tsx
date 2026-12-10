"use client";

import { useEffect, type ReactNode } from "react";
import { createPortal } from "react-dom";

type CompositionSetupModalProps = {
  title: string;
  productName: string;
  priceLabel: string;
  isComplete: boolean;
  onClose: () => void;
  children: ReactNode;
};

export default function CompositionSetupModal({
  title,
  productName,
  priceLabel,
  isComplete,
  onClose,
  children,
}: CompositionSetupModalProps) {
  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        event.preventDefault();
        onClose();
      }
    }

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [onClose]);

  return createPortal(
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="composition-setup-title"
        className="flex max-h-[90vh] w-full max-w-lg flex-col overflow-hidden rounded-2xl bg-white shadow-2xl"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3 border-b border-slate-200 px-5 py-4">
          <div>
            <h2
              id="composition-setup-title"
              className="text-lg font-bold text-slate-900"
            >
              {title}
            </h2>
            <p className="mt-0.5 text-sm text-slate-500">{productName}</p>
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
          {children}
        </div>

        <div className="flex items-center justify-between gap-3 border-t border-slate-200 px-5 py-4">
          <div>
            <p className="text-xs text-slate-500">Preço unitário</p>
            <p className="text-lg font-bold text-slate-900">{priceLabel}</p>
          </div>

          <button
            type="button"
            onClick={onClose}
            disabled={!isComplete}
            className="rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {isComplete ? "Concluir" : "Preencha as escolhas obrigatórias"}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
