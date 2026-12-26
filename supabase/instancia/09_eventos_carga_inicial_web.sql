-- =============================================================================
-- Carga inicial de Eventos: los seis viajes que hoy están escritos a mano en
-- amigosderuta.com (index.html), con sus salidas y sus paquetes.
--
-- POR QUÉ: el sitio muestra Route 66, Daytona, Alaska, Sturgis, Coast to Coast
-- y Patagonia desde su propio código. En el ERP no existían, por eso la
-- pestaña Salidas estaba vacía. Al cargarlos acá con el MISMO slug, el sitio
-- pasa a mostrar la versión del ERP (el merge ya está hecho: lo que acá queda
-- vacío lo sigue poniendo el sitio, incluidas las fotos).
--
-- IDEMPOTENTE: se puede correr más de una vez. Los eventos se identifican por
-- (empresa_id, slug) y las salidas por (evento_id, fecha_inicio); si ya están,
-- se actualizan en vez de duplicarse.
--
-- OJO CON LAS FECHAS. El sitio no siempre dice el día:
--   · Route 66 y Daytona  → fechas exactas, salen tal cual del sitio.
--   · Alaska "06 / 2027", Sturgis "08 / 2027", Patagonia "02 / 2028" y
--     Coast to Coast "2028" → el sitio solo dice el mes (o el año). Acá se
--     cargan arrancando el día 1 de ese mes, y la fecha de fin sale de la
--     duración publicada. Son PROVISORIAS: quedan marcadas en `notas` y hay
--     que corregirlas desde Eventos → Salidas cuando ADR confirme el día.
-- =============================================================================

SET client_encoding = 'UTF8';

DO $CARGA$
DECLARE
  s  text  := 'amigosdelarutaerp';
  emp uuid := '80349bf4-7735-41a4-ac10-fbed4ce013a8';  -- Amigos de la Ruta
  ev uuid;
  sa uuid;
