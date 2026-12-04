"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertCircle,
  Check,
  CreditCard,
  FileText,
  MessageCircle,
  RotateCcw,
  Search,
} from "lucide-react";
import Link from "next/link";
import { fetchWithSupabaseSession } from "@/lib/api/fetch-with-supabase-session";
import type { PagoPedidoWeb, PedidoWeb } from "@/lib/web/pedidos";

/**
 * Pedidos de la tienda del sitio y sus cobros con tarjeta (Bancard).
 *
 * Un pedido pagado sigue `pendiente`: ADR lo arma y lo despacha. Acá se ve qué pidieron, quién, si ya pagó, y se puede
 * consultar un cobro en Bancard o devolverlo (Bancard sólo acepta la devolución el mismo día del cobro).
 */

const COBRADOS = ["aprobado", "acreditando", "acreditado"];

const ESTADO_PAGO: Record<string, { texto: string; clase: string }> = {
  creado: { texto: "Sin pagar", clase: "bg-slate-100 text-slate-600" },
  pendiente: { texto: "Sin pagar", clase: "bg-slate-100 text-slate-600" },
  aprobado: { texto: "Pagado", clase: "bg-emerald-100 text-emerald-700" },
  acreditando: { texto: "Pagado", clase: "bg-emerald-100 text-emerald-700" },
  acreditado: { texto: "Pagado", clase: "bg-emerald-100 text-emerald-700" },
  rechazado: { texto: "Rechazado", clase: "bg-red-100 text-red-700" },
  revertido: { texto: "Devuelto", clase: "bg-amber-100 text-amber-700" },
  error: { texto: "Error al abrir", clase: "bg-red-100 text-red-700" },
};

const gs = (n: number) =>
  `Gs ${new Intl.NumberFormat("es-PY", { maximumFractionDigits: 0 }).format(n)}`;
const importe = (n: number, moneda: string) =>
  moneda === "PYG"
    ? gs(n)
    : `${moneda} ${new Intl.NumberFormat("es-PY", { maximumFractionDigits: 2 }).format(n)}`;
const fecha = (iso: string | null) =>
  iso
    ? new Date(iso).toLocaleString("es-PY", {
        timeZone: "America/Asuncion",
        day: "2-digit",
        month: "2-digit",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
      })
    : "—";
const diaAsuncion = (d: Date) =>
  d.toLocaleDateString("en-CA", { timeZone: "America/Asuncion" });

function whatsapp(tel: string): string | null {
  const d = tel.replace(/\D/g, "");
  if (d.length < 8) return null;
  return `https://wa.me/${d.startsWith("0") ? `595${d.slice(1)}` : d}`;
}

type Filtro = "todos" | "pagados" | "sin_pagar";

const campo =
  "mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-800 outline-none focus:border-[#4FAEB2] focus:ring-2 focus:ring-[#4FAEB2]/20";

