// Token interno/canónico — coincide con valores reales en la BD (no tocar:
// se usa como scope de queries `.in('vendedor_actual', VENDEDORES)`).
export type Vendedor = 'Vendedor 1'

export const VENDEDORES: Vendedor[] = ['Vendedor 1']

// Histórico consolidado en BD. Las ventas pasadas se relabelaron a
// 'Equipo Ventas' (Javier/Carlos ya no trabajan acá — datos despersonalizados).
export const VENDEDORES_DB = ['Equipo Ventas'] as const

// ─── GRUPOS DE VENDEDORES ────────────────────────────────────────────────────
// Fuente única de verdad para la organización de vendedores.
// Cada clave es el NOMBRE DE DISPLAY en la app.
// Cada valor es la lista de nombres que pueden aparecer en ventas.vendedor_actual.
//
// Para activar un vendedor regional: agregar su nombre real al array de la región.
// Ejemplo cuando llegue la persona de RM:
//   'R. Metropolitana': ['Región Metropolitana', 'Juan Pérez']
//
export const VENDEDOR_GRUPOS: Record<string, string[]> = {
  // histórico despersonalizado + ex-vendedores + cuentas internas/admin que
  // quedaron como dueños de algunos clientes en la BD (clientes.vendedor).
  // 'Transición 1' y 'Transición 2': nombres que el ERP empezó a usar (jul 2026)
  // para la cartera de Valdivia tras la salida de Javier/Carlos — van al mismo
  // grupo para no cortar las series históricas.
  'Equipo Ventas':     ['Equipo Ventas', 'Vendedor 1', 'Javier Badilla', 'Carlos Urrejola', 'Transición 1', 'Transición 2', 'Claudio Heufemann', 'Douglas Koenig', 'Mariel Lillo', 'Rodrigo Solis', 'Benja Alarcón', 'CERVECERÍA'],
  'Ecommerce':         ['OnLine'],
  // Yadro va con las dos grafías a propósito: la BD las tiene inconsistentes
  // (users → 'Favijancic' con v, clientes.vendedor → 'Fabijancic' con b) y no
  // sabemos cuál usará el ERP cuando empiece a reportar sus ventas.
  // Claves con nombre de persona (no de región) — dato de Benjamín,
  // 2026-08-25: Metropolitana y Araucanía se identifican por quién las
  // atiende, mismo criterio ya usado en Los Ríos/Los Lagos vía VENDEDOR_ALIAS.
  'Yadro Fabijancic':  ['Región Metropolitana', 'Yadro Fabijancic', 'Yadro Favijancic'],
  'Marcelo Diaz':      ['Región de la Araucanía', 'Marcelo Diaz'],
  // Nicol: el ERP la tuvo con su correo hasta abr-2026 y ahora con su nombre.
  // Sin estos nombres su cartera no entraba a VENDEDORES_SCOPE (2026-12-28).
  'R. de los Ríos':    ['Región de los Ríos', 'Nicol Delgado', 'nicol.delgado@elregresobeer.com', 'Los Rios', 'Los Ríos'],
  // El ERP carga esta cartera con DOS nombres a la vez ('Los Lagos' y 'Marion'):
  // son la misma vendedora y siempre se suman (Claudio, 2026-12-28).
  'R. de los Lagos':   ['Región de los Lagos', 'Marion Meza', 'Marion', 'Los Lagos'],
}

// Mapeo BD → display (derivado de VENDEDOR_GRUPOS — no editar manualmente)
export const VENDEDOR_DISPLAY: Record<string, string> = Object.entries(VENDEDOR_GRUPOS)
  .flatMap(([display, dbNames]) => dbNames.map(n => [n, display] as [string, string]))
  .reduce((acc, [k, v]) => ({ ...acc, [k]: v }), {} as Record<string, string>)

/**
 * Alias de una MISMA cartera cuando el ERP renombra a quien la lleva.
 * Distinto de VENDEDOR_GRUPOS: eso agrupa por región/equipo (varias personas),
 * esto unifica nombres que son la misma cartera a lo largo del tiempo.
 *
 * Se usa en el ranking por vendedor: sin esto, tras un renombre la misma
 * cartera aparece dos veces (las ventas viejas quedan bajo el nombre anterior
 * porque el ERP ya no las reporta con el nuevo).
 *
 * clave = nombre viejo en `ventas.vendedor_actual` → valor = nombre vigente.
 */
