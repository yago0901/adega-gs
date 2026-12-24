import { Suspense } from "react";
import SignOutButton from "@/app/dashboard/sign-out-button";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { connection } from "next/server";

import { auth } from "@/lib/auth";
import { canManageSystemBackup } from "@/lib/permissions";
import { prisma } from "@/lib/prisma";
import { SettingsClient } from "./settings-client";

export const metadata = {
  title: "Preferências | Adega GS",
};

type SettingsSearchParams = Promise<{
  backup?: string | string[];
  message?: string | string[];
  email?: string | string[];
  gmail?: string | string[];
}>;

function firstParam(value: string | string[] | undefined): string {
  if (Array.isArray(value)) return value[0] ?? "";
  return value ?? "";
}

export default function SettingsPage({
  searchParams,
}: {
  searchParams: SettingsSearchParams;
}) {
  return (
    <Suspense
      fallback={
        <div className="p-8 text-sm text-slate-500">
          Carregando preferências...
        </div>
      }
    >
      <SettingsContent searchParams={searchParams} />
    </Suspense>
  );
}

async function SettingsContent({
  searchParams,
}: {
  searchParams: SettingsSearchParams;
}) {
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

  const canManageBackup = canManageSystemBackup(user);
  const params = await searchParams;
  const backupFlag = firstParam(params.backup);
  const email = firstParam(params.email);
  const gmail = firstParam(params.gmail);
  const message = firstParam(params.message);

  let backupFeedback = "";
  let backupError = "";
  if (backupFlag === "connected" && gmail === "0") {
    backupError = email
      ? `A conta ${email} ficou vinculada para backup, mas o Google não liberou o envio de e-mail. Ative a Gmail API no projeto e clique em Liberar envio de e-mail.`
      : "A conta ficou vinculada para backup, mas o Google não liberou o envio de e-mail.";
  } else if (backupFlag === "connected") {
    backupFeedback = email
      ? `Conta Google vinculada: ${email}. Backup e e-mails do sistema usam essa conta.`
      : "Conta Google vinculada com sucesso.";
  } else if (backupFlag === "error") {
    backupError = message || "Falha ao vincular a conta Google.";
  }

  return (
    <main className="max-w-6xl space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold">Preferências</h1>
          <p className="mt-1 text-sm text-slate-500">
            Senha, impressão do caixa, agente de impressão, atendente virtual
            {canManageBackup ? " e backup do sistema" : ""}.
          </p>
        </div>

        <SignOutButton />
      </div>

      <SettingsClient
        canManageBackup={canManageBackup}
        backupFeedback={backupFeedback}
        backupError={backupError}
      />
    </main>
  );
}
