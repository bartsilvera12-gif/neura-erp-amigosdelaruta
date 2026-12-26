"use client";

import { useCallback, useEffect, useState } from "react";
import { fetchWithSupabaseSession } from "@/lib/api/fetch-with-supabase-session";

/**
 * Reporte de ventas.
 *
 * Reemplaza al cartel de "Reporte en preparación" que venía del sistema base.
 * Los números los calcula la API en SQL; acá solo se eligen las fechas y se
 * muestran.
 */

type Datos = {
  periodo: { desde: string; hasta: string };
  totales: { ventas: number; subtotal: number; iva: number; total: number; ticket_promedio: number };
  por_mes: { mes: string; ventas: number; total: number }[];
  por_producto: { nombre: string; sku: string; cantidad: number; total: number }[];
  por_metodo: { metodo: string; ventas: number; total: number }[];
  por_cliente: { cliente: string; ventas: number; total: number }[];
};

const gs = (v: number) => `Gs. ${Math.round(v).toLocaleString("es-PY")}`;

const MESES = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
const mesCorto = (m: string) => {
  const [a, mm] = m.split("-");
  return `${MESES[Number(mm) - 1] ?? mm} ${a.slice(2)}`;
};

const input =
  "rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-800 outline-none focus:border-[#4FAEB2] focus:ring-2 focus:ring-[#4FAEB2]/20";

function Kpi({ label, valor, sub }: { label: string; valor: string; sub?: string }) {
  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-4">
      <div className="text-xs font-semibold uppercase tracking-wide text-slate-500">{label}</div>
      <div className="mt-1 text-xl font-bold tabular-nums text-slate-900">{valor}</div>
      {sub && <div className="mt-0.5 text-xs text-slate-400">{sub}</div>}
    </div>
  );
}