export const VENDEDOR_ALIAS: Record<string, string> = {
  // Cartera de Los Ríos / Los Lagos: el ERP la ha renombrado varias veces
  // (Javier Badilla → 'Transición 2' → 'Los Rios' sin tilde → ahora la
  // atiende Nicole Delgado, que el ERP reporta con su email). Carlos
  // Urrejola → 'Transición 1' → 'Los Lagos' → ahora la atiende Marion Meza.
  // Dato de Claudio, 2026-08-21: unificar Los Ríos bajo "Nicole Delgado" y
  // renombrar Los Lagos a "Marion Meza" (nuevas vendedoras a cargo).
  // TODOS los nombres que el ERP haya usado para esta misma cartera se
  // mapean al nombre limpio final, para que no vuelva a aparecer partida en
  // el ranking la próxima vez que el ERP la vuelva a renombrar.
  'Javier Badilla':              'Nicol Delgado',
  'Transición 2':                'Nicol Delgado',
  'Los Rios':                    'Nicol Delgado', // el ERP lo reporta sin tilde
  'Los Ríos':                    'Nicol Delgado', // nombre anterior de esta cartera
  'nicol.delgado@elregresobeer.com': 'Nicol Delgado',
  'Carlos Urrejola':             'Marion Meza',
  'Transición 1':                'Marion Meza',
  'Los Lagos':                   'Marion Meza', // nombre anterior de esta cartera
  // El ERP sigue usando 'Los Lagos' y 'Marion' al mismo tiempo (dic-2026: 9 y 30
  // pedidos). Son la misma vendedora: toda venta de cualquiera de los dos suma a
  // la Región de los Lagos. En SQL la regla equivalente es fn_cartera_vigente().
  'Marion':                      'Marion Meza',
  // Yadro: la BD tiene dos grafías del apellido; se unifica a la del ERP
  'Yadro Favijancic': 'Yadro Fabijancic',
}

/** Nombre vigente de un vendedor, resolviendo alias por renombre. */
export function vendedorCanonico(nombre: string | null | undefined): string {
  if (!nombre) return ''
  return VENDEDOR_ALIAS[nombre] ?? nombre
}

/** Inverso de vendedorCanonico: dado el nombre vigente (ej. "Los Ríos"),
 *  devuelve TODOS los nombres crudos del ERP que resuelven a él (incluido
 *  el propio nombre vigente, porque puede aparecer tal cual en la BD).
 *  Se usa para filtrar `ventas.vendedor_actual` por el vendedor/región que
 *  se ve en el ranking, sin perder ventas históricas bajo un nombre viejo. */
export function nombresErpDe(vigente: string): string[] {
  const raws = Object.entries(VENDEDOR_ALIAS).filter(([, v]) => v === vigente).map(([k]) => k)
  return [...new Set([vigente, ...raws])]
}

/** Nombres crudos del ERP de TODOS los canónicos dados — para pasar a los RPC
 *  de Supabase, que filtran sobre el valor crudo de `vendedor_actual` (no
 *  conocen `vendedorCanonico`). Reutiliza `nombresErpDe` por cada uno, así
 *  que si el ERP vuelve a renombrar una cartera basta con agregar el alias
 *  nuevo a VENDEDOR_ALIAS una sola vez — no hay que tocar cada RPC de nuevo
 *  (bug real, dos veces: "Los Rios" 28-ago-2026 y "Marion" sin apellido
 *  10-sep-2026, ambos con listas de nombres crudos hardcodeadas a mano). */
export function erpNamesDeGrupo(canonicos: readonly string[]): string[] {
  return [...new Set(canonicos.flatMap(nombresErpDe))]
}

/**
 * Vendedores cuya venta cuenta en el módulo /ventas (dashboard, "Venta área
 * comercial", listados de clientes/pedidos/productos, gráficos) — decisión de
 * Claudio, 2026-09-10: sólo su equipo de terreno + él + el canal OnLine.
 * Fuera a propósito: CERVECERÍA (canal del salón de degustación, no de un
 * vendedor de terreno), Rodrigo Solis (cuenta interna), Incobrable/No indica.
 *
 * Nombres CANÓNICOS — se resuelven a los valores crudos del ERP con
 * `erpNamesDeGrupo` (arriba) antes de pasarlos a un RPC.
 */
