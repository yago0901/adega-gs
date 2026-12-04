import { SearchableProductSelect } from "./searchable-product-select";

export type FixedConsumptionInitial = {
  componentProductId: string;
  componentName: string;
  quantity: string;
};

export type FixedConsumptionRow = {
  id: number;
  componentProductId: string;
  componentName: string;
  quantity: string;
};

export function buildFixedConsumptionRows(
  initial?: FixedConsumptionInitial[],
): FixedConsumptionRow[] {
  return (initial ?? []).map((item, index) => ({
    id: index,
    componentProductId: item.componentProductId,
    componentName: item.componentName,
    quantity: item.quantity,
  }));
}

function getFixedConsumptionPayload(rows: FixedConsumptionRow[]) {
  return rows
    .filter((row) => row.componentProductId)
    .map((row) => ({
      componentProductId: row.componentProductId,
      quantity: Number(row.quantity),
    }));
}

type Props = {
  rows: FixedConsumptionRow[];
  onChange: (rows: FixedConsumptionRow[]) => void;
  excludeProductId?: string;
};

export function FixedConsumptionField({
  rows,
  onChange,
  excludeProductId,
}: Props) {
  function addRow() {
    const nextId = rows.reduce((max, row) => Math.max(max, row.id), -1) + 1;

    onChange([
      ...rows,
      {
        id: nextId,
        componentProductId: "",
        componentName: "",
        quantity: "1",
      },
    ]);
  }

  function updateRow(id: number, changes: Partial<FixedConsumptionRow>) {
    onChange(
      rows.map((row) => (row.id === id ? { ...row, ...changes } : row)),
    );
  }

  function removeRow(id: number) {
    onChange(rows.filter((row) => row.id !== id));
  }

  return (
    <div className="mt-8 space-y-4 border-t border-slate-100 pt-6">
      <div>
        <h3 className="font-semibold">Consumo fixo por dose</h3>
        <p className="mt-1 text-sm text-slate-500">
          Baixa automática em toda dose vendida (ex.: copo), sem escolha no PDV.
        </p>
      </div>

      <input
        type="hidden"
        name="fixedConsumptions"
        value={JSON.stringify(getFixedConsumptionPayload(rows))}
      />

      {rows.length === 0 && (
        <p className="rounded-lg bg-slate-50 p-3 text-sm text-slate-500">
          Nenhum consumo fixo cadastrado.
        </p>
      )}

      {rows.map((row) => (
        <div
          key={row.id}
          className="space-y-3 rounded-lg bg-slate-50 p-3"
        >
          <SearchableProductSelect
            name={`fixedConsumption-${row.id}`}
            label="Insumo"
            value={row.componentProductId}
            initialLabel={row.componentName}
            kind="combo"
            excludeProductId={excludeProductId}
            placeholder="Busque o copo ou insumo..."
            onChange={(value) =>
              updateRow(row.id, {
                componentProductId: value,
                componentName: "",
              })
            }
          />

          <div className="flex items-end gap-3">
            <label className="w-44 shrink-0 text-sm font-medium">
              Quantidade por dose *
              <input
                type="number"
                min="0"
                step="0.001"
                required
                value={row.quantity}
                onChange={(event) =>
                  updateRow(row.id, { quantity: event.target.value })
                }
                placeholder="Ex.: 1"
                className="mt-2 w-full rounded-lg border border-slate-300 bg-white p-3"
              />
            </label>

            <button
              type="button"
              onClick={() => removeRow(row.id)}
              className="rounded-lg border border-red-200 px-4 py-3 text-sm text-red-600"
            >
              Remover
            </button>
          </div>
        </div>
      ))}

      <button
        type="button"
        onClick={addRow}
        className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700"
      >
        + Adicionar consumo fixo
      </button>
    </div>
  );
}
