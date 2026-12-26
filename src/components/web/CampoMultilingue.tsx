"use client";

/**
 * Campo de texto en los tres idiomas del sitio, sobre una sola columna jsonb.
 *
 * Vivia dentro de `app/web/WebClient.tsx`. Se saco afuera cuando la ficha de
 * tienda de un producto paso a editarse desde Inventario: las dos pantallas
 * escriben el mismo jsonb y no tiene sentido tener dos copias del campo.
 */

export const IDIOMAS = [
  { cod: "es", label: "Español" },
  { cod: "pt", label: "Português" },
  { cod: "en", label: "English" },
] as const;

/** Lee un jsonb {es,pt,en} que puede venir null, string suelto u objeto. */
export function textoDe(v: unknown, idioma: string): string {
  if (v == null) return "";
  if (typeof v === "string") return v;
  if (typeof v === "object") {
    const o = v as Record<string, unknown>;
    const x = o[idioma];
    return typeof x === "string" ? x : "";
  }
  return "";
}

export function ponerIdioma(v: unknown, idioma: string, texto: string): Record<string, string> {
  const base: Record<string, string> = {};
  if (v && typeof v === "object") {
    for (const [k, x] of Object.entries(v as Record<string, unknown>)) {
      if (typeof x === "string") base[k] = x;
    }
  } else if (typeof v === "string") {
    base.es = v;
  }
  base[idioma] = texto;
  return base;
}

export const inputWeb =
  "w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-800 outline-none transition-colors focus:border-[#4FAEB2] focus:ring-2 focus:ring-[#4FAEB2]/20";

/** Tres inputs, uno por idioma, sobre un mismo campo jsonb. */
export default function CampoMultilingue({
  label,
  valor,
  onChange,
  textarea,
}: {
  label: string;
  valor: unknown;
  onChange: (nuevo: Record<string, string>) => void;
  textarea?: boolean;
}) {
  return (
    <div>
      <div className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-slate-500">{label}</div>
      <div className="grid gap-2 sm:grid-cols-3">
        {IDIOMAS.map((i) => (
          <div key={i.cod}>
            <div className="mb-1 text-[10px] uppercase tracking-wide text-slate-400">{i.label}</div>
            {textarea ? (
              <textarea
                rows={3}
                className={inputWeb}
                value={textoDe(valor, i.cod)}
                onChange={(e) => onChange(ponerIdioma(valor, i.cod, e.target.value))}
              />
            ) : (
              <input
                className={inputWeb}
                value={textoDe(valor, i.cod)}
                onChange={(e) => onChange(ponerIdioma(valor, i.cod, e.target.value))}
              />
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
