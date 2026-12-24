import "server-only";

import { AI_TOOL_DECLARATIONS } from "./tools";

/**
 * Cliente REST da API do Gemini (sem SDK, só fetch).
 *
 * A chave fica em GEMINI_API_KEY no servidor (nunca vai para o navegador).
 * O modelo pode ser trocado por GEMINI_MODEL; o padrão é o Flash, que lê
 * texto, ouve áudio e lê imagem numa chamada só, com custo de centavos.
 */

export type GeminiPart = {
  text?: string;
  inlineData?: { mimeType: string; data: string };
  functionCall?: { id?: string; name: string; args?: Record<string, unknown> };
  functionResponse?: {
    id?: string;
    name: string;
    response: Record<string, unknown>;
  };
};

export type GeminiContent = {
  role?: string;
  parts: GeminiPart[];
};

export type AiToolCallLog = {
  name: string;
  args: Record<string, unknown>;
  result: unknown;
};

type GeminiResponse = {
  candidates?: {
    content?: GeminiContent;
  }[];
};

const API_BASE = "https://generativelanguage.googleapis.com/v1beta";

export function isGeminiConfigured(): boolean {
  return Boolean(process.env.GEMINI_API_KEY?.trim());
}

function getModel(): string {
  return process.env.GEMINI_MODEL?.trim() || "gemini-3.5-flash";
}

async function generateContent(body: {
  systemInstruction?: string;
  contents: GeminiContent[];
  useTools?: boolean;
}): Promise<GeminiResponse> {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    throw new Error(
      "A IA ainda não está configurada no servidor (GEMINI_API_KEY). Configure a chave no .env/Vercel e tente de novo.",
    );
  }

  const payload: Record<string, unknown> = {
    contents: body.contents,
    generationConfig: { temperature: 0.2 },
  };
  if (body.systemInstruction) {
    payload.systemInstruction = {
      parts: [{ text: body.systemInstruction }],
    };
  }
  if (body.useTools) {
    payload.tools = [{ functionDeclarations: AI_TOOL_DECLARATIONS }];
  }

  const response = await fetch(
    `${API_BASE}/models/${getModel()}:generateContent`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-goog-api-key": apiKey,
      },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(90_000),
    },
  );

  if (!response.ok) {
    const detail = (await response.text()).slice(0, 400);
    throw new Error(
      `A IA recusou a chamada (HTTP ${response.status}). ${detail}`,
    );
  }

  return (await response.json()) as GeminiResponse;
}

function contentText(content: GeminiContent | undefined): string {
  if (!content) return "";
  return content.parts
    .map((part) => (typeof part.text === "string" ? part.text : ""))
    .join("")
    .trim();
}

export async function transcribeAudio(audio: {
  base64: string;
  mimeType: string;
}): Promise<{ transcript: string; understood: boolean }> {
  const response = await generateContent({
    contents: [
      {
        role: "user",
        parts: [
          {
            text: "Transcreva fielmente, em português e em uma única linha, exatamente o que foi dito no áudio a seguir. Responda SOMENTE com a transcrição. Se não der para entender o áudio, responda exatamente NAO_ENTENDI.",
          },
          {
            inlineData: { mimeType: audio.mimeType, data: audio.base64 },
          },
        ],
      },
    ],
  });

  const transcript = contentText(response.candidates?.[0]?.content);
  if (!transcript || transcript === "NAO_ENTENDI") {
    return { transcript: "", understood: false };
  }
  return { transcript, understood: true };
}

function toFunctionResponseValue(result: unknown): Record<string, unknown> {
  if (result && typeof result === "object" && !Array.isArray(result)) {
    return result as Record<string, unknown>;
  }
  return { resultado: result };
}

/**
 * Roda um turno da conversa: chama o modelo, executa as ferramentas pedidas
 * no backend e devolve a resposta final em texto.
 */
export async function runAssistantTurn(input: {
  systemInstruction: string;
  historyContents: GeminiContent[];
  userParts: GeminiPart[];
  executeTool: (name: string, args: Record<string, unknown>) => Promise<unknown>;
}): Promise<{ text: string; toolCalls: AiToolCallLog[] }> {
  const contents: GeminiContent[] = [
    ...input.historyContents,
    { role: "user", parts: input.userParts },
  ];
  const toolCalls: AiToolCallLog[] = [];

  for (let turn = 0; turn < 8; turn++) {
    const response = await generateContent({
      systemInstruction: input.systemInstruction,
      contents,
      useTools: true,
    });
    const candidateContent = response.candidates?.[0]?.content;
    const parts = candidateContent?.parts ?? [];
    const functionCalls = parts.filter(
      (part): part is GeminiPart & { functionCall: NonNullable<GeminiPart["functionCall"]> } =>
        Boolean(part.functionCall),
    );

    if (functionCalls.length === 0) {
      return { text: contentText(candidateContent), toolCalls };
    }

    if (candidateContent) {
      contents.push(candidateContent);
    }

    const functionResponses: GeminiPart[] = [];
    for (const part of functionCalls) {
      const call = part.functionCall!;
      const args = call.args ?? {};
      const result = await input.executeTool(call.name, args);
      toolCalls.push({ name: call.name, args, result });
      functionResponses.push({
        functionResponse: {
          ...(call.id ? { id: call.id } : {}),
          name: call.name,
          response: toFunctionResponseValue(result),
        },
      });
    }
    contents.push({ role: "user", parts: functionResponses });
  }

  return {
    text: "Desculpe, tive um problema para concluir isso aqui. Pode repetir, por favor?",
    toolCalls,
  };
}
