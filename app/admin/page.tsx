import { getDashboardStats, getCalendarLeases, getCaByMonth, getAdminApartments, getOccupationRateByBuildingMonth, getLeaseDurationsByBuilding } from '@/lib/adminData'
import type { CalendarLease } from '@/lib/adminData'
import ExportLeasesButton from '@/components/admin/ExportLeasesButton'
import DashboardAnnualClient from '@/components/admin/DashboardAnnualClient'
import MoisLoyersClient from '@/components/admin/MoisLoyersClient'
import StatCard from '@/components/admin/StatCard'
import { MONTHS_SHORT } from '@/lib/monthLabels'

export const dynamic = 'force-dynamic'

// ─── Calendrier occupation ────────────────────────────────────────────────────

// Même principe de teinte tournante (hue variable, luminosité/chroma fixes) que
// BUILDING_COLORS dans CaBarChartClient — cohérent avec le reste de la palette du site.
const APT_HUES = [195, 40, 145, 300, 90, 350, 250, 15]

function aptColors(aptNumber: string) {
  const hue = APT_HUES[parseInt(aptNumber) % APT_HUES.length]
  return {
    bg: `oklch(78% 0.08 ${hue})`,
    text: `oklch(24% 0.07 ${hue})`,
    dashedText: `oklch(45% 0.08 ${hue})`,
  }
}

type AptSegment = {
  tenantName: string | null
  startPct: number
  widthPct: number
  dashed: boolean
}

type AptGroup = {
  number: string
  segments: AptSegment[]
}

function startDayPct(date: Date, year: number): number {
  const jan1  = new Date(year, 0, 1)
  const dec31 = new Date(year, 11, 31)
  const d = date < jan1 ? jan1 : date > dec31 ? dec31 : date
  const daysInMonth = new Date(year, d.getMonth() + 1, 0).getDate()
  return ((d.getMonth() + (d.getDate() - 1) / daysInMonth) / 12) * 100
}

function endDayPct(date: Date, year: number): number {
  const jan1  = new Date(year, 0, 1)
  const dec31 = new Date(year, 11, 31)
  const d = date < jan1 ? jan1 : date > dec31 ? dec31 : date
  const daysInMonth = new Date(year, d.getMonth() + 1, 0).getDate()
  return ((d.getMonth() + d.getDate() / daysInMonth) / 12) * 100
}

function buildCalendarRows(raw: CalendarLease[], year: number): AptGroup[] {
  const today   = new Date()
  const inYear  = today.getFullYear() === year
  const pastYear = today.getFullYear() > year

  const map: Record<string, AptSegment[]> = {}

  for (const cl of raw) {
    if (!map[cl.apartment_number]) map[cl.apartment_number] = []
    if (!cl.lease_start && !cl.move_out_date) continue

    const startDate   = cl.lease_start
      ? new Date(cl.lease_start + 'T12:00:00')
      : new Date(year, 0, 1)
    const moveOutDate = cl.move_out_date ? new Date(cl.move_out_date + 'T12:00:00') : null

    const hasLeft     = moveOutDate !== null && moveOutDate <= today
    const leavingSoon = moveOutDate !== null && moveOutDate > today

    // ── Segment solide ──────────────────────────────────────────────────────
    const solidEndDate = hasLeft ? moveOutDate! : (pastYear ? new Date(year, 11, 31) : today)
    const sp = startDayPct(startDate, year)
    const ep = endDayPct(solidEndDate, year)

    if (ep > sp) {
      map[cl.apartment_number].push({
        tenantName: cl.tenant_last_name,
        startPct: sp,
        widthPct: ep - sp,
        dashed: false,
      })
    }

    // ── Segment pointillé (prévisionnel) ────────────────────────────────────
    if (!hasLeft && !pastYear && (inYear ? today.getMonth() < 11 : true)) {
      const dashedEndDate = leavingSoon ? moveOutDate! : new Date(year, 11, 31)
      const dp = startDate > today ? startDayPct(startDate, year) : ep
      const dpe = endDayPct(dashedEndDate, year)

      if (dpe > dp) {
        map[cl.apartment_number].push({
          tenantName: cl.tenant_last_name,
          startPct: dp,
          widthPct: dpe - dp,
          dashed: true,
        })
      }
    }
  }

  const aptNumbers = [...new Set(raw.map(cl => cl.apartment_number))].sort((a, b) => parseInt(a) - parseInt(b))
  return aptNumbers.map(num => ({ number: num, segments: map[num] ?? [] }))
}

