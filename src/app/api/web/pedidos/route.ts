import { NextResponse } from "next/server";
import { errorResponse, successResponse } from "@/lib/api/response";
import { requireModuleAccess } from "@/lib/modulos/require-module-access";
import { ultimosPedidosWeb } from "@/lib/web/pedidos";

export const dynamic = "force-dynamic";

/**
 * /api/web/pedidos — pedidos de la tienda del sitio, cara ADMIN (con sesión y acceso al módulo Web).
 * La cara pública es /api/web/pedido (sin "s").
 *
 * GET → los últimos 100 pedidos con sus líneas y sus intentos de cobro por Bancard. Consultar y devolver un pago se
 * hace en /api/web/pagos.
 */
export async function GET(request: Request) {
  const a = await requireModuleAccess(request, "web", "Web");
  if (!a.ok) return NextResponse.json(errorResponse(a.message), { status: a.status });
  try {
    return NextResponse.json(successResponse({ pedidos: await ultimosPedidosWeb(a.empresaId) }));
  } catch (e) {
    console.error("[api/web/pedidos GET]", e);
    return NextResponse.json(errorResponse(e instanceof Error ? e.message : "Error"), { status: 422 });
  }
}
