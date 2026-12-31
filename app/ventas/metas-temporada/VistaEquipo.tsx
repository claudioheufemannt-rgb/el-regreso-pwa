'use client'

import { useMemo, useState } from 'react'
import { ArrowDown, ArrowUp, ChevronDown, Download } from 'lucide-react'
import {
  type FilaMeta, type Acumulado, type Escala, type RetailCorte,
  clp, entero, pctTxt, pct, esCanal,
  semanaEnCurso, semanaTope, acumular, acumuladoPeriodo, periodoDeSemana, periodoElegido, fechaCorta,
  nivelPorPct, nivelDeSemana, NIVEL_COLOR, NIVEL_BARRA, NIVEL_LABEL,
} from './tipos'
import {
  type Corte,
  BarraNivel, PctNivel, PorEntregar, ResumenSemana, SelectorSemana, opcionesSemana,
  FranjaAcumulado, PieTemporada, Titulo, TablaSemanas,
} from './ui'
import { etiquetaVendedor, nombreCorto } from '@/lib/types'
import DetalleClientes, { cuandoEnFrase } from './DetalleClientes'
import AporteRetail, { ResumenConRetail, sumarRetail } from './AporteRetail'

export interface VendedorPlan {
  userId: string
  vendedor: string
  territorio: string
  filas: FilaMeta[]
  /** Las mismas metas por período comercial 24→23 (plan_metas_periodo_avance). */
  periodos: FilaMeta[]
  /** Los días marcados, uno por uno (dias.ts), y esos mismos días sumados. */
  dias: FilaMeta[]
  seleccion: FilaMeta | null
}

const filasDe = (v: VendedorPlan, escala: Escala) => (escala === 'dias' ? v.dias : escala === 'periodo' ? v.periodos : v.filas)

/** Con más días que esto la matriz no se lee en el teléfono. */
const MAX_DIAS_MATRIZ = 31

interface FilaRanking extends VendedorPlan {
  /** Semanas, períodos o días, según la escala elegida. */
  enEscala: FilaMeta[]
  /** Fila de lo elegido en el selector: semana, período o la suma de los días marcados. */
  actual: FilaMeta | null
  /** Fila del período 24→23 que se mide (venta del período y meta del mes completo). */
  periodo: FilaMeta | null
  /** Acumulado del período 24→23 que se está midiendo, a la fecha (null si aún no parte). */
  acumPeriodo: (Acumulado & { corte: string; nombre: string }) | null
}

/** Período 24→23 de lo elegido: el mismo mes, o el que contiene la semana elegida. */
function periodoMedido(v: VendedorPlan, actual: FilaMeta | null, hoy: string) {
  if (!actual) return null
  return actual.tipo === 'periodo' ? actual : periodoDeSemana(v.periodos, actual, hoy)
}

type Orden = 'zona' | 'semana' | 'acumulado'

/** Orden fijo del ranking (Claudio, 2026-12-11): RM, Los Ríos, Araucanía, Los Lagos. */
const ORDEN_ZONA = ['Metropolitana', 'Los Ríos', 'Araucanía', 'Los Lagos', 'Ecommerce', 'Retail']
const posZona = (vendedor: string) => {
  const i = ORDEN_ZONA.indexOf(nombreCorto(vendedor))
  return i === -1 ? ORDEN_ZONA.length : i
}

/** Segunda línea del ranking: el territorio, o qué es si no es una región. */
const subtitulo = (r: VendedorPlan) => (esCanal(r.userId) ? 'Canal · tienda web' : r.territorio)

