import { redirect } from "next/navigation";

export const dynamic = "force-dynamic";

/**
 * Operación dejó de ser un módulo aparte.
 *
 * Preparar la salida y ver lo que cuesta es parte de la salida, no otra
 * pantalla en otro lado del menú: ahora son las solapas "Preparación" y
 * "Costos" de cada fecha, en Eventos. `OperacionClient.tsx` queda en el repo
 * por si hay que volver atrás.
 */
export default function Page() {
  redirect("/eventos");
}