export const VENDEDORES_AREA_VENTAS = [
  'Yadro Fabijancic',
  'Marcelo Diaz',
  'Marion Meza',
  'Nicol Delgado',
  'Claudio Heufemann',
  'OnLine',
] as const

/**
 * Marcador para los RPC de /ventas: además de los vendedores, cuentan los
 * clientes de la tabla `ventas_clientes_extra_area` (desde su fecha), aunque
 * el ERP los tenga bajo un vendedor de fuera del área — ej. Cliente Birra
 * (CERVECERÍA) y La Confluencia SUP (Douglas Koenig), pedido de Claudio del
 * 24-sep-2026. Ver supabase/migrations/ventas_clientes_extra_area.sql.
 */
export const MARCADOR_CLIENTES_EXTRA_AREA = '@area_ventas'

/** Listo para pasar como `p_vendedores` a los RPC de /ventas. */
export const VENDEDORES_AREA_VENTAS_ERP: string[] = [
  ...erpNamesDeGrupo(VENDEDORES_AREA_VENTAS),
  MARCADOR_CLIENTES_EXTRA_AREA,
]

// Scope completo: todos los nombres de BD aceptados en consultas y reportes
export const VENDEDORES_SCOPE: string[] = Object.values(VENDEDOR_GRUPOS).flat()

/**
 * Vendedores regionales activos (tienen login propio y cartera de clientes
 * asignada en `clientes.vendedor`) — fuente para los botones "macro" de
 * filtro por vendedor en /ventas/clientes. Para activar uno nuevo: agregar
 * su nombre canónico acá (y, si el ERP lo va a renombrar, su alias en
 * VENDEDOR_ALIAS arriba).
 */
export const VENDEDORES_CARTERA_ACTIVAS = [
  'Nicol Delgado',
  'Marion Meza',
  'Marcelo Diaz',
  'Yadro Fabijancic',
] as const

/**
 * Valores de `deudores.vendedor` / `clientes.vendedor` que el ERP usa para
 * "aparcar" deuda que no es cartera de nadie: castigada (incobrable) o de
 * cuentas internas. No son personas y ensucian cualquier total de cobranza
 * (dato de Claudio, 2026-09-01: los vendedores son Marion, Nicol, Yadro y
 * Marcelo — todo lo demás no va en la suma).
 */
export const VENDEDORES_INCOBRABLES = ['Incobrable', 'Incobrable 2024', 'Incobrable 2025']

/**
 * Carteras que se cobran en el módulo Deudores. Son las 4 de venta MÁS la de
 * Claudio, que lleva sus propias cuentas (supermercados y distribuidoras:
 * Teja Market, El Trébol, los Eltit) y cuya deuda también hay que perseguir
 * — 12 deudores por ~$9M al 1-sep-2026, la segunda cartera más grande.
 *
 * Lista aparte de VENDEDORES_CARTERA_ACTIVAS a propósito: esa alimenta los
 * filtros de /ventas/clientes, donde Claudio no es un vendedor de terreno.
 */
export const VENDEDORES_CARTERA_COBRANZA = [
  ...VENDEDORES_CARTERA_ACTIVAS,
  'Claudio Heufemann',
] as const

export type GrupoCartera = 'vendedor' | 'incobrable' | 'otros'

/** Clasifica un `vendedor` crudo del ERP en las 3 carteras que usa Deudores. */
export function grupoCarteraDe(vendedor: string | null | undefined): GrupoCartera {
  if (vendedor && VENDEDORES_INCOBRABLES.includes(vendedor)) return 'incobrable'
  const canonico = vendedorCanonico(vendedor)
  return (VENDEDORES_CARTERA_COBRANZA as readonly string[]).includes(canonico) ? 'vendedor' : 'otros'
}

/**
 * Etiqueta con que la app MUESTRA cada cartera de venta — decisión de
 * Claudio, 2026-10-19: en pantalla se ve la zona/canal, no el nombre de la
 * persona. Es SÓLO display: los datos, filtros, queries, permisos y
 * comisiones siguen usando el nombre canónico (clave de este mapa).
 * Para cambiar una etiqueta, se edita acá y nada más.
 */
