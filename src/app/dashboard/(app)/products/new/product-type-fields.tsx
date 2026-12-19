"use client";

import { useState } from "react";

import {
  FixedConsumptionField,
  buildFixedConsumptionRows,
  type FixedConsumptionInitial,
  type FixedConsumptionRow,
} from "../fixed-consumption-field";
import { SearchableProductSelect } from "../searchable-product-select";

type ProductOption = {
  id: string;
  name: string;
};

type CompositionAlternativeInitial = {
  surchargeGroupId: string;
  priceAdjustment: number | string;
  options: {
    surchargeOptionId: string;
    productId: string;
    name: string;
    unit: "UNIT" | "ML" | "GRAM";
    isBottle?: boolean;
    quantity: number | string;
  }[];
};

type CompositionGroupInitial = {
  name: string;
  kind?: "NORMAL" | "BASE" | "PRICE_VARIANT" | "ADD_ON";
  pricingKey?: string;
  required: boolean;
  total?: number;
  alternatives?: CompositionAlternativeInitial[];
};

type ComboItemInitial = {
  componentProductId: string;
  quantity: number | string;
};

type ComboChoiceOptionInitial = {
  componentProductId: string;
  componentName?: string;
  quantity: number | string;
};

type ComboChoiceAlternativeInitial = {
  name: string;
  surchargeGroupId?: string;
  priceAdjustment?: number | string;
  required: boolean;
  total?: number;
  options: ComboChoiceOptionInitial[];
};

type ComboChoiceGroupInitial = {
  name: string;
  kind: "PRICE_VARIANT" | "ADD_ON";
  alternatives: ComboChoiceAlternativeInitial[];
};

type SurchargeGroupOption = {
  id: string;
  productId: string;
  name: string;
  unit: "UNIT" | "ML" | "GRAM";
  isBottle: boolean;
  active: boolean;
  priceSurcharge: string;
};

type SurchargeGroup = {
  id: string;
  name: string;
  active: boolean;
  options: SurchargeGroupOption[];
};

type ProductTypeFieldsInitial = {
  type?: string;
  packagingMode?: string;
  unit?: "UNIT" | "ML" | "GRAM";
  packagingName?: string;
  packagingConversionFactor?: string;
  minStock?: string;
  initialStock?: string;
  initialOpenQuantity?: string;
  packagingSources?: {
    parentProductId: string;
    parentProductName: string;
    quantity: string;
  }[];
  packagingChildProductId?: string;
  packagingChildProductName?: string;
  packagingChildQuantity?: string;
  compositionGroups?: CompositionGroupInitial[];
  fixedConsumptions?: FixedConsumptionInitial[];
  comboItems?: ComboItemInitial[];
  comboChoiceGroups?: ComboChoiceGroupInitial[];
  comboItemNames?: Record<string, string>;
};

type Props = {
  products: ProductOption[];
  surchargeGroups: SurchargeGroup[];
  packagingChildProducts: ProductOption[];
  packagingParentProducts: ProductOption[];
  initial?: ProductTypeFieldsInitial;
  /** Quantidades iniciais só em produto novo / aprovação. Edição usa a página Estoque. */
  showInitialQuantities?: boolean;
  /** Em edição, exclui o próprio produto das buscas de vínculo. */
  excludeProductId?: string;
  onTypeChange?: (type: string) => void;
};

