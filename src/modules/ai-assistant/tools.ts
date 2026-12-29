import "server-only";

import { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/prisma";
import {
  formatPosProduct,
  productInclude,
  searchPosProducts,
  type PosProductListItem,
} from "@/modules/pos/product-search";
import { normalizePhone } from "@/shared/form";

/**
 * Ferramentas do atendente virtual.
 *
 * A IA (Gemini) só conversa e entende o pedido: quem busca produto, preço,
 * estoque, cliente e taxa — e quem cria o rascunho — é sempre este backend.
 * Nenhum valor vindo da IA é aceito sem validação aqui.
 */

export type AiToolContext = {
  channel: string;
  /** Telefone como veio do canal (WhatsApp/simulador). */
  phone: string;
  /** Telefone só com dígitos, já sem o DDI 55 (formato de cadastro). */
  phoneDigits: string;
  conversationId: string;
  /** Mensagem do cliente que está sendo respondida agora. */
  inboundMessageId: string;
  /** Usuário que assina o rascunho criado (atendente logado ou admin do sistema). */
  createdById: string;
  customerId: string | null;
};

/** Sem mensagem por mais que isso, a próxima já conta como uma nova conversa. */
export const CONVERSATION_GAP_MS = 3 * 60 * 60 * 1000;

type JsonRecord = Record<string, unknown>;

function asRecord(value: unknown): JsonRecord {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as JsonRecord)
    : {};
}

