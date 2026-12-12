'use client'

import { useEffect, useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'
import {
  ChevronLeft, ChevronDown, Calendar, Loader2, Receipt, Beer, Percent, ShoppingBasket,
  TrendingUp, TrendingDown, Clock, Store, AlertTriangle, CalendarDays,
} from 'lucide-react'
import { useIsDesktop } from '@/lib/useIsDesktop'
import {
  RANGOS_PDV, IVA, fechasRango, sumarDias,
  type RangoPdv, type PdvResumen, type PeriodoPdv, type PdvProducto, type PdvHora,
} from './tipos'

/**
 * Módulo PDV — venta del mostrador propio (Valdivia). Es un módulo del home,
 * aparte de Ventas (pedido del usuario, 12-dic-2026).
 *
 * Mismo lenguaje visual que la vista principal de Ventas (tema claro propio,
 * colores hardcodeados a propósito: ver el comentario de C en
 * app/ventas/VentasHoyClient.tsx) y el mismo selector de rango: Hoy, Ayer,
 * 7D, 30D, Período 24→23, Año o fechas a mano.
 *
 * Cada rango se pide una vez a GET /api/pdv y queda en memoria: volver
 * a una pestaña ya vista es instantáneo.
 */

const C = {
  bg: '#F1F5F9', card: '#FFFFFF', hero: '#0F172A', heroSoft: '#1E293B',
  text: '#0F172A', muted: '#64748B', faint: '#94A3B8', line: '#E2E8F0',
  blue: '#2563EB', blueSoft: '#EFF6FF', green: '#059669', greenSoft: '#ECFDF5',
  purple: '#7C3AED', purpleSoft: '#F5F3FF', amber: '#D97706', amberSoft: '#FFFBEB', red: '#DC2626',
}

/** Color por categoría — el mismo que usa el mix de Ventas (Cerveza ámbar, Kombucha verde). */
const COLOR_CAT: Record<string, string> = { Cerveza: C.amber, Kombucha: C.green, Otros: C.purple }
const NOMBRE_CAT: Record<string, string> = { Cerveza: 'Cerveza', Kombucha: 'Kombucha', Otros: 'Merch y otros' }

// ── Formato ──────────────────────────────────────────────────────────────────
const fPeso = (n: number) => `$${Math.round(n).toLocaleString('es-CL')}`
const fNum = (n: number, dec = 0) => n.toLocaleString('es-CL', { minimumFractionDigits: dec, maximumFractionDigits: dec })
const fL = (n: number) => `${fNum(n, 1)} L`
const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic']
const DIAS = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado']
const DIAS_CORTO = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom']
function fFecha(iso: string, conAnio = false) {
  const [y, m, d] = iso.split('-').map(Number)
  return `${d} ${MESES[m - 1]}${conAnio ? ` ${y}` : ''}`
}
const diaSemana = (iso: string) => new Date(iso + 'T12:00:00Z').getUTCDay() // 0 = domingo
function fFechaLarga(iso: string) {
  return `${DIAS[diaSemana(iso)]} ${fFecha(iso, true)}`
}
function fRelativo(iso: string) {
  const min = Math.floor((Date.now() - new Date(iso).getTime()) / 60000)
  if (min < 60) return `hace ${Math.max(min, 1)} min`
  const h = Math.floor(min / 60)
  if (h < 24) return `hace ${h} h`
  return `hace ${Math.floor(h / 24)} d`
}
const fHora = (h: number) => `${String(h).padStart(2, '0')}:00`

function variacion(actual: number, previo: number | null | undefined): number | null {
  if (!previo || previo <= 0) return null
  return ((actual - previo) / previo) * 100
}

function Delta({ pct, oscuro = false }: { pct: number | null; oscuro?: boolean }) {
  if (pct === null) return <span style={{ fontSize: 12, color: oscuro ? '#94A3B8' : C.faint }}>sin base</span>
  const pos = pct >= 0
  const Icon = pos ? TrendingUp : TrendingDown
  const color = oscuro ? (pos ? '#34D399' : '#F87171') : (pos ? C.green : C.red)
  return (
    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 3, fontSize: 12, fontWeight: 700, color }}>
      <Icon size={13} /> {pos ? '+' : ''}{Math.round(pct)}%
    </span>
  )
}

function Tarjeta({ titulo, subtitulo, children, accion }: { titulo: string; subtitulo?: string; children: React.ReactNode; accion?: React.ReactNode }) {
  return (
    <section style={{ background: C.card, borderRadius: 16, border: `1px solid ${C.line}`, padding: 16, minWidth: 0 }}>
      <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 10, marginBottom: subtitulo ? 2 : 12 }}>
        <h2 style={{ fontSize: 12, fontWeight: 700, color: C.text, letterSpacing: '0.04em' }}>{titulo}</h2>
        {accion}
      </div>
      {subtitulo && <p style={{ fontSize: 11, color: C.muted, marginBottom: 12 }}>{subtitulo}</p>}
      {children}
    </section>
  )
}

