/**
 * Catálogo del menú de la instancia — UNA sola fuente de verdad.
 *
 * Antes esto vivía dentro de `Sidebar.tsx` y el menú del celular
 * (`src/mobile/layout/MobileMenu.tsx`) tenía su propia copia escrita a mano.
 * Resultado: el celular mostraba módulos que esta instancia no tiene y no
 * mostraba los nuevos (Web, Eventos, Operación). Ahora los dos leen de acá,
 * así que habilitar o quitar un módulo es una línea y vale para ambos.
 *
 * Esto es SOLO visibilidad de menú. El permiso real sigue viviendo en la base:
 * `empresa_modulos` ∩ `usuario_modulos` vía `pathRequiresModuleSlug` + AuthGuard,
 * y cada API lo vuelve a verificar.
 *
 * No lleva "use client": son datos, sin hooks. Lo importan componentes de
 * cliente de escritorio y de celular.
 */

import {
  Activity,
  Banknote,
  BarChart3,
  Building2,
  CalendarDays,
  Factory,
  FileText,
  FolderKanban,
  Gauge,
  Globe,
  Headphones,
  History,
  LayoutDashboard,
  ListChecks,
  Megaphone,
  MessageCircle,
  MessagesSquare,
  Network,
  Package,
  Percent,
  Receipt,
  Route,
  ScrollText,
  SendHorizontal,
  ServerCog,
  Settings,
  ShieldCheck,
  ShoppingCart,
  Sparkles,
  Tags,
  Ticket,
  UserCog,
  Users,
} from "lucide-react";

export type MenuItem = {
  key: string;
  slug: string;
  label: string;
  href: string;
  icon: React.ComponentType<{ className?: string }>;
  children?: { label: string; href: string; exactMatch?: boolean }[];
  showWhen?: string;
};

