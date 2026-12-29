"use client";

import {
  useEffect,
  useMemo,
  useState,
  useSyncExternalStore,
  useTransition,
  type FormEvent,
} from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { ListPagination } from "@/components/data-table/list-pagination";
import { CurrencyInput } from "@/components/ui/currency-input";
import { Input } from "@/components/ui/input";
import { useDebouncedValue } from "@/hooks/use-debounced-value";
import {
  centsToDecimalString,
  decimalStringToCents,
} from "@/lib/currency";
import { printRegisteredSale } from "@/lib/print-sale";
import { getSaleCode } from "@/lib/sale-code";
import { matchesSearch } from "@/lib/search-text";
import { fetchAddressByCep, formatCep } from "@/lib/via-cep";
import { signOut } from "@/lib/auth-client";
import {
  getSelectedCashRegisterId,
  getSelectedCashRegisterServerSnapshot,
  setSelectedCashRegisterId,
  subscribeSelectedCashRegister,
} from "@/lib/cash-register-selection";
import { pushPosToast } from "./pos-toast";
import { useWhatsappOrderAlert } from "./use-whatsapp-order-alert";
import {
  finalizeSale,
  openCashRegister,
  closeCashRegister,
  registerCashSupply,
  registerCashWithdrawal,
  saveDeliveryDraft,
  deleteDeliveryDraft,
  searchPosProductsAction,
} from "./actions";
import CompositionSetupModal from "./CompositionSetupModal";
import DeliverySetupModal from "./DeliverySetupModal";
import OpeningConfirmationModal from "./OpeningConfirmationModal";
import PaymentModal from "./PaymentModal";
import ReceiveDebtModal from "./ReceiveDebtModal";
import SignOutButton from "../sign-out-button";
import {
  DeliveriesTab,
  type DeliveryDraftItem,
  type DeliveryOrder,
} from "./components/deliveries/DeliveriesTab";
import { CustomerFormModal } from "@/app/dashboard/(app)/clients/customer-form-modal";
import InfoPopover from "./components/pdv/info-popover";

type CompositionOption = {
  id: string;
  stockItemId: string;
  name: string;
  unit: string;
  quantity: string;
  available: string;
  priceSurcharge: string;
};

type ComboChoiceAlternative = {
  id: string;
  name: string;
  priceAdjustment: string;
  required: boolean;
  minQuantity: number;
  maxQuantity: number;
  options: CompositionOption[];
};

type CompositionGroup = {
  id: string;
  name: string;
  kind: "NORMAL" | "BASE" | "PRICE_VARIANT" | "ADD_ON";
  pricingKey?: string;
  required: boolean;
  minQuantity: number;
  maxQuantity?: number;
  salePrice?: string;
  purchaseCost?: string;
  alternatives?: ComboChoiceAlternative[];
  options?: CompositionOption[];
};

type Product = {
  id: string;
  code: string;
  name: string;
  imageUrl: string | null;
  type: "STANDARD" | "SUPPLY" | "FRACTIONAL" | "COMBO";
  salePrice: string;
  unit: string;
  stock: string;
  canOpenFromPackaging: boolean;
  fractionalVariations: {
    selectedOptionIds: string[];
    salePrice: string;
    purchaseCost: string;
  }[];
  composition: {
    groups: CompositionGroup[];
  } | null;
};

function getComboGroupUnits(
  selections: CartItem["selections"],
  groupId: string,
  alternativeId?: string,
) {
  return selections
    .filter(
      (selection) =>
        selection.groupId === groupId &&
        (!alternativeId || selection.alternativeId === alternativeId),
    )
    .reduce((sum, selection) => sum + (selection.quantity ?? 1), 0);
}

function getEffectiveUnitPrice(
  product: Product,
  selections: CartItem["selections"],
  selectedAlternatives: Record<string, string> = {},
) {
  return (
    Number(product.salePrice) +
    (product.composition?.groups ?? []).reduce((total, group) => {
      const selectedAlternativeId =
        selectedAlternatives[group.id] ??
        selections.find((selection) => selection.groupId === group.id)
          ?.alternativeId;
      const alternative = group.alternatives?.find(
        (item) => item.id === selectedAlternativeId,
      );
      if (!alternative) return total;

      const selectedOptions = selections.filter(
        (selection) =>
          selection.groupId === group.id &&
          selection.alternativeId === alternative.id,
      );
      const surcharge = selectedOptions.reduce((sum, selection) => {
        const option = alternative.options.find(
          (item) => item.id === selection.optionId,
        );
        return (
          sum +
          Number(option?.priceSurcharge ?? 0) * (selection.quantity ?? 1)
        );
      }, 0);

      return total + Number(alternative.priceAdjustment) + surcharge;
    }, 0)
  );
}

function ComboChoiceField({
  id,
  groupId,
  alternativeId,
  groupName,
  alternative,
  required,
  selections,
  disabled,
  onChange,
}: {
  id: string;
  groupId: string;
  alternativeId?: string;
  groupName: string;
  alternative: ComboChoiceAlternative;
  required: boolean;
  selections: CartItem["selections"];
  disabled: boolean;
  onChange: (optionId: string, quantity: number) => void;
}) {
  const max = alternative.maxQuantity;
  const units = getComboGroupUnits(selections, groupId, alternativeId);
  const remaining = max - units;
  const chosen = selections.filter(
    (selection) =>
      selection.groupId === groupId &&
      selection.alternativeId === alternativeId,
  );
  const optionsToAdd = alternative.options.filter(
    (option) =>
      Number(option.available) > 0 &&
      !chosen.some((selection) => selection.optionId === option.id),
  );

  if (max === 1) {
    return (
      <div>
        <label
          htmlFor={id}
          className="mb-1 block text-sm font-medium text-gray-700"
        >
          {groupName}
          {required ? " *" : " (opcional)"}
        </label>

        <select
          id={id}
          value={chosen[0]?.optionId ?? ""}
          disabled={disabled}
          onChange={(event) => {
            chosen.forEach((selection) => onChange(selection.optionId, 0));

            if (event.target.value) {
              onChange(event.target.value, 1);
            }
          }}
          className="w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm outline-none focus:border-blue-500"
        >
          <option value="">
            {required ? "Selecione uma opção..." : "Não adicionar"}
          </option>

          {alternative.options
            .filter(
              (option) =>
                Number(option.available) > 0 ||
                chosen.some((selection) => selection.optionId === option.id),
            )
            .map((option) => (
              <option key={option.id} value={option.id}>
                {option.name} — +
                {currency.format(Number(option.priceSurcharge))} —{" "}
                {option.available} em estoque
              </option>
            ))}
        </select>
      </div>
    );
  }

  return (
    <div className="rounded-lg border border-gray-200 p-3">
      <div className="mb-2 flex items-center justify-between text-sm font-medium text-gray-700">
        <span>
          {groupName}
          {required ? " *" : " (opcional)"}
        </span>
        <span className={units === max ? "text-emerald-700" : "text-amber-700"}>
          {units} de {max}
        </span>
      </div>

      <div className="space-y-2">
        {chosen.map((selection) => {
          const option = alternative.options.find(
            (item) => item.id === selection.optionId,
          );

          if (!option) return null;

          const rowMax = Math.min(
            (selection.quantity ?? 1) + remaining,
            Number(option.available),
          );

          return (
            <div key={option.id} className="flex items-center gap-2">
              <span className="flex-1 text-sm">
                {option.name} — +
                {currency.format(Number(option.priceSurcharge))}
              </span>
              <input
                type="number"
                min={1}
                max={rowMax}
                value={selection.quantity ?? 1}
                disabled={disabled}
                onChange={(event) => {
                  const next = Math.floor(Number(event.target.value));

                  if (!Number.isFinite(next)) return;

                  onChange(option.id, Math.min(Math.max(next, 1), rowMax));
                }}
                className="w-20 rounded border border-gray-300 px-2 py-1 text-sm"
              />
              <button
                type="button"
                disabled={disabled}
                onClick={() => onChange(option.id, 0)}
                className="text-sm text-red-600 hover:underline"
              >
                Remover
              </button>
            </div>
          );
        })}
      </div>

      {remaining > 0 && optionsToAdd.length > 0 && (
        <select
          id={id}
          value=""
          disabled={disabled}
          onChange={(event) => {
            if (event.target.value) {
              onChange(event.target.value, 1);
            }
          }}
          className="mt-2 w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm outline-none focus:border-blue-500"
        >
          <option value="">Adicionar produto...</option>
          {optionsToAdd.map((option) => (
            <option key={option.id} value={option.id}>
              {option.name} — +
              {currency.format(Number(option.priceSurcharge))} —{" "}
              {option.available} em estoque
            </option>
          ))}
        </select>
      )}

      {remaining > 0 && (
        <p className="mt-2 text-xs text-gray-500">
          Faltam {remaining} unidade(s) para completar este grupo.
        </p>
      )}
    </div>
  );
}

function hasCompositionChoices(product: Product) {
  return (
    product.type === "FRACTIONAL" ||
    (product.type === "COMBO" &&
      Boolean(product.composition) &&
      (product.composition?.groups.length ?? 0) > 0)
  );
}

type CartItem = {
  id: string;
  product: Product;
  quantity: number;
  selectedAlternatives: Record<string, string>;
  selections: {
    groupId: string;
    alternativeId?: string;
    optionId: string;
    quantity?: number;
  }[];
};

function isCompositionIncomplete(item: CartItem) {
  if (!hasCompositionChoices(item.product)) return false;

  if (!item.product.composition) return true;

  const groups = item.product.composition.groups;

  if (item.product.type === "COMBO") {
    return groups.some((group) => {
      const alternatives = group.alternatives ?? [];
      const selected = alternatives.filter(
        (alternative) =>
          getComboGroupUnits(item.selections, group.id, alternative.id) > 0,
      );

      if (group.kind === "PRICE_VARIANT" && selected.length !== 1) {
        return true;
      }

      return alternatives.some((alternative) => {
        const units = getComboGroupUnits(
          item.selections,
          group.id,
          alternative.id,
        );
        const minimum =
          group.kind === "PRICE_VARIANT"
            ? units > 0
              ? Math.max(1, alternative.minQuantity)
              : 0
            : alternative.minQuantity;

        return units > alternative.maxQuantity || units < minimum;
      });
    });
  }

  return groups.some((group) => {
    const units = getComboGroupUnits(item.selections, group.id);
    const max = group.maxQuantity ?? 1;
    const selectedAlternativeIds = new Set(
      item.selections
        .filter((selection) => selection.groupId === group.id)
        .map((selection) => selection.alternativeId)
        .filter((alternativeId): alternativeId is string =>
          Boolean(alternativeId),
        ),
    );

    return (
      units > max ||
      units < group.minQuantity ||
      selectedAlternativeIds.size > 1
    );
  });
}

function normalizePresetText(value: string) {
  return value
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
}

function isRedBullTradicionalName(name: string) {
  const n = normalizePresetText(name);
  return n.includes("red bull") && n.includes("tradicional");
}

// O gelo está cadastrado como "Gelo Coko"; aceita as duas grafias. Exige "gelo"
// no nome para não escolher garrafas/energéticos "Coco e Açaí".
function isGeloDeCocoName(name: string) {
  const n = normalizePresetText(name);
  return n.includes("gelo") && /co[ck]o/.test(n);
}

function buildRedBullTradicionalPreset(product: Product): {
  selectedAlternatives: Record<string, string>;
  selections: CartItem["selections"];
  summary: string;
} | null {
  const groups = product.composition?.groups ?? [];
  if (groups.length === 0) return null;

  const hasRedBullTradicional = groups.some((group) =>
    (group.alternatives ?? []).some((alt) =>
      alt.options.some(
        (opt) =>
          isRedBullTradicionalName(opt.name) && Number(opt.available) > 0,
      ),
    ),
  );

  if (!hasRedBullTradicional) return null;

  const selectedAlternatives: Record<string, string> = {};
  const selections: CartItem["selections"] = [];
  const summaryParts: string[] = [];

  for (const group of groups) {
    const alternatives = group.alternatives ?? [];
    if (alternatives.length === 0) continue;

    // 1. Tenta encontrar alternativa com Red Bull Tradicional neste grupo
    let rbAlt: (typeof alternatives)[number] | undefined;
    let rbOpt: (typeof alternatives)[number]["options"][number] | undefined;

    for (const alt of alternatives) {
      const found = alt.options.find(
        (opt) =>
          isRedBullTradicionalName(opt.name) && Number(opt.available) > 0,
      );
      if (found) {
        rbAlt = alt;
        rbOpt = found;
        break;
      }
    }

    if (rbAlt && rbOpt) {
      const qty = Math.max(
        1,
        rbAlt.minQuantity || group.minQuantity || 1,
      );
      selectedAlternatives[group.id] = rbAlt.id;
      selections.push({
        groupId: group.id,
        alternativeId: rbAlt.id,
        optionId: rbOpt.id,
        quantity: qty,
      });
      summaryParts.push(qty > 1 ? `${qty}× ${rbOpt.name}` : rbOpt.name);
      continue;
    }

    // 2. Para outros grupos obrigatórios (ex.: Garrafa ou Gelo obrigatório), escolhe a 1ª opção disponível
    const isExclusive =
      product.type === "FRACTIONAL" || group.kind === "PRICE_VARIANT";

    if (isExclusive) {
      if (!group.required && group.kind !== "PRICE_VARIANT") continue;
      for (const alt of alternatives) {
        const qty = Math.max(1, alt.minQuantity || group.minQuantity || 1);
        const opt =
          alt.options.find(
            (o) =>
              Number(o.available) >= qty &&
              isGeloDeCocoName(o.name),
          ) ??
          alt.options.find((o) => Number(o.available) >= qty) ??
          alt.options.find((o) => Number(o.available) > 0);
        if (opt) {
          selectedAlternatives[group.id] = alt.id;
          selections.push({
            groupId: group.id,
            alternativeId: alt.id,
            optionId: opt.id,
            quantity: qty,
          });
          summaryParts.push(qty > 1 ? `${qty}× ${opt.name}` : opt.name);
          break;
        }
      }
    } else {
      for (const alt of alternatives) {
        if (!alt.required && alt.minQuantity <= 0) continue;
        const qty = Math.max(1, alt.minQuantity);
        const opt =
          alt.options.find(
            (o) =>
              Number(o.available) >= qty &&
              isGeloDeCocoName(o.name),
          ) ??
          alt.options.find((o) => Number(o.available) >= qty) ??
          alt.options.find((o) => Number(o.available) > 0);
        if (opt) {
          selections.push({
            groupId: group.id,
            alternativeId: alt.id,
            optionId: opt.id,
            quantity: qty,
          });
          summaryParts.push(qty > 1 ? `${qty}× ${opt.name}` : opt.name);
        }
      }
    }
  }

  if (selections.length === 0) return null;

  return {
    selectedAlternatives,
    selections,
    summary: summaryParts.join(" + "),
  };
}

