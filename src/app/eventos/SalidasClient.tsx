"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertCircle,
  Check,
  ChevronDown,
  ChevronRight,
  Plus,
  RefreshCw,
  Trash2,
} from "lucide-react";
import { useConfirmar } from "@/components/ui/ConfirmarDialogo";
import { fetchWithSupabaseSession } from "@/lib/api/fetch-with-supabase-session";
import CampoImagen from "@/components/web/CampoImagen";

/**
 * Eventos — UNA pantalla.
 *
 * Antes el módulo eran cuatro pestañas, una por tabla (Viajes, Salidas,
 * Paquetes, Reservas), más Operación como módulo aparte del menú. Poner una
 * fecha a la venta eran cinco pasos en cinco pantallas: crear el viaje, crear
 * la salida, cambiarle el estado, crearle un paquete y después ir a Operación a
 * cargar costos. Era la base de datos dibujada en la pantalla, no un flujo de
 * trabajo.
 *
 * Acá hay una sola lista: las SALIDAS, que es lo único que la gente compra. Se
 * abre una y adentro está todo lo suyo —precios, inscriptos, preparación y
 * costos— sin cambiar de pantalla. El alta crea el viaje, la fecha y el primer
 * precio de una sola vez.
 *
 * No cambia nada en la base: son las mismas tablas, los mismos campos y las
 * mismas rutas de API (`/api/eventos` y `/api/operacion`). Cambia qué ve el que
 * trabaja.
 */

type Fila = Record<string, unknown>;

type Datos = {
  eventos: Fila[];
  salidas: Fila[];
  reservas: Fila[];
  participantes: Fila[];
  paquetes: Fila[];
};
const VACIO: Datos = { eventos: [], salidas: [], reservas: [], participantes: [], paquetes: [] };

type ResumenSalida = {
  id: string;
  reservas: number;
  participantes: number;
  ingresos: number;
  moneda: string;
  costo_estimado: number;
  costo_real: number;
  costo_vigente: number;
  margen: number;
  margen_pct: number | null;
  tareas_total: number;
  tareas_hechas: number;
};
type Operacion = { salidas: ResumenSalida[]; tareas: Fila[]; costos: Fila[] };
const OP_VACIA: Operacion = { salidas: [], tareas: [], costos: [] };

/* Tienen que coincidir con los CHECK de la base (`salidas_estado_chk`,
   `reservas_estado_chk`). Se repiten acá porque `eventos-data.ts` es
   server-only y esta pantalla corre en el navegador. */
const SALIDA_ESTADOS = [
  { value: "borrador", label: "Borrador" },
  { value: "abierta", label: "Abierta" },
  { value: "confirmada", label: "Confirmada" },
  { value: "lista_espera", label: "Lista de espera" },
  { value: "cerrada", label: "Cerrada" },
  { value: "finalizada", label: "Finalizada" },
] as const;

const RESERVA_ESTADOS = [
  { value: "cotizacion", label: "Cotización" },
  { value: "reservada", label: "Reservada" },
  { value: "pago_parcial", label: "Pago parcial" },
  { value: "confirmada", label: "Confirmada" },
  { value: "participo", label: "Participó" },
  { value: "cancelada", label: "Cancelada" },
] as const;

/* Mismos catálogos que usaba Operación. */
const TAREA_CATEGORIAS = ["hotel", "motos", "seguros", "guia", "kit", "transporte", "publicidad", "personal", "otro"];
const COSTO_CATEGORIAS = ["hotel", "motos", "seguros", "operador", "transporte", "kit", "publicidad", "personal", "otro"];
const TAREA_ESTADOS = [
  { value: "pendiente", label: "Pendiente" },
  { value: "en_proceso", label: "En proceso" },
  { value: "hecha", label: "Hecha" },
  { value: "bloqueada", label: "Bloqueada" },
];

const input =
  "w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-800 outline-none transition-colors focus:border-[#4FAEB2] focus:ring-2 focus:ring-[#4FAEB2]/20";
const lbl = "mb-1.5 text-xs font-semibold uppercase tracking-wide text-slate-500";
const chip = "rounded-full px-2.5 py-0.5 text-xs font-semibold";

/** Lee un jsonb {es,pt,en} que puede venir null, string suelto u objeto. */
function textoEs(v: unknown): string {
  if (v == null) return "";
  if (typeof v === "string") return v;
  if (typeof v === "object") {
    const o = v as Record<string, unknown>;
    for (const k of ["es", "pt", "en"]) {
      const x = o[k];
      if (typeof x === "string" && x.trim()) return x;
    }
  }
  return "";
}

