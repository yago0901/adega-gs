"use client";

import { useState } from "react";

type CompositionOption = {
  id: string;
  name: string;
  unit: string;
  priceSurcharge: string;
  available: string;
};

type ComboChoiceAlternative = {
  id: string;
  name: string;
  priceAdjustment: string;
  options: CompositionOption[];
};

type CompositionGroup = {
  id: string;
  name: string;
  kind: "NORMAL" | "BASE" | "PRICE_VARIANT" | "ADD_ON";
  required: boolean;
  salePrice?: string;
  alternatives?: ComboChoiceAlternative[];
  options?: CompositionOption[];
};

type Product = {
  id: string;
  name: string;
  salePrice: string;
  type: "STANDARD" | "SUPPLY" | "FRACTIONAL" | "COMBO";
  composition: { groups: CompositionGroup[] } | null;
};

const currency = new Intl.NumberFormat("pt-BR", {
  style: "currency",
  currency: "BRL",
});

export default function InfoPopover({ product }: { product: Product }) {
  const [open, setOpen] = useState(false);
  const groups = product.composition?.groups ?? [];
  const hasVariants = groups.length > 0;

  return (
    <div className="relative">
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          setOpen((v) => !v);
        }}
        aria-label="Ver composição e preços"
        aria-expanded={open}
        className="flex h-6 w-6 items-center justify-center rounded-full text-slate-500 transition hover:bg-slate-100 hover:text-slate-700"
      >
        <svg
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth={2}
          strokeLinecap="round"
          strokeLinejoin="round"
          className="h-4 w-4"
        >
          <path d="M12 2v20M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6" />
        </svg>

      </button>

      {open && (
        <>
          <div
            className="fixed inset-0 z-10"
            onClick={(e) => {
              e.stopPropagation();
              setOpen(false);
            }}
          />
          <div
            role="dialog"
            aria-label={`Composição e preços de ${product.name}`}
            onClick={(e) => e.stopPropagation()}
            className="absolute right-0 top-8 z-20 w-80 max-h-96 overflow-auto rounded-xl border border-gray-200 bg-white p-4 shadow-lg"
          >
            <div className="mb-2 flex items-center justify-between">
              <span className="text-sm font-semibold text-gray-900">
                Composição e preços
              </span>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setOpen(false);
                }}
                aria-label="Fechar"
                className="text-slate-400 hover:text-slate-600"
              >
                ✕
              </button>
            </div>

            {!hasVariants ? (
              <p className="text-xs text-slate-500">
                Preço único:{" "}
                <strong>{currency.format(Number(product.salePrice))}</strong>
              </p>
            ) : (
              <div className="space-y-3">
                {groups.map((group) => (
                  <div key={group.id}>
                    <p className="mb-1 text-xs font-semibold text-slate-700">
                      {group.name}
                    </p>

                    {/* Alternativas (COMBO / PRICE_VARIANT) */}
                    {group.alternatives?.map((alt) => (
                      <div
                        key={alt.id}
                        className="mb-2 rounded-lg border border-slate-100 p-2"
                      >
                        <p className="text-xs font-medium text-slate-800">
                          {alt.name}{" "}
                          {Number(alt.priceAdjustment) !== 0 && (
                            <span className="text-slate-500">
                              (+{currency.format(Number(alt.priceAdjustment))})
                            </span>
                          )}
                        </p>

                        <table className="mt-1 w-full text-xs">
                          <tbody>
                            {alt.options.map((opt) => (
                              <tr key={opt.id} className="border-t border-slate-50">
                                <td className="py-1">{opt.name}</td>
                                <td className="py-1 text-right font-medium">
                                  {currency.format(
                                    Number(product.salePrice) +
                                    Number(alt.priceAdjustment) +
                                    Number(opt.priceSurcharge),
                                  )}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    ))}

                    {/* Opções diretas (FRACTIONAL / NORMAL) */}
                    {group.options?.map((opt) => (
                      <div
                        key={opt.id}
                        className="flex justify-between gap-2 py-1 text-xs"
                      >
                        <span>{opt.name}</span>
                        <span className="font-medium">
                          {currency.format(
                            Number(group.salePrice ?? product.salePrice) +
                            Number(opt.priceSurcharge),
                          )}
                        </span>
                      </div>
                    ))}
                  </div>
                ))}
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
}