export default function VistaEquipo({
  vendedores, retail, retailDias, hoy, corte, onElegir,
}: {
  vendedores: VendedorPlan[]
  /** Sólo llega con datos para admins (vacío = no se muestra el bloque). */
  retail: RetailCorte[]
  /** El Retail de los días marcados; vacío si no es admin. */
  retailDias: RetailCorte[]
  hoy: string; corte: Corte; onElegir: (userId: string) => void
}) {
  const { escala, valor: semana } = corte
  const porDias = escala === 'dias'
  // Acumulado y pie siempre desde las semanas; selector, ranking y matriz en la escala elegida.
  const todas = vendedores.flatMap(v => v.filas)
  const tope = semanaTope(todas)
  const todasEscala = vendedores.flatMap(v => filasDe(v, escala))
  const enCurso = semanaEnCurso(todasEscala)
  const opciones = opcionesSemana(todasEscala)
  // Fila de referencia (fechas y estado) de lo elegido: son iguales para los cuatro.
  const semanaRef = (porDias ? vendedores[0]?.seleccion : todasEscala.find(f => f.semana === semana)) ?? null
  const retailEscala = porDias ? retailDias : retail.filter(r => r.tipo === escala)

  const ranking: FilaRanking[] = useMemo(
    () => vendedores.map(v => {
      const enEscala = filasDe(v, escala)
      const actual = (escala === 'dias' ? v.seleccion : enEscala.find(f => f.semana === semana)) ?? null
      const periodo = periodoMedido(v, actual, hoy)
      const acumPeriodo = periodo && periodo.estado !== 'futura'
        ? { ...acumuladoPeriodo(periodo, v.filas, hoy), nombre: periodo.nombre }
        : null
      return { ...v, enEscala, actual, periodo, acumPeriodo }
    }),
    [vendedores, escala, semana, hoy],
  )

  const [orden, setOrden] = useState<Orden>('zona')
  const [desc, setDesc] = useState(true)
  const ordenado = useMemo(() => {
    // El Ecommerce es un canal: va siempre bajo las regiones (Claudio, 2026-12-22).
    const canal = (r: FilaRanking) => Number(esCanal(r.userId))
    if (orden === 'zona') return [...ranking].sort((a, b) => canal(a) - canal(b) || posZona(a.vendedor) - posZona(b.vendedor))
    const valor = (r: FilaRanking) =>
      orden === 'semana' ? r.actual?.pctNeto ?? -1 : r.acumPeriodo ? pct(r.acumPeriodo.realNeto, r.acumPeriodo.metaNeto) : -1
    return [...ranking].sort((a, b) => canal(a) - canal(b) || (desc ? valor(b) - valor(a) : valor(a) - valor(b)))
  }, [ranking, orden, desc])

  const cambiarOrden = (o: Orden) => {
    if (o === 'zona') { setOrden('zona'); return }
    if (o === orden) setDesc(!desc)
    else { setOrden(o); setDesc(true) }
  }

  const semanaEquipo = acumular(ranking.flatMap(r => (r.actual ? [r.actual] : [])))
  // Franja: período 24→23 de lo elegido (venta del período / meta del mes completo).
  const todosPeriodos = vendedores.flatMap(v => v.periodos)
  const periodoRef = periodoElegido(todosPeriodos, semanaRef, hoy)
  const acumPeriodoEquipo = acumular(periodoRef ? todosPeriodos.filter(p => p.semana === periodoRef.semana) : [])
  // Pie: avance de toda la temporada.
  const acumEquipo = acumular(todas.filter(f => f.semana <= tope))
  const total = acumular(todas)

  return (
    <div className="flex flex-col">
      <section id="resumen-semana" className="scroll-mt-4 pb-5">
        <SelectorSemana opciones={opciones} actual={enCurso?.semana ?? null} corte={corte} />
        {/* Nivel del equipo: mismos cortes (<50 / 50–80 / ≥80) sobre la suma de lo elegido. */}
        {semanaRef && <ResumenSemana prefijo="Equipo · " fila={semanaRef} suma={semanaEquipo} hoy={hoy} />}
        {/* Mismo resumen con el Retail sumado y, debajo, lo que pone el Retail (sólo gerencia). */}
        {semanaRef && retailEscala.length > 0 && (
          <ResumenConRetail
            fila={semanaRef}
            equipo={semanaEquipo}
            rt={porDias ? sumarRetail(retailDias) : retailEscala.find(r => r.n === semana) ?? null}
            hoy={hoy}
          />
        )}
      </section>

      <section className="border-t border-[var(--cc-line)] pb-5 pt-5">
        <Titulo
          extra={
            <div className="flex flex-wrap items-center gap-1">
              <BotonOrden activo={orden === 'zona'} desc={desc} sinFlecha onClick={() => cambiarOrden('zona')}>Zona</BotonOrden>
              <BotonOrden activo={orden === 'semana'} desc={desc} onClick={() => cambiarOrden('semana')}>{porDias ? '% días' : escala === 'periodo' ? '% mes' : '% semana'}</BotonOrden>
              <BotonOrden activo={orden === 'acumulado'} desc={desc} onClick={() => cambiarOrden('acumulado')}>% acumulado</BotonOrden>
              <button
                type="button"
                onClick={() => exportarCsv(ordenado)}
                className="ml-1 inline-flex min-h-[34px] items-center gap-1.5 whitespace-nowrap rounded-[8px] border border-[var(--cc-line)] px-3 text-[13px] font-bold text-[var(--cc-ink)] hover:bg-[var(--cc-card-2)]"
              >
                <Download size={13} className="text-[var(--cc-gold)]" /> CSV
              </button>
            </div>
          }
        >
          Ranking por región y canal
        </Titulo>
        <TablaRanking ranking={ordenado} nombre={semanaRef?.nombre ?? ''} hoy={hoy} />
      </section>

      {/* Colchón Retail (sólo gerencia) va bajo el ranking: primero los vendedores, después el colchón. */}
      {retailEscala.length > 0 && (
        <AporteRetail
          // Al marcar otros días se parte con la tabla cerrada.
          key={porDias ? semanaRef?.corto : escala}
          retail={retailEscala}
          equipo={todasEscala}
          escala={escala}
          elegido={semana}
          nombre={semanaRef?.nombre ?? ''}
          seleccion={porDias ? semanaRef : null}
          hoy={hoy}
        />
      )}

      {/* En días sólo tiene sentido comparando varios; tocar uno lo deja como día elegido. */}
      {(!porDias || (opciones.length > 1 && opciones.length <= MAX_DIAS_MATRIZ)) && (
        <MatrizSemaforos
          ranking={ordenado}
          semanaActual={enCurso?.semana ?? null}
          semanaElegida={semana}
          escala={escala}
          onSemana={s => {
            const dia = porDias ? opciones.find(o => o.semana === s) : null
            if (dia) corte.dias.onRango({ desde: dia.fechaInicio, hasta: dia.fechaFin })
            else corte.onValor(s)
            document.getElementById('resumen-semana')?.scrollIntoView({ behavior: 'smooth', block: 'start' })
          }}
          onElegir={onElegir}
        />
      )}

      <FranjaAcumulado a={acumPeriodoEquipo} periodo={periodoRef} quien="del equipo" />
      <PieTemporada metaNeto={total.metaNeto} metaLitros={total.metaLitros} realNeto={acumEquipo.realNeto} />
    </div>
  )
}

