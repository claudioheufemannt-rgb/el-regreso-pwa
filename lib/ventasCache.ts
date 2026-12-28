import { createServerClient } from '@supabase/ssr'
import { SUPABASE_URL, SUPABASE_ANON_KEY } from '@/lib/supabase/config'
import { esClienteExcluido } from '@/lib/types'

// Cliente SIN cookies → para llamadas server-side sin auth
function anonClient() {
  return createServerClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
    cookies: { getAll: () => [], setAll: () => {} },
  })
}

export type VentaRangoRow = {
  vendedor_actual: string
  litros: number | null
  total_sin_impuesto: number | null
  categoria_negocio: string | null
  categoria_producto: string | null
  producto: string | null
  envase: string | null
  /** Día en que cuenta la venta: entrega, o período en curso si está pendiente. */
  fecha_venta: string
  nombre_fantasia: string | null
  pedido: string | null
  provincia: string | null
}

const COLS = 'vendedor_actual,litros,total_sin_impuesto,categoria_negocio,categoria_producto,producto,envase,fecha_venta,nombre_fantasia,pedido,provincia'

/**
 * Ventas de un rango de fechas (TODOS los vendedores), llamada directa sin caché.
 * Usa `fecha_venta` (columna calculada en SQL), la misma regla de /ventas y Comisión.
 * Garantiza que los datos siempre estén actualizados tras un upload de Excel.
 */
export async function getVentasRango(ini: string, fin: string): Promise<VentaRangoRow[]> {
  const supabase = anonClient()
  const rows: VentaRangoRow[] = []
  let off = 0
  const PAGE = 1000
  while (true) {
    const { data } = await supabase
      .from('ventas')
      .select(COLS)
      // Sin tours ni maquila: no son venta (ver _excluir_producto en SQL).
      .eq('producto_excluido', false)
      .gte('fecha_venta', ini)
      .lte('fecha_venta', fin)
      .order('id', { ascending: true })
      .range(off, off + PAGE - 1)
    if (!data || data.length === 0) break
    rows.push(...(data as VentaRangoRow[]))
    if (data.length < PAGE) break
    off += PAGE
  }
  return rows.filter(r => !esClienteExcluido(r.nombre_fantasia))
}
