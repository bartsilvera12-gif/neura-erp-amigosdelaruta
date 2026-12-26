"use client";

import { useCallback, useRef, useState } from "react";
import { AlertTriangle } from "lucide-react";

/**
 * Confirmación dentro de la app, en lugar de `window.confirm`.
 *
 * El diálogo del navegador rompe la pantalla: lo dibuja el sistema, dice
 * "amigosdelaruta.neura.com.py dice", no respeta ni los colores ni la
 * tipografía del ERP y en algunos navegadores sale pegado a la barra de
 * direcciones. Además bloquea el hilo, así que nada se puede animar detrás.
 *
 * Uso:
 *   const { confirmar, dialogo } = useConfirmar();
 *   ...
 *   if (!(await confirmar("¿Borrar la salida del 01/01/2028?", {
 *         detalle: "No se puede deshacer.", peligro: true }))) return;
 *   ...
 *   return (<>{dialogo}  ...el resto de la pantalla... </>);
 *
 * Devuelve una promesa igual que `window.confirm` devolvía un booleano, así
 * que el código que lo llama no cambia de forma.
 */

type Opciones = {
  detalle?: string;
  /** Texto del botón que confirma. Por defecto "Aceptar". */
  confirmarTexto?: string;
  /** Rojo para lo que no se puede deshacer. */
  peligro?: boolean;
};

type Pendiente = {
  mensaje: string;
  opciones: Opciones;
  resolver: (ok: boolean) => void;
};

export function useConfirmar() {
  const [pendiente, setPendiente] = useState<Pendiente | null>(null);
  /* La promesa se resuelve desde los botones; se guarda acá para no depender
     del estado dentro del handler. */
  const resolverRef = useRef<((ok: boolean) => void) | null>(null);

  const confirmar = useCallback((mensaje: string, opciones: Opciones = {}) => {
    return new Promise<boolean>((resolve) => {
      resolverRef.current = resolve;
      setPendiente({ mensaje, opciones, resolver: resolve });
    });
  }, []);

  const cerrar = useCallback((ok: boolean) => {
    resolverRef.current?.(ok);
    resolverRef.current = null;
    setPendiente(null);
  }, []);

  const dialogo = pendiente ? (
    <div
      className="fixed inset-0 z-[200] flex items-center justify-center bg-slate-900/50 px-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      onClick={() => cerrar(false)}
      onKeyDown={(e) => {
        if (e.key === "Escape") cerrar(false);
      }}
    >
      <div
        className="w-full max-w-sm rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start gap-3">
          <div
            className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full ${
              pendiente.opciones.peligro ? "bg-red-50 text-red-600" : "bg-slate-100 text-slate-500"
            }`}
          >
            <AlertTriangle className="h-4.5 w-4.5" />
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-sm font-semibold text-slate-800">{pendiente.mensaje}</p>
            {pendiente.opciones.detalle && (
              <p className="mt-1 text-xs text-slate-500">{pendiente.opciones.detalle}</p>
            )}
          </div>
        </div>
        <div className="mt-5 flex justify-end gap-2">
          <button
            type="button"
            onClick={() => cerrar(false)}
            className="rounded-xl border border-slate-200 px-3.5 py-2 text-sm font-medium text-slate-600 transition-colors hover:bg-slate-50"
          >
            Cancelar
          </button>
          <button
            type="button"
            autoFocus
            onClick={() => cerrar(true)}
            className={`rounded-xl px-3.5 py-2 text-sm font-semibold text-white transition-colors ${
              pendiente.opciones.peligro
                ? "bg-red-600 hover:bg-red-700"
                : "bg-[#4FAEB2] hover:bg-[#3F8E91]"
            }`}
          >
            {pendiente.opciones.confirmarTexto ?? "Aceptar"}
          </button>
        </div>
      </div>
    </div>
  ) : null;

  return { confirmar, dialogo };
}
