"use client";

import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { CurrencyInput } from "@/components/ui/currency-input";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { centsToDecimalString } from "@/lib/currency";
import { updateCustomersDeliveryFeeAction } from "./actions";

type BulkDeliveryFeeModalProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  customerIds: string[];
  onUpdated: (result: { updatedCount: number; skippedCount: number }) => void;
};

export function BulkDeliveryFeeModal({
  open,
  onOpenChange,
  customerIds,
  onUpdated,
}: BulkDeliveryFeeModalProps) {
  const [feeCents, setFeeCents] = useState<number | null>(null);
  const [error, setError] = useState("");
  const [isPending, startTransition] = useTransition();

  // O pai monta este modal apenas quando aberto, então o estado sempre começa limpo.
  function handleOpenChange(next: boolean) {
    if (isPending) return;

    onOpenChange(next);
  }

  function handleSave() {
    if (feeCents == null) {
      setError("Informe o valor da taxa.");
      return;
    }

    setError("");

    startTransition(async () => {
      const result = await updateCustomersDeliveryFeeAction({
        customerIds,
        deliveryFee: centsToDecimalString(feeCents),
      });

      if (!result.success) {
        setError(result.error);
        return;
      }

      onUpdated({
        updatedCount: result.updatedCount,
        skippedCount: result.skippedCount,
      });
      onOpenChange(false);
    });
  }

  const count = customerIds.length;

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Definir taxa de entrega</DialogTitle>
          <DialogDescription>
            A taxa será aplicada ao endereço padrão de{" "}
            {count === 1 ? "1 cliente selecionado" : `${count} clientes selecionados`}
            .
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-2 py-2">
          <label className="block text-sm font-medium">
            Taxa de entrega (R$)
            <CurrencyInput
              value={feeCents}
              onValueChange={setFeeCents}
              allowZero
              autoFocus
              className="mt-2 w-full rounded-lg border border-slate-300 bg-white p-3"
            />
          </label>

          {error ? <p className="text-sm text-destructive">{error}</p> : null}
        </div>

        <DialogFooter>
          <Button
            type="button"
            variant="outline"
            onClick={() => handleOpenChange(false)}
            disabled={isPending}
          >
            Cancelar
          </Button>
          <Button
            type="button"
            className="bg-emerald-600 hover:bg-emerald-700"
            onClick={handleSave}
            disabled={isPending || feeCents == null}
          >
            {isPending ? "Salvando..." : "Aplicar taxa"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
