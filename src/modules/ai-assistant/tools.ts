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
  /** Usuário que assina o rascunho criado (atendente logado ou admin do sistema). */
  createdById: string;
  customerId: string | null;
};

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
    pageSize: 8,
    sortBy: "name",
    sortDir: "asc",
  });

  return {
    produtos: result.items.map(compactProduct),
    totalEncontrado: result.total,
  };
}

async function consultarCliente(args: JsonRecord, ctx: AiToolContext) {
  const telefone = asString(args.telefone) || ctx.phone;
  const customer = await findCustomerByPhone(telefone);

  if (!customer) {
    return {
      encontrado: false,
      mensagem:
        "Cliente ainda não cadastrado. Peça o nome completo e o endereço de entrega para cadastrá-lo com registrar_cliente.",
    };
  }

  ctx.customerId = customer.id;

  return {
    encontrado: true,
    clienteId: customer.id,
    nome: customer.name,
    telefone: customer.phone,
    enderecos: customer.addresses.map((address) => ({
      enderecoId: address.id,
      rotulo: `${address.street}, ${address.number}${
        address.complement ? ` (${address.complement})` : ""
      } - ${address.neighborhood}/${address.city}`,
      cidade: address.city,
      taxaEntrega: Number(address.deliveryFee),
      padrao: address.isDefault,
    })),
  };
}

async function ultimoPedidoCliente(args: JsonRecord, ctx: AiToolContext) {
  const telefone = asString(args.telefone) || ctx.phone;
  const customer =
    (ctx.customerId
      ? await prisma.customer.findUnique({ where: { id: ctx.customerId } })
      : null) ?? (await findCustomerByPhone(telefone));

  if (!customer) {
    return { encontrado: false, mensagem: "Cliente não cadastrado." };
  }
  ctx.customerId = customer.id;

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
  const telefoneBruto = asString(args.telefone) || ctx.phone;
  const phoneDigits = canonicalPhone(telefoneBruto);

  if (!nome) return { erro: "Informe o nome completo do cliente." };
  if (phoneDigits.length < 10 || phoneDigits.length > 11) {
    return { erro: "Telefone inválido para cadastrar o cliente." };
  }

  const existing = await findCustomerByPhone(telefoneBruto);
  if (existing) {
    ctx.customerId = existing.id;
    return {
      criado: false,
      jaExistia: true,
      clienteId: existing.id,
      nome: existing.name,
    };
  }

  const endereco = asRecord(args.endereco);
  const customer = await prisma.customer.create({
    data: {
      name: nome,
      phone: telefoneBruto,
      phoneNormalized: phoneDigits,
      addresses:
        asString(endereco.rua) || asString(endereco.numero)
          ? {
              create: {
                zipCode: asString(endereco.cep),
                street: asString(endereco.rua),
                number: asString(endereco.numero),
                complement: asString(endereco.complemento) || null,
                neighborhood: asString(endereco.bairro),
                city: asString(endereco.cidade),
                state: asString(endereco.estado),
                reference: asString(endereco.referencia) || null,
                deliveryFee: 0,
                isDefault: true,
              },
            }
          : undefined,
    },
    include: { addresses: true },
  });

  ctx.customerId = customer.id;
  return {
    criado: true,
    clienteId: customer.id,
    nome: customer.name,
    enderecos: customer.addresses.map((address) => ({
      enderecoId: address.id,
      taxaEntrega: Number(address.deliveryFee),
    })),
  };
}

