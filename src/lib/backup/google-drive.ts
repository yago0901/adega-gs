const DRIVE_API = "https://www.googleapis.com/drive/v3";
const DRIVE_UPLOAD = "https://www.googleapis.com/upload/drive/v3";
export const BACKUP_FOLDER_NAME = "Backups Adega GS";
export const BACKUP_FILE_PREFIX = "adega-gs-backup-";

type DriveFile = {
  id: string;
  name: string;
  createdTime?: string;
};

async function driveJson<T>(
  accessToken: string,
  path: string,
  init?: RequestInit,
): Promise<T> {
  const response = await fetch(`${DRIVE_API}${path}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${accessToken}`,
      ...(init?.headers ?? {}),
    },
  });

  if (!response.ok) {
    const text = await response.text();
    throw new Error(`Google Drive: ${text}`);
  }

  if (response.status === 204) {
    return undefined as T;
  }

  return (await response.json()) as T;
}

export async function ensureBackupFolder(
  accessToken: string,
  existingFolderId?: string | null,
): Promise<string> {
  if (existingFolderId) {
    try {
      await driveJson(accessToken, `/files/${existingFolderId}?fields=id,trashed`);
      return existingFolderId;
    } catch {
      // pasta sumiu — cria de novo
    }
  }

  const query = [
    `name='${BACKUP_FOLDER_NAME}'`,
    "mimeType='application/vnd.google-apps.folder'",
    "trashed=false",
  ].join(" and ");

  const listed = await driveJson<{ files?: DriveFile[] }>(
    accessToken,
    `/files?q=${encodeURIComponent(query)}&spaces=drive&fields=files(id,name)`,
  );

  if (listed.files?.[0]?.id) {
    return listed.files[0].id;
  }

  const created = await driveJson<DriveFile>(accessToken, "/files", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      name: BACKUP_FOLDER_NAME,
      mimeType: "application/vnd.google-apps.folder",
    }),
  });

  return created.id;
}

export async function uploadBackupFile(input: {
  accessToken: string;
  folderId: string;
  fileName: string;
  body: Buffer;
}): Promise<DriveFile> {
  const metadata = {
    name: input.fileName,
    parents: [input.folderId],
  };

  const boundary = `adega_${Date.now()}`;
  const metaPart =
    `--${boundary}\r\n` +
    `Content-Type: application/json; charset=UTF-8\r\n\r\n` +
    `${JSON.stringify(metadata)}\r\n`;
  const filePartHeader =
    `--${boundary}\r\n` +
    `Content-Type: application/gzip\r\n\r\n`;
  const closing = `\r\n--${boundary}--`;

  const payload = Buffer.concat([
    Buffer.from(metaPart, "utf8"),
    Buffer.from(filePartHeader, "utf8"),
    input.body,
    Buffer.from(closing, "utf8"),
  ]);

  const response = await fetch(
    `${DRIVE_UPLOAD}/files?uploadType=multipart&fields=id,name,createdTime`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${input.accessToken}`,
        "Content-Type": `multipart/related; boundary=${boundary}`,
        "Content-Length": String(payload.length),
      },
      body: payload,
    },
  );

  if (!response.ok) {
    const text = await response.text();
    throw new Error(`Falha ao enviar backup ao Drive: ${text}`);
  }

  return (await response.json()) as DriveFile;
}

export async function listBackupFiles(
  accessToken: string,
  folderId: string,
): Promise<DriveFile[]> {
  const query = [
    `'${folderId}' in parents`,
    "trashed=false",
    `name contains '${BACKUP_FILE_PREFIX}'`,
  ].join(" and ");

  const listed = await driveJson<{ files?: DriveFile[] }>(
    accessToken,
    `/files?q=${encodeURIComponent(query)}&spaces=drive&fields=files(id,name,createdTime)&pageSize=200&orderBy=createdTime desc`,
  );

  return listed.files ?? [];
}

export async function deleteDriveFile(
  accessToken: string,
  fileId: string,
): Promise<void> {
  await driveJson(accessToken, `/files/${fileId}`, { method: "DELETE" });
}

/**
 * Mantém só o backup mais recente de cada mês.
 * No mês atual também fica só o mais novo (cada "Fazer backup agora" substitui o do mês).
 */
export async function pruneOldBackups(
  accessToken: string,
  folderId: string,
  keepFileId?: string,
): Promise<number> {
  const files = await listBackupFiles(accessToken, folderId);
  const byMonth = new Map<string, DriveFile[]>();

  for (const file of files) {
    const match = file.name.match(
      new RegExp(`^${BACKUP_FILE_PREFIX}(\\d{4})-(\\d{2})`),
    );
    const monthKey = match
      ? `${match[1]}-${match[2]}`
      : (file.createdTime ?? "").slice(0, 7) || "unknown";
    const list = byMonth.get(monthKey) ?? [];
    list.push(file);
    byMonth.set(monthKey, list);
  }

  const toDelete: string[] = [];

  for (const [, monthFiles] of byMonth) {
    const sorted = [...monthFiles].sort((a, b) => {
      const ta = a.createdTime ?? a.name;
      const tb = b.createdTime ?? b.name;
      return tb.localeCompare(ta);
    });
    const [, ...rest] = sorted;
    for (const file of rest) {
      if (file.id !== keepFileId) {
        toDelete.push(file.id);
      }
    }
  }

  for (const fileId of toDelete) {
    await deleteDriveFile(accessToken, fileId);
  }

  return toDelete.length;
}
