"use server";

import { headers } from "next/headers";

import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import {
  getAiAssistantConfig,
  getAiAssistantState,
  processAiChatMessage,
  resetAiConversation,
  updateAiAssistantConfig,
  type ProcessAiMessageResult,
} from "@/modules/ai-assistant/service";

async function getAdminUser() {
  const session = await auth.api.getSession({
    headers: await headers(),
  });
  if (!session) return null;

  const user = await prisma.user.findUnique({
    where: { id: session.user.id },
    select: { active: true, role: true },
  });
  if (!user?.active || user.role !== "ADMIN") return null;
  return session;
}

export type AiAssistantConfigView = {
  enabled: boolean;
  welcomeMessage: string;
  pixKey: string;
  openTime: string;
  closeTime: string;
};

export type AiSimulatorState = {
  allowed: boolean;
  hasGeminiKey: boolean;
  config: AiAssistantConfigView | null;
};

function toConfigView(config: {
  enabled: boolean;
  welcomeMessage: string | null;
  pixKey: string | null;
  openTime: string;
  closeTime: string;
}): AiAssistantConfigView {
  return {
    enabled: config.enabled,
    welcomeMessage: config.welcomeMessage ?? "",
    pixKey: config.pixKey ?? "",
    openTime: config.openTime,
    closeTime: config.closeTime,
  };
}

export async function getAiAssistantSimulatorStateAction(): Promise<AiSimulatorState> {
  const session = await getAdminUser();
  if (!session) {
    return { allowed: false, hasGeminiKey: false, config: null };
  }

  const config = await getAiAssistantConfig();
  return {
    allowed: true,
    hasGeminiKey: getAiAssistantState().hasGeminiKey,
    config: toConfigView(config),
  };
}

export async function saveAiAssistantConfigAction(input: {
  enabled: boolean;
  welcomeMessage: string;
  pixKey: string;
  openTime: string;
  closeTime: string;
}): Promise<AiAssistantConfigView> {
  const session = await getAdminUser();
  if (!session) {
    throw new Error("Apenas administradores podem configurar o atendente virtual.");
  }

  const timePattern = /^([01]\d|2[0-3]):[0-5]\d$/;
  if (!timePattern.test(input.openTime) || !timePattern.test(input.closeTime)) {
    throw new Error("Horário de funcionamento inválido (use HH:mm).");
  }

  const config = await updateAiAssistantConfig({
    enabled: input.enabled,
    welcomeMessage: input.welcomeMessage,
    pixKey: input.pixKey,
    openTime: input.openTime,
    closeTime: input.closeTime,
  });
  return toConfigView(config);
}

export async function sendAiSimulatorMessageAction(input: {
  phone: string;
  text?: string | null;
  audioBase64?: string | null;
  audioMimeType?: string | null;
}): Promise<ProcessAiMessageResult> {
  const session = await getAdminUser();
  if (!session) {
    throw new Error("Apenas administradores podem testar o atendente virtual.");
  }

  const phoneDigits = input.phone.replace(/\D/g, "");
  if (phoneDigits.length < 10 || phoneDigits.length > 13) {
    throw new Error("Informe um telefone válido para o teste (com DDD).");
  }

  if (input.audioBase64 && input.audioBase64.length > 20_000_000) {
    throw new Error("Áudio muito grande para o teste. Envie um áudio mais curto.");
  }

  return processAiChatMessage({
    channel: "SIMULATOR",
    phone: input.phone,
    text: input.text ?? null,
    audio: input.audioBase64
      ? {
          base64: input.audioBase64,
          mimeType: input.audioMimeType || "audio/ogg",
        }
      : null,
    createdById: session.user.id,
  });
}

export async function resetAiSimulatorAction(phone: string): Promise<{ ok: true }> {
  const session = await getAdminUser();
  if (!session) {
    throw new Error("Apenas administradores podem testar o atendente virtual.");
  }

  await resetAiConversation("SIMULATOR", phone);
  return { ok: true };
}
