import WebClient from "../WebClient";

export const dynamic = "force-dynamic";

/** Módulo Web — Pedidos de la tienda y sus cobros con tarjeta. */
export default function Page() {
  return <WebClient seccion="pedidos" />;
}
