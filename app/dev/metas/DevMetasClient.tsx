'use client'

import MetasTemporadaClient from '@/app/ventas/metas-temporada/MetasTemporadaClient'
import type { FilaMeta, RetailCorte } from '@/app/ventas/metas-temporada/tipos'
import { pct } from '@/app/ventas/metas-temporada/tipos'
import { type VentaDia, diasDe, diaSemana } from '@/app/ventas/metas-temporada/dias'

// Datos inventados con montos del tamaño real (millones) para probar anchos.
const HOY = '2026-11-12'

const SEMANAS: [number, string, string][] = [
  [4, '2026-10-19', '2026-10-23'],
  [5, '2026-10-26', '2026-11-01'],
  [6, '2026-11-02', '2026-11-08'],
  [7, '2026-11-09', '2026-11-15'],
  [8, '2026-11-16', '2026-11-22'],
  [9, '2026-11-23', '2026-11-23'],
]
const PERIODOS: [number, string, string, string][] = [
  [1, 'Octubre', '2026-09-24', '2026-10-23'],
  [2, 'Noviembre', '2026-10-24', '2026-11-23'],
  [3, 'Diciembre', '2026-11-24', '2026-12-23'],
]

const VENDEDORES = [
  { userId: 'u-rm', vendedor: 'Yadro', territorio: 'Metropolitana', meta: 3_030_000, avance: [0.9, 0.7, 1.08, 0.52] },
  { userId: 'u-ara', vendedor: 'Marcelo', territorio: 'La Araucanía', meta: 2_510_000, avance: [0.6, 0.55, 0.9, 0.28] },
  { userId: 'u-lagos', vendedor: 'Marion', territorio: 'Los Lagos', meta: 1_850_000, avance: [0.8, 0.4, 0.7, 0.22] },
  { userId: 'u-rios', vendedor: 'Nicol', territorio: 'Los Ríos', meta: 3_140_000, avance: [1.1, 0.5, 0.3, 0.14] },
]

function estadoDe(inicio: string, fin: string): FilaMeta['estado'] {
  return HOY > fin ? 'cerrada' : HOY >= inicio ? 'en_curso' : 'futura'
}

function fila(base: Partial<FilaMeta> & Pick<FilaMeta, 'id' | 'tipo' | 'nombre' | 'corto' | 'semana' | 'fechaInicio' | 'fechaFin' | 'metaNeto' | 'realNeto' | 'userId' | 'vendedor' | 'territorio'>): FilaMeta {
  const metaLitros = Math.round(base.metaNeto / 3380)
  const realLitros = Math.round((base.realNeto / 3380) * 10) / 10
  const estado = estadoDe(base.fechaInicio, base.fechaFin)
  return {
    metaClientes: 4, realClientes: estado === 'futura' ? 0 : 3,
    metaCajasKombucha: 18, metaCajasCerveza: 40, metaBarriles: 9,
    realCajasKombucha: 0, realCajasCerveza: 0, realBarriles: 0,
    realNetoPorEntregar: estado === 'en_curso' ? Math.round(base.realNeto * 0.6) : 0,
    metaLitros, realLitros,
    pctNeto: pct(base.realNeto, base.metaNeto),
    pctLitros: pct(realLitros, metaLitros),
    pctClientes: 75,
    estado,
    semaforo: null,
    ...base,
  }
}

