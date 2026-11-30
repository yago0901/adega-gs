import { connection } from "next/server";
import { requireAdmin } from "@/lib/permissions";
import { listEmployees } from "@/modules/employees/list";
import { EmployeeManagement } from "./employee-management";

export const instant = false;

export default async function EmployeesPage() {
  await connection();
  await requireAdmin();

  const initial = await listEmployees({ page: 1, pageSize: 20 });

  return (
    <main className="space-y-5">
      <div>
        <h1 className="text-2xl font-bold">Funcionários</h1>
        <p className="mt-1 text-sm text-slate-500">
          Gerencie funcionários e suas permissões de acesso.
        </p>
      </div>

      <EmployeeManagement initial={initial} />
    </main>
  );
}
