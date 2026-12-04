import { Suspense } from "react";
import SignOutButton from "@/app/dashboard/sign-out-button";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { connection } from "next/server";

import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { SettingsClient } from "./settings-client";

export const metadata = {
  title: "Preferências | Adega GS",
};

export default function SettingsPage() {
  return (
    <Suspense
      fallback={
        <div className="p-8 text-sm text-slate-500">
          Carregando preferências...
        </div>
      }
    >
      <SettingsContent />
    </Suspense>
  );
}

async function SettingsContent() {
  await connection();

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

  if (user.role !== "ADMIN" && user.accesses.length === 0) {
    redirect("/");
  }

  return (
    <main className="max-w-6xl space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold">Preferências</h1>
          <p className="mt-1 text-sm text-slate-500">
            Senha, impressão do caixa, agente de impressão e backup do sistema.
          </p>
        </div>

        <SignOutButton />
      </div>

      <SettingsClient />
    </main>
  );
}
