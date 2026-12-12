'use client'

import { usePathname } from 'next/navigation'
import { BarChart2, Users, Package, FileText, TrendingUp, Wallet, CircleDollarSign, Layers, Target, Shirt, Store } from 'lucide-react'
import { useUser } from '@/lib/userContext'
import { NavPill, type NavItem } from '@/components/ui/NavPill'

// El regreso al inicio va en el botón "Volver" del header, no en el nav.
// Orden pedido por Claudio: Stock al lado de Ventas.
// 31-ago-2026: se sacó Misiones (módulo dado de baja) y, del admin, "Cargar"
// (carga manual de ventas — obsoleta desde que el sync ERP quedó automático).
// Se agregó Deudores: cada vendedor ve la deuda de su propia cartera.
// 01-sep-2026: se agregó Barriles (barriles sin devolver por cliente).
// 01-sep-2026: Deudores estaba quedando escondido dentro de "Más" (el pill
// sólo muestra los primeros 4 + Más — ver components/ui/NavPill.tsx,
// MAX_VISIBLE=5) y Marion no lo encontraba. Deudores pasa a ser visible
// directo, Cotizaciones se corre a "Más" (pedido explícito del usuario).
// 01-sep-2026: se sacó Agenda (módulo dado de baja, incluyendo el cron de push diario).
// 25-nov-2026: se agregó Merch (detalle de ventas de merch; ver app/ventas/merch).
// 15-oct-2026: se agregó Metas (plan de venta temporada oct 2026 – mar 2027,
// ver app/ventas/metas-temporada) justo después de Ventas, porque es lo que
// el vendedor más mira en el celular. Para el vendedor, Clientes se corre
// detrás de Deudores: así Deudores sigue visible sin pasar por "Más".
// 12-dic-2026: PDV (venta del mostrador propio) sólo para admins, después de Metas.
const VENDEDOR_ITEMS: NavItem[] = [
  { href: '/ventas',              icon: BarChart2,        label: 'Ventas',       exact: true },
  { href: '/ventas/metas-temporada', icon: Target,           label: 'Metas'                     },
  { href: '/ventas/stock',        icon: Package,          label: 'Stock'                     },
  { href: '/ventas/deudores',     icon: CircleDollarSign, label: 'Deudores'                  },
  { href: '/ventas/clientes',     icon: Users,            label: 'Clientes'                  },
  { href: '/ventas/cotizaciones', icon: FileText,         label: 'Cotizaciones'              },
  { href: '/ventas/barriles',     icon: Layers,           label: 'Barriles'                  },
  { href: '/ventas/merch',        icon: Shirt,            label: 'Merch'                     },
]

const ADMIN_ITEMS: NavItem[] = [
  { href: '/ventas',                      icon: BarChart2,        label: 'Ventas',       exact: true },
  { href: '/ventas/metas-temporada', icon: Target,           label: 'Metas'                     },
  { href: '/ventas/pdv',                  icon: Store,            label: 'PDV'                       },
  { href: '/ventas/stock',                icon: Package,          label: 'Stock'                     },
  { href: '/ventas/clientes',             icon: Users,            label: 'Clientes'                  },
  { href: '/ventas/deudores',             icon: CircleDollarSign, label: 'Deudores'                  },
  { href: '/ventas/cotizaciones',         icon: FileText,         label: 'Cotizaciones'              },
  { href: '/ventas/barriles',             icon: Layers,           label: 'Barriles'                  },
  { href: '/ventas/merch',                icon: Shirt,            label: 'Merch'                     },
]

// Rentabilidad: solo quienes tienen puede_ver_margenes (Claudio/Benja/Douglas).
// Comisiones: acceso aparte, ver puedeVerComisionesEquipo en lib/comisiones.ts
// (hoy Claudio/Douglas/Benjamín/Mariel — no siempre coincide con Rentabilidad,
// por eso van desacoplados aunque hoy compartan slot).
// Ambos toman el slot visible de Clientes (pedido explícito de Claudio, las
// usa más que Clientes) y mandan Clientes al final, junto con el resto en
// "Más" (el NavPill hace overflow solo, no hace falta cuidar el conteo acá).
const RENTABILIDAD_ITEM: NavItem = { href: '/ventas/rentabilidad', icon: TrendingUp, label: 'Rentabilidad' }
const COMISIONES_ITEM: NavItem = { href: '/ventas/comisiones', icon: Wallet, label: 'Comisiones' }

function conModulosDeMargenesEnLugarDeClientes(base: NavItem[], extra: NavItem[]): NavItem[] {
  if (extra.length === 0) return base
  const idx = base.findIndex(i => i.href === '/ventas/clientes')
  const clientesItem = base[idx]
  const sinClientes = base.filter(i => i.href !== '/ventas/clientes')
  const nuevos = [...sinClientes]
  nuevos.splice(idx, 0, ...extra)
  if (clientesItem) nuevos.push(clientesItem)
  return nuevos
}

export default function BottomNav() {
  const pathname = usePathname()
  const { isAdmin, puedeVerMargenes, veComisiones } = useUser()
  const base = isAdmin ? ADMIN_ITEMS : VENDEDOR_ITEMS
  const extra = [
    ...(puedeVerMargenes ? [RENTABILIDAD_ITEM] : []),
    ...(veComisiones ? [COMISIONES_ITEM] : []),
  ]
  const items = conModulosDeMargenesEnLugarDeClientes(base, extra)
  return <NavPill items={items} pathname={pathname} />
}
