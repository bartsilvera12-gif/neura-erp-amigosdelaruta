import { NextRequest, NextResponse } from "next/server";
import { getTenantSupabaseFromAuth } from "@/lib/supabase/tenant-api";
import { fetchDataSchemaForEmpresaId } from "@/lib/supabase/empresa-data-schema";
import { getChatPostgresPool, quoteSchemaTable } from "@/lib/supabase/chat-pg-pool";
import { assertAllowedChatDataSchema } from "@/lib/supabase/chat-data-schema";
import { queryWithRetry } from "@/lib/supabase/pg-retry";
import { successResponse, errorResponse } from "@/lib/api/response";
import { API_ERRORS } from "@/lib/api/errors";

export const dynamic = "force-dynamic";

/**
 * Reporte de ventas.
 *
 * La pantalla era un cartel de "Reporte en preparación" que venía así del
 * sistema base: la tarjeta prometía ventas por período, cliente, producto y
 * método de pago, y al entrar no había nada. Esto lo calcula de verdad.
 *
 * Todo sale de `ventas` + `ventas_items`, las mismas tablas que usa Caja. Las
 * ventas anuladas quedan afuera de todos los números: siguen existiendo para el
 * historial, pero no son plata que entró.
 *
 * Se agrupa en SQL y no en el navegador porque una empresa con miles de ventas
 * no puede mandarlas todas para sumar cinco totales.
 */

const esFecha = (v: string | null): v is string => !!v && /^\d{4}-\d{2}-\d{2}$/.test(v);