export const MENU_STRUCTURE_COMPLETO: MenuItem[] = [
  { key: "dashboard", slug: "dashboard", label: "Dashboard", href: "/", icon: LayoutDashboard },
  {
    // Tablero de Gerencia. La ruta /dashboard/gerencia ya existía en el código madre
    // sin entrada de menú; acá se expone como módulo propio (slug `gerencia`).
    key: "gerencia",
    slug: "gerencia",
    label: "Gerencia",
    href: "/dashboard/gerencia",
    icon: Building2,
  },
  { key: "reportes", slug: "reportes", label: "Reportes", href: "/reportes", icon: BarChart3 },
  {
    key: "conversaciones",
    slug: "conversaciones",
    label: "Conversaciones",
    href: "/dashboard/conversaciones",
    icon: MessageCircle,
  },
  {
    key: "historial-omnicanal",
    slug: "historial-omnicanal",
    label: "Historial omnicanal",
    href: "/dashboard/historial-omnicanal",
    icon: History,
  },
  {
    key: "conversaciones-finalizadas",
    slug: "conversaciones-finalizadas",
    label: "Finalizadas",
    href: "/dashboard/conversaciones-finalizadas",
    icon: ListChecks,
  },
  {
    key: "monitoreo",
    slug: "monitoreo",
    label: "Monitoreo",
    href: "/dashboard/monitoreo",
    icon: Activity,
  },
  /*
   * Caja, y debajo la configuracion fiscal: el modo de facturacion y los datos
   * de SIFEN. Las dos pantallas existian pero vivian bajo Configuracion, que
   * no esta en el menu de esta instancia. Mismo criterio que Bancos: se trae
   * el enlace, no el modulo entero.
   *
   * Siguen en /configuracion/*, asi que piden el modulo `configuracion`. Si no
   * esta habilitado en `empresa_modulos`, el enlace aparece pero la pantalla
   * no abre.
   */
  /*
   * Los accesos a "Modo de facturacion" y "Facturacion electronica" se quitan
   * del menu: ahora /configuracion es alcanzable directo, asi que el atajo
   * duplicaba la entrada. Se dejan comentados por si vuelve a hacer falta.
   *
   * { label: "Modo de facturación", href: "/configuracion/facturacion" },
   * { label: "Facturación electrónica", href: "/configuracion/facturacion-electronica" },
   */
  { key: "ventas", slug: "ventas", label: "Caja", href: "/ventas", icon: ShoppingCart },
  { key: "inventario", slug: "inventario", label: "Inventario", href: "/inventario", icon: Package, children: [
    { label: "Productos", href: "/inventario" },
    { label: "Movimientos", href: "/inventario/movimientos" },
    { label: "Categorías", href: "/inventario/categorias" },
    { label: "Depósitos / Ubicaciones", href: "/inventario/ubicaciones" },
  ]},
  { key: "clientes", slug: "clientes", label: "Clientes", href: "/clientes", icon: Users },
  {
    key: "compras",
    slug: "compras",
    label: "Compras",
    href: "/compras",
    icon: Package,
    children: [
      { label: "Compras", href: "/compras" },
      { label: "Órdenes de Compra", href: "/compras/ordenes" },
      { label: "Recepciones", href: "/compras/recepciones" },
      { label: "Proveedores", href: "/proveedores" },
    ],
  },
  { key: "gastos", slug: "gastos", label: "Gastos", href: "/gastos", icon: Receipt },
  /*
   * Cobros (slug `pagos`) es el unico lugar donde se cobra.
   *
   * Se llama "Cobros" y no "Pagos" porque es lo que hace: cobrar facturas de
   * clientes. El nombre viejo hacia buscar ahi los pagos a proveedores, que
   * esta pantalla nunca manejo. El slug sigue siendo `pagos` para no tocar
   * empresa_modulos.
   *
   * Cobranzas sale del menu: estaba hecho para clientes con suscripcion
   * mensual (monto mensual, cuotas vencidas, mensaje del mes, tramos de mora),
   * que es el negocio del sistema base y no el de una operadora de viajes.
   * Hacia ademas lo mismo que Cobros —registrar un cobro contra el mismo
   * circuito de aprobacion— con dos pantallas distintas.
   *
   * Bancos y Conciliacion bancaria pasan a colgar de aca. Conservan sus rutas
   * /cobranzas/*, asi que siguen pidiendo el modulo `cobranzas`: se saca la
   * entrada del menu, no el modulo, y `empresa_modulos` queda intacto.
   */
  { key: "pagos", slug: "pagos", label: "Cobros", href: "/pagos", icon: Banknote, children: [
    { label: "Bancos", href: "/cobranzas/bancos" },
    // Donde se APRUEBAN los cobros: cobrar no descuenta el saldo, crea un
    // pendiente que alguien tiene que aprobar aca.
    { label: "Conciliación bancaria", href: "/cobranzas/conciliacion" },
  ]},
  { key: "comisiones", slug: "comisiones", label: "Comisiones", href: "/comisiones", icon: Percent },
  {
    key: "notas_credito",
    slug: "notas_credito",
    label: "Notas de crédito",
    href: "/notas-credito",
    icon: ScrollText,
  },
  { key: "usuarios", slug: "usuarios", label: "RRHH", href: "/usuarios", icon: UserCog },
  {
    // Soporte: la visibilidad la da el módulo, pero el permiso real es de rol
    // (`puedeUsarSoporte`) y lo vuelven a verificar el layout y cada API.
    key: "soporte",
    slug: "soporte",
    label: "Soporte",
    href: "/dashboard/soporte/tickets",
    icon: Headphones,
    children: [
      { label: "Dashboard", href: "/dashboard/soporte", exactMatch: true },
      { label: "Tickets", href: "/dashboard/soporte/tickets", exactMatch: true },
      { label: "Mis tickets", href: "/dashboard/soporte/mis-tickets" },
      { label: "Configuración", href: "/dashboard/soporte/configuracion" },
    ],
  },
  {
    key: "guardias",
    slug: "guardias",
    label: "Guardias",
    href: "/dashboard/guardias",
    icon: ShieldCheck,
  },
  {
    key: "configuracion",
    slug: "configuracion",
    label: "Configuración",
    href: "/configuracion",
    icon: Settings,
    children: [
      { label: "Facturación", href: "/configuracion/facturacion" },
      { label: "Equipos y supervisión", href: "/configuracion/omnicanal-equipos" },
    ],
  },
  { key: "organigrama", slug: "organigrama", label: "Organigrama", href: "/organigrama", icon: Network },
  { key: "planes", slug: "planes", label: "Planes", href: "/planes", icon: FileText },
  { key: "gestion-clientes", slug: "gestion-clientes", label: "Gestión Clientes", href: "/gestion-clientes", icon: Users },
  { key: "crm", slug: "crm", label: "CRM Funnel", href: "/crm", icon: Sparkles },
  { key: "marketing", slug: "marketing", label: "Marketing Legacy", href: "/marketing", icon: Megaphone },
  { key: "marketing_ops", slug: "marketing_ops", label: "Marketing Ops", href: "/dashboard/marketing-ops", icon: Megaphone },
  {
    key: "campanas",
    slug: "campanas",
    label: "Campañas",
    href: "/dashboard/campanas",
    icon: SendHorizontal,
  },
  {
    // Chat interno del equipo. Módulo RESTRINGIDO: en prueba, sólo para quien
    // tenga la concesión explícita en `usuario_modulos`.
    key: "chat_interno",
    slug: "chat_interno",
    label: "Chat interno",
    href: "/dashboard/chat-interno",
    icon: MessagesSquare,
  },
  {
    // Tableros: módulo RESTRINGIDO (ver `lib/modulos/modulos-restringidos.ts`).
    // Sólo lo ve quien tenga una fila explícita en `usuario_modulos`, ni siquiera
    // los otros administradores de la empresa. Esconder el ítem no es el
    // permiso: el gate real lo aplican el resolver de módulos y la API.
    key: "tableros",
    slug: "tableros",
    label: "Tableros",
    href: "/dashboard/tableros",
    icon: Gauge,
  },
  {
    // «Operación» ocupa el lugar que tenía Proyectos. Conserva el slug para no
    // tocar `empresa_modulos`: el permiso es el mismo, cambia la pantalla.
    // El tablero viejo (desarrollos de software) sigue en el repo, sin entrada.
    key: "proyectos",
    slug: "proyectos",
    label: "Operación",
    href: "/dashboard/operacion",
    icon: FolderKanban,
  },
  {
    // Reporte gerencial de producción. Reusa el permiso del módulo Proyectos (slug),
    // key propia y única. El gate fino (gerencia/admin) lo aplica la API.
    key: "produccion",
    slug: "proyectos",
    label: "Producción",
    href: "/dashboard/produccion",
    icon: Factory,
  },
  {
    key: "agenda",
    slug: "agenda",
    label: "Agenda",
    href: "/dashboard/agenda",
    icon: CalendarDays,
  },
  {
    // Viajes y rallies del club. El modelo (Tour -> Salida -> Paquete -> Reserva)
    // lo instala supabase/migrations/20261009120000_eventos_provision.sql.
    key: "eventos",
    slug: "eventos",
    label: "Eventos",
    href: "/eventos",
    icon: Route,
    /*
     * Sin hijos a propósito: Viajes, Salidas, Paquetes y Reservas eran cuatro
     * pantallas para una sola cosa. Ahora es una lista de fechas y cada fecha
     * se abre con todo lo suyo adentro.
     */
  },
  {
    // Contenido del sitio publico (amigos-de-la-ruta-web). Lo que acá se edita
    // es lo que sirve GET /api/web/catalogo.
    key: "web",
    slug: "web",
    label: "Web",
    href: "/web",
    icon: Globe,
    children: [
      { label: "Pedidos y pagos", href: "/web" },
      { label: "Motos", href: "/web/motos" },
      { label: "FAQ", href: "/web/faq" },
      { label: "Configuración", href: "/web/configuracion" },
    ],
  },
  {
    key: "sorteos",
    slug: "sorteos",
    label: "Sorteos",
    href: "/sorteos",
    icon: Ticket,
    children: [{ label: "Tickets / Comprobantes", href: "/sorteos/tickets", exactMatch: true }],
  },
  {
    key: "etiquetas",
    slug: "etiquetas",
    label: "Etiquetas",
    href: "/dashboard/etiquetas",
    icon: Tags,
  },
  {
    // Panel de Control: NO se rige por módulos de empresa. Se muestra sólo a
    // los correos de `acceso-panel-control` — ni siquiera a los otros super
    // admins (ver `esItemVisible` más abajo). El permiso real lo aplican la
    // página y `/api/infra-health` en el servidor.
    key: "panel_control",
    slug: "panel_control",
    label: "Panel de Control",
    href: "/dashboard/panel-control",
    icon: ServerCog,
  },
];

