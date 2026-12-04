import "server-only";

// FACTURAR UN PEDIDO DE LA TIENDA WEB — de pedido a venta + factura, sin volver a cargar nada.
//
// Es el mismo camino que la caja (`/api/ventas/create`): la venta descuenta stock en una transacción y el puente
// venta → factura arma la factura del ERP. El documento electrónico se envía a SIFEN desde la factura, como siempre.
//
// Montos: la factura tiene que dar EXACTAMENTE lo que se cobró. Si el pedido se pagó con Bancard se factura el monto
// en guaraníes del cobro aprobado (el sitio puede vender en USD o BRL; Bancard cobra en Gs con la tasa guardada en el
// pago). Los precios del sitio ya incluyen IVA, así que cada línea es "precio con IVA incluido" (10%), igual que la
// factura la desglosa.

import { getChatServiceClientForEmpresa } from "@/lib/supabase/chat-service-role-empresa";
import { fetchDataSchemaForEmpresaId } from "@/lib/supabase/empresa-data-schema";
import {
  createVentaTransaccionalPg,
  type CreateVentaItemInput,
} from "@/lib/ventas/server/create-venta-pg";
import { getFacturasServiceClientForEmpresa } from "@/lib/facturacion/facturas-service-client";
import { crearFacturaDesdeVenta } from "@/lib/ventas/server/venta-a-factura";

type Fila = Record<string, unknown>;

export class ErrorFacturarPedido extends Error {
  constructor(
    mensaje: string,
    public status = 400,
  ) {
    super(mensaje);
  }
}

export interface DatosFacturaPedido {
  /** Nombre o razón social que va en la factura. */
  razonSocial: string;
  /** RUC (con guion, ej. 80012345-6) o cédula (solo números). */
  documento: string;
  email: string | null;
}

export interface ResultadoFacturarPedido {
  ventaId: string;
  numeroControl: string;
  clienteId: string;
  factura: { id: string; numero_factura: string } | null;
  facturaWarning: string | null;
}

const COBRADOS = ["aprobado", "acreditando", "acreditado"];

const limpio = (v: unknown) => (typeof v === "string" ? v.trim() : "");

/** "80012345-6" es RUC; "4567890" es cédula. */
function esRuc(doc: string): boolean {
  return /^\d{3,8}-\d$/.test(doc);
}

/** Reparte `total` entre las líneas en proporción a `pesos`, en guaraníes enteros; el redondeo va a la última. */
function repartir(total: number, pesos: number[]): number[] {
  const suma = pesos.reduce((a, b) => a + b, 0);
  if (suma <= 0)
    return pesos.map((_, i) => (i === pesos.length - 1 ? total : 0));
  const out = pesos.map((p) => Math.floor((total * p) / suma));
  out[out.length - 1] += total - out.reduce((a, b) => a + b, 0);
  return out;
}

/** Busca el cliente por su RUC o cédula; si no existe lo crea con los datos del pedido. */
async function clienteParaFactura(
  sb: Awaited<ReturnType<typeof getChatServiceClientForEmpresa>>,
  empresaId: string,
  pedido: Fila,
  datos: DatosFacturaPedido,
): Promise<string> {
  const doc = datos.documento;
  const ruc = esRuc(doc);
  const campos = ruc ? ["ruc_factura", "ruc"] : ["documento"];
  for (const campo of campos) {
    const { data, error } = await sb
      .from("clientes")
      .select("id")
      .eq("empresa_id", empresaId)
      .eq(campo, doc)
      .is("deleted_at", null)
      .limit(1);
    if (error) throw new Error(error.message);
    const id = (data as Fila[] | null)?.[0]?.id;
    if (id) return String(id);
  }

  const { data, error } = await sb
    .from("clientes")
    .insert({
      empresa_id: empresaId,
      nombre: datos.razonSocial,
      razon_social: datos.razonSocial,
      ...(ruc ? { ruc: doc, ruc_factura: doc } : { documento: doc }),
      email: datos.email || limpio(pedido.email) || null,
      telefono: limpio(pedido.telefono) || null,
      pais: limpio(pedido.pais) || null,
      origen: "WEB",
      tipo_cliente: ruc ? "empresa" : "persona",
      estado: "activo",
    })
    .select("id")
    .single();
  if (error || !data)
    throw new Error(error?.message ?? "No se pudo crear el cliente.");
  return String((data as Fila).id);
}