function BotonOrden({ activo, desc, sinFlecha, onClick, children }: { activo: boolean; desc: boolean; sinFlecha?: boolean; onClick: () => void; children: React.ReactNode }) {
  const Flecha = desc ? ArrowDown : ArrowUp
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={activo}
      className="inline-flex min-h-[34px] items-center gap-1 whitespace-nowrap rounded-[8px] px-2.5 text-[13px] font-bold transition-colors"
      style={{
        background: activo ? 'var(--cc-gold-soft)' : 'transparent',
        color: activo ? 'var(--m-oro-texto)' : 'var(--cc-ink-2)',
      }}
    >
      {children}
      {activo && !sinFlecha && <Flecha size={12} />}
    </button>
  )
}

// ── Ranking ──────────────────────────────────────────────────────────────────

// Sólo escritorio: en móvil cada vendedor es una tarjeta apilada (FilaRankingMovil).
const COLS_RANKING =
  'lg:grid-cols-[24px_minmax(0,1.2fr)_minmax(0,1.2fr)_minmax(0,0.8fr)_72px_minmax(0,1.1fr)_64px_20px]'

function TablaRanking({ ranking, nombre, hoy }: { ranking: FilaRanking[]; nombre: string; hoy: string }) {
  // Tocar una región abre a quién le vendió (y el cliente nuevo); "Ver metas de…" despliega sus metas ahí mismo.
  const [abierto, setAbierto] = useState<string | null>(null)
  const ref = ranking.find(r => r.acumPeriodo)?.acumPeriodo
  return (
    <div>
      <div className={`hidden ${COLS_RANKING} gap-x-4 border-b border-[var(--cc-line)] px-3 pb-2 text-[12px] font-semibold uppercase tracking-[0.04em] text-[var(--cc-ink-3)] lg:grid`}>
        <span>#</span><span>Región / canal</span><span>{nombre} · Ventas / Meta</span><span /><span>Avance</span>
        <span title="Venta del período 24→23 contra la meta que correspondía hasta hoy">
          {ref ? `Acum. ${ref.nombre} al ${fechaCorta(ref.corte)}` : 'Acumulado del período'}
        </span><span className="text-right">Clientes</span><span />
      </div>
      {ranking.map((r, i) => {
        const a = r.actual
        const futura = a?.estado === 'futura'
        const nivel = a ? nivelDeSemana(a) : null
        const ap = r.acumPeriodo
        const pAcum = ap ? pct(ap.realNeto, ap.metaNeto) : 0
        return (
          <div key={r.userId}>
          <button
            type="button"
            onClick={() => setAbierto(abierto === r.userId ? null : r.userId)}
            aria-expanded={abierto === r.userId}
            className={`w-full border-b border-[var(--cc-line-soft)] px-3 py-3 text-left hover:bg-[var(--cc-card-2)] lg:grid ${COLS_RANKING} lg:min-h-[52px] lg:items-center lg:gap-x-4 lg:py-2 ${abierto === r.userId ? 'bg-[var(--cc-card-2)]' : ''}`}
          >
            {/* Móvil: tarjeta apilada, sin cortar nada con "…" (misma info que escritorio). */}
            <FilaRankingMovil r={r} pos={i + 1} abierta={abierto === r.userId} />

            <span className="hidden text-[14px] font-bold tabular-nums text-[var(--cc-ink-3)] lg:block">{i + 1}</span>

            <span className="hidden lg:contents">
              <span className="min-w-0">
                <span className="block truncate text-[15px] font-bold text-[var(--cc-ink)]">{etiquetaVendedor(r.vendedor)}</span>
                <span className="block truncate text-[13px] font-medium text-[var(--cc-ink-2)]">{subtitulo(r)}</span>
              </span>
              <span className="flex min-w-0 flex-col">
                <span className="truncate text-[14px] font-medium tabular-nums text-[var(--cc-ink-2)]">
                  {!a ? '—' : futura ? (
                    <>Meta <strong className="font-bold text-[var(--cc-ink)]">{clp(a.metaNeto)}</strong></>
                  ) : (
                    <><strong className="font-bold text-[var(--cc-ink)]">{clp(a.realNeto)}</strong> / {clp(a.metaNeto)}</>
                  )}
                </span>
                {a && !futura && <PorEntregar monto={a.realNetoPorEntregar} className="text-[12px]" />}
              </span>
              <span className="block">{a && nivel && <BarraNivel valor={a.pctNeto} alto={7} />}</span>
            </span>

            <span className="hidden flex-col items-start gap-0.5 lg:flex">
              <span
                className="flex items-center gap-1.5 text-[15px] font-bold tabular-nums"
                style={{ color: nivel ? NIVEL_COLOR[nivel] : 'var(--cc-ink-3)' }}
                title={nivel ? NIVEL_LABEL[nivel] : undefined}
              >
                <span className="size-2.5 rounded-full" style={{ background: nivel ? NIVEL_BARRA[nivel] : 'var(--cc-neutral)' }} />
                {a && nivel ? pctTxt(a.pctNeto) : '—'}
              </span>
            </span>

            <span className="hidden min-w-0 flex-col lg:flex">
              {ap ? (
                <>
                  <span className="truncate text-[14px] font-medium tabular-nums text-[var(--cc-ink-2)]">
                    <strong className="font-bold text-[var(--cc-ink)]">{clp(ap.realNeto)}</strong> · <PctNivel valor={pAcum} />
                  </span>
                  <span className="truncate text-[12px] font-medium tabular-nums text-[var(--cc-ink-2)]">meta a la fecha {clp(ap.metaNeto)}</span>
                </>
              ) : (
                <span className="text-[14px] text-[var(--cc-ink-3)]">—</span>
              )}
            </span>
            <span className="hidden text-right text-[14px] font-bold tabular-nums text-[var(--cc-ink)] lg:block">
              {!a ? '—' : esCanal(r.userId) ? (
                futura ? '—' : entero(a.realClientes)
              ) : futura ? (
                <span className="font-medium text-[var(--cc-ink-2)]">meta {entero(a.metaClientes)}</span>
              ) : (
                <>{entero(a.realClientes)}<span className="font-medium text-[var(--cc-ink-2)]">{deMetaClientes(a)}</span></>
              )}
            </span>
            <ChevronDown
              size={17}
              className={`hidden justify-self-end text-[var(--cc-ink-2)] transition-transform lg:block ${abierto === r.userId ? 'rotate-180' : ''}`}
            />
          </button>
          {abierto === r.userId && a && (
            <DetalleClientes
              userId={r.userId}
              desde={a.fechaInicio}
              hasta={a.fechaFin}
              cuando={cuandoEnFrase(a, hoy)}
              etiqueta={etiquetaVendedor(r.vendedor)}
              metas={<MetasVendedor key={a.tipo === 'dias' ? a.corto : 'plan'} r={r} hoy={hoy} />}
            />
          )}
          </div>
        )
      })}
    </div>
  )
}

