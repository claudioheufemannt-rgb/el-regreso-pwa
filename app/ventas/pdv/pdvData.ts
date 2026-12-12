import type { SupabaseClient } from '@supabase/supabase-js'
import type { PdvResumen, PeriodoPdv } from './tipos'

/**
 * Datos de la sección PDV. Sólo servidor (la usan la página y
 * GET /api/ventas/pdv). Una sola llamada a `pdv_resumen` trae todo el rango
 * con sus dos comparaciones (rango anterior de igual largo y mismo tramo un
 * año antes) — ver supabase/migrations/pdv_resumen.sql.
 */
export async function getPdvResumen(supabase: SupabaseClient, desde: string, hasta: string): Promise<PdvResumen> {
  const { data, error } = await supabase.rpc('pdv_resumen', { p_ini: desde, p_fin: hasta })
  if (error) throw new Error(error.message)
  return data as PdvResumen
}

/** Últimos períodos de venta 24→23 (tabla `periodos`), el en curso primero. */
export async function getPeriodosPdv(supabase: SupabaseClient, hoy: string, cuantos = 13): Promise<PeriodoPdv[]> {
  const { data } = await supabase
    .from('periodos')
    .select('id, nombre, fecha_inicio, fecha_fin, activo')
    .lte('fecha_inicio', hoy)
    .order('fecha_inicio', { ascending: false })
    .limit(cuantos)
  return (data ?? []).map(p => ({
    id: Number(p.id), nombre: String(p.nombre),
    inicio: String(p.fecha_inicio), fin: String(p.fecha_fin), activo: !!p.activo,
  }))
}