export const ETIQUETA_CARTERA: Record<string, { larga: string; corta: string; ini: string }> = {
  'Yadro Fabijancic':  { larga: 'Región Metropolitana',   corta: 'Metropolitana', ini: 'RM' },
  'Marion Meza':       { larga: 'Región de los Lagos',    corta: 'Los Lagos',     ini: 'LL' },
  'Nicol Delgado':     { larga: 'Región de los Ríos',     corta: 'Los Ríos',      ini: 'LR' },
  'Marcelo Diaz':      { larga: 'Región de la Araucanía', corta: 'Araucanía',     ini: 'AR' },
  'Claudio Heufemann': { larga: 'Retail',                 corta: 'Retail',        ini: 'RE' },
  // Canal, no persona: el ERP lo trae como vendedor 'OnLine' (Claudio, 2026-12-22).
  'OnLine':            { larga: 'Ecommerce',              corta: 'Ecommerce',     ini: 'EC' },
}

/** Otros nombres con que aparece la misma persona (login de la app, nombre
 *  de región crudo del ERP) → nombre canónico de ETIQUETA_CARTERA. */
const NOMBRE_A_CARTERA: Record<string, string> = {
  // Primer nombre: así los guarda territorios_responsables (Control comercial)
  'Yadro':                  'Yadro Fabijancic',
  'Marion M.':              'Marion Meza',
  'Nicol':                  'Nicol Delgado',
  'Marcelo':                'Marcelo Diaz',
  'Claudio':                'Claudio Heufemann',
  'Claudio H.':             'Claudio Heufemann',
  'Marcelo D.':             'Marcelo Diaz',
  'Región Metropolitana':   'Yadro Fabijancic',
  'Región de la Araucanía': 'Marcelo Diaz',
  'Región de los Ríos':     'Nicol Delgado',
  'R. de los Ríos':         'Nicol Delgado',
  'Región de los Lagos':    'Marion Meza',
  'R. de los Lagos':        'Marion Meza',
}

// La etiqueta misma también resuelve, así aplicar el helper dos veces no rompe nada
const ETIQUETA_A_CARTERA: Record<string, string> = Object.fromEntries(
  Object.entries(ETIQUETA_CARTERA).map(([canonico, e]) => [e.larga, canonico]),
)

function carteraDe(nombre: string): string | null {
  const n = nombre.trim()
  const c = NOMBRE_A_CARTERA[n] ?? ETIQUETA_A_CARTERA[n] ?? vendedorCanonico(n)
  if (ETIQUETA_CARTERA[c]) return c
  // El ERP a veces trae el correo con otra capitalización
  const lower = vendedorCanonico(n.toLowerCase())
  return ETIQUETA_CARTERA[lower] ? lower : null
}

const sinTildes = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim()

/** Cartera que nombra un texto libre: "Los Lagos", "Marion" o "Región de los
 *  Lagos" → "Marion Meza". `null` si no calza con ninguna o calza con varias.
 *  Para filtrar ventas se usa junto a `nombresErpDe`: comparar el texto contra
 *  la columna cruda dejaría fuera los otros nombres de la misma cartera. */
export function carteraBuscada(texto: string | null | undefined): string | null {
  const q = sinTildes(texto ?? '')
  if (!q) return null
  const exacta = carteraDe(texto!)
  if (exacta) return exacta
  const calzan = Object.entries(ETIQUETA_CARTERA).filter(([canonico, e]) =>
    [e.larga, ...nombresErpDe(canonico)].some(n => sinTildes(n).includes(q)))
  return calzan.length === 1 ? calzan[0][0] : null
}

/** Nombre a MOSTRAR de un vendedor ("Nicol Delgado" → "Región de los Ríos").
 *  Acepta cualquier variante (ERP, alias, login). Si no es una cartera con
 *  etiqueta, devuelve el nombre tal cual. */
export function etiquetaVendedor(nombre: string | null | undefined): string {
  if (!nombre) return ''
  const c = carteraDe(nombre)
  return c ? ETIQUETA_CARTERA[c].larga : nombre
}

/** Igual que etiquetaVendedor pero, si no es una cartera con etiqueta, cae al
 *  grupo de VENDEDOR_DISPLAY (ex-vendedores → "Equipo Ventas") y a '—'. */
export function dspVendedor(v: string | null | undefined): string {
  if (!v) return '—'
  return carteraDe(v) ? etiquetaVendedor(v) : (VENDEDOR_DISPLAY[v] ?? v)
}

/** Iniciales para avatares: la de la zona si es cartera ("RM"), si no las
 *  del nombre ("Douglas Koenig" → "DK"). */