function getCompositionSummary(item: CartItem) {
  const groups = item.product.composition?.groups ?? [];

  return item.selections
    .map((selection) => {
      const option = groups
        .find((group) => group.id === selection.groupId)
        ?.alternatives?.find(
          (alternative) => alternative.id === selection.alternativeId,
        )
        ?.options.find((candidate) => candidate.id === selection.optionId);

      if (!option) return null;

      const quantity = selection.quantity ?? 1;
      return quantity > 1 ? `${quantity}x ${option.name}` : option.name;
    })
    .filter((name): name is string => Boolean(name))
    .join(" · ");
}

type BottleOpening = {
  kind: "BOTTLE";
  productId: string;
  stockItemId: string;
  stockItemName: string;
  stockPackagingId: string;
  packagingName: string;
  quantity: number;
  volume: string;
};

type CommercialPackagingOpening = {
  kind: "COMMERCIAL";
  productId: string;
  childProductId: string;
  productName: string;
  parentProductName: string;
  quantity: number;
  generatedQuantity: string;
  childProductName: string;
  sources: {
    productId: string;
    name: string;
    quantity: number;
    generatedQuantity: string;
  }[];
};

type Opening = BottleOpening | CommercialPackagingOpening;

type SaleRequestItem = {
  productId: string;
  quantity: number;
  selections: {
    groupId: string;
    alternativeId?: string;
    optionId: string;
    quantity?: number;
  }[];
};

type PaymentMethodValue =
  | "CASH"
  | "PIX"
  | "PIX_DIRECT"
  | "CREDIT_CARD"
  | "DEBIT_CARD"
  | "DISCOUNT";

type SalePaymentRequest = {
  paymentMethod: PaymentMethodValue;
  amount: string;
};

type DeliveryPaymentRequest = {
  type: "PREPAID" | "TO_COLLECT";
  method: PaymentMethodValue;
  amount: string;
};

type CashRegister = {
  id: string;
  name: string;
  openingAmount: string;
  openedAt: string;
  openedByName: string;
};

const subscribeNoop = () => () => { };

const cashRegisterOpenedAtFormatter = new Intl.DateTimeFormat("pt-BR", {
  day: "2-digit",
  month: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
});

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

type Customer = {
  id: string;
  name: string;
  phone: string;
  addresses: CustomerAddress[];
};

