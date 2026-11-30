import "dotenv/config";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { Prisma } from "../src/generated/prisma/client";
import { prisma } from "../src/lib/prisma";

type SpreadsheetCustomer = {
  name: string;
  notes: string;
  street: string;
  number: string;
  complement: string;
  neighborhood: string;
  city: string;
  state: string;
  zipCode: string;
  phone: string;
  status: string;
};

const XLS_PATH =
  process.env.CLIENTES_XLS_PATH ??
  String.raw`c:\Users\Diretoria\Documents\Downloads\clientes.xls`;

const TEST_CUSTOMER_ID = "cmx3c0wvj000008jwpkatlq8y";
const TEST_EMPLOYEE_ID = "RbYtxRLxWBMi7RdfZzcYle3QotbAGnds";
const TEST_MOTOBOY_ID = "cmx3mxt76000008jpg1uwf4n0";

function cellToString(value: unknown) {
  if (value === null || value === undefined) return "";
  if (typeof value === "number") {
    return Number.isInteger(value) ? String(value) : String(value);
  }
  return String(value).trim();
}

function normalizePhoneDigits(value: unknown) {
  const raw = cellToString(value);
  if (!raw) return "";

  // Excel sometimes stores phones as floats.
  if (/^\d+(\.0+)?$/.test(raw)) {
    return raw.replace(/\.0+$/, "");
  }

  return raw.replace(/\D/g, "");
}

function normalizeImportedPhone(celular: unknown, telefone: unknown) {
  let phone = normalizePhoneDigits(celular) || normalizePhoneDigits(telefone);
  if (!phone) return "";

  // Planilha tem vários celulares sem DDD (SP).
  if (phone.length === 8 || phone.length === 9) {
    phone = `11${phone}`;
  }

  return phone;
}

function loadCustomersFromXls(filePath: string): SpreadsheetCustomer[] {
  const helper = `
import json, xlrd, sys
wb = xlrd.open_workbook(sys.argv[1])
s = wb.sheet_by_index(0)
headers = [s.cell_value(0, c) for c in range(s.ncols)]
idx = {h: i for i, h in enumerate(headers)}

def cell(r, key):
    return s.cell_value(r, idx[key])

rows = []
for r in range(1, s.nrows):
    rows.append({
        "name": cell(r, "Nome"),
        "notes": cell(r, "Observações"),
        "street": cell(r, "Endereço"),
        "number": cell(r, "Número"),
        "complement": cell(r, "Complemento"),
        "neighborhood": cell(r, "Bairro"),
        "city": cell(r, "Cidade"),
        "state": cell(r, "Estado"),
        "zipCode": cell(r, "CEP"),
        "phoneCelular": cell(r, "Celular"),
        "phoneTelefone": cell(r, "Telefone"),
        "status": cell(r, "Status"),
    })
print(json.dumps(rows, ensure_ascii=False))
`;

  const output = execFileSync("python", ["-c", helper, filePath], {
    encoding: "utf8",
    maxBuffer: 32 * 1024 * 1024,
  });

  const rawRows = JSON.parse(output) as Array<
    SpreadsheetCustomer & {
      phoneCelular: unknown;
      phoneTelefone: unknown;
    }
  >;

  return rawRows.map((row) => ({
    name: cellToString(row.name),
    notes: cellToString(row.notes),
    street: cellToString(row.street),
    number: cellToString(row.number),
    complement: cellToString(row.complement),
    neighborhood: cellToString(row.neighborhood),
    city: cellToString(row.city),
    state: cellToString(row.state).toUpperCase(),
    zipCode: cellToString(row.zipCode).replace(/\D/g, ""),
    phone: normalizeImportedPhone(row.phoneCelular, row.phoneTelefone),
    status: cellToString(row.status),
  }));
}

async function cleanupTests() {
  console.log("\n=== Limpando dados de teste ===");

  const customer = await prisma.customer.updateMany({
    where: { id: TEST_CUSTOMER_ID },
    data: { active: false },
  });
  console.log(`  cliente Teste desativado: ${customer.count}`);

  const employee = await prisma.user.updateMany({
    where: {
      id: TEST_EMPLOYEE_ID,
      username: "teste",
    },
    data: { active: false },
  });
  console.log(`  funcionário teste desativado: ${employee.count}`);

  const motoboy = await prisma.motoboy.updateMany({
    where: { id: TEST_MOTOBOY_ID },
    data: { active: false },
  });
  console.log(`  motoboy João Caminhão desativado: ${motoboy.count}`);

  const kept = await prisma.user.findMany({
    where: {
      OR: [{ username: "yago" }, { username: "sabao" }],
    },
    select: { username: true, name: true, active: true },
  });
  console.log("  mantidos:", kept);
}