async function salvarPreferencia(args: JsonRecord, ctx: AiToolContext) {
  const chave = asString(args.chave);
  if (!chave) return { erro: "Informe a chave da preferência." };
  const valor = args.valor ?? null;

  const conversation = await prisma.aiConversation.findUnique({
    where: { id: ctx.conversationId },
    select: { memory: true },
  });
  const memory: JsonRecord =
    conversation?.memory &&
    typeof conversation.memory === "object" &&
    !Array.isArray(conversation.memory)
      ? (conversation.memory as JsonRecord)
      : {};

  memory[chave] = valor;
  await prisma.aiConversation.update({
    where: { id: ctx.conversationId },
    data: { memory: memory as Prisma.InputJsonValue },
  });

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

async function criarRascunhoEntrega(args: JsonRecord, ctx: AiToolContext) {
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

  // Cliente (pela conversa ou pelo telefone) e endereço.
  const customer =
    (ctx.customerId
      ? await prisma.customer.findUnique({
          where: { id: ctx.customerId },
          include: {
            addresses: {
              orderBy: [{ isDefault: "desc" }, { createdAt: "asc" }],
            },
          },
        })
      : null) ?? (await findCustomerByPhone(ctx.phone));
  if (customer) ctx.customerId = customer.id;

  let selectedAddressId: string | null = null;
  let temporaryAddress: JsonRecord | null = null;
  let deliveryFee = 0;

  const enderecoId = asString(args.enderecoId);
  const enderecoTemporario = asRecord(args.enderecoTemporario);

  if (enderecoId) {
    const address = await prisma.customerAddress.findUnique({
      where: { id: enderecoId },
    });
    if (!address || (customer && address.customerId !== customer.id)) {
      return { erro: "Endereço informado não pertence a este cliente." };
    }
    selectedAddressId = address.id;
    deliveryFee = Number(address.deliveryFee);
  } else if (Object.keys(enderecoTemporario).length > 0) {
    const rua = asString(enderecoTemporario.rua);
    const numero = asString(enderecoTemporario.numero);
    const bairro = asString(enderecoTemporario.bairro);
    const cidade = asString(enderecoTemporario.cidade);
    const estado = asString(enderecoTemporario.estado);
    if (!rua || !numero || !bairro || !cidade || !estado) {
      return {
        erro:
          "Endereço temporário incompleto: informe rua, número, bairro, cidade e estado.",
      };
    }
    deliveryFee = asNumber(enderecoTemporario.taxaEntrega) ?? 0;
    temporaryAddress = {
      zipCode: asString(enderecoTemporario.cep),
      street: rua,
      number: numero,
      complement: asString(enderecoTemporario.complemento),
      neighborhood: bairro,
      city: cidade,
      state: estado,
      reference: asString(enderecoTemporario.referencia),
      deliveryFee: deliveryFee.toFixed(2),
    };
  } else if (customer?.addresses.length) {
    const padrao = customer.addresses[0];
    selectedAddressId = padrao.id;
    deliveryFee = Number(padrao.deliveryFee);
  } else {
    return {
      erro:
        "Faltou o endereço de entrega. Pergunte ao cliente ou cadastre com registrar_cliente antes de criar o rascunho.",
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
  let itemsTotal = 0;

  for (const [index, itemBruto] of itensBrutos.entries()) {
    const item = asRecord(itemBruto);
    const produtoId = asString(item.produtoId);
    const quantidade = asNumber(item.quantidade) ?? 0;
    if (!produtoId) return { erro: "Item sem produto informado." };
    if (quantidade <= 0) {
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
    if (quantidade > disponivel) {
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

    cartItems.push({
      id: `${product.id}-${index}-${Date.now()}`,
      product,
      quantity: quantidade,
      selectedAlternatives,
      selections: normalized,
    });
  }

  const totalEstimado = itemsTotal + deliveryFee;
  const nomeCliente =
    customer?.name || asString(args.nomeCliente) || "Cliente WhatsApp";

  const draft = await prisma.deliveryDraft.create({
    data: {
      customerId: customer?.id ?? null,
      customerName: nomeCliente,
      customerPhone: ctx.phone,
      selectedAddressId,
      temporaryAddress: temporaryAddress
        ? (temporaryAddress as Prisma.InputJsonValue)
        : Prisma.JsonNull,
      items: cartItems as unknown as Prisma.InputJsonValue,
      createdById: ctx.createdById,
      origin: "WHATSAPP_AI",
      aiConversationId: ctx.conversationId,
      aiPaymentPreference: JSON.stringify({
        pagamento,
        metodoNaEntrega: asString(args.metodoNaEntrega) || null,
        trocoPara: asNumber(args.trocoPara),
        observacao: asString(args.observacao) || null,
      }),
    },
    select: { id: true },
  });

  return {
    sucesso: true,
    rascunhoId: draft.id,
    nomeCliente,
    itensResumo: cartItems.map(
      (item) => `${item.quantity}x ${item.product.name}`,
    ),
    subtotalItens: Number(itemsTotal.toFixed(2)),
    taxaEntrega: deliveryFee,
    totalEstimado: Number(totalEstimado.toFixed(2)),
    pagamento,
    enderecoId: selectedAddressId,
    mensagem:
      "Rascunho criado na aba Entregas aguardando aprovação do atendente. Avise o cliente que o atendente vai confirmar o pedido (e o valor final, se a taxa ainda não estiver definida).",
  };
}

async function consultarStatusEntrega(args: JsonRecord, ctx: AiToolContext) {
  const telefone = asString(args.telefone) || ctx.phone;
  const customer =
    (ctx.customerId
      ? await prisma.customer.findUnique({ where: { id: ctx.customerId } })
      : null) ?? (await findCustomerByPhone(telefone));
  if (!customer) return { encontrado: false };

  const sale = await prisma.sale.findFirst({
    where: { customerId: customer.id, delivery: { isNot: null } },
    include: { delivery: { select: { status: true, dispatchedAt: true } } },
    orderBy: { createdAt: "desc" },
  });
  if (!sale?.delivery) return { encontrado: true, pedido: null };

  const statusText: Record<string, string> = {
    PENDING: "O pedido está na adega, aguardando o motoboy.",
    OUT_FOR_DELIVERY: "O pedido já saiu para entrega.",
    COMPLETED: "O pedido já foi entregue.",
    CANCELLED: "O pedido foi cancelado. Um atendente pode ajudar.",
  };

  return {
    encontrado: true,
    pedido: {
      data: sale.createdAt.toISOString(),
      total: Number(sale.total),
      status: statusText[sale.delivery.status] ?? sale.delivery.status,
      saiuParaEntregaEm: sale.delivery.dispatchedAt?.toISOString() ?? null,
    },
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
        return await consultarCliente(args, ctx);
      case "ultimo_pedido_cliente":
        return await ultimoPedidoCliente(args, ctx);
      case "registrar_cliente":
        return await registrarCliente(args, ctx);
      case "salvar_preferencia":
        return await salvarPreferencia(args, ctx);
      case "criar_rascunho_entrega":
        return await criarRascunhoEntrega(args, ctx);
      case "consultar_status_entrega":
        return await consultarStatusEntrega(args, ctx);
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
    estado: { type: "STRING" },
    referencia: { type: "STRING" },
    taxaEntrega: { type: "NUMBER" },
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
      "Reconhece o cliente pelo telefone e retorna nome e endereços cadastrados com a taxa de entrega de cada um. Use no início da conversa.",
    parameters: {
      type: "OBJECT",
      properties: {
        telefone: { type: "STRING" },
      },
      required: ["telefone"],
    },
  },
  {
    name: "ultimo_pedido_cliente",
    description:
      "Retorna o pedido anterior do cliente (itens, escolhas de dose/combo, endereço e pagamento) para repetir 'o de sempre'.",
    parameters: {
      type: "OBJECT",
      properties: {
        telefone: { type: "STRING" },
      },
      required: ["telefone"],
    },
  },
  {
    name: "registrar_cliente",
    description:
      "Cadastra cliente novo (nome, telefone e, se informado, endereço). Use quando consultar_cliente não encontrar o cliente.",
    parameters: {
      type: "OBJECT",
      properties: {
        nome: { type: "STRING" },
        telefone: { type: "STRING" },
        endereco: addressSchema,
      },
      required: ["nome", "telefone"],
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
    name: "criar_rascunho_entrega",
    description:
      "Cria o rascunho do pedido na aba Entregas (aguarda aprovação do atendente). Valida produto, estoque, escolhas de dose/combo e calcula o total com a taxa do endereço. Só chame depois de o cliente confirmar itens, endereço e pagamento.",
    parameters: {
      type: "OBJECT",
      properties: {
        nomeCliente: { type: "STRING" },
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
      required: ["itens", "pagamento"],
    },
  },
  {
    name: "consultar_status_entrega",
    description:
      "Retorna o status do pedido de entrega mais recente do cliente (aguardando motoboy, saiu para entrega, entregue).",
    parameters: {
      type: "OBJECT",
      properties: {
        telefone: { type: "STRING" },
      },
      required: ["telefone"],
    },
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
