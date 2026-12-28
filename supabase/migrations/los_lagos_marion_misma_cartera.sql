-- Los Lagos y Marion son la misma vendedora (Claudio, 2026-12-28).
-- El ERP carga la cartera de la Región de los Lagos con dos nombres a la vez.
-- En la app lo unifica VENDEDOR_ALIAS (lib/types.ts); esto es lo equivalente en
-- SQL para lo que agrupa por vendedor dentro de la base. No modifica `ventas`.

create or replace function public.fn_cartera_vigente(p_vendedor text)
returns text language sql immutable parallel safe
as $$
  select case when p_vendedor in ('Los Lagos', 'Marion', 'Transición 1', 'Carlos Urrejola')
              then 'Marion Meza' else p_vendedor end
$$;

-- Control Comercial: que el nombre completo también caiga en Los Lagos.
update public.territorios_responsables
   set nombres_erp = array_append(nombres_erp, 'Marion Meza')
 where territorio = 'Los Lagos' and vigente_hasta is null
   and not ('Marion Meza' = any(nombres_erp));

-- Ciclo de compra y alertas: client_metrics_calc saca una fila por (cliente,
-- vendedor), así que un cliente con compras bajo ambos nombres salía dos veces,
-- una de ellas como "crítico" con la fecha vieja. Sólo cambia de dónde sale
-- vendedor_actual en el primer CTE; el resto de la vista queda igual.
do $$
declare
  v_def   text := pg_get_viewdef('public.client_metrics_calc'::regclass);
  v_nueva text;
begin
  if v_def like '%fn_cartera_vigente%' then return; end if;
  v_nueva := regexp_replace(v_def,
    '(SELECT DISTINCT v\.nombre_fantasia,\s+)v\.vendedor_actual,',
    '\1fn_cartera_vigente(v.vendedor_actual) AS vendedor_actual,');
  if v_nueva = v_def then
    raise exception 'client_metrics_calc cambió: revisar el primer CTE a mano';
  end if;
  execute 'create or replace view public.client_metrics_calc as ' || v_nueva;
end $$;
