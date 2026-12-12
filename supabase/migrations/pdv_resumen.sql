-- Sección PDV (/ventas/pdv), 12-dic-2026.
--
-- El punto de venta propio (mostrador de Valdivia) llega en el informe de
-- ventas del ERP como el cliente 'Cliente PDV': cada `pedido` es una boleta y
-- `fecha_entrega_hora` es la hora real de la venta (en el PDV se entrega en el
-- acto). El dashboard de Ventas lo excluye de los "litros vendidos" (no es un
-- cliente de un vendedor), por eso tiene su propia sección.
--
-- Trampas del dato:
--  · Los descuentos vienen como líneas aparte, con monto NEGATIVO, 0 litros y
--    categoría 'S/C' (categoria_norm 'Otros'), pero con el nombre del producto
--    descontado. Por eso la categoría de un producto se toma de sus líneas
--    positivas, y el neto de cada producto ya viene con su descuento restado.
--  · 'Cliente Feria' y las cuentas espejo ('Cliente Debito PDV', etc.) NO son
--    el mostrador: se dejan fuera.
--  · Montos en NETO (total_sin_impuesto), igual que el resto de Ventas.

CREATE OR REPLACE FUNCTION public.pdv_kpis(p_ini date, p_fin date)
RETURNS jsonb
LANGUAGE sql STABLE PARALLEL SAFE
AS $function$
  SELECT jsonb_build_object(
    'neto',        COALESCE(SUM(v.total_sin_impuesto), 0),
    'descuentos',  COALESCE(-SUM(v.total_sin_impuesto) FILTER (WHERE v.total_sin_impuesto < 0), 0),
    'tickets',     COUNT(DISTINCT v.pedido),
    'litros',      COALESCE(SUM(v.litros), 0),
    'latas',       COALESCE(SUM(CASE WHEN v.envase ILIKE '%354%' THEN v.litros / 0.354
                                     WHEN v.envase ILIKE '%473%' THEN v.litros / 0.473 END), 0),
    'litrosSchop', COALESCE(SUM(v.litros) FILTER (WHERE v.envase = 'Barril'), 0),
    'lineas',      COUNT(*) FILTER (WHERE v.total_sin_impuesto > 0),
    'dias',        COUNT(DISTINCT v.fecha_pedido)
  )
  FROM ventas v
  WHERE v.nombre_fantasia = 'Cliente PDV'
    AND v.fecha_pedido >= p_ini AND v.fecha_pedido <= p_fin;
$function$;

