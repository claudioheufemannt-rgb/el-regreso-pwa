import { describe, expect, it } from 'vitest'
import { resumirPagadoCiclo, type FilaPagadoCiclo } from '../administracion/pagadoPorCiclo'
import { filtroVendedor } from '../agente/alcance'
import type { ContextoConsulta } from '../agente/consultas/_base'
import { carteraBuscada, etiquetaVendedor, nombresErpDe, vendedorCanonico, VENDEDORES_AREA_VENTAS_ERP, VENDEDORES_SCOPE } from '../types'

// El ERP carga la Región de los Lagos con dos nombres a la vez: 'Los Lagos' y 'Marion'.
describe('Los Lagos y Marion son la misma cartera', () => {
  it('los dos nombres resuelven a la misma cartera y etiqueta', () => {
    for (const n of ['Los Lagos', 'Marion', 'Marion Meza']) {
      expect(vendedorCanonico(n)).toBe('Marion Meza')
      expect(etiquetaVendedor(n)).toBe('Región de los Lagos')
      expect(VENDEDORES_AREA_VENTAS_ERP).toContain(n)
      expect(VENDEDORES_SCOPE).toContain(n)
    }
  })

  it('buscar por cualquiera de los nombres trae toda la cartera', () => {
    for (const t of ['Los Lagos', 'los lagos', 'Marion', 'marion meza', 'Región de los Lagos', 'lagos']) {
      expect(carteraBuscada(t)).toBe('Marion Meza')
    }
    expect(nombresErpDe('Marion Meza')).toEqual(expect.arrayContaining(['Marion Meza', 'Marion', 'Los Lagos']))
  })

  it('un texto ambiguo, vacío o desconocido no elige cartera', () => {
    for (const t of ['Región', 'Los', '', null, 'Douglas']) expect(carteraBuscada(t)).toBeNull()
  })

  it('no mezcla las otras carteras', () => {
    expect(carteraBuscada('Los Ríos')).toBe('Nicol Delgado')
    expect(carteraBuscada('Marcelo')).toBe('Marcelo Diaz')
    expect(carteraBuscada('Yadro')).toBe('Yadro Fabijancic')
  })

  it('el asistente filtra la cartera completa', () => {
    const ctx = { alcance: null } as unknown as ContextoConsulta
    for (const pedido of ['Los Lagos', 'Marion']) {
      const f = filtroVendedor(ctx, pedido)
      expect(f('Los Lagos')).toBe(true)
      expect(f('Marion')).toBe(true)
      expect(f('Nicol Delgado')).toBe(false)
    }
  })

  it('lo pagado por ciclo sale en una sola fila, sin contar dos veces al cliente', () => {
    const fila = (vendedor: string, cliente: string, litros: number): FilaPagadoCiclo =>
      ({ ciclo: '2026-12-01', vendedor, cliente, estado: 'pagada', facturas: 1, litros, neto: litros * 1000 })
    const r = resumirPagadoCiclo([
      fila('Los Lagos', '481 Climbers', 10), fila('Marion', '481 Climbers', 5), fila('Marion', 'Hotel Haase', 20),
    ], '2026-12-01')
    expect(r.vendedores).toHaveLength(1)
    expect(r.vendedores[0]).toMatchObject({ vendedor: 'Marion Meza', clientes: 2 })
    expect(r.vendedores[0].litros.pagada).toBe(35)
  })
})

// Mismo caso en Los Ríos: el correo de Nicol (hasta abr-2026) y su nombre.
describe('Los Ríos es la cartera de Nicol, con cualquiera de sus nombres', () => {
  it('todos sus nombres resuelven a la misma cartera y entran en los alcances', () => {
    for (const n of ['Nicol Delgado', 'nicol.delgado@elregresobeer.com', 'Los Rios', 'Los Ríos']) {
      expect(vendedorCanonico(n)).toBe('Nicol Delgado')
      expect(etiquetaVendedor(n)).toBe('Región de los Ríos')
      expect(VENDEDORES_AREA_VENTAS_ERP).toContain(n)
      expect(VENDEDORES_SCOPE).toContain(n)
    }
  })

  it('ningún nombre del ERP queda en dos grupos a la vez', () => {
    expect(new Set(VENDEDORES_SCOPE).size).toBe(VENDEDORES_SCOPE.length)
  })
})
