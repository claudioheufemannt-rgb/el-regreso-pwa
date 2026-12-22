-- Ecommerce como canal del plan de metas (pedido de Claudio, 2026-12-22):
-- $3.000.000 netos por cada mes 24→23, todos los meses, sumando a la meta del
-- área y mostrado bajo las regiones. No tiene vendedor: sus filas van con
-- user_id NULL, así la RLS de plan_metas_semanales las muestra sólo a admins y
-- ningún vendedor las ve en su meta. Venta = ventas.vendedor_actual 'OnLine'
-- (ya venía del ERP desde abril de 2025).

create table if not exists public.plan_metas_canales (
  territorio     text primary key,
  vendedores_erp text[] not null,
  meta_mensual   numeric not null check (meta_mensual >= 0)
);
comment on table public.plan_metas_canales is
  'Canales sin vendedor del plan de metas. meta_mensual rige todos los meses 24→23 del año.';
alter table public.plan_metas_canales enable row level security;
revoke all on public.plan_metas_canales from anon;
create policy plan_metas_canales_admin on public.plan_metas_canales
  for all to authenticated using (auth_es_admin()) with check (auth_es_admin());
grant select on public.plan_metas_canales to agente_lector;
create policy agente_lector_select on public.plan_metas_canales
  for select to agente_lector using (true);

insert into public.plan_metas_canales values ('Ecommerce', array['OnLine'], 3000000);

alter table public.plan_metas_semanales alter column user_id drop not null;
create unique index if not exists plan_metas_semanales_canal_semana_key
  on public.plan_metas_semanales (temporada, territorio, semana) where user_id is null;

-- Las vistas unían con users (inner): ahora un canal toma nombre y vendedores
-- ERP de plan_metas_canales. Se parchea la definición vigente, con control de
-- que cada reemplazo calce, para no reescribir a mano ~150 líneas.
do $$
declare d text; n text;
begin
  d := pg_get_viewdef('public.plan_metas_avance'::regclass);
  n := replace(d, 'JOIN users u ON ((u.id = m_1.user_id))',
    'LEFT JOIN users u ON ((u.id = m_1.user_id))) LEFT JOIN plan_metas_canales c ON ((m_1.user_id IS NULL) AND (c.territorio = m_1.territorio))');
  if n = d then raise exception 'plan_metas_avance: no calza el join'; end if;
  d := n; n := regexp_replace(d, 'u\.nombre,', 'COALESCE(u.nombre, c.territorio) AS nombre,');
  if n = d then raise exception 'plan_metas_avance: no calza nombre'; end if;
  d := n; n := regexp_replace(d, 'u\.vendedores_erp', 'COALESCE(u.vendedores_erp, c.vendedores_erp) AS vendedores_erp');
  if n = d then raise exception 'plan_metas_avance: no calza vendedores_erp'; end if;
  n := replace(n, '(plan_metas_semanales m_1', '((plan_metas_semanales m_1');
  execute 'create or replace view public.plan_metas_avance with (security_invoker = true) as ' || n;

  d := pg_get_viewdef('public.plan_metas_periodo_avance'::regclass);
  n := replace(d, 'JOIN users u ON ((u.id = p_1.user_id))',
    'LEFT JOIN users u ON ((u.id = p_1.user_id))) LEFT JOIN plan_metas_canales c ON ((p_1.user_id IS NULL) AND (c.territorio = p_1.territorio))');
  if n = d then raise exception 'plan_metas_periodo_avance: no calza el join'; end if;
  n := replace(n, '(per p_1', '((per p_1');
  d := n; n := regexp_replace(d, 'u\.nombre,', 'COALESCE(u.nombre, c.territorio) AS nombre,');
  if n = d then raise exception 'plan_metas_periodo_avance: no calza nombre'; end if;
  d := n; n := regexp_replace(d, 'u\.vendedores_erp', 'COALESCE(u.vendedores_erp, c.vendedores_erp) AS vendedores_erp');
  if n = d then raise exception 'plan_metas_periodo_avance: no calza vendedores_erp'; end if;
  execute 'create or replace view public.plan_metas_periodo_avance with (security_invoker = true) as ' || n;

  -- Detalle de clientes del canal: mismo cuerpo que el de los vendedores.
  d := pg_get_functiondef('public.plan_metas_detalle_clientes(uuid,date,date)'::regprocedure);
  n := replace(d, 'plan_metas_detalle_clientes(p_user_id uuid,', 'plan_metas_canal_detalle_clientes(p_canal text,');
  if n = d then raise exception 'detalle: no calza la firma'; end if;
  d := n; n := replace(d, 'select vendedores_erp from users where id = p_user_id',
                          'select vendedores_erp from plan_metas_canales where territorio = p_canal');
  if n = d then raise exception 'detalle: no calza el origen'; end if;
  execute n;
