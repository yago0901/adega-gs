import "server-only";

import { prisma } from "@/lib/prisma";

export type WhatsappDraftSignal = {
  id: string;
  customerName: string | null;
  /** Muda só quando o cliente envia ou altera o pedido, não quando o atendente edita. */
  sentAt: string;
};

export async function listWhatsappDraftSignals(): Promise<WhatsappDraftSignal[]> {
  const drafts = await prisma.deliveryDraft.findMany({
    where: { origin: "WHATSAPP_AI" },
    orderBy: { createdAt: "desc" },
    take: 100,
    select: {
      id: true,
      customerName: true,
      createdAt: true,
      aiPaymentPreference: true,
    },
  });

  return drafts.map((draft) => ({
    id: draft.id,
    customerName: draft.customerName,
    sentAt:
      readSentAt(draft.aiPaymentPreference) ?? draft.createdAt.toISOString(),
  }));
}

function readSentAt(raw: string | null): string | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as { enviadoEm?: unknown };
    return typeof parsed.enviadoEm === "string" ? parsed.enviadoEm : null;
  } catch {
    return null;
  }
}