const currencyFormat = new Intl.NumberFormat("pt-BR", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

type CompositionAlternativeOptionState = {
  id: number;
  surchargeOptionId: string;
  productId: string;
  name: string;
  unit: "UNIT" | "ML" | "GRAM";
  isBottle: boolean;
  quantity: string;
};

type CompositionAlternativeState = {
  id: number;
  surchargeGroupId: string;
  priceAdjustment: string;
  bottleConsumptionMl: string;
  options: CompositionAlternativeOptionState[];
};

type CompositionGroupState = {
  id: number;
  name: string;
  kind: "BASE" | "PRICE_VARIANT" | "ADD_ON";
  pricingKey: string;
  rule: DoseChoiceRule;
  total: string;
  alternatives: CompositionAlternativeState[];
};

type ComboRowState = {
  id: number;
  componentProductId: string;
  quantity: string;
};

type PackagingSourceState = {
  id: number;
  parentProductId: string;
  parentProductName: string;
  quantity: string;
};

type DoseChoiceRule = "REQUIRED" | "OPTIONAL";

type ComboChoiceOptionState = {
  id: number;
  componentProductId: string;
  componentName: string;
  quantity: string;
};

type ComboChoiceAlternativeState = {
  id: number;
  name: string;
  surchargeGroupId: string;
  priceAdjustment: string;
  required: boolean;
  total: string;
  options: ComboChoiceOptionState[];
};

type ComboChoiceGroupState = {
  id: number;
  name: string;
  kind: "PRICE_VARIANT" | "ADD_ON";
  alternatives: ComboChoiceAlternativeState[];
};

function buildInitialComboChoiceGroups(
  groups?: ComboChoiceGroupInitial[],
): ComboChoiceGroupState[] {
  if (!groups) {
    return [];
  }

  return groups.map((group, groupIndex) => ({
    id: groupIndex,
    name: group.name,
    kind: group.kind,
    alternatives: group.alternatives.map((alternative, alternativeIndex) => {
      const alternativeId = groupIndex * 100000 + alternativeIndex * 1000;

      return {
        id: alternativeId,
        name: alternative.name,
        surchargeGroupId: alternative.surchargeGroupId ?? "",
        priceAdjustment: String(alternative.priceAdjustment ?? "0"),
        required: alternative.required,
        total: String(alternative.total ?? 1),
        options:
          alternative.options.length > 0
            ? alternative.options.map((option, optionIndex) => ({
                id: alternativeId + optionIndex,
                componentProductId: option.componentProductId,
                componentName: option.componentName ?? "",
                quantity: String(option.quantity ?? "1"),
              }))
            : [
                {
                  id: alternativeId,
                  componentProductId: "",
                  componentName: "",
                  quantity: "1",
                },
              ],
      };
    }),
  }));
}

const unitLabels = {
  UNIT: "Unidade",
  ML: "Mililitros (ml)",
  GRAM: "Gramas (g)",
};

function getSharedBottleConsumption(
  options: { isBottle?: boolean; quantity: number | string }[],
) {
  const quantities = options
    .filter((option) => option.isBottle)
    .map((option) => String(option.quantity));

  if (
    quantities.length === 0 ||
    quantities.some((quantity) => quantity !== quantities[0])
  ) {
    return "";
  }

  return quantities[0];
}

function buildInitialCompositionGroups(
  groups?: CompositionGroupInitial[],
): CompositionGroupState[] {
  if (!groups || groups.length === 0) {
    return [];
  }

  return groups.map((group, groupIndex) => ({
    id: groupIndex,
    name: group.name,
    kind:
      group.kind === "BASE"
        ? "BASE"
        : group.kind === "ADD_ON"
          ? "ADD_ON"
          : "PRICE_VARIANT",
    pricingKey: group.pricingKey ?? `group-${groupIndex}`,
    rule: group.required ? "REQUIRED" : "OPTIONAL",
    total: group.kind === "BASE" ? "1" : String(group.total ?? 1),
    alternatives: (group.alternatives ?? []).map(
      (alternative, alternativeIndex) => ({
        id: groupIndex * 100000 + alternativeIndex * 1000,
        surchargeGroupId: alternative.surchargeGroupId,
        priceAdjustment: String(alternative.priceAdjustment ?? "0"),
        bottleConsumptionMl: getSharedBottleConsumption(
          alternative.options,
        ),
        options: alternative.options.map((option, optionIndex) => ({
          id: groupIndex * 100000 + alternativeIndex * 1000 + optionIndex,
          surchargeOptionId: option.surchargeOptionId,
          productId: option.productId,
          name: option.name,
          unit: option.unit,
          isBottle: Boolean(option.isBottle),
          quantity: String(option.quantity ?? "1"),
        })),
      }),
    ),
  }));
}

function buildInitialComboRows(items?: ComboItemInitial[]): ComboRowState[] {
  if (!items || items.length === 0) {
    return [{ id: 0, componentProductId: "", quantity: "1" }];
  }

  return items.map((item, index) => ({
    id: index,
    componentProductId: item.componentProductId,
    quantity: String(item.quantity ?? "1"),
  }));
}

export function ProductTypeFields({
  products,
  surchargeGroups,
  packagingChildProducts,
  packagingParentProducts,
  initial,
  showInitialQuantities = true,
  excludeProductId,
  onTypeChange,
}: Props) {
  const [type, setType] = useState(initial?.type ?? "STANDARD");
  const [packagingMode, setPackagingMode] = useState(
    initial?.packagingMode ?? "NONE",
  );
  const [unit, setUnit] = useState<"UNIT" | "ML" | "GRAM">(
    initial?.unit ?? "UNIT",
  );

  function changeType(value: string) {
    setType(value);
    onTypeChange?.(value);
  }

  const [comboRows, setComboRows] = useState<ComboRowState[]>(() =>
    buildInitialComboRows(initial?.comboItems),
  );
  const [nextId, setNextId] = useState(1000);
  const [comboChoiceGroups, setComboChoiceGroups] = useState<
    ComboChoiceGroupState[]
  >(() => buildInitialComboChoiceGroups(initial?.comboChoiceGroups));

  const [packagingSources, setPackagingSources] = useState<
    PackagingSourceState[]
  >(() =>
    (initial?.packagingSources ?? []).map((source, index) => ({
      id: index,
      ...source,
    })),
  );
  const [packagingChildProductId, setPackagingChildProductId] = useState(
    initial?.packagingChildProductId ?? "",
  );
  const [packagingChildQuantity, setPackagingChildQuantity] = useState(
    initial?.packagingChildQuantity ?? "",
  );

  const [compositionGroups, setCompositionGroups] = useState<
    CompositionGroupState[]
  >(() => buildInitialCompositionGroups(initial?.compositionGroups));

  const [fixedConsumptions, setFixedConsumptions] = useState<
    FixedConsumptionRow[]
  >(() => buildFixedConsumptionRows(initial?.fixedConsumptions));
  function addComboRow() {
    const id = nextId;
    setNextId((current) => current + 1);
    setComboRows((rows) => [
      ...rows,
      { id, componentProductId: "", quantity: "1" },
    ]);
  }

  function removeComboRow(rowId: number) {
    setComboRows((rows) => rows.filter((row) => row.id !== rowId));
  }

  function updateComboRow(
    rowId: number,
    field: "componentProductId" | "quantity",
    value: string,
  ) {
    setComboRows((rows) =>
      rows.map((row) =>
        row.id === rowId ? { ...row, [field]: value } : row,
      ),
    );
  }

  function addComboChoiceGroup() {
    const id = nextId;
    setNextId((current) => current + 1);
    setComboChoiceGroups((groups) => [
      ...groups,
      {
        id,
        name: "",
        kind: "PRICE_VARIANT" as const,
        alternatives: [
          {
            id: id + 100000,
            name: "",
            surchargeGroupId: "",
            priceAdjustment: "0",
            required: false,
            total: "1",
            options: [],
          },
        ],
      },
    ]);
  }

  function removeComboChoiceGroup(groupId: number) {
    setComboChoiceGroups((groups) =>
      groups.filter((group) => group.id !== groupId),
    );
  }

  function updateComboChoiceGroup(
    groupId: number,
    changes: Partial<
      Pick<ComboChoiceGroupState, "name" | "kind">
    >,
  ) {
    setComboChoiceGroups((groups) =>
      groups.map((group) =>
        group.id === groupId
          ? {
              ...group,
              ...changes,
              alternatives:
                changes.kind === "ADD_ON"
                  ? group.alternatives.map((alternative) => ({
                      ...alternative,
                      required: false,
                    }))
                  : group.alternatives,
            }
          : group,
      ),
    );
  }

  function addComboChoiceAlternative(groupId: number) {
    const id = nextId + 200000;
    setNextId((current) => current + 1);
    setComboChoiceGroups((groups) =>
      groups.map((group) =>
        group.id === groupId
          ? {
              ...group,
              alternatives: [
                ...group.alternatives,
                {
                  id,
                  name: "",
                  surchargeGroupId: "",
                  priceAdjustment: "0",
                  required: group.kind === "ADD_ON",
                  total: "1",
                  options: [],
                },
              ],
            }
          : group,
      ),
    );
  }

  function removeComboChoiceAlternative(
    groupId: number,
    alternativeId: number,
  ) {
    setComboChoiceGroups((groups) =>
      groups.map((group) =>
        group.id === groupId
          ? {
              ...group,
              alternatives: group.alternatives.filter(
                (alternative) => alternative.id !== alternativeId,
              ),
            }
          : group,
      ),
    );
  }

  function updateComboChoiceAlternative(
    groupId: number,
    alternativeId: number,
    changes: Partial<
      Pick<
        ComboChoiceAlternativeState,
        | "name"
        | "surchargeGroupId"
        | "priceAdjustment"
        | "required"
        | "total"
      >
    >,
  ) {
    setComboChoiceGroups((groups) =>
      groups.map((group) =>
        group.id === groupId
          ? {
              ...group,
              alternatives: group.alternatives.map((alternative) =>
                alternative.id === alternativeId
                  ? { ...alternative, ...changes }
                  : alternative,
              ),
            }
          : group,
      ),
    );
  }

  function setComboChoiceSurchargeGroup(
    groupId: number,
    alternativeId: number,
    surchargeGroupId: string,
  ) {
    const selectedGroup = surchargeGroups.find(
      (group) => group.id === surchargeGroupId,
    );
    const baseId = nextId + 600000;
    setNextId((current) => current + (selectedGroup?.options.length ?? 0) + 1);
    setComboChoiceGroups((groups) =>
      groups.map((group) =>
        group.id === groupId
          ? {
              ...group,
              alternatives: group.alternatives.map((alternative) => {
                if (alternative.id !== alternativeId) return alternative;
                const existing = new Map(
                  alternative.options.map((option) => [
                    option.componentProductId,
                    option,
                  ]),
                );

                return {
                  ...alternative,
                  name: selectedGroup?.name ?? "",
                  surchargeGroupId,
                  options: (selectedGroup?.options ?? [])
                    .filter((option) => option.active)
                    .map((option, index) => ({
                      id:
                        existing.get(option.productId)?.id ?? baseId + index,
                      componentProductId: option.productId,
                      componentName: option.name,
                      quantity:
                        existing.get(option.productId)?.quantity ?? "1",
                    })),
                };
              }),
            }
          : group,
      ),
    );
  }

  function changePackagingMode(value: string) {
    setPackagingMode(value);

    // Embalado (CHILD) sempre opera em unidades; demais modos mantêm a unidade atual.
    if (value === "CHILD") {
      setUnit("UNIT");
    }
  }

  function addPackagingSource() {
    const id = nextId + 800000;
    setNextId((current) => current + 1);
    setPackagingSources((sources) => [
      ...sources,
      {
        id,
        parentProductId: "",
        parentProductName: "",
        quantity: "",
      },
    ]);
  }

  function updatePackagingSource(
    sourceId: number,
    changes: Partial<Pick<PackagingSourceState, "parentProductId" | "parentProductName" | "quantity">>,
  ) {
    setPackagingSources((sources) =>
      sources.map((source) =>
        source.id === sourceId ? { ...source, ...changes } : source,
      ),
    );
  }

  function addCompositionGroup() {
    const id = nextId;

    setNextId((current) => current + 1);

    setCompositionGroups((groups) => [
      ...groups,
      {
        id,
        name: "",
        kind: "PRICE_VARIANT" as const,
        pricingKey: crypto.randomUUID(),
        rule: "REQUIRED" as const,
        total: "1",
        alternatives: [
          {
            id: id + 300000,
            surchargeGroupId: "",
            priceAdjustment: "0",
            bottleConsumptionMl: "",
            options: [],
          },
        ],
      },
    ]);
  }

  function removeCompositionGroup(groupId: number) {
    setCompositionGroups((groups) =>
      groups.filter((group) => group.id !== groupId),
    );
  }

  function addCompositionAlternative(groupId: number) {
    const id = nextId + 300000;
    setNextId((current) => current + 1);
    setCompositionGroups((groups) =>
      groups.map((group) =>
        group.id === groupId
          ? {
              ...group,
              alternatives: [
                ...group.alternatives,
                {
                  id,
                  surchargeGroupId: "",
                  priceAdjustment: "0",
                  bottleConsumptionMl: "",
                  options: [],
                },
              ],
            }
          : group,
      ),
    );
  }

  function removeCompositionAlternative(groupId: number, alternativeId: number) {
    setCompositionGroups((groups) =>
      groups.map((group) =>
        group.id === groupId
          ? {
              ...group,
              alternatives: group.alternatives.filter(
                (alternative) => alternative.id !== alternativeId,
              ),
            }
          : group,
      ),
    );
  }

  function setCompositionSurchargeGroup(
    groupId: number,
    alternativeId: number,
    surchargeGroupId: string,
  ) {
    const selectedGroup = surchargeGroups.find(
      (group) => group.id === surchargeGroupId,
    );
    const baseId = nextId + 700000;
    setNextId((current) => current + (selectedGroup?.options.length ?? 0) + 1);
    setCompositionGroups((groups) =>
      groups.map((group) =>
        group.id === groupId
          ? {
              ...group,
              alternatives: group.alternatives.map((alternative) => {
                if (alternative.id !== alternativeId) return alternative;
                const existing = new Map(
                  alternative.options.map((option) => [
                    option.surchargeOptionId,
                    option,
                  ]),
                );

                return {
                  ...alternative,
                  surchargeGroupId,
                  bottleConsumptionMl:
                    surchargeGroupId === alternative.surchargeGroupId
                      ? alternative.bottleConsumptionMl
                      : "",
                  options: (selectedGroup?.options ?? [])
                    .filter((option) => option.active)
                    .map((option, index) => ({
                      id:
                        existing.get(option.id)?.id ?? baseId + index,
                      surchargeOptionId: option.id,
                      productId: option.productId,
                      name: option.name,
                      unit: option.unit,
                      isBottle: option.isBottle,
                      quantity:
                        existing.get(option.id)?.quantity ?? "1",
                    })),
                };
              }),
            }
          : group,
      ),
    );
  }

  function updateCompositionAlternativePrice(
    groupId: number,
    alternativeId: number,
    priceAdjustment: string,
  ) {
    setCompositionGroups((groups) =>
      groups.map((group) =>
        group.id === groupId
          ? {
              ...group,
              alternatives: group.alternatives.map((alternative) =>
                alternative.id === alternativeId
                  ? { ...alternative, priceAdjustment }
                  : alternative,
              ),
            }
          : group,
      ),
    );
  }

  function updateCompositionBottleConsumption(
    groupId: number,
    alternativeId: number,
    bottleConsumptionMl: string,
  ) {
    setCompositionGroups((groups) =>
      groups.map((group) =>
        group.id === groupId
          ? {
              ...group,
              alternatives: group.alternatives.map((alternative) =>
                alternative.id === alternativeId
                  ? { ...alternative, bottleConsumptionMl }
                  : alternative,
              ),
            }
          : group,
      ),
    );
  }

  function updateCompositionConsumption(
    groupId: number,
    alternativeId: number,
    surchargeOptionId: string,
    quantity: string,
  ) {
    setCompositionGroups((groups) =>
      groups.map((group) =>
        group.id === groupId
          ? {
              ...group,
              alternatives: group.alternatives.map((alternative) =>
                alternative.id === alternativeId
                  ? {
                      ...alternative,
                      options: alternative.options.map((option) =>
                        option.surchargeOptionId === surchargeOptionId
                          ? { ...option, quantity }
                          : option,
                      ),
                    }
                  : alternative,
              ),
            }
          : group,
      ),
    );
  }

  function updateGroupName(groupId: number, name: string) {
    setCompositionGroups((groups) =>
      groups.map((group) =>
        group.id === groupId ? { ...group, name } : group,
      ),
    );
  }

  function updateGroupSettings(
    groupId: number,
    changes: Partial<
      Pick<CompositionGroupState, "rule" | "kind" | "total">
    >,
  ) {
    setCompositionGroups((groups) =>
      groups.map((group) => {
        if (group.id !== groupId) return group;
        const updated = { ...group, ...changes };
        if (changes.kind === "BASE") {
          updated.total = "1";
        }
        return updated;
      }),
    );
  }

  const compositionPayload = compositionGroups.map(
    (group, position) => ({
      name: group.name.trim(),
      kind: group.kind,
      pricingKey: group.pricingKey,
      minSelections: group.rule === "OPTIONAL" ? 0 : 1,
      maxSelections: group.kind === "BASE" ? 1 : Number(group.total),
      total: group.kind === "BASE" ? 1 : Number(group.total),
      position,
      options: [],
      alternatives: group.alternatives.map((alternative, alternativePosition) => ({
        surchargeGroupId: alternative.surchargeGroupId,
        priceAdjustment:
          group.kind === "ADD_ON"
            ? 0
            : Number(String(alternative.priceAdjustment).replace(",", ".")) || 0,
        position: alternativePosition,
        options: alternative.options.map((option, optionPosition) => ({
          surchargeOptionId: option.surchargeOptionId,
          quantity:
            option.unit === "UNIT"
              ? 1
              : option.isBottle
                ? Number(
                    String(alternative.bottleConsumptionMl).replace(",", "."),
                  )
                : option.quantity,
          position: optionPosition,
        })),
      })),
    }),
  );

  const comboChoicePayload = comboChoiceGroups.map((group, position) => ({
    name: group.name.trim(),
    kind: group.kind,
    position,
    alternatives: group.alternatives.map((alternative, alternativePosition) => ({
      name: alternative.name.trim(),
      surchargeGroupId: alternative.surchargeGroupId,
      priceAdjustment:
        group.kind === "PRICE_VARIANT"
          ? Number(String(alternative.priceAdjustment).replace(",", ".")) || 0
          : 0,
      minSelections:
        group.kind === "PRICE_VARIANT"
          ? Number(alternative.total)
          : alternative.required
            ? Number(alternative.total)
            : 0,
      maxSelections: Number(alternative.total),
      position: alternativePosition,
      options: alternative.options.map((option, optionPosition) => ({
        componentProductId: option.componentProductId,
        quantity: 1,
        position: optionPosition,
      })),
    })),
  }));

  return (
    <>
      <section>
        <h2 className="text-sm font-semibold uppercase tracking-wide text-slate-500">
          Classificação
        </h2>
        <p className="mt-1 text-sm text-slate-500">
          Tipo do produto, embalagem, dose ou combo.
        </p>

        <label className="mt-5 block text-sm font-medium">
          Tipo de produto
          <select
            name="type"
            value={type}
            onChange={(event) => changeType(event.target.value)}
            className="mt-2 w-full rounded-lg border border-slate-300 bg-white p-3"
          >
            <option value="STANDARD">Produto comum</option>
            <option value="SUPPLY">Descartável / insumo</option>
            <option value="FRACTIONAL">Dose</option>
            <option value="COMBO">Combo</option>
          </select>
        </label>

        <p className="mt-2 text-xs text-slate-500">
          Produtos comuns possuem estoque próprio. Doses consomem
          ingredientes. Combos consomem produtos componentes.
        </p>
      </section>

      {(type === "STANDARD" || type === "SUPPLY") && (
        <>
          <section className="border-t border-slate-100 pt-6">
            <h2 className="mb-2 font-bold">Configuração de estoque</h2>

            <label className="block text-sm font-medium">
              Tipo de controle de embalagem
              <select
                name="packagingMode"
                value={packagingMode}
                onChange={(event) =>
                  changePackagingMode(event.target.value)
                }
                className="mt-2 w-full rounded-lg border border-slate-300 bg-white p-3"
              >
                <option value="NONE">Sem embalagem / estoque direto</option>
                <option value="SELF">
                  Embalagem do próprio produto (ex.: whisky 1L)
                </option>
                <option value="CHILD">
                  Embalagens e embalados (ex.: fardo de latas)
                </option>
              </select>
            </label>

            <div className="mt-4">
              <label className="block text-sm font-medium">
                Unidade de controle
                <select
                  name={packagingMode === "CHILD" ? undefined : "unit"}
                  value={unit}
                  disabled={packagingMode === "CHILD"}
                  onChange={(event) =>
                    setUnit(event.target.value as "UNIT" | "ML" | "GRAM")
                  }
                  className="mt-2 w-full rounded-lg border border-slate-300 bg-white p-3 disabled:bg-slate-100"
                >
                  <option value="UNIT">Unidade</option>
                  <option value="ML">Mililitros (ml)</option>
                  <option value="GRAM">Gramas (g)</option>
                </select>

                {packagingMode === "CHILD" && (
                  <input type="hidden" name="unit" value="UNIT" />
                )}
              </label>
            </div>

            {packagingMode === "SELF" && (
              <div className="mt-4 grid gap-4 sm:grid-cols-2">
                <label className="text-sm font-medium">
                  Nome da embalagem *
                  <input
                    name="packagingName"
                    required
                    defaultValue={initial?.packagingName ?? ""}
                    placeholder="Ex.: Garrafa 1L"
                    className="mt-2 w-full rounded-lg border border-slate-300 p-3"
                  />
                </label>

                <label className="text-sm font-medium">
                  Quantidade por embalagem *
                  <input
                    name="packagingConversionFactor"
                    type="number"
                    min="1"
                    step="1"
                    required
                    defaultValue={initial?.packagingConversionFactor ?? ""}
                    placeholder="Ex.: 1000"
                    className="mt-2 w-full rounded-lg border border-slate-300 p-3"
                  />
                </label>
              </div>
            )}

            {packagingMode === "CHILD" && (
              <div className="mt-4 rounded-lg border border-blue-200 bg-blue-50 p-4">
                <h3 className="font-semibold text-blue-900">
                  Origens do produto
                </h3>

                <p className="mt-1 text-sm text-blue-800">
                  Adicione cada embalagem que pode gerar este produto. Cada
                  origem pode ter seu próprio fator de conversão.
                </p>

                <div className="mt-4 space-y-3">
                  {packagingSources.map((source, index) => (
                    <div
                      key={source.id}
                      className="rounded-lg border border-blue-200 bg-white p-3"
                    >
                      <SearchableProductSelect
                        name="packagingParentProductId"
                        label={`Produto de origem ${index + 1}`}
                        kind="packaging-parent"
                        value={source.parentProductId}
                        excludeProductId={excludeProductId}
                        initialLabel={
                          packagingParentProducts.find(
                            (product) => product.id === source.parentProductId,
                          )?.name ?? source.parentProductName
                        }
                        emptyOptionLabel="Selecione um produto de origem"
                        placeholder="Digite para buscar a embalagem..."
                        onChange={(next) => {
                          const selected = packagingParentProducts.find(
                            (product) => product.id === next,
                          );
                          updatePackagingSource(source.id, {
                            parentProductId: next,
                            parentProductName: selected?.name ?? "",
                            quantity: "",
                          });
                        }}
                      />

                      <label className="mt-3 block text-sm font-medium">
                        Quantidade gerada ao abrir esta embalagem
                        <input
                          name="packagingParentQuantity"
                          type="number"
                          min="1"
                          step="1"
                          required={Boolean(source.parentProductId)}
                          value={source.quantity}
                          onChange={(event) =>
                            updatePackagingSource(source.id, {
                              quantity: event.target.value,
                            })
                          }
                          placeholder="Ex.: 10"
                          className="mt-2 w-full rounded-lg border border-slate-300 p-3"
                        />
                      </label>

                      <button
                        type="button"
                        onClick={() =>
                          setPackagingSources((sources) =>
                            sources.filter((item) => item.id !== source.id),
                          )
                        }
                        className="mt-2 text-sm font-medium text-red-700 hover:underline"
                      >
                        Remover origem
                      </button>
                    </div>
                  ))}
                </div>

                <button
                  type="button"
                  onClick={addPackagingSource}
                  className="mt-3 rounded-lg border border-blue-300 px-3 py-2 text-sm font-semibold text-blue-900 hover:bg-blue-100"
                >
                  Adicionar origem
                </button>

                {packagingParentProducts.length === 0 && (
                  <p className="mt-3 text-sm text-amber-800">
                    Não existem produtos disponíveis como origem.
                  </p>
                )}
              </div>
            )}

            {packagingMode === "CHILD" && (
              <div className="mt-4 space-y-4 rounded-lg border border-emerald-200 bg-emerald-50 p-4">
                <div>
                  <h3 className="font-semibold text-emerald-900">
                    Conversão para outro produto
                  </h3>

                  <p className="mt-1 text-sm text-emerald-800">
                    Ao abrir esta embalagem, o sistema retirará uma unidade
                    deste produto e adicionará a quantidade informada ao
                    estoque do produto selecionado.
                  </p>
                </div>

                <SearchableProductSelect
                  key={`packaging-child-${packagingChildProductId}`}
                  name="packagingChildProductId"
                  label="Produto gerado pela embalagem"
                  kind="packaging-child"
                  value={packagingChildProductId}
                  excludeProductId={excludeProductId}
                  initialLabel={
                    packagingChildProducts.find(
                      (product) => product.id === packagingChildProductId,
                    )?.name ??
                    initial?.packagingChildProductName ??
                    ""
                  }
                  emptyOptionLabel="Não gera outro produto"
                  placeholder="Digite para buscar o produto gerado..."
                  onChange={(next) => {
                    setPackagingChildProductId(next);
                    if (!next) setPackagingChildQuantity("");
                  }}
                />

                {packagingChildProductId && (
                  <label className="block text-sm font-medium">
                    Quantidade gerada ao abrir *
                    <input
                      name="packagingChildQuantity"
                      type="number"
                      min="1"
                      step="1"
                      required
                      value={packagingChildQuantity}
                      onChange={(event) =>
                        setPackagingChildQuantity(event.target.value)
                      }
                      placeholder="Ex.: 20"
                      className="mt-2 w-full rounded-lg border border-slate-300 p-3"
                    />
                  </label>
                )}

                {packagingChildProducts.length === 0 && (
                  <p className="rounded-lg bg-amber-100 p-3 text-sm text-amber-900">
                    Não existem produtos disponíveis para conversão.
                    Cadastre primeiro o produto individual, com estoque
                    controlado em unidades.
                  </p>
                )}

                <p className="text-xs text-emerald-800">
                  Exemplo: 1 pacote gera 20 maços. Os dois produtos terão
                  saldos independentes.
                </p>
              </div>
            )}

            <p className="mt-3 text-xs text-slate-500">
              A conversão só acontece quando você registrar a abertura da
              embalagem. A venda direta do fardo não altera o estoque das
              latas.
            </p>
          </section>

          <section className="border-t border-slate-100 pt-6">
            <h2 className="mb-4 font-bold">
              {showInitialQuantities ? "Estoque inicial" : "Estoque mínimo"}
            </h2>

            <div className="grid gap-4 sm:grid-cols-2">
              <label className="text-sm font-medium">
                Estoque mínimo
                <input
                  name="minStock"
                  type="number"
                  min="0"
                  step="1"
                  defaultValue={initial?.minStock ?? "0"}
                  className="mt-2 w-full rounded-lg border border-slate-300 p-3"
                />
              </label>

              {showInitialQuantities ? (
                <>
                  <label className="text-sm font-medium">
                    {packagingMode === "SELF"
                      ? "Embalagens fechadas"
                      : packagingMode === "CHILD"
                        ? "Embalagens disponíveis"
                        : "Quantidade disponível"}
                    <input
                      key={`initial-stock-${packagingMode}-${initial?.initialStock ?? "0"}`}
                      name="initialStock"
                      type="number"
                      min="0"
                      step="1"
                      defaultValue={initial?.initialStock ?? "0"}
                      className="mt-2 w-full rounded-lg border border-slate-300 p-3"
                    />
                  </label>

                  {packagingMode === "SELF" ? (
                    <label className="text-sm font-medium sm:col-span-2">
                      Quantidade já aberta ({unitLabels[unit]})
                      <input
                        key={`initial-open-${unit}-${initial?.initialOpenQuantity ?? "0"}`}
                        name="initialOpenQuantity"
                        type="number"
                        min="0"
                        step="1"
                        defaultValue={initial?.initialOpenQuantity ?? "0"}
                        className="mt-2 w-full rounded-lg border border-slate-300 p-3"
                      />
                    </label>
                  ) : (
                    <input type="hidden" name="initialOpenQuantity" value="0" />
                  )}
                </>
              ) : null}
            </div>

            <p className="mt-3 text-xs text-slate-500">
              {showInitialQuantities
                ? "Para whisky, informe as garrafas fechadas e o líquido já aberto separadamente. Para fardos, informe somente a quantidade de fardos fechados. As latas avulsas ficam no estoque do produto individual."
                : "Entrada, perda e saldos físicos são controlados na página Estoque."}
            </p>
          </section>
        </>
      )}

      {type === "FRACTIONAL" && (
        <section className="border-t border-slate-100 pt-6">
          <FixedConsumptionField
            rows={fixedConsumptions}
            onChange={setFixedConsumptions}
            excludeProductId={excludeProductId}
          />

          <h2 className="mb-2 font-bold">Ficha técnica da dose</h2>

          <p className="mb-4 text-sm text-slate-500">
            Escolha os grupos cadastrados em Acréscimos e configure o consumo
            por dose. Defina também quantas opções poderão ser escolhidas no PDV.
          </p>

          <input
            type="hidden"
            name="compositionGroups"
            value={JSON.stringify(compositionPayload)}
          />

          <div className="space-y-5">
            {compositionGroups.map((group, groupIndex) => (
              <div
                key={group.id}
                className="rounded-xl border border-slate-200 p-4"
              >
                <div className="mb-4 flex items-center justify-between gap-3">
                  <h3 className="font-semibold">
                    Escolha {groupIndex + 1}
                  </h3>

                  <button
                    type="button"
                    onClick={() => removeCompositionGroup(group.id)}
                    disabled={compositionGroups.length === 1}
                    className="rounded-lg border border-red-200 px-3 py-2 text-xs font-medium text-red-600 disabled:opacity-40"
                  >
                    Remover grupo
                  </button>
                </div>

                <div className="grid gap-3 sm:grid-cols-2">
                  <label className="text-sm font-medium">
                    Nome do grupo *
                    <input
                      value={group.name}
                      onChange={(event) =>
                        updateGroupName(group.id, event.target.value)
                      }
                      required
                      placeholder="Ex.: Energético"
                      className="mt-2 w-full rounded-lg border border-slate-300 p-3"
                    />
                  </label>

                  <label className="text-sm font-medium">
                    Tipo do grupo
                    <select
                      value={group.kind}
                      onChange={(event) =>
                        updateGroupSettings(group.id, {
                          kind: event.target.value as
                            | "BASE"
                            | "PRICE_VARIANT"
                            | "ADD_ON",
                        })
                      }
                      className="mt-2 w-full rounded-lg border border-slate-300 bg-white p-3"
                    >
                      <option value="PRICE_VARIANT">
                        Variação que define preço
                      </option>
                      <option value="BASE">Grupo base</option>
                      <option value="ADD_ON">
                        Complemento sem alterar preço
                      </option>
                    </select>
                  </label>

                  <label className="text-sm font-medium">
                    Regra de seleção
                    <select
                      value={group.rule}
                      onChange={(event) =>
                        updateGroupSettings(group.id, {
                          rule: event.target.value as DoseChoiceRule,
                        })
                      }
                      className="mt-2 w-full rounded-lg border border-slate-300 bg-white p-3"
                    >
                      <option value="REQUIRED">
                        Obrigatório — escolher ao menos 1
                      </option>
                      <option value="OPTIONAL">
                        Opcional — até a quantidade máxima
                      </option>
                    </select>
                  </label>
                </div>

                <div className="mt-5 space-y-3">
                  <label className="block max-w-xs text-sm font-medium">
                    Quantidade máxima *
                    <input
                      type="number"
                      min="1"
                      step="1"
                      required
                      value={group.kind === "BASE" ? "1" : group.total}
                      readOnly={group.kind === "BASE"}
                      onChange={(event) =>
                        updateGroupSettings(group.id, {
                          total: event.target.value,
                        })
                      }
                      className="mt-2 w-full rounded-lg border border-slate-300 bg-white p-3 read-only:bg-slate-100"
                    />
                  </label>

                  <p className="text-sm font-semibold">
                    Grupo de acréscimos e consumo por dose
                  </p>
                  {group.alternatives.map((alternative) => {
                    const hasBottledOption = alternative.options.some(
                      (option) => option.isBottle,
                    );

                    return (
                      <div
                        key={alternative.id}
                        className="space-y-3 rounded-lg bg-slate-50 p-3"
                      >
                        <div className="flex items-end gap-3">
                          <label className="flex-1 text-sm font-medium">
                            Grupo de acréscimos reutilizável *
                            <select
                              required
                              value={alternative.surchargeGroupId}
                              onChange={(event) =>
                                setCompositionSurchargeGroup(
                                  group.id,
                                  alternative.id,
                                  event.target.value,
                                )
                              }
                              className="mt-2 w-full rounded-lg border border-slate-300 bg-white p-3"
                            >
                              <option value="">
                                Selecione um grupo cadastrado em Acréscimos
                              </option>
                              {surchargeGroups
                                .filter(
                                  (item) =>
                                    item.active &&
                                    item.options.some((option) => option.active),
                                )
                                .map((item) => (
                                  <option key={item.id} value={item.id}>
                                    {item.name}
                                  </option>
                                ))}
                            </select>
                          </label>
                          <button
                            type="button"
                            onClick={() =>
                              removeCompositionAlternative(
                                group.id,
                                alternative.id,
                              )
                            }
                            className="rounded-lg border border-red-200 px-3 py-3 text-sm text-red-600"
                          >
                            Remover
                          </button>
                        </div>

                        <div
                          className={`grid gap-3 ${
                            hasBottledOption && group.kind !== "ADD_ON"
                              ? "sm:grid-cols-2"
                              : ""
                          }`}
                        >
                          {group.kind !== "ADD_ON" && (
                            <label className="block text-sm font-medium">
                              Ajuste de preço desta alternativa (R$)
                              <input
                                type="number"
                                min="0"
                                step="0.01"
                                required
                                value={alternative.priceAdjustment}
                                onChange={(event) =>
                                  updateCompositionAlternativePrice(
                                    group.id,
                                    alternative.id,
                                    event.target.value,
                                  )
                                }
                                className="mt-2 w-full rounded-lg border border-slate-300 bg-white p-3"
                              />
                            </label>
                          )}

                          {hasBottledOption && (
                            <label className="block text-sm font-medium">
                              Consumo da garrafa por dose (ml)
                              <input
                                type="number"
                                min="0.001"
                                step="0.001"
                                required
                                value={alternative.bottleConsumptionMl}
                                onChange={(event) =>
                                  updateCompositionBottleConsumption(
                                    group.id,
                                    alternative.id,
                                    event.target.value,
                                  )
                                }
                                className="mt-2 w-full rounded-lg border border-slate-300 bg-white p-3"
                              />
                              {!alternative.bottleConsumptionMl && (
                                <span className="mt-1 block text-xs font-normal text-amber-700">
                                  Informe o consumo para aplicar a todas as
                                  garrafas deste grupo.
                                </span>
                              )}
                            </label>
                          )}
                        </div>

                        {alternative.options.length === 0 ? (
                          <p className="text-sm text-slate-500">
                            Selecione um grupo para configurar o consumo por dose.
                          </p>
                        ) : (
                          <div className="grid gap-3 sm:grid-cols-2">
                            {alternative.options.map((option) => {
                              const catalogOption = surchargeGroups
                                .find(
                                  (item) =>
                                    item.id === alternative.surchargeGroupId,
                                )
                                ?.options.find(
                                  (item) => item.id === option.surchargeOptionId,
                                );

                              return (
                                <div
                                  key={option.surchargeOptionId}
                                  className="rounded-lg bg-white p-3"
                                >
                                  <p className="text-sm">
                                    {option.name}
                                    {catalogOption ? (
                                      <span className="ml-2 text-slate-500">
                                        + R${" "}
                                        {currencyFormat.format(
                                          Number(catalogOption.priceSurcharge),
                                        )}
                                      </span>
                                    ) : null}
                                  </p>

                                  {option.unit !== "UNIT" &&
                                    !option.isBottle && (
                                      <label className="mt-3 block text-sm font-medium">
                                        Consumo por dose (
                                        {option.unit === "ML" ? "ml" : "g"})
                                        <input
                                          type="number"
                                          min="0.001"
                                          step="0.001"
                                          required
                                          value={option.quantity}
                                          onChange={(event) =>
                                            updateCompositionConsumption(
                                              group.id,
                                              alternative.id,
                                              option.surchargeOptionId,
                                              event.target.value,
                                            )
                                          }
                                          className="mt-2 w-full rounded-lg border border-slate-300 bg-white p-3"
                                        />
                                      </label>
                                    )}
                                </div>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    );
                  })}

                  <button
                    type="button"
                    onClick={() => addCompositionAlternative(group.id)}
                    className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700"
                  >
                    + Adicionar grupo de produtos
                  </button>
                </div>
              </div>
            ))}
          </div>

          <button
            type="button"
            onClick={addCompositionGroup}
            className="mt-4 rounded-lg border border-emerald-600 px-4 py-2 text-sm font-semibold text-emerald-700"
          >
            + Adicionar escolha da dose
          </button>

          {compositionGroups.length === 0 && (
            <p className="mt-3 text-sm text-slate-500">
              Clique em “Adicionar escolha da dose” para exibir o seletor de
              grupos cadastrados em Acréscimos. Itens sem escolha ficam em
              Consumo fixo por dose.
            </p>
          )}

          {surchargeGroups.length === 0 && (
            <p className="mt-3 rounded-lg bg-amber-50 p-3 text-sm text-amber-800">
              Cadastre primeiro os grupos de acréscimos que serão usados na dose.
            </p>
          )}
        </section>
      )}

      {type === "COMBO" && (
        <section className="border-t border-slate-100 pt-6">
          <h2 className="mb-2 font-bold">Produtos do combo</h2>

          <p className="mb-4 text-sm text-slate-500">
            Selecione os produtos comuns que fazem parte deste combo.
            A venda descontará cada componente do estoque.
          </p>

          <div className="space-y-3">
            {comboRows.map((row) => (
              <div
                key={row.id}
                className="grid gap-3 rounded-lg border border-slate-200 p-3 sm:grid-cols-[1fr_130px_auto]"
              >
                <SearchableProductSelect
                  name="comboProductId"
                  label="Produto"
                  kind="combo"
                  value={row.componentProductId}
                  excludeProductId={excludeProductId}
                  initialLabel={
                    products.find(
                      (product) => product.id === row.componentProductId,
                    )?.name ?? ""
                  }
                  required
                  placeholder="Digite para buscar produto do combo..."
                  onChange={(next) =>
                    updateComboRow(row.id, "componentProductId", next)
                  }
                />

                <label className="text-sm font-medium">
                  Quantidade
                  <input
                    name="comboQuantity"
                    type="number"
                    min="1"
                    step="1"
                    required
                    value={row.quantity}
                    onChange={(event) =>
                      updateComboRow(row.id, "quantity", event.target.value)
                    }
                    className="mt-2 w-full rounded-lg border border-slate-300 p-3"
                  />
                </label>

                <button
                  type="button"
                  onClick={() => removeComboRow(row.id)}
                  className="self-end rounded-lg border border-red-200 px-3 py-3 text-sm text-red-600 disabled:opacity-40"
                >
                  Remover
                </button>
              </div>
            ))}

            {comboRows.length === 0 && (
              <p className="rounded-lg bg-slate-50 p-3 text-sm text-slate-500">
                Nenhum produto fixo. Use as escolhas abaixo para montar o
                combo.
              </p>
            )}
          </div>

          <button
            type="button"
            onClick={addComboRow}
            className="mt-3 rounded-lg border border-emerald-600 px-4 py-2 text-sm font-semibold text-emerald-700"
          >
            + Adicionar produto
          </button>

          <div className="mt-8 border-t border-slate-100 pt-6">
            <h3 className="mb-2 font-bold">Escolhas do cliente</h3>

            <p className="mb-4 text-sm text-slate-500">
              Crie uma alternativa de preço por tipo de bebida e grupos
              adicionais, como gelo, que não alteram o preço do combo.
            </p>

            <input
              type="hidden"
              name="comboChoiceGroups"
              value={JSON.stringify(comboChoicePayload)}
            />

            <div className="space-y-5">
              {comboChoiceGroups.map((group, groupIndex) => (
                <div
                  key={group.id}
                  className="rounded-xl border border-slate-200 p-4"
                >
                  <div className="mb-4 flex items-center justify-between gap-3">
                    <h4 className="font-semibold">
                      Escolha {groupIndex + 1}
                    </h4>

                    <button
                      type="button"
                      onClick={() => removeComboChoiceGroup(group.id)}
                      className="rounded-lg border border-red-200 px-3 py-2 text-xs font-medium text-red-600"
                    >
                      Remover escolha
                    </button>
                  </div>

                  <div className="grid gap-3 sm:grid-cols-2">
                    <label className="text-sm font-medium">
                      Nome da escolha *
                      <input
                        value={group.name}
                        onChange={(event) =>
                          updateComboChoiceGroup(group.id, {
                            name: event.target.value,
                          })
                        }
                        required
                        placeholder="Ex.: Energéticos"
                        className="mt-2 w-full rounded-lg border border-slate-300 p-3"
                      />
                    </label>

                    <label className="text-sm font-medium">
                      Tipo de escolha
                      <select
                        value={group.kind}
                        onChange={(event) =>
                          updateComboChoiceGroup(group.id, {
                            kind: event.target.value as
                              | "PRICE_VARIANT"
                              | "ADD_ON",
                          })
                        }
                        className="mt-2 w-full rounded-lg border border-slate-300 bg-white p-3"
                      >
                        <option value="PRICE_VARIANT">
                          Alternativas com preço próprio
                        </option>
                        <option value="ADD_ON">
                          Complementos sem alterar o preço
                        </option>
                      </select>
                    </label>
                  </div>

                  <div className="mt-5 space-y-4">
                    {group.alternatives.map((alternative, alternativeIndex) => (
                      <div
                        key={alternative.id}
                        className="rounded-lg bg-slate-50 p-4"
                      >
                        <div className="mb-3 flex items-center justify-between gap-3">
                          <h5 className="text-sm font-semibold">
                            {group.kind === "PRICE_VARIANT"
                              ? `Alternativa ${alternativeIndex + 1}`
                              : `Complemento ${alternativeIndex + 1}`}
                          </h5>
                          <button
                            type="button"
                            disabled={group.alternatives.length === 1}
                            onClick={() =>
                              removeComboChoiceAlternative(
                                group.id,
                                alternative.id,
                              )
                            }
                            className="rounded-lg border border-red-200 px-3 py-2 text-xs text-red-600 disabled:opacity-40"
                          >
                            Remover
                          </button>
                        </div>

                        <label className="block text-sm font-medium">
                          Grupo reutilizável *
                          <select
                            required
                            value={alternative.surchargeGroupId}
                            onChange={(event) =>
                              setComboChoiceSurchargeGroup(
                                group.id,
                                alternative.id,
                                event.target.value,
                              )
                            }
                            className="mt-2 w-full rounded-lg border border-slate-300 bg-white p-3"
                          >
                            <option value="">Selecione um grupo</option>
                            {surchargeGroups
                              .filter(
                                (item) =>
                                  item.active &&
                                  item.options.some((option) => option.active),
                              )
                              .map((item) => (
                                <option key={item.id} value={item.id}>
                                  {item.name}
                                </option>
                              ))}
                          </select>
                        </label>

                        <div className="mt-3 grid gap-3 sm:grid-cols-[1fr_150px]">
                          {group.kind === "PRICE_VARIANT" ? (
                            <label className="text-sm font-medium">
                              Ajuste de preço desta alternativa (R$)
                              <input
                                type="number"
                                min="0"
                                step="0.01"
                                required
                                value={alternative.priceAdjustment}
                                onChange={(event) =>
                                  updateComboChoiceAlternative(
                                    group.id,
                                    alternative.id,
                                    { priceAdjustment: event.target.value },
                                  )
                                }
                                className="mt-2 w-full rounded-lg border border-slate-300 bg-white p-3"
                              />
                            </label>
                          ) : (
                            <p className="self-end text-sm text-slate-500">
                              Esta escolha não altera o preço do combo.
                            </p>
                          )}

                          <label className="text-sm font-medium">
                            Quantidade máxima *
                            <input
                              type="number"
                              min="1"
                              step="1"
                              required
                              value={alternative.total}
                              onChange={(event) =>
                                updateComboChoiceAlternative(
                                  group.id,
                                  alternative.id,
                                  { total: event.target.value },
                                )
                              }
                              placeholder="Ex.: 4"
                              className="mt-2 w-full rounded-lg border border-slate-300 bg-white p-3"
                            />
                          </label>
                        </div>

                        {alternative.options.length > 0 && (
                          <ul className="mt-3 grid gap-2 sm:grid-cols-2">
                            {alternative.options.map((option) => {
                              const catalogOption = surchargeGroups
                                .find(
                                  (item) =>
                                    item.id === alternative.surchargeGroupId,
                                )
                                ?.options.find(
                                  (item) =>
                                    item.productId ===
                                    option.componentProductId,
                                );
                              return (
                                <li
                                  key={option.componentProductId}
                                  className="rounded-lg bg-white px-3 py-2 text-sm"
                                >
                                  {option.componentName}
                                  {group.kind === "PRICE_VARIANT" &&
                                  catalogOption ? (
                                    <span className="ml-2 text-slate-500">
                                      + R${" "}
                                      {currencyFormat.format(
                                        Number(catalogOption.priceSurcharge),
                                      )}
                                    </span>
                                  ) : null}
                                </li>
                              );
                            })}
                          </ul>
                        )}

                        {group.kind === "ADD_ON" && (
                          <label className="mt-3 flex items-center gap-2 text-sm">
                            <input
                              type="checkbox"
                              checked={alternative.required}
                              onChange={(event) =>
                                updateComboChoiceAlternative(
                                  group.id,
                                  alternative.id,
                                  { required: event.target.checked },
                                )
                              }
                              className="h-4 w-4"
                            />
                            Complemento obrigatório
                          </label>
                        )}
                      </div>
                    ))}
                  </div>

                  <button
                    type="button"
                    onClick={() => addComboChoiceAlternative(group.id)}
                    className="mt-3 rounded-lg border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700"
                  >
                    {group.kind === "PRICE_VARIANT"
                      ? "+ Adicionar alternativa (ex.: Monster)"
                      : "+ Adicionar outro conjunto de complemento"}
                  </button>
                </div>
              ))}
            </div>

            <button
              type="button"
              onClick={addComboChoiceGroup}
              className="mt-4 rounded-lg border border-emerald-600 px-4 py-2 text-sm font-semibold text-emerald-700"
            >
              + Adicionar escolha
            </button>
          </div>

          {products.length === 0 && (
            <p className="mt-3 rounded-lg bg-amber-50 p-3 text-sm text-amber-800">
              Cadastre primeiro os produtos comuns que farão parte do combo.
            </p>
          )}
        </section>
      )}
    </>
  );
}