export function inicialesVendedor(v: string | null | undefined): string {
  if (!v) return ''
  const c = carteraDe(v)
  if (c) return ETIQUETA_CARTERA[c].ini
  return v.split(/\s+/).filter(Boolean).map(p => p[0]).join('').slice(0, 2).toUpperCase()
}

/** Nombre corto para chips y tarjetas ("Nicol Delgado" → "Los Ríos"). */
export const nombreCorto = (v: string) => {
  const c = carteraDe(v ?? '')
  return c ? ETIQUETA_CARTERA[c].corta : (v ?? '').split(' ')[0]
}

export const CATEGORIAS_NEGOCIO = [
  'Bar',
  'Minimarket',
  'Cafetería',
  'Botillería',
  'Almacén',
  'Restaurante',
  'Supermercado',
  'Distribuidor',
  'Actividades Turísticas',
  'Cliente Directo',
  'Otros',
] as const

/**
 * Lista maestra de clientes internos a excluir de todas las vistas y cálculos.
 * FUENTE ÚNICA DE VERDAD — no duplicar en otros archivos.
 *
 * Comparación: siempre case-insensitive con esClienteExcluido().
 * Todos los strings están en minúscula para evitar variantes.
 */
export const CLIENTES_EXCLUIR = [
  // Movimientos de personal de ventas. Prefijo abierto a propósito: antes había
  // una entrada por persona (javier/charly/carlos) y al aparecer '(Benja)' se
  // colaba como venta real. Así cubre a cualquiera sin tener que editar la lista.
  'cliente ventas (',
  // PDV y mermas
  'cliente pdv',
  'cliente merma pdv',
  'cliente mermas producto terminado',
  // Muestras por vendedor ('Cliente muestras Marcelo' y futuras variantes)
  'cliente muestras',
  // Consumo interno / marketing / calidad
  'cliente feria',
  'cliente marketing',
  'cliente calidad reclamos',
  'cliente control calidad',
  'cliente copas/medallas',
  'basecamp el regreso',
  'cliente consumos base camp',
  'cliente metas base camp',
  'cliente douglas koenig',
  'beneficios clientes',
  // Servicio de enlatado/co-packing a terceros (Niebla Fermentos SPA) — no es venta de cerveza propia
  'ewu ginger beer',
]

/**
 * Retorna true si el nombre de cliente es interno (debe excluirse de ventas reales).
 * Usa comparación case-insensitive con cada entrada de CLIENTES_EXCLUIR.
 * Usa includes() en vez de === para capturar variantes de escritura.
 */
export function esClienteExcluido(nombre: string | null | undefined): boolean {
  if (!nombre) return false
  const n = nombre.toLowerCase().trim()
  return CLIENTES_EXCLUIR.some(ex => n.includes(ex))
}

/**
 * Clientes que Ventas EXCLUYE pero que el forecast de Producción SÍ cuenta.
 *
 * Comercial no los reporta como venta porque no son venta a terceros, pero
 * son litros que igual hay que producir: el punto de venta propio, el
 * BaseCamp y las ferias consumen cerveza real. Para planificar producción,
 * dejarlos fuera es subestimar la demanda.
 *
 * Es una re-inclusión sobre CLIENTES_EXCLUIR, no una lista aparte: sacar un
 * nombre de acá lo devuelve al comportamiento de Ventas.
 *
 * OJO con el historial: estos clientes recién se empezaron a guardar en
 * `ventas` en jun-2026 (antes los filtraba CLIENTES_NO_GUARDAR), así que los
 * meses anteriores subestiman el volumen real. /api/produccion/datos detecta
 * ese salto y lo avisa en el panel de calidad de datos.
 *
 * Mismo criterio de comparación que CLIENTES_EXCLUIR: minúsculas e includes(),
 * así que basta un fragmento distintivo para cubrir variantes del ERP.
 */
export const CLIENTES_INCLUIR_PRODUCCION: string[] = [
  'cliente pdv',          // punto de venta propio
  'basecamp el regreso',  // consumo en el BaseCamp
  'cliente feria',        // ferias y eventos
]

/**
 * Cliente que no debe entrar al forecast de Producción.
 *
 * Parte de la exclusión de Ventas, pero las re-inclusiones de Producción
 * mandan: se evalúan primero, así un cliente de CLIENTES_INCLUIR_PRODUCCION
 * entra al forecast aunque figure en CLIENTES_EXCLUIR.
 */