function asString(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

function asNumber(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string" && value.trim() !== "") {
    const parsed = Number(value.replace(",", "."));
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

const money = new Intl.NumberFormat("pt-BR", {
  style: "currency",
  currency: "BRL",
});

function formatMoney(value: number) {
  return money.format(value).replace(/\u00a0/g, " ");
}

/** "5511999999999" -> "11999999999"; demais casos ficam só com os dígitos. */
export function canonicalPhone(raw: string): string {
  const digits = normalizePhone(raw);
  if (digits.startsWith("55") && digits.length > 11) {
    return digits.slice(2);
  }
  return digits;
}

function phoneVariants(raw: string): string[] {
  const digits = normalizePhone(raw);
  const canonical = canonicalPhone(raw);
  return Array.from(new Set([digits, canonical].filter(Boolean)));
}

async function findCustomerByPhone(rawPhone: string) {
  const digits = normalizePhone(rawPhone);
  const variants = phoneVariants(rawPhone);
  if (variants.length === 0) return null;

  const conditions: Prisma.CustomerWhereInput[] = [
    { phoneNormalized: { in: variants } },
  ];
  // O cadastro pode guardar o número com DDI (55...) e a conversa vir sem.
  if (digits.length >= 10) {
    conditions.push({ phoneNormalized: { endsWith: digits } });
    conditions.push({ phoneNormalized: { endsWith: canonicalPhone(rawPhone) } });
  }

  return prisma.customer.findFirst({
    where: { OR: conditions },
    include: {
      addresses: {
        orderBy: [{ isDefault: "desc" }, { createdAt: "asc" }],
      },
    },
    orderBy: { createdAt: "asc" },
  });
}

type CompositionGroup =
  NonNullable<PosProductListItem["composition"]>["groups"][number];

function compactGroup(group: CompositionGroup) {
  return {
    grupoId: group.id,
    nome: group.name,
    tipo: group.kind,
    obrigatorio: group.required,
    min: group.minQuantity,
    max: group.maxQuantity ?? null,
    alternativas: (group.alternatives ?? []).map((alternative) => ({
      alternativaId: alternative.id,
      nome: alternative.name,
      ajustePreco: Number(alternative.priceAdjustment),
      obrigatoria: alternative.required,
      min: alternative.minQuantity,
      max: alternative.maxQuantity,
      opcoes: alternative.options.map((option) => ({
        opcaoId: option.id,
        nome: option.name,
        quantidadePorUnidade: Number(option.quantity),
        adicional: Number(option.priceSurcharge),
        disponivel: Number(option.available),
      })),
    })),
    opcoesDiretas: (group.options ?? []).map((option) => ({
      opcaoId: option.id,
      nome: option.name,
      quantidadePorUnidade: Number(option.quantity),
    })),
  };
}

function compactProduct(product: PosProductListItem) {
  return {
    produtoId: product.id,
    codigo: product.code,
    nome: product.name,
    tipo: product.type,
    preco: Number(product.salePrice),
    estoqueDisponivel: Number(product.stock),
    composicao: (product.composition?.groups ?? []).map(compactGroup),
    variacoes:
      product.fractionalVariations.length > 0
        ? product.fractionalVariations.map((variation) => ({
            preco: Number(variation.salePrice),
            opcaoIds: variation.selectedOptionIds,
          }))
        : undefined,
  };
}

async function buscarProdutos(args: JsonRecord) {
  const termo = asString(args.termo);
  const result = await searchPosProducts({
    search: termo || undefined,
    page: 1,
    pageSize: 24,
    sortBy: "name",
    sortDir: "asc",
  });

  // Quem tem estoque vem primeiro; sem estoque só aparece se sobrar espaço.
  const ordered = [
    ...result.items.filter((product) => Number(product.stock) > 0),
    ...result.items.filter((product) => !(Number(product.stock) > 0)),
  ].slice(0, 8);

  return {
    produtos: ordered.map(compactProduct),
    totalEncontrado: result.total,
  };
}

/** Sempre o dono do telefone da conversa: a IA não escolhe de quem são os dados. */
async function loadConversationCustomer(ctx: AiToolContext) {
  const customer = await findCustomerByPhone(ctx.phone);
  ctx.customerId = customer?.id ?? null;
  return customer;
}

/** Taxa zero no cadastro significa "ainda não definida": quem define é o atendente. */
function describeFee(deliveryFee: number) {
  return deliveryFee > 0
    ? { taxaEntrega: deliveryFee }
    : { taxaEntrega: null, taxaAviso: "a confirmar pelo atendente" };
}

async function consultarCliente(ctx: AiToolContext) {
  const customer = await loadConversationCustomer(ctx);

  if (!customer) {
    return {
      encontrado: false,
      mensagem:
        "Cliente ainda não cadastrado. Peça o nome completo e o endereço de entrega para cadastrá-lo com registrar_cliente.",
    };
  }

  return {
    encontrado: true,
    nome: customer.name,
    enderecos: customer.addresses.map((address) => ({
      enderecoId: address.id,
      rotulo: `${address.street}, ${address.number}${
        address.complement ? ` (${address.complement})` : ""
      } - ${address.neighborhood}/${address.city}`,
      cidade: address.city,
      ...describeFee(Number(address.deliveryFee)),
      padrao: address.isDefault,
    })),
  };
}

async function ultimoPedidoCliente(ctx: AiToolContext) {
  const customer = await loadConversationCustomer(ctx);

  if (!customer) {
    return { encontrado: false, mensagem: "Cliente não cadastrado." };
  }

  const sale = await prisma.sale.findFirst({
    where: { customerId: customer.id, status: "COMPLETED" },
    include: {
      items: {
        include: { compositionSelections: true },
        orderBy: { id: "asc" },
      },
      payments: { select: { paymentMethod: true, amount: true } },
    },
    orderBy: { createdAt: "desc" },
  });

  if (!sale) {
    return { encontrado: true, ultimoPedido: null };
  }

  const street = sale.deliveryStreet;
  return {
    encontrado: true,
    ultimoPedido: {
      data: sale.createdAt.toISOString(),
      total: Number(sale.total),
      taxaEntrega: Number(sale.deliveryFee),
      enderecoResumo: street
        ? `${street}, ${sale.deliveryNumber} - ${sale.deliveryNeighborhood}/${sale.deliveryCity}`
        : null,
      itens: sale.items.map((item) => ({
        nome: item.productName,
        quantidade: Number(item.quantity),
        precoUnitario: Number(item.unitPrice),
        escolhas: item.compositionSelections.map(
          (selection) =>
            `${selection.groupName}: ${selection.optionName} (${Number(
              selection.quantity,
            )})`,
        ),
      })),
      pagamentos: sale.payments.map((payment) => ({
        metodo: payment.paymentMethod,
        valor: Number(payment.amount),
      })),
    },
  };
}

async function registrarCliente(args: JsonRecord, ctx: AiToolContext) {
  const nome = asString(args.nome);
  const phoneDigits = canonicalPhone(ctx.phone);

  if (!nome) return { erro: "Informe o nome completo do cliente." };
  if (phoneDigits.length < 10 || phoneDigits.length > 11) {
    return { erro: "Telefone inválido para cadastrar o cliente." };
  }

  const existing = await loadConversationCustomer(ctx);
  if (existing) {
    return {
      criado: false,
      jaExistia: true,
      nome: existing.name,
    };
  }

  const endereco = asRecord(args.endereco);
  const estado = asString(endereco.estado).toUpperCase();
  if (estado && estado.length !== 2) {
    return { erro: "Informe o estado com a sigla de 2 letras (ex.: SP)." };
  }
  if (!asString(endereco.rua) || !asString(endereco.numero)) {
    return { erro: "Faltou a rua e o número do endereço. Pergunte ao cliente." };
  }
  const customer = await prisma.customer.create({
    data: {
      name: nome,
      phone: ctx.phone,
      phoneNormalized: phoneDigits,
      addresses: {
        create: {
          zipCode: asString(endereco.cep).replace(/\D/g, ""),
          street: asString(endereco.rua),
          number: asString(endereco.numero),
          complement: asString(endereco.complemento) || null,
          neighborhood: asString(endereco.bairro),
          city: asString(endereco.cidade),
          state: estado,
          reference: asString(endereco.referencia) || null,
          deliveryFee: 0,
          isDefault: true,
        },
      },
    },
    include: { addresses: true },
  });

  ctx.customerId = customer.id;
  return {
    criado: true,
    nome: customer.name,
    enderecos: customer.addresses.map((address) => ({
      enderecoId: address.id,
      ...describeFee(Number(address.deliveryFee)),
    })),
  };
}

/** Chaves internas da memória (a IA lê o pedido, mas não consegue gravar nelas). */
const PENDING_ORDER_KEY = "_pedidoPendente";
const SENT_ORDER_KEY = "_pedidoEnviado";

type PendingOrder = {
  tipo: "NOVO" | "ALTERACAO";
  /** Mensagem em que o pedido foi calculado; a confirmação precisa vir depois. */
  mensagemId: string;
  criadoEm: string;
  total: number;
  pedido: JsonRecord;
};

type SentOrder = {
  rascunhoId: string;
  /** updatedAt gravado pelo bot: se mudou, um atendente já mexeu no rascunho. */
  carimbo: string;
  enviadoEm: string;
  pedido: JsonRecord;
};

async function readMemory(conversationId: string): Promise<JsonRecord> {
  const conversation = await prisma.aiConversation.findUnique({
    where: { id: conversationId },
    select: { memory: true },
  });
  return { ...asRecord(conversation?.memory) };
}

async function patchMemory(conversationId: string, patch: JsonRecord) {
  const memory = { ...(await readMemory(conversationId)), ...patch };
  for (const key of Object.keys(memory)) {
    if (memory[key] === undefined) delete memory[key];
  }
  await prisma.aiConversation.update({
    where: { id: conversationId },
    data: { memory: memory as Prisma.InputJsonValue },
  });
}

function getPendingOrder(memory: JsonRecord): PendingOrder | null {
  const pending = memory[PENDING_ORDER_KEY] as PendingOrder | undefined;
  if (!pending?.criadoEm) return null;
  const age = Date.now() - new Date(pending.criadoEm).getTime();
  return age <= CONVERSATION_GAP_MS ? pending : null;
}

function getSentOrder(memory: JsonRecord): SentOrder | null {
  return (memory[SENT_ORDER_KEY] as SentOrder | undefined) ?? null;
}

async function findSentDraft(sent: SentOrder | null) {
  if (!sent) return null;
  return prisma.deliveryDraft.findUnique({
    where: { id: sent.rascunhoId },
    select: { id: true, updatedAt: true },
  });
}

/** Separa o que é preferência do cliente do pedido em andamento, para o prompt. */
export async function loadMemoryForPrompt(memoryValue: unknown) {
  const memory = asRecord(memoryValue);
  const pending = getPendingOrder(memory);
  const sent = getSentOrder(memory);
  const draft = await findSentDraft(sent);

  return {
    preferencias: Object.fromEntries(
      Object.entries(memory).filter(([key]) => !key.startsWith("_")),
    ),
    pedidoPendente: pending
      ? { tipo: pending.tipo, total: pending.total, ...pending.pedido }
      : null,
    pedidoEnviado: sent && draft ? sent.pedido : null,
  };
}

async function salvarPreferencia(args: JsonRecord, ctx: AiToolContext) {
  const chave = asString(args.chave);
  if (!chave || chave.startsWith("_")) {
    return { erro: "Informe uma chave de preferência válida." };
  }
  const valor = args.valor ?? null;
  await patchMemory(ctx.conversationId, { [chave]: valor });
  return { ok: true, chave, valor };
}

async function pausarAtendimento(args: JsonRecord, ctx: AiToolContext) {
  await prisma.aiConversation.update({
    where: { id: ctx.conversationId },
    data: { status: "HUMAN_PAUSED" },
  });
  return {
    ok: true,
    motivo: asString(args.motivo) || null,
    mensagem:
      "Atendimento pausado: um atendente humano vai continuar esta conversa. Diga isso ao cliente.",
  };
}

type NormalizedSelection = {
  groupId: string;
  alternativeId?: string;
  optionId: string;
  quantity: number;
};

function effectiveUnitPrice(
  product: PosProductListItem,
  selections: NormalizedSelection[],
  selectedAlternatives: Record<string, string>,
  variationPrice?: number,
): number {
  const base = variationPrice ?? Number(product.salePrice);
  const adjustment = (product.composition?.groups ?? []).reduce(
    (total, group) => {
      const selectedAlternativeId =
        selectedAlternatives[group.id] ??
        selections.find((selection) => selection.groupId === group.id)
          ?.alternativeId;
      const alternative = group.alternatives?.find(
        (item) => item.id === selectedAlternativeId,
      );
      if (!alternative) return total;

      const surcharge = selections
        .filter(
          (selection) =>
            selection.groupId === group.id &&
            selection.alternativeId === alternative.id,
        )
        .reduce((sum, selection) => {
          const option = alternative.options.find(
            (item) => item.id === selection.optionId,
          );
          return sum + Number(option?.priceSurcharge ?? 0) * selection.quantity;
        }, 0);

      return total + Number(alternative.priceAdjustment) + surcharge;
    },
    0,
  );
  return base + adjustment;
}

async function loadPosProduct(productId: string) {
  const product = await prisma.product.findUnique({
    where: { id: productId },
    include: productInclude,
  });
  if (!product || !product.active || product.isDraft) return null;
  return formatPosProduct(product);
}

function describeSelections(
  product: PosProductListItem,
  selections: NormalizedSelection[],
): string[] {
  return selections.map((selection) => {
    const group = product.composition?.groups.find(
      (item) => item.id === selection.groupId,
    );
    const options = selection.alternativeId
      ? group?.alternatives?.find((item) => item.id === selection.alternativeId)
          ?.options
      : group?.options;
    const name =
      options?.find((option) => option.id === selection.optionId)?.name ??
      "opção";
    return selection.quantity > 1 ? `${selection.quantity}x ${name}` : name;
  });
}

const DELIVERY_METHOD_LABELS: Record<string, string> = {
  DINHEIRO: "dinheiro",
  CARTAO: "cartão",
  PIX_MAQUININHA: "Pix na maquininha",
};

/**
 * Valida o pedido inteiro (produto, estoque, escolhas, endereço, pagamento) e
 * calcula os valores. Usado tanto ao calcular quanto ao enviar o rascunho.
 */
async function montarPedido(args: JsonRecord, ctx: AiToolContext) {
  const itensBrutos = Array.isArray(args.itens) ? args.itens : [];
  if (itensBrutos.length === 0) {
    return { erro: "Nenhum item informado para o pedido." };
  }

  const pagamento = asString(args.pagamento);
  if (pagamento !== "PIX_ANTECIPADO" && pagamento !== "PAGAR_NA_ENTREGA") {
    return {
      erro: "Informe como o cliente vai pagar: PIX_ANTECIPADO ou PAGAR_NA_ENTREGA.",
    };
  }

  const metodoNaEntrega = asString(args.metodoNaEntrega);
  if (
    pagamento === "PAGAR_NA_ENTREGA" &&
    !DELIVERY_METHOD_LABELS[metodoNaEntrega]
  ) {
    return {
      erro: "Falta saber como o cliente paga na entrega: DINHEIRO, CARTAO ou PIX_MAQUININHA. Pergunte a ele.",
    };
  }

  const customer = await loadConversationCustomer(ctx);
  if (!customer) {
    return {
      erro: "Cliente ainda não cadastrado. Peça nome completo e endereço e use registrar_cliente antes de calcular o pedido.",
    };
  }

  let enderecoTexto = "";
  let selectedAddressId: string | null = null;
  let temporaryAddress: JsonRecord | null = null;
  let deliveryFee = 0;

  const enderecoId = asString(args.enderecoId);
  const enderecoTemporario = asRecord(args.enderecoTemporario);

  if (enderecoId) {
    const address = await prisma.customerAddress.findUnique({
      where: { id: enderecoId },
    });
    if (!address || address.customerId !== customer.id) {
      return { erro: "Endereço informado não pertence a este cliente." };
    }
    selectedAddressId = address.id;
    deliveryFee = Number(address.deliveryFee);
    enderecoTexto = `${address.street}, ${address.number} - ${address.neighborhood}`;
  } else if (Object.keys(enderecoTemporario).length > 0) {
    const rua = asString(enderecoTemporario.rua);
    const numero = asString(enderecoTemporario.numero);
    const bairro = asString(enderecoTemporario.bairro);
    const cidade = asString(enderecoTemporario.cidade);
    const estado = asString(enderecoTemporario.estado).toUpperCase();
    if (estado && estado.length !== 2) {
      return { erro: "Informe o estado com a sigla de 2 letras (ex.: SP)." };
    }
    if (!rua || !numero || !bairro || !cidade || !estado) {
      return {
        erro:
          "Endereço temporário incompleto: informe rua, número, bairro, cidade e estado.",
      };
    }
    // Endereço que não está no cadastro: a taxa fica para o atendente definir.
    enderecoTexto = `${rua}, ${numero} - ${bairro}`;
    temporaryAddress = {
      zipCode: asString(enderecoTemporario.cep),
      street: rua,
      number: numero,
      complement: asString(enderecoTemporario.complemento),
      neighborhood: bairro,
      city: cidade,
      state: estado,
      reference: asString(enderecoTemporario.referencia),
      deliveryFee: "0.00",
    };
  } else if (customer.addresses.length) {
    const padrao = customer.addresses[0];
    selectedAddressId = padrao.id;
    deliveryFee = Number(padrao.deliveryFee);
    enderecoTexto = `${padrao.street}, ${padrao.number} - ${padrao.neighborhood}`;
  } else {
    return {
      erro:
        "Faltou o endereço de entrega. Pergunte ao cliente e envie em enderecoTemporario.",
    };
  }

  // Itens: valida produto, estoque e escolhas de dose/combo no backend.
  type DraftCartItem = {
    id: string;
    product: PosProductListItem;
    quantity: number;
    selectedAlternatives: Record<string, string>;
    selections: NormalizedSelection[];
  };

  const cartItems: DraftCartItem[] = [];
  const itens: {
    nome: string;
    quantidade: number;
    escolhas: string[];
    precoUnitario: number;
    subtotal: number;
  }[] = [];
  const quantityByProduct = new Map<string, number>();
  let itemsTotal = 0;

  for (const [index, itemBruto] of itensBrutos.entries()) {
    const item = asRecord(itemBruto);
    const produtoId = asString(item.produtoId);
    const quantidade = asNumber(item.quantidade) ?? 0;
    if (!produtoId) return { erro: "Item sem produto informado." };
    if (quantidade <= 0 || !Number.isInteger(quantidade)) {
      return { erro: "Quantidade inválida em um dos itens." };
    }

    const product = await loadPosProduct(produtoId);
    if (!product) {
      return {
        erro: `Produto ${produtoId} não encontrado ou inativo. Busque de novo com buscar_produtos.`,
      };
    }

    const disponivel = Number(product.stock);
    if (!Number.isFinite(disponivel) || disponivel <= 0) {
      return { erro: `${product.name} está sem estoque.` };
    }
    const quantidadeTotal =
      (quantityByProduct.get(product.id) ?? 0) + quantidade;
    quantityByProduct.set(product.id, quantidadeTotal);
    if (quantidadeTotal > disponivel) {
      return {
        erro: `Só há ${disponivel} unidade(s) de ${product.name} disponível(is). Ajuste a quantidade com o cliente.`,
      };
    }

    const selecoesBrutas = Array.isArray(item.selecoes) ? item.selecoes : [];
    const groups = product.composition?.groups ?? [];
    const groupIds = new Set(groups.map((group) => group.id));
    for (const selecaoBruta of selecoesBrutas) {
      const selecao = asRecord(selecaoBruta);
      if (!groupIds.has(asString(selecao.grupoId))) {
        return {
          erro: `Escolha inválida no produto ${product.name}: grupo não existe. Busque o produto de novo.`,
        };
      }
    }

    const normalized: NormalizedSelection[] = [];
    const selectedAlternatives: Record<string, string> = {};

    for (const group of groups) {
      const groupSelections = selecoesBrutas
        .map(asRecord)
        .filter((selecao) => asString(selecao.grupoId) === group.id);

      const hasRequiredAlternative = (group.alternatives ?? []).some(
        (alternative) => alternative.required,
      );
      const required =
        group.required ||
        hasRequiredAlternative ||
        (group.kind === "PRICE_VARIANT" &&
          (group.alternatives?.length ?? 0) > 0);

      if (required && groupSelections.length === 0) {
        const opcoesTexto = [
          ...(group.alternatives ?? []).flatMap((alternative) =>
            alternative.options.map((option) => option.name),
          ),
          ...(group.options ?? []).map((option) => option.name),
        ].join(", ");
        return {
          erro: `Falta escolher em "${group.name}" do produto ${product.name}. Opções: ${opcoesTexto}. Pergunte ao cliente.`,
        };
      }

      const unitsByAlternative = new Map<string, number>();

      for (const selecao of groupSelections) {
        const opcaoId = asString(selecao.opcaoId);
        const quantidadeSelecao = asNumber(selecao.quantidade) ?? 1;
        if (!opcaoId || quantidadeSelecao <= 0) {
          return {
            erro: `Escolha inválida em "${group.name}" do produto ${product.name}.`,
          };
        }

        if ((group.alternatives?.length ?? 0) > 0) {
          let alternativaId = asString(selecao.alternativaId) || undefined;
          if (!alternativaId) {
            const found = group.alternatives?.find((alternative) =>
              alternative.options.some((option) => option.id === opcaoId),
            );
            if (!found) {
              return {
                erro: `Opção não existe no grupo "${group.name}" do produto ${product.name}. Busque o produto de novo.`,
              };
            }
            alternativaId = found.id;
          }
          const alternative = group.alternatives?.find(
            (itemAlt) => itemAlt.id === alternativaId,
          );
          if (!alternative) {
            return {
              erro: `Alternativa inválida no grupo "${group.name}" do produto ${product.name}.`,
            };
          }
          const option = alternative.options.find(
            (itemOption) => itemOption.id === opcaoId,
          );
          if (!option) {
            return {
              erro: `Opção não existe na alternativa escolhida do grupo "${group.name}" do produto ${product.name}.`,
            };
          }

          const units =
            (unitsByAlternative.get(alternative.id) ?? 0) + quantidadeSelecao;
          unitsByAlternative.set(alternative.id, units);
          if (
            alternative.maxQuantity > 0 &&
            units > alternative.maxQuantity
          ) {
            return {
              erro: `No grupo "${group.name}" dá para escolher no máximo ${alternative.maxQuantity} da alternativa ${alternative.name}.`,
            };
          }

          normalized.push({
            groupId: group.id,
            alternativeId: alternative.id,
            optionId: opcaoId,
            quantity: quantidadeSelecao,
          });
          selectedAlternatives[group.id] = alternative.id;
        } else {
          const option = (group.options ?? []).find(
            (itemOption) => itemOption.id === opcaoId,
          );
          if (!option) {
            return {
              erro: `Opção não existe no grupo "${group.name}" do produto ${product.name}.`,
            };
          }
          normalized.push({
            groupId: group.id,
            optionId: opcaoId,
            quantity: quantidadeSelecao,
          });
        }
      }

      if (group.kind === "PRICE_VARIANT" && unitsByAlternative.size > 1) {
        return {
          erro: `No grupo de preço "${group.name}" do produto ${product.name}, escolha só uma alternativa.`,
        };
      }
      for (const [alternativeId, units] of unitsByAlternative) {
        const alternative = group.alternatives?.find(
          (itemAlt) => itemAlt.id === alternativeId,
        );
        if (
          alternative &&
          alternative.required &&
          units < alternative.minQuantity
        ) {
          return {
            erro: `Em "${group.name}" (${product.name}) faltou escolher ao menos ${alternative.minQuantity} de ${alternative.name}.`,
          };
        }
      }
    }

    let variationPrice: number | undefined;
    if (product.fractionalVariations.length > 0) {
      const chosenIds = new Set(normalized.map((selecao) => selecao.optionId));
      const variation = product.fractionalVariations.find(
        (itemVariation) =>
          itemVariation.selectedOptionIds.length === chosenIds.size &&
          itemVariation.selectedOptionIds.every((optionId) =>
            chosenIds.has(optionId),
          ),
      );
      if (!variation) {
        return {
          erro: `A combinação escolhida em ${product.name} não existe no cardápio. Busque outra combinação válida.`,
        };
      }
      variationPrice = Number(variation.salePrice);
    }

    const unitPrice = effectiveUnitPrice(
      product,
      normalized,
      selectedAlternatives,
      variationPrice,
    );
    itemsTotal += unitPrice * quantidade;
    itens.push({
      nome: product.name,
      quantidade,
      escolhas: describeSelections(product, normalized),
      precoUnitario: Number(unitPrice.toFixed(2)),
      subtotal: Number((unitPrice * quantidade).toFixed(2)),
    });

    cartItems.push({
      id: `${product.id}-${index}-${Date.now()}`,
      product,
      quantity: quantidade,
      selectedAlternatives,
      selections: normalized,
    });
  }

  const total = Number((itemsTotal + deliveryFee).toFixed(2));
  const trocoPara =
    pagamento === "PAGAR_NA_ENTREGA" && metodoNaEntrega === "DINHEIRO"
      ? asNumber(args.trocoPara)
      : null;
  if (trocoPara !== null && trocoPara > 0 && trocoPara < total) {
    return {
      erro: `O troco é para ${formatMoney(trocoPara)}, mas o pedido dá ${formatMoney(total)}. Confirme com o cliente.`,
    };
  }

  const observacao = asString(args.observacao) || null;
  const pagamentoTexto =
    pagamento === "PIX_ANTECIPADO"
      ? "Pix antecipado"
      : `Na entrega, ${DELIVERY_METHOD_LABELS[metodoNaEntrega]}${
          trocoPara ? ` (troco para ${formatMoney(trocoPara)})` : ""
        }`;

  const resumo = [
    "*Seu pedido:*",
    ...itens.map(
      (item) =>
        `• ${item.quantidade}x ${item.nome}${
          item.escolhas.length > 0 ? ` (${item.escolhas.join(", ")})` : ""
        } - ${formatMoney(item.subtotal)}`,
    ),
    `Entrega: ${deliveryFee > 0 ? formatMoney(deliveryFee) : "a confirmar pelo atendente"}`,
    deliveryFee > 0
      ? `*Total: ${formatMoney(total)}*`
      : `*Total dos itens: ${formatMoney(total)}* + taxa de entrega`,
    `Endereço: ${enderecoTexto}`,
    `Pagamento: ${pagamentoTexto}`,
    ...(observacao ? [`Obs.: ${observacao}`] : []),
  ].join("\n");

  // Versão com ids e nomes, para a IA conseguir corrigir o pedido depois.
  const pedido: JsonRecord = {
    itens: cartItems.map((item) => ({
      produtoId: item.product.id,
      nome: item.product.name,
      quantidade: item.quantity,
      selecoes: item.selections.map((selection) => ({
        grupoId: selection.groupId,
        ...(selection.alternativeId
          ? { alternativaId: selection.alternativeId }
          : {}),
        opcaoId: selection.optionId,
        quantidade: selection.quantity,
      })),
    })),
    ...(temporaryAddress
      ? { enderecoTemporario: enderecoTemporario }
      : { enderecoId: selectedAddressId }),
    pagamento,
    ...(metodoNaEntrega ? { metodoNaEntrega } : {}),
    ...(trocoPara ? { trocoPara } : {}),
    ...(observacao ? { observacao } : {}),
  };

  return {
    customer,
    selectedAddressId,
    temporaryAddress,
    cartItems,
    itens,
    deliveryFee,
    total,
    resumo,
    pedido,
    paymentPreference: {
      pagamento,
      metodoNaEntrega: metodoNaEntrega || null,
      trocoPara,
      observacao,
    },
  };
}

/** Só dá para alterar pelo chat enquanto nenhum atendente mexeu no rascunho. */
async function checkCanChangeSentOrder(sent: SentOrder | null) {
  const draft = await findSentDraft(sent);
  if (!sent || !draft) {
    return {
      erro: "Não há pedido aguardando aprovação. Se for um pedido novo, use tipo NOVO. Se o cliente quer mudar um pedido que já foi aprovado, use pausar_atendimento para um atendente resolver.",
    };
  }
  if (draft.updatedAt.toISOString() !== sent.carimbo) {
    return {
      erro: "Um atendente já está cuidando desse pedido. Use pausar_atendimento para ele fazer a alteração.",
    };
  }
  return { draft };
}

async function calcularPedido(args: JsonRecord, ctx: AiToolContext) {
  const tipo = asString(args.tipo) === "ALTERACAO" ? "ALTERACAO" : "NOVO";
  if (tipo === "ALTERACAO") {
    const memory = await readMemory(ctx.conversationId);
    const check = await checkCanChangeSentOrder(getSentOrder(memory));
    if ("erro" in check) return check;
  }

  const montado = await montarPedido(args, ctx);
  if ("erro" in montado) return montado;

  const pending: PendingOrder = {
    tipo,
    mensagemId: ctx.inboundMessageId,
    criadoEm: new Date().toISOString(),
    total: montado.total,
    pedido: montado.pedido,
  };
  await patchMemory(ctx.conversationId, { [PENDING_ORDER_KEY]: pending });

  return {
    ok: true,
    itens: montado.itens,
    ...describeFee(montado.deliveryFee),
    total: montado.total,
    resumoParaCliente: montado.resumo,
    mensagem:
      "Envie o resumoParaCliente exatamente como está e pergunte se pode confirmar. O pedido ainda NÃO foi enviado: só use criar_rascunho_entrega quando o cliente confirmar na próxima mensagem.",
  };
}

async function criarRascunhoEntrega(ctx: AiToolContext) {
  const memory = await readMemory(ctx.conversationId);
  const pending = getPendingOrder(memory);
  if (!pending) {
    return {
      erro: "Não há pedido calculado para enviar. Use calcular_pedido, mostre o resumo e espere o cliente confirmar.",
    };
  }
  if (pending.mensagemId === ctx.inboundMessageId) {
    return {
      erro: "O cliente ainda não viu este resumo. Envie o resumoParaCliente, pergunte se pode confirmar e espere a resposta dele.",
    };
  }

  const montado = await montarPedido(pending.pedido, ctx);
  if ("erro" in montado) return montado;

  if (montado.total !== pending.total) {
    const updated: PendingOrder = {
      ...pending,
      mensagemId: ctx.inboundMessageId,
      criadoEm: new Date().toISOString(),
      total: montado.total,
    };
    await patchMemory(ctx.conversationId, { [PENDING_ORDER_KEY]: updated });
    return {
      erro: "O valor mudou desde o resumo. Mostre o novo resumoParaCliente e peça a confirmação de novo.",
      resumoParaCliente: montado.resumo,
    };
  }

  const data = {
    customerId: montado.customer.id,
    customerName: montado.customer.name,
    customerPhone: ctx.phone,
    selectedAddressId: montado.selectedAddressId,
    temporaryAddress: montado.temporaryAddress
      ? (montado.temporaryAddress as Prisma.InputJsonValue)
      : Prisma.JsonNull,
    items: montado.cartItems as unknown as Prisma.InputJsonValue,
    // enviadoEm é o que faz o PDV tocar o aviso de pedido novo ou alterado.
    aiPaymentPreference: JSON.stringify({
      ...montado.paymentPreference,
      enviadoEm: new Date().toISOString(),
    }),
  };

  let draft: { id: string; updatedAt: Date };
  if (pending.tipo === "ALTERACAO") {
    const check = await checkCanChangeSentOrder(getSentOrder(memory));
    if ("erro" in check) return check;
    const updatedAt = new Date();
    // A condição do updatedAt evita gravar por cima se o atendente salvar junto.
    const updated = await prisma.deliveryDraft.updateMany({
      where: { id: check.draft.id, updatedAt: check.draft.updatedAt },
      data: { ...data, updatedAt },
    });
    if (updated.count === 0) {
      return {
        erro: "Um atendente acabou de mexer nesse pedido. Use pausar_atendimento para ele fazer a alteração.",
      };
    }
    draft = { id: check.draft.id, updatedAt };
  } else {
    draft = await prisma.deliveryDraft.create({
      data: {
        ...data,
        createdById: ctx.createdById,
        origin: "WHATSAPP_AI",
        aiConversationId: ctx.conversationId,
      },
      select: { id: true, updatedAt: true },
    });
  }

  const sent: SentOrder = {
    rascunhoId: draft.id,
    carimbo: draft.updatedAt.toISOString(),
    enviadoEm: new Date().toISOString(),
    pedido: montado.pedido,
  };
  await patchMemory(ctx.conversationId, {
    [PENDING_ORDER_KEY]: undefined,
    [SENT_ORDER_KEY]: sent,
  });

  return {
    sucesso: true,
    rascunhoId: draft.id,
    alterado: pending.tipo === "ALTERACAO",
    total: montado.total,
    ...describeFee(montado.deliveryFee),
    mensagem:
      montado.deliveryFee > 0
        ? "Pedido enviado. Avise que um atendente vai confirmar em seguida."
        : "Pedido enviado. Avise que um atendente vai confirmar o pedido e o valor da taxa de entrega.",
  };
}

async function consultarStatusEntrega(ctx: AiToolContext) {
  const customer = await loadConversationCustomer(ctx);
  const sent = getSentOrder(await readMemory(ctx.conversationId));

  const drafts = await prisma.deliveryDraft.findMany({
    where: {
      OR: [
        { aiConversationId: ctx.conversationId },
        ...(customer ? [{ customerId: customer.id }] : []),
      ],
    },
    orderBy: { createdAt: "desc" },
    take: 3,
    select: { items: true, createdAt: true },
  });
  const aguardandoAprovacao = drafts.map((draft) => ({
    enviadoEm: draft.createdAt.toISOString(),
    itens: (Array.isArray(draft.items) ? draft.items : []).map((value) => {
      const item = asRecord(value);
      return `${asNumber(item.quantity) ?? 1}x ${asString(asRecord(item.product).name)}`;
    }),
    status: "Recebemos o pedido e um atendente ainda vai confirmar.",
  }));

  const sale = customer
    ? await prisma.sale.findFirst({
        where: { customerId: customer.id, delivery: { isNot: null } },
        include: { delivery: { select: { status: true, dispatchedAt: true } } },
        orderBy: { createdAt: "desc" },
      })
    : null;

  const statusText: Record<string, string> = {
    PENDING: "O pedido foi confirmado e está na adega, aguardando o motoboy.",
    OUT_FOR_DELIVERY: "O pedido já saiu para entrega.",
    COMPLETED: "O pedido já foi entregue.",
    CANCELLED: "O pedido foi cancelado. Um atendente pode ajudar.",
  };

  // Saiu dos rascunhos sem virar venda: só o atendente sabe o motivo.
  const removidoSemVenda =
    sent !== null &&
    drafts.length === 0 &&
    (!sale || sale.createdAt.getTime() < new Date(sent.enviadoEm).getTime());

  return {
    aguardandoAprovacao,
    ultimaEntrega: sale?.delivery
      ? {
          data: sale.createdAt.toISOString(),
          total: Number(sale.total),
          status: statusText[sale.delivery.status] ?? sale.delivery.status,
          saiuParaEntregaEm: sale.delivery.dispatchedAt?.toISOString() ?? null,
        }
      : null,
    ...(removidoSemVenda
      ? {
          aviso:
            "O último pedido enviado por aqui não está mais na fila e não virou entrega. Não invente o motivo: use pausar_atendimento para um atendente verificar.",
        }
      : {}),
  };
}

export async function executeAiTool(
  name: string,
  args: JsonRecord,
  ctx: AiToolContext,
): Promise<unknown> {
  try {
    switch (name) {
      case "buscar_produtos":
        return await buscarProdutos(args);
      case "consultar_cliente":
        return await consultarCliente(ctx);
      case "ultimo_pedido_cliente":
        return await ultimoPedidoCliente(ctx);
      case "registrar_cliente":
        return await registrarCliente(args, ctx);
      case "salvar_preferencia":
        return await salvarPreferencia(args, ctx);
      case "calcular_pedido":
        return await calcularPedido(args, ctx);
      case "criar_rascunho_entrega":
        return await criarRascunhoEntrega(ctx);
      case "consultar_status_entrega":
        return await consultarStatusEntrega(ctx);
      case "pausar_atendimento":
        return await pausarAtendimento(args, ctx);
      default:
        return { erro: `Ferramenta desconhecida: ${name}` };
    }
  } catch (error) {
    return {
      erro:
        error instanceof Error
          ? error.message
          : "Erro interno ao executar a ferramenta.",
    };
  }
}

const selectionSchema = {
  type: "OBJECT",
  description:
    "Escolha dentro de um grupo do produto (dose/combo). Use os IDs retornados por buscar_produtos.",
  properties: {
    grupoId: { type: "STRING" },
    alternativaId: { type: "STRING" },
    opcaoId: { type: "STRING" },
    quantidade: { type: "NUMBER" },
  },
  required: ["grupoId", "opcaoId"],
};

const addressSchema = {
  type: "OBJECT",
  properties: {
    cep: { type: "STRING" },
    rua: { type: "STRING" },
    numero: { type: "STRING" },
    complemento: { type: "STRING" },
    bairro: { type: "STRING" },
    cidade: { type: "STRING" },
    estado: { type: "STRING", description: "Sigla com 2 letras, ex.: SP" },
    referencia: { type: "STRING" },
  },
  required: ["rua", "numero", "bairro", "cidade", "estado"],
};

export const AI_TOOL_DECLARATIONS = [
  {
    name: "buscar_produtos",
    description:
      "Busca produtos ativos com estoque no sistema da adega. Sempre use antes de montar qualquer pedido ou falar de preço/estoque. Retorna preço, estoque disponível e a estrutura de grupos (dose/combo) com os IDs das escolhas.",
    parameters: {
      type: "OBJECT",
      properties: {
        termo: {
          type: "STRING",
          description:
            "Nome ou parte do nome do produto, ex.: 'Skol 269', 'Red Bull', 'combo gin'.",
        },
      },
      required: ["termo"],
    },
  },
  {
    name: "consultar_cliente",
    description:
      "Reconhece o cliente desta conversa (pelo telefone dele) e retorna nome e endereços cadastrados com a taxa de entrega de cada um. Use no início da conversa.",
  },
  {
    name: "ultimo_pedido_cliente",
    description:
      "Retorna o pedido anterior do cliente (itens, escolhas de dose/combo, endereço e pagamento) para repetir 'o de sempre'.",
  },
  {
    name: "registrar_cliente",
    description:
      "Cadastra o cliente desta conversa (nome e endereço; o telefone é o da conversa). Use quando consultar_cliente não encontrar o cliente.",
    parameters: {
      type: "OBJECT",
      properties: {
        nome: { type: "STRING" },
        endereco: addressSchema,
      },
      required: ["nome", "endereco"],
    },
  },
  {
    name: "salvar_preferencia",
    description:
      "Salva uma preferência lembrada do cliente para as próximas conversas (ex.: chave 'maiorDe18' com valor true, 'geloPreferido', 'trocoPadrao', 'pagamentoPadrao').",
    parameters: {
      type: "OBJECT",
      properties: {
        chave: { type: "STRING" },
        valor: { type: "STRING" },
      },
      required: ["chave", "valor"],
    },
  },
  {
    name: "calcular_pedido",
    description:
      "Valida o pedido completo (estoque, escolhas, endereço, pagamento) e calcula o total no sistema. Devolve o resumo pronto para mostrar ao cliente. Não envia o pedido. Chame de novo sempre que algo mudar, com TODOS os itens.",
    parameters: {
      type: "OBJECT",
      properties: {
        tipo: {
          type: "STRING",
          enum: ["NOVO", "ALTERACAO"],
          description:
            "NOVO = pedido novo. ALTERACAO = o cliente quer mudar o pedido já enviado que ainda aguarda aprovação (mande o pedido inteiro já corrigido).",
        },
        enderecoId: {
          type: "STRING",
          description:
            "ID de um endereço cadastrado do cliente (de consultar_cliente). Omita para usar o endereço padrão.",
        },
        enderecoTemporario: addressSchema,
        itens: {
          type: "ARRAY",
          items: {
            type: "OBJECT",
            properties: {
              produtoId: { type: "STRING" },
              quantidade: { type: "NUMBER" },
              selecoes: { type: "ARRAY", items: selectionSchema },
            },
            required: ["produtoId", "quantidade"],
          },
        },
        pagamento: {
          type: "STRING",
          enum: ["PIX_ANTECIPADO", "PAGAR_NA_ENTREGA"],
          description:
            "PIX_ANTECIPADO = cliente paga antes via Pix. PAGAR_NA_ENTREGA = paga ao motoboy.",
        },
        metodoNaEntrega: {
          type: "STRING",
          enum: ["DINHEIRO", "CARTAO", "PIX_MAQUININHA"],
        },
        trocoPara: { type: "NUMBER" },
        observacao: { type: "STRING" },
      },
      required: ["tipo", "itens", "pagamento"],
    },
  },
  {
    name: "criar_rascunho_entrega",
    description:
      "Envia para o atendente o último pedido calculado por calcular_pedido (cria ou corrige o rascunho). Só funciona depois que o cliente viu o resumo e confirmou em uma nova mensagem.",
  },
  {
    name: "consultar_status_entrega",
    description:
      "Retorna os pedidos do cliente que ainda aguardam o atendente e o status da última entrega (aguardando motoboy, saiu para entrega, entregue).",
  },
  {
    name: "pausar_atendimento",
    description:
      "Pausa o bot nesta conversa e passa o atendimento para um atendente humano. Use quando o cliente pedir para falar com uma pessoa, reclamar ou quando você não conseguir ajudar.",
    parameters: {
      type: "OBJECT",
      properties: {
        motivo: { type: "STRING" },
      },
    },
  },
];