CREATE OR REPLACE FUNCTION public.pdv_resumen(p_ini date, p_fin date)
RETURNS jsonb
LANGUAGE sql STABLE PARALLEL SAFE
AS $function$
  WITH base AS (
    SELECT
      v.pedido, v.fecha_pedido, v.envase, v.categoria_norm, v.litros,
      v.total_sin_impuesto AS neto,
      EXTRACT(HOUR FROM v.fecha_entrega_hora)::int AS hora,
      COALESCE(NULLIF(regexp_replace(btrim(v.producto), '\s+', ' ', 'g'), ''), 'Sin nombre') AS producto
    FROM ventas v
    WHERE v.nombre_fantasia = 'Cliente PDV'
      AND v.fecha_pedido >= p_ini AND v.fecha_pedido <= p_fin
  ),
  productos AS (
    SELECT
      producto,
      COALESCE(MAX(categoria_norm) FILTER (WHERE neto > 0 AND categoria_norm <> 'Otros'),
               MAX(categoria_norm) FILTER (WHERE neto > 0), 'Otros') AS categoria,
      SUM(neto) AS neto,
      COALESCE(-SUM(neto) FILTER (WHERE neto < 0), 0) AS descuento,
      SUM(litros) AS litros,
      COALESCE(SUM(CASE WHEN envase ILIKE '%354%' THEN litros / 0.354
                        WHEN envase ILIKE '%473%' THEN litros / 0.473 END), 0) AS latas,
      COALESCE(SUM(litros) FILTER (WHERE envase = 'Barril'), 0) AS litros_schop,
      COUNT(DISTINCT pedido) FILTER (WHERE neto > 0) AS tickets
    FROM base
    GROUP BY producto
  ),
  envases AS (
    SELECT
      CASE WHEN envase = 'Barril' THEN 'Schop'
           WHEN envase ILIKE '%354%' THEN 'Lata 354 ml'
           WHEN envase ILIKE '%473%' THEN 'Lata 473 ml'
           ELSE 'Merch y otros' END AS grupo,
      SUM(neto) AS neto, SUM(litros) AS litros,
      COUNT(DISTINCT pedido) FILTER (WHERE neto > 0) AS tickets
    FROM base GROUP BY 1
  ),
  serie AS (
    SELECT fecha_pedido AS fecha, SUM(neto) AS neto, COUNT(DISTINCT pedido) AS tickets, SUM(litros) AS litros
    FROM base GROUP BY 1
  ),
  -- Hora de la boleta = la de su primera línea con hora
  boletas AS (
    SELECT pedido, MIN(hora) AS hora, SUM(neto) AS neto FROM base GROUP BY pedido
  ),
  por_hora AS (
    SELECT hora, SUM(neto) AS neto, COUNT(*) AS tickets FROM boletas WHERE hora IS NOT NULL GROUP BY hora
  ),
  -- Referencia para un día suelto: el mismo día de la semana en las 8
  -- semanas anteriores (sólo días que abrieron), promedio por hora y total.
  ref_base AS (
    SELECT v.fecha_pedido, v.pedido, v.total_sin_impuesto AS neto,
           EXTRACT(HOUR FROM v.fecha_entrega_hora)::int AS hora
    FROM ventas v
    WHERE p_ini = p_fin
      AND v.nombre_fantasia = 'Cliente PDV'
      AND v.fecha_pedido >= p_ini - 56 AND v.fecha_pedido < p_ini
      AND EXTRACT(ISODOW FROM v.fecha_pedido) = EXTRACT(ISODOW FROM p_ini)
  ),
  ref_dias AS (
    SELECT COUNT(DISTINCT fecha_pedido) AS n FROM ref_base
  ),
  ref_boletas AS (
    SELECT pedido, MIN(hora) AS hora, SUM(neto) AS neto FROM ref_base GROUP BY pedido
  ),
  ref_hora AS (
    SELECT b.hora, SUM(b.neto) / NULLIF((SELECT n FROM ref_dias), 0) AS neto,
           COUNT(*)::numeric / NULLIF((SELECT n FROM ref_dias), 0) AS tickets
    FROM ref_boletas b WHERE b.hora IS NOT NULL GROUP BY b.hora
  )
  SELECT jsonb_build_object(
    'desde', p_ini, 'hasta', p_fin,
    'kpis', public.pdv_kpis(p_ini, p_fin),
    'previo', jsonb_build_object(
      'desde', p_ini - (p_fin - p_ini + 1), 'hasta', p_ini - 1,
      'kpis', public.pdv_kpis(p_ini - (p_fin - p_ini + 1), p_ini - 1)),
    -- Año anterior = 52 semanas atrás (364 días), no la misma fecha: así un
    -- viernes se compara con un viernes, que en un mostrador pesa mucho más
    -- que el día del mes (vie+sáb ≈ la mitad de la semana).
    'anioAnterior', jsonb_build_object(
      'desde', p_ini - 364, 'hasta', p_fin - 364,
      'kpis', public.pdv_kpis(p_ini - 364, p_fin - 364)),
    'productos', COALESCE((SELECT jsonb_agg(jsonb_build_object(
        'producto', producto, 'categoria', categoria, 'neto', neto, 'descuento', descuento,
        'litros', litros, 'latas', latas, 'litrosSchop', litros_schop, 'tickets', tickets)
        ORDER BY neto DESC) FROM productos), '[]'::jsonb),
    'envases', COALESCE((SELECT jsonb_agg(jsonb_build_object(
        'grupo', grupo, 'neto', neto, 'litros', litros, 'tickets', tickets) ORDER BY neto DESC) FROM envases), '[]'::jsonb),
    'serie', COALESCE((SELECT jsonb_agg(jsonb_build_object(
        'fecha', fecha, 'neto', neto, 'tickets', tickets, 'litros', litros) ORDER BY fecha) FROM serie), '[]'::jsonb),
    'porHora', COALESCE((SELECT jsonb_agg(jsonb_build_object(
        'hora', hora, 'neto', neto, 'tickets', tickets) ORDER BY hora) FROM por_hora), '[]'::jsonb),
    'referenciaDia', CASE WHEN p_ini = p_fin THEN jsonb_build_object(
        'dias', (SELECT n FROM ref_dias),
        'neto', (SELECT SUM(neto) / NULLIF((SELECT n FROM ref_dias), 0) FROM ref_base),
        'tickets', (SELECT COUNT(DISTINCT pedido)::numeric / NULLIF((SELECT n FROM ref_dias), 0) FROM ref_base),
        'porHora', COALESCE((SELECT jsonb_agg(jsonb_build_object('hora', hora, 'neto', neto, 'tickets', tickets) ORDER BY hora) FROM ref_hora), '[]'::jsonb)
      ) END,
    'ultimoDiaConVenta', (SELECT MAX(fecha_pedido) FROM ventas WHERE nombre_fantasia = 'Cliente PDV' AND fecha_pedido >= p_fin - 60),
    'ultimaCarga', (SELECT MAX(created_at) FROM ventas WHERE nombre_fantasia = 'Cliente PDV' AND fecha_pedido >= CURRENT_DATE - 10)
  );
$function$;

GRANT EXECUTE ON FUNCTION public.pdv_kpis(date, date) TO authenticated;
GRANT EXECUTE ON FUNCTION public.pdv_resumen(date, date) TO authenticated;
