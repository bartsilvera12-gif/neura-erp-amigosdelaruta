"use client";

import { useCallback, useEffect, useState } from "react";
import { Globe, Save, Check } from "lucide-react";
import { fetchWithSupabaseSession } from "@/lib/api/fetch-with-supabase-session";
import CampoMultilingue, { inputWeb } from "@/components/web/CampoMultilingue";

/**
 * Ficha de tienda de UN producto, para editarla desde Inventario.
 *
 * Antes esto era la pestana "Tienda" del modulo Web: una pantalla aparte cuya
 * unica razon de existir era tildar una casilla. El producto, su precio, su
 * stock y su foto siempre vivieron en Inventario; la pantalla de Web solo
 * agregaba el texto del sitio y el "publicado". Tener que ir a otro modulo para
 * decir "este producto se vende en la web" no tenia sentido.
 *
 * Escribe en la misma ruta de siempre (`/api/web/contenido`, coleccion
 * `producto`), que ya hacia upsert por `producto_id`. No hay tabla nueva ni
 * dato duplicado.
 *
 * Pide el modulo `web`. Si el usuario no lo tiene, el bloque no se muestra:
 * puede seguir editando el producto como siempre.
 */

type Fila = Record<string, unknown>;

export default function FichaWebProducto({ productoId }: { productoId: string }) {
  const [fila, setFila] = useState<Fila | null>(null);
  const [draft, setDraft] = useState<Fila>({});
  const [estado, setEstado] = useState<"cargando" | "listo" | "sin-acceso">("cargando");
  const [guardando, setGuardando] = useState(false);
  const [ok, setOk] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let vivo = true;
    (async () => {
      try {
        const r = await fetchWithSupabaseSession("/api/web/contenido", { cache: "no-store" });
        if (!vivo) return;
        if (r.status === 403 || r.status === 401) return setEstado("sin-acceso");
        const j = (await r.json()) as {
          success?: boolean;
          data?: { productos?: { producto_id: string; web: Fila | null }[] };
        };
        if (!vivo) return;
        if (!j?.success) return setEstado("sin-acceso");
        const p = (j.data?.productos ?? []).find((x) => String(x.producto_id) === productoId);
        setFila(p?.web ?? null);
        setEstado("listo");
      } catch {
        if (vivo) setEstado("sin-acceso");
      }
    })();
    return () => {
      vivo = false;
    };
  }, [productoId]);

  const valor = useCallback(
    (campo: string): unknown => (campo in draft ? draft[campo] : fila?.[campo]),
    [draft, fila]
  );
  const set = (campo: string, v: unknown) => {
    setOk(false);
    setDraft((d) => ({ ...d, [campo]: v }));
  };

  async function guardar() {
    setGuardando(true);
    setError(null);
    try {
      const r = await fetchWithSupabaseSession("/api/web/contenido", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          coleccion: "producto",
          id: fila?.id ? String(fila.id) : null,
          valores: { producto_id: productoId, ...draft },
        }),
      });
      const j = (await r.json()) as { success?: boolean; data?: Fila; error?: string };
      if (!j?.success) throw new Error(j?.error ?? "No se pudo guardar.");
      setFila(j.data ?? null);
      setDraft({});
      setOk(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : "No se pudo guardar.");
    } finally {
      setGuardando(false);
    }
  }

  if (estado === "sin-acceso") return null;

  const publicado = Boolean(valor("publicado"));
  const hayCambios = Object.keys(draft).length > 0;

  return (
    <section className="mt-8 rounded-2xl border border-slate-200 bg-white p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Globe className="h-4 w-4 text-[#4FAEB2]" />
          <h2 className="text-sm font-semibold text-slate-900">Sitio web</h2>
        </div>
        <label className="inline-flex items-center gap-2 text-sm text-slate-700">
          <input
            type="checkbox"
            checked={publicado}
            disabled={estado !== "listo"}
            onChange={(e) => set("publicado", e.target.checked)}
          />
          Mostrar en la web
        </label>
      </div>

      <p className="mt-1 text-xs text-slate-500">
        El precio, el stock y la foto salen de este mismo producto. Acá se escribe solo cómo se ve
        en el sitio. Sin texto cargado, el producto no se publica.
      </p>

      {estado === "cargando" ? (
        <p className="mt-4 text-sm text-slate-400">Cargando…</p>
      ) : (
        <div className="mt-4 space-y-4">
          <CampoMultilingue
            label="Nombre en el sitio"
            valor={valor("nombre")}
            onChange={(v) => set("nombre", v)}
          />
          <CampoMultilingue
            label="Descripción"
            textarea
            valor={valor("descripcion")}
            onChange={(v) => set("descripcion", v)}
          />
          <CampoMultilingue
            label="Variantes (color, material…)"
            valor={valor("variantes")}
            onChange={(v) => set("variantes", v)}
          />

          <div className="flex flex-wrap items-end gap-3">
            <div>
              <div className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-slate-500">
                Orden
              </div>
              <input
                type="number"
                className={`${inputWeb} w-24`}
                value={Number(valor("orden") ?? 0)}
                onChange={(e) => set("orden", Number(e.target.value))}
              />
            </div>
            <button
              type="button"
              disabled={guardando || !hayCambios}
              onClick={() => void guardar()}
              className="inline-flex items-center gap-2 rounded-xl bg-[#4FAEB2] px-4 py-2 text-sm font-semibold text-white transition-opacity hover:opacity-90 disabled:opacity-50"
            >
              <Save className="h-4 w-4" />
              {guardando ? "Guardando…" : "Guardar ficha web"}
            </button>
            {ok && (
              <span className="inline-flex items-center gap-1.5 text-xs font-medium text-emerald-700">
                <Check className="h-3.5 w-3.5" />
                Guardado
              </span>
            )}
          </div>

          {error && <p className="text-xs text-red-600">{error}</p>}
        </div>
      )}
    </section>
  );
}