type Motoboy = {
  id: string;
  name: string;
  phone: string;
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

const emptyDeliveryAddress: DeliveryAddress = {
  zipCode: "",
  street: "",
  number: "",
  complement: "",
  neighborhood: "",
  city: "",
  state: "",
  reference: "",
  deliveryFee: "0",
};

function getTypeLabel(type: Product["type"]) {
  switch (type) {
    case "FRACTIONAL":
      return "Dose";
    case "COMBO":
      return "Combo";
    case "SUPPLY":
      return "Insumo";
    default:
      return "Produto";
  }
}

export default function PosClient({
  products: initialProducts,
  productsMeta: initialProductsMeta,
  customers,
  motoboys,
  openCashRegisters,
  canManageCashRegister,
  showBackToDashboard,
  deliveries,
  deliveryDrafts,
}: {
  products: Product[];
  productsMeta: {
    total: number;
    page: number;
    pageSize: number;
    pageCount: number;
  };
  customers: Customer[];
  motoboys: Motoboy[];
  openCashRegisters: CashRegister[];
  canManageCashRegister: boolean;
  showBackToDashboard: boolean;
  deliveries: DeliveryOrder[];
  deliveryDrafts: DeliveryDraftItem[];
}) {

  const router = useRouter();

  // A escolha do caixa fica salva no navegador de cada PC.
  const hydrated = useSyncExternalStore(
    subscribeNoop,
    () => true,
    () => false,
  );
  const selectedCashRegisterId = useSyncExternalStore(
    subscribeSelectedCashRegister,
    getSelectedCashRegisterId,
    getSelectedCashRegisterServerSnapshot,
  );
  const cashRegister =
    openCashRegisters.find(
      (register) => register.id === selectedCashRegisterId,
    ) ?? null;
  const cashRegisterId = cashRegister?.id ?? "";

  const [search, setSearch] = useState("");
  const [productsPage, setProductsPage] = useState(1);
  const [productsPageSize, setProductsPageSizeState] = useState(
    initialProductsMeta.pageSize || 20,
  );
  const debouncedSearch = useDebouncedValue(search, 250);
  const [cart, setCart] = useState<CartItem[]>([]);
  const [accountAmount, setAccountAmount] = useState("0.00");

  function showToast(
    text: string,
    tone: "success" | "error" = "success",
  ) {
    pushPosToast(text, tone);
  }
  const [payments, setPayments] = useState<SalePaymentRequest[]>([
    {
      paymentMethod: "CASH",
      amount: "0.00",
    },
  ]);

  const [isPending, startTransition] = useTransition();
  const [pendingOpenings, setPendingOpenings] = useState<Opening[]>([]);
  const [pendingSaleItems, setPendingSaleItems] = useState<SaleRequestItem[] | null>(null);
  const [pendingSalePayments, setPendingSalePayments] = useState<SalePaymentRequest[] | null>(null);
  const [pendingSaleCustomerId, setPendingSaleCustomerId] = useState<string | null>(null);
  const [pendingSaleAccountAmount, setPendingSaleAccountAmount] =
    useState<string | null>(null);
  const isSaleAwaitingConfirmation = pendingSaleItems !== null;

  const [pendingSaleIsDelivery, setPendingSaleIsDelivery] = useState(false);
  const [pendingSaleDeliveryAddress, setPendingSaleDeliveryAddress] =
    useState<DeliveryAddress | null>(null);


  const [openingName, setOpeningName] = useState("");
  const [openingAmount, setOpeningAmount] = useState("0.00");
  const [openingError, setOpeningError] = useState("");
  const [isOpeningPending, startOpeningTransition] = useTransition();
  const [showCloseModal, setShowCloseModal] = useState(false);
  const [countedAmounts, setCountedAmounts] = useState({
    cash: "",
    pix: "",
    creditCard: "",
    debitCard: "",
  });
  const [closingError, setClosingError] = useState("");
  const [isClosingPending, startClosingTransition] = useTransition();

  const [activeView, setActiveView] = useState<"SALES" | "DELIVERIES">("SALES");
  const [showPaymentModal, setShowPaymentModal] = useState(false);
  const [showDeliverySetupModal, setShowDeliverySetupModal] = useState(false);
  const [compositionItemId, setCompositionItemId] = useState<string | null>(
    null,
  );
  const [showReceiveDebtModal, setShowReceiveDebtModal] = useState(false);
  const [showNewCustomerModal, setShowNewCustomerModal] = useState(false);
  const [editingDraftId, setEditingDraftId] = useState<string | null>(null);
  useWhatsappOrderAlert(editingDraftId);
  const [savingDraft, setSavingDraft] = useState(false);
  const [showManageCashModal, setShowManageCashModal] = useState(false);
  const [manageCashNotice, setManageCashNotice] = useState("");
  const [isDelivery, setIsDelivery] = useState(false);
  const [temporaryAddress, setTemporaryAddress] =
    useState<DeliveryAddress | null>(null);

  const [showTemporaryAddressModal, setShowTemporaryAddressModal] =
    useState(false);

  const [temporaryAddressDraft, setTemporaryAddressDraft] =
    useState<DeliveryAddress>(emptyDeliveryAddress);

  const [closeSummary, setCloseSummary] = useState<{
    expectedAmount: string;
    countedAmount: string;
    difference: string;
    countedByMethod: {
      cash: string;
      pix: string;
      creditCard: string;
      debitCard: string;
    };
    expectedByMethod: {
      cash: string;
      pix: string;
      creditCard: string;
      debitCard: string;
    };
    differenceByMethod: {
      cash: string;
      pix: string;
      creditCard: string;
      debitCard: string;
    };
    paymentTotals: {
      cash: string;
      pix: string;
      creditCard: string;
      debitCard: string;
      total: string;
    };
    debtPaymentTotals: {
      cash: string;
      pix: string;
      creditCard: string;
      debitCard: string;
      total: string;
    };
  } | null>(null);

  const [showCashMovementModal, setShowCashMovementModal] = useState(false);
  const [cashMovementType, setCashMovementType] = useState<"SUPPLY" | "WITHDRAWAL">("SUPPLY");
  const [cashMovementAmount, setCashMovementAmount] = useState("");
  const [cashMovementDescription, setCashMovementDescription] = useState("");
  const [cashMovementError, setCashMovementError] = useState("");
  const [selectedCustomerId, setSelectedCustomerId] = useState("");
  const [selectedAddressId, setSelectedAddressId] = useState("");
  const [customerSearch, setCustomerSearch] = useState("");
  const [showCustomerOptions, setShowCustomerOptions] = useState(false);
  const [showCustomerSection, setShowCustomerSection] = useState(false);
  const [isCashMovementPending, startCashMovementTransition] = useTransition();

  const [deliveryPayments, setDeliveryPayments] = useState<
    DeliveryPaymentRequest[]
  >([]);

  const [
    pendingSaleDeliveryPayments,
    setPendingSaleDeliveryPayments,
  ] = useState<DeliveryPaymentRequest[] | null>(null);

  function setProductsPageSize(next: number) {
    setProductsPageSizeState(next);
    setProductsPage(1);
  }

  const productsQuery = useQuery({
    queryKey: ["pos-products", debouncedSearch, productsPage, productsPageSize],
    queryFn: () =>
      searchPosProductsAction({
        search: debouncedSearch,
        page: productsPage,
        pageSize: productsPageSize,
        sortBy: "name",
        sortDir: "asc",
      }),
    initialData:
      debouncedSearch === "" &&
        productsPage === 1 &&
        productsPageSize === initialProductsMeta.pageSize
        ? {
          items: initialProducts,
          total: initialProductsMeta.total,
          page: initialProductsMeta.page,
          pageSize: initialProductsMeta.pageSize,
          pageCount: initialProductsMeta.pageCount,
        }
        : undefined,
    placeholderData: keepPreviousData,
  });

  const availableProducts = productsQuery.data?.items ?? initialProducts;

  const availableCustomers = useMemo(() => {
    if (!customerSearch.trim()) return [];

    return customers.filter((customer) =>
      matchesSearch(customerSearch, customer.name, customer.phone),
    );
  }, [customers, customerSearch]);

  const selectedCustomer = customers.find(
    (customer) => customer.id === selectedCustomerId,
  );

  const selectedCustomerAddress =
    selectedCustomer?.addresses.find(
      (address) => address.id === selectedAddressId,
    ) ??
    selectedCustomer?.addresses.find((address) => address.isDefault) ??
    selectedCustomer?.addresses[0] ??
    null;

  const currentDeliveryAddress: DeliveryAddress | null =
    temporaryAddress ??
    (selectedCustomerAddress
      ? {
        zipCode: selectedCustomerAddress.zipCode,
        street: selectedCustomerAddress.street,
        number: selectedCustomerAddress.number,
        complement: selectedCustomerAddress.complement ?? "",
        neighborhood: selectedCustomerAddress.neighborhood,
        city: selectedCustomerAddress.city,
        state: selectedCustomerAddress.state,
        reference: selectedCustomerAddress.reference ?? "",
        deliveryFee: selectedCustomerAddress.deliveryFee,
      }
      : null);

  /** Pedido do WhatsApp cuja taxa ainda está zerada: o atendente é quem define. */
  function isDraftFeePending(draft: DeliveryDraftItem) {
    if (draft.origin !== "WHATSAPP_AI") return false;

    const temporary = draft.temporaryAddress as DeliveryAddress | null;
    if (temporary) return !(Number(temporary.deliveryFee) > 0);

    const addresses =
      customers.find((customer) => customer.id === draft.customerId)
        ?.addresses ?? [];
    const address =
      addresses.find((item) => item.id === draft.selectedAddressId) ??
      addresses.find((item) => item.isDefault) ??
      addresses[0];
    return !(Number(address?.deliveryFee ?? 0) > 0);
  }

  const isEditingWhatsappDraft = deliveryDrafts.some(
    (draft) => draft.id === editingDraftId && draft.origin === "WHATSAPP_AI",
  );
  const whatsappDraftCount = deliveryDrafts.filter(
    (draft) => draft.origin === "WHATSAPP_AI",
  ).length;

  const itemsTotal = cart.reduce(
    (sum, item) =>
      sum +
      getEffectiveUnitPrice(
        item.product,
        item.selections,
        item.selectedAlternatives,
      ) *
      item.quantity,
    0,
  );

  const deliveryFeeCents = isDelivery
    ? decimalStringToCents(currentDeliveryAddress?.deliveryFee ?? "0")
    : 0;

  const deliveryFeeAmount =
    deliveryFeeCents === null ? 0 : deliveryFeeCents / 100;

  const total =
    itemsTotal + (isDelivery && deliveryFeeCents !== null ? deliveryFeeAmount : 0);

  const totalCents = Math.round(total * 100);

  const paymentAmountsInCents = payments.map((payment) =>
    decimalStringToCents(payment.amount),
  );

  const accountAmountCents = decimalStringToCents(accountAmount);

  const paidTotalCents = paymentAmountsInCents.reduce<number>(
    (sum, amount) => sum + (amount ?? 0),
    0,
  );

  const distributedTotalCents =
    paidTotalCents + (accountAmountCents ?? 0);

  const cashReceivedCents = payments.reduce((sum, payment) => {
    if (payment.paymentMethod !== "CASH") return sum;

    return sum + (decimalStringToCents(payment.amount) ?? 0);
  }, 0);

  const changeAmountCents = Math.max(
    0,
    distributedTotalCents - totalCents,
  );

  const hasInvalidChange =
    changeAmountCents > cashReceivedCents;

  const remainingAmount =
    Math.max(0, totalCents - distributedTotalCents) / 100;

  const changeAmount = changeAmountCents / 100;

  const activePayments = payments.filter((payment) => {
    const cents = decimalStringToCents(payment.amount);
    return cents !== null && cents > 0;
  });

  const hasDuplicatePaymentMethods =
    new Set(activePayments.map((payment) => payment.paymentMethod)).size !==
    activePayments.length;

  const paidTotal = paidTotalCents / 100;

  const deliveryPaymentAmountsInCents = deliveryPayments.map((payment) =>
    decimalStringToCents(payment.amount),
  );


  const deliveryTotalCents = deliveryPaymentAmountsInCents.reduce<number>(
    (sum, amount) => sum + (amount ?? 0),
    0,
  );

  const hasInvalidDeliveryPayment = deliveryPayments.some(
    (payment, index) => {
      const amount = deliveryPaymentAmountsInCents[index];

      return (
        amount === null ||
        amount <= 0 ||
        !["PREPAID", "TO_COLLECT"].includes(payment.type) ||
        ![
          "CASH",
          "PIX",
          "PIX_DIRECT",
          "CREDIT_CARD",
          "DEBIT_CARD",
          "DISCOUNT",
        ].includes(payment.method)
      );
    },
  );

  const hasDuplicateDeliveryPayments =
    new Set(
      deliveryPayments.map(
        (payment) => `${payment.type}:${payment.method}`,
      ),
    ).size !== deliveryPayments.length;

  const deliveryNonCashCents = deliveryPayments.reduce(
    (sum, payment, index) => {
      const amount = deliveryPaymentAmountsInCents[index] ?? 0;

      return payment.type === "PREPAID" || payment.method !== "CASH"
        ? sum + amount
        : sum;
    },
    0,
  );

  const deliveryCashToCollectCents = deliveryPayments.reduce(
    (sum, payment, index) => {
      const amount = deliveryPaymentAmountsInCents[index] ?? 0;

      return payment.type === "TO_COLLECT" && payment.method === "CASH"
        ? sum + amount
        : sum;
    },
    0,
  );

  const deliveryDistributedCents =
    deliveryTotalCents + (accountAmountCents ?? 0);

  const deliveryChangeCents = Math.max(
    0,
    deliveryDistributedCents - totalCents,
  );

  const isDeliveryPaymentValid =
    deliveryPayments.length <= 6 &&
    (deliveryPayments.length > 0 || (accountAmountCents ?? 0) > 0) &&
    !hasInvalidDeliveryPayment &&
    !hasDuplicateDeliveryPayments &&
    deliveryFeeCents !== null &&
    deliveryFeeCents >= 0 &&
    accountAmountCents !== null &&
    accountAmountCents >= 0 &&
    deliveryDistributedCents >= totalCents &&
    deliveryNonCashCents <= totalCents &&
    deliveryChangeCents <= deliveryCashToCollectCents;


  const isPaymentValid = isDelivery
    ? Boolean(
      selectedCustomerId &&
      currentDeliveryAddress &&
      deliveryFeeCents !== null &&
      isDeliveryPaymentValid
    )
    : (
      paymentAmountsInCents.every(
        (amount) => amount !== null && amount >= 0,
      ) &&
      accountAmountCents !== null &&
      accountAmountCents >= 0 &&
      !hasDuplicatePaymentMethods &&
      distributedTotalCents >= totalCents &&
      !hasInvalidChange &&
      (accountAmountCents === 0 || Boolean(selectedCustomerId))
    );

  const hasIncompleteComposition = cart.some(isCompositionIncomplete);
  const hasDeliveryAddress = Boolean(currentDeliveryAddress);

  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (event.altKey || event.ctrlKey || event.metaKey) return;
      if (!["F2", "F3", "F4", "F5"].includes(event.key)) return;
      if (!cashRegister) return;

      // Inclui as janelas que não são controladas aqui (ex.: concluir entrega).
      const hasBlockingModal =
        document.querySelector('[role="dialog"][aria-modal="true"]') !== null ||
        Boolean(closeSummary) ||
        showCloseModal ||
        showCashMovementModal ||
        showReceiveDebtModal ||
        showNewCustomerModal ||
        showManageCashModal ||
        showPaymentModal ||
        showDeliverySetupModal ||
        Boolean(compositionItemId) ||
        isSaleAwaitingConfirmation;

      if (hasBlockingModal) {
        // Sem isso o F5 recarregaria a página e apagaria o que foi digitado.
        event.preventDefault();
        return;
      }

      if (event.key === "F3") {
        event.preventDefault();
        setActiveView("SALES");
        return;
      }

      if (event.key === "F4") {
        event.preventDefault();
        setActiveView("DELIVERIES");
        return;
      }

      if (event.key === "F5") {
        event.preventDefault();
        setActiveView("SALES");
        setShowCustomerSection(true);
        setShowNewCustomerModal(true);
        return;
      }

      if (event.key === "F2") {
        event.preventDefault();
        setActiveView("SALES");

        if (cart.length === 0) {
          showToast("Adicione ao menos um item antes de ir para o pagamento.", "error");
          return;
        }

        if (hasIncompleteComposition) {
          showToast(
            "Configure todas as opções obrigatórias das doses antes de ir para o pagamento.",
            "error",
          );
          return;
        }

        if (isDelivery && (!selectedCustomerId || !hasDeliveryAddress)) {
          showToast("Informe um endereço de entrega antes de pagar.", "error");
          return;
        }

        if (!isPending) {
          setShowPaymentModal(true);
        }
      }
    }

    window.addEventListener("keydown", handleKeyDown, true);
    return () => window.removeEventListener("keydown", handleKeyDown, true);
  }, [
    cashRegister,
    closeSummary,
    showCloseModal,
    showCashMovementModal,
    showReceiveDebtModal,
    showNewCustomerModal,
    showManageCashModal,
    showPaymentModal,
    showDeliverySetupModal,
    compositionItemId,
    isSaleAwaitingConfirmation,
    cart.length,
    hasIncompleteComposition,
    isDelivery,
    selectedCustomerId,
    hasDeliveryAddress,
    isPending,
  ]);

  function addProduct(product: Product) {
    if (Number(product.stock) <= 0 && !product.canOpenFromPackaging) {
      showToast(
        product.type === "FRACTIONAL"
          ? "Não será possível a venda: não há ml em aberto nem garrafas fechadas para converter."
          : "Este produto está sem estoque suficiente.",
        "error",
      );
      return;
    }

    setCart((current) => {
      if (hasCompositionChoices(product)) {
        return [
          ...current,
          {
            id: crypto.randomUUID(),
            product,
            quantity: 1,
            selectedAlternatives: {},
            selections: [],
          },
        ];
      }

      const existing = current.find(
        (item) => item.product.id === product.id,
      );

      if (existing) {
        return current.map((item) =>
          item.id === existing.id
            ? {
              ...item,
              quantity: product.canOpenFromPackaging
                ? item.quantity + 1
                : Math.min(
                  item.quantity + 1,
                  Number(product.stock),
                ),
            }
            : item,
        );
      }

      return [
        ...current,
        {
          id: crypto.randomUUID(),
          product,
          quantity: 1,
          selectedAlternatives: {},
          selections: [],
        },
      ];
    });
  }

  function changeQuantity(cartItemId: string, quantity: number) {
    const item = cart.find(
      (cartItem) => cartItem.id === cartItemId,
    );

    if (!item) return;

    const maxStock = Number(item.product.stock);
    const canExceedListedStock =
      item.product.canOpenFromPackaging &&
      !hasCompositionChoices(item.product);

    const safeQuantity = canExceedListedStock
      ? Math.max(0, quantity)
      : Math.min(maxStock > 0 ? maxStock : quantity, Math.max(0, quantity));

    setCart((current) =>
      safeQuantity === 0
        ? current.filter((cartItem) => cartItem.id !== cartItemId)
        : current.map((cartItem) =>
          cartItem.id === cartItemId
            ? { ...cartItem, quantity: safeQuantity }
            : cartItem,
        ),
    );
  }

  function removeProduct(cartItemId: string) {
    setCart((current) =>
      current.filter((item) => item.id !== cartItemId),
    );
  }

  function setComboChoiceQuantity(
    cartItemId: string,
    groupId: string,
    alternativeId: string | undefined,
    optionId: string,
    quantity: number,
  ) {
    setCart((current) =>
      current.map((item) => {
        if (item.id !== cartItemId) return item;

        const group = item.product.composition?.groups.find(
          (choiceGroup) => choiceGroup.id === groupId,
        );
        const selections = item.selections.filter((selection) => {
          const isOtherAlternative =
            (item.product.type === "FRACTIONAL" ||
              group?.kind === "PRICE_VARIANT") &&
            quantity > 0 &&
            selection.groupId === groupId &&
            selection.alternativeId !== alternativeId;

          return (
            !isOtherAlternative &&
            !(
              selection.groupId === groupId &&
              (alternativeId === undefined ||
                selection.alternativeId === alternativeId) &&
              selection.optionId === optionId
            )
          );
        });

        if (quantity > 0) {
          selections.push({
            groupId,
            ...(alternativeId ? { alternativeId } : {}),
            optionId,
            quantity,
          });
        }

        const selectedAlternatives = { ...item.selectedAlternatives };
        if (alternativeId && quantity > 0) {
          selectedAlternatives[groupId] = alternativeId;
        } else if (
          alternativeId &&
          !selections.some(
            (selection) =>
              selection.groupId === groupId &&
              selection.alternativeId === alternativeId,
          )
        ) {
          delete selectedAlternatives[groupId];
        }

        return {
          ...item,
          selections,
          selectedAlternatives,
        };
      }),
    );
  }

  function selectComboAlternative(
    cartItemId: string,
    groupId: string,
    alternativeId: string,
  ) {
    setCart((current) =>
      current.map((item) =>
        item.id === cartItemId
          ? {
            ...item,
            selectedAlternatives: {
              ...item.selectedAlternatives,
              [groupId]: alternativeId,
            },
            selections: item.selections.filter(
              (selection) => selection.groupId !== groupId,
            ),
          }
          : item,
      ),
    );
  }

  async function executeSale(
    saleItems: SaleRequestItem[],
    salePayments: SalePaymentRequest[],
    confirmOpenings = false,
    confirmedOpenings: Opening[] = [],
    customerId: string | null = selectedCustomerId || null,
    saleAccountAmount: string = accountAmount.trim().replace(",", "."),
    saleIsDelivery = false,
    saleDeliveryAddress: DeliveryAddress | null = null,
    saleDeliveryPayments: DeliveryPaymentRequest[] = [],
  ) {
    startTransition(async () => {
      try {
        const result = await finalizeSale(
          cashRegisterId,
          saleItems,
          salePayments,
          confirmOpenings,
          confirmedOpenings,
          customerId,
          saleAccountAmount,
          saleIsDelivery,
          saleDeliveryAddress,
          saleDeliveryPayments,
        );

        if (!result.success) {
          if (confirmOpenings) {
            setPendingOpenings([]);
            setPendingSaleItems(null);
            setPendingSalePayments(null);
            setPendingSaleCustomerId(null);
            setPendingSaleAccountAmount(null);
            setPendingSaleIsDelivery(false);
            setPendingSaleDeliveryAddress(null);
            setPendingSaleDeliveryPayments(null);
          }

          showToast(result.error, "error");

          if (result.error.includes("não está mais aberto")) {
            setShowPaymentModal(false);
            router.refresh();
          }
          return;
        }

        if ("confirmationRequired" in result) {
          setShowPaymentModal(false);
          setPendingOpenings(result.openings);
          setPendingSaleItems(saleItems);
          setPendingSalePayments(salePayments);
          setPendingSaleCustomerId(customerId);
          setPendingSaleAccountAmount(saleAccountAmount);
          setPendingSaleIsDelivery(saleIsDelivery);
          setPendingSaleDeliveryAddress(saleDeliveryAddress);
          setPendingSaleDeliveryPayments(saleDeliveryPayments);
          return;
        }

        showToast(
          `Venda #${getSaleCode(result.saleId)} registrada — ${currency.format(
            Number(result.total),
          )}`,
        );

        const customer = customers.find((item) => item.id === customerId);
        const accountValue = Number(saleAccountAmount) || 0;
        const saleTotal = Number(result.total);
        const paid = (
          saleIsDelivery ? saleDeliveryPayments : salePayments
        ).reduce((sum, payment) => sum + Number(payment.amount), 0);
        const cashReceived = (
          saleIsDelivery
            ? saleDeliveryPayments.filter(
              (payment) =>
                payment.type === "TO_COLLECT" && payment.method === "CASH",
            )
            : salePayments.filter((payment) => payment.paymentMethod === "CASH")
        ).reduce((sum, payment) => sum + Number(payment.amount), 0);

        try {
          await printRegisteredSale({
            saleId: result.saleId,
            customerName: customer?.name ?? "Consumidor",
            customerPhone: customer?.phone,
            items: cart.map((item) => ({
              name: [item.product.name, getCompositionSummary(item)]
                .filter(Boolean)
                .join(" · "),
              qty: item.quantity,
              unitPrice: getEffectiveUnitPrice(
                item.product,
                item.selections,
                item.selectedAlternatives,
              ),
            })),
            total: saleTotal,
            counterPayments: salePayments.map((payment) => ({
              method: payment.paymentMethod,
              amount: Number(payment.amount),
            })),
            deliveryPayments: saleDeliveryPayments.map((payment) => ({
              type: payment.type,
              method: payment.method,
              amount: Number(payment.amount),
            })),
            cashReceived,
            changeAmount: Math.max(0, paid + accountValue - saleTotal),
            accountAmount: accountValue,
            deliveryFee: Number(saleDeliveryAddress?.deliveryFee ?? 0),
            address: saleDeliveryAddress,
            isDelivery: saleIsDelivery,
          });
        } catch (error) {
          showToast(
            error instanceof Error
              ? `Venda registrada, mas a impressão falhou: ${error.message}`
              : "Venda registrada, mas a impressão falhou.",
            "error",
          );
        }

        setPendingOpenings([]);
        setPendingSaleItems(null);
        if (editingDraftId) {
          void deleteDeliveryDraft(editingDraftId);
          setEditingDraftId(null);
        }

        setCart([]);
        setPayments([
          {
            paymentMethod: "CASH",
            amount: "0.00",
          },
        ]);
        setPendingSalePayments(null);
        setPendingSaleCustomerId(null);
        setSelectedCustomerId("");
        setCustomerSearch("");
        setShowCustomerOptions(false);
        setShowCustomerSection(false);
        setSearch("");
        setProductsPage(1);
        setAccountAmount("0.00");
        setPendingSaleAccountAmount(null);
        setPendingSaleIsDelivery(false);
        setPendingSaleDeliveryAddress(null);
        setPendingSaleDeliveryPayments(null);
        setDeliveryPayments([]);
        setIsDelivery(false);
        setTemporaryAddress(null);
        setShowPaymentModal(false);
        setShowDeliverySetupModal(false);
      } catch {
        showToast("Não foi possível finalizar a venda. Tente novamente.", "error");
      }
    });
  }

  function handlePaymentChange(
    index: number,
    field: "paymentMethod" | "amount",
    value: string,
  ) {
    setPayments((current) =>
      current.map((payment, i) =>
        i === index
          ? {
            ...payment,
            [field]:
              field === "amount"
                ? value.replace(/[^\d.,]/g, "")
                : value,
          }
          : payment,
      ),
    );
  }

  function handleAddPayment() {
    if (payments.length >= 4) return;

    setPayments((current) => [
      ...current,
      {
        paymentMethod: "PIX",
        amount: "",
      },
    ]);
  }

  function handleRemovePayment(index: number) {
    setPayments((current) =>
      current.filter((_, i) => i !== index),
    );
  }

  function handleAddDeliveryPayment() {
    if (deliveryPayments.length >= 4) return;

    setDeliveryPayments((current) => [
      ...current,
      {
        type: "TO_COLLECT",
        method: "PIX",
        amount: "",
      },
    ]);
  }

  function handleDeliveryPaymentChange(
    index: number,
    field: "type" | "method" | "amount",
    value: string,
  ) {
    setDeliveryPayments((current) =>
      current.map((payment, i) =>
        i === index
          ? {
            ...payment,
            [field]:
              field === "amount"
                ? value.replace(/[^\d.,]/g, "")
                : value,
          }
          : payment,
      ),
    );
  }

  function handleRemoveDeliveryPayment(index: number) {
    setDeliveryPayments((current) =>
      current.filter((_, i) => i !== index),
    );
  }

  function handleFinalize() {
    if (cart.length === 0 || isPending) return;

    if (isDelivery && !currentDeliveryAddress) {
      showToast("Informe um endereço válido para a entrega.", "error");
      return;
    }

    if (isDelivery && deliveryFeeCents === null) {
      showToast("Informe uma taxa de entrega válida.", "error");
      return;
    }

    const saleItems = cart.map((item) => ({
      productId: item.product.id,
      quantity: item.quantity,
      selections: item.selections,
    }));

    const salePayments = isDelivery
      ? []
      : payments
        .filter((payment) => {
          const cents = decimalStringToCents(payment.amount);
          return cents !== null && cents > 0;
        })
        .map((payment) => ({
          ...payment,
          amount: payment.amount.trim().replace(",", "."),
        }));

    executeSale(
      saleItems,
      salePayments,
      false,
      [],
      selectedCustomerId || null,
      accountAmount.trim().replace(",", "."),
      isDelivery,
      isDelivery ? currentDeliveryAddress : null,
      isDelivery
        ? deliveryPayments.map((payment) => ({
          ...payment,
          amount: payment.amount.trim().replace(",", "."),
        }))
        : [],
    );
  }

  function handleCloseCashRegister() {
    setClosingError("");

    startClosingTransition(async () => {
      const result = await closeCashRegister(cashRegisterId, countedAmounts);

      if (!result.success) {
        setClosingError(result.error);
        return;
      }

      setCloseSummary({
        expectedAmount: result.expectedAmount,
        countedAmount: result.countedAmount,
        difference: result.difference,
        countedByMethod: result.countedByMethod,
        expectedByMethod: result.expectedByMethod,
        differenceByMethod: result.differenceByMethod,
        paymentTotals: result.paymentTotals,
        debtPaymentTotals: result.debtPaymentTotals,
      });

      setShowCloseModal(false);
    });
  }

  function updateCountedAmount(
    field: keyof typeof countedAmounts,
    value: string,
  ) {
    setCountedAmounts((current) => ({
      ...current,
      [field]: value,
    }));
  }

  const hasAllCountedAmounts = Object.values(countedAmounts).every((value) =>
    value.trim(),
  );

  function handleConfirmOpenings() {
    if (!pendingSaleItems || isPending) return;

    if (!pendingSalePayments) return;

    executeSale(
      pendingSaleItems,
      pendingSalePayments,
      true,
      pendingOpenings,
      pendingSaleCustomerId,
      pendingSaleAccountAmount ?? "0.00",
      pendingSaleIsDelivery,
      pendingSaleDeliveryAddress,
      pendingSaleDeliveryPayments ?? [],
    );
  }

  function handleSelectCommercialOpeningSource(
    openingIndex: number,
    productId: string,
  ) {
    setPendingOpenings((current) =>
      current.map((opening, index) => {
        if (index !== openingIndex || opening.kind !== "COMMERCIAL") {
          return opening;
        }

        const source = opening.sources.find(
          (candidate) => candidate.productId === productId,
        );
        if (!source) return opening;

        return {
          ...opening,
          productId: source.productId,
          parentProductName: source.name,
          quantity: source.quantity,
          generatedQuantity: source.generatedQuantity,
        };
      }),
    );
  }

  function handleCancelOpenings() {
    setPendingOpenings([]);
    setPendingSaleItems(null);
    setPendingSalePayments(null);
    setPendingSaleCustomerId(null);
    setSelectedCustomerId("");
    setPendingSaleAccountAmount(null);
    setPendingSaleIsDelivery(false);
    setPendingSaleDeliveryAddress(null);
    setPendingSaleDeliveryPayments(null);
    showToast("Abertura de estoque cancelada. A venda não foi realizada.", "error");
  }

  function handleOpenCashMovement(type: "SUPPLY" | "WITHDRAWAL") {
    setCashMovementType(type);
    setCashMovementAmount("");
    setCashMovementDescription("");
    setCashMovementError("");
    setShowCashMovementModal(true);
  }

  function handleCashMovement() {
    setCashMovementError("");

    startCashMovementTransition(async () => {
      try {
        const result =
          cashMovementType === "SUPPLY"
            ? await registerCashSupply(
              cashRegisterId,
              cashMovementAmount,
              cashMovementDescription,
            )
            : await registerCashWithdrawal(
              cashRegisterId,
              cashMovementAmount,
              cashMovementDescription,
            );

        if (!result.success) {
          setCashMovementError(result.error);
          return;
        }

        setShowCashMovementModal(false);
        setCashMovementAmount("");
        setCashMovementDescription("");

        showToast(
          `${cashMovementType === "SUPPLY" ? "Suprimento" : "Sangria"} registrado! Saldo: ${currency.format(Number(result.balance))}`,
        );

        router.refresh();
      } catch {
        setCashMovementError(
          "Não foi possível registrar a movimentação. Tente novamente.",
        );
      }
    });
  }

  function handleSaveTemporaryAddress(
    event: FormEvent<HTMLFormElement>,
  ) {
    event.preventDefault();

    const feeCents = decimalStringToCents(temporaryAddressDraft.deliveryFee);

    if (feeCents === null || feeCents < 0) {
      showToast(
        "Informe uma taxa de entrega válida no endereço temporário.",
        "error",
      );
      return;
    }

    setTemporaryAddress({
      ...temporaryAddressDraft,
      deliveryFee: temporaryAddressDraft.deliveryFee.trim().replace(",", "."),
    });
    setShowTemporaryAddressModal(false);
  }

  return (
    <main className="min-h-screen bg-slate-100">
      {hydrated && !cashRegister && !closeSummary && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="cash-register-title"
            className="max-h-[90vh] w-full max-w-md overflow-y-auto rounded-xl bg-white p-6 shadow-xl"
          >
            <h2
              id="cash-register-title"
              className="text-xl font-bold text-gray-900"
            >
              Escolha o caixa
            </h2>

            <p className="mt-2 text-sm text-gray-600">
              {openCashRegisters.length > 0
                ? "Selecione o caixa em que você vai trabalhar neste computador."
                : canManageCashRegister
                  ? "Nenhum caixa aberto. Abra um caixa para iniciar as vendas."
                  : "Nenhum caixa aberto. Peça para um funcionário autorizado abrir um caixa."}
            </p>

            {openCashRegisters.length > 0 ? (
              <ul className="mt-4 space-y-2">
                {openCashRegisters.map((register) => (
                  <li key={register.id}>
                    <button
                      type="button"
                      onClick={() => setSelectedCashRegisterId(register.id)}
                      className="flex w-full items-center justify-between gap-3 rounded-lg border border-slate-200 px-4 py-3 text-left transition hover:border-blue-400 hover:bg-blue-50"
                    >
                      <span className="min-w-0">
                        <span className="block font-semibold text-slate-900">
                          {register.name}
                        </span>
                        <span className="block text-xs text-slate-500">
                          Aberto por {register.openedByName} em{" "}
                          {cashRegisterOpenedAtFormatter.format(
                            new Date(register.openedAt),
                          )}
                        </span>
                      </span>
                      <span className="shrink-0 text-sm font-semibold text-blue-600">
                        Trabalhar neste
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            ) : null}

            {canManageCashRegister ? (
              <form
                className="mt-6 space-y-4 border-t border-slate-100 pt-5"
                onSubmit={(event) => {
                  event.preventDefault();
                  setOpeningError("");

                  startOpeningTransition(async () => {
                    const result = await openCashRegister(
                      openingName,
                      openingAmount,
                    );

                    if (!result.success) {
                      setOpeningError(result.error);
                      return;
                    }

                    setOpeningName("");
                    setOpeningAmount("0.00");
                    setSelectedCashRegisterId(result.cashRegisterId);
                    router.refresh();
                  });
                }}
              >
                <h3 className="font-semibold text-slate-900">
                  Abrir novo caixa
                </h3>

                <div>
                  <label
                    htmlFor="openingName"
                    className="mb-2 block text-sm font-medium text-gray-700"
                  >
                    Nome do caixa
                  </label>
                  <Input
                    id="openingName"
                    value={openingName}
                    onChange={(event) => setOpeningName(event.target.value)}
                    placeholder="Ex.: Caixa 1, Balcão"
                    maxLength={40}
                    disabled={isOpeningPending}
                    className="h-12"
                  />
                </div>

                <div>
                  <label
                    htmlFor="openingAmount"
                    className="mb-2 block text-sm font-medium text-gray-700"
                  >
                    Dinheiro inicial na gaveta (R$)
                  </label>

                  <CurrencyInput
                    id="openingAmount"
                    value={decimalStringToCents(openingAmount)}
                    onValueChange={(cents) =>
                      setOpeningAmount(centsToDecimalString(cents) || "0.00")
                    }
                    allowZero
                    disabled={isOpeningPending}
                    className="w-full rounded-lg border border-gray-300 px-4 py-3 text-lg outline-none focus:border-blue-500"
                  />
                </div>

                {openingError && (
                  <p role="alert" className="text-sm text-red-600">
                    {openingError}
                  </p>
                )}

                <button
                  type="submit"
                  disabled={isOpeningPending || !openingName.trim()}
                  className="w-full rounded-lg bg-blue-600 px-4 py-3 font-semibold text-white transition hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {isOpeningPending ? "Abrindo caixa..." : "Abrir caixa"}
                </button>
              </form>
            ) : (
              <button
                type="button"
                onClick={() => router.refresh()}
                className="mt-6 w-full rounded-lg bg-blue-600 px-4 py-3 font-semibold text-white transition hover:bg-blue-700"
              >
                Atualizar lista de caixas
              </button>
            )}

            {showBackToDashboard ? (
              <Link
                href="/dashboard"
                className="mt-4 flex w-full items-center justify-center rounded-lg border border-slate-200 px-4 py-3 text-sm font-semibold text-slate-700 transition hover:bg-slate-50"
              >
                ← Voltar ao painel
              </Link>
            ) : (
              <button
                type="button"
                onClick={async () => {
                  await signOut();
                  router.replace("/");
                  router.refresh();
                }}
                className="mt-4 w-full rounded-lg bg-slate-900 px-4 py-3 text-sm font-semibold text-white transition hover:bg-slate-800"
              >
                Sair
              </button>
            )}
          </div>
        </div>
      )}

      {showCashMovementModal && canManageCashRegister && cashRegister && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          onClick={() => setShowCashMovementModal(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="cash-movement-title"
            className="w-full max-w-md rounded-xl bg-white p-6 shadow-xl"
            onClick={(event) => event.stopPropagation()}
          >
            <h2
              id="cash-movement-title"
              className="text-xl font-bold text-gray-900"
            >
              {cashMovementType === "SUPPLY"
                ? "Adicionar dinheiro ao caixa"
                : "Retirar dinheiro do caixa"}
            </h2>

            <p className="mt-2 text-sm text-gray-600">
              {cashMovementType === "SUPPLY"
                ? "Informe o valor que será colocado no caixa."
                : "Informe o valor que será retirado do caixa."}
            </p>

            <form
              onSubmit={(event) => {
                event.preventDefault();
                handleCashMovement();
              }}
              className="mt-5 space-y-4"
            >
              <div>
                <label
                  htmlFor="cashMovementAmount"
                  className="mb-1 block text-sm font-medium text-gray-700"
                >
                  Valor (R$)
                </label>

                <CurrencyInput
                  id="cashMovementAmount"
                  value={decimalStringToCents(cashMovementAmount)}
                  onValueChange={(cents) =>
                    setCashMovementAmount(centsToDecimalString(cents))
                  }
                  disabled={isCashMovementPending}
                  required
                  className="w-full rounded-lg border border-gray-300 px-3 py-3 text-lg text-gray-900 outline-none focus:border-blue-500"
                />
              </div>

              <div>
                <label
                  htmlFor="cashMovementDescription"
                  className="mb-1 block text-sm font-medium text-gray-700"
                >
                  Motivo (opcional)
                </label>

                <textarea
                  id="cashMovementDescription"
                  value={cashMovementDescription}
                  onChange={(event) =>
                    setCashMovementDescription(event.target.value)
                  }
                  placeholder={
                    cashMovementType === "SUPPLY"
                      ? "Ex.: Dinheiro para troco"
                      : "Ex.: Retirada para o cofre"
                  }
                  maxLength={200}
                  rows={3}
                  disabled={isCashMovementPending}
                  className="w-full resize-none rounded-lg border border-gray-300 px-3 py-2 text-gray-900 outline-none focus:border-blue-500"
                />
              </div>

              {cashMovementError && (
                <p role="alert" className="text-sm text-red-600">
                  {cashMovementError}
                </p>
              )}

              <div className="flex justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setShowCashMovementModal(false)}
                  disabled={isCashMovementPending}
                  className="rounded-lg border border-gray-300 px-4 py-2 text-sm font-semibold text-gray-700 hover:bg-gray-50 disabled:opacity-50"
                >
                  Cancelar
                </button>

                <button
                  type="submit"
                  disabled={
                    isCashMovementPending ||
                    !cashMovementAmount.trim()
                  }
                  className={`rounded-lg px-4 py-2 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:opacity-50 ${cashMovementType === "SUPPLY"
                    ? "bg-green-600 hover:bg-green-700"
                    : "bg-red-600 hover:bg-red-700"
                    }`}
                >
                  {isCashMovementPending
                    ? "Registrando..."
                    : cashMovementType === "SUPPLY"
                      ? "Confirmar suprimento"
                      : "Confirmar sangria"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {showCloseModal && cashRegister && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          onClick={() => setShowCloseModal(false)}
        >
          <div
            className="max-h-[90vh] w-full max-w-md overflow-y-auto rounded-xl bg-white p-6 shadow-xl"
            onClick={(event) => event.stopPropagation()}
          >
            <h2 className="text-xl font-bold text-gray-900">
              Fechar caixa
            </h2>

            <p className="mt-2 text-sm text-gray-600">
              Conte e informe o valor de cada forma de pagamento antes de
              fechar o caixa.
            </p>

            <form
              onSubmit={(event) => {
                event.preventDefault();
                handleCloseCashRegister();
              }}
              className="mt-5 space-y-4"
            >
              {(
                [
                  {
                    key: "cash" as const,
                    id: "countedCash",
                    label: "Dinheiro na gaveta (R$)",
                  },
                  {
                    key: "pix" as const,
                    id: "countedPix",
                    label: "PIX (R$)",
                  },
                  {
                    key: "creditCard" as const,
                    id: "countedCreditCard",
                    label: "Cartão de crédito (R$)",
                  },
                  {
                    key: "debitCard" as const,
                    id: "countedDebitCard",
                    label: "Cartão de débito (R$)",
                  },
                ] as const
              ).map((field) => (
                <div key={field.key}>
                  <label
                    htmlFor={field.id}
                    className="mb-1 block text-sm font-medium text-gray-700"
                  >
                    {field.label}
                  </label>

                  <CurrencyInput
                    id={field.id}
                    value={decimalStringToCents(countedAmounts[field.key])}
                    onValueChange={(cents) =>
                      updateCountedAmount(
                        field.key,
                        centsToDecimalString(cents) || "0.00",
                      )
                    }
                    allowZero
                    required
                    className="w-full rounded-lg border border-gray-300 px-3 py-2 text-gray-900 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
                  />
                </div>
              ))}

              {closingError && (
                <p className="text-sm text-red-600">
                  {closingError}
                </p>
              )}

              <div className="flex justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setShowCloseModal(false)}
                  disabled={isClosingPending}
                  className="rounded-lg border border-gray-300 px-4 py-2 text-sm font-semibold text-gray-700 hover:bg-gray-50 disabled:opacity-50"
                >
                  Cancelar
                </button>

                <button
                  type="submit"
                  disabled={isClosingPending || !hasAllCountedAmounts}
                  className="rounded-lg bg-red-600 px-4 py-2 text-sm font-semibold text-white hover:bg-red-700 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {isClosingPending ? "Fechando..." : "Confirmar fechamento"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
      {closeSummary && (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center bg-black/50 p-4"
          onClick={() => setCloseSummary(null)}
        >
          <div
            className="max-h-[90vh] w-full max-w-md overflow-y-auto rounded-xl bg-white p-6 shadow-xl"
            onClick={(event) => event.stopPropagation()}
          >
            <h2 className="text-xl font-bold text-gray-900">
              Caixa fechado!
            </h2>

            <p className="mt-2 text-sm text-gray-600">
              Confira o resumo da sessão encerrada.
            </p>

            <div className="mt-5 space-y-3 rounded-lg bg-gray-50 p-4">
              <div className="space-y-2 border-b border-gray-200 pb-3">
                <h3 className="text-sm font-semibold text-gray-800">
                  Vendas por forma de pagamento
                </h3>

                {[
                  { label: "Dinheiro", value: closeSummary.paymentTotals.cash },
                  { label: "PIX", value: closeSummary.paymentTotals.pix },
                  { label: "Crédito", value: closeSummary.paymentTotals.creditCard },
                  { label: "Débito", value: closeSummary.paymentTotals.debitCard },
                ].map((payment) => (
                  <div
                    key={payment.label}
                    className="flex justify-between gap-4"
                  >
                    <span className="text-sm text-gray-600">
                      {payment.label}
                    </span>
                    <strong className="text-sm text-gray-900">
                      {Number(payment.value).toLocaleString("pt-BR", {
                        style: "currency",
                        currency: "BRL",
                      })}
                    </strong>
                  </div>
                ))}

                <div className="flex justify-between gap-4 border-t border-gray-200 pt-2">
                  <span className="text-sm font-semibold text-gray-700">
                    Total de vendas
                  </span>
                  <strong className="text-gray-900">
                    {Number(closeSummary.paymentTotals.total).toLocaleString("pt-BR", {
                      style: "currency",
                      currency: "BRL",
                    })}
                  </strong>
                </div>
              </div>
              <div className="space-y-2 border-b border-gray-200 pb-3">
                <h3 className="text-sm font-semibold text-gray-800">
                  Recebimentos de fiados
                </h3>

                {[
                  { label: "Dinheiro", value: closeSummary.debtPaymentTotals.cash },
                  { label: "PIX", value: closeSummary.debtPaymentTotals.pix },
                  { label: "Crédito", value: closeSummary.debtPaymentTotals.creditCard },
                  { label: "Débito", value: closeSummary.debtPaymentTotals.debitCard },
                ].map((payment) => (
                  <div
                    key={payment.label}
                    className="flex justify-between gap-4"
                  >
                    <span className="text-sm text-gray-600">
                      {payment.label}
                    </span>
                    <strong className="text-sm text-gray-900">
                      {Number(payment.value).toLocaleString("pt-BR", {
                        style: "currency",
                        currency: "BRL",
                      })}
                    </strong>
                  </div>
                ))}

                <div className="flex justify-between gap-4 border-t border-gray-200 pt-2">
                  <span className="text-sm font-semibold text-gray-700">
                    Total recebido
                  </span>
                  <strong className="text-gray-900">
                    {Number(closeSummary.debtPaymentTotals.total).toLocaleString("pt-BR", {
                      style: "currency",
                      currency: "BRL",
                    })}
                  </strong>
                </div>
              </div>

              <div className="space-y-2 border-t border-gray-200 pt-3">
                <h3 className="text-sm font-semibold text-gray-800">
                  Conferência por forma de pagamento
                </h3>

                {(
                  [
                    {
                      label: "Dinheiro",
                      expected: closeSummary.expectedByMethod.cash,
                      counted: closeSummary.countedByMethod.cash,
                      difference: closeSummary.differenceByMethod.cash,
                    },
                    {
                      label: "PIX",
                      expected: closeSummary.expectedByMethod.pix,
                      counted: closeSummary.countedByMethod.pix,
                      difference: closeSummary.differenceByMethod.pix,
                    },
                    {
                      label: "Crédito",
                      expected: closeSummary.expectedByMethod.creditCard,
                      counted: closeSummary.countedByMethod.creditCard,
                      difference: closeSummary.differenceByMethod.creditCard,
                    },
                    {
                      label: "Débito",
                      expected: closeSummary.expectedByMethod.debitCard,
                      counted: closeSummary.countedByMethod.debitCard,
                      difference: closeSummary.differenceByMethod.debitCard,
                    },
                  ] as const
                ).map((method) => (
                  <div
                    key={method.label}
                    className="rounded-lg border border-gray-200 bg-white p-3"
                  >
                    <p className="text-sm font-semibold text-gray-800">
                      {method.label}
                    </p>
                    <div className="mt-2 space-y-1">
                      <div className="flex justify-between gap-4 text-sm">
                        <span className="text-gray-600">Esperado</span>
                        <strong>
                          {Number(method.expected).toLocaleString("pt-BR", {
                            style: "currency",
                            currency: "BRL",
                          })}
                        </strong>
                      </div>
                      <div className="flex justify-between gap-4 text-sm">
                        <span className="text-gray-600">Contado</span>
                        <strong>
                          {Number(method.counted).toLocaleString("pt-BR", {
                            style: "currency",
                            currency: "BRL",
                          })}
                        </strong>
                      </div>
                      <div className="flex justify-between gap-4 border-t border-gray-100 pt-1 text-sm">
                        <span className="font-medium text-gray-700">
                          Diferença
                        </span>
                        <strong
                          className={
                            Number(method.difference) === 0
                              ? "text-green-600"
                              : Number(method.difference) > 0
                                ? "text-blue-600"
                                : "text-red-600"
                          }
                        >
                          {Number(method.difference) > 0 ? "+" : ""}
                          {Number(method.difference).toLocaleString("pt-BR", {
                            style: "currency",
                            currency: "BRL",
                          })}
                        </strong>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <button
              type="button"
              onClick={() => {
                setCloseSummary(null);
                router.refresh();
              }}
              className="mt-5 w-full rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-700"
            >
              Continuar
            </button>
          </div>
        </div>
      )}
      <header className="sticky top-0 z-20 border-b border-slate-200 bg-white">
        <div className="flex flex-wrap items-center gap-3 px-4 py-3 md:gap-4 md:px-6">
          <div className="flex min-w-0 items-center gap-3">
            {showBackToDashboard ? (
              <Link
                href="/dashboard"
                aria-label="Voltar ao painel"
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-slate-200 text-slate-700 transition hover:bg-slate-50"
              >
                ←
              </Link>
            ) : null}

            <div className="min-w-0">
              <h1 className="text-base font-semibold text-slate-900 md:text-lg">
                Frente de caixa
              </h1>
              <p
                className={`mt-0.5 flex items-center gap-1.5 text-xs font-medium ${cashRegister ? "text-emerald-600" : "text-slate-500"
                  }`}
              >
                <span
                  className={`h-1.5 w-1.5 rounded-full ${cashRegister ? "bg-emerald-500" : "bg-slate-400"
                    }`}
                  aria-hidden
                />
                {cashRegister ? cashRegister.name : "Nenhum caixa selecionado"}
                {cashRegister ? (
                  <button
                    type="button"
                    onClick={() => setSelectedCashRegisterId(null)}
                    className="ml-1 rounded px-1 text-slate-500 underline-offset-2 hover:text-slate-800 hover:underline"
                  >
                    Trocar caixa
                  </button>
                ) : null}
              </p>
            </div>
          </div>

          <nav className="flex rounded-xl bg-slate-100 p-1">
            <button
              type="button"
              onClick={() => setActiveView("SALES")}
              className={`rounded-lg px-4 py-2 text-sm font-medium transition ${activeView === "SALES"
                ? "bg-white text-slate-900 shadow-sm"
                : "text-slate-600 hover:text-slate-900"
                }`}
            >
              Vendas <span className="ml-1 text-xs opacity-60">F3</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveView("DELIVERIES")}
              className={`rounded-lg px-4 py-2 text-sm font-medium transition ${activeView === "DELIVERIES"
                ? "bg-white text-slate-900 shadow-sm"
                : "text-slate-600 hover:text-slate-900"
                }`}
            >
              Entregas <span className="ml-1 text-xs opacity-60">F4</span>
              {whatsappDraftCount > 0 ? (
                <span
                  title="Pedidos do WhatsApp aguardando"
                  className="ml-2 rounded-full bg-emerald-600 px-2 py-0.5 text-xs font-bold text-white"
                >
                  {whatsappDraftCount}
                </span>
              ) : null}
            </button>
          </nav>

          <div className="ml-auto flex flex-wrap items-center gap-2">
            {canManageCashRegister && cashRegister ? (
              <button
                type="button"
                onClick={() => {
                  setOpeningError("");
                  setManageCashNotice("");
                  setShowManageCashModal(true);
                }}
                className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-semibold text-slate-700 transition hover:bg-slate-50"
              >
                Gerenciar caixa
              </button>
            ) : null}

            {activeView === "SALES" && cashRegister ? (
              <button
                type="button"
                onClick={() => setShowReceiveDebtModal(true)}
                className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-semibold text-slate-700 transition hover:bg-slate-50"
              >
                Pagar fiado
              </button>
            ) : null}

            {canManageCashRegister && cashRegister ? (
              <>
                <button
                  type="button"
                  onClick={() => handleOpenCashMovement("SUPPLY")}
                  className="rounded-xl border border-emerald-200 bg-white px-3 py-2 text-sm font-semibold text-emerald-700 transition hover:bg-emerald-50"
                >
                  + Suprimento
                </button>

                <button
                  type="button"
                  onClick={() => handleOpenCashMovement("WITHDRAWAL")}
                  className="rounded-xl border border-red-200 bg-white px-3 py-2 text-sm font-semibold text-red-600 transition hover:bg-red-50"
                >
                  − Sangria
                </button>
              </>
            ) : null}

            {cashRegister ? (
              <button
                type="button"
                onClick={() => {
                  setCountedAmounts({
                    cash: "",
                    pix: "",
                    creditCard: "",
                    debitCard: "",
                  });
                  setClosingError("");
                  setShowCloseModal(true);
                }}
                className="rounded-xl border border-red-200 bg-white px-3 py-2 text-sm font-semibold text-red-600 transition hover:bg-red-50"
              >
                Fechar caixa
              </button>
            ) : null}

            <SignOutButton />
          </div>
        </div>
      </header>

      <div className="space-y-6 p-4 md:p-6">
        <OpeningConfirmationModal
          openings={pendingOpenings}
          isPending={isPending}
          onSelectOrigin={handleSelectCommercialOpeningSource}
          onConfirm={handleConfirmOpenings}
          onCancel={handleCancelOpenings}
        />

        <DeliverySetupModal
          open={showDeliverySetupModal}
          onClose={() => setShowDeliverySetupModal(false)}
          disabled={isSaleAwaitingConfirmation}
          customerName={selectedCustomer?.name ?? "cliente"}
          addresses={selectedCustomer?.addresses ?? []}
          selectedAddressId={selectedAddressId}
          onSelectAddress={setSelectedAddressId}
          currentAddress={currentDeliveryAddress}
          isTemporaryAddress={Boolean(temporaryAddress)}
          feePending={
            isEditingWhatsappDraft &&
            !(Number(currentDeliveryAddress?.deliveryFee ?? 0) > 0)
          }
          onFeeChange={(deliveryFee) => {
            if (!currentDeliveryAddress) return;
            setTemporaryAddress({ ...currentDeliveryAddress, deliveryFee });
          }}
          onOpenTemporaryAddress={() => {
            setTemporaryAddressDraft(
              temporaryAddress
                ? { ...temporaryAddress }
                : emptyDeliveryAddress,
            );
            setShowTemporaryAddressModal(true);
          }}
          onUseRegisteredAddress={() => setTemporaryAddress(null)}
        />

        <PaymentModal
          open={showPaymentModal}
          onClose={() => setShowPaymentModal(false)}
          isDelivery={isDelivery}
          isPending={isPending}
          isSaleAwaitingConfirmation={isSaleAwaitingConfirmation}
          hasIncompleteComposition={hasIncompleteComposition}
          isPaymentValid={isPaymentValid}
          cartItems={cart.map((item) => ({
            id: item.id,
            name: item.product.name,
            quantity: item.quantity,
            lineTotal:
              getEffectiveUnitPrice(
                item.product,
                item.selections,
                item.selectedAlternatives,
              ) *
              item.quantity,
          }))}
          itemsTotal={itemsTotal}
          deliveryFeeAmount={deliveryFeeAmount}
          total={total}
          selectedCustomerName={selectedCustomer?.name ?? null}
          payments={payments}
          accountAmount={accountAmount}
          hasCustomer={Boolean(selectedCustomerId)}
          paidTotal={paidTotal}
          accountAmountCents={accountAmountCents}
          distributedTotalCents={distributedTotalCents}
          remainingAmount={remainingAmount}
          changeAmount={changeAmount}
          changeAmountCents={changeAmountCents}
          hasInvalidChange={hasInvalidChange}
          onPaymentChange={handlePaymentChange}
          onAddPayment={handleAddPayment}
          onRemovePayment={handleRemovePayment}
          onAccountAmountChange={setAccountAmount}
          deliveryPayments={deliveryPayments}
          deliveryTotalCents={deliveryTotalCents}
          deliveryChangeCents={deliveryChangeCents}
          deliveryCashToCollectCents={deliveryCashToCollectCents}
          deliveryNonCashCents={deliveryNonCashCents}
          hasDuplicateDeliveryPayments={hasDuplicateDeliveryPayments}
          onDeliveryPaymentChange={handleDeliveryPaymentChange}
          onAddDeliveryPayment={handleAddDeliveryPayment}
          onRemoveDeliveryPayment={handleRemoveDeliveryPayment}
          onFinalize={handleFinalize}
        />

        {showTemporaryAddressModal && (
          <div
            className="fixed inset-0 z-[70] flex items-center justify-center bg-black/50 p-4"
            onClick={() => setShowTemporaryAddressModal(false)}
          >
            <div
              role="dialog"
              aria-modal="true"
              aria-labelledby="temporary-address-title"
              className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-xl bg-white p-6 shadow-xl"
              onClick={(event) => event.stopPropagation()}
            >
              <h2
                id="temporary-address-title"
                className="text-xl font-bold text-gray-900"
              >
                Endereço temporário
              </h2>

              <p className="mt-2 text-sm text-gray-600">
                Informe o endereço onde esta venda deverá ser entregue.
                O endereço principal do cliente não será alterado.
              </p>

              <form
                onSubmit={handleSaveTemporaryAddress}
                className="mt-5 space-y-4"
              >
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="mb-1 block text-sm font-medium text-gray-700">
                      CEP
                    </label>
                    <input
                      value={temporaryAddressDraft.zipCode}
                      onChange={(event) => {
                        const formatted = formatCep(event.target.value);
                        setTemporaryAddressDraft((current) => ({
                          ...current,
                          zipCode: formatted,
                        }));
                      }}
                      onBlur={async (event) => {
                        const digits = event.currentTarget.value.replace(
                          /\D/g,
                          "",
                        );
                        if (digits.length !== 8) return;

                        const address = await fetchAddressByCep(digits);
                        if (!address) return;

                        setTemporaryAddressDraft((current) => ({
                          ...current,
                          zipCode: address.zipCode,
                          street: address.street || current.street,
                          neighborhood:
                            address.neighborhood || current.neighborhood,
                          city: address.city || current.city,
                          state: address.state || current.state,
                        }));
                      }}
                      maxLength={9}
                      placeholder="00000-000"
                      className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm outline-none focus:border-blue-500"
                    />
                  </div>

                  <div>
                    <label className="mb-1 block text-sm font-medium text-gray-700">
                      Número *
                    </label>
                    <input
                      value={temporaryAddressDraft.number}
                      onChange={(event) =>
                        setTemporaryAddressDraft((current) => ({
                          ...current,
                          number: event.target.value,
                        }))
                      }
                      required
                      className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm outline-none focus:border-blue-500"
                    />
                  </div>
                </div>

                <div>
                  <label className="mb-1 block text-sm font-medium text-gray-700">
                    Rua *
                  </label>
                  <input
                    value={temporaryAddressDraft.street}
                    onChange={(event) =>
                      setTemporaryAddressDraft((current) => ({
                        ...current,
                        street: event.target.value,
                      }))
                    }
                    required
                    className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm outline-none focus:border-blue-500"
                  />
                </div>

                <div>
                  <label className="mb-1 block text-sm font-medium text-gray-700">
                    Complemento
                  </label>
                  <input
                    value={temporaryAddressDraft.complement}
                    onChange={(event) =>
                      setTemporaryAddressDraft((current) => ({
                        ...current,
                        complement: event.target.value,
                      }))
                    }
                    className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm outline-none focus:border-blue-500"
                  />
                </div>

                <div>
                  <label className="mb-1 block text-sm font-medium text-gray-700">
                    Bairro
                  </label>
                  <input
                    value={temporaryAddressDraft.neighborhood}
                    onChange={(event) =>
                      setTemporaryAddressDraft((current) => ({
                        ...current,
                        neighborhood: event.target.value,
                      }))
                    }
                    className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm outline-none focus:border-blue-500"
                  />
                </div>

                <div className="grid grid-cols-3 gap-3">
                  <div className="col-span-2">
                    <label className="mb-1 block text-sm font-medium text-gray-700">
                      Cidade
                    </label>
                    <input
                      value={temporaryAddressDraft.city}
                      onChange={(event) =>
                        setTemporaryAddressDraft((current) => ({
                          ...current,
                          city: event.target.value,
                        }))
                      }
                      className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm outline-none focus:border-blue-500"
                    />
                  </div>

                  <div>
                    <label className="mb-1 block text-sm font-medium text-gray-700">
                      UF
                    </label>
                    <input
                      value={temporaryAddressDraft.state}
                      onChange={(event) =>
                        setTemporaryAddressDraft((current) => ({
                          ...current,
                          state: event.target.value.toUpperCase(),
                        }))
                      }
                      maxLength={2}
                      className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm uppercase outline-none focus:border-blue-500"
                    />
                  </div>
                </div>

                <div>
                  <label className="mb-1 block text-sm font-medium text-gray-700">
                    Ponto de referência
                  </label>
                  <textarea
                    value={temporaryAddressDraft.reference}
                    onChange={(event) =>
                      setTemporaryAddressDraft((current) => ({
                        ...current,
                        reference: event.target.value,
                      }))
                    }
                    rows={2}
                    className="w-full resize-none rounded-lg border border-gray-300 px-3 py-2 text-sm outline-none focus:border-blue-500"
                  />
                </div>

                <div>
                  <label className="mb-1 block text-sm font-medium text-gray-700">
                    Taxa de entrega (R$) *
                  </label>
                  <CurrencyInput
                    value={decimalStringToCents(
                      temporaryAddressDraft.deliveryFee,
                    )}
                    onValueChange={(cents) =>
                      setTemporaryAddressDraft((current) => ({
                        ...current,
                        deliveryFee: centsToDecimalString(cents) || "0.00",
                      }))
                    }
                    allowZero
                    required
                    className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm outline-none focus:border-blue-500"
                  />
                </div>

                <div className="flex justify-end gap-3 pt-2">
                  <button
                    type="button"
                    onClick={() => setShowTemporaryAddressModal(false)}
                    className="rounded-lg border border-gray-300 px-4 py-2 text-sm font-semibold text-gray-700 hover:bg-gray-50"
                  >
                    Cancelar
                  </button>

                  <button
                    type="submit"
                    className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700"
                  >
                    Salvar endereço
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}

        {showManageCashModal && canManageCashRegister && cashRegister && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
            onClick={() => setShowManageCashModal(false)}
          >
            <div
              role="dialog"
              aria-modal="true"
              aria-labelledby="manage-cash-register-title"
              className="max-h-[90vh] w-full max-w-md overflow-y-auto rounded-xl bg-white p-6 shadow-xl"
              onClick={(event) => event.stopPropagation()}
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h2
                    id="manage-cash-register-title"
                    className="text-xl font-bold text-gray-900"
                  >
                    Gerenciar caixas
                  </h2>
                  <p className="mt-1 text-sm text-gray-600">
                    Abra um novo caixa para outro computador ou troque o caixa
                    ativo neste PC.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setShowManageCashModal(false)}
                  className="rounded-lg px-2 py-1 text-slate-500 hover:bg-slate-100 hover:text-slate-800"
                  aria-label="Fechar"
                >
                  ×
                </button>
              </div>

              {manageCashNotice ? (
                <p
                  role="status"
                  className="mt-4 rounded-lg bg-emerald-50 px-3 py-2 text-sm font-medium text-emerald-800"
                >
                  {manageCashNotice}
                </p>
              ) : null}

              <div className="mt-4">
                <h3 className="text-sm font-semibold text-slate-700">
                  Caixas abertos ({openCashRegisters.length})
                </h3>
                <ul className="mt-2 space-y-2">
                  {openCashRegisters.map((register) => {
                    const isCurrent = register.id === cashRegister.id;
                    return (
                      <li key={register.id}>
                        <button
                          type="button"
                          disabled={isCurrent}
                          onClick={() => {
                            setSelectedCashRegisterId(register.id);
                            setShowManageCashModal(false);
                          }}
                          className={`flex w-full items-center justify-between gap-3 rounded-lg border px-4 py-3 text-left transition ${isCurrent
                            ? "border-emerald-300 bg-emerald-50/70"
                            : "border-slate-200 hover:border-blue-400 hover:bg-blue-50"
                            }`}
                        >
                          <span className="min-w-0">
                            <span className="block font-semibold text-slate-900">
                              {register.name}
                            </span>
                            <span className="block text-xs text-slate-500">
                              Aberto por {register.openedByName} em{" "}
                              {cashRegisterOpenedAtFormatter.format(
                                new Date(register.openedAt),
                              )}
                            </span>
                          </span>
                          <span
                            className={`shrink-0 text-xs font-semibold ${isCurrent ? "text-emerald-700" : "text-blue-600"
                              }`}
                          >
                            {isCurrent ? "Em uso" : "Trocar para este"}
                          </span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </div>

              <form
                className="mt-6 space-y-4 border-t border-slate-100 pt-5"
                onSubmit={(event) => {
                  event.preventDefault();
                  setOpeningError("");
                  setManageCashNotice("");

                  startOpeningTransition(async () => {
                    const result = await openCashRegister(
                      openingName,
                      openingAmount,
                    );

                    if (!result.success) {
                      setOpeningError(result.error);
                      return;
                    }

                    const createdName = openingName.trim();
                    setOpeningName("");
                    setOpeningAmount("0.00");
                    setManageCashNotice(
                      `Caixa "${createdName}" aberto! Ele já pode ser selecionado em outros computadores.`,
                    );
                    router.refresh();
                  });
                }}
              >
                <h3 className="font-semibold text-slate-900">
                  Abrir novo caixa
                </h3>

                <div>
                  <label
                    htmlFor="manageOpeningName"
                    className="mb-2 block text-sm font-medium text-gray-700"
                  >
                    Nome do caixa
                  </label>
                  <Input
                    id="manageOpeningName"
                    value={openingName}
                    onChange={(event) => setOpeningName(event.target.value)}
                    placeholder="Ex.: Caixa 2, Balcão"
                    maxLength={40}
                    disabled={isOpeningPending}
                    className="h-12"
                  />
                </div>

                <div>
                  <label
                    htmlFor="manageOpeningAmount"
                    className="mb-2 block text-sm font-medium text-gray-700"
                  >
                    Dinheiro inicial na gaveta (R$)
                  </label>

                  <CurrencyInput
                    id="manageOpeningAmount"
                    value={decimalStringToCents(openingAmount)}
                    onValueChange={(cents) =>
                      setOpeningAmount(centsToDecimalString(cents) || "0.00")
                    }
                    allowZero
                    disabled={isOpeningPending}
                    className="w-full rounded-lg border border-gray-300 px-4 py-3 text-lg outline-none focus:border-blue-500"
                  />
                </div>

                {openingError && (
                  <p role="alert" className="text-sm text-red-600">
                    {openingError}
                  </p>
                )}

                <button
                  type="submit"
                  disabled={isOpeningPending || !openingName.trim()}
                  className="w-full rounded-lg bg-blue-600 px-4 py-3 font-semibold text-white transition hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {isOpeningPending ? "Abrindo caixa..." : "Abrir novo caixa"}
                </button>
              </form>
            </div>
          </div>
        )}

        {showNewCustomerModal && (
          <CustomerFormModal
            open
            customerId={null}
            onOpenChange={setShowNewCustomerModal}
            onSaved={() => {
              showToast("Cliente cadastrado com sucesso!", "success");
              router.refresh();
            }}
          />
        )}

        {showReceiveDebtModal && cashRegister && activeView === "SALES" && (
          <ReceiveDebtModal
            cashRegisterId={cashRegisterId}
            customers={customers}
            onClose={() => setShowReceiveDebtModal(false)}
            onSuccess={(result) => {
              setShowReceiveDebtModal(false);

              showToast(
                `Recebimento de ${currency.format(Number(result.amountPaid))} registrado!${Number(result.changeAmount) > 0
                  ? ` Troco: ${currency.format(Number(result.changeAmount))}`
                  : ""
                }`,
              );

              router.refresh();
            }}
          />
        )}

        {activeView === "SALES" ? (
          cashRegister ? (
            <div className="grid gap-6 lg:grid-cols-[1fr_400px]">
              <section className="space-y-4">
                <Input
                  type="search"
                  value={search}
                  onChange={(event) => {
                    setSearch(event.target.value);
                    setProductsPage(1);
                  }}
                  placeholder="Buscar por nome, código, código de barras, categoria, tipo..."
                  disabled={isSaleAwaitingConfirmation}
                  className="h-11"
                />

                {productsQuery.isFetching && (
                  <p className="text-xs text-muted-foreground">
                    Atualizando produtos...
                  </p>
                )}
                
                <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
                  {availableProducts.map((product) => {
                    const stock = Number(product.stock);
                    const disabled =
                      (stock <= 0 && !product.canOpenFromPackaging) ||
                      isSaleAwaitingConfirmation;

                    return (
                      <div
                        key={product.id}
                        role="button"
                        tabIndex={disabled ? -1 : 0}
                        aria-disabled={disabled}
                        onClick={() => {
                          if (!disabled) addProduct(product);
                        }}
                        onKeyDown={(event) => {
                          if (disabled) return;
                          if (event.key === "Enter" || event.key === " ") {
                            event.preventDefault();
                            addProduct(product);
                          }
                        }}
                        className={`cursor-pointer rounded-xl border border-gray-200 bg-white p-4 text-left transition hover:border-blue-400 hover:shadow-sm ${disabled ? "cursor-not-allowed opacity-50" : ""
                          }`}
                      >
                        <div className="flex items-start gap-3">
                          {product.imageUrl ? (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img
                              src={product.imageUrl}
                              alt=""
                              className="h-14 w-14 shrink-0 rounded-lg border border-gray-100 object-cover"
                            />
                          ) : (
                            <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-xs font-semibold text-slate-500">
                              {product.name.slice(0, 2).toUpperCase()}
                            </div>
                          )}

                          <div className="min-w-0 flex-1">
                            <div className="flex items-start justify-between gap-2">
                              <span className="font-semibold text-gray-900">
                                {product.name}
                              </span>

                              <div className="flex shrink-0 items-center gap-1">
                                <span className="rounded-full bg-slate-100 px-2 py-1 text-xs text-slate-600">
                                  {getTypeLabel(product.type)}
                                </span>

                                <InfoPopover product={product} />
                              </div>
                            </div>

                            <span className="mt-1 block text-xs text-gray-500">
                              Código: {product.code}
                            </span>

                            <span className="mt-2 block text-lg font-bold text-gray-900">
                              {currency.format(Number(product.salePrice))}
                            </span>

                            <span className="mt-1 block text-xs text-gray-500">
                              Disponível: {stock} un.
                            </span>
                          </div>
                        </div>
                      </div>
                    );
                  })}

                  {availableProducts.length === 0 && (
                    <p className="col-span-full rounded-lg border border-dashed border-gray-300 p-8 text-center text-sm text-gray-500">
                      Nenhum produto encontrado.
                    </p>
                  )}
                </div>

                <ListPagination
                  page={productsQuery.data?.page ?? productsPage}
                  pageCount={productsQuery.data?.pageCount ?? 1}
                  total={productsQuery.data?.total ?? 0}
                  pageSize={
                    productsQuery.data?.pageSize ?? productsPageSize
                  }
                  isLoading={productsQuery.isFetching}
                  onPageChange={setProductsPage}
                  onPageSizeChange={setProductsPageSize}
                />
              </section>

              <aside className="sticky top-4 flex h-[calc(100vh-8rem)] flex-col overflow-hidden rounded-xl border border-gray-200 bg-white p-5 shadow-sm">
                <div className="shrink-0 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="text-lg font-bold text-gray-900">
                      Venda atual
                    </h2>
                    <span className="text-xs text-slate-500">
                      {cart.reduce((sum, item) => sum + item.quantity, 0)} itens
                    </span>
                  </div>

                  {!showCustomerSection ? (
                    <button
                      type="button"
                      disabled={isSaleAwaitingConfirmation}
                      onClick={() => setShowCustomerSection(true)}
                      className="text-sm font-medium text-blue-600 hover:underline disabled:opacity-50"
                    >
                      + Adicionar cliente
                    </button>
                  ) : (
                    <div className="space-y-2">
                      <div className="flex items-end gap-2">
                        <div className="relative min-w-0 flex-1">
                          <label
                            htmlFor="customerSearch"
                            className="mb-1 block text-sm font-medium text-gray-700"
                          >
                            Cliente
                          </label>

                          <input
                            id="customerSearch"
                            type="text"
                            value={customerSearch}
                            placeholder="Nome ou telefone..."
                            disabled={isSaleAwaitingConfirmation}
                            onChange={(event) => {
                              setCustomerSearch(event.target.value);
                              setSelectedCustomerId("");
                              setSelectedAddressId("");
                              setIsDelivery(false);
                              setShowDeliverySetupModal(false);
                              setDeliveryPayments([]);
                              setTemporaryAddress(null);
                              setShowCustomerOptions(true);
                            }}
                            onFocus={() => setShowCustomerOptions(true)}
                            className="w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm outline-none focus:border-blue-500"
                          />

                          {showCustomerOptions && customerSearch.trim() && (
                            <div className="absolute z-20 mt-1 max-h-48 w-full overflow-y-auto rounded-lg border border-gray-200 bg-white shadow-lg">
                              {availableCustomers.length > 0 ? (
                                availableCustomers.map((customer) => (
                                  <button
                                    key={customer.id}
                                    type="button"
                                    onClick={() => {
                                      const defaultAddress =
                                        customer.addresses.find(
                                          (address) => address.isDefault,
                                        ) ??
                                        customer.addresses[0] ??
                                        null;

                                      setSelectedCustomerId(customer.id);
                                      setSelectedAddressId(
                                        defaultAddress?.id ?? "",
                                      );
                                      setCustomerSearch(
                                        `${customer.name} — ${customer.phone}`,
                                      );
                                      setTemporaryAddress(null);
                                      setIsDelivery(false);
                                      setShowDeliverySetupModal(false);
                                      setDeliveryPayments([]);
                                      setShowCustomerOptions(false);
                                    }}
                                    className="block w-full border-b border-gray-100 px-3 py-3 text-left text-sm hover:bg-gray-50"
                                  >
                                    <span className="block font-medium text-gray-900">
                                      {customer.name}
                                    </span>
                                    <span className="text-xs text-gray-500">
                                      {customer.phone}
                                    </span>
                                  </button>
                                ))
                              ) : (
                                <p className="p-3 text-sm text-gray-500">
                                  Nenhum cliente encontrado.
                                </p>
                              )}
                            </div>
                          )}
                        </div>

                        <button
                          type="button"
                          disabled={isSaleAwaitingConfirmation}
                          onClick={() => setShowNewCustomerModal(true)}
                          title="Cadastrar novo cliente (F5)"
                          aria-label="Cadastrar novo cliente (F5)"
                          className="flex h-[38px] shrink-0 items-center justify-center rounded-lg border border-blue-200 bg-blue-50 px-3 text-sm font-bold text-blue-700 transition hover:bg-blue-100 disabled:opacity-50"
                        >
                          + <span className="ml-1 text-[11px] font-medium">F5</span>
                        </button>

                        {selectedCustomer ? (
                          <button
                            type="button"
                            disabled={isSaleAwaitingConfirmation}
                            onClick={() => {
                              if (isDelivery) {
                                setIsDelivery(false);
                                setShowDeliverySetupModal(false);
                                setDeliveryPayments([]);
                                return;
                              }

                              setIsDelivery(true);
                              setShowDeliverySetupModal(true);
                            }}
                            className={`shrink-0 rounded-lg border px-3 py-2 text-sm font-semibold transition disabled:opacity-50 ${isDelivery
                              ? "border-emerald-600 bg-emerald-600 text-white hover:bg-emerald-700"
                              : "border-slate-200 bg-white text-slate-700 hover:border-emerald-400 hover:text-emerald-700"
                              }`}
                          >
                            Entrega
                          </button>
                        ) : null}
                      </div>

                      <div className="flex flex-wrap gap-3">
                        {selectedCustomerId ? (
                          <button
                            type="button"
                            disabled={isSaleAwaitingConfirmation}
                            onClick={() => {
                              setSelectedCustomerId("");
                              setSelectedAddressId("");
                              setCustomerSearch("");
                              setShowCustomerOptions(false);
                              setShowCustomerSection(false);
                              setIsDelivery(false);
                              setShowDeliverySetupModal(false);
                              setDeliveryPayments([]);
                              setTemporaryAddress(null);
                            }}
                            className="text-xs text-red-600 hover:underline"
                          >
                            Remover cliente
                          </button>
                        ) : (
                          <button
                            type="button"
                            disabled={isSaleAwaitingConfirmation}
                            onClick={() => {
                              setShowCustomerSection(false);
                              setCustomerSearch("");
                              setShowCustomerOptions(false);
                            }}
                            className="text-xs text-gray-500 hover:underline"
                          >
                            Cancelar
                          </button>
                        )}

                        {selectedCustomer && isDelivery ? (
                          <button
                            type="button"
                            disabled={isSaleAwaitingConfirmation}
                            onClick={() => setShowDeliverySetupModal(true)}
                            className="text-xs font-semibold text-blue-700 hover:underline disabled:opacity-50"
                          >
                            {currentDeliveryAddress
                              ? "Ajustar endereço ou taxa"
                              : "Configurar endereço"}
                          </button>
                        ) : null}
                      </div>

                      {selectedCustomer && isDelivery ? (
                        <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2">
                          {currentDeliveryAddress ? (
                            <p className="truncate text-xs text-slate-600">
                              {currentDeliveryAddress.street},{" "}
                              {currentDeliveryAddress.number}
                              {" · "}
                              {currency.format(
                                Number(currentDeliveryAddress.deliveryFee),
                              )}
                              {temporaryAddress ? " · Temp." : ""}
                            </p>
                          ) : (
                            <p className="text-xs text-amber-700">
                              Endereço pendente
                            </p>
                          )}
                        </div>
                      ) : null}
                    </div>
                  )}
                </div>

                <div className="mt-4 min-h-0 flex-1 space-y-4 overflow-y-auto overscroll-contain pr-1">
                  {cart.length === 0 && (
                    <p className="py-8 text-center text-sm text-gray-500">
                      Nenhum produto adicionado.
                    </p>
                  )}

                  {cart.map((item) => (
                    <div
                      key={item.id}
                      className="border-b border-gray-100 pb-4"
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div>
                          <p className="font-medium text-gray-900">
                            {item.product.name}
                          </p>

                          <p className="text-xs text-gray-500">
                            {getTypeLabel(item.product.type)}
                          </p>

                          <p className="text-sm text-gray-500">
                            {currency.format(
                              getEffectiveUnitPrice(
                                item.product,
                                item.selections,
                                item.selectedAlternatives,
                              ),
                            )}
                          </p>
                        </div>

                        <div className="flex shrink-0 flex-col items-end gap-2">
                          {hasCompositionChoices(item.product) ? (
                            <button
                              type="button"
                              onClick={() => setCompositionItemId(item.id)}
                              className={`rounded-lg border px-3 py-2 text-sm font-semibold transition ${isCompositionIncomplete(item)
                                ? "border-slate-200 bg-white text-slate-700 hover:border-indigo-400 hover:text-indigo-700"
                                : "border-indigo-600 bg-indigo-600 text-white hover:bg-indigo-700"
                                }`}
                            >
                              {item.product.type === "COMBO"
                                ? "Montar combo"
                                : "Montar dose"}
                            </button>
                          ) : null}

                          <button
                            type="button"
                            onClick={() => removeProduct(item.id)}
                            disabled={isSaleAwaitingConfirmation}
                            className="text-sm text-red-600 hover:underline"
                          >
                            Remover
                          </button>
                        </div>
                      </div>

                      {hasCompositionChoices(item.product) ? (
                        <div className="mt-3 space-y-3">
                          {isCompositionIncomplete(item) ? (
                            <p className="text-xs font-medium text-amber-700">
                              {getCompositionSummary(item)
                                ? `${getCompositionSummary(item)} · escolhas pendentes`
                                : "Clique em montar para escolher as opções."}
                            </p>
                          ) : (
                            <p className="text-xs text-slate-600">
                              {getCompositionSummary(item) || "Sem escolhas adicionais."}
                            </p>
                          )}

                          {compositionItemId === item.id && (
                            <CompositionSetupModal
                              title={
                                item.product.type === "COMBO"
                                  ? "Montar combo"
                                  : "Montar dose"
                              }
                              productName={item.product.name}
                              priceLabel={currency.format(
                                getEffectiveUnitPrice(
                                  item.product,
                                  item.selections,
                                  item.selectedAlternatives,
                                ),
                              )}
                              isComplete={!isCompositionIncomplete(item)}
                              onClose={() => setCompositionItemId(null)}
                            >
                              {item.product.type === "COMBO" && (
                                <p className="text-xs text-gray-500">
                                  Escolha uma única alternativa de preço. Os
                                  complementos podem ser selecionados separadamente.
                                </p>
                              )}
                              {item.product.type === "FRACTIONAL" && (
                                <p className="text-xs text-gray-500">
                                  Escolha os grupos e opções desejados. O preço é
                                  atualizado conforme as escolhas.
                                </p>
                              )}

                              {(() => {
                                const preset = buildRedBullTradicionalPreset(
                                  item.product,
                                );
                                if (!preset) return null;
                                return (
                                  <button
                                    type="button"
                                    disabled={isSaleAwaitingConfirmation}
                                    onClick={() => {
                                      const nextItem: CartItem = {
                                        ...item,
                                        selectedAlternatives:
                                          preset.selectedAlternatives,
                                        selections: preset.selections,
                                      };
                                      setCart((current) =>
                                        current.map((cartItem) =>
                                          cartItem.id === item.id
                                            ? nextItem
                                            : cartItem,
                                        ),
                                      );
                                      if (!isCompositionIncomplete(nextItem)) {
                                        setCompositionItemId(null);
                                      }
                                    }}
                                    className="flex w-full items-center justify-between gap-3 rounded-xl border border-emerald-300 bg-emerald-50 px-4 py-3 text-left transition hover:bg-emerald-100 disabled:opacity-50"
                                  >
                                    <div className="min-w-0">
                                      <p className="text-sm font-semibold text-emerald-900">
                                        Red Bull Tradicional
                                      </p>
                                      <p className="truncate text-xs text-emerald-700">
                                        {preset.summary}
                                      </p>
                                    </div>
                                    <span className="shrink-0 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white">
                                      Montar rápido
                                    </span>
                                  </button>
                                );
                              })()}

                              {item.product.composition?.groups.map((group) => {
                                const alternatives = group.alternatives ?? [];
                                const selectedAlternativeId =
                                  item.selectedAlternatives[group.id] ??
                                  item.selections.find(
                                    (selection) => selection.groupId === group.id,
                                  )?.alternativeId ??
                                  (alternatives.length === 1
                                    ? alternatives[0].id
                                    : "");
                                const selectedAlternative = alternatives.find(
                                  (alternative) =>
                                    alternative.id === selectedAlternativeId,
                                );
                                const exclusiveChoice =
                                  item.product.type === "FRACTIONAL" ||
                                  group.kind === "PRICE_VARIANT";

                                if (exclusiveChoice) {
                                  return (
                                    <div key={group.id} className="space-y-2">
                                      {alternatives.length > 1 && (
                                        <>
                                          <label
                                            htmlFor={`${item.id}-${group.id}`}
                                            className="mb-1 block text-sm font-medium text-gray-700"
                                          >
                                            {group.name}
                                            {group.required ? " *" : " (opcional)"}
                                          </label>
                                          <select
                                            id={`${item.id}-${group.id}`}
                                            value={selectedAlternativeId}
                                            disabled={isSaleAwaitingConfirmation}
                                            onChange={(event) =>
                                              selectComboAlternative(
                                                item.id,
                                                group.id,
                                                event.target.value,
                                              )
                                            }
                                            className="w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm outline-none focus:border-blue-500"
                                          >
                                            <option value="">
                                              {group.required
                                                ? "Selecione uma alternativa..."
                                                : "Não adicionar"}
                                            </option>
                                            {alternatives.map((alternative) => (
                                              <option
                                                key={alternative.id}
                                                value={alternative.id}
                                              >
                                                {alternative.name} — acréscimo{" "}
                                                {currency.format(
                                                  Number(
                                                    alternative.priceAdjustment,
                                                  ),
                                                )}
                                              </option>
                                            ))}
                                          </select>
                                        </>
                                      )}

                                      {selectedAlternative && (
                                        <ComboChoiceField
                                          id={`${item.id}-${group.id}-${selectedAlternative.id}`}
                                          groupId={group.id}
                                          alternativeId={selectedAlternative.id}
                                          groupName={
                                            alternatives.length > 1
                                              ? selectedAlternative.name
                                              : group.name
                                          }
                                          alternative={selectedAlternative}
                                          required={group.required}
                                          selections={item.selections}
                                          disabled={isSaleAwaitingConfirmation}
                                          onChange={(optionId, quantity) =>
                                            setComboChoiceQuantity(
                                              item.id,
                                              group.id,
                                              selectedAlternative.id,
                                              optionId,
                                              quantity,
                                            )
                                          }
                                        />
                                      )}
                                    </div>
                                  );
                                }

                                return (
                                  <div key={group.id} className="space-y-2">
                                    <p className="text-sm font-medium text-gray-700">
                                      {group.name}
                                    </p>
                                    {alternatives.map((alternative) => (
                                      <ComboChoiceField
                                        key={alternative.id}
                                        id={`${item.id}-${group.id}-${alternative.id}`}
                                        groupId={group.id}
                                        alternativeId={alternative.id}
                                        groupName={
                                          alternatives.length > 1
                                            ? `${group.name} — ${alternative.name}`
                                            : group.name
                                        }
                                        alternative={alternative}
                                        required={alternative.required}
                                        selections={item.selections}
                                        disabled={isSaleAwaitingConfirmation}
                                        onChange={(optionId, quantity) =>
                                          setComboChoiceQuantity(
                                            item.id,
                                            group.id,
                                            alternative.id,
                                            optionId,
                                            quantity,
                                          )
                                        }
                                      />
                                    ))}
                                  </div>
                                );
                              })}

                              {!item.product.composition && (
                                <p className="text-sm text-red-600">
                                  Este produto não possui composição cadastrada.
                                </p>
                              )}
                            </CompositionSetupModal>
                          )}

                          <div className="flex items-center gap-3 pt-1">
                            <button
                              type="button"
                              disabled={isSaleAwaitingConfirmation}
                              onClick={() =>
                                changeQuantity(item.id, item.quantity - 1)
                              }
                              className="h-8 w-8 rounded border border-gray-300"
                              aria-label="Diminuir quantidade"
                            >
                              −
                            </button>

                            <span className="min-w-8 text-center font-medium">
                              {item.quantity}
                            </span>

                            <button
                              type="button"
                              onClick={() =>
                                changeQuantity(item.id, item.quantity + 1)
                              }
                              disabled={
                                (Number(item.product.stock) > 0 &&
                                  item.quantity >=
                                  Number(item.product.stock)) ||
                                isSaleAwaitingConfirmation
                              }
                              className="h-8 w-8 rounded border border-gray-300 disabled:opacity-40"
                              aria-label="Aumentar quantidade"
                            >
                              +
                            </button>

                            <span className="ml-auto font-semibold">
                              {currency.format(
                                getEffectiveUnitPrice(
                                  item.product,
                                  item.selections,
                                  item.selectedAlternatives,
                                ) *
                                item.quantity,
                              )}
                            </span>
                          </div>
                        </div>
                      ) : (
                        <div className="mt-3 flex items-center gap-3">
                          <button
                            type="button"
                            disabled={isSaleAwaitingConfirmation}
                            onClick={() =>
                              changeQuantity(item.id, item.quantity - 1)
                            }
                            className="h-8 w-8 rounded border border-gray-300"
                            aria-label="Diminuir quantidade"
                          >
                            −
                          </button>

                          <span className="min-w-8 text-center font-medium">
                            {item.quantity}
                          </span>

                          <button
                            type="button"
                            onClick={() =>
                              changeQuantity(item.id, item.quantity + 1)
                            }
                            disabled={
                              (!item.product.canOpenFromPackaging &&
                                item.quantity >= Number(item.product.stock)) ||
                              isSaleAwaitingConfirmation
                            }
                            className="h-8 w-8 rounded border border-gray-300 disabled:opacity-40"
                            aria-label="Aumentar quantidade"
                          >
                            +
                          </button>

                          <span className="ml-auto font-semibold">
                            {currency.format(
                              getEffectiveUnitPrice(
                                item.product,
                                item.selections,
                                item.selectedAlternatives,
                              ) *
                              item.quantity,
                            )}
                          </span>
                        </div>
                      )}
                    </div>
                  ))}
                </div>

                <div className="mt-4 shrink-0 space-y-4 border-t border-gray-200 pt-4">
                  <div className="space-y-2">
                    {isDelivery && (
                      <>
                        <div className="flex items-center justify-between text-sm text-gray-600">
                          <span>Produtos</span>
                          <span>{currency.format(itemsTotal)}</span>
                        </div>
                        <div className="flex items-center justify-between text-sm text-gray-600">
                          <span>Taxa de entrega</span>
                          <span>{currency.format(deliveryFeeAmount)}</span>
                        </div>
                      </>
                    )}

                    <div className="flex items-center justify-between">
                      <span className="font-medium text-gray-600">Total</span>

                      <span className="text-2xl font-bold text-gray-900">
                        {currency.format(total)}
                      </span>
                    </div>
                  </div>

                  {hasIncompleteComposition && (
                    <p className="text-sm text-amber-700">
                      Configure todas as opções obrigatórias das doses antes de
                      ir para o pagamento.
                    </p>
                  )}

                  {isDelivery && !currentDeliveryAddress && (
                    <p className="text-sm text-amber-700">
                      Informe um endereço de entrega antes de pagar.
                    </p>
                  )}

                  <div className={isDelivery ? "grid grid-cols-2 gap-2" : ""}>
                    {isDelivery && (
                      <button
                        type="button"
                        disabled={
                          cart.length === 0 ||
                          isPending ||
                          savingDraft ||
                          isSaleAwaitingConfirmation
                        }
                        onClick={async () => {
                          setSavingDraft(true);
                          try {
                            const result = await saveDeliveryDraft({
                              id: editingDraftId,
                              customerId: selectedCustomerId || null,
                              customerName: selectedCustomer?.name ?? null,
                              customerPhone: selectedCustomer?.phone ?? null,
                              selectedAddressId: selectedAddressId || null,
                              temporaryAddress,
                              items: cart,
                            });

                            if (!result.success) {
                              showToast(result.error, "error");
                              return;
                            }

                            setCart([]);
                            setEditingDraftId(null);
                            setSelectedCustomerId("");
                            setSelectedAddressId("");
                            setCustomerSearch("");
                            setTemporaryAddress(null);
                            setIsDelivery(false);
                            setDeliveryPayments([]);
                            setShowCustomerSection(false);
                            showToast("Rascunho de entrega salvo!", "success");
                            setActiveView("DELIVERIES");
                            router.refresh();
                          } finally {
                            setSavingDraft(false);
                          }
                        }}
                        className="w-full rounded-lg border border-amber-300 bg-amber-50 px-3 py-3 text-sm font-semibold text-amber-900 transition hover:bg-amber-100 disabled:cursor-not-allowed disabled:opacity-50"
                      >
                        {savingDraft
                          ? "Salvando..."
                          : editingDraftId
                            ? "Salvar rascunho"
                            : "Criar rascunho"}
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => setShowPaymentModal(true)}
                      disabled={
                        cart.length === 0 ||
                        isPending ||
                        hasIncompleteComposition ||
                        isSaleAwaitingConfirmation ||
                        (isDelivery &&
                          (!selectedCustomerId || !currentDeliveryAddress))
                      }
                      className="w-full rounded-lg bg-blue-600 px-4 py-3 font-semibold text-white transition hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      Ir para pagamento (F2)
                    </button>
                  </div>
                </div>
              </aside>
            </div>
          ) : null
        ) : (
          <DeliveriesTab
            deliveries={deliveries}
            motoboys={motoboys}
            cashRegisterId={cashRegisterId}
            drafts={deliveryDrafts}
            isDraftFeePending={isDraftFeePending}
            onEditDraft={(draft) => {
              setCart(draft.items as CartItem[]);
              setEditingDraftId(draft.id);
              setIsDelivery(true);
              setShowCustomerSection(true);
              setSelectedCustomerId(draft.customerId ?? "");
              setSelectedAddressId(draft.selectedAddressId ?? "");
              setCustomerSearch(
                draft.customerName
                  ? `${draft.customerName}${draft.customerPhone ? ` — ${draft.customerPhone}` : ""}`
                  : "",
              );
              setTemporaryAddress(
                (draft.temporaryAddress as DeliveryAddress | null) ?? null,
              );
              setDeliveryPayments([]);
              setActiveView("SALES");
              if (isDraftFeePending(draft)) {
                setShowDeliverySetupModal(true);
                showToast("Rascunho carregado. Defina a taxa de entrega.");
                return;
              }
              showToast(
                "Rascunho carregado no carrinho. Edite e finalize quando estiver pronto.",
                "success",
              );
            }}
            onDeleteDraft={async (draftId) => {
              const result = await deleteDeliveryDraft(draftId);
              if (!result.success) {
                showToast(result.error, "error");
                return;
              }
              if (editingDraftId === draftId) {
                setEditingDraftId(null);
              }
              showToast("Rascunho excluído.", "success");
              router.refresh();
            }}
          />
        )}
      </div>
    </main>
  );
}