/**
 * Ranking en móvil: una tarjeta por vendedor con la misma información que las
 * 8 columnas de escritorio, en líneas que se ajustan al ancho (nada con "…").
 *   1  Región Metropolitana                ● 52%  ˅
 *      Metropolitana · 3/4 clientes nuevos
 *      ▬▬▬▬▬▬▬▬░░░░░░░░
 *      $1.577.441 de $3.030.000
 *      🚚 Incluye $… por entregar
 *      ┌ Acum. Noviembre al 10 nov ─────── 48% ┐
 *      └ $4.363.334 de $9.000.000 (meta a la fecha)
 */
function FilaRankingMovil({ r, pos, abierta }: { r: FilaRanking; pos: number; abierta: boolean }) {
  const a = r.actual
  const futura = a?.estado === 'futura'
  const nivel = a ? nivelDeSemana(a) : null
  const ap = r.acumPeriodo
  const pAcum = ap ? pct(ap.realNeto, ap.metaNeto) : 0
  const fuerte = 'font-bold text-[var(--cc-ink)]'
  return (
    <span className="flex gap-3 lg:hidden">
      <span className="w-4 shrink-0 pt-0.5 text-[14px] font-bold tabular-nums text-[var(--cc-ink-3)]">{pos}</span>
      <span className="flex min-w-0 flex-1 flex-col gap-1.5">
        <span className="flex items-start justify-between gap-2">
          <span className="min-w-0">
            <span className="block text-[15px] font-bold leading-snug text-[var(--cc-ink)]">{etiquetaVendedor(r.vendedor)}</span>
            <span className="block text-[13px] font-medium text-[var(--cc-ink-2)]">
              {subtitulo(r)}
              {a && esCanal(r.userId) && !futura && (
                <> · <span className="whitespace-nowrap"><strong className={fuerte}>{entero(a.realClientes)}</strong> nuevos</span></>
              )}
              {a && !esCanal(r.userId) && (
                <> · <span className="whitespace-nowrap">{futura
                  ? <>meta {entero(a.metaClientes)} nuevos</>
                  : <><strong className={fuerte}>{entero(a.realClientes)}</strong>{deMetaClientes(a)} nuevos</>}</span></>
              )}
            </span>
          </span>
          <span className="flex shrink-0 items-center gap-1.5">
            <span
              className="flex items-center gap-1.5 text-[17px] font-bold tabular-nums"
              style={{ color: nivel ? NIVEL_COLOR[nivel] : 'var(--cc-ink-3)' }}
              title={nivel ? NIVEL_LABEL[nivel] : undefined}
            >
              <span className="size-2.5 rounded-full" style={{ background: nivel ? NIVEL_BARRA[nivel] : 'var(--cc-neutral)' }} />
              {a && nivel ? pctTxt(a.pctNeto) : '—'}
            </span>
            <ChevronDown size={17} className={`text-[var(--cc-ink-2)] transition-transform ${abierta ? 'rotate-180' : ''}`} />
          </span>
        </span>

        {a && nivel && <BarraNivel valor={a.pctNeto} alto={6} />}

        <span className="text-[14px] font-medium tabular-nums text-[var(--cc-ink-2)]">
          {!a ? '—' : futura ? (
            <>Meta <strong className={fuerte}>{clp(a.metaNeto)}</strong></>
          ) : (
            <><strong className={fuerte}>{clp(a.realNeto)}</strong> <span className="whitespace-nowrap">de {clp(a.metaNeto)}</span></>
          )}
        </span>
        {a && !futura && <PorEntregar monto={a.realNetoPorEntregar} className="text-[12px]" />}

        <span className="mt-0.5 flex flex-col gap-0.5 rounded-[8px] bg-[var(--cc-neutral-soft)] px-2.5 py-1.5 text-[12px] font-medium tabular-nums text-[var(--cc-ink-2)]">
          {ap ? (
            <>
              <span className="flex items-baseline justify-between gap-2">
                <span>Acum. {ap.nombre} al {fechaCorta(ap.corte)}</span>
                <PctNivel valor={pAcum} className="text-[13px]" />
              </span>
              <span>
                <strong className={`text-[13px] ${fuerte}`}>{clp(ap.realNeto)}</strong>{' '}
                <span className="whitespace-nowrap">de {clp(ap.metaNeto)}</span> <span className="whitespace-nowrap">(meta a la fecha)</span>
              </span>
            </>
          ) : (
            <span>Acumulado del período —</span>
          )}
        </span>
      </span>
    </span>
  )
}

