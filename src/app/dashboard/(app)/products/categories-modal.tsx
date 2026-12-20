"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  createCategory,
  deleteCategory,
  listCategoriesWithProductsAction,
  updateCategory,
} from "./actions";

type CategoriesModalProps = {
  open: boolean;
  onClose: () => void;
};

export function CategoriesModal({ open, onClose }: CategoriesModalProps) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [editNameDraft, setEditNameDraft] = useState<string | null>(null);
  const [newCategoryName, setNewCategoryName] = useState("");
  const [targetCategoryId, setTargetCategoryId] = useState("");
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [error, setError] = useState("");
  const [feedback, setFeedback] = useState("");
  const [isPending, startTransition] = useTransition();

  const categoriesQuery = useQuery({
    queryKey: ["categories-with-products"],
    queryFn: () => listCategoriesWithProductsAction(),
    enabled: open,
  });

  const categories = categoriesQuery.data ?? [];
  const selectedCategory =
    categories.find((category) => category.id === selectedId) ??
    categories[0] ??
    null;

  const editName = editNameDraft ?? selectedCategory?.name ?? "";

  if (!open) return null;

  async function refreshAll() {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ["categories-with-products"] }),
      queryClient.invalidateQueries({ queryKey: ["products"] }),
    ]);
    router.refresh();
  }

  function handleCreate(event: React.FormEvent) {
    event.preventDefault();
    const trimmed = newCategoryName.trim();
    if (trimmed.length < 2) {
      setError("Informe um nome válido para a nova categoria.");
      return;
    }

    setError("");
    setFeedback("");

    startTransition(async () => {
      try {
        const formData = new FormData();
        formData.set("name", trimmed);
        await createCategory(formData);
        setNewCategoryName("");
        setFeedback(`Categoria "${trimmed}" criada.`);
        await refreshAll();
      } catch (err) {
        setError(
          err instanceof Error
            ? err.message
            : "Não foi possível criar a categoria.",
        );
      }
    });
  }

  function handleSaveName(event: React.FormEvent) {
    event.preventDefault();
    if (!selectedCategory) return;

    const trimmed = editName.trim();
    if (trimmed.length < 2) {
      setError("Informe um nome válido para a categoria.");
      return;
    }

    setError("");
    setFeedback("");

    startTransition(async () => {
      try {
        await updateCategory(selectedCategory.id, trimmed);
        setEditNameDraft(null);
        setFeedback("Nome da categoria atualizado.");
        await refreshAll();
      } catch (err) {
        setError(
          err instanceof Error
            ? err.message
            : "Não foi possível atualizar a categoria.",
        );
      }
    });
  }

  function handleDelete() {
    if (!selectedCategory) return;

    const hasProducts = selectedCategory.products.length > 0;
    if (hasProducts && !targetCategoryId) {
      setError("Selecione a categoria de destino para os produtos.");
      return;
    }

    setError("");
    setFeedback("");

    startTransition(async () => {
      try {
        await deleteCategory(
          selectedCategory.id,
          hasProducts ? targetCategoryId : undefined,
        );
        setSelectedId(null);
        setConfirmingDelete(false);
        setTargetCategoryId("");
        setFeedback(`Categoria "${selectedCategory.name}" excluída.`);
        await refreshAll();
      } catch (err) {
        setError(
          err instanceof Error
            ? err.message
            : "Não foi possível excluir a categoria.",
        );
      }
    });
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
      onClick={() => {
        if (!isPending) onClose();
      }}
    >
      <div
        className="flex h-[82vh] max-h-[680px] w-full max-w-4xl flex-col overflow-hidden rounded-xl bg-white shadow-xl"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4 border-b border-slate-200 px-6 py-4">
          <div>
            <h2 className="text-lg font-bold text-slate-900">
              Editar categorias
            </h2>
            <p className="mt-0.5 text-sm text-slate-500">
              Crie, renomeie ou remova categorias e veja os produtos vinculados
              em cada uma.
            </p>
          </div>

          <button
            type="button"
            onClick={onClose}
            disabled={isPending}
            className="text-2xl leading-none text-slate-400 hover:text-slate-700"
            aria-label="Fechar modal"
          >
            ×
          </button>
        </div>

        <div className="grid min-h-0 flex-1 grid-cols-1 divide-y divide-slate-200 md:grid-cols-[280px_1fr] md:divide-x md:divide-y-0">
          <div className="flex min-h-0 flex-col bg-slate-50/70 p-4">
            <form onSubmit={handleCreate} className="mb-3 flex gap-2">
              <input
                type="text"
                value={newCategoryName}
                onChange={(event) => setNewCategoryName(event.target.value)}
                placeholder="Nova categoria..."
                disabled={isPending}
                className="min-w-0 flex-1 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100"
              />
              <button
                type="submit"
                disabled={isPending || newCategoryName.trim().length < 2}
                className="rounded-lg bg-emerald-600 px-3 py-2 text-xs font-semibold text-white hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-50"
              >
                Criar
              </button>
            </form>

            <div className="min-h-0 flex-1 space-y-1 overflow-y-auto pr-1">
              {categoriesQuery.isLoading ? (
                <p className="p-3 text-sm text-slate-500">
                  Carregando categorias...
                </p>
              ) : categories.length === 0 ? (
                <p className="p-3 text-sm text-slate-500">
                  Nenhuma categoria cadastrada.
                </p>
              ) : (
                categories.map((category) => {
                  const isSelected = selectedCategory?.id === category.id;
                  return (
                    <button
                      key={category.id}
                      type="button"
                      onClick={() => {
                        setSelectedId(category.id);
                        setEditNameDraft(null);
                        setConfirmingDelete(false);
                        setTargetCategoryId("");
                        setError("");
                        setFeedback("");
                      }}
                      className={`flex w-full items-center justify-between gap-2 rounded-lg px-3 py-2 text-left text-sm transition ${
                        isSelected
                          ? "bg-emerald-600 font-semibold text-white"
                          : "text-slate-700 hover:bg-slate-200/70"
                      }`}
                    >
                      <span className="truncate">{category.name}</span>
                      <span
                        className={`shrink-0 rounded-full px-2 py-0.5 text-xs ${
                          isSelected
                            ? "bg-white/20 text-white"
                            : "bg-slate-200 text-slate-600"
                        }`}
                      >
                        {category.products.length}
                      </span>
                    </button>
                  );
                })
              )}
            </div>
          </div>

          <div className="flex min-h-0 flex-col p-5">
            {error && (
              <p className="mb-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">
                {error}
              </p>
            )}
            {feedback && (
              <p className="mb-3 rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-700">
                {feedback}
              </p>
            )}

            {!selectedCategory ? (
              <div className="flex flex-1 items-center justify-center text-sm text-slate-500">
                Selecione uma categoria à esquerda.
              </div>
            ) : (
              <>
                <form
                  onSubmit={handleSaveName}
                  className="flex flex-wrap items-end gap-2 border-b border-slate-200 pb-4"
                >
                  <label className="min-w-[200px] flex-1 text-sm font-medium text-slate-700">
                    Nome da categoria
                    <input
                      type="text"
                      value={editName}
                      onChange={(event) => setEditNameDraft(event.target.value)}
                      disabled={isPending}
                      className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100"
                    />
                  </label>

                  <button
                    type="submit"
                    disabled={
                      isPending ||
                      editName.trim().length < 2 ||
                      editName.trim() === selectedCategory.name
                    }
                    className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    Salvar nome
                  </button>

                  {!confirmingDelete ? (
                    <button
                      type="button"
                      onClick={() => {
                        setConfirmingDelete(true);
                        setError("");
                        setFeedback("");
                      }}
                      disabled={isPending}
                      className="rounded-lg border border-red-200 px-4 py-2 text-sm font-semibold text-red-600 hover:bg-red-50 disabled:opacity-50"
                    >
                      Excluir
                    </button>
                  ) : null}
                </form>

                {confirmingDelete && (
                  <div className="mt-4 rounded-lg border border-red-200 bg-red-50/70 p-4">
                    <p className="text-sm font-semibold text-red-900">
                      Excluir &quot;{selectedCategory.name}&quot;?
                    </p>
                    {selectedCategory.products.length > 0 ? (
                      <div className="mt-2 space-y-2">
                        <p className="text-xs text-red-800">
                          Esta categoria possui{" "}
                          {selectedCategory.products.length} produto(s). Escolha
                          para qual categoria transferir antes de excluir:
                        </p>
                        <select
                          value={targetCategoryId}
                          onChange={(event) =>
                            setTargetCategoryId(event.target.value)
                          }
                          disabled={isPending}
                          className="w-full rounded-lg border border-red-200 bg-white px-3 py-2 text-sm"
                        >
                          <option value="">Selecione uma categoria</option>
                          {categories
                            .filter((cat) => cat.id !== selectedCategory.id)
                            .map((cat) => (
                              <option key={cat.id} value={cat.id}>
                                {cat.name}
                              </option>
                            ))}
                        </select>
                        {categories.length <= 1 && (
                          <p className="text-xs text-amber-800">
                            Crie outra categoria antes de excluir esta.
                          </p>
                        )}
                      </div>
                    ) : (
                      <p className="mt-1 text-xs text-red-800">
                        Esta categoria não possui produtos vinculados e será
                        removida imediatamente.
                      </p>
                    )}

                    <div className="mt-3 flex justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setConfirmingDelete(false);
                          setTargetCategoryId("");
                          setError("");
                        }}
                        disabled={isPending}
                        className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                      >
                        Cancelar
                      </button>
                      <button
                        type="button"
                        onClick={handleDelete}
                        disabled={
                          isPending ||
                          (selectedCategory.products.length > 0 &&
                            !targetCategoryId)
                        }
                        className="rounded-lg bg-red-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-red-700 disabled:cursor-not-allowed disabled:opacity-50"
                      >
                        {isPending
                          ? "Excluindo..."
                          : selectedCategory.products.length > 0
                            ? "Transferir e excluir"
                            : "Confirmar exclusão"}
                      </button>
                    </div>
                  </div>
                )}

                <div className="mt-4 flex min-h-0 flex-1 flex-col">
                  <div className="mb-2 flex items-center justify-between">
                    <h3 className="text-sm font-semibold text-slate-800">
                      Produtos nesta categoria
                    </h3>
                    <span className="text-xs text-slate-500">
                      {selectedCategory.products.length}{" "}
                      {selectedCategory.products.length === 1
                        ? "produto"
                        : "produtos"}
                    </span>
                  </div>

                  {selectedCategory.products.length === 0 ? (
                    <div className="flex flex-1 items-center justify-center rounded-lg border border-dashed border-slate-200 p-6 text-sm text-slate-500">
                      Nenhum produto vinculado a esta categoria.
                    </div>
                  ) : (
                    <div className="min-h-0 flex-1 overflow-y-auto rounded-lg border border-slate-200 divide-y divide-slate-100">
                      {selectedCategory.products.map((product) => (
                        <div
                          key={product.id}
                          className="flex items-center justify-between gap-3 px-3 py-2.5 text-sm"
                        >
                          <div className="min-w-0">
                            <p className="truncate font-medium text-slate-800">
                              {product.name}
                            </p>
                            <p className="text-xs text-slate-400">
                              Cód: {product.code}
                            </p>
                          </div>
                          <span
                            className={`shrink-0 rounded-full px-2 py-0.5 text-xs font-medium ${
                              product.active
                                ? "bg-emerald-50 text-emerald-700"
                                : "bg-slate-100 text-slate-500"
                            }`}
                          >
                            {product.active ? "Ativo" : "Inativo"}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
