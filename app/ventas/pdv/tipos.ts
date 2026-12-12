/**
 * Tipos y utilidades de la sección PDV (/ventas/pdv).
 *
 * El PDV es el mostrador propio (Valdivia). En el informe de ventas del ERP
 * llega como el cliente 'Cliente PDV': cada pedido es una boleta y la hora de
 * entrega es la hora de la venta. Todo lo calcula la función SQL
 * `pdv_resumen` (supabase/migrations/pdv_resumen.sql). Montos en NETO, igual
 * que el resto de Ventas.
 *
 * Va aparte del componente para poder usarse en servidor y cliente sin
 * arrastrar lib/supabase/server al navegador.
 */

export interface PdvKpis {
  neto: number
  descuentos: number
  tickets: number
  litros: number
  latas: number
  litrosSchop: number
  /** Líneas de producto con monto positivo (sin las de descuento) */
  lineas: number
  /** Días con al menos una venta */
  dias: number
}

export interface PdvProducto {
  producto: string
  categoria: string // 'Cerveza' | 'Kombucha' | 'Otros'
  neto: number
  descuento: number
  litros: number
  latas: number
  litrosSchop: number
  tickets: number
}

export interface PdvEnvase {
  grupo: string // 'Schop' | 'Lata 354 ml' | 'Lata 473 ml' | 'Merch y otros'
  neto: number
  litros: number
  tickets: number
}

export interface PdvDia { fecha: string; neto: number; tickets: number; litros: number }
export interface PdvHora { hora: number; neto: number; tickets: number }

export interface PdvResumen {
  desde: string
  hasta: string
  kpis: PdvKpis
  previo: { desde: string; hasta: string; kpis: PdvKpis }
  anioAnterior: { desde: string; hasta: string; kpis: PdvKpis }
  productos: PdvProducto[]
  envases: PdvEnvase[]
  serie: PdvDia[]
  porHora: PdvHora[]
  /** Sólo para un día suelto: promedio del mismo día de semana, 8 semanas atrás */
  referenciaDia: { dias: number; neto: number | null; tickets: number | null; porHora: PdvHora[] } | null
  ultimoDiaConVenta: string | null
  ultimaCarga: string | null
}

export interface PeriodoPdv { id: number; nombre: string; inicio: string; fin: string; activo: boolean }

export type RangoPdv = 'hoy' | 'ayer' | '7d' | '30d' | 'periodo' | 'anio' | 'custom'

export const RANGOS_PDV: { key: Exclude<RangoPdv, 'custom'>; label: string }[] = [
  { key: 'hoy', label: 'Hoy' },
  { key: 'ayer', label: 'Ayer' },
  { key: '7d', label: '7D' },
  { key: '30d', label: '30D' },
  { key: 'periodo', label: 'Período' },
  { key: 'anio', label: 'Año' },
]

/** IVA Chile: el cliente del mostrador paga el bruto (neto × 1,19). */
export const IVA = 1.19

/** Fecha de hoy (YYYY-MM-DD) en Chile, no en UTC. */
export function hoyChile(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Santiago' }).format(new Date())
}

export function sumarDias(fecha: string, n: number): string {
  const d = new Date(fecha + 'T12:00:00Z')
  d.setUTCDate(d.getUTCDate() + n)
  return d.toISOString().slice(0, 10)
}

/** Fechas de un rango relativo, contadas desde `hoy` (inclusive). */
export function fechasRango(key: Exclude<RangoPdv, 'periodo' | 'custom'>, hoy: string): { desde: string; hasta: string } {
  switch (key) {
    case 'hoy': return { desde: hoy, hasta: hoy }
    case 'ayer': { const a = sumarDias(hoy, -1); return { desde: a, hasta: a } }
    case '7d': return { desde: sumarDias(hoy, -6), hasta: hoy }
    case '30d': return { desde: sumarDias(hoy, -29), hasta: hoy }
    case 'anio': return { desde: `${hoy.slice(0, 4)}-01-01`, hasta: hoy }
  }
}

export const esFechaISO = (s: string | null | undefined): s is string => !!s && /^\d{4}-\d{2}-\d{2}$/.test(s)
