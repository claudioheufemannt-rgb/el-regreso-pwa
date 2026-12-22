'use client'

import { type MesCanal, clp, litros, entero, pct, rangoFechas, nombreMesCanal } from './tipos'
import { BarraNivel, PctNivel, Titulo } from './ui'

/**
 * Todas las ventas del canal desde la primera, por mes 24→23 y contra su meta
 * mensual (pedido de Claudio, 2026-12-22: "subir las ventas históricas igual").
 */
export default function HistorialCanal({ meses, hoy }: { meses: MesCanal[]; hoy: string }) {
  if (meses.length === 0) return null
  const total = meses.reduce(
    (a, m) => ({ neto: a.neto + m.neto, litros: a.litros + m.litros, pedidos: a.pedidos + m.pedidos }),
    { neto: 0, litros: 0, pedidos: 0 },
  )
  const primero = meses[meses.length - 1]
  return (
    <section className="mt-5 border-t border-[var(--cc-line)] pb-5 pt-5">
      <Titulo>Historial de ventas</Titulo>
      <p className="-mt-1 mb-3 text-[14px] font-medium tabular-nums text-[var(--cc-ink-2)]">
        Desde {nombreMesCanal(primero).toLowerCase()}:{' '}
        <strong className="font-bold text-[var(--cc-ink)]">{clp(total.neto)}</strong> netos ·{' '}
        <span className="whitespace-nowrap">{entero(total.pedidos)} pedidos</span> ·{' '}
        <span className="whitespace-nowrap">{litros(total.litros)} L</span>. Meta de {clp(meses[0].metaNeto)} por mes.
      </p>
      <ul className="border-t border-[var(--cc-line)]">
        {meses.map(m => {
          const p = pct(m.neto, m.metaNeto)
          return (
            <li
              key={m.mes}
              className="grid grid-cols-[minmax(0,1fr)_96px] items-center gap-x-4 gap-y-1.5 border-b border-[var(--cc-line-soft)] px-1 py-2.5 md:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)_110px_minmax(0,1.2fr)_52px] md:px-3"
            >
              <span className="min-w-0">
                <span className="block text-[15px] font-bold text-[var(--cc-ink)]">{nombreMesCanal(m)}</span>
                <span className="block text-[12px] font-medium text-[var(--cc-ink-2)]">
                  {rangoFechas(m.fechaInicio, m.fechaFin)}{m.fechaInicio <= hoy && hoy <= m.fechaFin && ' · En curso'}
                </span>
              </span>
              <span className="text-right text-[13px] font-medium tabular-nums text-[var(--cc-ink-2)] max-md:hidden">
                {entero(m.pedidos)} {m.pedidos === 1 ? 'pedido' : 'pedidos'} · {litros(m.litros)} L
              </span>
              <span className="text-right text-[15px] font-bold tabular-nums text-[var(--cc-ink)]">{clp(m.neto)}</span>
              <span className="max-md:col-span-1"><BarraNivel valor={p} alto={7} /></span>
              <PctNivel valor={p} className="text-right text-[14px]" />
              <span className="col-span-2 text-[12px] font-medium tabular-nums text-[var(--cc-ink-2)] md:hidden">
                {entero(m.pedidos)} {m.pedidos === 1 ? 'pedido' : 'pedidos'} · {litros(m.litros)} L
              </span>
            </li>
          )
        })}
      </ul>
    </section>
  )
}
