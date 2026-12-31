-- Metas por día (pedido de Claudio, 2026-12-30): poder mirar hoy, ayer o los días
-- que uno marque, no sólo la semana o el mes 24→23.
--
-- Devuelve la venta de cada región/canal DÍA A DÍA en toda la temporada (sólo los
-- días con movimiento, ~2-3 filas por día), con las mismas reglas que
-- plan_metas_avance: fn_fecha_venta decide el día (entregado = día de entrega;
-- pendiente = día del pedido), las devoluciones no restan unidades y cliente nuevo
-- = nunca había comprado. La app suma los días elegidos, así que cambiar de día no
-- vuelve a consultar, y sumar los días de una semana da exactamente la semana.
-- Las unidades van SIN redondear: se redondea al mostrar, no al sumar.
-- La meta del día no va acá: es la de la semana repartida en sus días (dias.ts).

-- Vendedores y Ecommerce. security invoker: la RLS de plan_metas_semanales deja al
-- vendedor sólo sus filas y al admin todas, igual que en las vistas.
create or replace function public.plan_metas_venta_diaria(p_temporada text)
returns table(territorio text, user_id uuid, dia date, neto numeric, neto_por_entregar numeric, litros numeric,
              cajas_kombucha numeric, cajas_cerveza numeric, barriles numeric, clientes_nuevos bigint)
language sql stable set search_path to 'public'
as $function$
  with t as (
    select min(s.fecha_inicio) as ini, max(s.fecha_fin) as fin
    from plan_metas_semanales s where s.temporada = p_temporada
  ), v as materialized (
    select distinct s.territorio, s.user_id, x.vendedor
    from plan_metas_semanales s
    left join users u on u.id = s.user_id
    left join plan_metas_canales c on s.user_id is null and c.territorio = s.territorio
    cross join lateral unnest(coalesce(u.vendedores_erp, c.vendedores_erp)) x(vendedor)
    where s.temporada = p_temporada
  ), base as (
    select b.vendedor_actual, fn_fecha_venta(b.fecha_pedido, b.fecha_entrega, b.entrega_informada) as dia,
           b.total_sin_impuesto, b.fecha_entrega, b.envase, b.categoria_norm,
           case when b.pedido = 'Devolución' or b.litros < 0 then 0::numeric else coalesce(b.litros, 0::numeric) end as litros
    from ventas b, t
    where fn_en_periodo(b.fecha_pedido, b.fecha_entrega, b.entrega_informada, t.ini, t.fin)
      and not coalesce(b.cliente_excluido, false) and not coalesce(b.producto_excluido, false)
  ), venta as (
    select v.territorio, v.user_id, b.dia,
           coalesce(sum(b.total_sin_impuesto), 0) as neto,
           coalesce(sum(b.total_sin_impuesto) filter (where b.fecha_entrega is null), 0) as neto_por_entregar,
           coalesce(sum(b.litros), 0) as litros,
           coalesce(sum(b.litros) filter (where b.categoria_norm = 'Kombucha' and b.envase ilike 'Lata%'), 0) / (24 * 0.354) as cajas_kombucha,
           coalesce(sum(b.litros) filter (where b.categoria_norm = 'Cerveza' and b.envase ilike 'Lata%'), 0) / (24 * 0.473) as cajas_cerveza,
           coalesce(sum(b.litros) filter (where b.categoria_norm = 'Cerveza' and b.envase = 'Barril'), 0) / 30 as barriles
    from v join base b on b.vendedor_actual = v.vendedor
    group by v.territorio, v.user_id, b.dia
  ), pedidos_cliente as (
    select b.nombre_fantasia as cliente, b.vendedor_actual as vendedor, b.pedido,
           min(fn_fecha_venta(b.fecha_pedido, b.fecha_entrega, b.entrega_informada)) as fecha
    from ventas b
    where b.nombre_fantasia is not null
      and not coalesce(b.cliente_excluido, false) and not coalesce(b.producto_excluido, false)
    group by 1, 2, 3
  ), aperturas as materialized (
    select x.cliente, x.vendedor, x.fecha
    from (
      select p.cliente, p.vendedor, p.fecha,
             lag(p.fecha) over (partition by p.cliente order by p.fecha, p.pedido) as fecha_anterior
      from pedidos_cliente p
    ) x, t
    where x.fecha_anterior is null and x.fecha >= t.ini and x.fecha <= t.fin
  ), nuevos as (
    select v.territorio, a.fecha as dia, count(distinct a.cliente) as n
    from v join aperturas a on a.vendedor = v.vendedor
    group by v.territorio, a.fecha
  )
  -- Toda apertura viene de un pedido de ese mismo día, así que siempre hay fila de venta.
  select r.territorio, r.user_id, r.dia, r.neto, r.neto_por_entregar, r.litros,
         r.cajas_kombucha, r.cajas_cerveza, r.barriles, coalesce(n.n, 0)
  from venta r left join nuevos n on n.territorio = r.territorio and n.dia = r.dia
  order by r.dia, r.territorio