/** Lo central de la vista del vendedor (semanas/meses + acumulado), para desplegarlo dentro del ranking. */
function MetasVendedor({ r, hoy }: { r: FilaRanking; hoy: string }) {
  const semanas = [...r.enEscala].sort((a, b) => a.semana - b.semana)
  // Días: se abre sólo si se marcó uno (la suma no es una fila de la tabla).
  const [abierta, setAbierta] = useState<number | null>(
    r.actual?.tipo === 'dias' ? (semanas.length === 1 ? semanas[0].semana : null) : r.actual?.semana ?? null,
  )
  const tipo = semanas[0]?.tipo
  return (
    <div className="flex flex-col">
      <p className="pb-2 text-[13px] font-bold text-[var(--cc-ink)]">{tipo === 'dias' ? 'Día a día' : tipo === 'periodo' ? 'Meses de la temporada (24→23)' : 'Semanas de la temporada'}</p>
      <TablaSemanas semanas={semanas} abierta={abierta} hoy={hoy} onToggle={n => setAbierta(abierta === n ? null : n)} />
      <div className="mt-4">
        <FranjaAcumulado a={acumular(r.periodo ? [r.periodo] : [])} periodo={r.periodo} />
      </div>
    </div>
  )
}

/** "/4" junto a los clientes nuevos; nada si la meta de esos días no llega a uno. */
const deMetaClientes = (a: FilaMeta) => (a.tipo === 'dias' && Math.round(a.metaClientes) === 0 ? '' : `/${entero(a.metaClientes)}`)

