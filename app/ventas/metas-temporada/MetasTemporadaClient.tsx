'use client'

import { useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'
import { ArrowLeft, RefreshCw } from 'lucide-react'
import { type FilaMeta, type Escala, type RetailCorte, type MesCanal, semanaInicial, esCanal } from './tipos'
import { type RangoDias, type VentaDia, acotar, filasPorDia, juntarDias, retailPorDia } from './dias'
import VistaVendedor, { SinMetas } from './VistaVendedor'
import VistaEquipo, { type VendedorPlan } from './VistaEquipo'
import HistorialCanal from './HistorialCanal'
import { etiquetaVendedor, nombreCorto } from '@/lib/types'

const EQUIPO = '__equipo__'

/**
 * Metas · temporada oct 2026 – mar 2027. Pantalla CLARA (pedido explícito,
 * mockup de referencia): reutiliza los tokens --cc-* de Control Comercial
 * (.cc-root[data-theme="light"]) y .tw-spacing para que funcione el spacing
 * de Tailwind (ver globals.css). El resto de Ventas sigue oscuro.
 */
export default function MetasTemporadaClient({
  filas, periodos, retail, ventaDiaria, retailDiario, historialEcommerce, esAdmin, hoy, error,
}: {
  filas: FilaMeta[]; periodos: FilaMeta[]; retail: RetailCorte[]
  /** Venta día a día de la temporada; null = no se pudo cargar. */
  ventaDiaria: VentaDia[] | null; retailDiario: VentaDia[] | null
  historialEcommerce: MesCanal[]; esAdmin: boolean; hoy: string; error: string | null
}) {
  const router = useRouter()
  const [elegido, setElegido] = useState<string>(EQUIPO)
  // Escala (semana / período 24→23) y lo elegido en cada una. Vive acá (no en
  // cada vista) para que al pasar de "Equipo" a un vendedor se siga mirando lo mismo.
  const [escala, setEscala] = useState<Escala>('semana')
  const [elegidaPor, setElegidaPor] = useState<Record<Escala, number>>(() => ({
    semana: semanaInicial(filas),
    periodo: semanaInicial(periodos),
    dias: 0, // en días manda `rango`
  }))
  // Días que se pueden mirar: desde que parte el plan hasta hoy (o su último día).
  const min = filas.reduce((a, f) => (f.fechaInicio < a ? f.fechaInicio : a), hoy)
  const fin = filas.reduce((a, f) => (f.fechaFin > a ? f.fechaFin : a), min)
  const max = hoy < fin ? hoy : fin
  const [rango, setRango] = useState<RangoDias>(() => acotar({ desde: hoy, hasta: hoy }, min, max))
  const corte = {
    escala,
    onEscala: setEscala,
    valor: elegidaPor[escala],
    onValor: (n: number) => setElegidaPor(prev => ({ ...prev, [escala]: n })),
    dias: { rango, onRango: setRango, min, max, hoy },
  }

  const vendedores: VendedorPlan[] = useMemo(() => {
    const porUsuario = new Map<string, VendedorPlan>()
    for (const f of filas) {
      const v = porUsuario.get(f.userId) ?? { userId: f.userId, vendedor: f.vendedor, territorio: f.territorio, filas: [], periodos: [], dias: [], seleccion: null }
      v.filas.push(f)
      porUsuario.set(f.userId, v)
    }
    for (const p of periodos) porUsuario.get(p.userId)?.periodos.push(p)
    for (const v of porUsuario.values()) {
      v.dias = filasPorDia(v.filas, (ventaDiaria ?? []).filter(d => d.userId === v.userId), rango, hoy)
      v.seleccion = juntarDias(v.dias, rango, hoy)
    }
    return [...porUsuario.values()].sort((a, b) =>
      // Los canales van después de las regiones.
      Number(esCanal(a.userId)) - Number(esCanal(b.userId)) || a.vendedor.localeCompare(b.vendedor, 'es'))
  }, [filas, periodos, ventaDiaria, rango, hoy])
  const retailDias = useMemo(() => (esAdmin && retailDiario ? retailPorDia(retailDiario, rango) : []), [esAdmin, retailDiario, rango])
  // Sin la venta diaria todo saldría en $0: mejor decirlo que mostrar un cero falso.
  const sinDias = escala === 'dias' && (!ventaDiaria || (esAdmin && !retailDiario))

  const seleccionado = esAdmin ? vendedores.find(v => v.userId === elegido) ?? null : vendedores[0] ?? null

  const elegir = (id: string) => {
    setElegido(id)
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  let contexto: React.ReactNode = null
  const canales = vendedores.filter(v => esCanal(v.userId))
  if (esAdmin && seleccionado && esCanal(seleccionado.userId)) {
    contexto = <><strong className="font-semibold text-[var(--cc-ink)]">{seleccionado.territorio}</strong> · canal que suma a la meta del área</>
  } else if (esAdmin && seleccionado) {
    contexto = <>Viendo lo mismo que ve <strong className="font-semibold text-[var(--cc-ink)]">{etiquetaVendedor(seleccionado.vendedor)}</strong> · {seleccionado.territorio}</>
  } else if (esAdmin && vendedores.length) {
    contexto = <>Vista del equipo · {vendedores.length - canales.length} regiones{canales.map(c => ` + ${c.territorio}`)}</>
  } else if (seleccionado) {
    contexto = <><strong className="font-semibold text-[var(--cc-ink)]">{etiquetaVendedor(seleccionado.vendedor)}</strong> · {seleccionado.territorio}</>
  }

  let contenido: React.ReactNode
  if (error || sinDias) {
    contenido = (
      <div className="flex flex-col items-center px-6 py-14 text-center">
        <p className="text-[15px] font-semibold text-[var(--cc-ink)]">{error ? 'No se pudieron cargar las metas' : 'No se pudo cargar la venta por día'}</p>
        <p className="mt-1 text-[12px] text-[var(--cc-ink-2)]">{error ?? 'La semana y el mes sí están disponibles.'}</p>
        <button
          type="button"
          onClick={() => router.refresh()}
          className="mt-4 inline-flex min-h-[44px] items-center gap-2 rounded-[10px] bg-[var(--cc-gold)] px-5 text-[13px] font-semibold text-white"
        >
          <RefreshCw size={15} /> Reintentar
        </button>
        {!error && (
          <button type="button" onClick={() => setEscala('semana')} className="mt-2 min-h-[44px] px-5 text-[13px] font-bold text-[var(--m-oro-texto)]">
            Ver la semana
          </button>
        )}
      </div>
    )
  } else if (!esAdmin) {
    contenido = <VistaVendedor filas={filas} periodos={periodos} dias={seleccionado?.dias ?? []} seleccion={seleccionado?.seleccion ?? null} hoy={hoy} corte={corte} />
  } else if (seleccionado) {
    contenido = (
      <>
        <VistaVendedor
          key={seleccionado.userId}
          filas={seleccionado.filas} periodos={seleccionado.periodos} dias={seleccionado.dias} seleccion={seleccionado.seleccion}
          hoy={hoy} corte={corte}
        />
        {esCanal(seleccionado.userId) && <HistorialCanal meses={historialEcommerce} hoy={hoy} />}
      </>
    )
  } else if (vendedores.length) {
    contenido = <VistaEquipo vendedores={vendedores} retail={retail} retailDias={retailDias} hoy={hoy} corte={corte} onElegir={elegir} />
  } else {
    contenido = <SinMetas />
  }

  return (
    <div className="cc-root tw-spacing metas-claro w-full px-4 pt-1 md:px-6 lg:px-8 lg:pt-4" data-theme="light">
      <div className="mx-auto w-full max-w-[1400px]">
        <header className="pb-4">
          <button
            type="button"
            onClick={() => router.push('/')}
            className="-ml-1 inline-flex min-h-[40px] items-center gap-1.5 px-1 text-[14px] font-semibold text-[var(--cc-ink-2)] hover:text-[var(--cc-ink)]"
          >
            <ArrowLeft size={15} /> Volver
          </button>

          <h1 className="mt-1 flex min-w-0 items-baseline gap-3">
            <span className="text-[30px] font-bold leading-none tracking-[-0.03em] text-[var(--cc-ink)] md:text-[34px]">Metas</span>
            <span className="truncate text-[16px] font-medium text-[var(--cc-ink-2)]">Temporada 2026–27</span>
          </h1>

          {/* Selector centrado y protagonista (pedido: arriba a la derecha quedaba escondido) */}
          {esAdmin && vendedores.length > 0 && (
            <div className="mt-5 flex justify-center">
              <div
                role="tablist"
                aria-label="Ver metas de"
                // Móvil: las pestañas pasan a 2 filas en vez de cortar "Metrop…".
                className="flex w-full flex-wrap gap-0.5 rounded-[14px] bg-[#EEEAE2] p-1 md:w-auto md:flex-nowrap md:gap-1"
              >
                <Pestana activa={!seleccionado} onClick={() => elegir(EQUIPO)}>Equipo</Pestana>
                {vendedores.map(v => (
                  <Pestana key={v.userId} activa={seleccionado?.userId === v.userId} onClick={() => elegir(v.userId)}>
                    {nombreCorto(v.vendedor)}
                  </Pestana>
                ))}
              </div>
            </div>
          )}
          {contexto && (
            <p className={`mt-3 truncate text-[14px] font-medium text-[var(--cc-ink-2)] ${esAdmin ? 'text-center' : ''}`}>{contexto}</p>
          )}
        </header>

        <div className="border-t border-[var(--cc-line)] pt-5">{contenido}</div>
      </div>
    </div>
  )
}

function Pestana({ activa, onClick, children }: { activa: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      role="tab"
      aria-selected={activa}
      onClick={onClick}
      // Colores por clase, no inline: las reglas de contraste de [data-theme="light"]
      // (globals.css) reescriben cualquier `color:#FFFFFF` inline y el texto activo
      // quedaba oscuro sobre fondo oscuro.
      className={`min-h-[44px] flex-auto whitespace-nowrap rounded-[10px] px-3 text-[14px] font-bold tracking-[-0.01em] md:min-w-[112px] md:flex-none md:px-5 md:text-[16px] ${
        activa
          ? 'bg-[var(--cc-ink)] text-[var(--cc-on-gold)] shadow-[0_1px_3px_rgba(17,13,9,0.25)]'
          : 'text-[var(--cc-ink-2)] hover:bg-white/60 hover:text-[var(--cc-ink)]'
      }`}
    >
      {children}
    </button>
  )
}