export default function PedidosWeb({ recarga }: { recarga: number }) {
  const [pedidos, setPedidos] = useState<PedidoWeb[]>([]);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState<string | null>(null);
  const [filtro, setFiltro] = useState<Filtro>("todos");
  /** Pedido con el formulario de factura abierto, y lo que se va cargando. */
  const [facturando, setFacturando] = useState<string | null>(null);
  const [datosFac, setDatosFac] = useState({
    razon_social: "",
    documento: "",
    email: "",
  });
  const [facturaNueva, setFacturaNueva] = useState<{
    id: string;
    numero: string;
  } | null>(null);

  const cargar = useCallback(async () => {
    setCargando(true);
    setError(null);
    try {
      const r = await fetchWithSupabaseSession("/api/web/pedidos", {
        cache: "no-store",
      });
      const j = (await r.json()) as {
        success?: boolean;
        data?: { pedidos: PedidoWeb[] };
        error?: string;
      };
      if (!j.success || !j.data)
        throw new Error(j.error ?? "No se pudieron cargar los pedidos.");
      setPedidos(j.data.pedidos);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Error");
    } finally {
      setCargando(false);
    }
  }, []);

  useEffect(() => {
    void cargar();
  }, [cargar, recarga]);

  const consultar = async (p: PagoPedidoWeb) => {
    setOcupado(p.id);
    setError(null);
    setAviso(null);
    try {
      const r = await fetchWithSupabaseSession(`/api/web/pagos?id=${p.id}`, {
        cache: "no-store",
      });
      const j = (await r.json()) as {
        success?: boolean;
        data?: {
          consulta: {
            tipo: string;
            detalle?: string;
            cuerpo?: Record<string, unknown>;
          };
        };
        error?: string;
      };
      if (!j.success || !j.data)
        throw new Error(j.error ?? "No se pudo consultar.");
      const c = j.data.consulta;
      setAviso(
        c.tipo === "confirmado"
          ? `Bancard, operación ${p.shop_process_id}: ${String(c.cuerpo?.response_description ?? "confirmado")}.`
          : c.tipo === "sin_pago"
            ? `Bancard no tiene un cobro para la operación ${p.shop_process_id}.`
            : `Bancard no respondió bien: ${c.detalle ?? ""}`,
      );
      await cargar();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Error");
    } finally {
      setOcupado(null);
    }
  };

  const devolver = async (pedido: PedidoWeb, p: PagoPedidoWeb) => {
    if (
      !window.confirm(
        `¿Devolver ${gs(p.monto_gs)} del pedido ${pedido.numero} a la tarjeta de ${pedido.nombre ?? "el cliente"}?${
          pedido.factura
            ? `

La factura ${pedido.factura.numero_factura} NO se anula sola: anulala en Facturas.`
            : ""
        }

No se puede deshacer.`,
      )
    )
      return;
    setOcupado(p.id);
    setError(null);
    setAviso(null);
    try {
      const r = await fetchWithSupabaseSession("/api/web/pagos", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: p.id, accion: "devolver" }),
      });
      const j = (await r.json()) as {
        success?: boolean;
        data?: { detalle: string };
        error?: string;
      };
      if (!j.success) throw new Error(j.error ?? "No se pudo devolver.");
      setAviso(j.data?.detalle ?? "Devuelto.");
      await cargar();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Error");
    } finally {
      setOcupado(null);
    }
  };

  const abrirFactura = (pedido: PedidoWeb) => {
    setFacturando(pedido.id);
    setFacturaNueva(null);
    setError(null);
    setAviso(null);
    setDatosFac({
      razon_social: pedido.nombre ?? "",
      documento: pedido.documento ?? "",
      email: pedido.email ?? "",
    });
  };

  const facturar = async (pedido: PedidoWeb) => {
    setOcupado(pedido.id);
    setError(null);
    setAviso(null);
    try {
      const r = await fetchWithSupabaseSession(
        `/api/web/pedidos/${pedido.id}/facturar`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(datosFac),
        },
      );
      const j = (await r.json()) as {
        success?: boolean;
        data?: {
          numeroControl: string;
          factura: { id: string; numero_factura: string } | null;
          facturaWarning: string | null;
        };
        error?: string;
      };
      if (!j.success || !j.data)
        throw new Error(j.error ?? "No se pudo facturar.");
      setFacturando(null);
      // Primero se recarga (cargar() limpia el error) y después se muestra el resultado.
      await cargar();
      if (j.data.factura) {
        setFacturaNueva({
          id: j.data.factura.id,
          numero: j.data.factura.numero_factura,
        });
        setAviso(
          `Pedido ${pedido.numero} facturado: venta ${j.data.numeroControl} y factura ${j.data.factura.numero_factura}. Falta enviarla a SIFEN desde la factura.`,
        );
      } else {
        setError(
          `Se registró la venta ${j.data.numeroControl}, pero no la factura: ${j.data.facturaWarning ?? "sin detalle"}.`,
        );
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Error");
    } finally {
      setOcupado(null);
    }
  };

  const visibles = useMemo(
    () =>
      pedidos.filter((p) =>
        filtro === "todos"
          ? true
          : filtro === "pagados"
            ? Boolean(p.pagado_at)
            : !p.pagado_at,
      ),
    [pedidos, filtro],
  );
  const pagados = pedidos.filter((p) => p.pagado_at).length;
  const hoy = diaAsuncion(new Date());

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-slate-500">
          {pedidos.length} pedidos de la tienda · {pagados} pagados con tarjeta.
          Un pedido pagado sigue pendiente hasta que lo armen y lo despachen.
        </p>
        <div className="flex gap-1 rounded-lg border border-slate-200 bg-white p-0.5 text-xs">
          {(
            [
              ["todos", "Todos"],
              ["pagados", "Pagados"],
              ["sin_pagar", "Sin pagar"],
            ] as [Filtro, string][]
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setFiltro(id)}
              className={`rounded-md px-3 py-1.5 font-medium transition-colors ${
                filtro === id
                  ? "bg-slate-800 text-white"
                  : "text-slate-600 hover:bg-slate-100"
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {error && (
        <div className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}
      {aviso && !error && (
        <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-700">
          <Check className="h-4 w-4 shrink-0" />
          <span className="flex-1">{aviso}</span>
          {facturaNueva && (
            <Link
              href={`/facturas/${facturaNueva.id}`}
              className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700"
            >
              <FileText className="h-3.5 w-3.5" />
              Abrir factura
            </Link>
          )}
        </div>
      )}

      {cargando && !pedidos.length ? (
        <div className="py-20 text-center text-sm text-slate-500">
          Cargando…
        </div>
      ) : visibles.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-300 px-4 py-10 text-center text-sm text-slate-500">
          {pedidos.length
            ? "No hay pedidos con ese filtro."
            : "Todavía no entró ningún pedido desde el sitio."}
        </div>
      ) : (
        visibles.map((pedido) => {
          const wa = pedido.telefono ? whatsapp(pedido.telefono) : null;
          return (
            <section
              key={pedido.id}
              className="rounded-2xl border border-slate-200 bg-white p-5"
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-semibold text-slate-900">
                      Pedido {pedido.numero}
                    </span>
                    {pedido.pagado_at ? (
                      <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] font-semibold text-emerald-700">
                        Pagado con tarjeta
                      </span>
                    ) : (
                      <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-600">
                        Sin pagar
                      </span>
                    )}
                    <span className="rounded-full border border-slate-200 px-2 py-0.5 text-[11px] text-slate-500">
                      {pedido.estado}
                    </span>
                    {pedido.venta_id && (
                      <Link
                        href={`/ventas?venta=${pedido.venta_id}`}
                        className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-200"
                      >
                        Venta {pedido.venta_numero ?? ""}
                      </Link>
                    )}
                    {pedido.venta_id && !pedido.factura && (
                      <span className="rounded-full bg-red-100 px-2 py-0.5 text-[11px] font-semibold text-red-700">
                        Sin factura: tocá Facturar
                      </span>
                    )}
                    {pedido.factura && (
                      <Link
                        href={`/facturas/${pedido.factura.id}`}
                        className="inline-flex items-center gap-1 rounded-full bg-sky-100 px-2 py-0.5 text-[11px] font-semibold text-sky-700 hover:bg-sky-200"
                      >
                        <FileText className="h-3 w-3" />
                        Factura {pedido.factura.numero_factura}
                      </Link>
                    )}
                  </div>
                  <div className="mt-1 text-xs text-slate-500">
                    {fecha(pedido.created_at)}
                  </div>
                </div>
                <div className="flex items-center gap-3 text-right">
                  <div className="text-lg font-semibold text-slate-900">
                    {importe(pedido.total, pedido.moneda)}
                  </div>
                  {!pedido.factura &&
                    pedido.estado !== "cancelado" &&
                    pedido.items.length > 0 &&
                    facturando !== pedido.id && (
                      <button
                        type="button"
                        disabled={ocupado !== null}
                        onClick={() => abrirFactura(pedido)}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-[#4FAEB2] px-3 py-1.5 text-sm font-semibold text-white hover:bg-[#3f9ea2] disabled:opacity-50"
                      >
                        <FileText className="h-4 w-4" />
                        Facturar
                      </button>
                    )}
                </div>
              </div>

              {facturando === pedido.id && (
                <div className="mt-4 rounded-xl border border-[#4FAEB2]/40 bg-[#4FAEB2]/5 p-4">
                  <div className="text-sm font-semibold text-slate-800">
                    Datos para la factura
                  </div>
                  <p className="mt-0.5 text-xs text-slate-500">
                    Se registra la venta (descuenta stock
                    {pedido.pagado_at
                      ? " y entra en la caja abierta como tarjeta"
                      : ""}
                    ) y se arma la factura. Después se envía a SIFEN desde la
                    factura.
                  </p>
                  <div className="mt-3 grid gap-3 sm:grid-cols-3">
                    <label className="text-xs font-medium text-slate-600">
                      Nombre o razón social
                      <input
                        className={campo}
                        value={datosFac.razon_social}
                        onChange={(e) =>
                          setDatosFac((d) => ({
                            ...d,
                            razon_social: e.target.value,
                          }))
                        }
                      />
                    </label>
                    <label className="text-xs font-medium text-slate-600">
                      RUC o cédula
                      <input
                        className={campo}
                        placeholder="80012345-6 o 4567890"
                        value={datosFac.documento}
                        onChange={(e) =>
                          setDatosFac((d) => ({
                            ...d,
                            documento: e.target.value,
                          }))
                        }
                      />
                    </label>
                    <label className="text-xs font-medium text-slate-600">
                      Email (opcional)
                      <input
                        className={campo}
                        type="email"
                        value={datosFac.email}
                        onChange={(e) =>
                          setDatosFac((d) => ({ ...d, email: e.target.value }))
                        }
                      />
                    </label>
                  </div>
                  <div className="mt-3 flex flex-wrap items-center justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setFacturando(null)}
                      className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm font-medium text-slate-700 hover:border-slate-400"
                    >
                      Cancelar
                    </button>
                    <button
                      type="button"
                      disabled={
                        ocupado !== null ||
                        datosFac.razon_social.trim().length < 3 ||
                        !datosFac.documento.trim()
                      }
                      onClick={() => void facturar(pedido)}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-[#4FAEB2] px-3 py-1.5 text-sm font-semibold text-white hover:bg-[#3f9ea2] disabled:opacity-50"
                    >
                      <FileText className="h-4 w-4" />
                      {ocupado === pedido.id
                        ? "Facturando…"
                        : "Crear venta y factura"}
                    </button>
                  </div>
                </div>
              )}

              <div className="mt-4 grid gap-4 md:grid-cols-2">
                <div className="text-sm">
                  <div className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-slate-500">
                    Cliente
                  </div>
                  <div className="font-medium text-slate-800">
                    {pedido.nombre ?? "—"}
                  </div>
                  {pedido.telefono && (
                    <div className="mt-0.5 flex items-center gap-2 text-slate-600">
                      {pedido.telefono}
                      {wa && (
                        <a
                          href={wa}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 text-xs text-[#4FAEB2] hover:underline"
                        >
                          <MessageCircle className="h-3.5 w-3.5" />
                          WhatsApp
                        </a>
                      )}
                    </div>
                  )}
                  {pedido.email && (
                    <div className="mt-0.5 text-slate-600">{pedido.email}</div>
                  )}
                  {(pedido.documento || pedido.pais) && (
                    <div className="mt-0.5 text-slate-500">
                      {[pedido.documento, pedido.pais]
                        .filter(Boolean)
                        .join(" · ")}
                    </div>
                  )}
                  {pedido.comentario && (
                    <div className="mt-2 rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-600">
                      {pedido.comentario}
                    </div>
                  )}
                </div>

                <div className="text-sm">
                  <div className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-slate-500">
                    Productos
                  </div>
                  {pedido.items.length === 0 ? (
                    <div className="text-slate-400">Sin líneas.</div>
                  ) : (
                    <ul className="divide-y divide-slate-100">
                      {pedido.items.map((i, n) => (
                        <li
                          key={n}
                          className="flex justify-between gap-3 py-1.5"
                        >
                          <span className="min-w-0 text-slate-700">
                            {i.cantidad} × {i.descripcion ?? i.sku}
                            {i.talle && (
                              <span className="text-slate-500">
                                {" "}
                                · talle {i.talle}
                              </span>
                            )}
                          </span>
                          <span className="shrink-0 text-slate-600">
                            {importe(i.subtotal, pedido.moneda)}
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </div>

              {pedido.pagos.length > 0 && (
                <div className="mt-4 border-t border-slate-100 pt-3">
                  <div className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-slate-500">
                    <CreditCard className="h-3.5 w-3.5" />
                    Cobros con tarjeta (Bancard)
                  </div>
                  <ul className="space-y-2">
                    {pedido.pagos.map((p) => {
                      const e = ESTADO_PAGO[p.estado] ?? {
                        texto: p.estado,
                        clase: "bg-slate-100 text-slate-600",
                      };
                      const cobrado = COBRADOS.includes(p.estado);
                      const delDia =
                        diaAsuncion(
                          new Date(p.confirmado_at ?? p.created_at),
                        ) === hoy;
                      return (
                        <li
                          key={p.id}
                          className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-slate-50 px-3 py-2 text-xs"
                        >
                          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-slate-600">
                            <span
                              className={`rounded-full px-2 py-0.5 font-semibold ${e.clase}`}
                            >
                              {e.texto}
                            </span>
                            <span className="font-medium text-slate-800">
                              {gs(p.monto_gs)}
                            </span>
                            <span>Operación {p.shop_process_id}</span>
                            {p.authorization_number && (
                              <span>Aut. {p.authorization_number}</span>
                            )}
                            {p.ticket_number && (
                              <span>Ticket {p.ticket_number}</span>
                            )}
                            <span>
                              {fecha(p.confirmado_at ?? p.created_at)}
                            </span>
                            {p.entorno !== "produccion" && (
                              <span className="rounded bg-violet-100 px-1.5 py-0.5 text-violet-700">
                                prueba
                              </span>
                            )}
                            {p.estado === "rechazado" &&
                              p.response_description && (
                                <span className="text-red-600">
                                  {p.response_description}
                                </span>
                              )}
                          </div>
                          {/* Los cobros de prueba (staging) no existen en Bancard de producción: consultarlos da error. */}
                          {p.entorno === "produccion" &&
                            p.estado !== "error" && (
                              <div className="flex gap-1.5">
                                <button
                                  type="button"
                                  disabled={ocupado !== null}
                                  onClick={() => void consultar(p)}
                                  className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2 py-1 font-medium text-slate-700 hover:border-slate-400 disabled:opacity-50"
                                >
                                  <Search className="h-3.5 w-3.5" />
                                  Consultar
                                </button>
                                {cobrado && (
                                  <button
                                    type="button"
                                    disabled={ocupado !== null || !delDia}
                                    title={
                                      delDia
                                        ? "Devolver el cobro a la tarjeta"
                                        : "Bancard sólo devuelve el mismo día. Pedí la anulación en el portal de comercios."
                                    }
                                    onClick={() => void devolver(pedido, p)}
                                    className="inline-flex items-center gap-1 rounded-md border border-red-200 bg-white px-2 py-1 font-medium text-red-700 hover:border-red-300 disabled:opacity-50"
                                  >
                                    <RotateCcw className="h-3.5 w-3.5" />
                                    Devolver
                                  </button>
                                )}
                              </div>
                            )}
                        </li>
                      );
                    })}
                  </ul>
                </div>
              )}
            </section>
          );
        })
      )}
    </div>
  );
}