function OccupationCalendar({ rows, year }: { rows: AptGroup[]; year: number }) {
  return (
    <section>
      <div className="flex items-center justify-between mb-4">
        <h2 className="text-xs font-semibold text-gray-400 uppercase tracking-wider">
          Occupation {year}
        </h2>
        <ExportLeasesButton currentYear={year} />
      </div>
      <div className="bg-white rounded-xl border border-gray-100 shadow-sm p-4 overflow-x-auto">
        <div style={{ minWidth: 640 }}>
          <div className="flex items-center mb-1 pl-12">
            {MONTHS_SHORT.map(m => (
              <div key={m} className="flex-1 text-xs font-semibold text-gray-400 text-center">
                {m}
              </div>
            ))}
          </div>

          {rows.map((apt) => {
            const { bg, text, dashedText } = aptColors(apt.number)
            return (
              <div key={apt.number} className="flex items-center h-8 border-b border-gray-50 last:border-0">
                <div className="w-12 shrink-0 text-xs font-bold text-gray-500 text-right pr-3">
                  {apt.number}
                </div>
                <div className="flex-1 relative h-5">
                  {MONTHS_SHORT.map((_, mi) => (
                    <div
                      key={mi}
                      className="absolute top-0 bottom-0"
                      style={{
                        left: `${(mi / 12) * 100}%`,
                        width: `${100 / 12}%`,
                        background: mi % 2 === 0 ? '#f9fafb' : '#fff',
                      }}
                    />
                  ))}
                  {apt.segments.length === 0 && (
                    <div
                      className="absolute inset-0 flex items-center px-1.5 rounded"
                      style={{ background: 'oklch(93% 0.02 90)' }}
                    >
                      <span className="truncate text-xs text-gray-500">vacant</span>
                    </div>
                  )}
                  {apt.segments.map((seg, i) => (
                    <a
                      key={i}
                      href={`/admin/apartments/${apt.number}`}
                      className="absolute top-0 bottom-0 flex items-center px-1.5 rounded overflow-hidden hover:brightness-90 transition-[filter]"
                      style={{
                        left: `${seg.startPct}%`,
                        width: `${seg.widthPct}%`,
                        background: seg.dashed ? 'transparent' : bg,
                        border: seg.dashed ? `2px dashed ${bg}` : 'none',
                      }}
                      title={`Appt ${apt.number} — ${seg.tenantName?.toUpperCase() ?? ''}${seg.dashed ? ' (prévisionnel)' : ''}`}
                    >
                      <span className="truncate text-xs font-medium" style={{ color: seg.dashed ? dashedText : text }}>
                        {seg.tenantName?.toUpperCase() ?? ''}
                      </span>
                    </a>
                  ))}
                </div>
              </div>
            )
          })}
        </div>
      </div>
    </section>
  )
}

// ─── Page ─────────────────────────────────────────────────────────────────────

export default async function AdminDashboard() {
  const now = new Date()
  const year = now.getFullYear()
  const month = now.getMonth() + 1
  const mois = now.toLocaleString('fr-FR', { month: 'long', year: 'numeric' })

  const [stats, rawCalendar, caByMonth, apartments, occupationByMonth, leaseDurations] = await Promise.all([
    getDashboardStats(),
    getCalendarLeases(year),
    getCaByMonth(year),
    getAdminApartments(),
    getOccupationRateByBuildingMonth(year, month),
    getLeaseDurationsByBuilding(),
  ])
  const annee = year

  return (
    <div className="space-y-8">
      {/* Titre de page pour les lecteurs d'écran : le premier titre visible est un h2. */}
      <h1 className="sr-only">Tableau de bord</h1>

      {/* Mois en cours (fusionné depuis /admin/mois) */}
      <h2 className="text-lg font-bold text-gray-900">Mois en cours</h2>

      <section>
        <h3 className="text-xs font-semibold text-gray-400 uppercase tracking-wider mb-4">Occupation</h3>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
          <StatCard label="Total" value={stats.total} href="/admin/apartments" />
          <StatCard label="Loués" value={stats.occupied} href="/admin/apartments?status=loue" valueColor="text-green-700" />
          <StatCard label="Disponibles" value={stats.available} href="/admin/apartments?status=available" valueColor="text-teal" />
          <StatCard label="Départ prévu" value={stats.soon} href="/admin/apartments?status=depart" valueColor="text-amber-600" />
        </div>
      </section>

      {stats.departures.length > 0 && (
        <section>
          <h3 className="text-xs font-semibold text-gray-400 uppercase tracking-wider mb-4">
            Départs dans les 30 jours
          </h3>
          <div className="bg-white rounded-xl border border-gray-100 shadow-sm divide-y divide-gray-50">
            {stats.departures.map(d => (
              <div key={d.number} className="flex items-center justify-between px-5 py-3">
                <div>
                  <span className="font-semibold text-sm text-gray-900">Appt {d.number}</span>
                  <span className="text-sm text-gray-500 ml-2">{d.tenant_name}</span>
                </div>
                <div className="text-right">
                  <span className="text-sm font-medium text-amber-600">
                    {new Date(d.move_out_date + 'T12:00:00').toLocaleDateString('fr-FR')}
                  </span>
                  <span className="text-xs text-gray-400 ml-2">
                    ({d.days_until === 0 ? "aujourd'hui" : `J-${d.days_until}`})
                  </span>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      <MoisLoyersClient apartments={apartments} mois={mois} />

      <h2 className="text-2xl font-bold text-gray-900">Tableau de bord annuel</h2>

      {/* CA encaissé + Indicateurs annuels — filtres (bâtiment/CC-HC) partagés entre les deux */}
      <DashboardAnnualClient
        year={annee}
        caByMonth={caByMonth}
        occupationByMonth={occupationByMonth}
        leaseDurations={leaseDurations}
      />

      {/* Calendrier occupation */}
      <OccupationCalendar rows={buildCalendarRows(rawCalendar, year)} year={year} />
    </div>
  )
}
