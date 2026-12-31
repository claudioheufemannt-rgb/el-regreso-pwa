'use client'

import { useState } from 'react'
import { CalendarDays, ChevronDown, ChevronLeft, ChevronRight } from 'lucide-react'
import { fechaCorta, nombreMes, rangoFechas } from './tipos'
import { type RangoDias, acotar, contarDias, diaSemana, masDias, moverRango, nombreRango, ordenar } from './dias'

/** Lo que necesita el selector de días; vive en Corte.dias (ui.tsx). */
export interface CorteDias {
  rango: RangoDias
  onRango: (r: RangoDias) => void
  /** Primer y último día que se pueden mirar: inicio del plan y hoy. */
  min: string
  max: string
  hoy: string
}

export function Flecha({ label, disabled, onClick, children }: { label: string; disabled: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      aria-label={label}
      disabled={disabled}
      onClick={onClick}
      className="flex size-[40px] shrink-0 items-center justify-center rounded-[9px] text-[var(--cc-ink)] hover:bg-white/70 disabled:opacity-30 disabled:hover:bg-transparent"
    >
      {children}
    </button>
  )
}

/** [desde, hasta] en días hacia atrás desde hoy. */
const ATAJOS = [
  { texto: 'Hoy', desde: 0, hasta: 0 },
  { texto: 'Ayer', desde: 1, hasta: 1 },
  { texto: 'Últimos 3 días', desde: 2, hasta: 0 },
  { texto: 'Últimos 7 días', desde: 6, hasta: 0 },
]

/**
 * ‹ 📅 Ayer · 29 dic ⌄ ›   (Hoy) (Ayer) (Últimos 3 días) (Últimos 7 días)
 * Las flechas mueven el bloque completo (3 días → los 3 anteriores). Al tocar el
 * rótulo se abre el calendario: un toque = ese día, un segundo toque = hasta ahí.
 */
export default function SelectorDias({ dias }: { dias: CorteDias }) {
  const { rango, onRango, min, max, hoy } = dias
  const [abierto, setAbierto] = useState(false)
  const antes = moverRango(rango, -1, min, max)
  const despues = moverRango(rango, 1, min, max)
  const bloque = rango.desde === rango.hasta ? 'Día' : 'Días'

  const elegir = (r: RangoDias, cerrar: boolean) => {
    onRango(r)
    if (cerrar) setAbierto(false)
  }

  return (
    <>
      <div className="flex min-w-[240px] flex-1 items-center rounded-[12px] bg-[#EEEAE2] p-1 md:flex-none">
        <Flecha label={`${bloque} anterior${bloque === 'Días' ? 'es' : ''}`} disabled={!antes} onClick={() => antes && elegir(antes, true)}>
          <ChevronLeft size={18} />
        </Flecha>
        <button
          type="button"
          onClick={() => setAbierto(!abierto)}
          aria-expanded={abierto}
          aria-label={`Elegir días. Viendo ${nombreRango(rango, hoy)}, ${rangoFechas(rango.desde, rango.hasta)}`}
          className="flex min-h-[40px] min-w-0 flex-1 items-center justify-center gap-1.5 rounded-[9px] bg-white px-2 text-[14px] font-bold tabular-nums text-[var(--cc-ink)] shadow-[0_1px_2px_rgba(17,13,9,0.12)] md:w-[250px] md:flex-none"
        >
          <CalendarDays size={15} className="shrink-0 text-[var(--cc-gold)]" />
          <span className="truncate">
            {nombreRango(rango, hoy)}
            <span className="font-medium text-[var(--cc-ink-2)]"> · {rangoFechas(rango.desde, rango.hasta)}</span>
          </span>
          <ChevronDown size={15} className={`shrink-0 text-[var(--cc-ink-2)] transition-transform duration-200 ${abierto ? 'rotate-180' : ''}`} />
        </button>
        <Flecha label={`${bloque} siguiente${bloque === 'Días' ? 's' : ''}`} disabled={!despues} onClick={() => despues && elegir(despues, true)}>
          <ChevronRight size={18} />
        </Flecha>
      </div>

      <div className="flex basis-full flex-wrap gap-1.5">
        {ATAJOS.map(a => {
          const r = { desde: masDias(hoy, -a.desde), hasta: masDias(hoy, -a.hasta) }
          if (r.hasta > max || r.hasta < min) return null
          const acotado = acotar(r, min, max)
          const activo = acotado.desde === rango.desde && acotado.hasta === rango.hasta
          return (
            <button
              key={a.texto}
              type="button"
              aria-pressed={activo}
              onClick={() => elegir(acotado, true)}
              className={`min-h-[40px] whitespace-nowrap rounded-full border px-3 text-[13px] font-bold ${
                activo
                  ? 'border-[var(--cc-gold)] bg-[var(--cc-gold-soft)] text-[var(--m-oro-texto)]'
                  : 'border-[var(--cc-line)] text-[var(--cc-ink-2)] hover:bg-[var(--cc-card-2)] hover:text-[var(--cc-ink)]'
              }`}
            >
              {a.texto}
            </button>
          )
        })}
      </div>

      {abierto && <Calendario dias={dias} onElegir={elegir} onCerrar={() => setAbierto(false)} />}

      <p className="basis-full text-[13px] font-medium text-[var(--cc-ink-2)]">
        La meta de cada día es la de su semana repartida en partes iguales. Lo entregado cuenta el día de la entrega; lo pendiente, el día del pedido.
      </p>
    </>
  )
}