$function$;
revoke execute on function public.plan_metas_venta_diaria(text) from public, anon;
grant execute on function public.plan_metas_venta_diaria(text) to authenticated, service_role;

-- Retail (cartera 'Claudio Heufemann'): SÓLO gerencia, como plan_metas_retail_aporte.
-- A quien no es admin no le devuelve nada.
create or replace function public.plan_metas_retail_diario(p_temporada text)
returns table(dia date, neto numeric, neto_por_entregar numeric, litros numeric, clientes_nuevos bigint)
language plpgsql stable security definer set search_path to 'public'
as $function$
begin
  if not exists (
    select 1 from users u
    where u.is_admin
      and (u.id = auth.uid() or lower(u.email) = lower(auth.jwt() ->> 'email'))
  ) then
    return;
  end if;

  return query
  with t as (
    select min(s.fecha_inicio) as ini, max(s.fecha_fin) as fin
    from plan_metas_semanales s where s.temporada = p_temporada
  ), venta as (
    select fn_fecha_venta(b.fecha_pedido, b.fecha_entrega, b.entrega_informada) as d,
           coalesce(sum(b.total_sin_impuesto), 0) as neto,
           coalesce(sum(b.total_sin_impuesto) filter (where b.fecha_entrega is null), 0) as pendiente,
           coalesce(sum(case when b.pedido = 'Devolución' or b.litros < 0 then 0::numeric else coalesce(b.litros, 0::numeric) end), 0) as litros
    from ventas b, t
    where b.vendedor_actual = 'Claudio Heufemann'
      and fn_en_periodo(b.fecha_pedido, b.fecha_entrega, b.entrega_informada, t.ini, t.fin)
      and not coalesce(b.cliente_excluido, false) and not coalesce(b.producto_excluido, false)
    group by 1
  ), pedidos_cliente as (
    select b.nombre_fantasia as cliente, b.vendedor_actual as vendedor, b.pedido,
           min(fn_fecha_venta(b.fecha_pedido, b.fecha_entrega, b.entrega_informada)) as fecha
    from ventas b
    where b.nombre_fantasia is not null
      and not coalesce(b.cliente_excluido, false) and not coalesce(b.producto_excluido, false)
    group by 1, 2, 3
  ), aperturas as materialized (
    select x.cliente, x.fecha
    from (
      select p.cliente, p.vendedor, p.fecha,
             lag(p.fecha) over (partition by p.cliente order by p.fecha, p.pedido) as fecha_anterior
      from pedidos_cliente p
    ) x, t
    where x.fecha_anterior is null and x.vendedor = 'Claudio Heufemann'
      and x.fecha >= t.ini and x.fecha <= t.fin
  )
  select r.d, r.neto, r.pendiente, r.litros,
         (select count(distinct a.cliente) from aperturas a where a.fecha = r.d)
  from venta r
  order by r.d;
end;
$function$;
revoke execute on function public.plan_metas_retail_diario(text) from public, anon;
grant execute on function public.plan_metas_retail_diario(text) to authenticated, service_role;

notify pgrst, 'reload schema';
