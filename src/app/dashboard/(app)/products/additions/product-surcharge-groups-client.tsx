"use client";

import { useRef, useState, useTransition } from "react";
import { SearchableProductMultiSelect } from "../searchable-product-multi-select";
import {
  createProductSurchargeGroupAction,
  deleteProductSurchargeGroupAction,
  listProductSurchargeGroupsAction,
  setProductSurchargeGroupActiveAction,
  updateProductSurchargeGroupAction,
} from "../actions";

type SurchargeOption = {
  id?: string;
  productId: string;
  productName: string;
  active?: boolean;
  priceSurcharge: string;
};

type SurchargeGroup = {
  id: string;
  name: string;
  active: boolean;
  options: SurchargeOption[];
  usedByCount: number;
};

type Props = {
  initialGroups: SurchargeGroup[];
};

export function ProductSurchargeGroupsClient({ initialGroups }: Props) {
  const [groups, setGroups] = useState(initialGroups);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [options, setOptions] = useState<SurchargeOption[]>([]);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [isPending, startTransition] = useTransition();
  const formRef = useRef<HTMLFormElement>(null);

  function startCreate() {
    setEditingId(null);
    setName("");
    setOptions([]);
    setError("");
    setNotice("");
    formRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  function startEdit(group: SurchargeGroup) {
    setEditingId(group.id);
    setName(group.name);
    setOptions(group.options.map((option) => ({ ...option })));
    setError("");
    setNotice("");
    formRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  function saveGroup(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setNotice("");
    const formData = new FormData();
    formData.set("name", name);
    formData.set(
      "options",
      JSON.stringify(
        options.map((option) => ({
          productId: option.productId,
          priceSurcharge: Number(
            String(option.priceSurcharge || "0").replace(",", "."),
          ),
        })),
      ),
    );

    startTransition(async () => {
      try {
        const result = editingId
          ? await updateProductSurchargeGroupAction(editingId, formData)
          : await createProductSurchargeGroupAction(formData);

        if (!result.success) {
          setError(result.error);
          return;
        }

        const saved = await listProductSurchargeGroupsAction();
        setGroups(saved);
        const message = editingId ? "Grupo atualizado." : "Grupo criado.";
        startCreate();
        setNotice(message);
      } catch (saveError) {
        setError(
          saveError instanceof Error
            ? saveError.message
            : "Não foi possível salvar o grupo.",
        );
      }
    });
  }

  function toggleGroup(group: SurchargeGroup) {
    setError("");
    startTransition(async () => {
      const result = await setProductSurchargeGroupActiveAction(
        group.id,
        !group.active,
      );
      if (!result.success) {
        setError(result.error);
        return;
      }
      setGroups((current) =>
        current.map((item) =>
          item.id === group.id ? { ...item, active: !item.active } : item,
        ),
      );
    });
  }

  function removeGroup(group: SurchargeGroup) {
    if (!window.confirm(`Excluir o grupo "${group.name}"?`)) return;
    setError("");
    startTransition(async () => {
      const result = await deleteProductSurchargeGroupAction(group.id);
      if (!result.success) {
        setError(result.error);
        return;
      }
      setGroups((current) => current.filter((item) => item.id !== group.id));
      if (editingId === group.id) startCreate();
      setNotice("Grupo excluído.");
    });
  }

  const selectedProducts = options.map((option) => ({
    id: option.productId,
    name: option.productName,
  }));

  function updateSelectedProducts(
    selected: { id: string; name: string }[],
  ) {
    setOptions((current) =>
      selected.map((product) => {
        const existing = current.find(
          (option) => option.productId === product.id,
        );
        return (
          existing ?? {
            productId: product.id,
            productName: product.name,
            priceSurcharge: "0",
          }
        );
      }),
    );
  }

  return (
    <main className="mx-auto max-w-5xl space-y-6 p-4 sm:p-6">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <a
            href="/dashboard/products"
            className="text-sm font-medium text-emerald-700 hover:underline"
          >
            ← Voltar para produtos
          </a>
          <h1 className="mt-2 text-2xl font-bold">Grupos de acréscimos</h1>
          <p className="mt-1 text-sm text-slate-600">
            Cadastre grupos reutilizáveis e o acréscimo de cada produto.
          </p>
        </div>
        <button
          type="button"
          onClick={startCreate}
          className="rounded-lg border border-emerald-700 px-4 py-2 text-sm font-semibold text-emerald-800"
        >
          + Novo grupo
        </button>
      </header>

      {error && (
        <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-800">
          {error}
        </p>
      )}
      {notice && (
        <p role="status" className="rounded-lg bg-emerald-50 p-3 text-sm text-emerald-800">
          {notice}
        </p>
      )}

      <form
        ref={formRef}
        onSubmit={saveGroup}
        className={`space-y-4 rounded-xl border bg-white p-4 sm:p-6 ${
          editingId ? "border-emerald-500 ring-2 ring-emerald-100" : ""
        }`}
      >
        <h2 className="font-semibold">
          {editingId ? "Editar grupo" : "Cadastrar grupo"}
        </h2>
        <label className="block text-sm font-medium">
          Nome do grupo
          <input
            required
            value={name}
            onChange={(event) => setName(event.target.value)}
            placeholder="Ex.: Red Bulls acréscimos"
            className="mt-2 w-full rounded-lg border border-slate-300 p-3"
          />
        </label>

        <SearchableProductMultiSelect
          label="Produtos e opções"
          selected={selectedProducts}
          onChange={updateSelectedProducts}
        />

        {options.length > 0 && (
          <div className="space-y-3">
            {options.map((option) => (
              <label
                key={option.productId}
                className="grid gap-2 rounded-lg border border-slate-200 p-3 sm:grid-cols-[1fr_180px]"
              >
                <span className="self-center text-sm font-medium">
                  {option.productName}
                </span>
                <span className="text-sm font-medium">
                  Acréscimo (R$)
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    required
                    value={option.priceSurcharge}
                    onChange={(event) =>
                      setOptions((current) =>
                        current.map((item) =>
                          item.productId === option.productId
                            ? { ...item, priceSurcharge: event.target.value }
                            : item,
                        ),
                      )
                    }
                    className="mt-1 w-full rounded-lg border border-slate-300 p-2"
                  />
                </span>
              </label>
            ))}
          </div>
        )}

        <div className="flex flex-wrap gap-2">
          <button
            type="submit"
            disabled={isPending}
            className="rounded-lg bg-emerald-700 px-5 py-2.5 text-sm font-semibold text-white disabled:opacity-50"
          >
            {isPending ? "Salvando..." : editingId ? "Salvar alterações" : "Criar grupo"}
          </button>
          {editingId && (
            <button
              type="button"
              onClick={startCreate}
              className="rounded-lg border px-5 py-2.5 text-sm font-semibold"
            >
              Cancelar edição
            </button>
          )}
        </div>
      </form>

      <section className="space-y-3">
        <h2 className="font-semibold">Grupos cadastrados ({groups.length})</h2>
        {groups.length === 0 ? (
          <p className="rounded-xl border bg-white p-6 text-sm text-slate-500">
            Nenhum grupo cadastrado.
          </p>
        ) : (
          groups.map((group) => (
            <article
              key={group.id}
              className="rounded-xl border bg-white p-4 sm:p-5"
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h3 className="font-semibold">{group.name}</h3>
                  <p className="mt-1 text-xs text-slate-500">
                    {group.active ? "Ativo" : "Inativo"} · {group.options.length} produto(s)
                    {group.usedByCount > 0 &&
                      ` · usado em ${group.usedByCount} alternativa(s)`}
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => startEdit(group)}
                    className="rounded-lg border px-3 py-2 text-sm font-medium"
                  >
                    Editar
                  </button>
                  <button
                    type="button"
                    onClick={() => toggleGroup(group)}
                    disabled={isPending}
                    className="rounded-lg border px-3 py-2 text-sm font-medium"
                  >
                    {group.active ? "Desativar" : "Ativar"}
                  </button>
                  <button
                    type="button"
                    onClick={() => removeGroup(group)}
                    disabled={isPending}
                    className="rounded-lg border border-red-200 px-3 py-2 text-sm font-medium text-red-700"
                  >
                    Excluir
                  </button>
                </div>
              </div>
              <ul className="mt-3 grid gap-2 sm:grid-cols-2">
                {group.options.map((option) => (
                  <li
                    key={option.id}
                    className="flex justify-between gap-3 rounded-lg bg-slate-50 px-3 py-2 text-sm"
                  >
                    <span>{option.productName}</span>
                    <span className="flex items-center gap-2 font-medium">
                      {option.active === false && (
                        <span className="text-xs font-normal text-amber-700">
                          inativo
                        </span>
                      )}
                      +
                      {new Intl.NumberFormat("pt-BR", {
                        style: "currency",
                        currency: "BRL",
                      }).format(Number(option.priceSurcharge))}
                    </span>
                  </li>
                ))}
              </ul>
            </article>
          ))
        )}
      </section>
    </main>
  );
}
