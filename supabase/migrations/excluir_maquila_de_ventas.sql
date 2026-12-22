-- Pedido de Claudio (22-dic-2026): la maquila ("Litros Maquila", "Latas
-- Finales") es otra línea de negocio y no se cuenta en la app.
-- Todo lo comercial la excluye. Administración/Finanzas (ingresos_por_ciclo*,
-- cobros, caja) la conserva: es plata que sí se factura y se cobra.
-- Misma lista que PRODUCTOS_MAQUILA en lib/cobranza.ts.

create or replace function public._es_maquila(producto text)
 returns boolean language sql immutable parallel safe
as $f$
  select lower(btrim(coalesce(producto, ''))) in ('litros maquila', 'latas finales')
$f$;

create or replace function public._excluir_producto(producto text)
 returns boolean language sql immutable parallel safe
as $f$
  select producto is not null and (
    position('tour' in lower(producto)) > 0
    or position('degustaci' in lower(producto)) > 0
    or lower(btrim(producto)) in ('litros maquila', 'latas finales')
  )
$f$;

-- Funciones que no pasaban por _excluir_producto (o, en Finanzas, que deben
-- seguir contando la maquila). Falla entera si algún patrón ya no calza.
do $do$
declare
  c record; p record; d text; n int;
begin
  for c in select * from (values
    (array['fn_clientes_activos','fn_clientes_consolidacion','fn_clientes_cross_selling','fn_clientes_nuevos_lista',
           'fn_clientes_oportunidad_kombucha','fn_clientes_perdidos_lista','fn_clientes_reactivados','fn_equipo_margen',
           'fn_equipo_resumen','fn_resumen_ejecutivo','fn_serie_clientes','fn_serie_equipo','fn_serie_periodos','fn_ventas_agregadas'],
     'not public.fn_es_cliente_excluido(v.nombre_fantasia)',
     'not public.fn_es_cliente_excluido(v.nombre_fantasia) and not public._es_maquila(v.producto)'),
    (array['ventas_detalle_clientes_por_producto','ventas_margen','get_categoria_potencial'],
     'NOT v.cliente_excluido', 'NOT v.cliente_excluido AND NOT public._es_maquila(v.producto)'),
    (array['ventas_pedidos_entregados_cliente','ventas_pedidos_pendientes_cliente','ventas_pedidos_sin_informar_cliente'],
     'v.nombre_fantasia = p_cliente', 'v.nombre_fantasia = p_cliente AND NOT public._es_maquila(v.producto)'),
    (array['ventas_pedido_productos'], 'WHERE pedido = p_pedido', 'WHERE pedido = p_pedido AND NOT public._es_maquila(producto)'),
    (array['actividad_reciente'], 'AND v.nombre_fantasia IS NOT NULL', 'AND v.nombre_fantasia IS NOT NULL AND NOT public._es_maquila(v.producto)'),
    (array['actualizar_predicciones'], 'NOT _excluir_cliente(v.nombre_fantasia)', 'NOT _excluir_cliente(v.nombre_fantasia) AND NOT public._es_maquila(v.producto)'),
    (array['ingresos_por_ciclo','ingresos_por_ciclo_cliente'], 'not v.producto_excluido', '(not v.producto_excluido or public._es_maquila(v.producto))')
  ) t(fns, viejo, nuevo) loop
    n := 0;
    for p in select oid from pg_proc where pronamespace = 'public'::regnamespace and proname = any(c.fns) loop
      d := pg_get_functiondef(p.oid);
      n := n + 1;
      if position('_es_maquila' in d) > 0 then continue; end if;
      if position(c.viejo in d) = 0 then raise exception 'Patrón no encontrado en %', p.oid::regprocedure; end if;
      execute replace(d, c.viejo, c.nuevo);
    end loop;
    if n < cardinality(c.fns) then raise exception 'Faltan funciones de %', c.fns; end if;
  end loop;
end $do$;

-- Ciclo de compra / scores: una maquila no es una compra del cliente.
do $do$
declare vista text; d text; o text;
begin
  foreach vista in array array['client_metrics_calc'] loop
    d := pg_get_viewdef(('public.' || vista)::regclass);
    if position('_es_maquila' in d) > 0 then continue; end if;
    if position('(NOT _excluir_cliente(v.nombre_fantasia))' in d) = 0 then raise exception 'Patrón no encontrado en %', vista; end if;
    select ' with (' || array_to_string(reloptions, ', ') || ')' into o from pg_class where oid = ('public.' || vista)::regclass;
    execute 'create or replace view public.' || vista || coalesce(o, '') || ' as ' ||
      replace(d, '(NOT _excluir_cliente(v.nombre_fantasia))', '(NOT _excluir_cliente(v.nombre_fantasia)) AND (NOT _es_maquila(v.producto))');
  end loop;
end $do$;

-- producto_excluido es columna generada y guardada: recalcular las filas viejas.
update public.ventas set producto = producto
 where public._es_maquila(producto) and not producto_excluido;

refresh materialized view public.client_metrics_cache;
refresh materialized view public.mv_clientes_estado;
refresh materialized view public.client_scores;
