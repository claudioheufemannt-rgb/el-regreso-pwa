-- LA VENTA CUENTA CUANDO SE ENTREGA (decisión de Claudio, 28-dic-2026: "Sí, en todo").
--
-- Problema: diciembre 2026 (24-nov a 23-dic) salía en 12.402,8 L / $41.482.087 en la
-- app y el equipo tenía 13.183,8 L / $44.111.171. La app contaba por fecha de PEDIDO;
-- el equipo (y el ERP) por fecha de ENTREGA. Once pedidos tomados en noviembre y
-- entregados en diciembre hacían la diferencia.
--
-- Regla única desde ahora, en Ventas, Metas y Comisión:
--   · Entregado  → cuenta en el día en que SE ENTREGÓ (fecha_entrega).
--   · Pendiente  → cuenta en el período comercial EN CURSO (24→23) hasta que se
--                  entregue. Un período cerrado queda sólo con lo entregado.
--   · Sin informar (19 líneas antiguas sin estado de entrega) → fecha del pedido.
--
-- Reemplaza a pendientes_suman_por_fecha_pedido.sql (17-nov-2026). Lo pendiente
-- sigue sumando, como se pidió entonces; cambia a qué período pertenece.
--
-- La app sigue llamando con p_por_entrega=false: esa rama ES esta regla, y
-- litros/revenue ya traen lo pendiente adentro.
--
-- Control Comercial tiene su propia regla (fn_venta_fecha_reconocida: igual, pero sin
-- contar lo pendiente) y no se toca.

-- ── 1. La regla, en un solo lugar ───────────────────────────────────────────

-- Primer día del período comercial que contiene hoy (hora de Chile).
create or replace function public.fn_inicio_periodo_vigente()
returns date language sql stable parallel safe
as $$
  select (date_trunc('month', ((now() at time zone 'America/Santiago')::date - 23)::timestamp) + interval '23 days')::date
$$;

create or replace function public.fn_fecha_venta(p_fecha_pedido date, p_fecha_entrega date, p_entrega_informada boolean)
returns date language sql stable parallel safe
as $$
  select case
    when p_fecha_entrega is not null then p_fecha_entrega
    when p_entrega_informada then greatest(p_fecha_pedido, public.fn_inicio_periodo_vigente())
    else p_fecha_pedido
  end
$$;

-- Lo mismo que "fn_fecha_venta(...) between p_ini and p_fin", escrito para que
-- Postgres pueda usar el índice de fecha_entrega.
create or replace function public.fn_en_periodo(p_fecha_pedido date, p_fecha_entrega date, p_entrega_informada boolean, p_ini date, p_fin date)
returns boolean language sql stable parallel safe
as $$
  select (p_fecha_entrega >= p_ini and p_fecha_entrega <= p_fin)
      or (p_fecha_entrega is null
          and case when p_entrega_informada then greatest(p_fecha_pedido, public.fn_inicio_periodo_vigente()) else p_fecha_pedido end >= p_ini
          and case when p_entrega_informada then greatest(p_fecha_pedido, public.fn_inicio_periodo_vigente()) else p_fecha_pedido end <= p_fin)
$$;

-- Columna calculada para la API: .select('fecha_venta').gte('fecha_venta', ...)
create or replace function public.fecha_venta(v public.ventas)
returns date language sql stable parallel safe
as $$
  select public.fn_fecha_venta(v.fecha_pedido, v.fecha_entrega, v.entrega_informada)
$$;

create index if not exists idx_ventas_entrega_no_excluida on public.ventas (fecha_entrega)
  where not cliente_excluido and not producto_excluido;

-- ── 2. Funciones de Ventas, Comisión y Metas ────────────────────────────────
do $$
declare
  f record; def text; nueva text; faltan text := ''; n int := 0;
  fv  constant text := 'public.fn_fecha_venta(v.fecha_pedido, v.fecha_entrega, v.entrega_informada)';
  enp constant text := 'public.fn_en_periodo(v.fecha_pedido, v.fecha_entrega, v.entrega_informada, p_ini, p_fin)';
