import { describe, expect, it } from 'vitest'
import { acotar, contarDias, cuandoRango, diasDe, filasPorDia, juntarDias, masDias, moverRango, nombreRango, retailPorDia, type VentaDia } from './dias'
import { acumular, nivelDeSemana, normalizarFila, rangoFechas } from './tipos'

const HOY = '2026-12-30' // miércoles
const semana = (n: number, desde: string, hasta: string, metaNeto: number) => normalizarFila({
  id: n, territorio: 'Los Ríos', user_id: 'u1', vendedor: 'Nicol Delgado', semana: n, fecha_inicio: desde, fecha_fin: hasta,
  meta_neto: metaNeto, meta_litros: 700, meta_clientes_nuevos: 4, estado_semana: 'en_curso',
})
const S15 = semana(15, '2026-12-24', '2026-12-27', 4_000_000) // corta: parte en el corte 23/24
const S16 = semana(16, '2026-12-28', '2027-01-03', 7_000_000)
const venta = (dia: string, neto: number, extra: Partial<VentaDia> = {}): VentaDia => ({
  userId: 'u1', dia, neto, netoPorEntregar: 0, litros: 10, clientesNuevos: 1, cajasKombucha: 1, cajasCerveza: 2, barriles: 0.5, ...extra,
})
const VENTAS = [venta('2026-12-24', 90_000), venta('2026-12-28', 1_500_000), venta('2026-12-29', 1_000_000, { netoPorEntregar: 900_000 })]

describe('fechas', () => {
  it('cruza mes y año', () => {
    expect(masDias('2026-12-31', 1)).toBe('2027-01-01')
    expect(contarDias('2026-12-28', '2027-01-03')).toBe(7)
    expect(diasDe({ desde: '2026-12-30', hasta: '2027-01-01' })).toEqual(['2026-12-30', '2026-12-31', '2027-01-01'])
  })

  it('nombra lo elegido', () => {
    expect(nombreRango({ desde: HOY, hasta: HOY }, HOY)).toBe('Hoy')
    expect(nombreRango({ desde: '2026-12-29', hasta: '2026-12-29' }, HOY)).toBe('Ayer')
    expect(nombreRango({ desde: '2026-12-22', hasta: '2026-12-22' }, HOY)).toBe('Martes')
    expect(nombreRango({ desde: '2026-12-28', hasta: HOY }, HOY)).toBe('3 días')
    expect(cuandoRango({ desde: '2026-12-29', hasta: '2026-12-29' }, HOY)).toBe('ayer')
    expect(cuandoRango({ desde: '2026-12-22', hasta: '2026-12-22' }, HOY)).toBe('el 22 dic')
    expect(cuandoRango({ desde: '2026-12-28', hasta: HOY }, HOY)).toBe('del 28 al 30 dic')
    expect(cuandoRango({ desde: '2026-11-30', hasta: '2026-12-02' }, HOY)).toBe('del 30 nov al 2 dic')
    expect(rangoFechas(HOY, HOY)).toBe('30 dic')
  })

  it('las flechas mueven el bloque completo y no se salen del plan ni de hoy', () => {
    const min = '2026-10-05'
    expect(moverRango({ desde: '2026-12-28', hasta: HOY }, -1, min, HOY)).toEqual({ desde: '2026-12-25', hasta: '2026-12-27' })
    expect(moverRango({ desde: '2026-12-25', hasta: '2026-12-27' }, 1, min, HOY)).toEqual({ desde: '2026-12-28', hasta: HOY })
    expect(moverRango({ desde: HOY, hasta: HOY }, 1, min, HOY)).toBeNull()
    expect(moverRango({ desde: min, hasta: '2026-10-07' }, -1, min, HOY)).toBeNull()
    expect(moverRango({ desde: '2026-10-06', hasta: '2026-10-08' }, -1, min, HOY)).toEqual({ desde: min, hasta: min })
    expect(acotar({ desde: '2026-10-01', hasta: '2026-10-07' }, min, HOY)).toEqual({ desde: min, hasta: '2026-10-07' })
  })
})

describe('metas por día', () => {
  it('la meta del día es la de su semana repartida en sus días', () => {
    const [ayer] = filasPorDia([S15, S16], VENTAS, { desde: '2026-12-29', hasta: '2026-12-29' }, HOY)
    expect(ayer.metaNeto).toBeCloseTo(1_000_000)
    expect(ayer.realNeto).toBe(1_000_000)
    expect(ayer.realNetoPorEntregar).toBe(900_000)
    expect(ayer.pctNeto).toBeCloseTo(100)
    expect(ayer.estado).toBe('cerrada')
  })

  it('los días de una semana suman la semana, y un rango puede cruzar semanas de distinta tasa', () => {
    const r = { desde: S16.fechaInicio, hasta: S16.fechaFin }
    const total = juntarDias(filasPorDia([S15, S16], VENTAS, r, HOY), r, HOY)!
    expect(total.metaNeto).toBeCloseTo(S16.metaNeto)
    expect(total.metaLitros).toBeCloseTo(700)
    expect(total.metaClientes).toBeCloseTo(4)
    expect(total.realNeto).toBe(2_500_000)
    expect(total.realClientes).toBe(2)

    const cruce = { desde: '2026-12-27', hasta: '2026-12-29' }
    const t = juntarDias(filasPorDia([S15, S16], VENTAS, cruce, HOY), cruce, HOY)!
    expect(t.metaNeto).toBeCloseTo(3_000_000)
    expect(t.realNeto).toBe(2_500_000)
    expect(t.nombre).toBe('3 días')
    expect(acumular([t]).realNeto).toBe(2_500_000)
  })

  it('un domingo sin venta no sale en rojo, un martes sin venta sí', () => {
    const [domingo] = filasPorDia([S15, S16], VENTAS, { desde: '2026-12-27', hasta: '2026-12-27' }, HOY)
    expect(nivelDeSemana(domingo)).toBeNull()
    const [martes] = filasPorDia([S15, S16], [], { desde: '2026-12-29', hasta: '2026-12-29' }, HOY)
    expect(nivelDeSemana(martes)).toBe('rojo')
  })

  it('el Retail usa la misma posición que las filas del equipo', () => {
    const r = { desde: '2026-12-28', hasta: HOY }
    expect(retailPorDia(VENTAS, r).map(x => [x.n, x.neto])).toEqual([[1, 1_500_000], [2, 1_000_000], [3, 0]])
  })
})
