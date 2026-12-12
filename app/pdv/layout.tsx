import { getServerUser } from '@/lib/auth'
import { redirect } from 'next/navigation'

/**
 * Módulo PDV — venta del mostrador propio, como módulo aparte del home
 * (no dentro de Ventas: pedido del usuario, 12-dic-2026).
 *
 * Solo administradores: es la venta de la empresa en su local, no la cartera
 * de un vendedor. El guard va en el layout para que cualquier ruta nueva
 * bajo /pdv quede protegida sola. Sin sidebar ni barra inferior: el módulo
 * es una sola pantalla.
 */
export default async function PdvLayout({ children }: { children: React.ReactNode }) {
  const user = await getServerUser()
  if (!user) redirect('/login')
  if (!user.isAdmin) redirect('/')

  return (
    <div className="min-h-screen flex" style={{ background: 'var(--bg)' }}>
      <main className="flex-1 min-w-0 flex flex-col overflow-x-clip mobile-safe-top">
        {children}
      </main>
    </div>
  )
}
