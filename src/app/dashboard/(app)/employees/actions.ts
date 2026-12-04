"use server";

import { revalidatePath } from "next/cache";
import { requireEmployeesManager } from "@/lib/permissions";
import {
  listEmployees,
  type EmployeeListInput,
} from "@/modules/employees/list";
import {
  createEmployeeRecord,
  findUnauthorizedGrant,
  parseCreateEmployeeInput,
  parseUpdateEmployeeInput,
  toggleEmployeeStatusRecord,
  updateEmployeeRecord,
} from "@/modules/employees/service";

export async function createEmployee(formData: FormData) {
  const { scope } = await requireEmployeesManager();

  const parsed = parseCreateEmployeeInput(formData);

  if ("error" in parsed) {
    return { error: parsed.error };
  }

  const grantError = findUnauthorizedGrant(parsed, scope);

  if (grantError) {
    return { error: grantError };
  }

  const result = await createEmployeeRecord(parsed);

  if ("error" in result) {
    return { error: result.error };
  }

  revalidatePath("/dashboard/employees");
  revalidatePath("/dashboard");

  return { success: true };
}

export async function updateEmployee(formData: FormData) {
  const { scope } = await requireEmployeesManager();

  const parsed = parseUpdateEmployeeInput(formData);

  if ("error" in parsed) {
    return { error: parsed.error };
  }

  const grantError = findUnauthorizedGrant(parsed, scope);

  if (grantError) {
    return { error: grantError };
  }

  const result = await updateEmployeeRecord(parsed);

  if ("error" in result) {
    return { error: result.error };
  }

  revalidatePath("/dashboard/employees");
  revalidatePath("/dashboard");

  return { success: true };
}

export async function listEmployeesAction(input: EmployeeListInput = {}) {
  await requireEmployeesManager();
  return listEmployees(input);
}

export async function toggleEmployeeStatus(employeeId: string) {
  await requireEmployeesManager();

  const result = await toggleEmployeeStatusRecord(employeeId);

  if ("error" in result) {
    return { error: result.error };
  }

  revalidatePath("/dashboard/employees");
  revalidatePath("/dashboard");

  return { success: true };
}