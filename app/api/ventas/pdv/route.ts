import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { getServerUser } from '@/lib/auth'
import { getPdvResumen } from '@/app/ventas/pdv/pdvData'
import { esFechaISO } from '@/app/ventas/pdv/tipos'

export const dynamic = 'force-dynamic'

/**
 * GET /api/ventas/pdv?desde=YYYY-MM-DD&hasta=YYYY-MM-DD
 * Resumen del punto de venta propio para un rango. Sólo admins (la venta del
 * mostrador no es la cartera de un vendedor).
 */
export async function GET(req: NextRequest) {
  const user = await getServerUser()
  if (!user) return NextResponse.json({ error: 'No autenticado' }, { status: 401 })
  if (!user.isAdmin) return NextResponse.json({ error: 'Sin acceso' }, { status: 403 })

  const desde = req.nextUrl.searchParams.get('desde')
  const hasta = req.nextUrl.searchParams.get('hasta')
  if (!esFechaISO(desde) || !esFechaISO(hasta) || desde > hasta)
    return NextResponse.json({ error: 'Rango inválido' }, { status: 400 })

  try {
    const supabase = await createClient()
    return NextResponse.json(await getPdvResumen(supabase, desde, hasta))
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : 'Error' }, { status: 500 })
  }
}