// ── Matriz de semáforos ──────────────────────────────────────────────────────

// Las semanas se parten en el corte 23/24 (semanas cortas con número propio), así que
// la temporada tiene ~30: el número exacto sale de los datos.
const MARCAS = new Set([1, 5, 10, 15, 20, 25, 30])

function MatrizSemaforos({
  ranking, semanaActual, semanaElegida, escala, onSemana, onElegir,
}: {
  ranking: FilaRanking[]; semanaActual: number | null; semanaElegida: number; escala: Escala
  onSemana: (semana: number) => void; onElegir: (userId: string) => void
}) {
  const marcada = (s: number) => s === semanaActual || s === semanaElegida
  const cerca = (s: number) => [semanaActual, semanaElegida].some(m => m !== null && Math.abs(s - m) <= 2)
  const numSemanas = Math.max(1, ...ranking.flatMap(r => r.enEscala.map(f => f.semana)))
  const porDias = escala === 'dias'
  // En días el encabezado es el número del día ("29") y se saltan algunos si son muchos.
  const cortos = new Map(ranking.flatMap(r => r.enEscala.map(f => [f.semana, porDias ? String(Number(f.fechaInicio.slice(8))) : f.corto] as const)))
  const conRotulo = (s: number) =>
    escala === 'periodo' || (porDias ? numSemanas <= 14 || s % 5 === 1 : marcada(s) || (MARCAS.has(s) && !cerca(s)))
  const semanas = Array.from({ length: numSemanas }, (_, i) => i + 1)
  const columnas = `minmax(64px, 140px) repeat(${numSemanas}, minmax(0, 1fr))`

  return (
    <section className="border-t border-[var(--cc-line)] pb-5 pt-5">
      <Titulo
        extra={
          <div className="flex flex-wrap gap-x-3 gap-y-1 text-[12px] font-medium text-[var(--cc-ink-2)]">
            {(['verde', 'naranjo', 'rojo'] as const).map(s => (
              <span key={s} className="inline-flex items-center gap-1.5">
                <span className="size-3 rounded-[3px]" style={{ background: NIVEL_BARRA[s] }} />
                {s === 'verde' ? '≥80%' : s === 'naranjo' ? '50–80%' : '<50%'}
              </span>
            ))}
            <span className="inline-flex items-center gap-1.5">
              <span className="size-3 rounded-[3px] bg-[var(--cc-neutral-soft)]" /> {porDias ? 'Fin de semana sin venta' : 'Futura'}
            </span>
          </div>
        }
      >
        {porDias ? 'Semáforo por día' : escala === 'periodo' ? 'Semáforo por mes (24→23)' : 'Semáforo por semana'}
      </Titulo>

      <div className="grid items-center gap-[2px] md:gap-[3px]" style={{ gridTemplateColumns: columnas }}>
        <span />
        {semanas.map(s => (
          <button
            key={s}
            type="button"
            onClick={() => onSemana(s)}
            aria-label={`Ver ${cortos.get(s) ?? s}`}
            className="flex min-h-[20px] justify-center overflow-visible whitespace-nowrap text-[11px] tabular-nums"
            style={{
              color: s === semanaElegida ? 'var(--cc-ink)' : s === semanaActual ? 'var(--m-oro-texto)' : 'var(--cc-ink-2)',
              fontWeight: marcada(s) ? 800 : 500,
            }}
          >
            {!conRotulo(s) ? '' : escala === 'semana' ? s : cortos.get(s) ?? s}
          </button>
        ))}

        {ranking.map(r => {
          const porSemana = new Map(r.enEscala.map(f => [f.semana, f]))
          return (
            <FilaMatriz key={r.userId} r={r} onElegir={onElegir}>
              {semanas.map(s => {
                const f = porSemana.get(s)
                const nivel = f ? nivelDeSemana(f) : null
                return (
                  <button
                    key={s}
                    type="button"
                    onClick={() => onSemana(s)}
                    title={f ? `${porDias ? fechaCorta(f.fechaInicio) : f.corto} · ${nivel ? `${pctTxt(f.pctNeto)} · ${NIVEL_LABEL[nivel]}` : porDias ? 'sin venta' : 'futura'}` : `${s} · sin meta`}
                    aria-label={`Ver ${f ? (porDias ? fechaCorta(f.fechaInicio) : f.corto) : s}`}
                    className="h-5 rounded-[3px] md:h-6"
                    style={{
                      background: nivel ? NIVEL_BARRA[nivel] : 'var(--cc-neutral-soft)',
                      outline: s === semanaElegida ? '2px solid var(--cc-ink)' : s === semanaActual ? '1.5px solid var(--cc-gold)' : undefined,
                      outlineOffset: 1,
                    }}
                  />
                )
              })}
            </FilaMatriz>
          )
        })}
      </div>
    </section>
  )
}

