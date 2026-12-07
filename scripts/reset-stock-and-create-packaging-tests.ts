import "dotenv/config";
import { Prisma } from "../src/generated/prisma/client";
import { prisma } from "../src/lib/prisma";

function money(value: number) {
  return new Prisma.Decimal(value.toFixed(2));
}

function qty(value: number) {
  return new Prisma.Decimal(value.toFixed(3));
}

async function main() {
  const admin = await prisma.user.findFirst({
    where: { OR: [{ username: "yago" }, { role: "ADMIN" }], active: true },
    select: { id: true, username: true },
  });

  if (!admin) {
    throw new Error("Nenhum admin ativo encontrado.");
  }

  console.log(`\nAdmin: ${admin.username ?? admin.id}`);

  console.log("\n1) Enviando produtos aprovados para aprovação (rascunho)...");
  const toDraft = await prisma.product.updateMany({
    where: { active: true, isDraft: false },
    data: { isDraft: true },
  });
  console.log(`   ${toDraft.count} produto(s) voltaram para rascunho.`);

  console.log("\n2) Zerando quantidades de estoque...");
  const zeroItems = await prisma.stockBalance.updateMany({
    data: { quantity: qty(0) },
  });
  const zeroPacks = await prisma.stockPackagingBalance.updateMany({
    data: { quantity: qty(0) },
  });
  console.log(
    `   saldos item: ${zeroItems.count} | saldos embalagem: ${zeroPacks.count}`,
  );

  const whiskyCat = await prisma.category.findFirst({
    where: { name: "Whisky" },
    select: { id: true },
  });
  const cervejasCat = await prisma.category.findFirst({
    where: { name: "Cervejas" },
    select: { id: true },
  });
  const cigarrosCat = await prisma.category.findFirst({
    where: { name: "Cigarros" },
    select: { id: true },
  });

  if (!whiskyCat || !cervejasCat || !cigarrosCat) {
    throw new Error("Categorias Whisky/Cervejas/Cigarros não encontradas.");
  }

  // Remove produtos teste anteriores (se reexecutar).
  const oldTests = await prisma.product.findMany({
    where: { code: { startsWith: "TEST-" } },
    select: {
      id: true,
      stockItemId: true,
      stockPackagingId: true,
      code: true,
    },
  });

  if (oldTests.length > 0) {
    console.log(`\n3) Removendo ${oldTests.length} produto(s) TEST- antigos...`);
    const stockItemIds = oldTests
      .map((p) => p.stockItemId)
      .filter((id): id is string => Boolean(id));

    await prisma.productPackagingConversion.deleteMany({
      where: {
        OR: [
          { parentProductId: { in: oldTests.map((product) => product.id) } },
          { childProductId: { in: oldTests.map((product) => product.id) } },
        ],
      },
    });

    await prisma.product.deleteMany({
      where: { id: { in: oldTests.map((p) => p.id) } },
    });

    if (stockItemIds.length > 0) {
      await prisma.stockMovement.deleteMany({
        where: { stockItemId: { in: stockItemIds } },
      });
      await prisma.stockItem.deleteMany({
        where: { id: { in: stockItemIds } },
      });
    }
  }

  console.log("\n4) Criando produtos de teste (aprovados, com estoque)...");

  await prisma.$transaction(async (tx) => {
    // --- SELF: abrir garrafa ---
    const whiskyStock = await tx.stockItem.create({
      data: {
        name: "TESTE Whisky Garrafa 1L",
        unit: "ML",
        minStock: qty(1000),
        purchaseCost: money(0.08),
        balance: { create: { quantity: qty(0) } },
      },
    });

    const whiskyPackaging = await tx.stockPackaging.create({
      data: {
        name: "Garrafa 1L",
        conversionFactor: qty(1000),
        stockItemId: whiskyStock.id,
        balance: { create: { quantity: qty(5) } },
      },
    });

    await tx.product.create({
      data: {
        code: "TEST-WHISKY",
        name: "TESTE Whisky Garrafa 1L",
        description: "Produto teste SELF — abrir garrafa (5 fechadas)",
        type: "STANDARD",
        salePrice: money(120),
        categoryId: whiskyCat.id,
        stockItemId: whiskyStock.id,
        stockPackagingId: whiskyPackaging.id,
        isDraft: false,
      },
    });

    await tx.stockMovement.create({
      data: {
        type: "INITIAL",
        quantity: qty(5),
        unit: "UNIT",
        reason: "Estoque inicial teste — garrafas fechadas",
        stockItemId: whiskyStock.id,
        stockPackagingId: whiskyPackaging.id,
        userId: admin.id,
      },
    });

    // --- Cadeia cerveja: Lata <- Pack <- Fardo ---
    const lataStock = await tx.stockItem.create({
      data: {
        name: "TESTE Lata Cerveja",
        unit: "UNIT",
        minStock: qty(12),
        purchaseCost: money(3.5),
        balance: { create: { quantity: qty(0) } },
      },
    });

    const lata = await tx.product.create({
      data: {
        code: "TEST-LATA",
        name: "TESTE Lata Cerveja",
        description: "Filho do pack — unidade avulsa",
        type: "STANDARD",
        salePrice: money(6),
        categoryId: cervejasCat.id,
        stockItemId: lataStock.id,
        isDraft: false,
      },
    });

    const packStock = await tx.stockItem.create({
      data: {
        name: "TESTE Pack 6 Latas",
        unit: "UNIT",
        minStock: qty(2),
        purchaseCost: money(18),
        balance: { create: { quantity: qty(4) } },
      },
    });

    const pack = await tx.product.create({
      data: {
        code: "TEST-PACK",
        name: "TESTE Pack 6 Latas",
        description: "Abre em 6 latas | também é filho do fardo",
        type: "STANDARD",
        salePrice: money(30),
        categoryId: cervejasCat.id,
        stockItemId: packStock.id,
        isDraft: false,
      },
    });

    await tx.productPackagingConversion.create({
      data: {
        parentProductId: pack.id,
        childProductId: lata.id,
        quantity: qty(6),
      },
    });

    await tx.stockMovement.create({
      data: {
        type: "INITIAL",
        quantity: qty(4),
        unit: "UNIT",
        reason: "Estoque inicial teste — packs",
        stockItemId: packStock.id,
        userId: admin.id,
      },
    });

    const fardoStock = await tx.stockItem.create({
      data: {
        name: "TESTE Fardo 4 Packs",
        unit: "UNIT",
        minStock: qty(1),
        purchaseCost: money(65),
        balance: { create: { quantity: qty(3) } },
      },
    });

    const fardo = await tx.product.create({
      data: {
        code: "TEST-FARDO",
        name: "TESTE Fardo 4 Packs",
        description: "Abre em 4 packs (que abrem em 6 latas cada)",
        type: "STANDARD",
        salePrice: money(110),
        categoryId: cervejasCat.id,
        stockItemId: fardoStock.id,
        isDraft: false,
      },
    });

    await tx.productPackagingConversion.create({
      data: {
        parentProductId: fardo.id,
        childProductId: pack.id,
        quantity: qty(4),
      },
    });

    await tx.stockMovement.create({
      data: {
        type: "INITIAL",
        quantity: qty(3),
        unit: "UNIT",
        reason: "Estoque inicial teste — fardos",
        stockItemId: fardoStock.id,
        userId: admin.id,
      },
    });

    // --- Cigarros: Maço <- Pacote ---
    const macoStock = await tx.stockItem.create({
      data: {
        name: "TESTE Maço Cigarro",
        unit: "UNIT",
        minStock: qty(10),
        purchaseCost: money(8),
        balance: { create: { quantity: qty(0) } },
      },
    });

    const maco = await tx.product.create({
      data: {
        code: "TEST-MACO",
        name: "TESTE Maço Cigarro",
        description: "Filho do pacote",
        type: "STANDARD",
        salePrice: money(12),
        categoryId: cigarrosCat.id,
        stockItemId: macoStock.id,
        isDraft: false,
      },
    });

    const pacoteStock = await tx.stockItem.create({
      data: {
        name: "TESTE Pacote 10 Maços",
        unit: "UNIT",
        minStock: qty(2),
        purchaseCost: money(70),
        balance: { create: { quantity: qty(5) } },
      },
    });

    const pacote = await tx.product.create({
      data: {
        code: "TEST-PACOTE",
        name: "TESTE Pacote 10 Maços",
        description: "Abre em 10 maços",
        type: "STANDARD",
        salePrice: money(110),
        categoryId: cigarrosCat.id,
        stockItemId: pacoteStock.id,
        isDraft: false,
      },
    });

    await tx.productPackagingConversion.create({
      data: {
        parentProductId: pacote.id,
        childProductId: maco.id,
        quantity: qty(10),
      },
    });

    await tx.stockMovement.create({
      data: {
        type: "INITIAL",
        quantity: qty(5),
        unit: "UNIT",
        reason: "Estoque inicial teste — pacotes",
        stockItemId: pacoteStock.id,
        userId: admin.id,
      },
    });
  });

  const tests = await prisma.product.findMany({
    where: { code: { startsWith: "TEST-" }, active: true },
    orderBy: { code: "asc" },
    select: {
      code: true,
      name: true,
      isDraft: true,
      packagingConversionsAsParent: {
        include: {
          childProduct: { select: { code: true, name: true } },
        },
      },
      stockPackaging: {
        select: {
          name: true,
          conversionFactor: true,
          balance: { select: { quantity: true } },
        },
      },
      stockItem: {
        select: { unit: true, balance: { select: { quantity: true } } },
      },
    },
  });

  const approvedLeft = await prisma.product.count({
    where: { active: true, isDraft: false },
  });
  const drafts = await prisma.product.count({
    where: { active: true, isDraft: true },
  });

  console.log("\n=== Produtos teste ===");
  console.log(JSON.stringify(tests, null, 2));
  console.log(`\nAprovados agora: ${approvedLeft} | Rascunhos: ${drafts}`);
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
