import "server-only";

// PEDIDOS DE LA TIENDA WEB — la cara admin: la lista que mira ADR para armar y despachar.
//
// Un pedido (`web_pedido`) trae sus líneas (`web_pedido_item`) y los intentos de cobro por Bancard (`bancard_pago`,
// tipo 'pedido'). Un pedido puede tener varios intentos: rechazados, uno que se abrió y no se pagó, y el aprobado.

import { getChatServiceClientForEmpresa } from "@/lib/supabase/chat-service-role-empresa";

type Fila = Record<string, unknown>;

export interface ItemPedidoWeb {
  sku: string | null;
  descripcion: string | null;
  talle: string | null;
  cantidad: number;
  precio_unit: number;
  subtotal: number;
}

export interface PagoPedidoWeb {
  id: string;
  shop_process_id: number;
  entorno: string;
  estado: string;
  monto_gs: number;
  response_description: string | null;
  authorization_number: string | null;
  ticket_number: string | null;
  motivo: string | null;
  created_at: string;
  confirmado_at: string | null;
}

export interface PedidoWeb {
  id: string;
  numero: number;
  estado: string;
  nombre: string | null;
  email: string | null;
  telefono: string | null;
  documento: string | null;
  pais: string | null;
  comentario: string | null;
  moneda: string;
  total: number;
  pagado_at: string | null;
  pago_referencia: string | null;
  created_at: string;
  /** La venta en la que se convirtió al facturarlo, y su factura. */
  venta_id: string | null;
  venta_numero: string | null;
  factura: { id: string; numero_factura: string } | null;
  items: ItemPedidoWeb[];
  pagos: PagoPedidoWeb[];
}

const num = (v: unknown) => (v == null ? 0 : Number(v));

/** Los últimos pedidos del sitio, del más nuevo al más viejo, con sus líneas y sus pagos. */
export async function ultimosPedidosWeb(
  empresaId: string,
  limite = 100,
): Promise<PedidoWeb[]> {
  const sb = await getChatServiceClientForEmpresa(empresaId);
  const { data: pedidos, error } = await sb
    .from("web_pedido")
    .select(
      "id, numero, estado, nombre, email, telefono, documento, pais, comentario, moneda, total, pagado_at, pago_referencia, created_at, venta_id",
    )
    .eq("empresa_id", empresaId)
    .order("created_at", { ascending: false })
    .limit(limite);
  if (error) throw new Error(error.message);
  const filas = (pedidos ?? []) as Fila[];
  if (!filas.length) return [];
  const ids = filas.map((p) => String(p.id));

  const [itemsR, pagosR] = await Promise.all([
    sb
      .from("web_pedido_item")
      .select(
        "pedido_id, sku, descripcion, talle, cantidad, precio_unit, subtotal, created_at",
      )
      .eq("empresa_id", empresaId)
      .in("pedido_id", ids)
      .order("created_at", { ascending: true }),
    sb
      .from("bancard_pago")
      .select(
        "id, pedido_id, shop_process_id, entorno, estado, monto_gs, response_description, authorization_number, ticket_number, motivo, created_at, confirmado_at",
      )
      .eq("empresa_id", empresaId)
      .eq("tipo", "pedido")
      .in("pedido_id", ids)
      .order("created_at", { ascending: false }),
  ]);
  if (itemsR.error) throw new Error(itemsR.error.message);
  if (pagosR.error) throw new Error(pagosR.error.message);

  // Factura de cada venta: ventas.factura_id → facturas.numero_factura.
  const ventaIds = filas
    .map((p) => p.venta_id)
    .filter(Boolean)
    .map(String);
  const facturaDeVenta = new Map<
    string,
    { id: string; numero_factura: string }
  >();
  const numeroDeVenta = new Map<string, string>();
  if (ventaIds.length) {
    const { data: ventas } = await sb
      .from("ventas")
      .select("id, factura_id, numero_control")
      .in("id", ventaIds);
    for (const v of (ventas ?? []) as Fila[])
      numeroDeVenta.set(String(v.id), String(v.numero_control ?? ""));
    const facIds = ((ventas ?? []) as Fila[])
      .map((v) => v.factura_id)
      .filter(Boolean)
      .map(String);
    if (facIds.length) {
      const { data: facs } = await sb
        .from("facturas")
        .select("id, numero_factura")
        .in("id", facIds);
      const num = new Map(
        ((facs ?? []) as Fila[]).map((f) => [
          String(f.id),
          String(f.numero_factura),
        ]),
      );
      for (const v of (ventas ?? []) as Fila[]) {
        const fid = v.factura_id ? String(v.factura_id) : null;
        if (fid && num.has(fid))
          facturaDeVenta.set(String(v.id), {
            id: fid,
            numero_factura: num.get(fid)!,
          });
      }
    }
  }

  const items = new Map<string, ItemPedidoWeb[]>();
  for (const i of (itemsR.data ?? []) as Fila[]) {
    const k = String(i.pedido_id);
    const lista = items.get(k) ?? [];
    lista.push({
      sku: (i.sku as string) ?? null,
      descripcion: (i.descripcion as string) ?? null,
      talle: (i.talle as string) ?? null,
      cantidad: num(i.cantidad),
      precio_unit: num(i.precio_unit),
      subtotal: num(i.subtotal),
    });
    items.set(k, lista);
  }

  const pagos = new Map<string, PagoPedidoWeb[]>();
  for (const p of (pagosR.data ?? []) as Fila[]) {
    const k = String(p.pedido_id);
    const lista = pagos.get(k) ?? [];
    lista.push({
      id: String(p.id),
      shop_process_id: num(p.shop_process_id),
      entorno: String(p.entorno),
      estado: String(p.estado),
      monto_gs: num(p.monto_gs),
      response_description: (p.response_description as string) ?? null,
      authorization_number: (p.authorization_number as string) ?? null,
      ticket_number: (p.ticket_number as string) ?? null,
      motivo: (p.motivo as string) ?? null,
      created_at: String(p.created_at),
      confirmado_at: (p.confirmado_at as string) ?? null,
    });
    pagos.set(k, lista);
  }

  return filas.map((p) => ({
    id: String(p.id),
    numero: num(p.numero),
    estado: String(p.estado ?? "pendiente"),
    nombre: (p.nombre as string) ?? null,
    email: (p.email as string) ?? null,
    telefono: (p.telefono as string) ?? null,
    documento: (p.documento as string) ?? null,
    pais: (p.pais as string) ?? null,
    comentario: (p.comentario as string) ?? null,
    moneda: String(p.moneda ?? "PYG"),
    total: num(p.total),
    pagado_at: (p.pagado_at as string) ?? null,
    pago_referencia: (p.pago_referencia as string) ?? null,
    created_at: String(p.created_at),
    venta_id: p.venta_id ? String(p.venta_id) : null,
    venta_numero: p.venta_id
      ? (numeroDeVenta.get(String(p.venta_id)) ?? null)
      : null,
    factura: p.venta_id
      ? (facturaDeVenta.get(String(p.venta_id)) ?? null)
      : null,
    items: items.get(String(p.id)) ?? [],
    pagos: pagos.get(String(p.id)) ?? [],
  }));
}
