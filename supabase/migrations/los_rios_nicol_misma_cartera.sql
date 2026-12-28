-- Los Ríos es la cartera de Nicol Delgado, con cualquiera de sus nombres
-- (Claudio, 2026-12-28). El ERP la cargó con su correo hasta abr-2026 y después
-- como 'Nicol Delgado'. Mismo arreglo que los_lagos_marion_misma_cartera.sql;
-- la regla equivalente en la app es VENDEDOR_ALIAS (lib/types.ts).
-- No modifica `ventas`.

-- Ciclo de compra y alertas: un cliente con compras bajo ambos nombres salía dos
-- veces (89 clientes), una de ellas con la fecha vieja.
create or replace function public.fn_cartera_vigente(p_vendedor text)
returns text language sql immutable parallel safe
as $$
  select case
    when p_vendedor in ('Los Lagos', 'Marion', 'Transición 1', 'Carlos Urrejola')
      then 'Marion Meza'
    when p_vendedor in ('nicol.delgado@elregresobeer.com', 'Los Rios', 'Los Ríos', 'Transición 2', 'Javier Badilla')
      then 'Nicol Delgado'
    else p_vendedor end
$$;

-- Control Comercial: sin este nombre, su venta caía en "Sin territorio asignado".
update public.territorios_responsables
   set nombres_erp = array_append(nombres_erp, 'Nicol Delgado')
 where territorio = 'Los Ríos' and vigente_hasta is null
   and not ('Nicol Delgado' = any(nombres_erp));
