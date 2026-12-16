import "server-only";

import { decryptSecret, encryptSecret } from "@/lib/backup/crypto";
import { buildCompressedBackup } from "@/lib/backup/export-data";
import {
  ensureBackupFolder,
  pruneOldBackups,
  uploadBackupFile,
} from "@/lib/backup/google-drive";
import {
  fetchGoogleEmail,
  grantsGmailSend,
  refreshAccessToken,
  resolveGrantedScopes,
  type GoogleTokenResponse,
} from "@/lib/backup/google-oauth";
import { prisma } from "@/lib/prisma";

const CONNECTION_ID = "default";

export type BackupStatus = {
  configured: boolean;
  connected: boolean;
  emailReady: boolean;
  googleEmail: string | null;
  lastBackupAt: string | null;
  lastBackupFileName: string | null;
  lastBackupError: string | null;
  connectedAt: string | null;
};

export function isGoogleBackupEnvConfigured(): boolean {
  return Boolean(
    process.env.GOOGLE_CLIENT_ID?.trim() &&
      process.env.GOOGLE_CLIENT_SECRET?.trim(),
  );
}

export async function getBackupStatus(): Promise<BackupStatus> {
  const configured = isGoogleBackupEnvConfigured();
  const row = await prisma.googleDriveBackup.findUnique({
    where: { id: CONNECTION_ID },
  });

  if (!row) {
    return {
      configured,
      connected: false,
      emailReady: false,
      googleEmail: null,
      lastBackupAt: null,
      lastBackupFileName: null,
      lastBackupError: null,
      connectedAt: null,
    };
  }

  return {
    configured,
    connected: true,
    emailReady: grantsGmailSend(row.grantedScopes),
    googleEmail: row.googleEmail,
    lastBackupAt: row.lastBackupAt?.toISOString() ?? null,
    lastBackupFileName: row.lastBackupFileName,
    lastBackupError: row.lastBackupError,
    connectedAt: row.connectedAt.toISOString(),
  };
}

export async function saveGoogleConnection(input: {
  tokens: GoogleTokenResponse;
  userId: string;
}) {
  if (!input.tokens.refresh_token) {
    throw new Error(
      "O Google não devolveu refresh token. Desvincule o app em myaccount.google.com/permissions e tente de novo com prompt=consent.",
    );
  }

  const email = await fetchGoogleEmail(input.tokens.access_token);
  const grantedScopes = await resolveGrantedScopes(input.tokens);
  const folderId = await ensureBackupFolder(input.tokens.access_token, null);

  await prisma.googleDriveBackup.upsert({
    where: { id: CONNECTION_ID },
    create: {
      id: CONNECTION_ID,
      googleEmail: email,
      encryptedRefreshToken: encryptSecret(input.tokens.refresh_token),
      grantedScopes,
      folderId,
      connectedByUserId: input.userId,
      lastBackupError: null,
    },
    update: {
      googleEmail: email,
      encryptedRefreshToken: encryptSecret(input.tokens.refresh_token),
      grantedScopes,
      folderId,
      connectedByUserId: input.userId,
      connectedAt: new Date(),
      lastBackupError: null,
    },
  });

  return {
    email,
    gmailSend: grantsGmailSend(grantedScopes),
  };
}

export async function getGoogleSendAccess() {
  const row = await prisma.googleDriveBackup.findUnique({
    where: { id: CONNECTION_ID },
  });

  if (!row || !grantsGmailSend(row.grantedScopes)) {
    return null;
  }

  const refreshToken = decryptSecret(row.encryptedRefreshToken);
  const tokens = await refreshAccessToken(refreshToken);

  return {
    accessToken: tokens.access_token,
    from: row.googleEmail,
  };
}

export async function disconnectGoogleBackup() {
  await prisma.googleDriveBackup.deleteMany({ where: { id: CONNECTION_ID } });
}

async function getAccessTokenFromStore(): Promise<{
  accessToken: string;
  folderId: string | null;
  refreshToken: string;
}> {
  const row = await prisma.googleDriveBackup.findUnique({
    where: { id: CONNECTION_ID },
  });

  if (!row) {
    throw new Error("Nenhuma conta Google vinculada.");
  }

  const refreshToken = decryptSecret(row.encryptedRefreshToken);
  const tokens = await refreshAccessToken(refreshToken);

  return {
    accessToken: tokens.access_token,
    folderId: row.folderId,
    refreshToken,
  };
}

export async function runManualBackup() {
  const { accessToken, folderId } = await getAccessTokenFromStore();
  const folder = await ensureBackupFolder(accessToken, folderId);
  const { fileName, body } = await buildCompressedBackup();

  try {
    const uploaded = await uploadBackupFile({
      accessToken,
      folderId: folder,
      fileName,
      body,
    });

    const pruned = await pruneOldBackups(accessToken, folder, uploaded.id);

    await prisma.googleDriveBackup.update({
      where: { id: CONNECTION_ID },
      data: {
        folderId: folder,
        lastBackupAt: new Date(),
        lastBackupFileId: uploaded.id,
        lastBackupFileName: uploaded.name,
        lastBackupError: null,
      },
    });

    return {
      fileName: uploaded.name,
      pruned,
      byteLength: body.byteLength,
    };
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Falha desconhecida no backup.";
    await prisma.googleDriveBackup.update({
      where: { id: CONNECTION_ID },
      data: { lastBackupError: message, folderId: folder },
    });
    throw error;
  }
}