function FilaMatriz({ r, onElegir, children }: { r: FilaRanking; onElegir: (userId: string) => void; children: React.ReactNode }) {
  return (
    <>
      <button
        type="button"
        onClick={() => onElegir(r.userId)}
        className="min-h-[32px] truncate pr-2 text-left text-[13px] font-bold text-[var(--cc-ink)] md:text-[14px]"
        title={`${etiquetaVendedor(r.vendedor)} · ${r.territorio}`}
      >
        {nombreCorto(r.vendedor)}
      </button>
      {children}
    </>
  )
}

// ── CSV (reporte del viernes) ────────────────────────────────────────────────

function exportarCsv(ranking: FilaRanking[]) {
  // Separador ';' y coma decimal: es lo que abre bien un Excel en es-CL.
  const dec = (n: number) => (Math.round(n * 10) / 10).toString().replace('.', ',')
  const encabezado = [
    'Territorio', 'Vendedor', 'Semana / mes / días', 'Desde', 'Hasta',
    'Meta neto', 'Real neto', 'Por entregar neto', '% neto', 'Meta litros', 'Real litros', '% litros',
    'Meta clientes nuevos', 'Real clientes nuevos', 'Nivel',
    'Acum período', 'Acum hasta', 'Acum meta neto a la fecha', 'Acum real neto', 'Acum % neto',
  ]
  const filas = ranking.map(r => {
    const a = r.actual
    return [
      r.territorio, etiquetaVendedor(r.vendedor), a ? a.nombre : '', a?.fechaInicio ?? '', a?.fechaFin ?? '',
      a ? Math.round(a.metaNeto) : '', a ? Math.round(a.realNeto) : '', a ? Math.round(a.realNetoPorEntregar) : '', a ? dec(a.pctNeto) : '',
      a ? dec(a.metaLitros) : '', a ? dec(a.realLitros) : '', a ? dec(a.pctLitros) : '',
      a ? dec(a.metaClientes) : '', a?.realClientes ?? '', a && a.estado !== 'futura' ? NIVEL_LABEL[nivelPorPct(a.pctNeto)] : '',
      ...(r.acumPeriodo
        ? [r.acumPeriodo.nombre, r.acumPeriodo.corte, Math.round(r.acumPeriodo.metaNeto), Math.round(r.acumPeriodo.realNeto), dec(pct(r.acumPeriodo.realNeto, r.acumPeriodo.metaNeto))]
        : ['', '', '', '', '']),
    ]
  })
  const escapar = (v: string | number) => {
    const s = String(v)
    return /[;"\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
  }
  const csv = [encabezado, ...filas].map(f => f.map(escapar).join(';')).join('\r\n')
  const corto = ranking.find(r => r.actual)?.actual?.corto
  const blob = new Blob(['﻿' + csv], { type: 'text/csv;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = `metas-temporada-${corto ?? 'equipo'}.csv`
  document.body.appendChild(link)
  link.click()
  link.remove()
  URL.revokeObjectURL(url)
}