function Kpi({ icon: Icon, tint, tintSoft, label, valor, detalle, pct }: {
  icon: typeof Receipt; tint: string; tintSoft: string; label: string; valor: string; detalle?: string; pct?: number | null
}) {
  return (
    <div style={{ background: tintSoft, borderRadius: 16, padding: '13px 13px 13px 12px', display: 'flex', gap: 11, alignItems: 'center', minWidth: 0 }}>
      <div style={{ width: 40, height: 40, borderRadius: 12, background: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
        <Icon size={19} color={tint} />
      </div>
      <div style={{ minWidth: 0, flex: 1 }}>
        <p style={{ fontSize: 11.5, fontWeight: 700, color: tint, marginBottom: 2, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{label}</p>
        <div style={{ display: 'flex', alignItems: 'baseline', gap: 7, flexWrap: 'wrap' }}>
          <span style={{ fontSize: 20, fontWeight: 800, color: C.text, letterSpacing: '-0.4px', lineHeight: 1.15, whiteSpace: 'nowrap' }}>{valor}</span>
          {pct !== undefined && <Delta pct={pct} />}
        </div>
        {detalle && <p style={{ fontSize: 11, color: C.muted, marginTop: 2, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{detalle}</p>}
      </div>
    </div>
  )
}

// ── Componente principal ─────────────────────────────────────────────────────
export default function PdvClient({ hoy, inicial, periodos }: { hoy: string; inicial: PdvResumen; periodos: PeriodoPdv[] }) {
  const router = useRouter()
  const isDesktop = useIsDesktop()

  const [rango, setRango] = useState<RangoPdv>('hoy')
  const [periodoIdx, setPeriodoIdx] = useState(0)
  const [custom, setCustom] = useState<{ desde: string; hasta: string } | null>(null)
  const [showSelector, setShowSelector] = useState(false)
  const [customDesde, setCustomDesde] = useState(sumarDias(hoy, -6))
  const [customHasta, setCustomHasta] = useState(hoy)

  const [cache, setCache] = useState<Record<string, PdvResumen>>({ [`${hoy}|${hoy}`]: inicial })
  // Rangos que fallaron (por clave): mientras no esté en caché ni falló, está cargando
  const [fallidos, setFallidos] = useState<Record<string, true>>({})

  const periodoSel = periodos[periodoIdx] ?? null
  const fechas = useMemo(() => {
    if (rango === 'custom' && custom) return custom
    if (rango === 'periodo' && periodoSel) {
      // El período en curso se corta en hoy: lo que viene no tiene ventas y
      // haría que la comparación contra el período anterior fuese injusta.
      return { desde: periodoSel.inicio, hasta: periodoSel.fin > hoy ? hoy : periodoSel.fin }
    }
    return fechasRango(rango === 'periodo' || rango === 'custom' ? 'hoy' : rango, hoy)
  }, [rango, custom, periodoSel, hoy])
  const clave = `${fechas.desde}|${fechas.hasta}`

  useEffect(() => {
    if (cache[clave] || fallidos[clave]) return
    let vivo = true
    fetch(`/api/pdv?desde=${fechas.desde}&hasta=${fechas.hasta}`)
      .then(r => { if (!r.ok) throw new Error(String(r.status)); return r.json() })
      .then((d: PdvResumen) => { if (vivo) setCache(prev => ({ ...prev, [clave]: d })) })
      .catch(() => { if (vivo) setFallidos(prev => ({ ...prev, [clave]: true })) })
    return () => { vivo = false }
  }, [clave, fechas.desde, fechas.hasta, cache, fallidos])
  const error = !!fallidos[clave]
  const cargando = !cache[clave] && !error

  const d = cache[clave] ?? null
  const unDia = fechas.desde === fechas.hasta
  const etiquetaRango = rango === 'periodo' && periodoSel ? periodoSel.nombre
    : unDia ? fFechaLarga(fechas.desde)
    : `${fFecha(fechas.desde, true)} – ${fFecha(fechas.hasta, true)}`

  function verDia(fecha: string) {
    setCustom({ desde: fecha, hasta: fecha }); setRango('custom'); setShowSelector(false)
  }
  function aplicarFechas() {
    if (!customDesde || !customHasta || customDesde > customHasta) return
    setCustom({ desde: customDesde, hasta: customHasta }); setRango('custom'); setShowSelector(false)
  }

  return (
    <div style={{ background: C.bg, minHeight: '100%', flex: 1 }}>
      <div style={{
        maxWidth: isDesktop ? 1400 : 760, margin: '0 auto',
        padding: isDesktop ? '28px 32px 48px' : '14px 16px 32px',
        display: 'flex', flexDirection: 'column', gap: isDesktop ? 18 : 14,
      }}>
        <button
          onClick={() => router.push('/')}
          style={{
            display: 'inline-flex', alignItems: 'center', gap: 4, alignSelf: 'flex-start',
            background: C.card, border: `1px solid ${C.line}`, borderRadius: 100, padding: '7px 14px 7px 10px',
            color: C.text, fontSize: 13, fontWeight: 700, cursor: 'pointer', minHeight: 36,
          }}
        >
          <ChevronLeft size={17} strokeWidth={2.5} color={C.blue} /> Volver
        </button>

        {/* Header */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <div style={{ width: 42, height: 42, borderRadius: 13, background: C.hero, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
            <Store size={20} color="#fff" />
          </div>
          <div style={{ flex: 1, minWidth: 0 }}>
            <h1 style={{ fontSize: 22, fontWeight: 800, color: C.text, letterSpacing: '-0.5px', lineHeight: 1.1 }}>PDV</h1>
            <p style={{ fontSize: 12, color: C.muted }}>Punto de venta · mostrador</p>
          </div>
          {d?.ultimaCarga && (
            <span title="Última carga del informe de ventas con datos del PDV" style={{ fontSize: 11, color: C.muted, textAlign: 'right', flexShrink: 0 }}>
              Informe cargado<br /><b style={{ color: C.text }}>{fRelativo(d.ultimaCarga)}</b>
            </span>
          )}
        </div>

        {/* Selector de rango + pestañas (mismo patrón que Ventas) */}
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'flex-start' }}>
          <div style={{ position: 'relative', flex: '1 1 240px', minWidth: 0 }}>
            <button
              onClick={() => setShowSelector(v => !v)}
              style={{
                display: 'flex', alignItems: 'center', gap: 8, width: '100%', background: C.card,
                border: `1px solid ${showSelector ? C.blue : C.line}`, borderRadius: 12, padding: '9px 12px', cursor: 'pointer', textAlign: 'left',
              }}
            >
              <Calendar size={15} color={C.faint} style={{ flexShrink: 0 }} />
              <span style={{ minWidth: 0, overflow: 'hidden' }}>
                <span style={{ display: 'block', fontSize: 13, fontWeight: 600, color: C.text, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', textTransform: unDia ? 'capitalize' : undefined }}>{etiquetaRango}</span>
                {rango === 'periodo' && (
                  <span style={{ display: 'block', fontSize: 11, color: C.muted }}>{fFecha(fechas.desde, true)} – {fFecha(fechas.hasta, true)}</span>
                )}
              </span>
              <ChevronDown size={15} color={C.faint} style={{ marginLeft: 'auto', flexShrink: 0, transform: showSelector ? 'rotate(180deg)' : undefined, transition: 'transform .15s' }} />
            </button>

            {showSelector && (
              <>
                <div onClick={() => setShowSelector(false)} style={{ position: 'fixed', inset: 0, zIndex: 40 }} />
                <div style={{
                  position: 'absolute', top: 'calc(100% + 6px)', left: 0, right: 0, zIndex: 41, background: C.card,
                  border: `1px solid ${C.line}`, borderRadius: 12, boxShadow: '0 8px 28px rgba(15,23,42,.14)', overflow: 'hidden',
                }}>
                  <p style={{ fontSize: 10, fontWeight: 700, color: C.faint, letterSpacing: '.06em', padding: '9px 12px 5px' }}>PERÍODO DE VENTA (24 → 23)</p>
                  <div style={{ maxHeight: 300, overflowY: 'auto' }}>
                    {periodos.map((p, i) => {
                      const on = rango === 'periodo' && periodoIdx === i
                      return (
                        <button key={p.id}
                          onClick={() => { setPeriodoIdx(i); setRango('periodo'); setShowSelector(false) }}
                          style={{
                            display: 'block', width: '100%', textAlign: 'left', background: on ? C.blueSoft : 'transparent',
                            border: 'none', borderTop: `1px solid ${C.line}`, padding: '9px 12px', cursor: 'pointer',
                          }}
                        >
                          <span style={{ display: 'block', fontSize: 13, fontWeight: on ? 700 : 500, color: on ? C.blue : C.text }}>
                            {p.nombre}{i === 0 && p.fin >= hoy ? ' · en curso' : ''}
                          </span>
                          <span style={{ display: 'block', fontSize: 11, color: C.muted }}>{fFecha(p.inicio, true)} – {fFecha(p.fin, true)}</span>
                        </button>
                      )
                    })}
                  </div>
                  <div style={{ borderTop: `1px solid ${C.line}`, padding: '10px 12px', background: C.bg }}>
                    <p style={{ fontSize: 10, fontWeight: 700, color: C.faint, letterSpacing: '.06em', marginBottom: 8 }}>O ELEGIR FECHAS</p>
                    <div style={{ display: 'flex', gap: 6, alignItems: 'center', marginBottom: 8 }}>
                      <input type="date" value={customDesde} max={customHasta || undefined} onChange={e => setCustomDesde(e.target.value)}
                        style={{ flex: 1, minWidth: 0, padding: '7px 8px', borderRadius: 8, border: `1px solid ${C.line}`, background: C.card, fontSize: 12, color: C.text }} />
                      <span style={{ fontSize: 12, color: C.faint }}>a</span>
                      <input type="date" value={customHasta} min={customDesde || undefined} onChange={e => setCustomHasta(e.target.value)}
                        style={{ flex: 1, minWidth: 0, padding: '7px 8px', borderRadius: 8, border: `1px solid ${C.line}`, background: C.card, fontSize: 12, color: C.text }} />
                    </div>
                    <button onClick={aplicarFechas} disabled={!customDesde || !customHasta || customDesde > customHasta}
                      style={{
                        width: '100%', padding: '8px 10px', borderRadius: 8, border: 'none', fontSize: 12, fontWeight: 700,
                        background: (!customDesde || !customHasta || customDesde > customHasta) ? C.line : C.blue,
                        color: (!customDesde || !customHasta || customDesde > customHasta) ? C.faint : '#fff', cursor: 'pointer',
                      }}>
                      Aplicar
                    </button>
                  </div>
                </div>
              </>
            )}
          </div>

          <div style={{ display: 'flex', gap: 2, background: C.card, border: `1px solid ${C.line}`, borderRadius: 12, padding: 3, flexWrap: 'wrap' }}>
            {[...RANGOS_PDV, ...(custom ? [{ key: 'custom' as const, label: 'Rango' }] : [])].map(r => {
              const on = r.key === rango
              return (
                <button key={r.key} onClick={() => { setRango(r.key); setShowSelector(false) }}
                  style={{
                    padding: '7px 12px', borderRadius: 9, border: 'none', cursor: 'pointer',
                    background: on ? C.hero : 'transparent', color: on ? '#fff' : C.muted,
                    fontSize: 13, fontWeight: on ? 700 : 500, whiteSpace: 'nowrap',
                  }}>
                  {r.label}
                </button>
              )
            })}
          </div>
        </div>

        {cargando && (
          <p style={{ fontSize: 12, color: C.muted, display: 'flex', alignItems: 'center', gap: 6 }}>
            <Loader2 size={13} style={{ animation: 'spin 0.8s linear infinite' }} /> Calculando {etiquetaRango}…
          </p>
        )}
        {!cargando && error && (
          <p style={{ fontSize: 12, color: C.red }}>
            No pudimos calcular este rango.{' '}
            <button onClick={() => setFallidos(prev => { const n = { ...prev }; delete n[clave]; return n })} style={{ color: C.blue, background: 'none', border: 'none', padding: 0, font: 'inherit', cursor: 'pointer', textDecoration: 'underline' }}>Reintentar</button>
          </p>
        )}

        {d && <Contenido d={d} unDia={unDia} esHoy={unDia && fechas.desde === hoy} isDesktop={isDesktop} onVerDia={verDia} />}
      </div>
    </div>
  )
}

// ── Contenido del rango ──────────────────────────────────────────────────────
function Contenido({ d, unDia, esHoy, isDesktop, onVerDia }: {
  d: PdvResumen; unDia: boolean; esHoy: boolean; isDesktop: boolean; onVerDia: (fecha: string) => void
}) {
  const k = d.kpis
  const ticketProm = k.tickets ? k.neto / k.tickets : 0
  const ticketPromPrev = d.previo.kpis.tickets ? d.previo.kpis.neto / d.previo.kpis.tickets : 0
  const brutoAntesDcto = k.neto + k.descuentos
  const sinVentas = k.tickets === 0

  // Ritmo del día contra un día igual promedio, hasta la última hora con venta
  const ritmo = useMemo(() => {
    if (!unDia || !d.referenciaDia?.porHora.length || !d.porHora.length) return null
    const ultimaHora = Math.max(...d.porHora.map(h => h.hora === 0 ? -1 : h.hora))
    if (ultimaHora < 0) return null
    const refHasta = d.referenciaDia.porHora.filter(h => h.hora !== 0 && h.hora <= ultimaHora).reduce((s, h) => s + h.neto, 0)
    const realHasta = d.porHora.filter(h => h.hora !== 0 && h.hora <= ultimaHora).reduce((s, h) => s + h.neto, 0)
    return { ultimaHora, refHasta, realHasta, pct: variacion(realHasta, refHasta) }
  }, [unDia, d])

  if (sinVentas) {
    return (
      <div style={{ background: C.card, borderRadius: 16, border: `1px solid ${C.line}`, padding: 20, display: 'flex', gap: 12, alignItems: 'flex-start' }}>
        <AlertTriangle size={20} color={C.amber} style={{ flexShrink: 0, marginTop: 2 }} />
        <div>
          <p style={{ fontSize: 15, fontWeight: 700, color: C.text }}>
            {esHoy ? 'Todavía no hay ventas de hoy en el informe' : 'Sin ventas del PDV en este rango'}
          </p>
          <p style={{ fontSize: 13, color: C.muted, marginTop: 4, lineHeight: 1.45 }}>
            {esHoy
              ? <>La venta del mostrador aparece acá cuando se carga el informe de ventas del ERP{d.ultimaCarga ? <> (última carga {fRelativo(d.ultimaCarga)})</> : null}.</>
              : 'Puede ser un día cerrado, o que el informe de ventas aún no traiga esas fechas.'}
          </p>
          {d.ultimoDiaConVenta && d.ultimoDiaConVenta !== d.desde && (
            <button onClick={() => onVerDia(d.ultimoDiaConVenta!)}
              style={{ marginTop: 12, padding: '9px 14px', borderRadius: 10, border: 'none', background: C.hero, color: '#fff', fontSize: 13, fontWeight: 700, cursor: 'pointer' }}>
              Ver el último día con ventas ({fFechaLarga(d.ultimoDiaConVenta)})
            </button>
          )}
        </div>
      </div>
    )
  }

  const refDia = d.referenciaDia
  const nombreDia = DIAS[diaSemana(d.desde)]

  return (
    <>
      {/* Hero: venta del rango */}
      <section style={{ background: C.hero, borderRadius: 20, padding: isDesktop ? '22px 24px' : '18px 18px', color: '#fff' }}>
        <p style={{ fontSize: 11, fontWeight: 700, letterSpacing: '.08em', color: '#94A3B8' }}>
          {esHoy ? 'VENDIDO HOY EN EL PDV' : 'VENTA NETA DEL PDV'}
        </p>
        <p style={{ fontSize: isDesktop ? 40 : 34, fontWeight: 800, letterSpacing: '-1px', lineHeight: 1.1, marginTop: 4 }}>{fPeso(k.neto)}</p>
        <p style={{ fontSize: 12.5, color: '#CBD5E1', marginTop: 3 }}>
          {fPeso(k.neto * IVA)} con IVA · {fNum(k.tickets)} boletas · {fL(k.litros)}
        </p>

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 14 }}>
          {unDia && refDia?.neto ? (
            <Comparacion
              titulo={`vs un ${nombreDia} promedio`}
              detalle={`${fPeso(refDia.neto)} · últimas ${refDia.dias} semanas`}
              pct={variacion(k.neto, refDia.neto)} />
          ) : null}
          {unDia && ritmo && esHoy && ritmo.pct !== null && (
            <Comparacion
              titulo={`ritmo hasta las ${fHora(ritmo.ultimaHora + 1)}`}
              detalle={`un ${nombreDia} normal llevaba ${fPeso(ritmo.refHasta)}`}
              pct={ritmo.pct} />
          )}
          {!unDia && (
            <Comparacion
              titulo={`vs los ${fNum(Math.round((new Date(d.hasta).getTime() - new Date(d.desde).getTime()) / 86400000) + 1)} días anteriores`}
              detalle={`${fPeso(d.previo.kpis.neto)} · ${fFecha(d.previo.desde)} – ${fFecha(d.previo.hasta)}`}
              pct={variacion(k.neto, d.previo.kpis.neto)} />
          )}
          <Comparacion
            titulo="vs año anterior"
            detalle={`${fPeso(d.anioAnterior.kpis.neto)} · ${unDia ? fFechaLarga(d.anioAnterior.desde) : `${fFecha(d.anioAnterior.desde, true)} – ${fFecha(d.anioAnterior.hasta, true)}`}`}
            pct={variacion(k.neto, d.anioAnterior.kpis.neto)} />
        </div>
      </section>

      {/* KPIs */}
      <div style={{ display: 'grid', gridTemplateColumns: isDesktop ? 'repeat(4, minmax(0, 1fr))' : 'repeat(2, minmax(0, 1fr))', gap: 10 }}>
        <Kpi icon={Receipt} tint={C.blue} tintSoft={C.blueSoft} label="Boletas" valor={fNum(k.tickets)}
          pct={unDia && refDia?.tickets ? variacion(k.tickets, refDia.tickets) : variacion(k.tickets, d.previo.kpis.tickets)}
          detalle={unDia && refDia?.tickets ? `${nombreDia} promedio: ${fNum(refDia.tickets)}` : !unDia ? `${fNum(k.tickets / Math.max(k.dias, 1), 0)} por día abierto` : undefined} />
        <Kpi icon={ShoppingBasket} tint={C.purple} tintSoft={C.purpleSoft} label="Ticket promedio" valor={fPeso(ticketProm)}
          pct={unDia ? undefined : variacion(ticketProm, ticketPromPrev)}
          detalle={`${fPeso(ticketProm * IVA)} con IVA · ${fNum(k.lineas / Math.max(k.tickets, 1), 1)} productos`} />
        <Kpi icon={Beer} tint={C.amber} tintSoft={C.amberSoft} label="Litros" valor={fL(k.litros)}
          pct={unDia ? undefined : variacion(k.litros, d.previo.kpis.litros)}
          detalle={`${fL(k.litrosSchop)} schop · ${fNum(k.latas)} latas`} />
        <Kpi icon={Percent} tint={C.red} tintSoft="#FEF2F2" label="Descuentos" valor={fPeso(k.descuentos)}
          detalle={brutoAntesDcto > 0 ? `${fNum((k.descuentos / brutoAntesDcto) * 100, 1)}% del precio de lista` : undefined} />
        {!unDia && (
          <>
            <Kpi icon={CalendarDays} tint={C.green} tintSoft={C.greenSoft} label="Promedio por día abierto" valor={fPeso(k.neto / Math.max(k.dias, 1))}
              detalle={`${fNum(k.dias)} días con venta`} />
            <MejorDia serie={d.serie} onVerDia={onVerDia} />
          </>
        )}
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: isDesktop ? 'minmax(0, 1.25fr) minmax(0, 1fr)' : 'minmax(0, 1fr)', gap: isDesktop ? 18 : 14, alignItems: 'start' }}>
        <TopProductos productos={d.productos} total={k.neto} />
        <div style={{ display: 'flex', flexDirection: 'column', gap: isDesktop ? 18 : 14, minWidth: 0 }}>
          <Mix d={d} />
          <PorHora porHora={d.porHora} referencia={unDia ? (refDia?.porHora ?? null) : null}
            dias={unDia ? 1 : Math.max(k.dias, 1)} nombreDia={nombreDia} esHoy={esHoy} />
        </div>
      </div>

      {!unDia && d.serie.length > 1 && (
        <div style={{ display: 'grid', gridTemplateColumns: isDesktop ? 'minmax(0, 1.6fr) minmax(0, 1fr)' : 'minmax(0, 1fr)', gap: isDesktop ? 18 : 14, alignItems: 'start' }}>
          <SerieDiaria serie={d.serie} onVerDia={onVerDia} />
          {d.serie.length >= 7 && <PorDiaSemana serie={d.serie} />}
        </div>
      )}

      <p style={{ fontSize: 11, color: C.faint, textAlign: 'center', lineHeight: 1.5 }}>
        Montos netos (sin IVA) del cliente &quot;Cliente PDV&quot; del informe de ventas; ferias y BaseCamp van aparte.
        {d.ultimaCarga && <> Informe cargado el {new Date(d.ultimaCarga).toLocaleString('es-CL', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'America/Santiago' })}.</>}
      </p>
    </>
  )
}

function Comparacion({ titulo, detalle, pct }: { titulo: string; detalle: string; pct: number | null }) {
  return (
    <div style={{ background: C.heroSoft, borderRadius: 12, padding: '9px 12px', minWidth: 0, flex: '1 1 180px' }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
        <span style={{ fontSize: 11.5, color: '#CBD5E1', fontWeight: 600 }}>{titulo}</span>
        <Delta pct={pct} oscuro />
      </div>
      <p style={{ fontSize: 11, color: '#94A3B8', marginTop: 2, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{detalle}</p>
    </div>
  )
}

function MejorDia({ serie, onVerDia }: { serie: PdvResumen['serie']; onVerDia: (f: string) => void }) {
  const mejor = serie.reduce<PdvResumen['serie'][number] | null>((m, x) => (!m || x.neto > m.neto ? x : m), null)
  if (!mejor) return null
  return (
    <button onClick={() => onVerDia(mejor.fecha)} style={{ border: 'none', padding: 0, background: 'none', textAlign: 'left', cursor: 'pointer', font: 'inherit', minWidth: 0 }}>
      <Kpi icon={TrendingUp} tint={C.hero} tintSoft="#E2E8F0" label="Mejor día" valor={fPeso(mejor.neto)}
        detalle={`${fFechaLarga(mejor.fecha)} · ${fNum(mejor.tickets)} boletas`} />
    </button>
  )
}

// ── Productos más vendidos ───────────────────────────────────────────────────
type OrdenProd = 'neto' | 'litros' | 'tickets'
function TopProductos({ productos, total }: { productos: PdvProducto[]; total: number }) {
  const [orden, setOrden] = useState<OrdenProd>('neto')
  const [cat, setCat] = useState<string>('Todos')
  const [todos, setTodos] = useState(false)

  const lista = useMemo(() => {
    return productos
      .filter(p => p.neto > 0 || p.litros > 0)
      .filter(p => cat === 'Todos' || p.categoria === cat)
      .sort((a, b) => b[orden] - a[orden])
  }, [productos, orden, cat])
  const visibles = todos ? lista : lista.slice(0, 10)
  const max = Math.max(...lista.map(p => p[orden]), 1)
  const cats = ['Todos', ...['Cerveza', 'Kombucha', 'Otros'].filter(c => productos.some(p => p.categoria === c))]

  return (
    <Tarjeta titulo="PRODUCTOS QUE MÁS SALIERON" subtitulo={`${lista.length} productos · neto con descuentos ya restados`}>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 12, justifyContent: 'space-between' }}>
        <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
          {cats.map(c => {
            const on = c === cat
            return (
              <button key={c} onClick={() => setCat(c)}
                style={{
                  padding: '5px 10px', borderRadius: 100, fontSize: 12, fontWeight: on ? 700 : 500, cursor: 'pointer',
                  border: `1px solid ${on ? C.hero : C.line}`, background: on ? C.hero : C.card, color: on ? '#fff' : C.muted,
                  display: 'inline-flex', alignItems: 'center', gap: 5,
                }}>
                {c !== 'Todos' && <span style={{ width: 8, height: 8, borderRadius: 2, background: COLOR_CAT[c] }} />}
                {c === 'Todos' ? 'Todos' : NOMBRE_CAT[c]}
              </button>
            )
          })}
        </div>
        <div style={{ display: 'flex', gap: 2, background: C.bg, borderRadius: 9, padding: 2 }}>
          {([['neto', '$'], ['litros', 'Litros'], ['tickets', 'Boletas']] as const).map(([key, label]) => (
            <button key={key} onClick={() => setOrden(key)}
              style={{
                padding: '4px 10px', borderRadius: 7, border: 'none', fontSize: 12, cursor: 'pointer',
                background: orden === key ? C.card : 'transparent', color: orden === key ? C.text : C.muted,
                fontWeight: orden === key ? 700 : 500, boxShadow: orden === key ? '0 1px 2px rgba(15,23,42,.1)' : 'none',
              }}>
              {label}
            </button>
          ))}
        </div>
      </div>

      <ol style={{ listStyle: 'none', padding: 0, margin: 0, display: 'flex', flexDirection: 'column', gap: 10 }}>
        {visibles.map((p, i) => {
          const color = COLOR_CAT[p.categoria] ?? C.purple
          const formato = [
            p.litrosSchop > 0 ? `${fL(p.litrosSchop)} schop` : null,
            p.latas >= 0.5 ? `${fNum(p.latas)} latas` : null,
          ].filter(Boolean).join(' · ')
          const valor = orden === 'neto' ? fPeso(p.neto) : orden === 'litros' ? fL(p.litros) : `${fNum(p.tickets)} boletas`
          return (
            <li key={p.producto} style={{ display: 'grid', gridTemplateColumns: '22px minmax(0, 1fr) auto', gap: 8, alignItems: 'center' }}>
              <span style={{ fontSize: 12, fontWeight: 700, color: i < 3 ? C.text : C.faint, textAlign: 'right' }}>{i + 1}</span>
              <div style={{ minWidth: 0 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6, minWidth: 0 }}>
                  <span style={{ width: 8, height: 8, borderRadius: 2, background: color, flexShrink: 0 }} title={NOMBRE_CAT[p.categoria] ?? p.categoria} />
                  <span style={{ fontSize: 13, fontWeight: 600, color: C.text, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{p.producto}</span>
                </div>
                <div style={{ height: 6, background: C.bg, borderRadius: 4, marginTop: 5, overflow: 'hidden' }}>
                  <div style={{ width: `${Math.max((p[orden] / max) * 100, 1.5)}%`, height: '100%', background: color, borderRadius: 4 }} />
                </div>
                <p style={{ fontSize: 11, color: C.muted, marginTop: 3, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {[formato, orden !== 'tickets' ? `${fNum(p.tickets)} boletas` : null, p.descuento > 0 ? `dcto ${fPeso(p.descuento)}` : null].filter(Boolean).join(' · ')}
                </p>
              </div>
              <div style={{ textAlign: 'right' }}>
                <p style={{ fontSize: 13, fontWeight: 700, color: C.text, whiteSpace: 'nowrap' }}>{valor}</p>
                {orden === 'neto' && total > 0 && <p style={{ fontSize: 11, color: C.faint }}>{fNum((p.neto / total) * 100, 1)}%</p>}
              </div>
            </li>
          )
        })}
      </ol>
      {lista.length > 10 && (
        <button onClick={() => setTodos(v => !v)}
          style={{ marginTop: 12, width: '100%', padding: '8px', borderRadius: 10, border: `1px solid ${C.line}`, background: C.card, fontSize: 12, fontWeight: 600, color: C.blue, cursor: 'pointer' }}>
          {todos ? 'Ver sólo los 10 primeros' : `Ver los ${lista.length} productos`}
        </button>
      )}
    </Tarjeta>
  )
}

// ── Mix por categoría y formato ──────────────────────────────────────────────
function Mix({ d }: { d: PdvResumen }) {
  const porCat = ['Cerveza', 'Kombucha', 'Otros'].map(c => {
    const ps = d.productos.filter(p => p.categoria === c)
    return { key: c, nombre: NOMBRE_CAT[c], color: COLOR_CAT[c], neto: ps.reduce((s, p) => s + p.neto, 0), litros: ps.reduce((s, p) => s + p.litros, 0) }
  }).filter(x => x.neto > 0)
  const total = porCat.reduce((s, x) => s + x.neto, 0) || 1
  const formatos = d.envases.filter(e => e.neto > 0)

  return (
    <Tarjeta titulo="QUÉ SE VENDE" subtitulo="Participación en la venta neta">
      {/* Barra apilada con 2px de separación entre segmentos */}
      <div style={{ display: 'flex', gap: 2, height: 14, borderRadius: 4, overflow: 'hidden', marginBottom: 10 }}>
        {porCat.map(x => (
          <div key={x.key} title={`${x.nombre}: ${fPeso(x.neto)}`} style={{ width: `${(x.neto / total) * 100}%`, background: x.color }} />
        ))}
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginBottom: 14 }}>
        {porCat.map(x => (
          <div key={x.key} style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12.5 }}>
            <span style={{ width: 10, height: 10, borderRadius: 3, background: x.color, flexShrink: 0 }} />
            <span style={{ color: C.text, fontWeight: 600, flex: 1 }}>{x.nombre}</span>
            <span style={{ color: C.muted }}>{x.litros > 0 ? fL(x.litros) : ''}</span>
            <span style={{ color: C.text, fontWeight: 700, minWidth: 44, textAlign: 'right' }}>{fNum((x.neto / total) * 100)}%</span>
          </div>
        ))}
      </div>
      <p style={{ fontSize: 10.5, fontWeight: 700, color: C.faint, letterSpacing: '.06em', marginBottom: 6 }}>POR FORMATO</p>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(120px, 1fr))', gap: 8 }}>
        {formatos.map(e => (
          <div key={e.grupo} style={{ background: C.bg, borderRadius: 10, padding: '9px 10px' }}>
            <p style={{ fontSize: 11.5, color: C.muted, fontWeight: 600 }}>{e.grupo}</p>
            <p style={{ fontSize: 15, fontWeight: 800, color: C.text, marginTop: 1 }}>{fPeso(e.neto)}</p>
            <p style={{ fontSize: 11, color: C.muted }}>
              {e.litros > 0 ? `${fL(e.litros)} · ` : ''}{fNum(e.tickets)} boletas
            </p>
          </div>
        ))}
      </div>
    </Tarjeta>
  )
}

// ── Venta por hora ───────────────────────────────────────────────────────────
function PorHora({ porHora, referencia, dias, nombreDia, esHoy }: {
  porHora: PdvHora[]; referencia: PdvHora[] | null; dias: number; nombreDia: string; esHoy: boolean
}) {
  const [hover, setHover] = useState<number | null>(null)
  // La hora 0 suele ser una venta sin hora registrada: se muestra sólo si trae plata
  const horasConDato = [...porHora, ...(referencia ?? [])].map(h => h.hora).filter(h => h > 0)
  if (!porHora.length || !horasConDato.length) return null
  const desde = Math.min(...horasConDato), hasta = Math.max(...horasConDato)
  const horas = Array.from({ length: hasta - desde + 1 }, (_, i) => desde + i)
  const real = new Map(porHora.map(h => [h.hora, { neto: h.neto / dias, tickets: h.tickets / dias }]))
  const ref = new Map((referencia ?? []).map(h => [h.hora, h]))
  const max = Math.max(...horas.map(h => Math.max(real.get(h)?.neto ?? 0, ref.get(h)?.neto ?? 0)), 1)
  const pico = horas.reduce((m, h) => ((real.get(h)?.neto ?? 0) > (real.get(m)?.neto ?? 0) ? h : m), horas[0])
  const sel = hover ?? pico
  const r = real.get(sel), rf = ref.get(sel)

  return (
    <Tarjeta titulo="VENTA POR HORA" subtitulo={dias > 1 ? 'Promedio por día abierto, según la hora de la boleta' : 'Según la hora de la boleta'}>
      <p style={{ fontSize: 12.5, color: C.text, marginBottom: 8, minHeight: 18 }}>
        <Clock size={13} color={C.muted} style={{ verticalAlign: '-2px', marginRight: 5 }} />
        <b>{fHora(sel)}–{fHora(sel + 1)}</b>{hover === null ? ' (hora peak)' : ''}: {fPeso(r?.neto ?? 0)} · {fNum(r?.tickets ?? 0, dias > 1 ? 1 : 0)} boletas
        {rf && <span style={{ color: C.muted }}> · {nombreDia} prom. {fPeso(rf.neto)}</span>}
      </p>
      <div style={{ display: 'flex', alignItems: 'flex-end', gap: 3, height: 120, borderBottom: `1px solid ${C.line}` }}
        onMouseLeave={() => setHover(null)}>
        {horas.map(h => {
          const v = real.get(h)?.neto ?? 0
          const vr = ref.get(h)?.neto
          return (
            <div key={h} onMouseEnter={() => setHover(h)} onClick={() => setHover(h)}
              style={{ flex: 1, height: '100%', position: 'relative', display: 'flex', alignItems: 'flex-end', cursor: 'pointer' }}>
              <div style={{
                width: '100%', height: `${(v / max) * 100}%`, minHeight: v > 0 ? 2 : 0,
                background: h === sel ? C.blue : '#93C5FD', borderRadius: '4px 4px 0 0',
              }} />
              {vr !== undefined && (
                <div style={{ position: 'absolute', left: -1, right: -1, bottom: `${(vr / max) * 100}%`, height: 2, background: C.hero, borderRadius: 1 }} />
              )}
            </div>
          )
        })}
      </div>
      <div style={{ display: 'flex', gap: 3, marginTop: 4 }}>
        {horas.map(h => (
          <span key={h} style={{ flex: 1, fontSize: 9.5, color: C.faint, textAlign: 'center' }}>{(h - desde) % 2 === 0 ? h : ''}</span>
        ))}
      </div>
      {referencia && referencia.length > 0 && (
        <div style={{ display: 'flex', gap: 14, marginTop: 8, fontSize: 11, color: C.muted, flexWrap: 'wrap' }}>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
            <span style={{ width: 10, height: 10, borderRadius: 2, background: '#93C5FD' }} /> {esHoy ? 'Hoy' : 'Este día'}
          </span>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
            <span style={{ width: 12, height: 2, background: C.hero }} /> {nombreDia} promedio (8 semanas)
          </span>
        </div>
      )}
    </Tarjeta>
  )
}

// ── Venta día por día ────────────────────────────────────────────────────────
function SerieDiaria({ serie, onVerDia }: { serie: PdvResumen['serie']; onVerDia: (f: string) => void }) {
  const [hover, setHover] = useState<string | null>(null)
  // Rellena los días sin venta (cerrado) para que el eje sea continuo
  const dias: { fecha: string; neto: number; tickets: number }[] = []
  const porFecha = new Map(serie.map(s => [s.fecha, s]))
  for (let f = serie[0].fecha; f <= serie[serie.length - 1].fecha; f = sumarDias(f, 1))
    dias.push({ fecha: f, neto: porFecha.get(f)?.neto ?? 0, tickets: porFecha.get(f)?.tickets ?? 0 })
  const max = Math.max(...dias.map(x => x.neto), 1)
  const prom = serie.reduce((s, x) => s + x.neto, 0) / serie.length
  const sel = dias.find(x => x.fecha === hover)
  const pocas = dias.length <= 40

  return (
    <Tarjeta titulo="VENTA DÍA POR DÍA" subtitulo="Toca un día para ver su detalle">
      <p style={{ fontSize: 12.5, color: C.text, marginBottom: 8, minHeight: 18, textTransform: sel ? 'capitalize' : undefined }}>
        {sel ? <><b>{fFechaLarga(sel.fecha)}</b>: {fPeso(sel.neto)} · {fNum(sel.tickets)} boletas</>
          : <span style={{ color: C.muted, textTransform: 'none' }}>Línea: promedio por día abierto ({fPeso(prom)})</span>}
      </p>
      <div style={{ position: 'relative', display: 'flex', alignItems: 'flex-end', gap: pocas ? 3 : 1, height: 140, borderBottom: `1px solid ${C.line}` }}
        onMouseLeave={() => setHover(null)}>
        <div style={{ position: 'absolute', left: 0, right: 0, bottom: `${(prom / max) * 100}%`, borderTop: `1px dashed ${C.faint}`, pointerEvents: 'none' }} />
        {dias.map(x => {
          const finde = [5, 6].includes(diaSemana(x.fecha))
          return (
            <div key={x.fecha} onMouseEnter={() => setHover(x.fecha)} onClick={() => x.neto > 0 && onVerDia(x.fecha)}
              style={{ flex: 1, height: '100%', display: 'flex', alignItems: 'flex-end', cursor: x.neto > 0 ? 'pointer' : 'default' }}>
              <div style={{
                width: '100%', height: `${(x.neto / max) * 100}%`, minHeight: x.neto > 0 ? 2 : 0,
                background: x.fecha === hover ? C.blue : finde ? '#60A5FA' : '#BFDBFE', borderRadius: pocas ? '4px 4px 0 0' : '2px 2px 0 0',
              }} />
            </div>
          )
        })}
      </div>
      <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 4, fontSize: 10, color: C.faint }}>
        <span>{fFecha(dias[0].fecha)}</span><span>{fFecha(dias[dias.length - 1].fecha)}</span>
      </div>
      <div style={{ display: 'flex', gap: 14, marginTop: 8, fontSize: 11, color: C.muted, flexWrap: 'wrap' }}>
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}><span style={{ width: 10, height: 10, borderRadius: 2, background: '#BFDBFE' }} /> Dom a jue</span>
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}><span style={{ width: 10, height: 10, borderRadius: 2, background: '#60A5FA' }} /> Viernes y sábado</span>
      </div>
    </Tarjeta>
  )
}

