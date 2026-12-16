"use server";

import { headers } from "next/headers";

import { auth } from "@/lib/auth";
import { canManageSystemBackup } from "@/lib/permissions";
import { prisma } from "@/lib/prisma";
import {
  disconnectGoogleBackup,
  getBackupStatus,
  runManualBackup,
  type BackupStatus,
} from "@/modules/backup/service";

async function assertBackupPermission() {
  const session = await auth.api.getSession({
    headers: await headers(),
  });

  if (!session) {
    throw new Error("Faça login novamente.");
  }

  const user = await prisma.user.findUnique({
    where: { id: session.user.id },
    select: {
      active: true,
      role: true,
      accesses: { select: { module: true } },
    },
  });

  if (!user || !user.active || !canManageSystemBackup(user)) {
    throw new Error("Sem permissão para gerenciar backup.");
  }

  return session;
}

export async function getBackupStatusAction(): Promise<BackupStatus> {
  await assertBackupPermission();
  return getBackupStatus();
}

export async function runBackupNowAction(): Promise<{
  ok: true;
  fileName: string;
  pruned: number;
}> {
  await assertBackupPermission();
  const result = await runManualBackup();
  return {
    ok: true,
    fileName: result.fileName,
    pruned: result.pruned,
  };
}

export async function disconnectGoogleBackupAction(): Promise<{ ok: true }> {
  await assertBackupPermission();
  await disconnectGoogleBackup();
  return { ok: true };
}
