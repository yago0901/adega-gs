import { hasModuleAccess } from "@/lib/permissions";
import { listWhatsappDraftSignals } from "@/modules/pos/whatsapp-orders";

/** Consulta leve que o PDV repete para avisar de pedidos novos do WhatsApp. */
export async function GET() {
  if (!(await hasModuleAccess("POS"))) {
    return Response.json({ error: "Sem acesso ao PDV." }, { status: 401 });
  }

  return Response.json(
    { orders: await listWhatsappDraftSignals() },
    { headers: { "Cache-Control": "no-store" } },
  );
}