export async function facturarPedidoWeb(params: {
  empresaId: string;
  pedidoId: string;
  datos: DatosFacturaPedido;
  createdBy: string | null;
  usuarioNombre: string | null;
}): Promise<ResultadoFacturarPedido> {
  const { empresaId, pedidoId, datos } = params;
  if (datos.razonSocial.length < 3)
    throw new ErrorFacturarPedido("Falta el nombre o la razón social.");
  if (!/^\d{3,8}(-\d)?$/.test(datos.documento)) {
    throw new ErrorFacturarPedido(
      "El RUC va con guion (80012345-6) y la cédula sólo con números.",
    );
  }

  const sb = await getChatServiceClientForEmpresa(empresaId);
  const { data: pedidoRow, error: errP } = await sb
    .from("web_pedido")
    .select(
      "id, numero, estado, venta_id, cliente_id, moneda, total, email, telefono, pais, pagado_at",
    )
    .eq("empresa_id", empresaId)
    .eq("id", pedidoId)
    .maybeSingle();
  if (errP) throw new Error(errP.message);
  if (!pedidoRow) throw new ErrorFacturarPedido("Ese pedido no existe.", 404);
  const pedido = pedidoRow as Fila;
  /*
   * Ya tiene venta: si la venta también tiene factura, no hay nada que hacer. Si no (la factura falló después de
   * registrar la venta), se le arma la factura a ESA venta, sin crear otra ni tocar el stock.
   */
  let ventaExistente: {
    id: string;
    numeroControl: string;
    fecha: string;
  } | null = null;
  if (pedido.venta_id) {
    const { data: v, error: errV } = await sb
      .from("ventas")
      .select("id, numero_control, factura_id, fecha, created_at")
      .eq("id", String(pedido.venta_id))
      .maybeSingle();
    if (errV) throw new Error(errV.message);
    if (!v || (v as Fila).factura_id) {
      throw new ErrorFacturarPedido("Ese pedido ya está facturado.", 409);
    }
    const vf = v as Fila;
    ventaExistente = {
      id: String(vf.id),
      numeroControl: String(vf.numero_control ?? ""),
      fecha: String(vf.fecha ?? vf.created_at ?? new Date().toISOString()),
    };
  }
  if (pedido.estado === "cancelado")
    throw new ErrorFacturarPedido("Ese pedido está cancelado.", 409);

  const { data: itemsRows, error: errI } = await sb
    .from("web_pedido_item")
    .select("producto_id, sku, descripcion, talle, cantidad, subtotal")
    .eq("empresa_id", empresaId)
    .eq("pedido_id", pedidoId)
    .order("created_at", { ascending: true });
  if (errI) throw new Error(errI.message);
  const lineas = (itemsRows ?? []) as Fila[];
  if (!lineas.length)
    throw new ErrorFacturarPedido("El pedido no tiene productos.");
  if (lineas.some((l) => !l.producto_id)) {
    throw new ErrorFacturarPedido(
      "Hay una línea sin producto del inventario: facturalo desde Caja.",
    );
  }

  // Cuánto se factura, en guaraníes.
  const { data: pagosRows, error: errB } = await sb
    .from("bancard_pago")
    .select(
      "shop_process_id, estado, monto_gs, authorization_number, ticket_number",
    )
    .eq("empresa_id", empresaId)
    .eq("pedido_id", pedidoId)
    .in("estado", COBRADOS)
    .order("created_at", { ascending: false })
    .limit(1);
  if (errB) throw new Error(errB.message);
  const pago = ((pagosRows ?? []) as Fila[])[0] ?? null;

  let totalGs: number;
  if (pago) {
    totalGs = Math.round(Number(pago.monto_gs));
  } else if (String(pedido.moneda) === "PYG") {
    totalGs = Math.round(Number(pedido.total));
  } else {
    throw new ErrorFacturarPedido(
      `El pedido está en ${String(pedido.moneda)} y no tiene un cobro con tarjeta: facturalo desde Caja con el tipo de cambio que corresponda.`,
      409,
    );
  }
  if (!(totalGs > 0))
    throw new ErrorFacturarPedido("El pedido no tiene monto.");

  const totales = repartir(
    totalGs,
    lineas.map((l) => Math.max(0, Number(l.subtotal) || 0)),
  );
  const items: CreateVentaItemInput[] = lineas.map((l, i) => {
    const cantidad = Number(l.cantidad) || 1;
    const total = totales[i];
    const iva = Math.round(total / 11);
    const nombre = limpio(l.descripcion) || limpio(l.sku) || "Producto";
    return {
      producto_id: String(l.producto_id),
      es_manual: false,
      producto_nombre: l.talle
        ? `${nombre} · talle ${limpio(l.talle)}`
        : nombre,
      sku: limpio(l.sku),
      cantidad,
      precio_venta_original: total / cantidad,
      precio_venta: total / cantidad,
      tipo_iva: "10%",
      subtotal: total - iva,
      monto_iva: iva,
      total_linea: total,
    };
  });
  const subtotal = items.reduce((a, b) => a + b.subtotal, 0);
  const montoIva = items.reduce((a, b) => a + b.monto_iva, 0);

  const clienteId =
    ventaExistente && pedido.cliente_id
      ? String(pedido.cliente_id)
      : await clienteParaFactura(sb, empresaId, pedido, datos);

  const observaciones = [
    `Pedido web ${String(pedido.numero)}`,
    pago
      ? `Bancard operación ${String(pago.shop_process_id)} · aut. ${String(pago.authorization_number ?? "-")} · ticket ${String(pago.ticket_number ?? "-")}`
      : null,
  ]
    .filter(Boolean)
    .join(" · ");

  let ventaId: string;
  let numeroControl: string;
  let fechaIso: string;
  if (ventaExistente) {
    ({ id: ventaId, numeroControl, fecha: fechaIso } = ventaExistente);
  } else {
    const schema = await fetchDataSchemaForEmpresaId(empresaId);
    ({ ventaId, numeroControl, fechaIso } = await createVentaTransaccionalPg({
      schema,
      empresaId,
      clienteId,
      observaciones,
      moneda: "GS",
      tipoCambio: 1,
      tipoVenta: "CONTADO",
      plazoDias: null,
      items,
      subtotalDeclarado: subtotal,
      montoIvaDeclarado: montoIva,
      totalDeclarado: totalGs,
      metodoPago: pago ? "tarjeta" : null,
      createdBy: params.createdBy,
      usuarioNombre: params.usuarioNombre,
    }));

    // El pedido queda confirmado y apuntando a su venta. Si otro clic llegó primero, no se pisa.
    const { error: errU } = await sb
      .from("web_pedido")
      .update({
        estado: "confirmado",
        venta_id: ventaId,
        cliente_id: clienteId,
        confirmado_at: new Date().toISOString(),
      })
      .eq("id", pedidoId)
      .is("venta_id", null);
    if (errU)
      console.error(
        "[web/facturar] no se pudo marcar el pedido",
        pedidoId,
        errU.message,
      );
  }

  // Igual que la caja: la venta ya ocurrió; si la factura falla se avisa y se puede facturar desde Ventas.
  let factura: ResultadoFacturarPedido["factura"] = null;
  let facturaWarning: string | null = null;
  try {
    const sbFac = await getFacturasServiceClientForEmpresa(empresaId);
    const fecha = fechaIso.slice(0, 10);
    const r = await crearFacturaDesdeVenta(sbFac, {
      empresaId,
      clienteId,
      ventaId,
      items,
      total: totalGs,
      moneda: "GS",
      tipoVenta: "CONTADO",
      fecha,
      fechaVencimiento: fecha,
      // Sin `observaciones`: la tabla facturas de esta instancia no tiene esa columna y el insert falla entero.
    });
    factura = { id: r.facturaId, numero_factura: r.numeroFactura };
  } catch (e) {
    facturaWarning =
      e instanceof Error
        ? e.message
        : "No se pudo crear la factura de la venta.";
    console.error("[web/facturar] puente venta→factura:", facturaWarning);
  }

  return { ventaId, numeroControl, clienteId, factura, facturaWarning };
}