BEGIN

  -- ── Helper por viaje ──────────────────────────────────────────────────────
  -- Se repite el patrón en vez de crear una función: es una carga de datos de
  -- una sola vez y así se lee entero de corrido.

  -- ═══════════════════════════ 1. ROUTE 66 ═════════════════════════════════
  EXECUTE format($q$
    INSERT INTO %1$I.eventos (empresa_id, slug, nombre, resumen, pais,
      punto_salida, punto_llegada, distancia_km, duracion_dias, noches,
      moneda_base, estado, destacado, orden)
    VALUES ($1, 'route-66', '{"es":"Route 66","pt":"Route 66","en":"Route 66"}'::jsonb,
      $2::jsonb, 'Estados Unidos', 'Chicago', 'Santa Monica', 3940, 16, 15,
      'USD', 'publicado', true, 1)
    ON CONFLICT (empresa_id, slug) DO UPDATE SET
      nombre = EXCLUDED.nombre, resumen = EXCLUDED.resumen, pais = EXCLUDED.pais,
      punto_salida = EXCLUDED.punto_salida, punto_llegada = EXCLUDED.punto_llegada,
      distancia_km = EXCLUDED.distancia_km, duracion_dias = EXCLUDED.duracion_dias,
      noches = EXCLUDED.noches, estado = EXCLUDED.estado, destacado = EXCLUDED.destacado,
      orden = EXCLUDED.orden, updated_at = now()
    RETURNING id$q$, s)
  INTO ev USING emp,
    '{"es":"El clásico absoluto. Dieciséis días desde Chicago hasta el Pacífico por la carretera madre, con guía en español y portugués, soporte mecánico y vehículo de apoyo durante todo el recorrido.","pt":"O clássico absoluto. Dezesseis dias de Chicago até o Pacífico pela estrada mãe, com guia em espanhol e português, apoio mecânico e veículo de apoio durante todo o percurso.","en":"The absolute classic. Sixteen days from Chicago to the Pacific along the Mother Road, with a Spanish and Portuguese speaking guide, mechanical support and a support vehicle for the whole route."}';

  -- Salidas (fechas exactas del sitio; fin = inicio + 15 días, 16 días de viaje)
  EXECUTE format($q$
    INSERT INTO %1$I.salidas (empresa_id, evento_id, fecha_inicio, fecha_fin,
      cupo_total, idioma_guia, estado)
    SELECT $1, $2, DATE '2027-07-22', DATE '2027-08-06', 18, 'ES / PT', 'confirmada'
     WHERE NOT EXISTS (SELECT 1 FROM %1$I.salidas x
                        WHERE x.evento_id = $2 AND x.fecha_inicio = DATE '2027-07-22')$q$, s) USING emp, ev;
  EXECUTE format($q$
    INSERT INTO %1$I.salidas (empresa_id, evento_id, fecha_inicio, fecha_fin,
      cupo_total, idioma_guia, estado)
    SELECT $1, $2, DATE '2027-08-12', DATE '2027-08-27', 20, 'ES', 'abierta'
     WHERE NOT EXISTS (SELECT 1 FROM %1$I.salidas x
                        WHERE x.evento_id = $2 AND x.fecha_inicio = DATE '2027-08-12')$q$, s) USING emp, ev;
  EXECUTE format($q$
    INSERT INTO %1$I.salidas (empresa_id, evento_id, fecha_inicio, fecha_fin,
      cupo_total, idioma_guia, estado)
    SELECT $1, $2, DATE '2027-09-23', DATE '2027-10-08', 10, 'PT', 'lista_espera'
     WHERE NOT EXISTS (SELECT 1 FROM %1$I.salidas x
                        WHERE x.evento_id = $2 AND x.fecha_inicio = DATE '2027-09-23')$q$, s) USING emp, ev;

  -- Paquetes del viaje (valen para todas sus salidas: salida_id queda en NULL)
  EXECUTE format($q$
    INSERT INTO %1$I.paquetes (empresa_id, evento_id, nombre, detalle, personas,
      motos, habitacion, precio, moneda, cupo, orden)
    SELECT $1, $2, v.nombre::jsonb, v.detalle::jsonb, v.personas, v.motos,
           v.habitacion, v.precio, 'USD', v.cupo, v.orden
      FROM (VALUES
        ('{"es":"Individual","pt":"Individual","en":"Solo"}',
         '{"es":"1 persona · 1 moto · habitación single","pt":"1 pessoa · 1 moto · quarto single","en":"1 person · 1 bike · single room"}',
         1, 1, 'single', 9400, 6, 1),
        ('{"es":"Dos motos","pt":"Duas motos","en":"Two bikes"}',
         '{"es":"2 personas · 2 motos · 1 habitación doble","pt":"2 pessoas · 2 motos · 1 quarto duplo","en":"2 people · 2 bikes · 1 double room"}',
         2, 2, 'doble', 7900, 8, 2),
        ('{"es":"Piloto + acompañante","pt":"Piloto + acompanhante","en":"Rider + passenger"}',
         '{"es":"2 personas · 1 moto · 1 habitación doble","pt":"2 pessoas · 1 moto · 1 quarto duplo","en":"2 people · 1 bike · 1 double room"}',
         2, 1, 'doble', 8600, 4, 3)
      ) AS v(nombre, detalle, personas, motos, habitacion, precio, cupo, orden)
     WHERE NOT EXISTS (SELECT 1 FROM %1$I.paquetes p WHERE p.evento_id = $2)$q$, s)
  USING emp, ev;

  -- ═════════════════════ 2. DAYTONA BIKE WEEK ══════════════════════════════
  EXECUTE format($q$
    INSERT INTO %1$I.eventos (empresa_id, slug, nombre, pais, duracion_dias,
      moneda_base, estado, orden)
    VALUES ($1, 'daytona-bike-week',
      '{"es":"Daytona Bike Week","pt":"Daytona Bike Week","en":"Daytona Bike Week"}'::jsonb,
      'Florida, EE.UU.', 9, 'USD', 'publicado', 2)
    ON CONFLICT (empresa_id, slug) DO UPDATE SET
      nombre = EXCLUDED.nombre, pais = EXCLUDED.pais,
      duracion_dias = EXCLUDED.duracion_dias, estado = EXCLUDED.estado,
      orden = EXCLUDED.orden, updated_at = now()
    RETURNING id$q$, s) INTO ev USING emp;

  EXECUTE format($q$
    INSERT INTO %1$I.salidas (empresa_id, evento_id, fecha_inicio, fecha_fin, estado)
    SELECT $1, $2, DATE '2027-03-02', DATE '2027-03-10', 'abierta'
     WHERE NOT EXISTS (SELECT 1 FROM %1$I.salidas x
                        WHERE x.evento_id = $2 AND x.fecha_inicio = DATE '2027-03-02')$q$, s) USING emp, ev;

  EXECUTE format($q$
    INSERT INTO %1$I.paquetes (empresa_id, evento_id, nombre, detalle, personas,
      motos, precio, moneda, orden)
    SELECT $1, $2,
      '{"es":"Paquete base","pt":"Pacote base","en":"Base package"}'::jsonb,
      '{"es":"1 persona · 1 moto","pt":"1 pessoa · 1 moto","en":"1 person · 1 bike"}'::jsonb,
      1, 1, 4600, 'USD', 1
     WHERE NOT EXISTS (SELECT 1 FROM %1$I.paquetes p WHERE p.evento_id = $2)$q$, s)
  USING emp, ev;

  -- ═══════════════════════ 3. ALASKA GOLD RUSH ═════════════════════════════
  -- El sitio dice "06 / 2027": día provisorio.
  EXECUTE format($q$
    INSERT INTO %1$I.eventos (empresa_id, slug, nombre, pais, duracion_dias,
      moneda_base, estado, orden)
    VALUES ($1, 'alaska-gold-rush',
      '{"es":"Alaska Gold Rush","pt":"Alaska Gold Rush","en":"Alaska Gold Rush"}'::jsonb,
      'Alaska · Canadá', 18, 'USD', 'publicado', 3)
    ON CONFLICT (empresa_id, slug) DO UPDATE SET
      nombre = EXCLUDED.nombre, pais = EXCLUDED.pais,
      duracion_dias = EXCLUDED.duracion_dias, estado = EXCLUDED.estado,
      orden = EXCLUDED.orden, updated_at = now()
    RETURNING id$q$, s) INTO ev USING emp;

  EXECUTE format($q$
    INSERT INTO %1$I.salidas (empresa_id, evento_id, fecha_inicio, fecha_fin,
      cupo_total, estado, notas)
    SELECT $1, $2, DATE '2027-06-01', DATE '2027-06-18', 14, 'abierta',
      '{"es":"Fecha provisoria: el sitio solo dice 06/2027. Corregir el día cuando esté confirmado."}'::jsonb
     WHERE NOT EXISTS (SELECT 1 FROM %1$I.salidas x
                        WHERE x.evento_id = $2 AND x.fecha_inicio = DATE '2027-06-01')$q$, s) USING emp, ev;

  EXECUTE format($q$
    INSERT INTO %1$I.paquetes (empresa_id, evento_id, nombre, detalle, personas,
      motos, precio, moneda, cupo, orden)
    SELECT $1, $2,
      '{"es":"Paquete base","pt":"Pacote base","en":"Base package"}'::jsonb,
      '{"es":"1 persona · 1 moto","pt":"1 pessoa · 1 moto","en":"1 person · 1 bike"}'::jsonb,
      1, 1, 9200, 'USD', 14, 1
     WHERE NOT EXISTS (SELECT 1 FROM %1$I.paquetes p WHERE p.evento_id = $2)$q$, s)
  USING emp, ev;

  -- ════════════════════════ 4. STURGIS RALLY ═══════════════════════════════
  -- El sitio dice "08 / 2027": día provisorio.
  EXECUTE format($q$
    INSERT INTO %1$I.eventos (empresa_id, slug, nombre, pais, duracion_dias,
      moneda_base, estado, orden)
    VALUES ($1, 'sturgis-rally',
      '{"es":"Sturgis Rally","pt":"Sturgis Rally","en":"Sturgis Rally"}'::jsonb,
      'Dakota del Sur', 12, 'USD', 'publicado', 4)
    ON CONFLICT (empresa_id, slug) DO UPDATE SET
      nombre = EXCLUDED.nombre, pais = EXCLUDED.pais,
      duracion_dias = EXCLUDED.duracion_dias, estado = EXCLUDED.estado,
      orden = EXCLUDED.orden, updated_at = now()
    RETURNING id$q$, s) INTO ev USING emp;

  EXECUTE format($q$
    INSERT INTO %1$I.salidas (empresa_id, evento_id, fecha_inicio, fecha_fin,
      estado, notas)
    SELECT $1, $2, DATE '2027-08-01', DATE '2027-08-12', 'abierta',
      '{"es":"Fecha provisoria: el sitio solo dice 08/2027. Inscripción abierta hasta mayo."}'::jsonb
     WHERE NOT EXISTS (SELECT 1 FROM %1$I.salidas x
                        WHERE x.evento_id = $2 AND x.fecha_inicio = DATE '2027-08-01')$q$, s) USING emp, ev;

  EXECUTE format($q$
    INSERT INTO %1$I.paquetes (empresa_id, evento_id, nombre, detalle, personas,
      motos, precio, moneda, orden)
    SELECT $1, $2,
      '{"es":"Paquete base","pt":"Pacote base","en":"Base package"}'::jsonb,
      '{"es":"1 persona · 1 moto","pt":"1 pessoa · 1 moto","en":"1 person · 1 bike"}'::jsonb,
      1, 1, 6400, 'USD', 1
     WHERE NOT EXISTS (SELECT 1 FROM %1$I.paquetes p WHERE p.evento_id = $2)$q$, s)
  USING emp, ev;

  -- ═══════════════════════ 5. COAST TO COAST ═══════════════════════════════
  -- El sitio dice "2028" y la marca como NO abierta: salida cerrada (lista de
  -- interesados) y fecha provisoria.
  EXECUTE format($q$
    INSERT INTO %1$I.eventos (empresa_id, slug, nombre, pais, duracion_dias,
      moneda_base, estado, orden)
    VALUES ($1, 'coast-to-coast',
      '{"es":"Coast to Coast","pt":"Coast to Coast","en":"Coast to Coast"}'::jsonb,
      'Estados Unidos', 21, 'USD', 'publicado', 5)
    ON CONFLICT (empresa_id, slug) DO UPDATE SET
      nombre = EXCLUDED.nombre, pais = EXCLUDED.pais,
      duracion_dias = EXCLUDED.duracion_dias, estado = EXCLUDED.estado,
      orden = EXCLUDED.orden, updated_at = now()
    RETURNING id$q$, s) INTO ev USING emp;

  EXECUTE format($q$
    INSERT INTO %1$I.salidas (empresa_id, evento_id, fecha_inicio, fecha_fin,
      estado, notas)
    SELECT $1, $2, DATE '2028-01-01', DATE '2028-01-21', 'cerrada',
      '{"es":"Fecha provisoria: el sitio solo dice 2028. Lista de interesados abierta."}'::jsonb
     WHERE NOT EXISTS (SELECT 1 FROM %1$I.salidas x
                        WHERE x.evento_id = $2 AND x.fecha_inicio = DATE '2028-01-01')$q$, s) USING emp, ev;

  EXECUTE format($q$
    INSERT INTO %1$I.paquetes (empresa_id, evento_id, nombre, detalle, personas,
      motos, precio, moneda, orden)
    SELECT $1, $2,
      '{"es":"Paquete base","pt":"Pacote base","en":"Base package"}'::jsonb,
      '{"es":"1 persona · 1 moto","pt":"1 pessoa · 1 moto","en":"1 person · 1 bike"}'::jsonb,
      1, 1, 11500, 'USD', 1
     WHERE NOT EXISTS (SELECT 1 FROM %1$I.paquetes p WHERE p.evento_id = $2)$q$, s)
  USING emp, ev;

  -- ═════════════════════ 6. PATAGONIA AUSTRAL ══════════════════════════════
  -- El sitio dice "02 / 2028" y la marca como NO abierta (preventa ADR).
  EXECUTE format($q$
    INSERT INTO %1$I.eventos (empresa_id, slug, nombre, pais, duracion_dias,
      moneda_base, estado, orden)
    VALUES ($1, 'patagonia-austral',
      '{"es":"Patagonia Austral","pt":"Patagonia Austral","en":"Patagonia Austral"}'::jsonb,
      'Argentina · Chile', 14, 'USD', 'publicado', 6)
    ON CONFLICT (empresa_id, slug) DO UPDATE SET
      nombre = EXCLUDED.nombre, pais = EXCLUDED.pais,
      duracion_dias = EXCLUDED.duracion_dias, estado = EXCLUDED.estado,
      orden = EXCLUDED.orden, updated_at = now()
    RETURNING id$q$, s) INTO ev USING emp;

  EXECUTE format($q$
    INSERT INTO %1$I.salidas (empresa_id, evento_id, fecha_inicio, fecha_fin,
      estado, notas)
    SELECT $1, $2, DATE '2028-02-01', DATE '2028-02-14', 'cerrada',
      '{"es":"Fecha provisoria: el sitio solo dice 02/2028. Preventa para clientes ADR."}'::jsonb
     WHERE NOT EXISTS (SELECT 1 FROM %1$I.salidas x
                        WHERE x.evento_id = $2 AND x.fecha_inicio = DATE '2028-02-01')$q$, s) USING emp, ev;

  EXECUTE format($q$
    INSERT INTO %1$I.paquetes (empresa_id, evento_id, nombre, detalle, personas,
      motos, precio, moneda, orden)
    SELECT $1, $2,
      '{"es":"Paquete base","pt":"Pacote base","en":"Base package"}'::jsonb,
      '{"es":"1 persona · 1 moto","pt":"1 pessoa · 1 moto","en":"1 person · 1 bike"}'::jsonb,
      1, 1, 5800, 'USD', 1
     WHERE NOT EXISTS (SELECT 1 FROM %1$I.paquetes p WHERE p.evento_id = $2)$q$, s)
  USING emp, ev;

  RAISE NOTICE 'Eventos cargados.';
END
$CARGA$;

-- Control: qué quedó cargado.
SELECT e.slug,
       e.estado,
       COUNT(sa.id) AS salidas,
       MIN(sa.fecha_inicio) AS primera_salida
  FROM amigosdelarutaerp.eventos e
  LEFT JOIN amigosdelarutaerp.salidas sa ON sa.evento_id = e.id
 GROUP BY e.slug, e.estado, e.orden
 ORDER BY e.orden;
