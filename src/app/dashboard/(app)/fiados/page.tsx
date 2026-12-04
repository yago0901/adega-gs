import { Suspense } from "react";
import SignOutButton from "@/app/dashboard/sign-out-button";

import { requireModuleAccess } from "@/lib/permissions";
import { listFiados } from "@/modules/fiados/list";
import { FiadosListClient } from "./fiados-list-client";

export const metadata = {
  title: "Fiados | Adega GS",
};

export default function FiadosPage() {
  return (
    <Suspense
      fallback={
        <div className="p-8 text-sm text-slate-500">Carregando fiados...</div>
      }
    >
      <FiadosContent />
    </Suspense>
  );
}

async function FiadosContent() {
  await requireModuleAccess("FIADOS");

  const initial = await listFiados({ page: 1, pageSize: 20 });

  return (
    <main className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold">Fiados</h1>
          <p className="mt-1 text-sm text-slate-500">
            Consulte as dívidas em aberto dos clientes e acompanhe os
            recebimentos.
          </p>
        </div>

        <SignOutButton />
      </div>

      <FiadosListClient initial={initial} />
    </main>
  );
}