function Tabla({
  titulo, vacio, cabeceras, filas,
}: {
  titulo: string;
  vacio: string;
  cabeceras: string[];
  filas: (string | number)[][];
}) {
  return (
    <section className="rounded-2xl border border-slate-200 bg-white">
      <h2 className="border-b border-slate-100 px-4 py-3 text-sm font-semibold text-slate-900">{titulo}</h2>
      {filas.length === 0 ? (
        <p className="px-4 py-8 text-center text-sm text-slate-400">{vacio}</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-slate-100 text-left text-xs uppercase tracking-wide text-slate-500">
                {cabeceras.map((c, i) => (
                  <th key={c} className={`px-4 py-2 font-medium ${i > 0 ? "text-right" : ""}`}>{c}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {filas.map((f, i) => (
                <tr key={i} className="border-b border-slate-50 last:border-0">
                  {f.map((celda, j) => (
                    <td
                      key={j}
                      className={`px-4 py-2.5 ${j > 0 ? "text-right tabular-nums text-slate-700" : "text-slate-800"}`}
                    >
                      {celda}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

export default function ReporteVentasClient() {
  const [datos, setDatos] = useState<Datos | null>(null);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [desde, setDesde] = useState("");
  const [hasta, setHasta] = useState("");

  const cargar = useCallback(async (d?: string, h?: string) => {
    setCargando(true);
    setError(null);
    try {
      const q = new URLSearchParams();
      if (d) q.set("desde", d);
      if (h) q.set("hasta", h);
      const r = await fetchWithSupabaseSession(`/api/reportes/ventas?${q}`, { cache: "no-store" });
      const j = (await r.json()) as { success?: boolean; data?: Datos; error?: string };
      if (!j.success || !j.data) throw new Error(j.error ?? "No se pudo cargar el reporte.");
      setDatos(j.data);
      setDesde(j.data.periodo.desde);
      setHasta(j.data.periodo.hasta);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Error");
    } finally {
      setCargando(false);
    }
  }, []);

  useEffect(() => {
    void cargar();
  }, [cargar]);

  const maxMes = Math.max(1, ...(datos?.por_mes ?? []).map((m) => m.total));

  return (
    <div className="w-full min-w-0 max-w-full space-y-6">
      <div>
        <div className="flex items-center gap-2">
          <span aria-hidden className="inline-block h-2 w-2 rounded-full bg-[#4FAEB2]" />
          <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-[#4FAEB2]">
            Reportes · Comercial
          </p>
        </div>
        <h1 className="mt-1 text-2xl font-semibold tracking-tight text-slate-900">Ventas</h1>
        <p className="mt-1 text-sm text-slate-500">
          Lo vendido por período, mes, producto, cliente y forma de cobro. Las ventas anuladas no
          cuentan.
        </p>
      </div>

      <div className="flex flex-wrap items-end gap-3 rounded-2xl border border-slate-200 bg-white p-4">
        <div>
          <div className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-slate-500">Desde</div>
          <input type="date" className={input} value={desde} onChange={(e) => setDesde(e.target.value)} />
        </div>
        <div>
          <div className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-slate-500">Hasta</div>
          <input type="date" className={input} value={hasta} onChange={(e) => setHasta(e.target.value)} />
        </div>
        <button
          type="button"
          onClick={() => void cargar(desde, hasta)}
          className="rounded-xl bg-slate-900 px-4 py-2 text-sm font-semibold text-white hover:opacity-90"
        >
          Ver
        </button>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
          {error}
        </div>
      )}

      {cargando ? (
        <p className="py-16 text-center text-sm text-slate-500">Cargando…</p>
      ) : datos ? (
        <>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <Kpi label="Vendido" valor={gs(datos.totales.total)} sub="IVA incluido" />
            <Kpi label="Ventas" valor={String(datos.totales.ventas)} sub="comprobantes" />
            <Kpi label="Ticket promedio" valor={gs(datos.totales.ticket_promedio)} />
            <Kpi label="IVA" valor={gs(datos.totales.iva)} sub={`sin IVA ${gs(datos.totales.subtotal)}`} />
          </div>

          <section className="rounded-2xl border border-slate-200 bg-white p-4">
            <h2 className="text-sm font-semibold text-slate-900">Por mes</h2>
            {datos.por_mes.length === 0 ? (
              <p className="py-8 text-center text-sm text-slate-400">Sin ventas en el período.</p>
            ) : (
              <ul className="mt-3 space-y-2">
                {datos.por_mes.map((m) => (
                  <li key={m.mes} className="flex items-center gap-3 text-sm">
                    <span className="w-16 shrink-0 text-xs text-slate-500">{mesCorto(m.mes)}</span>
                    <span className="h-2.5 flex-1 overflow-hidden rounded-full bg-slate-100">
                      <span
                        className="block h-full rounded-full bg-[#4FAEB2]"
                        style={{ width: `${Math.max(2, (m.total / maxMes) * 100)}%` }}
                      />
                    </span>
                    <span className="w-36 shrink-0 text-right tabular-nums text-slate-700">
                      {gs(m.total)}
                    </span>
                    <span className="w-16 shrink-0 text-right text-xs text-slate-400">
                      {m.ventas} vta{m.ventas === 1 ? "" : "s"}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <div className="grid gap-4 lg:grid-cols-2">
            <Tabla
              titulo="Productos más vendidos"
              vacio="Sin ventas en el período."
              cabeceras={["Producto", "Cantidad", "Total"]}
              filas={datos.por_producto.map((p) => [
                p.sku ? `${p.nombre} · ${p.sku}` : p.nombre,
                p.cantidad.toLocaleString("es-PY"),
                gs(p.total),
              ])}
            />
            <Tabla
              titulo="Mejores clientes"
              vacio="Sin ventas en el período."
              cabeceras={["Cliente", "Ventas", "Total"]}
              filas={datos.por_cliente.map((c) => [c.cliente, c.ventas, gs(c.total)])}
            />
          </div>

          <Tabla
            titulo="Forma de cobro"
            vacio="Sin ventas en el período."
            cabeceras={["Método", "Ventas", "Total"]}
            filas={datos.por_metodo.map((m) => [m.metodo, m.ventas, gs(m.total)])}
          />
        </>
      ) : null}
    </div>
  );
}
