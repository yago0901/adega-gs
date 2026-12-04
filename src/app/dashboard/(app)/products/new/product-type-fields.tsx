"use client";

import { useState } from "react";

import {
  SearchableProductMultiSelect,
  type MultiSelectProduct,
} from "../searchable-product-multi-select";
import {
  FixedConsumptionField,
  buildFixedConsumptionRows,
  type FixedConsumptionInitial,
  type FixedConsumptionRow,
} from "../fixed-consumption-field";
import { SearchableProductSelect } from "../searchable-product-select";

type StockItemOption = {
  id: string;
  name: string;
  unit: "UNIT" | "ML" | "GRAM";
};

type ProductOption = {
  id: string;
  name: string;
};

type CompositionOptionInitial = {
  stockItemId: string;
  quantity: number | string;
};

type CompositionGroupInitial = {
  name: string;
  required: boolean;
  total?: number;
  options: CompositionOptionInitial[];
};

type ComboItemInitial = {
  componentProductId: string;
  quantity: number | string;
};

type ComboChoiceOptionInitial = {
  componentProductId: string;
  quantity: number | string;
};

type ComboChoiceGroupInitial = {
  name: string;
  required: boolean;
  total?: number;
  options: ComboChoiceOptionInitial[];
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
  packagingParentProductId?: string;
  packagingParentProductName?: string;
  packagingParentQuantity?: string;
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
  stockItems: StockItemOption[];
  products: ProductOption[];
  packagingChildProducts: ProductOption[];
  packagingParentProducts: ProductOption[];
  initial?: ProductTypeFieldsInitial;
  /** Quantidades iniciais só em produto novo / aprovação. Edição usa a página Estoque. */
  showInitialQuantities?: boolean;
  /** Em edição, exclui o próprio produto das buscas de vínculo. */
  excludeProductId?: string;
};

type CompositionOptionState = {
  id: number;
  stockItemId: string;
  quantity: string;
};

type CompositionGroupState = {
  id: number;
  name: string;
  rule: ComboChoiceRule;
  total: string;
  options: CompositionOptionState[];
};

type ComboRowState = {
  id: number;
  componentProductId: string;
  quantity: string;
};

type ComboChoiceRule = "REQUIRED" | "OPTIONAL" | "CUSTOMER_QUANTITY";

type ComboChoiceOptionState = {
  id: number;
  componentProductId: string;
  componentName: string;
  quantity: string;
};

type ComboChoiceGroupState = {
  id: number;
  name: string;
  rule: ComboChoiceRule;
  total: string;
  options: ComboChoiceOptionState[];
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
    rule: (group.total ?? 1) > 1
      ? ("CUSTOMER_QUANTITY" as const)
      : group.required
        ? ("REQUIRED" as const)
        : ("OPTIONAL" as const),
    total: String(group.total ?? 1),
    options:
      group.options.length > 0
        ? group.options.map((option, optionIndex) => ({
            id: groupIndex * 1000 + optionIndex,
            componentProductId: option.componentProductId,
            componentName: "",
            quantity: String(option.quantity ?? "1"),
          }))
        : [
            {
              id: groupIndex * 1000,
              componentProductId: "",
              componentName: "",
              quantity: "1",
            },
          ],
  }));
}

const unitLabels = {
  UNIT: "Unidade",
  ML: "Mililitros (ml)",
  GRAM: "Gramas (g)",
};

