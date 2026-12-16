-- CreateTable
CREATE TABLE "GoogleDriveBackup" (
    "id" TEXT NOT NULL DEFAULT 'default',
    "googleEmail" TEXT NOT NULL,
    "encryptedRefreshToken" TEXT NOT NULL,
    "folderId" TEXT,
    "lastBackupAt" TIMESTAMP(3),
    "lastBackupFileId" TEXT,
    "lastBackupFileName" TEXT,
    "lastBackupError" TEXT,
    "connectedByUserId" TEXT,
    "connectedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "GoogleDriveBackup_pkey" PRIMARY KEY ("id")
);