async function importCustomers(rows: SpreadsheetCustomer[]) {
  console.log("\n=== Importando clientes ===");

  let imported = 0;
  let skippedNoPhone = 0;
  let skippedInvalidPhone = 0;
  let skippedDuplicate = 0;
  let skippedInactive = 0;
  let skippedEmptyName = 0;
  let skippedExisting = 0;

  const seenPhones = new Set<string>();
  const batch: Prisma.CustomerCreateManyInput[] = [];
  const addressBatch: Array<{
    phoneNormalized: string;
    address: {
      zipCode: string;
      street: string;
      number: string;
      complement: string | null;
      neighborhood: string;
      city: string;
      state: string;
      reference: null;
      deliveryFee: Prisma.Decimal;
      isDefault: true;
    };
  }> = [];

  for (const row of rows) {
    if (row.status && row.status.toLowerCase() !== "ativo") {
      skippedInactive += 1;
      continue;
    }

    const name = row.name || row.phone;
    if (!name || name.length < 2) {
      skippedEmptyName += 1;
      continue;
    }

    if (!row.phone) {
      skippedNoPhone += 1;
      continue;
    }

    if (row.phone.length < 10 || row.phone.length > 13) {
      skippedInvalidPhone += 1;
      continue;
    }

    if (seenPhones.has(row.phone)) {
      skippedDuplicate += 1;
      continue;
    }
    seenPhones.add(row.phone);

    const zipCode = row.zipCode.length === 8 ? row.zipCode : "";
    const state = row.state.length === 2 ? row.state : "";

    batch.push({
      name,
      phone: row.phone,
      phoneNormalized: row.phone,
      notes: row.notes || null,
      active: true,
    });

    addressBatch.push({
      phoneNormalized: row.phone,
      address: {
        zipCode,
        street: row.street || "Não informado",
        number: row.number || "S/N",
        complement: row.complement || null,
        neighborhood: row.neighborhood || "Não informado",
        city: row.city || "",
        state,
        reference: null,
        deliveryFee: new Prisma.Decimal(0),
        isDefault: true,
      },
    });
  }

  console.log(`  candidatos válidos: ${batch.length}`);

  // Evita conflito com telefones já existentes (ex.: cliente Teste desativado).
  const existing = await prisma.customer.findMany({
    where: {
      phoneNormalized: { in: batch.map((item) => item.phoneNormalized) },
    },
    select: { phoneNormalized: true },
  });
  const existingSet = new Set(existing.map((item) => item.phoneNormalized));

  const toCreate = batch.filter((item) => {
    if (existingSet.has(item.phoneNormalized)) {
      skippedExisting += 1;
      return false;
    }
    return true;
  });

  const addressByPhone = new Map(
    addressBatch.map((item) => [item.phoneNormalized, item.address]),
  );

  const chunkSize = 100;
  for (let i = 0; i < toCreate.length; i += chunkSize) {
    const chunk = toCreate.slice(i, i + chunkSize);

    await prisma.$transaction(async (tx) => {
      await tx.customer.createMany({
        data: chunk,
        skipDuplicates: true,
      });

      const created = await tx.customer.findMany({
        where: {
          phoneNormalized: {
            in: chunk.map((item) => item.phoneNormalized),
          },
        },
        select: { id: true, phoneNormalized: true },
      });

      await tx.customerAddress.createMany({
        data: created.map((customer) => {
          const address = addressByPhone.get(customer.phoneNormalized);
          if (!address) {
            throw new Error(
              `Endereço não encontrado para ${customer.phoneNormalized}`,
            );
          }

          return {
            customerId: customer.id,
            ...address,
          };
        }),
      });
    });

    imported += chunk.length;
    console.log(`  importados ${imported}/${toCreate.length}`);
  }

  console.log("\n=== Resumo ===");
  console.log({
    imported,
    skippedNoPhone,
    skippedInvalidPhone,
    skippedDuplicate,
    skippedInactive,
    skippedEmptyName,
    skippedExisting,
  });
}

async function main() {
  await cleanupTests();

  const rows = loadCustomersFromXls(XLS_PATH);
  console.log(`\nPlanilha lida: ${rows.length} linhas (${path.basename(XLS_PATH)})`);
  await importCustomers(rows);
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
