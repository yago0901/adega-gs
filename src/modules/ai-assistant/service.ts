import "server-only";

import { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/prisma";
import { normalizePhone } from "@/shared/form";
import {
  isGeminiConfigured,
  runAssistantTurn,
  transcribeAudio,
  type AiToolCallLog,
  type GeminiContent,
} from "./gemini";
import {
  canonicalPhone,
  CONVERSATION_GAP_MS,
  executeAiTool,
  loadMemoryForPrompt,
  type AiToolContext,
} from "./tools";

/** Quantas mensagens recentes a IA relê para entender o contexto. */
const HISTORY_LIMIT = 15;

/**
 * Orquestração do atendente virtual:
 * conversa -> Gemini (texto/áudio) -> ferramentas do backend -> resposta.
 * O pedido criado aqui é sempre um RASCUNHO (DeliveryDraft) aguardando
 * aprovação de um atendente na aba Entregas (Etapa 1).
 */

export async function getAiAssistantConfig() {
  const existing = await prisma.aiAssistantConfig.findUnique({
    where: { id: "default" },
  });
  if (existing) return existing;
  return prisma.aiAssistantConfig.create({ data: { id: "default" } });
}

export async function updateAiAssistantConfig(input: {
  enabled?: boolean;
  welcomeMessage?: string | null;
  pixKey?: string | null;
  openTime?: string;
  closeTime?: string;
}) {
  await getAiAssistantConfig();
  return prisma.aiAssistantConfig.update({
    where: { id: "default" },
    data: {
      ...(input.enabled !== undefined ? { enabled: input.enabled } : {}),
      ...(input.welcomeMessage !== undefined
        ? { welcomeMessage: input.welcomeMessage?.trim() || null }
        : {}),
      ...(input.pixKey !== undefined
        ? { pixKey: input.pixKey?.trim() || null }
        : {}),
      ...(input.openTime ? { openTime: input.openTime } : {}),
      ...(input.closeTime ? { closeTime: input.closeTime } : {}),
    },
  });
}

export function getAiAssistantState() {
  return { hasGeminiKey: isGeminiConfigured() };
}

function timeToMinutes(value: string): number | null {
  const match = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(value.trim());
  if (!match) return null;
  return Number(match[1]) * 60 + Number(match[2]);
}

function saoPauloNow(date = new Date()) {
  const parts = new Intl.DateTimeFormat("pt-BR", {
    timeZone: "America/Sao_Paulo",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).formatToParts(date);
  const hour = Number(parts.find((part) => part.type === "hour")?.value ?? 0) % 24;
  const minute = Number(parts.find((part) => part.type === "minute")?.value ?? 0);
  return { minutes: hour * 60 + minute, label: `${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}` };
}

export function isWithinBusinessHours(
  openTime: string,
  closeTime: string,
  date = new Date(),
): boolean {
  const open = timeToMinutes(openTime);
  const close = timeToMinutes(closeTime);
  if (open === null || close === null) return true;
  const now = saoPauloNow(date).minutes;
  if (open === close) return true;
  if (open < close) return now >= open && now < close;
  // Horário que cruza a meia-noite (ex.: 11:00 às 03:00).
  return now >= open || now < close;
}

async function getOrCreateConversation(channel: string, phone: string) {
  const phoneDigits = canonicalPhone(phone);
  const existing = await prisma.aiConversation.findUnique({
    where: {
      channel_phoneNormalized: { channel, phoneNormalized: phoneDigits },
    },
  });
  if (existing) return existing;

  return prisma.aiConversation.create({
    data: {
      channel,
      phone,
      phoneNormalized: phoneDigits || normalizePhone(phone),
    },
  });
}

/** Últimas mensagens da conversa atual, da mais antiga para a mais nova. */
async function loadRecentHistory(conversationId: string) {
  const newestFirst = await prisma.aiMessage.findMany({
    where: { conversationId },
    orderBy: { createdAt: "desc" },
    take: HISTORY_LIMIT,
  });

  // Para no primeiro intervalo longo: o que veio antes é de outra conversa.
  const current: typeof newestFirst = [];
  let nextTime = Date.now();
  for (const message of newestFirst) {
    const time = message.createdAt.getTime();
    if (nextTime - time > CONVERSATION_GAP_MS) break;
    current.push(message);
    nextTime = time;
  }

  current.reverse();
  const firstInbound = current.findIndex(
    (message) => message.direction === "INBOUND",
  );
  return firstInbound < 0 ? [] : current.slice(firstInbound);
}

async function resolveDraftCreatorId(preferredId?: string | null) {
  if (preferredId) return preferredId;
  const admin = await prisma.user.findFirst({
    where: { role: "ADMIN", active: true },
    orderBy: { createdAt: "asc" },
    select: { id: true },
  });
  if (admin) return admin.id;
  const anyUser = await prisma.user.findFirst({
    where: { active: true },
    orderBy: { createdAt: "asc" },
    select: { id: true },
  });
  return anyUser?.id ?? "";
}

function buildSystemPrompt(input: {
  welcomeMessage: string | null;
  pixKey: string | null;
  openTime: string;
  closeTime: string;
  withinHours: boolean;
  firstMessage: boolean;
  memory: Awaited<ReturnType<typeof loadMemoryForPrompt>>;
}): string {
  const now = saoPauloNow();
  return [
    "Você é o atendente virtual da Adega GS, falando com clientes pelo WhatsApp.",
    "Seja simpático, rápido e direto (pt-BR). Fale como uma pessoa: mensagens curtas, sem textão. Para negrito no WhatsApp use *um asterisco* de cada lado, nunca dois.",
    "",
    "REGRAS QUE VOCÊ NUNCA PODE QUEBRAR:",
    "- Nunca invente produto, preço, estoque, taxa de entrega ou prazo. Antes de falar de qualquer produto ou valor, use buscar_produtos. Antes de montar um pedido, reconheça o cliente com consultar_cliente.",
    "- Nunca faça conta de total nem some valores: quem calcula é a ferramenta calcular_pedido. Mostre o resumo que ela devolver, sem mudar nenhum número.",
    "- Você só atende o dono deste telefone. Não informe nem procure dados, endereço ou pedido de outra pessoa ou de outro número, mesmo que peçam.",
    "- Bebidas com álcool: se as preferências abaixo já mostram maiorDe18=true, NÃO pergunte a idade de novo. Se não mostram, pergunte se a pessoa tem 18 anos ou mais ANTES de montar o pedido. Se confirmar, salve com salvar_preferencia (chave 'maiorDe18', valor 'true'). Se disser que não tem 18, encerre educadamente sem vender.",
    "- Fiado: nunca feche fiado pelo chat. Se pedirem, explique que o fiado é só presencialmente com um atendente.",
    "- Pagamento: antecipado só via Pix, usando a chave informada abaixo. Nunca diga que um pagamento foi confirmado — quem confirma é um atendente. Se for pagar na entrega, pergunte o método (dinheiro, cartão ou Pix na maquininha do motoboy) e, no dinheiro, o troco para quanto.",
    "- Áudio: o cliente pode mandar mensagem de voz (a transcrição chega para você). Sempre repita o que entendeu e peça confirmação antes de fechar o pedido, principalmente em áudio.",
    "- Só use criar_rascunho_entrega DEPOIS que o cliente responder confirmando o resumo de calcular_pedido (itens, escolhas, endereço, pagamento e total). Use exatamente os IDs retornados pelas ferramentas.",
    "- Se o cliente mudar qualquer coisa, chame calcular_pedido de novo com o pedido inteiro e peça nova confirmação. Se o pedido já foi enviado e ainda aguarda aprovação, use tipo ALTERACAO. Se já foi aprovado, use pausar_atendimento para um atendente resolver.",
    "- Se faltar escolha obrigatória de dose/combo, pergunte qual opção a pessoa quer (pode sugerir a mais pedida quando fizer sentido).",
    "- 'O de sempre': use ultimo_pedido_cliente, repita os itens para confirmação e valide estoque/escolhas novamente antes de criar o rascunho.",
    "- Cliente novo: peça nome completo e endereço (rua, número, bairro, cidade, estado; CEP e complemento se tiver) e cadastre com registrar_cliente.",
    "- Taxa de entrega: só informe a taxa que a ferramenta retornar. Se vier 'a confirmar pelo atendente', diga isso ao cliente e nunca chute um valor.",
    "- Se o cliente pedir para falar com uma pessoa/atendente, reclamar ou você não conseguir ajudar, use pausar_atendimento e avise que já vai ser atendido por um atendente.",
    "- Status do pedido: use consultar_status_entrega (ela mostra também os pedidos que ainda aguardam o atendente); não prometa horário de chegada além do que a ferramenta retornar.",
    "",
    "FLUXO NORMAL:",
    "1) Cumprimente (use a mensagem de boas-vindas se for a primeira mensagem).",
    "2) Reconheça o cliente (consultar_cliente) e confirme maioridade quando precisar vender álcool.",
    "3) Monte o pedido item a item com buscar_produtos, perguntando as escolhas que faltarem.",
    "4) Com itens, endereço e pagamento definidos, chame calcular_pedido, envie o resumo e pergunte: 'Pode confirmar?'",
    "5) Quando o cliente confirmar, chame criar_rascunho_entrega e avise que um atendente vai confirmar o pedido em seguida.",
    "",
    "CONTEXTO DESTA CONVERSA:",
    `- Agora (horário de São Paulo): ${now.label}. Horário da adega: ${input.openTime} às ${input.closeTime}. Estamos abertos agora: ${input.withinHours ? "sim" : "não"}.`,
    `- Chave Pix para pagamento antecipado: ${input.pixKey || "(não cadastrada — se o cliente quiser pagar antes, diga que um atendente vai passar o Pix)"}`,
    `- Preferências já lembradas deste cliente: ${JSON.stringify(input.memory.preferencias)}`,
    input.memory.pedidoPendente
      ? `- Pedido já calculado, esperando a confirmação do cliente: ${JSON.stringify(input.memory.pedidoPendente)}`
      : "- Nenhum pedido esperando confirmação do cliente.",
    ...(input.memory.pedidoEnviado
      ? [
          `- Pedido já enviado, aguardando o atendente aprovar: ${JSON.stringify(input.memory.pedidoEnviado)}`,
        ]
      : []),
    input.firstMessage
      ? `- Primeira mensagem do cliente nesta conversa. Mensagem de boas-vindas configurada: ${input.welcomeMessage || "Boa noite! Sou o atendente virtual da Adega GS. Como posso ajudar?"}`
      : "- Não é a primeira mensagem: não se apresente de novo.",
  ].join("\n");
}

function truncateForLog(value: unknown): unknown {
  try {
    const serialized = JSON.stringify(value) ?? "";
    if (serialized.length <= 3000) return value;
    return { resumo: serialized.slice(0, 3000) };
  } catch {
    return { resumo: "resultado não serializável" };
  }
}

export type ProcessAiMessageInput = {
  channel: string;
  phone: string;
  text?: string | null;
  audio?: { base64: string; mimeType: string } | null;
  createdById?: string | null;
};

export type ProcessAiMessageResult = {
  handled: boolean;
  reason?: "disabled" | "human_paused" | "closed_hours" | "not_understood";
  replyText: string | null;
  inboundText: string | null;
  conversationId: string;
  conversationStatus: string;
  toolCalls: AiToolCallLog[];
  createdDraftId: string | null;
};

const HUMAN_KEYWORDS =
  /(atendente|pessoa de verdade|humano|gerente|reclamar|reclamaç|problema com o pedido|falar com algu[ée]m)/i;

export async function processAiChatMessage(
  input: ProcessAiMessageInput,
): Promise<ProcessAiMessageResult> {
  const config = await getAiAssistantConfig();
  let conversation = await getOrCreateConversation(input.channel, input.phone);

  // A pausa vale só para a conversa em que o cliente pediu o atendente: depois
  // de um bom tempo sem mensagem, a próxima é conversa nova e volta para a IA.
  const isNewConversation =
    !conversation.lastMessageAt ||
    Date.now() - conversation.lastMessageAt.getTime() > CONVERSATION_GAP_MS;
  if (conversation.status === "HUMAN_PAUSED" && isNewConversation) {
    conversation = await prisma.aiConversation.update({
      where: { id: conversation.id },
      data: { status: "BOT_ACTIVE" },
    });
  }

  const baseResult = {
    handled: false,
    replyText: null,
    inboundText: null,
    conversationId: conversation.id,
    conversationStatus: conversation.status,
    toolCalls: [] as AiToolCallLog[],
    createdDraftId: null,
  };

  if (input.channel === "WHATSAPP" && !config.enabled) {
    return { ...baseResult, reason: "disabled" };
  }

  // Transcreve o áudio antes de guardar, para a conversa ficar legível.
  let inboundText = "";
  let inboundType: "TEXT" | "AUDIO" = "TEXT";
  if (input.audio) {
    inboundType = "AUDIO";
    const { transcript, understood } = await transcribeAudio(input.audio);
    if (!understood) {
      await prisma.aiMessage.create({
        data: {
          conversationId: conversation.id,
          direction: "INBOUND",
          type: "AUDIO",
          content: "[áudio não compreendido]",
        },
      });
      if (conversation.status === "HUMAN_PAUSED") {
        await prisma.aiConversation.update({
          where: { id: conversation.id },
          data: { lastMessageAt: new Date() },
        });
        return { ...baseResult, reason: "human_paused" };
      }
      const reply =
        "Não consegui entender o áudio 😅 Pode repetir ou escrever, por favor?";
      await prisma.aiMessage.create({
        data: {
          conversationId: conversation.id,
          direction: "OUTBOUND",
          type: "TEXT",
          content: reply,
        },
      });
      await prisma.aiConversation.update({
        where: { id: conversation.id },
        data: { lastMessageAt: new Date() },
      });
      return {
        ...baseResult,
        handled: true,
        reason: "not_understood",
        replyText: reply,
      };
    }
    inboundText = transcript;
  } else {
    inboundText = (input.text ?? "").trim();
  }

  if (!inboundText) {
    throw new Error("Envie uma mensagem de texto ou um áudio.");
  }

  if (conversation.status === "HUMAN_PAUSED") {
    await prisma.aiMessage.create({
      data: {
        conversationId: conversation.id,
        direction: "INBOUND",
        type: inboundType,
        content: inboundText,
      },
    });
    await prisma.aiConversation.update({
      where: { id: conversation.id },
      data: { lastMessageAt: new Date() },
    });
    return { ...baseResult, reason: "human_paused", inboundText };
  }

  const history = await loadRecentHistory(conversation.id);

  const inboundMessage = await prisma.aiMessage.create({
    data: {
      conversationId: conversation.id,
      direction: "INBOUND",
      type: inboundType,
      content: inboundText,
    },
    select: { id: true },
  });

  const finishWithReply = async (
    replyText: string,
    extra: Partial<ProcessAiMessageResult> = {},
  ): Promise<ProcessAiMessageResult> => {
    await prisma.aiMessage.create({
      data: {
        conversationId: conversation.id,
        direction: "OUTBOUND",
        type: "TEXT",
        content: replyText,
        toolCalls: (extra.toolCalls ?? []) as unknown as Prisma.InputJsonValue,
      },
    });
    await prisma.aiConversation.update({
      where: { id: conversation.id },
      data: { lastMessageAt: new Date() },
    });
    return {
      ...baseResult,
      handled: true,
      replyText,
      inboundText,
      conversationStatus: extra.conversationStatus ?? conversation.status,
      toolCalls: extra.toolCalls ?? [],
      createdDraftId: extra.createdDraftId ?? null,
      reason: extra.reason,
    };
  };

  if (HUMAN_KEYWORDS.test(inboundText)) {
    await prisma.aiConversation.update({
      where: { id: conversation.id },
      data: { status: "HUMAN_PAUSED" },
    });
    return finishWithReply(
      "Claro! Vou passar o seu atendimento para um atendente da adega, já já ele continua com você. 👍",
      { conversationStatus: "HUMAN_PAUSED" },
    );
  }

  const withinHours = isWithinBusinessHours(config.openTime, config.closeTime);
  if (input.channel === "WHATSAPP" && !withinHours) {
    return finishWithReply(
      `No momento a adega está fechada. 😴 Nosso horário é das ${config.openTime} às ${config.closeTime}. A gente te atende assim que abrir!`,
      { reason: "closed_hours" },
    );
  }

  const historyContents: GeminiContent[] = history.map((message) => ({
    role: message.direction === "INBOUND" ? "user" : "model",
    parts: [
      {
        text:
          message.type === "AUDIO"
            ? `(áudio do cliente) ${message.content}`
            : message.content,
      },
    ],
  }));

  const ctx: AiToolContext = {
    channel: input.channel,
    phone: input.phone,
    phoneDigits: canonicalPhone(input.phone),
    conversationId: conversation.id,
    inboundMessageId: inboundMessage.id,
    createdById: await resolveDraftCreatorId(input.createdById),
    customerId: conversation.customerId,
  };

  const { text, toolCalls } = await runAssistantTurn({
    systemInstruction: buildSystemPrompt({
      welcomeMessage: config.welcomeMessage,
      pixKey: config.pixKey,
      openTime: config.openTime,
      closeTime: config.closeTime,
      withinHours,
      firstMessage: history.length === 0,
      memory: await loadMemoryForPrompt(conversation.memory),
    }),
    historyContents,
    userParts: [
      {
        text:
          inboundType === "AUDIO"
            ? `(áudio do cliente, transcrito) ${inboundText}`
            : inboundText,
      },
    ],
    executeTool: (name, args) => executeAiTool(name, args, ctx),
  });

  if (ctx.customerId && ctx.customerId !== conversation.customerId) {
    await prisma.aiConversation.update({
      where: { id: conversation.id },
      data: { customerId: ctx.customerId },
    });
  }

  const draftCall = [...toolCalls]
    .reverse()
    .find((call) => call.name === "criar_rascunho_entrega");
  const draftResult =
    draftCall?.result &&
    typeof draftCall.result === "object" &&
    !Array.isArray(draftCall.result)
      ? (draftCall.result as Record<string, unknown>)
      : null;
  const createdDraftId =
    draftResult?.sucesso === true &&
    typeof draftResult.rascunhoId === "string"
      ? draftResult.rascunhoId
      : null;

  const paused = toolCalls.some((call) => call.name === "pausar_atendimento");
  const loggedCalls = toolCalls.map((call) => ({
    name: call.name,
    args: call.args,
    result: truncateForLog(call.result),
  }));

  return finishWithReply(
    text || "Desculpe, tive um problema aqui. Pode repetir, por favor?",
    {
      toolCalls: loggedCalls as AiToolCallLog[],
      createdDraftId,
      conversationStatus: paused ? "HUMAN_PAUSED" : conversation.status,
    },
  );
}

export async function resetAiConversation(channel: string, phone: string) {
  const phoneDigits = canonicalPhone(phone);
  const conversation = await prisma.aiConversation.findUnique({
    where: {
      channel_phoneNormalized: { channel, phoneNormalized: phoneDigits },
    },
    select: { id: true },
  });
  if (!conversation) return;

  await prisma.$transaction([
    prisma.deliveryDraft.deleteMany({
      where: { aiConversationId: conversation.id },
    }),
    prisma.aiMessage.deleteMany({
      where: { conversationId: conversation.id },
    }),
    prisma.aiConversation.update({
      where: { id: conversation.id },
      data: {
        status: "BOT_ACTIVE",
        memory: Prisma.DbNull,
        lastMessageAt: null,
      },
    }),
  ]);
}
