-- Metas temporada: el Retail también cuenta sus clientes nuevos (Claudio, 2026-12-11).
-- Bajo "Equipo · Semana N" se agregó el mismo resumen con el Retail sumado
-- (ventas, litros y clientes nuevos) y, debajo, lo que aporta el Retail solo.
-- Para el tercer indicador la RPC devuelve ahora `clientes_nuevos`, con la
-- misma regla que plan_metas_avance: cliente nuevo = su PRIMER pedido en toda
-- la historia (lag() por nombre_fantasia, sin reactivación), desde el
-- 1-oct-2026, y ese primer pedido es de la cartera 'Claudio Heufemann'.
--
-- Cambia el tipo de retorno → hay que borrar y recrear la función (y sus grants).

drop function if exists public.plan_metas_retail_aporte(text);

create function public.plan_metas_retail_aporte(p_temporada text)
returns table (
  tipo text,
  n int,
  fecha_inicio date,
  fecha_fin date,
  neto numeric,
  neto_por_entregar numeric,
  litros numeric,
  clientes_nuevos bigint
)
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if not exists (
    select 1 from users u
    where u.is_admin
      and (u.id = auth.uid() or lower(u.email) = lower(auth.jwt() ->> 'email'))
  ) then
    return;
  end if;

  return query
  -- base y pedidos_cliente leen ventas cada una por su cuenta (no un CTE
  -- compartido): compartido, Postgres lo materializa y el join por rango de
  -- fechas pierde el índice (5,5 s en vez de ~0,2 s; el límite es 8 s).
  with base as (
    select v.fecha_pedido, v.total_sin_impuesto, v.fecha_entrega,
           case when v.pedido = 'Devolución' or v.litros < 0 then 0::numeric
                else coalesce(v.litros, 0::numeric) end as litros
    from ventas v
    where v.vendedor_actual = 'Claudio Heufemann'
      and not coalesce(v.cliente_excluido, false)
      and not coalesce(v.producto_excluido, false)
  ), pedidos_cliente as (
    select v.nombre_fantasia as cliente, v.vendedor_actual as vendedor, v.pedido, min(v.fecha_pedido) as fecha
    from ventas v
    where v.nombre_fantasia is not null
      and not coalesce(v.cliente_excluido, false)
      and not coalesce(v.producto_excluido, false)
    group by v.nombre_fantasia, v.vendedor_actual, v.pedido
  ), aperturas as materialized (
    select x.cliente, x.fecha
    from (
      select p.cliente, p.vendedor, p.fecha,
             lag(p.fecha) over (partition by p.cliente order by p.fecha, p.pedido) as fecha_anterior
      from pedidos_cliente p
    ) x
    where x.fecha >= date '2026-10-01' and x.fecha_anterior is null
      and x.vendedor = 'Claudio Heufemann'
  ), semanas as (
    select distinct 'semana'::text as tipo, m.semana as n, m.fecha_inicio, m.fecha_fin
    from plan_metas_semanales m
    where m.temporada = p_temporada
  ), meses as (
    select distinct 'periodo'::text as tipo, p.periodo as n, p.fecha_inicio, p.fecha_fin
    from plan_metas_periodo_avance p
    where p.temporada = p_temporada
  ), cortes as (
    select * from semanas union all select * from meses
  ), venta as (
    select c.tipo, c.n, c.fecha_inicio, c.fecha_fin,
           coalesce(sum(b.total_sin_impuesto), 0::numeric) as neto,
           coalesce(sum(b.total_sin_impuesto) filter (where b.fecha_entrega is null), 0::numeric) as neto_por_entregar,
           round(coalesce(sum(b.litros), 0::numeric), 1) as litros
    from cortes c
    left join base b on b.fecha_pedido >= c.fecha_inicio and b.fecha_pedido <= c.fecha_fin
    group by c.tipo, c.n, c.fecha_inicio, c.fecha_fin
  )
  select v.tipo, v.n, v.fecha_inicio, v.fecha_fin, v.neto, v.neto_por_entregar, v.litros,
         (select count(distinct a.cliente) from aperturas a
           where a.fecha >= v.fecha_inicio and a.fecha <= v.fecha_fin) as clientes_nuevos
  from venta v
  order by v.tipo, v.n;
end;
$$;

revoke all on function public.plan_metas_retail_aporte(text) from public, anon;
grant execute on function public.plan_metas_retail_aporte(text) to authenticated;