/** La base exige `^[a-z0-9]+(-[a-z0-9]+)*$` para el slug del viaje. */
function aSlug(v: string): string {
  return v
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

function fecha(v: unknown): string {
  const s = String(v ?? "");
  if (!/^\d{4}-\d{2}-\d{2}/.test(s)) return "—";
  const [a, m, d] = s.slice(0, 10).split("-");
  return `${d}/${m}/${a}`;
}

function plata(n: number, moneda: string): string {
  return `${moneda} ${Math.round(n).toLocaleString("es-PY")}`;
}

export default function SalidasClient() {
  /* Confirmación propia del ERP en lugar del cuadro del navegador. */
  const { confirmar, dialogo } = useConfirmar();
  const [data, setData] = useState<Datos>(VACIO);
  const [op, setOp] = useState<Operacion>(OP_VACIA);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [ok, setOk] = useState<string | null>(null);
  const [guardando, setGuardando] = useState<string | null>(null);
  const [abierta, setAbierta] = useState<string | null>(null);
  const [solapa, setSolapa] = useState<"viaje" | "precios" | "inscriptos" | "preparacion" | "costos">("precios");
  const [nuevaAbierta, setNuevaAbierta] = useState(false);
  const [draft, setDraft] = useState<Record<string, Fila>>({});

  const setCampo = (clave: string, campo: string, valor: unknown) =>
    setDraft((d) => ({ ...d, [clave]: { ...(d[clave] ?? {}), [campo]: valor } }));
  const val = (clave: string, campo: string, porDefecto: unknown = "") =>
    draft[clave]?.[campo] !== undefined ? draft[clave][campo] : porDefecto;
  const limpiar = (clave: string) =>
    setDraft((d) => {
      const { [clave]: _ya, ...resto } = d;
      return resto;
    });

  const cargar = useCallback(async () => {
    setCargando(true);
    setError(null);
    try {
      const [rE, rO] = await Promise.all([
        fetchWithSupabaseSession("/api/eventos", { cache: "no-store" }),
        fetchWithSupabaseSession("/api/operacion", { cache: "no-store" }),
      ]);
      const jE = (await rE.json()) as { success?: boolean; data?: Datos; error?: string };
      if (!jE.success || !jE.data) throw new Error(jE.error ?? "No se pudieron cargar los viajes.");
      setData(jE.data);
      /* Operación puede no estar habilitada para este usuario: la pantalla
         funciona igual, sin los números de costo ni el checklist. */
      if (rO.ok) {
        const jO = (await rO.json()) as { success?: boolean; data?: Operacion };
        if (jO?.success && jO.data) setOp(jO.data);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Error");
    } finally {
      setCargando(false);
    }
  }, []);

  useEffect(() => {
    void cargar();
  }, [cargar]);

  /** POST a /api/eventos. Devuelve true si salió bien. */
  const guardarEv = useCallback(
    async (tipo: "evento" | "salida" | "paquete" | "reserva", id: string | null, valores: Fila, clave: string) => {
      setGuardando(clave);
      setError(null);
      setOk(null);
      try {
        const r = await fetchWithSupabaseSession("/api/eventos", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ tipo, id, valores }),
        });
        const j = (await r.json()) as { success?: boolean; error?: string; data?: Fila };
        if (!j.success) throw new Error(j.error ?? "No se pudo guardar.");
        setOk("Guardado.");
        await cargar();
        return j.data ?? {};
      } catch (e) {
        setError(e instanceof Error ? e.message : "Error");
        return null;
      } finally {
        setGuardando(null);
      }
    },
    [cargar]
  );

  const borrarEv = useCallback(
    async (tipo: "evento" | "salida" | "paquete" | "reserva", id: string, etiqueta: string) => {
      if (!(await confirmar(`¿Borrar ${etiqueta}?`, { detalle: "No se puede deshacer.", confirmarTexto: "Borrar", peligro: true }))) return;
      setError(null);
      try {
        const r = await fetchWithSupabaseSession(
          `/api/eventos?tipo=${tipo}&id=${encodeURIComponent(id)}`,
          { method: "DELETE" }
        );
        const j = (await r.json()) as { success?: boolean; error?: string };
        if (!j.success) throw new Error(j.error ?? "No se pudo borrar.");
        setOk("Borrado.");
        await cargar();
      } catch (e) {
        setError(e instanceof Error ? e.message : "Error");
      }
    },
    [cargar, confirmar]
  );

  const guardarOp = useCallback(
    async (cuerpo: Fila, clave: string) => {
      setGuardando(clave);
      setError(null);
      try {
        const r = await fetchWithSupabaseSession("/api/operacion", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(cuerpo),
        });
        const j = (await r.json()) as { success?: boolean; error?: string };
        if (!j.success) throw new Error(j.error ?? "No se pudo guardar.");
        await cargar();
        return true;
      } catch (e) {
        setError(e instanceof Error ? e.message : "Error");
        return false;
      } finally {
        setGuardando(null);
      }
    },
    [cargar]
  );

  const borrarOp = useCallback(
    async (tipo: "tarea" | "costo", id: string, etiqueta: string) => {
      if (!(await confirmar(`¿Borrar ${etiqueta}?`, { confirmarTexto: "Borrar", peligro: true }))) return;
      try {
        await fetchWithSupabaseSession(`/api/operacion?tipo=${tipo}&id=${encodeURIComponent(id)}`, {
          method: "DELETE",
        });
        await cargar();
      } catch {
        setError("No se pudo borrar.");
      }
    },
    [cargar, confirmar]
  );

  const eventoDe = useCallback(
    (id: unknown) => data.eventos.find((e) => String(e.id) === String(id)) ?? null,
    [data.eventos]
  );
  const resumenDe = useCallback(
    (id: string) => op.salidas.find((s) => s.id === id) ?? null,
    [op.salidas]
  );

  /**
   * Qué número de fecha es cada salida dentro de su viaje ("2 de 4").
   *
   * No hay viajes de "una sola fecha" y viajes de "varias": la diferencia es
   * cuántas salidas tiene. Como la lista es plana y ordenada por fecha, un
   * viaje con cuatro fechas son cuatro filas con el mismo nombre; esto avisa
   * que hay más.
   */
  const ordinalDe = useMemo(() => {
    const porEvento = new Map<string, string[]>();
    for (const s of [...data.salidas].sort((a, b) =>
      String(a.fecha_inicio ?? "").localeCompare(String(b.fecha_inicio ?? ""))
    )) {
      const ev = String(s.evento_id ?? "");
      const lista = porEvento.get(ev) ?? [];
      lista.push(String(s.id));
      porEvento.set(ev, lista);
    }
    const m = new Map<string, { i: number; total: number }>();
    for (const ids of porEvento.values()) {
      ids.forEach((id, i) => m.set(id, { i: i + 1, total: ids.length }));
    }
    return m;
  }, [data.salidas]);

  const salidasOrdenadas = useMemo(
    () =>
      [...data.salidas].sort((a, b) =>
        String(b.fecha_inicio ?? "").localeCompare(String(a.fecha_inicio ?? ""))
      ),
    [data.salidas]
  );

  /**
   * Alta en un paso: el viaje, la fecha y el primer precio.
   *
   * El viaje se elige de los que ya existen o se escribe nuevo; el slug sale
   * del nombre. Si se carga un precio se crea el primer paquete, que es lo que
   * el sitio necesita para poder vender la fecha.
   */
  async function crearSalida() {
    const d = draft["nueva"] ?? {};
    const nombreNuevo = String(d.viaje_nombre ?? "").trim();
    let eventoId = String(d.evento_id ?? "").trim();
    const desde = String(d.fecha_inicio ?? "").trim();

    if (!eventoId && !nombreNuevo) {
      setError("Elegí un viaje o escribí el nombre de uno nuevo.");
      return;
    }
    if (!desde) {
      setError("La salida necesita una fecha de inicio.");
      return;
    }

    if (!eventoId) {
      const slug = aSlug(nombreNuevo);
      if (!slug) {
        setError("El nombre del viaje no sirve para armar una dirección web. Probá con letras y números.");
        return;
      }
      const ev = await guardarEv(
        "evento",
        null,
        {
          slug,
          nombre: { es: nombreNuevo },
          estado: "publicado",
          moneda_base: String(d.moneda ?? "USD"),
          portada_url: String(d.portada_url ?? "") || null,
        },
        "nueva"
      );
      const creado = (ev as { evento?: Fila } | null)?.evento;
      eventoId = String(creado?.id ?? "");
      if (!eventoId) return;
    }

    const sal = await guardarEv(
      "salida",
      null,
      {
        evento_id: eventoId,
        fecha_inicio: desde,
        fecha_fin: String(d.fecha_fin ?? "") || null,
        cupo_total: d.cupo_total ? Number(d.cupo_total) : null,
        /* Si tiene fecha y precio, está a la venta: el estado deja de ser un
           paso aparte que había que acordarse de cambiar. */
        estado: d.precio ? "abierta" : "borrador",
      },
      "nueva"
    );
    const salida = (sal as { salida?: Fila } | null)?.salida;
    const salidaId = String(salida?.id ?? "");
    if (!salidaId) return;

    if (d.precio) {
      await guardarEv(
        "paquete",
        null,
        {
          evento_id: eventoId,
          salida_id: salidaId,
          nombre: { es: String(d.paquete_nombre ?? "").trim() || "General" },
          personas: 1,
          motos: 1,
          precio: Number(d.precio) || 0,
          moneda: String(d.moneda ?? "USD"),
          activo: true,
        },
        "nueva"
      );
    }

    limpiar("nueva");
    setNuevaAbierta(false);
    setAbierta(salidaId);
    setOk("Salida creada.");
  }

  return (
    <>
      {dialogo}
      <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <div className="text-xs font-semibold uppercase tracking-[0.18em] text-[#4FAEB2]">Viajes</div>
          <h1 className="mt-1 text-2xl font-bold text-slate-900">Salidas</h1>
          <p className="mt-1 text-sm text-slate-500">
            Cada fecha con su precio, sus inscriptos, su preparación y lo que cuesta.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => void cargar()}
            className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-medium text-slate-600 hover:bg-slate-50"
          >
            <RefreshCw className="h-4 w-4" />
            Actualizar
          </button>
          <button
            type="button"
            onClick={() => setNuevaAbierta((v) => !v)}
            className="inline-flex items-center gap-2 rounded-xl bg-slate-900 px-4 py-2 text-sm font-semibold text-white hover:opacity-90"
          >
            <Plus className="h-4 w-4" />
            Nueva salida
          </button>
        </div>
      </div>

      {error && (
        <div className="mt-4 flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}
      {ok && (
        <div className="mt-4 flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-700">
          <Check className="h-4 w-4 shrink-0" />
          <span>{ok}</span>
        </div>
      )}

      {nuevaAbierta && (
        <section className="mt-5 rounded-2xl border border-dashed border-slate-300 bg-slate-50/60 p-5">
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <div className={lbl}>Viaje</div>
              <select
                className={input}
                value={String(val("nueva", "evento_id"))}
                onChange={(e) => setCampo("nueva", "evento_id", e.target.value)}
              >
                <option value="">➕ Viaje nuevo…</option>
                {data.eventos.map((e) => (
                  <option key={String(e.id)} value={String(e.id)}>
                    {textoEs(e.nombre) || String(e.slug ?? "sin nombre")}
                  </option>
                ))}
              </select>
            </div>
            {!String(val("nueva", "evento_id")) && (
              <div>
                <div className={lbl}>Nombre del viaje nuevo</div>
                <input
                  className={input}
                  placeholder="Route 66"
                  value={String(val("nueva", "viaje_nombre"))}
                  onChange={(e) => setCampo("nueva", "viaje_nombre", e.target.value)}
                />
              </div>
            )}
          </div>

          {/*
            Foto del viaje, acá mismo en el alta.
            Estaba solo en la solapa "Viaje", o sea que había que crear la
            salida y recién después entrar a cargarle la foto. Un viaje nuevo
            sin foto se publica vacío en el sitio. Solo aparece cuando el viaje
            es nuevo: si se elige uno que ya existe, su foto ya está cargada y
            se cambia desde la solapa Viaje.
          */}
          {!String(val("nueva", "evento_id")) && (
            <div className="mt-3">
              <CampoImagen
                label="Foto del viaje"
                coleccion="evento"
                idFila={null}
                valor={String(val("nueva", "portada_url") ?? "")}
                onChange={(url) => setCampo("nueva", "portada_url", url)}
              />
            </div>
          )}

          <div className="mt-3 grid gap-3 sm:grid-cols-4">
            <div>
              <div className={lbl}>Desde *</div>
              <input
                type="date"
                className={input}
                value={String(val("nueva", "fecha_inicio"))}
                onChange={(e) => setCampo("nueva", "fecha_inicio", e.target.value)}
              />
            </div>
            <div>
              <div className={lbl}>Hasta</div>
              <input
                type="date"
                className={input}
                value={String(val("nueva", "fecha_fin"))}
                onChange={(e) => setCampo("nueva", "fecha_fin", e.target.value)}
              />
            </div>
            <div>
              <div className={lbl}>Cupo</div>
              <input
                type="number"
                min={0}
                className={input}
                value={String(val("nueva", "cupo_total"))}
                onChange={(e) => setCampo("nueva", "cupo_total", e.target.value)}
              />
            </div>
            <div>
              <div className={lbl}>Precio</div>
              <div className="flex gap-2">
                <input
                  type="number"
                  min={0}
                  className={input}
                  placeholder="7900"
                  value={String(val("nueva", "precio"))}
                  onChange={(e) => setCampo("nueva", "precio", e.target.value)}
                />
                <select
                  className={`${input} w-24`}
                  value={String(val("nueva", "moneda", "USD"))}
                  onChange={(e) => setCampo("nueva", "moneda", e.target.value)}
                >
                  <option value="USD">USD</option>
                  <option value="PYG">PYG</option>
                  <option value="BRL">BRL</option>
                </select>
              </div>
            </div>
          </div>

          <p className="mt-3 text-xs text-slate-500">
            Con fecha y precio la salida queda <b>abierta</b> y el sitio ya la ofrece. Sin precio
            queda en borrador y no se publica.
          </p>

          <button
            type="button"
            disabled={guardando === "nueva"}
            onClick={() => void crearSalida()}
            className="mt-4 inline-flex items-center gap-2 rounded-xl bg-slate-900 px-4 py-2 text-sm font-semibold text-white hover:opacity-90 disabled:opacity-50"
          >
            <Plus className="h-4 w-4" />
            {guardando === "nueva" ? "Creando…" : "Crear salida"}
          </button>
        </section>
      )}

      {cargando ? (
        <p className="py-16 text-center text-sm text-slate-500">Cargando…</p>
      ) : salidasOrdenadas.length === 0 ? (
        <div className="mt-6 rounded-2xl border border-dashed border-slate-300 px-4 py-16 text-center text-sm text-slate-500">
          Todavía no hay salidas. Creá la primera con el botón <b>Nueva salida</b>.
        </div>
      ) : (
        <div className="mt-6 space-y-3">
          {salidasOrdenadas.map((s) => {
            const id = String(s.id);
            const ev = eventoDe(s.evento_id);
            const r = resumenDe(id);
            const expandida = abierta === id;
            const moneda = r?.moneda ?? String(ev?.moneda_base ?? "USD");
            return (
              <section key={id} className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
                <div className="flex flex-wrap items-center gap-3 px-4 py-3">
                  <button
                    type="button"
                    onClick={() => setAbierta(expandida ? null : id)}
                    className="flex min-w-0 flex-1 items-center gap-2 text-left"
                  >
                    {expandida ? (
                      <ChevronDown className="h-4 w-4 shrink-0 text-slate-400" />
                    ) : (
                      <ChevronRight className="h-4 w-4 shrink-0 text-slate-400" />
                    )}
                    <div className="min-w-0">
                      <div className="truncate text-sm font-semibold text-slate-900">
                        {textoEs(ev?.nombre) || "Sin viaje"}
                        <span className="ml-2 font-normal text-slate-500">
                          {fecha(s.fecha_inicio)}
                          {s.fecha_fin ? ` → ${fecha(s.fecha_fin)}` : ""}
                        </span>
                      </div>
                      <div className="mt-0.5 text-xs text-slate-500">
                        {r ? `${r.reservas} reservas · ${r.participantes} personas` : "—"}
                        {s.cupo_total ? ` de ${Number(s.cupo_total)} lugares` : ""}
                        {s.codigo ? ` · ${String(s.codigo)}` : ""}
                      </div>
                    </div>
                  </button>

                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    {(ordinalDe.get(id)?.total ?? 1) > 1 && (
                      <span
                        className={`${chip} bg-slate-100 text-slate-600`}
                        title="Este viaje tiene varias fechas"
                      >
                        {ordinalDe.get(id)?.i} de {ordinalDe.get(id)?.total} fechas
                      </span>
                    )}
                    {/*
                      Si esta fecha se ve o no en amigosderuta.com. El sitio
                      muestra las salidas que no están en borrador, pero solo de
                      los viajes publicados: una fecha abierta de un viaje en
                      borrador no se publica, y eso antes no se veía en ningún
                      lado.
                    */}
                    {String(s.estado ?? "borrador") === "borrador" ? (
                      <span className={`${chip} bg-slate-100 text-slate-500`} title="En borrador: el sitio no la muestra">
                        No se publica
                      </span>
                    ) : String(ev?.estado ?? "") !== "publicado" ? (
                      <button
                        type="button"
                        onClick={() =>
                          void guardarEv("evento", String(s.evento_id), { estado: "publicado" }, `ev:${s.evento_id}`)
                        }
                        className={`${chip} bg-amber-50 text-amber-700 hover:bg-amber-100`}
                        title="La fecha está lista, pero el viaje está en borrador. Tocá para publicarlo."
                      >
                        Falta publicar el viaje
                      </button>
                    ) : (
                      <span className={`${chip} bg-emerald-50 text-emerald-700`} title="Se ve en el sitio">
                        En la web
                      </span>
                    )}
                  </div>

                  {r && (
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <span className={`${chip} bg-slate-100 text-slate-600`}>
                        Entra {plata(r.ingresos, moneda)}
                      </span>
                      <span className={`${chip} bg-slate-100 text-slate-600`}>
                        Cuesta {plata(r.costo_vigente, moneda)}
                      </span>
                      <span
                        className={`${chip} ${
                          r.margen >= 0 ? "bg-emerald-50 text-emerald-700" : "bg-rose-50 text-rose-700"
                        }`}
                      >
                        Queda {plata(r.margen, moneda)}
                        {r.margen_pct != null ? ` · ${r.margen_pct.toFixed(0)}%` : ""}
                      </span>
                      {r.tareas_total > 0 && (
                        <span className={`${chip} bg-slate-100 text-slate-600`}>
                          {r.tareas_hechas}/{r.tareas_total} listo
                        </span>
                      )}
                    </div>
                  )}

                  <select
                    className="rounded-lg border border-slate-200 bg-white px-2 py-1 text-xs"
                    value={String(s.estado ?? "borrador")}
                    onChange={(e) => void guardarEv("salida", id, { estado: e.target.value }, `sal:${id}`)}
                  >
                    {SALIDA_ESTADOS.map((x) => (
                      <option key={x.value} value={x.value}>{x.label}</option>
                    ))}
                  </select>

                  <button
                    type="button"
                    onClick={() => void borrarEv("salida", id, `la salida del ${fecha(s.fecha_inicio)}`)}
                    className="rounded-lg p-1.5 text-slate-300 hover:bg-rose-50 hover:text-rose-600"
                    aria-label="Borrar salida"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>

                {expandida && (
                  <div className="border-t border-slate-100 bg-slate-50/50 px-4 py-4">
                    <div className="mb-4 flex flex-wrap gap-1">
                      {([
                        ["viaje", "Viaje"],
                        ["precios", "Precios"],
                        ["inscriptos", "Inscriptos"],
                        ["preparacion", "Preparación"],
                        ["costos", "Costos"],
                      ] as const).map(([k, label]) => (
                        <button
                          key={k}
                          type="button"
                          onClick={() => setSolapa(k)}
                          className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                            solapa === k ? "bg-[#4FAEB2] text-white" : "text-slate-600 hover:bg-slate-100"
                          }`}
                        >
                          {label}
                        </button>
                      ))}
                    </div>

                    {solapa === "viaje" && ev && (
                      <Viaje
                        evento={ev}
                        guardando={guardando}
                        val={val}
                        setCampo={setCampo}
                        onGuardar={guardarEv}
                      />
                    )}

                    {solapa === "precios" && (
                      <Precios
                        salidaId={id}
                        eventoId={String(s.evento_id ?? "")}
                        paquetes={data.paquetes.filter(
                          (p) => String(p.salida_id ?? "") === id || (!p.salida_id && String(p.evento_id) === String(s.evento_id))
                        )}
                        guardando={guardando}
                        val={val}
                        setCampo={setCampo}
                        onGuardar={guardarEv}
                        onBorrar={borrarEv}
                        limpiar={limpiar}
                      />
                    )}

                    {solapa === "inscriptos" && (
                      <Inscriptos
                        reservas={data.reservas.filter((x) => String(x.salida_id ?? "") === id)}
                        participantes={data.participantes}
                        onEstado={(resId, estado) =>
                          void guardarEv("reserva", resId, { estado }, `res:${resId}`)
                        }
                      />
                    )}

                    {solapa === "preparacion" && (
                      <Preparacion
                        salidaId={id}
                        tareas={op.tareas.filter((t) => String(t.salida_id) === id)}
                        guardando={guardando}
                        val={val}
                        setCampo={setCampo}
                        onGuardar={guardarOp}
                        onBorrar={borrarOp}
                        limpiar={limpiar}
                      />
                    )}

                    {solapa === "costos" && (
                      <Costos
                        salidaId={id}
                        moneda={moneda}
                        costos={op.costos.filter((c) => String(c.salida_id) === id)}
                        guardando={guardando}
                        val={val}
                        setCampo={setCampo}
                        onGuardar={guardarOp}
                        onBorrar={borrarOp}
                        limpiar={limpiar}
                      />
                    )}
                  </div>
                )}
              </section>
            );
          })}
        </div>
      )}
      </div>
    </>
  );
}

/* ───────────────────────── Solapas de la salida ───────────────────────── */

type ValFn = (clave: string, campo: string, porDefecto?: unknown) => unknown;
type SetFn = (clave: string, campo: string, valor: unknown) => void;

function Precios({
  salidaId, eventoId, paquetes, guardando, val, setCampo, onGuardar, onBorrar, limpiar,
}: {
  salidaId: string;
  eventoId: string;
  paquetes: Fila[];
  guardando: string | null;
  val: ValFn;
  setCampo: SetFn;
  onGuardar: (tipo: "evento" | "salida" | "paquete" | "reserva", id: string | null, valores: Fila, clave: string) => Promise<Fila | null>;
  onBorrar: (tipo: "evento" | "salida" | "paquete" | "reserva", id: string, etiqueta: string) => Promise<void>;
  limpiar: (clave: string) => void;
}) {
  const clave = `paq:${salidaId}`;
  return (
    <div className="space-y-3">
      {paquetes.length === 0 ? (
        <p className="text-sm text-slate-500">
          Sin precio cargado el sitio no puede vender esta fecha.
        </p>
      ) : (
        <ul className="space-y-1.5">
          {paquetes.map((p) => (
            <li
              key={String(p.id)}
              className="flex flex-wrap items-center gap-3 rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm"
            >
              <span className="flex-1 font-medium text-slate-800">{textoEs(p.nombre) || "—"}</span>
              <span className="text-slate-500">
                {Number(p.personas ?? 1)} pers · {Number(p.motos ?? 0)} motos
              </span>
              <span className="font-semibold text-slate-900">
                {String(p.moneda ?? "USD")} {Number(p.precio ?? 0).toLocaleString("es-PY")}
              </span>
              <button
                type="button"
                onClick={() => void onBorrar("paquete", String(p.id), `el precio "${textoEs(p.nombre)}"`)}
                className="text-slate-300 hover:text-rose-600"
                aria-label="Borrar precio"
              >
                <Trash2 className="h-4 w-4" />
              </button>
            </li>
          ))}
        </ul>
      )}

      <div className="flex flex-wrap items-end gap-2 rounded-xl border border-dashed border-slate-300 bg-white px-3 py-3">
        <div className="min-w-[180px] flex-1">
          <div className={lbl}>Nombre</div>
          <input
            className={input}
            placeholder="Piloto solo"
            value={String(val(clave, "nombre"))}
            onChange={(e) => setCampo(clave, "nombre", e.target.value)}
          />
        </div>
        <div className="w-20">
          <div className={lbl}>Pers.</div>
          <input
            type="number" min={1} className={input}
            value={String(val(clave, "personas", "1"))}
            onChange={(e) => setCampo(clave, "personas", e.target.value)}
          />
        </div>
        <div className="w-20">
          <div className={lbl}>Motos</div>
          <input
            type="number" min={0} className={input}
            value={String(val(clave, "motos", "1"))}
            onChange={(e) => setCampo(clave, "motos", e.target.value)}
          />
        </div>
        <div className="w-28">
          <div className={lbl}>Precio</div>
          <input
            type="number" min={0} className={input}
            value={String(val(clave, "precio"))}
            onChange={(e) => setCampo(clave, "precio", e.target.value)}
          />
        </div>
        <div className="w-24">
          <div className={lbl}>Moneda</div>
          <select
            className={input}
            value={String(val(clave, "moneda", "USD"))}
            onChange={(e) => setCampo(clave, "moneda", e.target.value)}
          >
            <option value="USD">USD</option>
            <option value="PYG">PYG</option>
            <option value="BRL">BRL</option>
          </select>
        </div>
        <button
          type="button"
          disabled={guardando === clave}
          onClick={async () => {
            const nombre = String(val(clave, "nombre") ?? "").trim();
            if (!nombre) return;
            const r = await onGuardar("paquete", null, {
              evento_id: eventoId,
              salida_id: salidaId,
              nombre: { es: nombre },
              personas: Number(val(clave, "personas", 1)) || 1,
              motos: Number(val(clave, "motos", 1)) || 0,
              precio: Number(val(clave, "precio", 0)) || 0,
              moneda: String(val(clave, "moneda", "USD")),
              activo: true,
            }, clave);
            if (r) limpiar(clave);
          }}
          className="rounded-xl bg-slate-900 px-3 py-2 text-sm font-semibold text-white hover:opacity-90 disabled:opacity-50"
        >
          Agregar
        </button>
      </div>
    </div>
  );
}

function Inscriptos({
  reservas, participantes, onEstado,
}: {
  reservas: Fila[];
  participantes: Fila[];
  onEstado: (reservaId: string, estado: string) => void;
}) {
  if (reservas.length === 0) {
    return <p className="text-sm text-slate-500">Todavía nadie se inscribió a esta fecha.</p>;
  }
  return (
    <ul className="space-y-2">
      {reservas.map((r) => {
        const suyos = participantes.filter((p) => String(p.reserva_id) === String(r.id));
        return (
          <li key={String(r.id)} className="rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm">
            <div className="flex flex-wrap items-center gap-3">
              <span className="font-mono text-xs text-slate-400">{String(r.codigo ?? "—")}</span>
              <span className="flex-1 font-medium text-slate-800">
                {suyos.length > 0
                  ? suyos.map((p) => [p.nombre, p.apellido].filter(Boolean).join(" ")).join(", ")
                  : `${Number(r.cantidad_participantes ?? 1)} persona(s)`}
              </span>
              <span className="text-slate-500">
                {String(r.moneda ?? "")} {Number(r.precio_paquete ?? 0).toLocaleString("es-PY")}
              </span>
              <select
                className="rounded-lg border border-slate-200 bg-white px-2 py-1 text-xs"
                value={String(r.estado ?? "cotizacion")}
                onChange={(e) => onEstado(String(r.id), e.target.value)}
              >
                {RESERVA_ESTADOS.map((x) => (
                  <option key={x.value} value={x.value}>{x.label}</option>
                ))}
              </select>
            </div>
          </li>
        );
      })}
    </ul>
  );
}

function Preparacion({
  salidaId, tareas, guardando, val, setCampo, onGuardar, onBorrar, limpiar,
}: {
  salidaId: string;
  tareas: Fila[];
  guardando: string | null;
  val: ValFn;
  setCampo: SetFn;
  onGuardar: (cuerpo: Fila, clave: string) => Promise<boolean>;
  onBorrar: (tipo: "tarea" | "costo", id: string, etiqueta: string) => Promise<void>;
  limpiar: (clave: string) => void;
}) {
  const clave = `tar:${salidaId}`;
  return (
    <div className="space-y-3">
      {tareas.length === 0 ? (
        <p className="text-sm text-slate-500">
          Nada anotado todavía: hotel, motos, seguros, guía, kit…
        </p>
      ) : (
        <ul className="space-y-1.5">
          {tareas.map((t) => (
            <li
              key={String(t.id)}
              className="flex flex-wrap items-center gap-3 rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm"
            >
              <span className="flex-1 text-slate-800">{String(t.titulo ?? "")}</span>
              <span className="text-xs uppercase tracking-wide text-slate-400">
                {String(t.categoria ?? "")}
              </span>
              <select
                className="rounded-lg border border-slate-200 bg-white px-2 py-1 text-xs"
                value={String(t.estado ?? "pendiente")}
                onChange={(e) =>
                  void onGuardar(
                    { tipo: "tarea", id: String(t.id), salida_id: salidaId, estado: e.target.value },
                    `tar:${t.id}`
                  )
                }
              >
                {TAREA_ESTADOS.map((x) => (
                  <option key={x.value} value={x.value}>{x.label}</option>
                ))}
              </select>
              <button
                type="button"
                onClick={() => void onBorrar("tarea", String(t.id), `"${String(t.titulo ?? "")}"`)}
                className="text-slate-300 hover:text-rose-600"
                aria-label="Borrar tarea"
              >
                <Trash2 className="h-4 w-4" />
              </button>
            </li>
          ))}
        </ul>
      )}

      <div className="flex flex-wrap items-end gap-2 rounded-xl border border-dashed border-slate-300 bg-white px-3 py-3">
        <div className="min-w-[200px] flex-1">
          <div className={lbl}>Qué hay que hacer</div>
          <input
            className={input}
            placeholder="Reservar hotel en Flagstaff"
            value={String(val(clave, "titulo"))}
            onChange={(e) => setCampo(clave, "titulo", e.target.value)}
          />
        </div>
        <div className="w-36">
          <div className={lbl}>Categoría</div>
          <select
            className={input}
            value={String(val(clave, "categoria", "otro"))}
            onChange={(e) => setCampo(clave, "categoria", e.target.value)}
          >
            {TAREA_CATEGORIAS.map((c) => (
              <option key={c} value={c}>{c}</option>
            ))}
          </select>
        </div>
        <div className="w-40">
          <div className={lbl}>Para cuándo</div>
          <input
            type="date"
            className={input}
            value={String(val(clave, "fecha_limite"))}
            onChange={(e) => setCampo(clave, "fecha_limite", e.target.value)}
          />
        </div>
        <button
          type="button"
          disabled={guardando === clave}
          onClick={async () => {
            const titulo = String(val(clave, "titulo") ?? "").trim();
            if (!titulo) return;
            const ok = await onGuardar(
              {
                tipo: "tarea",
                salida_id: salidaId,
                titulo,
                categoria: String(val(clave, "categoria", "otro")),
                estado: "pendiente",
                fecha_limite: String(val(clave, "fecha_limite") ?? ""),
              },
              clave
            );
            if (ok) limpiar(clave);
          }}
          className="rounded-xl bg-slate-900 px-3 py-2 text-sm font-semibold text-white hover:opacity-90 disabled:opacity-50"
        >
          Agregar
        </button>
      </div>
    </div>
  );
}

function Costos({
  salidaId, moneda, costos, guardando, val, setCampo, onGuardar, onBorrar, limpiar,
}: {
  salidaId: string;
  moneda: string;
  costos: Fila[];
  guardando: string | null;
  val: ValFn;
  setCampo: SetFn;
  onGuardar: (cuerpo: Fila, clave: string) => Promise<boolean>;
  onBorrar: (tipo: "tarea" | "costo", id: string, etiqueta: string) => Promise<void>;
  limpiar: (clave: string) => void;
}) {
  const clave = `cos:${salidaId}`;
  return (
    <div className="space-y-3">
      {costos.length === 0 ? (
        <p className="text-sm text-slate-500">
          Sin costos cargados no hay margen que calcular. Cargá lo estimado y después lo real.
        </p>
      ) : (
        <ul className="space-y-1.5">
          {costos.map((c) => (
            <li
              key={String(c.id)}
              className="flex flex-wrap items-center gap-3 rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm"
            >
              <span className="flex-1 text-slate-800">{String(c.concepto ?? "")}</span>
              <span className="text-xs uppercase tracking-wide text-slate-400">
                {String(c.categoria ?? "")}
              </span>
              <span className="text-slate-500">
                est. {Number(c.monto_estimado ?? 0).toLocaleString("es-PY")}
              </span>
              <label className="flex items-center gap-1.5 text-xs text-slate-500">
                real
                <input
                  type="number"
                  min={0}
                  defaultValue={c.monto_real == null ? "" : String(c.monto_real)}
                  onBlur={(e) =>
                    void onGuardar(
                      {
                        tipo: "costo",
                        id: String(c.id),
                        salida_id: salidaId,
                        monto_real: e.target.value === "" ? "" : Number(e.target.value),
                      },
                      `cos:${c.id}`
                    )
                  }
                  className="w-28 rounded-lg border border-slate-200 px-2 py-1 text-right text-sm tabular-nums"
                />
              </label>
              <button
                type="button"
                onClick={() => void onBorrar("costo", String(c.id), `"${String(c.concepto ?? "")}"`)}
                className="text-slate-300 hover:text-rose-600"
                aria-label="Borrar costo"
              >
                <Trash2 className="h-4 w-4" />
              </button>
            </li>
          ))}
        </ul>
      )}

      <div className="flex flex-wrap items-end gap-2 rounded-xl border border-dashed border-slate-300 bg-white px-3 py-3">
        <div className="min-w-[200px] flex-1">
          <div className={lbl}>Concepto</div>
          <input
            className={input}
            placeholder="Hotel 3 noches"
            value={String(val(clave, "concepto"))}
            onChange={(e) => setCampo(clave, "concepto", e.target.value)}
          />
        </div>
        <div className="w-36">
          <div className={lbl}>Categoría</div>
          <select
            className={input}
            value={String(val(clave, "categoria", "otro"))}
            onChange={(e) => setCampo(clave, "categoria", e.target.value)}
          >
            {COSTO_CATEGORIAS.map((c) => (
              <option key={c} value={c}>{c}</option>
            ))}
          </select>
        </div>
        <div className="w-32">
          <div className={lbl}>Estimado ({moneda})</div>
          <input
            type="number" min={0} className={input}
            value={String(val(clave, "monto_estimado"))}
            onChange={(e) => setCampo(clave, "monto_estimado", e.target.value)}
          />
        </div>
        <button
          type="button"
          disabled={guardando === clave}
          onClick={async () => {
            const concepto = String(val(clave, "concepto") ?? "").trim();
            if (!concepto) return;
            const ok = await onGuardar(
              {
                tipo: "costo",
                salida_id: salidaId,
                concepto,
                categoria: String(val(clave, "categoria", "otro")),
                monto_estimado: Number(val(clave, "monto_estimado", 0)) || 0,
                moneda,
              },
              clave
            );
            if (ok) limpiar(clave);
          }}
          className="rounded-xl bg-slate-900 px-3 py-2 text-sm font-semibold text-white hover:opacity-90 disabled:opacity-50"
        >
          Agregar
        </button>
      </div>
    </div>
  );
}

/**
 * Los datos del viaje, editables desde cualquiera de sus fechas.
 *
 * Al unificar la pantalla se me habia caido esto: el nombre, la descripcion y
 * sobre todo la FOTO de portada solo se podian cargar en la vieja pestaña
 * "Viajes", que ya no existe. Sin foto el sitio muestra el viaje vacio.
 *
 * Lo que se edita acá es del viaje, no de la fecha: cambiarlo cambia todas sus
 * salidas. Por eso lo dice el cartel.
 */
function Viaje({
  evento, guardando, val, setCampo, onGuardar,
}: {
  evento: Fila;
  guardando: string | null;
  val: ValFn;
  setCampo: SetFn;
  onGuardar: (tipo: "evento" | "salida" | "paquete" | "reserva", id: string | null, valores: Fila, clave: string) => Promise<Fila | null>;
}) {
  const id = String(evento.id);
  const clave = `ev:${id}`;
  const dato = (campo: string, porDefecto: unknown = "") => {
    const v = val(clave, campo, undefined);
    return v !== undefined ? v : (evento[campo] ?? porDefecto);
  };

  return (
    <div className="space-y-4">
      <p className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
        Esto es del viaje, no de esta fecha: si lo cambiás, cambia en todas sus salidas.
      </p>

      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <div className={lbl}>Nombre</div>
          <input
            className={input}
            value={String(textoEs(dato("nombre")))}
            onChange={(e) => setCampo(clave, "nombre", { es: e.target.value })}
          />
        </div>
        <div>
          <div className={lbl}>Estado</div>
          <select
            className={input}
            value={String(dato("estado", "borrador"))}
            onChange={(e) => setCampo(clave, "estado", e.target.value)}
          >
            <option value="borrador">Borrador — no se ve en la web</option>
            <option value="publicado">Publicado</option>
            <option value="cerrado">Cerrado</option>
          </select>
        </div>
      </div>

      <div>
        <div className={lbl}>Resumen (lo que se lee en el sitio)</div>
        <textarea
          rows={3}
          className={input}
          value={String(textoEs(dato("resumen")))}
          onChange={(e) => setCampo(clave, "resumen", { es: e.target.value })}
        />
      </div>

      <div className="grid gap-3 sm:grid-cols-3">
        <div>
          <div className={lbl}>País</div>
          <input
            className={input}
            value={String(dato("pais"))}
            onChange={(e) => setCampo(clave, "pais", e.target.value)}
          />
        </div>
        <div>
          <div className={lbl}>Ciudad</div>
          <input
            className={input}
            value={String(dato("ciudad"))}
            onChange={(e) => setCampo(clave, "ciudad", e.target.value)}
          />
        </div>
        <div>
          <div className={lbl}>Días</div>
          <input
            type="number"
            min={0}
            className={input}
            value={String(dato("duracion_dias"))}
            onChange={(e) => setCampo(clave, "duracion_dias", e.target.value)}
          />
        </div>
      </div>

      <CampoImagen
        label="Foto de portada"
        coleccion="evento"
        idFila={id}
        valor={String(dato("portada_url") ?? "")}
        onChange={(url) => setCampo(clave, "portada_url", url)}
      />

      <button
        type="button"
        disabled={guardando === clave}
        onClick={() => {
          const cambios: Fila = {};
          for (const campo of ["nombre", "resumen", "estado", "pais", "ciudad", "duracion_dias", "portada_url"]) {
            const v = val(clave, campo, undefined);
            if (v !== undefined) cambios[campo] = campo === "duracion_dias" ? Number(v) || null : v;
          }
          if (Object.keys(cambios).length === 0) return;
          void onGuardar("evento", id, cambios, clave);
        }}
        className="rounded-xl bg-slate-900 px-4 py-2 text-sm font-semibold text-white hover:opacity-90 disabled:opacity-50"
      >
        {guardando === clave ? "Guardando…" : "Guardar viaje"}
      </button>
    </div>
  );
}
