import { Suspense } from "react";
import { connection } from "next/server";

import { requireModuleAccess } from "@/lib/permissions";
import { listCustomers } from "@/modules/customers/list";
import { ClientsListClient } from "./clients-list-client";

export const metadata = {
  title: "Clientes | Adega GS",
};

export default function ClientsPage() {
  return (
    <Suspense
      fallback={
        <div className="p-8 text-sm text-slate-500">
          Carregando clientes...
        </div>
      }
    >
      <ClientsContent />
    </Suspense>
  );
}

async function ClientsContent() {
  await connection();
  await requireModuleAccess("CUSTOMERS");

  const initial = await listCustomers({ page: 1, pageSize: 20 });

  return (
    <ClientsListClient initial={initial} />
  );
}