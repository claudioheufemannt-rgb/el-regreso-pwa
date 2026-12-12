import { redirect } from 'next/navigation'
import { getServerUser } from '@/lib/auth'
import { createClient } from '@/lib/supabase/server'
import { getPdvResumen, getPeriodosPdv } from './pdvData'
import { hoyChile } from './tipos'
import PdvClient from './PdvClient'

export const dynamic = 'force-dynamic'

/** Sección PDV: venta del mostrador propio, por día y por período. Sólo admins. */
export default async function PdvPage() {
  const user = await getServerUser()
  if (!user) redirect('/login')
  if (!user.isAdmin) redirect('/ventas')

  const supabase = await createClient()
  const hoy = hoyChile()
  const [inicial, periodos] = await Promise.all([
    getPdvResumen(supabase, hoy, hoy),
    getPeriodosPdv(supabase, hoy),
  ])

  return <PdvClient hoy={hoy} inicial={inicial} periodos={periodos} />
}
