'use client'

import { BarChart2, Users, Package, FileText, TrendingUp, Wallet, CircleDollarSign, Layers, Target, Shirt, Store } from 'lucide-react'
import SidebarShell, { SidebarNavItem } from './SidebarShell'

// 31-ago-2026: se sacó Misiones (módulo dado de baja) y se agregó Deudores
// (cada vendedor ve la deuda de su propia cartera; ver app/ventas/deudores).
// 01-sep-2026: se agregó Barriles (barriles sin devolver por cliente).
// 01-sep-2026: se sacó Agenda (módulo dado de baja, incluyendo el cron de push diario).
// 15-oct-2026: se agregó Metas (plan de venta temporada oct 2026 – mar 2027,
// ver app/ventas/metas-temporada).
// 25-nov-2026: se agregó Merch (detalle de ventas de merch; ver app/ventas/merch).
// 12-dic-2026: se agregó PDV (venta del mostrador propio, sólo admins; ver app/ventas/pdv).
const navItems: SidebarNavItem[] = [
  { href: '/ventas',                     icon: BarChart2,        label: 'Hoy',          exact: true, adminOnly: false },
  { href: '/ventas/metas-temporada',      icon: Target,           label: 'Metas',                    adminOnly: false },
  { href: '/ventas/pdv',                 icon: Store,            label: 'PDV',                      adminOnly: true },
  { href: '/ventas/cotizaciones',        icon: FileText,         label: 'Cotizaciones',              adminOnly: false },
  { href: '/ventas/rentabilidad',        icon: TrendingUp,       label: 'Rentabilidad',               margenesOnly: true },
  { href: '/ventas/comisiones',          icon: Wallet,           label: 'Comisiones',                 margenesOnly: true },
  { href: '/ventas/deudores',            icon: CircleDollarSign, label: 'Deudores',                  adminOnly: false },
  { href: '/ventas/barriles',            icon: Layers,           label: 'Barriles',                  adminOnly: false },
  { href: '/ventas/merch',               icon: Shirt,            label: 'Merch',                     adminOnly: false },
  { href: '/ventas/stock',               icon: Package,          label: 'Stock',                     adminOnly: false },
  { href: '/ventas/clientes',            icon: Users,            label: 'Clientes',                  adminOnly: false },
]

export default function Sidebar() {
  return (
    <SidebarShell
      moduleName="Ventas"
      sectionLabel="Panel"
      navItems={navItems}
    />
  )
}
