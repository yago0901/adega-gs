"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { ProductTypeFields } from "./new/product-type-fields";
import {
  approveAndSaveDraftProduct,
  createCategory,
  getProductEditDataAction,
  getProductFormDataAction,
  saveProduct,
} from "./actions";
import { CurrencyFormField } from "@/components/ui/currency-form-field";
import { ProductImageField } from "./product-image-field";

type NewFormData = Awaited<ReturnType<typeof getProductFormDataAction>>;
type EditFormData = Exclude<
  Awaited<ReturnType<typeof getProductEditDataAction>>,
  { error: string }
>;

type ReviewSortDir = "asc" | "desc";

type ProductFormModalProps = {
  open: boolean;
  productId: string | null;
  onOpenChange: (open: boolean) => void;
  mode?: "default" | "approval";
  reviewSortDir?: ReviewSortDir;
  onProductIdChange?: (id: string | null) => void;
};

export function ProductFormModal({
  open,
  productId,
  onOpenChange,
  mode = "default",
  reviewSortDir = "asc",
  onProductIdChange,
}: ProductFormModalProps) {
  const queryClient = useQueryClient();
  const formRef = useRef<HTMLFormElement>(null);
  const [isSaving, startSaveTransition] = useTransition();
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState("");
  const [newData, setNewData] = useState<NewFormData | null>(null);
  const [editData, setEditData] = useState<EditFormData | null>(null);
  const [formKey, setFormKey] = useState(0);
  const [categoryName, setCategoryName] = useState("");
  const [isCreatingCategory, startCategoryTransition] = useTransition();
  const [selectedType, setSelectedType] = useState("STANDARD");
  const isApproval = mode === "approval";
  const isEditingExisting = Boolean(productId) && !isApproval;
  const showInitialQuantities = !isEditingExisting;

  useEffect(() => {
    if (!open) {
      return;
    }

    let cancelled = false;

    async function load() {
      setIsLoading(true);
      setError("");
      setNewData(null);
      setEditData(null);

      if (productId) {
        const result = await getProductEditDataAction(productId);
        if (cancelled) return;

        if ("error" in result && result.error) {
          setError(result.error);
          setIsLoading(false);
          return;
        }

        setEditData(result);
        setSelectedType(result.product.type);
        setFormKey((current) => current + 1);
        setIsLoading(false);
        return;
      }

      if (isApproval) {
        setError("Nenhum rascunho selecionado.");
        setIsLoading(false);
        return;
      }

      const result = await getProductFormDataAction();
      if (cancelled) return;

      setSelectedType("STANDARD");
      setNewData(result);
      setFormKey((current) => current + 1);
      setIsLoading(false);
    }

    void load();

    return () => {
      cancelled = true;
    };
  }, [open, productId, isApproval]);

  function handleSubmit() {
    if (!formRef.current) {
      return;
    }

    startSaveTransition(async () => {
      setError("");
      const formData = new FormData(formRef.current!);

      if (isApproval) {
        if (!productId) {
          setError("Nenhum rascunho selecionado.");
          return;
        }

        const result = await approveAndSaveDraftProduct(
          formData,
          productId,
          reviewSortDir,
        );

        if ("error" in result && result.error) {
          setError(result.error);
          return;
        }

        await Promise.all([
          queryClient.invalidateQueries({ queryKey: ["products"] }),
          queryClient.invalidateQueries({ queryKey: ["product-drafts"] }),
          queryClient.invalidateQueries({ queryKey: ["product-drafts-count"] }),
        ]);

        if (result.nextId) {
          onProductIdChange?.(result.nextId);
          return;
        }

        onProductIdChange?.(null);
        onOpenChange(false);
        return;
      }

      const result = await saveProduct(formData, productId ?? undefined);

      if ("error" in result && result.error) {
        setError(result.error);
        return;
      }

      await queryClient.invalidateQueries({ queryKey: ["products"] });
      onOpenChange(false);
    });
  }

  function handleCreateCategory() {
    if (!categoryName.trim()) {
      return;
    }

    startCategoryTransition(async () => {
      const payload = new FormData();
      payload.set("name", categoryName.trim());
      await createCategory(payload);

      if (productId) {
        const refreshed = await getProductEditDataAction(productId);
        if (!("error" in refreshed && refreshed.error)) {
          setEditData(refreshed);
          setFormKey((current) => current + 1);
        }
      } else {
        const refreshed = await getProductFormDataAction();
        setNewData(refreshed);
      }

      setCategoryName("");
    });
  }

  const isEdit = Boolean(productId);
  const product = editData?.product;
  const formOptions = editData ?? newData;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] max-w-3xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>
            {isApproval
              ? "Aprovar produto"
              : isEdit
                ? "Editar produto"
                : "Novo produto"}
          </DialogTitle>
          <DialogDescription>
            {isApproval
              ? "Ajuste o que for preciso e salve para liberar à venda. O próximo rascunho abre em seguida."
              : isEdit
                ? "Atualize os dados comerciais e a composição do produto."
                : "Cadastre produtos comuns, doses e combos."}
          </DialogDescription>
        </DialogHeader>

        {isLoading ? (
          <p className="py-8 text-center text-sm text-muted-foreground">
            Carregando formulário...
          </p>
        ) : error && !formOptions ? (
          <p className="py-4 text-sm text-destructive">{error}</p>
        ) : formOptions ? (
          <form
            ref={formRef}
            key={formKey}
            className="space-y-4"
            onSubmit={(event) => {
              event.preventDefault();
              handleSubmit();
            }}
          >
            <div className="grid gap-4 sm:grid-cols-2">
              <label className="text-sm font-medium">
                Código (opcional)
                <input
                  name="code"
                  defaultValue={product?.code ?? ""}
                  className="mt-2 w-full rounded-lg border border-slate-300 p-3"
                  placeholder="Gerado automaticamente se vazio"
                />
              </label>

              <label className="text-sm font-medium">
                Código de barras
                <input
                  name="barcode"
                  defaultValue={product?.barcode ?? ""}
                  className="mt-2 w-full rounded-lg border border-slate-300 p-3"
                  placeholder="EAN"
                />
              </label>

              <label className="text-sm font-medium sm:col-span-2">
                Nome *
                <input
                  name="name"
                  required
                  defaultValue={product?.name ?? ""}
                  className="mt-2 w-full rounded-lg border border-slate-300 p-3"
                  placeholder="Ex.: Whisky 1L, Skol Lata ou Skol Fardo"
                />
              </label>

              <label className="text-sm font-medium sm:col-span-2">
                Descrição
                <textarea
                  name="description"
                  rows={2}
                  defaultValue={product?.description ?? ""}
                  className="mt-2 w-full rounded-lg border border-slate-300 p-3"
                />
              </label>

              <div className="sm:col-span-2">
                <ProductImageField initialUrl={product?.imageUrl || null} />
              </div>

              <label className="text-sm font-medium sm:col-span-2">
                Categoria *
                <select
                  name="categoryId"
                  required
                  defaultValue={product?.categoryId ?? ""}
                  className="mt-2 w-full rounded-lg border border-slate-300 bg-white p-3"
                >
                  <option value="" disabled>
                    Selecione uma categoria
                  </option>
                  {formOptions.categories.map((category) => (
                    <option key={category.id} value={category.id}>
                      {category.name}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            <ProductTypeFields
              products={formOptions.comboProducts}
              surchargeGroups={formOptions.surchargeGroups}
              packagingChildProducts={formOptions.packagingChildProducts}
              packagingParentProducts={formOptions.packagingParentProducts}
              showInitialQuantities={showInitialQuantities}
              excludeProductId={product?.id}
              onTypeChange={setSelectedType}
              initial={
                product
                  ? {
                      type: product.type,
                      packagingMode: product.packagingMode,
                      unit: product.unit as "UNIT" | "ML" | "GRAM",
                      packagingName: product.packagingName,
                      packagingConversionFactor:
                        product.packagingConversionFactor,
                      minStock: product.minStock,
                      initialStock: showInitialQuantities
                        ? product.initialStock
                        : undefined,
                      initialOpenQuantity: showInitialQuantities
                        ? product.initialOpenQuantity
                        : undefined,
                      packagingParentProductId:
                        product.packagingParentProductId,
                      packagingParentProductName:
                        product.packagingParentProductName,
                      packagingParentQuantity: product.packagingParentQuantity,
                      packagingChildProductId: product.packagingChildProductId,
                      packagingChildProductName:
                        product.packagingChildProductName,
                      packagingChildQuantity: product.packagingChildQuantity,
                      compositionGroups: editData?.initialCompositionGroups,
                      fixedConsumptions: editData?.initialFixedConsumptions,
                      comboItems: editData?.initialComboItems,
                      comboChoiceGroups: editData?.initialComboChoiceGroups,
                      comboItemNames: editData?.initialComboItemNames,
                    }
                  : undefined
              }
            />

            {selectedType === "STANDARD" || selectedType === "SUPPLY" ? (
              <div className="grid gap-4 sm:grid-cols-2">
                <label className="text-sm font-medium">
                  Preço de venda (R$) *
                  <CurrencyFormField
                    name="salePrice"
                    required
                    defaultValue={product?.salePrice ?? ""}
                    className="mt-2 w-full rounded-lg border border-slate-300 p-3"
                  />
                </label>

                <label className="text-sm font-medium">
                  Custo de compra (R$)
                  <CurrencyFormField
                    name="purchaseCost"
                    allowZero
                    defaultValue={product?.purchaseCost ?? "0"}
                    className="mt-2 w-full rounded-lg border border-slate-300 p-3"
                  />
                </label>
              </div>
            ) : selectedType === "FRACTIONAL" ||
              selectedType === "COMBO" ? (
              <div className="grid gap-4 sm:grid-cols-2">
                <label className="text-sm font-medium">
                  Preço-base de venda (R$) *
                  <CurrencyFormField
                    name="salePrice"
                    required
                    defaultValue={product?.salePrice ?? ""}
                    className="mt-2 w-full rounded-lg border border-slate-300 p-3"
                  />
                </label>
                <p className="self-end text-sm text-slate-500">
                  O preço final será calculado com os acréscimos das opções
                  escolhidas no PDV.
                </p>
                <input type="hidden" name="purchaseCost" value="0" />
              </div>
            ) : (
              <>
                <input type="hidden" name="salePrice" value="0" />
                <input type="hidden" name="purchaseCost" value="0" />
              </>
            )}

            <div>
              <p className="text-sm font-medium">Nova categoria</p>
              <div className="mt-2 flex flex-wrap gap-2">
                <input
                  value={categoryName}
                  onChange={(event) => setCategoryName(event.target.value)}
                  placeholder="Nome da nova categoria"
                  className="min-w-0 flex-1 rounded-lg border border-slate-300 p-3"
                />
                <Button
                  type="button"
                  variant="secondary"
                  disabled={isCreatingCategory || !categoryName.trim()}
                  onClick={handleCreateCategory}
                >
                  {isCreatingCategory ? "Criando..." : "Criar categoria"}
                </Button>
              </div>
            </div>

            {error ? <p className="text-sm text-destructive">{error}</p> : null}
          </form>
        ) : null}

        <DialogFooter>
          <Button
            type="button"
            variant="outline"
            onClick={() => onOpenChange(false)}
            disabled={isSaving}
          >
            Cancelar
          </Button>
          <Button
            type="button"
            className="bg-emerald-600 hover:bg-emerald-700"
            disabled={isSaving || isLoading}
            onClick={handleSubmit}
          >
            {isSaving
              ? "Salvando..."
              : isApproval
                ? "Salvar e liberar"
                : "Salvar"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}