"use client";

import { useRouter } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";

type StockMutationFormProps = {
  action: (formData: FormData) => Promise<void>;
  className?: string;
  children: React.ReactNode;
};

export function StockMutationForm({
  action,
  className,
  children,
}: StockMutationFormProps) {
  const queryClient = useQueryClient();
  const router = useRouter();
  const [error, setError] = useState("");

  return (
    <form
      className={className}
      action={async (formData) => {
        setError("");
        const productId = String(formData.get("productId") ?? "").trim();
        if (!productId) {
          setError("Selecione um produto na lista de busca.");
          return;
        }

        try {
          await action(formData);
          await Promise.all([
            queryClient.invalidateQueries({ queryKey: ["stock-items"] }),
            queryClient.invalidateQueries({ queryKey: ["stock-movements"] }),
            queryClient.invalidateQueries({
              queryKey: ["stock-mutation-products"],
            }),
          ]);
          router.refresh();
        } catch (err) {
          setError(
            err instanceof Error
              ? err.message
              : "Não foi possível registrar a movimentação.",
          );
        }
      }}
    >
      {children}
      {error ? <p className="text-sm text-red-600">{error}</p> : null}
    </form>
  );
}
