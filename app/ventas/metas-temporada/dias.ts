import { type FilaMeta, type FilaVista, type RetailCorte, fechaCorta, num, pct, userIdDe } from './tipos'

/**
 * Metas por día (Claudio, 2026-12-30): ver hoy, ayer o los días que uno marque.
 *
 * La venta viene ya sumada por día (RPC plan_metas_venta_diaria, una fila por
 * región/canal y día con movimiento), así que cambiar de día no consulta nada.
 * La meta de un día es la de su semana repartida en partes iguales entre los días
 * CALENDARIO de esa semana — la misma tasa diaria con que está armado el plan y
 * con que se calcula la "meta a la fecha". Por eso los días de una semana suman
 * exactamente la semana.
 */
export interface RangoDias {
  /** 'YYYY-MM-DD', ambos inclusive. */
  desde: string
  hasta: string
}

export interface VentaDia {
  userId: string
  dia: string
  neto: number
  netoPorEntregar: number
  litros: number
  clientesNuevos: number
  cajasKombucha: number
  cajasCerveza: number
  barriles: number
}

/** Sirve para las dos RPC diarias; la del Retail no trae región ni cajas. */
export function normalizarVentaDia(r: FilaVista): VentaDia {
  return {
    userId: userIdDe(r),
    dia: String(r.dia),
    neto: num(r.neto),
    netoPorEntregar: num(r.neto_por_entregar),
    litros: num(r.litros),
    clientesNuevos: num(r.clientes_nuevos),
    cajasKombucha: num(r.cajas_kombucha),
    cajasCerveza: num(r.cajas_cerveza),
    barriles: num(r.barriles),
  }
}

// ── Fechas (siempre texto YYYY-MM-DD: nada depende de la zona del teléfono) ──

const MS_DIA = 86_400_000
const aUTC = (iso: string) => Date.parse(`${iso}T00:00:00Z`)

export const masDias = (iso: string, n: number) => new Date(aUTC(iso) + n * MS_DIA).toISOString().slice(0, 10)
/** Cuántos días hay entre dos fechas, contando ambas. */
export const contarDias = (desde: string, hasta: string) => Math.round((aUTC(hasta) - aUTC(desde)) / MS_DIA) + 1
export const diasDe = ({ desde, hasta }: RangoDias) =>
  Array.from({ length: Math.max(0, contarDias(desde, hasta)) }, (_, i) => masDias(desde, i))

/** 0 = lunes … 6 = domingo. */
export const diaSemana = (iso: string) => (new Date(aUTC(iso)).getUTCDay() + 6) % 7
const DIAS_LARGOS = ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo']
const DIAS_CORTOS = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom']

export const ordenar = (a: string, b: string): RangoDias => (a <= b ? { desde: a, hasta: b } : { desde: b, hasta: a })

/** Deja el rango dentro de [min, max]; si quedó entero afuera, el borde más cercano. */
export function acotar({ desde, hasta }: RangoDias, min: string, max: string): RangoDias {
  const dentro = (d: string) => (d < min ? min : d > max ? max : d)
  return { desde: dentro(desde), hasta: dentro(hasta) }
}

/** El bloque de igual largo inmediatamente antes (-1) o después (+1); null si ya no queda ninguno. */
export function moverRango({ desde, hasta }: RangoDias, hacia: -1 | 1, min: string, max: string): RangoDias | null {
  const n = contarDias(desde, hasta)
  if (hacia < 0) return desde <= min ? null : acotar({ desde: masDias(desde, -n), hasta: masDias(desde, -1) }, min, max)
  return hasta >= max ? null : acotar({ desde: masDias(hasta, 1), hasta: masDias(hasta, n) }, min, max)
}

/** "Hoy" · "Ayer" · "Martes" · "3 días" */
export function nombreRango({ desde, hasta }: RangoDias, hoy: string) {
  if (desde !== hasta) return `${contarDias(desde, hasta)} días`
  if (desde === hoy) return 'Hoy'
  if (desde === masDias(hoy, -1)) return 'Ayer'
  return DIAS_LARGOS[diaSemana(desde)]
}

/** Para usar dentro de una frase: "hoy" · "ayer" · "el 22 dic" · "del 28 al 30 dic". */
export function cuandoRango({ desde, hasta }: RangoDias, hoy: string) {
  if (desde === hasta) {
    const nombre = nombreRango({ desde, hasta }, hoy)
    return nombre === 'Hoy' || nombre === 'Ayer' ? nombre.toLowerCase() : `el ${fechaCorta(desde)}`
  }
  const inicio = desde.slice(0, 7) === hasta.slice(0, 7) ? String(Number(desde.slice(8))) : fechaCorta(desde)
  return `del ${inicio} al ${fechaCorta(hasta)}`
}