end $$;
revoke execute on function public.plan_metas_canal_detalle_clientes(text, date, date) from public, anon;
grant execute on function public.plan_metas_canal_detalle_clientes(text, date, date) to authenticated, service_role;

-- Metas semanales: cada mes suma EXACTO meta_mensual, repartido por los días
-- del plan en ese mes (redondeo acumulado). Sin meta de litros ni de clientes.
insert into public.plan_metas_semanales
  (temporada, territorio, user_id, semana, fecha_inicio, fecha_fin,
   meta_neto, meta_cajas_kombucha, meta_cajas_cerveza, meta_barriles, meta_clientes_nuevos)
select temporada, territorio, null, semana, fecha_inicio, fecha_fin,
       round(meta_mensual * hasta / total) - round(meta_mensual * (hasta - dias) / total), 0, 0, 0, 0
from (
  select s.*, c.territorio, c.meta_mensual,
         sum(s.dias) over (partition by s.temporada, s.mes order by s.semana)::numeric as hasta,
         sum(s.dias) over (partition by s.temporada, s.mes)::numeric as total
  from (select distinct temporada, semana, fecha_inicio, fecha_fin,
               fecha_fin - fecha_inicio + 1 as dias, periodo_comercial(fecha_inicio) as mes
        from public.plan_metas_semanales where temporada = '2026-2027' and user_id is not null) s
  cross join public.plan_metas_canales c
) x;

-- Historial completo del canal, mes 24→23 a mes, contra su meta mensual.
-- Sigue solo después de marzo: no depende de la temporada cargada.
create or replace function public.plan_metas_canal_historial(p_canal text)
returns table(mes date, fecha_inicio date, fecha_fin date, meta_neto numeric,
              neto numeric, litros numeric, pedidos bigint, clientes bigint)
language sql stable set search_path to 'public'
as $function$
  with c as (
    select vendedores_erp, meta_mensual from plan_metas_canales where territorio = p_canal
  ), v as (
    select periodo_comercial(v.fecha_pedido) as mes, v.total_sin_impuesto, v.pedido, v.nombre_fantasia,
           case when v.pedido = 'Devolución' or v.litros < 0 then 0::numeric else coalesce(v.litros, 0) end as litros
    from ventas v, c
    where v.vendedor_actual = any (c.vendedores_erp)
      and not coalesce(v.cliente_excluido, false) and not coalesce(v.producto_excluido, false)
  ), meses as (
    select g::date as mes
    from generate_series((select min(v.mes) from v)::timestamp,
                         periodo_comercial((now() at time zone 'America/Santiago')::date)::timestamp, interval '1 month') g
  )
  select m.mes, (m.mes - interval '1 month' + interval '23 days')::date, (m.mes + interval '22 days')::date,
         c.meta_mensual, coalesce(sum(v.total_sin_impuesto), 0), round(coalesce(sum(v.litros), 0), 1),
         count(distinct v.pedido) filter (where v.pedido is distinct from 'Devolución'), count(distinct v.nombre_fantasia)
  from meses m cross join c left join v on v.mes = m.mes
  group by m.mes, c.meta_mensual
  order by m.mes desc
$function$;
revoke execute on function public.plan_metas_canal_historial(text) from public, anon;
grant execute on function public.plan_metas_canal_historial(text) to authenticated, service_role;

-- Control Comercial: mismo nombre de canal en toda la app.
update public.territorios_responsables set territorio = 'Ecommerce' where territorio = 'Online Nacional';
refresh materialized view public.mv_clientes_estado;