/** Primer día del mes, doce meses atrás: el período por defecto. */
function desdePorDefecto(): string {
  const h = new Date();
  const d = new Date(h.getFullYear(), h.getMonth() - 11, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-01`;
}
function hoyISO(): string {
  const h = new Date();
  return `${h.getFullYear()}-${String(h.getMonth() + 1).padStart(2, "0")}-${String(h.getDate()).padStart(2, "0")}`;
}

const n = (v: unknown): number => {
  const x = Number(v);
  return Number.isFinite(x) ? x : 0;
};

export async function GET(request: NextRequest) {
  try {
    const ctx = await getTenantSupabaseFromAuth(request);
    if (!ctx) return NextResponse.json(errorResponse(API_ERRORS.UNAUTHORIZED), { status: 401 });
    const empresaId = ctx.auth.empresa_id;
    const schema = assertAllowedChatDataSchema(await fetchDataSchemaForEmpresaId(empresaId));
    const pool = getChatPostgresPool();
    if (!pool) return NextResponse.json(errorResponse("Pool no disponible."), { status: 500 });

    const url = new URL(request.url);
    const qDesde = url.searchParams.get("desde");
    const qHasta = url.searchParams.get("hasta");
    const desde = esFecha(qDesde) ? qDesde : desdePorDefecto();
    const hasta = esFecha(qHasta) ? qHasta : hoyISO();

    const tV = quoteSchemaTable(schema, "ventas");
    const tI = quoteSchemaTable(schema, "ventas_items");
    const tC = quoteSchemaTable(schema, "clientes");

    /*
     * `estado` es nuevo en algunos esquemas: si la columna no existe, no hay
     * ventas anuladas que descontar y el filtro se omite. Mismo criterio que
     * usa /api/ventas para no romper una instancia sin migrar.
     */
    const colQ = await queryWithRetry<{ existe: boolean }>(
      pool,
      `SELECT EXISTS (
         SELECT 1 FROM information_schema.columns
          WHERE table_schema = $1 AND table_name = 'ventas' AND column_name = 'estado'
       ) AS existe`,
      [schema]
    );
    const hayEstado = Boolean(colQ.rows[0]?.existe);
    const noAnulada = hayEstado ? "AND coalesce(v.estado, 'completada') <> 'anulada'" : "";
    const rango = `v.empresa_id = $1::uuid AND v.fecha >= $2::date AND v.fecha < ($3::date + 1) ${noAnulada}`;

    const [totales, porMes, porProducto, porMetodo, porCliente] = await Promise.all([
      queryWithRetry(
        pool,
        `SELECT count(*)::int AS ventas,
                coalesce(sum(v.subtotal), 0) AS subtotal,
                coalesce(sum(v.monto_iva), 0) AS iva,
                coalesce(sum(v.total), 0) AS total
           FROM ${tV} v WHERE ${rango}`,
        [empresaId, desde, hasta]
      ),
      queryWithRetry(
        pool,
        `SELECT to_char(date_trunc('month', v.fecha), 'YYYY-MM') AS mes,
                count(*)::int AS ventas,
                coalesce(sum(v.total), 0) AS total
           FROM ${tV} v WHERE ${rango}
          GROUP BY 1 ORDER BY 1`,
        [empresaId, desde, hasta]
      ),
      queryWithRetry(
        pool,
        `SELECT coalesce(nullif(btrim(i.producto_nombre), ''), 'Sin nombre') AS nombre,
                coalesce(i.sku, '') AS sku,
                coalesce(sum(i.cantidad), 0) AS cantidad,
                coalesce(sum(i.total_linea), 0) AS total
           FROM ${tI} i JOIN ${tV} v ON v.id = i.venta_id AND v.empresa_id = i.empresa_id
          WHERE ${rango}
          GROUP BY 1, 2 ORDER BY total DESC LIMIT 20`,
        [empresaId, desde, hasta]
      ),
      queryWithRetry(
        pool,
        `SELECT coalesce(nullif(btrim(v.metodo_pago), ''), 'Sin especificar') AS metodo,
                count(*)::int AS ventas,
                coalesce(sum(v.total), 0) AS total
           FROM ${tV} v WHERE ${rango}
          GROUP BY 1 ORDER BY total DESC`,
        [empresaId, desde, hasta]
      ),
      queryWithRetry(
        pool,
        `SELECT coalesce(nullif(btrim(c.empresa), ''), nullif(btrim(c.nombre_contacto), ''),
                         nullif(btrim(c.razon_social), ''), 'Consumidor final') AS cliente,
                count(*)::int AS ventas,
                coalesce(sum(v.total), 0) AS total
           FROM ${tV} v LEFT JOIN ${tC} c ON c.id = v.cliente_id AND c.empresa_id = v.empresa_id
          WHERE ${rango}
          GROUP BY 1 ORDER BY total DESC LIMIT 20`,
        [empresaId, desde, hasta]
      ),
    ]);

    const t = totales.rows[0] as Record<string, unknown> | undefined;
    const ventas = n(t?.ventas);
    const total = n(t?.total);

    return NextResponse.json(
      successResponse({
        periodo: { desde, hasta },
        totales: {
          ventas,
          subtotal: n(t?.subtotal),
          iva: n(t?.iva),
          total,
          ticket_promedio: ventas > 0 ? total / ventas : 0,
        },
        por_mes: porMes.rows.map((r) => {
          const x = r as Record<string, unknown>;
          return { mes: String(x.mes), ventas: n(x.ventas), total: n(x.total) };
        }),
        por_producto: porProducto.rows.map((r) => {
          const x = r as Record<string, unknown>;
          return { nombre: String(x.nombre), sku: String(x.sku), cantidad: n(x.cantidad), total: n(x.total) };
        }),
        por_metodo: porMetodo.rows.map((r) => {
          const x = r as Record<string, unknown>;
          return { metodo: String(x.metodo), ventas: n(x.ventas), total: n(x.total) };
        }),
        por_cliente: porCliente.rows.map((r) => {
          const x = r as Record<string, unknown>;
          return { cliente: String(x.cliente), ventas: n(x.ventas), total: n(x.total) };
        }),
      })
    );
  } catch (e) {
    console.error("[/api/reportes/ventas]", e instanceof Error ? e.message : e);
    return NextResponse.json(errorResponse("No se pudo armar el reporte."), { status: 500 });
  }
}
