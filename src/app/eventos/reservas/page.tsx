import { redirect } from "next/navigation";

export const dynamic = "force-dynamic";

/** Ruta vieja: todo vive ahora en la única pantalla de Eventos. */
export default function Page() {
  redirect("/eventos");
}