export function esClienteExcluidoProduccion(nombre: string | null | undefined): boolean {
  if (!nombre) return false
  const n = nombre.toLowerCase().trim()
  if (CLIENTES_INCLUIR_PRODUCCION.some(inc => n.includes(inc))) return false
  return esClienteExcluido(nombre)
}

/**
 * Clientes que Ventas EXCLUYE pero que Administración y Finanzas SÍ cuenta
 * como flujo real de la planta — mismo patrón que CLIENTES_INCLUIR_PRODUCCION
 * (una RE-inclusión sobre CLIENTES_EXCLUIR, no una lista aparte: sacar un
 * nombre de acá lo devuelve al comportamiento de Ventas).
 *
 * Decisión del usuario, 15-sep-2026: el punto de venta propio, el consumo
 * de BaseCamp, las ferias y el co-packing a EWU Ginger Beer mueven plata o
 * insumos reales que Finanzas necesita ver en "Facturado" y en el flujo de
 * caja, aunque Comercial no los reporte como venta a un cliente externo.
 * `cliente merma pdv` NO entra acá a propósito: es pérdida, no facturación.
 */
export const CLIENTES_INCLUIR_FINANZAS: string[] = [
  'cliente pdv',
  'basecamp el regreso',
  'cliente feria',
  'ewu ginger beer',
]

/**
 * Cliente que no debe entrar al ingreso real de Administración y Finanzas.
 *
 * Parte de la exclusión de Ventas, pero las re-inclusiones de Finanzas
 * mandan: se evalúan primero, así un cliente de CLIENTES_INCLUIR_FINANZAS
 * cuenta como facturación aunque figure en CLIENTES_EXCLUIR.
 */
export function esClienteExcluidoFinanzas(nombre: string | null | undefined): boolean {
  if (!nombre) return false
  const n = nombre.toLowerCase().trim()
  if (CLIENTES_INCLUIR_FINANZAS.some(inc => n.includes(inc))) return false
  return esClienteExcluido(nombre)
}

/**
 * Clientes de CLIENTES_INCLUIR_FINANZAS que además son venta al CONTADO
 * (punto de venta propio o feria): cobran en el momento, nunca generan un
 * movimiento de cuenta corriente del que sacar un plazo. El maestro de
 * `clientes` nunca les trae `dias_pago` — ni declarado ni real observado —
 * porque no son cuentas de crédito en el ERP, y cada sincronización desde el
 * ERP vuelve a pisar cualquier valor cargado a mano con null.
 *
 * Sin esto, el flujo de caja de Administración (proyectarCaja/
 * construirFlujoSemanal) los manda al balde "sin plazo estimable" y esa
 * plata desaparece tanto de "confirmado" como de "proyectado" — encontrado
 * auditando el módulo, 15-sep-2026: ~$45M netos de los últimos 120 días
 * (24% de la venta despachada) quedaban así, casi todo Cliente PDV.
 */
export const CLIENTES_COBRO_INMEDIATO: string[] = [
  'cliente pdv',
  'cliente feria',
]

/**
 * Clientes con su propio forecast individual (Prophet) en la pestaña
 * "Forecast" de Administración — además del general y por categoría que ya
 * corren. Primer caso, 15-sep-2026: Cliente PDV, porque es cobro inmediato
 * (ver CLIENTES_COBRO_INMEDIATO) y saber cuánto va a vender la semana que
 * viene sirve para planificar caja de verdad, no sólo para mirar.
 *
 * El nombre va TAL CUAL aparece en `ventas.nombre_fantasia` (no en
 * minúsculas, a diferencia de las otras listas de este archivo): lo usa
 * `ingresos_por_ciclo_cliente(p_cliente)` en Postgres con un match exacto
 * de igualdad — así aprovecha el índice (nombre_fantasia, fecha_pedido) en
 * vez de forzar un `lower(trim(...))` que ese índice no puede resolver
 * (encontrado armando este forecast: 2.6s más lento por serie).
 */
export const CLIENTES_FORECAST_INDIVIDUAL: string[] = [
  'Cliente PDV',
]

