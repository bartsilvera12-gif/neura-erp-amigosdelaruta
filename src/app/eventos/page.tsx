import SalidasClient from "./SalidasClient";

export const dynamic = "force-dynamic";

/**
 * Módulo Eventos — una sola pantalla.
 *
 * Las pestañas Viajes, Salidas, Paquetes y Reservas se unificaron en la lista
 * de salidas: cada fecha se abre y adentro tiene sus precios, sus inscriptos,
 * su preparación y sus costos. `EventosClient.tsx` queda en el repo por si hay
 * que volver atrás, pero ya no se usa.
 */
export default function Page() {
  return <SalidasClient />;
}