function buildInitialCompositionGroups(
  groups?: CompositionGroupInitial[],
): CompositionGroupState[] {
  if (!groups || groups.length === 0) {
    return [
      {
        id: 0,
        name: "Base",
        rule: "REQUIRED" as const,
        total: "1",
        options: [{ id: 0, stockItemId: "", quantity: "" }],
      },
    ];
  }

  return groups.map((group, groupIndex) => ({
    id: groupIndex,
    name: group.name,
    rule: (group.total ?? 1) > 1
      ? ("CUSTOMER_QUANTITY" as const)
      : group.required
        ? ("REQUIRED" as const)
        : ("OPTIONAL" as const),
    total: String(group.total ?? 1),
    options:
      group.options.length > 0
        ? group.options.map((option, optionIndex) => ({
            id: groupIndex * 1000 + optionIndex,
            stockItemId: option.stockItemId,
            quantity: String(option.quantity ?? ""),
          }))
        : [{ id: groupIndex * 1000, stockItemId: "", quantity: "" }],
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
  stockItems,
  products,
  packagingChildProducts,
  packagingParentProducts,
  initial,
  showInitialQuantities = true,
  excludeProductId,
}: Props) {
  const [type, setType] = useState(initial?.type ?? "STANDARD");
  const [packagingMode, setPackagingMode] = useState(
    initial?.packagingMode ?? "NONE",
  );
  const [unit, setUnit] = useState<"UNIT" | "ML" | "GRAM">(
    initial?.unit ?? "UNIT",
  );

  const [comboRows, setComboRows] = useState<ComboRowState[]>(() =>
    buildInitialComboRows(initial?.comboItems),
  );
  const [nextId, setNextId] = useState(1000);
  const [comboChoiceGroups, setComboChoiceGroups] = useState<
    ComboChoiceGroupState[]
  >(() => buildInitialComboChoiceGroups(initial?.comboChoiceGroups));

  const [packagingParentProductId, setPackagingParentProductId] = useState(
    initial?.packagingParentProductId ?? "",
  );
  const [packagingParentQuantity, setPackagingParentQuantity] = useState(
    initial?.packagingParentQuantity ?? "",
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
    setNextId((current) => current + 2);
    setComboChoiceGroups((groups) => [
      ...groups,
      {
        id,
        name: "",
        rule: "REQUIRED" as const,
        total: "1",
        options: [
          {
            id: id + 100000,
            componentProductId: "",
            componentName: "",
            quantity: "1",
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
      Pick<ComboChoiceGroupState, "name" | "rule" | "total">
    >,
  ) {
    setComboChoiceGroups((groups) =>
      groups.map((group) =>
        group.id === groupId ? { ...group, ...changes } : group,
      ),
    );
  }

  function addComboChoiceOption(groupId: number) {
    const id = nextId + 200000;
    setNextId((current) => current + 1);
    setComboChoiceGroups((groups) =>
      groups.map((group) =>
        group.id === groupId
          ? {
              ...group,
              options: [
                ...group.options,
                {
                  id,
                  componentProductId: "",
                  componentName: "",
                  quantity: "1",
                },
              ],
            }
          : group,
      ),
    );
  }

  function setComboChoiceProducts(
    groupId: number,
    selectedProducts: MultiSelectProduct[],
  ) {
    const baseId = nextId + 400000;
    setNextId((current) => current + selectedProducts.length + 1);
    setComboChoiceGroups((groups) =>
      groups.map((group) => {
        if (group.id !== groupId) return group;

        const existing = new Map(
          group.options.map((option) => [option.componentProductId, option]),
        );

        return {
          ...group,
          options: selectedProducts.map((product, index) => ({
            id: existing.get(product.id)?.id ?? baseId + index,
            componentProductId: product.id,
            componentName: product.name,
            quantity: "1",
          })),
        };
      }),
    );
  }

  function removeComboChoiceOption(groupId: number, optionId: number) {
    setComboChoiceGroups((groups) =>
      groups.map((group) =>
        group.id === groupId
          ? {
              ...group,
              options: group.options.filter(
                (option) => option.id !== optionId,
              ),
            }
          : group,
      ),
    );
  }

  function updateComboChoiceOption(
    groupId: number,
    optionId: number,
    field: "componentProductId" | "quantity",
    value: string,
  ) {
    setComboChoiceGroups((groups) =>
      groups.map((group) =>
        group.id === groupId
          ? {
              ...group,
              options: group.options.map((option) =>
                option.id === optionId
                  ? { ...option, [field]: value }
                  : option,
              ),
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

  function addCompositionGroup() {
    const id = nextId;

    setNextId((current) => current + 1);

    setCompositionGroups((groups) => [
      ...groups,
      {
        id,
        name: "",
        rule: "REQUIRED" as const,
        total: "1",
        options: [
          {
            id: id + 100000,
            stockItemId: "",
            quantity: "",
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
      Pick<CompositionGroupState, "rule" | "total">
    >,
  ) {
    setCompositionGroups((groups) =>
      groups.map((group) =>
        group.id === groupId ? { ...group, ...changes } : group,
      ),
    );
  }

  function setCompositionIngredients(
    groupId: number,
    selectedItems: MultiSelectProduct[],
  ) {
    const baseId = nextId + 500000;
    setNextId((current) => current + selectedItems.length + 1);
    setCompositionGroups((groups) =>
      groups.map((group) => {
        if (group.id !== groupId) return group;

        const existing = new Map(
          group.options.map((option) => [option.stockItemId, option]),
        );

        return {
          ...group,
          options: selectedItems.map((item, index) => ({
            id: existing.get(item.id)?.id ?? baseId + index,
            stockItemId: item.id,
            quantity: "1",
          })),
        };
      }),
    );
  }

  function addCompositionOption(groupId: number) {
    const id = nextId + 200000;

    setNextId((current) => current + 1);

    setCompositionGroups((groups) =>
      groups.map((group) =>
        group.id === groupId
          ? {
            ...group,
            options: [
              ...group.options,
              {
                id,
                stockItemId: "",
                quantity: "",
              },
            ],
          }
          : group,
      ),
    );
  }

  function removeCompositionOption(
    groupId: number,
    optionId: number,
  ) {
    setCompositionGroups((groups) =>
      groups.map((group) =>
        group.id === groupId
          ? {
            ...group,
            options: group.options.filter(
              (option) => option.id !== optionId,
            ),
          }
          : group,
      ),
    );
  }

  function updateCompositionOption(
    groupId: number,
    optionId: number,
    field: "stockItemId" | "quantity",
    value: string,
  ) {
    setCompositionGroups((groups) =>
      groups.map((group) =>
        group.id === groupId
          ? {
            ...group,
            options: group.options.map((option) =>
              option.id === optionId
                ? { ...option, [field]: value }
                : option,
            ),
          }
          : group,
      ),
    );
  }

  const compositionPayload = compositionGroups.map(
    (group, position) => ({
      name: group.name.trim(),
      minSelections: group.rule === "OPTIONAL" ? 0 : 1,
      maxSelections:
        group.rule === "CUSTOMER_QUANTITY" ? Number(group.total) : 1,
      total: group.rule === "CUSTOMER_QUANTITY" ? Number(group.total) : 1,
      position,
      options: group.options
        .filter(
          (option) =>
            group.rule !== "CUSTOMER_QUANTITY" || option.stockItemId,
        )
        .map((option, optionPosition) => ({
          stockItemId: option.stockItemId,
          quantity:
            group.rule === "CUSTOMER_QUANTITY"
              ? "1"
              : option.quantity,
          position: optionPosition,
        })),
    }),
  );

  const stockItemChoices: MultiSelectProduct[] = stockItems.map((item) => ({
    id: item.id,
    name: `${item.name} (${unitLabels[item.unit]})`,
  }));

  function stockItemLabel(stockItemId: string) {
    return (
      stockItemChoices.find((item) => item.id === stockItemId)?.name ??
      "Ingrediente"
    );
  }

  const comboChoicePayload = comboChoiceGroups.map((group, position) => ({
    name: group.name.trim(),
    minSelections: group.rule === "OPTIONAL" ? 0 : 1,
    maxSelections:
      group.rule === "CUSTOMER_QUANTITY" ? Number(group.total) : 1,
    total: group.rule === "CUSTOMER_QUANTITY" ? Number(group.total) : 1,
    position,
    options: group.options
      .filter(
        (option) =>
          group.rule !== "CUSTOMER_QUANTITY" || option.componentProductId,
      )
      .map((option, optionPosition) => ({
        componentProductId: option.componentProductId,
        quantity: 1,
        position: optionPosition,
      })),
  }));

  function resolveComponentName(productId: string) {
    return (
      products.find((product) => product.id === productId)?.name ??
      initial?.comboItemNames?.[productId] ??
      ""
    );
  }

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
            onChange={(event) => setType(event.target.value)}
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
                  Origem do produto
                </h3>

                <p className="mt-1 text-sm text-blue-800">
                  Este produto é obtido ao abrir outra embalagem?
                  Se sim, selecione o produto de origem.
                </p>

                <div className="mt-4">
                  <SearchableProductSelect
                    key={`packaging-parent-${packagingParentProductId}`}
                    name="packagingParentProductId"
                    label="Produto de origem"
                    kind="packaging-parent"
                    value={packagingParentProductId}
                    excludeProductId={excludeProductId}
                    initialLabel={
                      packagingParentProducts.find(
                        (product) => product.id === packagingParentProductId,
                      )?.name ??
                      initial?.packagingParentProductName ??
                      ""
                    }
                    emptyOptionLabel="Não possui origem em outra embalagem"
                    placeholder="Digite para buscar o produto de origem..."
                    onChange={(next) => {
                      setPackagingParentProductId(next);
                      setPackagingParentQuantity("");
                    }}
                  />
                </div>

                {packagingParentProductId && (
                  <label className="mt-4 block text-sm font-medium">
                    Quantidade deste produto gerada ao abrir a embalagem *
                    <input
                      name="packagingParentQuantity"
                      type="number"
                      min="1"
                      step="1"
                      required
                      value={packagingParentQuantity}
                      onChange={(event) =>
                        setPackagingParentQuantity(event.target.value)
                      }
                      placeholder="Ex.: 10"
                      className="mt-2 w-full rounded-lg border border-slate-300 p-3"
                    />
                  </label>
                )}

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
          <h2 className="mb-2 font-bold">Ficha técnica da dose</h2>

          <p className="mb-4 text-sm text-slate-500">
            Monte grupos de ingredientes e defina a regra de escolha de cada
            um no PDV.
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
                    Grupo {groupIndex + 1}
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
                    Regra de seleção
                    <select
                      value={group.rule}
                      onChange={(event) =>
                        updateGroupSettings(group.id, {
                          rule: event.target.value as ComboChoiceRule,
                        })
                      }
                      className="mt-2 w-full rounded-lg border border-slate-300 bg-white p-3"
                    >
                      <option value="REQUIRED">
                        Obrigatório — escolher 1
                      </option>
                      <option value="OPTIONAL">
                        Opcional — escolher até 1
                      </option>
                      <option value="CUSTOMER_QUANTITY">
                        Quantidade do cliente — vários ingredientes
                      </option>
                    </select>
                  </label>
                </div>

                <div className="mt-5 space-y-3">
                  <p className="text-sm font-semibold">Opções do grupo</p>

                  {group.rule === "CUSTOMER_QUANTITY" ? (
                    <div className="grid gap-3 rounded-lg bg-slate-50 p-3 sm:grid-cols-[1fr_150px]">
                      <SearchableProductMultiSelect
                        label="Ingredientes"
                        localOptions={stockItemChoices}
                        selected={group.options
                          .filter((option) => option.stockItemId)
                          .map((option) => ({
                            id: option.stockItemId,
                            name: stockItemLabel(option.stockItemId),
                          }))}
                        onChange={(next) =>
                          setCompositionIngredients(group.id, next)
                        }
                        placeholder="Busque e marque vários ingredientes..."
                        hint="O operador escolhe entre os ingredientes marcados e informa a quantidade de cada um no PDV."
                      />

                      <label className="text-sm font-medium">
                        Quantidade máx. *
                        <input
                          type="number"
                          min="1"
                          step="1"
                          required
                          value={group.total}
                          onChange={(event) =>
                            updateGroupSettings(group.id, {
                              total: event.target.value,
                            })
                          }
                          placeholder="Ex.: 2"
                          className="mt-2 w-full rounded-lg border border-slate-300 bg-white p-3"
                        />
                      </label>
                    </div>
                  ) : group.options.map((option) => (
                    <div
                      key={option.id}
                      className="grid gap-3 rounded-lg bg-slate-50 p-3 sm:grid-cols-[1fr_130px_auto]"
                    >
                      <SearchableProductSelect
                        name={`compositionIngredient-${group.id}-${option.id}`}
                        label="Ingrediente"
                        value={option.stockItemId}
                        localOptions={stockItemChoices}
                        initialLabel={
                          option.stockItemId
                            ? stockItemLabel(option.stockItemId)
                            : ""
                        }
                        required
                        placeholder="Busque o ingrediente..."
                        onChange={(value) =>
                          updateCompositionOption(
                            group.id,
                            option.id,
                            "stockItemId",
                            value,
                          )
                        }
                      />

                      <label className="text-sm font-medium">
                        Quantidade
                        <input
                          type="number"
                          min="1"
                          step="1"
                          value={option.quantity}
                          onChange={(event) =>
                            updateCompositionOption(
                              group.id,
                              option.id,
                              "quantity",
                              event.target.value,
                            )
                          }
                          required
                          placeholder="Ex.: 50"
                          className="mt-2 w-full rounded-lg border border-slate-300 p-3"
                        />
                      </label>

                      <button
                        type="button"
                        onClick={() =>
                          removeCompositionOption(group.id, option.id)
                        }
                        disabled={group.options.length === 1}
                        className="self-end rounded-lg border border-red-200 px-3 py-3 text-sm text-red-600 disabled:opacity-40"
                      >
                        Remover
                      </button>
                    </div>
                  ))}
                </div>

                {group.rule !== "CUSTOMER_QUANTITY" && (
                  <button
                    type="button"
                    onClick={() => addCompositionOption(group.id)}
                    className="mt-3 rounded-lg border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700"
                  >
                    + Adicionar opção
                  </button>
                )}
              </div>
            ))}
          </div>

          <button
            type="button"
            onClick={addCompositionGroup}
            className="mt-4 rounded-lg border border-emerald-600 px-4 py-2 text-sm font-semibold text-emerald-700"
          >
            + Adicionar grupo
          </button>

          <FixedConsumptionField
            rows={fixedConsumptions}
            onChange={setFixedConsumptions}
            excludeProductId={excludeProductId}
          />

          {stockItems.length === 0 && (
            <p className="mt-3 rounded-lg bg-amber-50 p-3 text-sm text-amber-800">
              Cadastre primeiro os produtos que serão utilizados na dose.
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
              Use quando o cliente puder escolher entre vários produtos.
              Com a regra “Quantidade do cliente”, marque todos os produtos
              possíveis (ex.: todos os Red Bull) e informe a quantidade
              máxima (ex.: 4). Na venda, o operador escolhe os sabores e a
              quantidade de cada um até completar o total (ex.: 2
              Tradicional + 2 Melancia).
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
                        placeholder="Ex.: Energético"
                        className="mt-2 w-full rounded-lg border border-slate-300 p-3"
                      />
                    </label>

                    <label className="text-sm font-medium">
                      Regra de seleção
                      <select
                        value={group.rule}
                        onChange={(event) =>
                          updateComboChoiceGroup(group.id, {
                            rule: event.target.value as ComboChoiceRule,
                          })
                        }
                        className="mt-2 w-full rounded-lg border border-slate-300 bg-white p-3"
                      >
                        <option value="REQUIRED">
                          Obrigatória — escolher 1
                        </option>
                        <option value="OPTIONAL">
                          Opcional — pode não escolher
                        </option>
                        <option value="CUSTOMER_QUANTITY">
                          Quantidade do cliente — vários produtos
                        </option>
                      </select>
                    </label>

                                      </div>

                  <div className="mt-5 space-y-3">
                    <p className="text-sm font-semibold">Opções da escolha</p>

                    {group.rule === "CUSTOMER_QUANTITY" ? (
                      <div className="grid gap-3 rounded-lg bg-slate-50 p-3 sm:grid-cols-[1fr_150px]">
                        <SearchableProductMultiSelect
                          label="Produtos"
                          kind="combo"
                          excludeProductId={excludeProductId}
                          selected={group.options
                            .filter((option) => option.componentProductId)
                            .map((option) => ({
                              id: option.componentProductId,
                              name:
                                option.componentName ||
                                resolveComponentName(
                                  option.componentProductId,
                                ) ||
                                "Produto",
                            }))}
                          onChange={(next) =>
                            setComboChoiceProducts(group.id, next)
                          }
                          placeholder="Busque e marque vários produtos..."
                          hint="O operador escolhe entre os produtos marcados e informa a quantidade de cada um no PDV."
                        />

                        <label className="text-sm font-medium">
                          Quantidade máx. *
                          <input
                            type="number"
                            min="1"
                            step="1"
                            required
                            value={group.total}
                            onChange={(event) =>
                              updateComboChoiceGroup(group.id, {
                                total: event.target.value,
                              })
                            }
                            placeholder="Ex.: 4"
                            className="mt-2 w-full rounded-lg border border-slate-300 bg-white p-3"
                          />
                        </label>
                      </div>
                    ) : group.options.map((option) => (
                      <div
                        key={option.id}
                        className="grid gap-3 rounded-lg bg-slate-50 p-3 sm:grid-cols-[1fr_130px_auto]"
                      >
                        <SearchableProductSelect
                          name={`comboChoiceProduct-${group.id}-${option.id}`}
                          label="Produto"
                          kind="combo"
                          value={option.componentProductId}
                          excludeProductId={excludeProductId}
                          initialLabel={resolveComponentName(
                            option.componentProductId,
                          )}
                          required
                          placeholder="Digite para buscar produto..."
                          onChange={(next) =>
                            updateComboChoiceOption(
                              group.id,
                              option.id,
                              "componentProductId",
                              next,
                            )
                          }
                        />

                        <button
                          type="button"
                          onClick={() =>
                            removeComboChoiceOption(group.id, option.id)
                          }
                          disabled={group.options.length === 1}
                          className="self-end rounded-lg border border-red-200 px-3 py-3 text-sm text-red-600 disabled:opacity-40"
                        >
                          Remover
                        </button>
                      </div>
                    ))}
                  </div>

                  {group.rule !== "CUSTOMER_QUANTITY" && (
                    <button
                      type="button"
                      onClick={() => addComboChoiceOption(group.id)}
                      className="mt-3 rounded-lg border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700"
                    >
                      + Adicionar opção
                    </button>
                  )}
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