/**
 * Nombre para mostrar del forecast del restaurante de BaseCamp Pucón (POS
 * Toteat — venta a público, boletas). Vive aparte de
 * CLIENTES_FORECAST_INDIVIDUAL porque la fuente de datos es otra tabla
 * (`ventas_restaurante`, cargada a mano desde el informe "Ventas Totales"
 * del POS) y no hay fila de `ventas`/`nombre_fantasia` con la que matchear
 * — la pestaña Forecast lo suma igual, es sólo el mismo string usado en
 * server y cliente para etiquetar la serie nivel='restaurante'.
 */
export const NOMBRE_RESTAURANTE_FORECAST = 'Restaurante BaseCamp'

/** Etiqueta de la serie agregada de compras (todos los proveedores juntos)
 *  en la pestaña Forecast — nivel='compra' en forecast_finanzas, clave =
 *  este string o el nombre exacto de un proveedor de `compras_historico`. */
export const NOMBRE_COMPRAS_TOTAL = 'Total compras'

/** ¿Este cliente paga en el momento? (mostrador, ferias — ver
 *  CLIENTES_COBRO_INMEDIATO). No deja factura esperando cobro, así que la
 *  proyección de cobranza tiene que dejarlo fuera para no contar dos veces
 *  la misma plata. */
export function esClienteCobroInmediato(nombre: string | null | undefined): boolean {
  const n = (nombre ?? '').toLowerCase().trim()
  return CLIENTES_COBRO_INMEDIATO.some(inc => n.includes(inc))
}

/** Plazo de cobro a usar para un cliente, forzando 0 días para los de
 *  CLIENTES_COBRO_INMEDIATO sin importar lo que traiga `clientes` —
 *  ver el comentario de esa constante. */
export function diasPagoEfectivo(nombre: string | null | undefined, diasPagoDelMaestro: number | null): number | null {
  if (esClienteCobroInmediato(nombre)) return 0
  return diasPagoDelMaestro
}

/**
 * Subconjunto de CLIENTES_EXCLUIR que además de excluirse de los reportes de
 * venta real, ni siquiera se GUARDA en `ventas` al cargar un archivo del ERP.
 *
 * PDV, Feria y BaseCamp se sacaron de esta lista a pedido del usuario: siguen
 * sin contar como "litros vendidos" (siguen en CLIENTES_EXCLUIR, que es lo
 * que usan las funciones SQL del dashboard), pero ahora sí se guardan para
 * poder mostrarlos aparte en su propia tarjeta. El resto (marketing, muestras,
 * mermas, calidad, copas/medallas, Douglas Koenig, beneficios) sigue sin
 * guardarse: es ruido operativo sin volumen que valga la pena visualizar.
 */
const CLIENTES_NO_GUARDAR = CLIENTES_EXCLUIR.filter(ex =>
  !['cliente pdv', 'cliente feria', 'basecamp el regreso', 'cliente consumos base camp', 'cliente metas base camp'].includes(ex)
)

export function esClienteNoGuardar(nombre: string | null | undefined): boolean {
  if (!nombre) return false
  const n = nombre.toLowerCase().trim()
  return CLIENTES_NO_GUARDAR.some(ex => n.includes(ex))
}

/** Alias para compatibilidad con código existente */
export const esInterno = esClienteExcluido

export interface Venta {
  id: number
  fecha_pedido: string
  vendedor_actual: string
  nombre_fantasia: string | null
  categoria_producto: string | null
  categoria_negocio: string | null
  producto: string | null
  envase: string | null
  litros: number
  total_sin_impuesto: number
  pedido: string | null
  tipo_venta: string | null
  localidad: string | null
  provincia: string | null
}

export interface Periodo {
  id: number
  nombre: string
  fecha_inicio: string
  fecha_fin: string
  activo: boolean
}

export interface Meta {
  id: number
  periodo_id: number
  vendedor: string
  tipo: 'mensual' | 'semanal'
  semana_numero: number | null
  fecha_inicio: string
  fecha_fin: string
  categoria_negocio: string
  meta_litros: number
}

export interface ResumenVendedor {
  vendedor: string
  litros_hoy: number
  litros_periodo: number
  clientes_hoy: string[]
  por_categoria: { categoria: string; litros: number }[]
}

export interface MetaSemana {
  id: number
  periodo_id: number | null
  vendedor: string
  tipo: 'mensual' | 'semanal'
  semana_numero: number | null
  fecha_inicio: string
  fecha_fin: string
  categoria_negocio: string
  meta_litros: number
}