/**
 * Instancia **Amigos de la Ruta**: el menú lateral muestra EXACTAMENTE estos módulos.
 *
 * `MENU_STRUCTURE_COMPLETO` es el catálogo del código madre (`neura-erp-sistemas-propio`)
 * y se deja intacto a propósito, para que un `git diff` contra el repo madre siga siendo
 * legible y para poder habilitar un módulo agregando una sola línea acá.
 *
 * Esto es SOLO visibilidad de menú. El permiso real sigue viviendo en la base:
 * `empresa_modulos` ∩ `usuario_modulos` vía `pathRequiresModuleSlug` + AuthGuard, y cada
 * API lo vuelve a verificar. Un módulo fuera de esta lista tampoco está en
 * `empresa_modulos` de la empresa, así que su URL directa también queda cerrada.
 *
 * Movimientos no es un módulo con slug propio: es una vista de Inventario
 * (`/inventario/movimientos`), y va como hijo de ese ítem.
 */
export const INSTANCIA_MENU_KEYS_PERMITIDAS: readonly string[] = [
  "dashboard",
  "gerencia",
  "ventas",
  "clientes",
  "gestion-clientes",
  // `cobranzas` ya no tiene item propio, pero sigue habilitado: Bancos y
  // Conciliacion bancaria conservan sus rutas /cobranzas/* y cuelgan de Cobros.
  "cobranzas",
  "pagos",
  "compras",
  "inventario",
  "gastos",
  "notas_credito",
  "reportes",
  /*
   * "proyectos" era la key de Operación. Sale del menú: preparar una salida y
   * ver lo que cuesta son dos solapas de la salida, en Eventos. El módulo sigue
   * habilitado en la base y /dashboard/operacion redirige a /eventos.
   */
  "agenda",
  "eventos",
  "web",
];

