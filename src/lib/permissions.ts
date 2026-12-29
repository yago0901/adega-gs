
import { headers } from "next/headers";
import { redirect } from "next/navigation";

import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export const ALL_MODULES = [
  "POS",
  "STOCK",
  "EMPLOYEES",
  "PRODUCTS",
  "FINANCE",
  "HISTORY",
  "CUSTOMERS",
  "FIADOS",
  "MOTOBOYS",
] as const;

export type AppModule = (typeof ALL_MODULES)[number];

export function canManageSystemBackup(user: {
  role: string;
  accesses: { module: string }[];
}): boolean {
  if (user.role === "ADMIN") return true;
  const modules = new Set(user.accesses.map((access) => access.module));
  return ALL_MODULES.every((module) => modules.has(module));
}

export async function requireBackupAccess() {
  const session = await auth.api.getSession({
    headers: await headers(),
  });

  if (!session) {
    redirect("/");
  }

  const user = await prisma.user.findUnique({
    where: { id: session.user.id },
    select: {
      active: true,
      role: true,
      accesses: { select: { module: true } },
    },
  });

  if (!user || !user.active) {
    redirect("/");
  }

  if (!canManageSystemBackup(user)) {
    redirect("/dashboard/settings");
  }

  return { session, user };
}

export async function requireModuleAccess(
  module:
    | "POS"
    | "STOCK"
    | "EMPLOYEES"
    | "PRODUCTS"
    | "FINANCE"
    | "HISTORY"
    | "CUSTOMERS"
    | "FIADOS"
    | "MOTOBOYS"
) {
  const session = await auth.api.getSession({
    headers: await headers(),
  });

  if (!session) {
    redirect("/");
  }

  const user = await prisma.user.findUnique({
    where: { id: session.user.id },
    select: {
      active: true,
      role: true,
      accesses: {
        select: { module: true },
      },
    },
  });

  if (!user || !user.active) {
    redirect("/");
  }

  const hasAccess =
    user.role === "ADMIN" ||
    user.accesses.some((access) => access.module === module);

  if (!hasAccess) {
    redirect("/dashboard");
  }

  return session;
}

/** Mesma regra de requireModuleAccess, sem redirecionar (para rotas de API). */
export async function hasModuleAccess(module: AppModule): Promise<boolean> {
  const session = await auth.api.getSession({
    headers: await headers(),
  });
  if (!session) return false;

  const user = await prisma.user.findUnique({
    where: { id: session.user.id },
    select: {
      active: true,
      role: true,
      accesses: { select: { module: true } },
    },
  });
  if (!user?.active) return false;

  return (
    user.role === "ADMIN" ||
    user.accesses.some((access) => access.module === module)
  );
}

export async function requireAnyModuleAccess(
  modules: Array<
    | "POS"
    | "STOCK"
    | "EMPLOYEES"
    | "PRODUCTS"
    | "FINANCE"
    | "HISTORY"
    | "CUSTOMERS"
    | "FIADOS"
    | "MOTOBOYS"
  >,
) {
  const session = await auth.api.getSession({
    headers: await headers(),
  });

  if (!session) {
    redirect("/");
  }

  const user = await prisma.user.findUnique({
    where: { id: session.user.id },
    select: {
      active: true,
      role: true,
      accesses: {
        select: { module: true },
      },
    },
  });

  if (!user || !user.active) {
    redirect("/");
  }

  const allowed =
    user.role === "ADMIN" ||
    user.accesses.some((access) => modules.includes(access.module));

  if (!allowed) {
    redirect("/dashboard");
  }

  return session;
}

export async function requireAdmin() {
  const session = await auth.api.getSession({
    headers: await headers(),
  });

  if (!session) {
    redirect("/");
  }

  const user = await prisma.user.findUnique({
    where: { id: session.user.id },
    select: {
      active: true,
      role: true,
    },
  });

  if (!user || !user.active) {
    redirect("/");
  }

  if (user.role !== "ADMIN") {
    redirect("/dashboard");
  }

  return session;
}

export type EmployeesManagerScope = {
  isAdmin: boolean;
  modules: Set<string>;
  canManageCashRegister: boolean;
};

export async function requireEmployeesManager(): Promise<{
  session: Awaited<ReturnType<typeof requireModuleAccess>>;
  scope: EmployeesManagerScope;
}> {
  const session = await requireModuleAccess("EMPLOYEES");

  const user = await prisma.user.findUnique({
    where: { id: session.user.id },
    select: {
      role: true,
      accesses: {
        select: {
          module: true,
          canManageCashRegister: true,
        },
      },
    },
  });

  const accesses = user?.accesses ?? [];

  return {
    session,
    scope: {
      isAdmin: user?.role === "ADMIN",
      modules: new Set(accesses.map((access) => access.module)),
      canManageCashRegister: accesses.some(
        (access) => access.module === "POS" && access.canManageCashRegister,
      ),
    },
  };
}

export async function requireCashRegisterManagement() {
  const session = await requireModuleAccess("POS");

  const user = await prisma.user.findUnique({
    where: { id: session.user.id },
    select: {
      role: true,
      accesses: {
        where: { module: "POS" },
        select: {
          canManageCashRegister: true,
        },
      },
    },
  });

  if (
    user?.role !== "ADMIN" &&
    !user?.accesses.some((access) => access.canManageCashRegister)
  ) {
    throw new Error(
      "Você não tem permissão para abrir ou fechar o caixa.",
    );
  }

  return session;
}