begin
  for f in
    select p.oid, p.proname, p.oid::regprocedure::text as firma
    from pg_proc p
    where p.pronamespace = 'public'::regnamespace and p.prokind = 'f'
      and (
        (p.proname ~ '^ventas_' and pg_get_function_arguments(p.oid) ~ 'p_por_entrega')
        or p.proname in (
          'ventas_entregas_periodo', 'ventas_entregas_por_vendedor', 'ventas_clientes_por_entregar',
          'ventas_pedidos_pendientes_cliente', 'ventas_pedidos_por_estado', 'ventas_pedidos_sin_informar_cliente',
          'ventas_historico_mensual', 'ventas_pareto', 'ventas_margen',
          'comision_gerente_cartera', 'comision_gerente_por_cliente', 'comision_gerente_por_entregar',
          'comision_gerente_por_producto', 'comision_vendedor_por_canal', 'comision_vendedor_cartera',
          'comision_vendedor_aperturas',
          'plan_metas_detalle_clientes', 'plan_metas_canal_detalle_clientes', 'plan_metas_retail_detalle_clientes',
          'plan_metas_canal_historial', 'plan_metas_retail_aporte',
          'streamdeck_resumen_ventas', 'resumen_litros_deck')
      )
  loop
    def := pg_get_functiondef(f.oid);
    nueva := regexp_replace(def, 'v\.fecha_pedido >= p_ini and v\.fecha_pedido <= p_fin', enp, 'gi');

    if f.proname = 'ventas_serie_diaria' then
      nueva := replace(nueva, 'ELSE v.fecha_pedido END', 'ELSE ' || fv || ' END');
    elsif f.proname in ('ventas_detalle_clientes', 'ventas_detalle_clientes_por_vendedor',
                        'ventas_detalle_clientes_por_producto', 'ventas_productos_vendidos') then
      -- "Última compra": la fecha real (entrega, o pedido si sigue pendiente).
      nueva := regexp_replace(nueva, 'else ([vb])\.fecha_pedido end', 'else coalesce(\1.fecha_entrega, \1.fecha_pedido) end', 'gi');
    elsif f.proname in ('ventas_historico_mensual', 'ventas_pareto', 'ventas_margen') then
      nueva := replace(nueva, ', v.fecha_pedido)', ', ' || fv || ')');
    elsif f.proname = 'comision_gerente_cartera' then
      nueva := replace(nueva, 'v.fecha_pedido > p_fin - 90 and v.fecha_pedido <= p_fin',
                              replace(enp, 'p_ini, p_fin', 'p_fin - 89, p_fin'));
    elsif f.proname = 'comision_vendedor_aperturas' then
      nueva := replace(nueva, 'v.fecha_pedido as fecha', fv || ' as fecha');
    elsif f.proname in ('plan_metas_detalle_clientes', 'plan_metas_canal_detalle_clientes', 'plan_metas_retail_detalle_clientes') then
      nueva := replace(nueva, 'select v.vendedor_actual, v.fecha_pedido,', 'select v.vendedor_actual, v.fecha_pedido, ' || fv || ' as fecha_venta,');
      nueva := replace(nueva, 'min(b.fecha_pedido) as fecha', 'min(b.fecha_venta) as fecha');
      nueva := replace(nueva, 'b.fecha_pedido >= p_desde and b.fecha_pedido <= p_hasta', 'b.fecha_venta >= p_desde and b.fecha_venta <= p_hasta');
      if nueva !~ 'as fecha_venta,' or nueva !~ 'min\(b\.fecha_venta\)' or nueva !~ 'b\.fecha_venta >= p_desde' then
        faltan := faltan || ' ' || f.firma;
      end if;
    elsif f.proname = 'plan_metas_canal_historial' then
      nueva := replace(nueva, 'periodo_comercial(v.fecha_pedido)', 'periodo_comercial(' || fv || ')');
    elsif f.proname = 'plan_metas_retail_aporte' then
      nueva := replace(nueva, 'select v.fecha_pedido, v.total_sin_impuesto, v.fecha_entrega,', 'select v.fecha_pedido, v.entrega_informada, v.total_sin_impuesto, v.fecha_entrega,');
      nueva := replace(nueva, 'min(v.fecha_pedido) as fecha', 'min(' || fv || ') as fecha');
      nueva := replace(nueva, 'b.fecha_pedido >= c.fecha_inicio and b.fecha_pedido <= c.fecha_fin',
                              'public.fn_en_periodo(b.fecha_pedido, b.fecha_entrega, b.entrega_informada, c.fecha_inicio, c.fecha_fin)');
      if nueva !~ 'v\.entrega_informada, v\.total' or nueva !~ 'min\(public\.fn_fecha_venta' or nueva !~ 'fn_en_periodo\(b\.' then
        faltan := faltan || ' ' || f.firma;
      end if;
    elsif f.proname = 'streamdeck_resumen_ventas' then
      nueva := regexp_replace(nueva, 'where fecha_pedido between per\.fecha_inicio and per\.fecha_fin(\s+and not coalesce\(producto_excluido)',
                              'where public.fn_en_periodo(fecha_pedido, fecha_entrega, entrega_informada, per.fecha_inicio, per.fecha_fin)\1');
    elsif f.proname = 'resumen_litros_deck' then
      nueva := replace(nueva, 'select v.fecha_pedido, v.litros,', 'select ' || fv || ' as fecha_venta, v.litros,');
      nueva := replace(nueva, 'where v.fecha_pedido >= ini.temporada',
                              'where public.fn_en_periodo(v.fecha_pedido, v.fecha_entrega, v.entrega_informada, ini.temporada, ''infinity''::date)');
      nueva := replace(nueva, 'and fecha_pedido >= ini.ciclo', 'and fecha_venta >= ini.ciclo');
      if nueva ~ '[^.]fecha_pedido >= ' or nueva !~ 'fecha_venta >= ini\.ciclo' then faltan := faltan || ' ' || f.firma; end if;
    end if;

    if nueva = def then
      -- Si ya se aplicó antes, no es un error.
      if def !~ 'fn_en_periodo|fn_fecha_venta' then faltan := faltan || ' ' || f.firma; end if;
    else
      execute nueva;
      n := n + 1;
    end if;
  end loop;
  if faltan <> '' then raise exception 'No se pudo cambiar la regla en:%', faltan; end if;
  raise notice 'Funciones cambiadas: %', n;