function PorDiaSemana({ serie }: { serie: PdvResumen['serie'] }) {
  // Lunes primero; promedio sólo sobre los días que abrieron
  const acc = Array.from({ length: 7 }, () => ({ neto: 0, tickets: 0, n: 0 }))
  for (const s of serie) {
    const i = (diaSemana(s.fecha) + 6) % 7
    acc[i].neto += s.neto; acc[i].tickets += s.tickets; acc[i].n += 1
  }
  const filas = acc.map((a, i) => ({ dia: DIAS_CORTO[i], prom: a.n ? a.neto / a.n : 0, tickets: a.n ? a.tickets / a.n : 0, n: a.n }))
  const max = Math.max(...filas.map(f => f.prom), 1)
  const total = filas.reduce((s, f) => s + f.prom, 0) || 1
  return (
    <Tarjeta titulo="DÍA DE LA SEMANA" subtitulo="Venta promedio de cada día (sólo días abiertos)">
      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        {filas.map(f => (
          <div key={f.dia} style={{ display: 'grid', gridTemplateColumns: '34px minmax(0, 1fr) auto', gap: 8, alignItems: 'center' }}>
            <span style={{ fontSize: 12, fontWeight: 600, color: C.text }}>{f.dia}</span>
            <div style={{ height: 14, background: C.bg, borderRadius: 4, overflow: 'hidden' }}>
              <div style={{ width: `${(f.prom / max) * 100}%`, height: '100%', background: C.blue, borderRadius: 4 }} />
            </div>
            <span style={{ fontSize: 12, color: C.text, fontWeight: 700, textAlign: 'right', whiteSpace: 'nowrap' }}>
              {f.n ? fPeso(f.prom) : '—'}
              <span style={{ color: C.faint, fontWeight: 500 }}> {f.n ? `${fNum((f.prom / total) * 100)}%` : ''}</span>
            </span>
          </div>
        ))}
      </div>
    </Tarjeta>
  )
}