function Calendario({
  dias: { rango, min, max, hoy }, onElegir, onCerrar,
}: {
  dias: CorteDias; onElegir: (r: RangoDias, cerrar: boolean) => void; onCerrar: () => void
}) {
  /** Primer día tocado: el siguiente toque cierra el rango. */
  const [ancla, setAncla] = useState<string | null>(null)
  const [mes, setMes] = useState(rango.hasta.slice(0, 7))

  const primero = `${mes}-01`
  const mesAnterior = masDias(primero, -1).slice(0, 7)
  const mesSiguiente = masDias(primero, 31).slice(0, 7)
  const largo = contarDias(primero, masDias(`${mesSiguiente}-01`, -1))
  const n = contarDias(rango.desde, rango.hasta)

  const tocar = (dia: string) => {
    if (ancla) onElegir(ordenar(ancla, dia), true)
    else {
      setAncla(dia)
      onElegir({ desde: dia, hasta: dia }, false)
    }
  }

  return (
    <div className="w-full max-w-[380px] rounded-[14px] border border-[var(--cc-line)] bg-white p-3 shadow-[0_6px_20px_rgba(17,13,9,0.10)]">
      <div className="mb-1 flex items-center justify-between">
        <Flecha label="Mes anterior" disabled={mesAnterior < min.slice(0, 7)} onClick={() => setMes(mesAnterior)}>
          <ChevronLeft size={18} />
        </Flecha>
        <p className="text-[15px] font-bold text-[var(--cc-ink)]">{nombreMes(mes)}</p>
        <Flecha label="Mes siguiente" disabled={mesSiguiente > max.slice(0, 7)} onClick={() => setMes(mesSiguiente)}>
          <ChevronRight size={18} />
        </Flecha>
      </div>

      <div className="grid grid-cols-7 gap-y-1">
        {['L', 'M', 'M', 'J', 'V', 'S', 'D'].map((d, i) => (
          <span key={i} aria-hidden className="pb-1 text-center text-[12px] font-semibold text-[var(--cc-ink-3)]">{d}</span>
        ))}
        {Array.from({ length: largo }, (_, i) => {
          const dia = masDias(primero, i)
          const fuera = dia < min || dia > max
          const borde = dia === rango.desde || dia === rango.hasta
          const dentro = rango.desde <= dia && dia <= rango.hasta
          return (
            <button
              key={dia}
              type="button"
              disabled={fuera}
              onClick={() => tocar(dia)}
              aria-pressed={dentro}
              aria-label={`${fechaCorta(dia)}${dia === hoy ? ', hoy' : ''}`}
              style={i === 0 ? { gridColumnStart: diaSemana(primero) + 1 } : undefined}
              // Colores por clase, no inline (ver Pestana en MetasTemporadaClient).
              className={`flex min-h-[44px] items-center justify-center text-[14px] tabular-nums ${
                borde
                  ? 'rounded-[10px] bg-[var(--cc-ink)] font-bold text-[var(--cc-on-gold)]'
                  : dentro
                    ? 'bg-[var(--cc-gold-soft)] font-bold text-[var(--cc-ink)]'
                    : fuera
                      ? 'font-medium text-[var(--cc-ink-3)] opacity-40'
                      : `rounded-[10px] font-medium hover:bg-[var(--cc-card-2)] ${dia === hoy ? 'font-bold text-[var(--m-oro-texto)]' : 'text-[var(--cc-ink)]'}`
              }`}
            >
              {i + 1}
            </button>
          )
        })}
      </div>

      <div className="mt-2 flex items-center justify-between gap-3 border-t border-[var(--cc-line-soft)] pt-2">
        <p className="text-[13px] font-medium text-[var(--cc-ink-2)]">
          {ancla
            ? <>Toca otro día para marcar <strong className="font-bold text-[var(--cc-ink)]">hasta ahí</strong></>
            : n > 1 ? <>{n} días marcados. Toca uno para empezar de nuevo</> : <>Toca un día, o el primero y el último</>}
        </p>
        <button
          type="button"
          onClick={onCerrar}
          className="min-h-[40px] shrink-0 rounded-[10px] px-3 text-[14px] font-bold text-[var(--m-oro-texto)] hover:bg-[var(--cc-gold-soft)]"
        >
          Listo
        </button>
      </div>
    </div>
  )
}