end $$;

-- ── 3. Vistas de Metas de temporada (por semana y por período) ──────────────
do $$
declare
  v text; def text; nueva text;
begin
  foreach v in array array['plan_metas_avance', 'plan_metas_periodo_avance'] loop
    def := pg_get_viewdef(('public.' || v)::regclass);
    if def ~ 'fecha_venta' then continue; end if;
    nueva := regexp_replace(def, 'v\.fecha_pedido,', 'v.fecha_pedido, public.fn_fecha_venta(v.fecha_pedido, v.fecha_entrega, v.entrega_informada) AS fecha_venta,');
    nueva := replace(nueva, 'min(base.fecha_pedido)', 'min(base.fecha_venta)');
    nueva := regexp_replace(nueva, 'b\.fecha_pedido (>=|<=)', 'b.fecha_venta \1', 'g');
    if nueva !~ 'AS fecha_venta,' or nueva !~ 'min\(base\.fecha_venta\)' or nueva !~ 'b\.fecha_venta >=' or nueva !~ 'b\.fecha_venta <=' then
      raise exception 'No se pudo cambiar la regla en la vista %', v;
    end if;
    execute format('create or replace view public.%I with (security_invoker = true) as %s', v, nueva);
  end loop;
end $$;

notify pgrst, 'reload schema';

-- ── 4. Asistente de datos: puede usar la misma regla en sus consultas ───────
do $$
declare def text; nueva text;
begin
  def := pg_get_functiondef('agente.consultar(text, integer)'::regprocedure);
  if def !~ 'fn_fecha_venta' then
    nueva := replace(def, '''_excluir_cliente_finanzas'']', '''_excluir_cliente_finanzas'',''fn_fecha_venta'']');
    if nueva = def then raise exception 'No se encontró la lista de funciones permitidas del asistente'; end if;
    execute nueva;
  end if;
end $$;

update public.agente_memoria
   set contenido = replace(contenido, 'Siempre filtrar por rango de fecha_pedido y agregar',
     'Para cuánto se vendió, filtrar siempre por fn_fecha_venta(fecha_pedido, fecha_entrega, entrega_informada): lo entregado cuenta el día de entrega y lo pendiente en el período en curso. Agregar')
 where fuente = 'semilla' and contenido like '%Siempre filtrar por rango de fecha_pedido y agregar%';
