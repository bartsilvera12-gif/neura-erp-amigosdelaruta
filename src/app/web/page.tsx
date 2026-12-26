import WebClient from "./WebClient";

export const dynamic = "force-dynamic";

/**
 * Módulo Web.
 *
 * La portada era la pestaña "Tienda", que solo servía para tildar si un
 * producto se publica y escribir su texto del sitio. Eso ahora se edita en la
 * ficha del producto, en Inventario, que es donde el producto vive. La portada
 * pasa a ser Pedidos y pagos, que es lo que se mira todos los días.
 */
export default function Page() {
  return <WebClient seccion="pedidos" />;
}