function armarVendedores(): { filas: FilaMeta[]; periodos: FilaMeta[] } {
  let id = 1
  const partes = VENDEDORES.map(v => {
    const filas = SEMANAS.map(([n, ini, fin], i) => {
      const futura = estadoDe(ini, fin) === 'futura'
      const corta = ini === fin
      const meta = corta ? Math.round(v.meta / 5) : v.meta
      return fila({
        id: id++, tipo: 'semana', nombre: `Semana ${n}`, corto: `S${n}`, semana: n,
        fechaInicio: ini, fechaFin: fin, metaNeto: meta,
        realNeto: futura ? 0 : Math.round(meta * (v.avance[i] ?? 0.5)),
        userId: v.userId, vendedor: v.vendedor, territorio: v.territorio,
      })
    })
    const periodos = PERIODOS.map(([n, nombre, ini, fin]) => {
      const meta = v.meta * 4.4
      const futura = estadoDe(ini, fin) === 'futura'
      return fila({
        id: id++, tipo: 'periodo', nombre, corto: nombre.slice(0, 3), semana: n,
        fechaInicio: ini, fechaFin: fin, metaNeto: Math.round(meta),
        realNeto: futura ? 0 : Math.round(meta * (n === 1 ? 0.82 : 0.47)),
        userId: v.userId, vendedor: v.vendedor, territorio: v.territorio,
      })
    })
    return { filas, periodos }
  })
  return { filas: partes.flatMap(p => p.filas), periodos: partes.flatMap(p => p.periodos) }
}

/** La venta de cada semana repartida en sus días hábiles ya transcurridos (martes el doble), para probar "Días". */
function porDia(cortes: { userId: string; fechaInicio: string; fechaFin: string; neto: number }[]): VentaDia[] {
  return cortes.flatMap(c => {
    const dias = diasDe({ desde: c.fechaInicio, hasta: c.fechaFin }).filter(d => d <= HOY && diaSemana(d) < 5)
    const peso = (d: string) => (diaSemana(d) === 1 ? 2 : 1)
    const total = dias.reduce((a, d) => a + peso(d), 0)
    return dias.map(dia => {
      const neto = (c.neto * peso(dia)) / total
      return {
        userId: c.userId, dia, neto, netoPorEntregar: dia >= '2026-11-11' ? neto * 0.6 : 0, litros: neto / 3380,
        clientesNuevos: diaSemana(dia) === 1 ? 1 : 0, cajasKombucha: neto / 90_000, cajasCerveza: neto / 60_000, barriles: neto / 400_000,
      }
    })
  })
}

const RETAIL: RetailCorte[] = [
  { tipo: 'semana', n: 4, fechaInicio: '2026-10-19', fechaFin: '2026-10-23', neto: 1_200_000, netoPorEntregar: 0, litros: 340.2, clientesNuevos: 0 },
  { tipo: 'semana', n: 5, fechaInicio: '2026-10-26', fechaFin: '2026-11-01', neto: 467_896, netoPorEntregar: 0, litros: 135.9, clientesNuevos: 0 },
  { tipo: 'semana', n: 6, fechaInicio: '2026-11-02', fechaFin: '2026-11-08', neto: 5_560_659, netoPorEntregar: 0, litros: 1619.8, clientesNuevos: 1 },
  { tipo: 'semana', n: 7, fechaInicio: '2026-11-09', fechaFin: '2026-11-15', neto: 0, netoPorEntregar: 0, litros: 0, clientesNuevos: 0 },
  { tipo: 'periodo', n: 1, fechaInicio: '2026-09-24', fechaFin: '2026-10-23', neto: 9_800_000, netoPorEntregar: 0, litros: 2900, clientesNuevos: 0 },
  { tipo: 'periodo', n: 2, fechaInicio: '2026-10-24', fechaFin: '2026-11-23', neto: 6_028_555, netoPorEntregar: 0, litros: 1755.7, clientesNuevos: 2 },
]

const { filas: FILAS, periodos: FILAS_PERIODO } = armarVendedores()
const VENTA_DIARIA = porDia(FILAS.map(f => ({ ...f, neto: f.realNeto })))
const RETAIL_DIARIO = porDia(RETAIL.filter(r => r.tipo === 'semana').map(r => ({ ...r, userId: '' })))

export default function DevMetasClient() {
  return (
    <MetasTemporadaClient
      filas={FILAS}
      periodos={FILAS_PERIODO}
      retail={RETAIL}
      ventaDiaria={VENTA_DIARIA}
      retailDiario={RETAIL_DIARIO}
      historialEcommerce={[]}
      esAdmin
      hoy={HOY}
      error={null}
    />
  )
}