export const MENU_STRUCTURE: MenuItem[] = MENU_STRUCTURE_COMPLETO.filter((item) =>
  INSTANCIA_MENU_KEYS_PERMITIDAS.includes(item.key)
);

/**
 * Agrupamiento VISUAL del menú por familias. Solo reordena el render: no cambia
 * slugs, rutas, permisos ni `MENU_STRUCTURE`. Cada entrada referencia `MenuItem.key`
 * de ítems que YA existen en esta instancia. Cualquier ítem accesible no listado
 * acá cae automáticamente en la familia "Otros" (red de seguridad: nada se oculta).
 */
export const MENU_FAMILIES: { id: string; title: string; itemKeys: string[] }[] = [
  {
    id: "inicio",
    title: "Inicio",
    itemKeys: ["dashboard", "gerencia", "panel_control", "tableros", "chat_interno", "organigrama"],
  },
  {
    id: "comercial",
    title: "Comercial",
    itemKeys: ["clientes", "crm", "gestion-clientes", "comisiones", "planes", "agenda", "proyectos"],
  },
  {
    id: "finanzas",
    title: "Finanzas",
    itemKeys: ["ventas", "pagos", "gastos", "compras", "notas_credito", "reportes"],
  },
  { id: "operaciones", title: "Operaciones", itemKeys: ["inventario", "produccion", "eventos"] },
  { id: "sitio", title: "Sitio web", itemKeys: ["web"] },
  {
    id: "omnicanal",
    title: "Omnicanal",
    itemKeys: [
      "conversaciones",
      "conversaciones-finalizadas",
      "monitoreo",
      "historial-omnicanal",
      "campanas",
      "etiquetas",
    ],
  },
  { id: "soporte", title: "Soporte", itemKeys: ["soporte"] },
  {
    id: "marketing",
    title: "Marketing y Automatización",
    itemKeys: ["marketing", "marketing_ops", "sorteos"],
  },
  { id: "administracion", title: "Administración", itemKeys: ["usuarios", "guardias", "configuracion"] },
];