// ── Filas de Metas a partir de los días ──────────────────────────────────────

const estadoDe = (hasta: string, hoy: string): FilaMeta['estado'] => (hasta >= hoy ? 'en_curso' : 'cerrada')

/** Una fila por día del rango para UN vendedor o canal (`semana` = posición en el rango, desde 1). */
export function filasPorDia(semanas: FilaMeta[], ventas: VentaDia[], rango: RangoDias, hoy: string): FilaMeta[] {
  const base = semanas[0]
  if (!base) return []
  const venta = new Map(ventas.map(v => [v.dia, v]))
  return diasDe(rango).map((dia, i) => {
    const s = semanas.find(x => x.fechaInicio <= dia && dia <= x.fechaFin)
    const parte = s ? 1 / contarDias(s.fechaInicio, s.fechaFin) : 0
    const v = venta.get(dia)
    return conPct({
      ...base,
      id: 1_000_000 + i, // no choca con los id del plan
      tipo: 'dias',
      nombre: nombreRango({ desde: dia, hasta: dia }, hoy),
      corto: DIAS_CORTOS[diaSemana(dia)],
      semana: i + 1,
      fechaInicio: dia,
      fechaFin: dia,
      metaNeto: (s?.metaNeto ?? 0) * parte,
      metaLitros: (s?.metaLitros ?? 0) * parte,
      metaClientes: (s?.metaClientes ?? 0) * parte,
      metaCajasKombucha: (s?.metaCajasKombucha ?? 0) * parte,
      metaCajasCerveza: (s?.metaCajasCerveza ?? 0) * parte,
      metaBarriles: (s?.metaBarriles ?? 0) * parte,
      realNeto: v?.neto ?? 0,
      realNetoPorEntregar: v?.netoPorEntregar ?? 0,
      realLitros: v?.litros ?? 0,
      realClientes: v?.clientesNuevos ?? 0,
      realCajasKombucha: v?.cajasKombucha ?? 0,
      realCajasCerveza: v?.cajasCerveza ?? 0,
      realBarriles: v?.barriles ?? 0,
      estado: estadoDe(dia, hoy),
      semaforo: null,
    })
  })
}

const SUMABLES = [
  'metaNeto', 'metaLitros', 'metaClientes', 'metaCajasKombucha', 'metaCajasCerveza', 'metaBarriles',
  'realNeto', 'realNetoPorEntregar', 'realLitros', 'realClientes', 'realCajasKombucha', 'realCajasCerveza', 'realBarriles',
] as const

/** Los días elegidos sumados en una sola fila, para tratarla igual que una semana o un mes. */
export function juntarDias(dias: FilaMeta[], rango: RangoDias, hoy: string): FilaMeta | null {
  if (!dias.length) return null
  const total: FilaMeta = {
    ...dias[0],
    id: 999_999,
    nombre: nombreRango(rango, hoy),
    corto: rango.desde === rango.hasta ? rango.desde : `${rango.desde}-al-${rango.hasta}`,
    semana: 0,
    fechaInicio: rango.desde,
    fechaFin: rango.hasta,
    estado: estadoDe(rango.hasta, hoy),
  }
  for (const k of SUMABLES) total[k] = dias.reduce((a, d) => a + d[k], 0)
  return conPct(total)
}

const conPct = (f: FilaMeta): FilaMeta => ({
  ...f,
  pctNeto: pct(f.realNeto, f.metaNeto),
  pctLitros: pct(f.realLitros, f.metaLitros),
  pctClientes: pct(f.realClientes, f.metaClientes),
})

/** Venta del Retail por día, con la misma posición `n` que filasPorDia. Sólo gerencia. */
export function retailPorDia(ventas: VentaDia[], rango: RangoDias): RetailCorte[] {
  const venta = new Map(ventas.map(v => [v.dia, v]))
  return diasDe(rango).map((dia, i) => {
    const v = venta.get(dia)
    return {
      tipo: 'dias', n: i + 1, fechaInicio: dia, fechaFin: dia,
      neto: v?.neto ?? 0, netoPorEntregar: v?.netoPorEntregar ?? 0, litros: v?.litros ?? 0, clientesNuevos: v?.clientesNuevos ?? 0,
    }
  })
}
