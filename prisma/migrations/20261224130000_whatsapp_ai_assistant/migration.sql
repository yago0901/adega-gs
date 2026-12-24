-- CreateEnum
CREATE TYPE "AiConversationStatus" AS ENUM ('BOT_ACTIVE', 'HUMAN_PAUSED', 'CLOSED');

-- CreateEnum
CREATE TYPE "AiMessageDirection" AS ENUM ('INBOUND', 'OUTBOUND');

-- CreateEnum
CREATE TYPE "AiMessageType" AS ENUM ('TEXT', 'AUDIO', 'IMAGE');

-- CreateEnum
CREATE TYPE "DeliveryDraftOrigin" AS ENUM ('POS', 'WHATSAPP_AI');

-- CreateTable
CREATE TABLE "AiAssistantConfig" (
    "id" TEXT NOT NULL DEFAULT 'default',
    "enabled" BOOLEAN NOT NULL DEFAULT false,
    "welcomeMessage" TEXT,
    "pixKey" TEXT,
    "openTime" TEXT NOT NULL DEFAULT '11:00',
    "closeTime" TEXT NOT NULL DEFAULT '03:00',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AiAssistantConfig_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AiConversation" (
    "id" TEXT NOT NULL,
    "channel" TEXT NOT NULL DEFAULT 'WHATSAPP',
    "phone" TEXT NOT NULL,
    "phoneNormalized" TEXT NOT NULL,
    "status" "AiConversationStatus" NOT NULL DEFAULT 'BOT_ACTIVE',
    "memory" JSONB,
    "lastMessageAt" TIMESTAMP(3),
    "customerId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AiConversation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AiMessage" (
    "id" TEXT NOT NULL,
    "direction" "AiMessageDirection" NOT NULL,
    "type" "AiMessageType" NOT NULL DEFAULT 'TEXT',
    "content" TEXT NOT NULL,
    "toolCalls" JSONB,
    "conversationId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AiMessage_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "AiConversation_channel_phoneNormalized_key" ON "AiConversation"("channel", "phoneNormalized");

-- CreateIndex
CREATE INDEX "AiConversation_customerId_idx" ON "AiConversation"("customerId");

-- CreateIndex
CREATE INDEX "AiConversation_lastMessageAt_idx" ON "AiConversation"("lastMessageAt");

-- CreateIndex
CREATE INDEX "AiMessage_conversationId_createdAt_idx" ON "AiMessage"("conversationId", "createdAt");

-- AddForeignKey
ALTER TABLE "AiConversation" ADD CONSTRAINT "AiConversation_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "Customer"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AiMessage" ADD CONSTRAINT "AiMessage_conversationId_fkey" FOREIGN KEY ("conversationId") REFERENCES "AiConversation"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AlterTable
ALTER TABLE "DeliveryDraft" ADD COLUMN "origin" "DeliveryDraftOrigin" NOT NULL DEFAULT 'POS',
ADD COLUMN "aiConversationId" TEXT,
ADD COLUMN "aiPaymentPreference" TEXT;

-- CreateIndex
CREATE INDEX "DeliveryDraft_origin_idx" ON "DeliveryDraft"("origin");

-- CreateIndex
CREATE INDEX "DeliveryDraft_aiConversationId_idx" ON "DeliveryDraft"("aiConversationId");

-- AddForeignKey
ALTER TABLE "DeliveryDraft" ADD CONSTRAINT "DeliveryDraft_aiConversationId_fkey" FOREIGN KEY ("aiConversationId") REFERENCES "AiConversation"("id") ON DELETE SET NULL ON UPDATE CASCADE;
