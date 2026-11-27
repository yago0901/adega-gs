import Link from "next/link";
import { Suspense } from "react";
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
    <main className="min-h-screen bg-slate-100 p-5 md:p-8">
      <div className="mx-auto max-w-3xl space-y-6">
        <div>
          <Link
            href="/dashboard"
            className="text-sm text-emerald-700 hover:underline"
          >
            ← Dashboard
          </Link>
          <h1 className="mt-3 text-2xl font-bold">Preferências</h1>
          <p className="mt-1 text-sm text-slate-500">
            Impressão do caixa, download do agente e ajustes deste computador.
          </p>
        </div>

        <SettingsClient />
      </div>
    </main>
  );
}
