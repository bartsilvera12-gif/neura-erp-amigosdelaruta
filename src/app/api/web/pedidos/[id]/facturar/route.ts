import { NextResponse } from "next/server";
import { errorResponse, successResponse } from "@/lib/api/response";
import { getUserAndEmpresa } from "@/lib/middleware/auth";
import { requireModuleAccess } from "@/lib/modulos/require-module-access";
import {
  ErrorFacturarPedido,
  facturarPedidoWeb,
} from "@/lib/web/facturar-pedido";

export const dynamic = "force-dynamic";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const fallo = (mensaje: string, status: number) =>
  NextResponse.json(errorResponse(mensaje), { status });

/**
 * POST /api/web/pedidos/:id/facturar  { razon_social, documento, email? }
 *
 * Convierte un pedido de la tienda en venta (descuenta stock, entra en la caja abierta como tarjeta si se pagó con
 * Bancard) y le arma la factura. El envío a SIFEN se hace después desde la factura.
 */
export async function POST(
  request: Request,
  ctx: { params: Promise<{ id: string }> },
) {
  const a = await requireModuleAccess(request, "web", "Web");
  if (!a.ok) return fallo(a.message, a.status);
  const auth = await getUserAndEmpresa(request);
  if (!auth) return fallo("No autenticado", 401);

  const { id } = await ctx.params;
  if (!UUID.test(id)) return fallo("Pedido inválido.", 400);

  const body = (await request.json().catch(() => ({}))) as Record<
    string,
    unknown
  >;
  const txt = (v: unknown) => (typeof v === "string" ? v.trim() : "");

  try {
    const r = await facturarPedidoWeb({
      empresaId: a.empresaId,
      pedidoId: id,
      datos: {
        razonSocial: txt(body.razon_social).slice(0, 200),
        documento: txt(body.documento).replace(/[.\s]/g, ""),
        email: txt(body.email).slice(0, 200) || null,
      },
      createdBy: auth.usuarioCatalogId ?? null,
      usuarioNombre:
        (auth.user?.user_metadata?.nombre as string | undefined)?.trim() ||
        auth.user?.email ||
        null,
    });
    return NextResponse.json(successResponse(r));
  } catch (e) {
    if (e instanceof ErrorFacturarPedido) return fallo(e.message, e.status);
    const msg =
      e instanceof Error ? e.message : "No se pudo facturar el pedido.";
    console.error("[api/web/pedidos/facturar]", msg);
    // Stock insuficiente y similares son del usuario, no del servidor; nunca 5xx con mensaje (el proxy lo come).
    return fallo(msg, 422);
  }
}
