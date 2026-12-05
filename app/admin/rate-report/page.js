'use client'
import { useEffect, useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'
import { supabase } from '@/lib/supabaseClient'
import dayjs from 'dayjs'
import Link from 'next/link'
import { ArrowLeft, TrendingUp, Search, X, Clock, Users, Gauge, Trophy, CalendarDays, Crown } from 'lucide-react'
import ThemeToggle from '@/components/ThemeToggle'
import { useTheme } from '@/components/ThemeProvider'
import {
  ComposedChart, Bar, Line, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer,
} from 'recharts'

// ----------------------------------------------------------------------------
// Colour tokens. One hue (blue) carries magnitude everywhere on this page:
// the bars and the heatmap ramp. Dark mode uses its own steps, not a flip.
// ----------------------------------------------------------------------------
const THEME = {
  light: {
    bar: '#257de0',
    avg: '#666666',
    grid: '#e5e7eb',
    tick: '#6b7280',
    empty: '#f1f2f4',
    ramp: ['#cce3fd', '#9dc8f7', '#6aabf1', '#338ced', '#2370cd', '#0f4a96'],
  },
  dark: {
    bar: '#338ced',
    avg: '#9c9c9c',
    grid: '#262626',
    tick: '#8a8a8a',
    empty: '#1c1c1f',
    ramp: ['#0e3d7e', '#1757ac', '#2370cd', '#338ced', '#6aabf1', '#9dc8f7'],
  },
}
// Upper bounds (hours) of each ramp step; last step is "10h+"
const BUCKETS = [2, 4, 6, 8, 10, Infinity]
const bucketOf = (h) => BUCKETS.findIndex((b) => h < b)

const PRESETS = [
  { key: '7', label: '7D', days: 7 },
  { key: '14', label: '14D', days: 14 },
  { key: '30', label: '30D', days: 30 },
]

const fmtH = (h) => {
  if (!h) return '0h'
  const hrs = Math.floor(h)
  const mins = Math.round((h - hrs) * 60)
  if (hrs === 0) return `${mins}m`
  return mins ? `${hrs}h ${mins}m` : `${hrs}h`
}

const initials = (name = '') =>
  name.split(/[\s.@_-]+/).filter(Boolean).slice(0, 2).map((w) => w[0]?.toUpperCase()).join('')

export default function RateReportPage() {
  const router = useRouter()
  const { isDark } = useTheme()
  const t = isDark ? THEME.dark : THEME.light

  const [loading, setLoading] = useState(true)
  const [days, setDays] = useState([])            // [{ key, label, dow }]
  const [people, setPeople] = useState([])        // active people only, sorted by total
  const [rosterSize, setRosterSize] = useState(0)
  const [selectedId, setSelectedId] = useState(null)
  const [query, setQuery] = useState('')
  const [hoverCell, setHoverCell] = useState(null) // { x, y, name, date, hours }

  const [preset, setPreset] = useState('14')
  const [startDate, setStartDate] = useState(dayjs().subtract(13, 'day').format('YYYY-MM-DD'))
  const [endDate, setEndDate] = useState(dayjs().format('YYYY-MM-DD'))

  const applyPreset = (p) => {
    setPreset(p.key)
    setStartDate(dayjs().subtract(p.days - 1, 'day').format('YYYY-MM-DD'))
    setEndDate(dayjs().format('YYYY-MM-DD'))
  }

  useEffect(() => {
    fetchData()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [startDate, endDate])

  const fetchData = async () => {
    setLoading(true)
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) return router.replace('/')

    const { data: me } = await supabase.from('employees').select('is_admin').eq('id', user.id).single()
    if (!me?.is_admin) return router.replace('/')

    const start = dayjs(startDate)
    const end = dayjs(endDate)
    const n = Math.max(1, end.diff(start, 'day') + 1)
    const dayList = Array.from({ length: n }, (_, i) => {
      const d = start.add(i, 'day')
      return { key: d.format('YYYY-MM-DD'), label: d.format('MMM D'), short: d.format('D'), dow: d.format('dd') }
    })

    const [{ data: emps }, { data: sessions }] = await Promise.all([
      supabase.from('employees').select('id, name').eq('is_archived', false),
      supabase
        .from('work_sessions')
        .select('user_id, date, duration_minutes')
        .gte('date', start.format('YYYY-MM-DD'))
        .lte('date', end.format('YYYY-MM-DD')),
    ])

    // minutes[userId][date]
    const minutes = {}
    ;(sessions || []).forEach((s) => {
      if (!s.duration_minutes) return
      minutes[s.user_id] ??= {}
      minutes[s.user_id][s.date] = (minutes[s.user_id][s.date] || 0) + s.duration_minutes
    })

    // Only people who actually logged time in this range
    const active = (emps || [])
      .map((e) => {
        const byDay = dayList.map((d) => +(((minutes[e.id]?.[d.key]) || 0) / 60).toFixed(2))
        const total = byDay.reduce((a, b) => a + b, 0)
        const daysWorked = byDay.filter((h) => h > 0).length
        return { id: e.id, name: e.name || 'Unnamed', byDay, total, daysWorked, avg: daysWorked ? total / daysWorked : 0 }
      })
      .filter((p) => p.total > 0)
      .sort((a, b) => b.total - a.total)

    setRosterSize(emps?.length || 0)
    setDays(dayList)
    setPeople(active)
    if (selectedId && !active.some((p) => p.id === selectedId)) setSelectedId(null)
    setLoading(false)
  }

  // ---- Derived numbers ------------------------------------------------------
  const selected = people.find((p) => p.id === selectedId) || null

  const series = useMemo(() => days.map((d, i) => {
    let total = 0, workers = 0
    people.forEach((p) => { if (p.byDay[i] > 0) { total += p.byDay[i]; workers++ } })
    return {
      label: d.label,
      team: +total.toFixed(2),
      workers,
      avg: workers ? +(total / workers).toFixed(2) : null,
      person: selected ? selected.byDay[i] : null,
    }
  }), [days, people, selected])

  const kpis = useMemo(() => {
    const total = people.reduce((a, p) => a + p.total, 0)
    const personDays = people.reduce((a, p) => a + p.daysWorked, 0)
    const peak = series.reduce((best, d) => (d.team > (best?.team ?? -1) ? d : best), null)
    return {
      total,
      active: people.length,
      avgDay: personDays ? total / personDays : 0,
      peak,
      top: people[0],
    }
  }, [people, series])

  const filtered = people.filter((p) => p.name.toLowerCase().includes(query.trim().toLowerCase()))
  const maxTotal = people[0]?.total || 1

  // ---- UI -------------------------------------------------------------------
  return (
    <div className="min-h-screen bg-[#f6f7fb] dark:bg-black text-gray-900 dark:text-gray-100 px-4 py-6 sm:px-8 sm:py-10">
      <div className="max-w-[1400px] mx-auto space-y-6">

        {/* Header */}
        <header className="flex flex-col lg:flex-row lg:items-end justify-between gap-5">
          <div>
            <Link
              href="/admin"
              className="inline-flex items-center gap-1.5 text-sm font-medium text-gray-500 dark:text-gray-400 hover:text-gray-900 dark:hover:text-white transition-colors mb-4"
            >
              <ArrowLeft className="w-4 h-4" /> Dashboard
            </Link>
            <div className="flex items-center gap-3">
              <div className="p-2.5 rounded-xl bg-white dark:bg-[#141414] border border-gray-200 dark:border-[#262626] shadow-sm">
                <TrendingUp className="w-5 h-5 text-[#257de0] dark:text-[#338ced]" />
              </div>
              <div>
                <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight">Working Trends</h1>
                <p className="text-sm text-gray-500 dark:text-gray-400">
                  Hours logged from work sessions · {dayjs(startDate).format('MMM D')} – {dayjs(endDate).format('MMM D, YYYY')}
                </p>
              </div>
            </div>
          </div>

          {/* Range control */}
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex p-1 rounded-xl bg-white dark:bg-[#141414] border border-gray-200 dark:border-[#262626] shadow-sm">
              {PRESETS.map((p) => (
                <button
                  key={p.key}
                  onClick={() => applyPreset(p)}
                  className={`px-3.5 py-1.5 text-sm font-medium rounded-lg transition-colors ${
                    preset === p.key
                      ? 'bg-gray-900 text-white dark:bg-white dark:text-black'
                      : 'text-gray-500 dark:text-gray-400 hover:text-gray-900 dark:hover:text-white'
                  }`}
                >
                  {p.label}
                </button>
              ))}
            </div>
            <div className="flex items-center gap-1.5 p-1 pl-3 rounded-xl bg-white dark:bg-[#141414] border border-gray-200 dark:border-[#262626] shadow-sm text-sm">
              <input
                type="date"
                value={startDate}
                max={endDate}
                onChange={(e) => { setPreset('custom'); setStartDate(e.target.value) }}
                className="bg-transparent outline-none py-1 text-gray-700 dark:text-gray-200 dark:[color-scheme:dark]"
              />
              <span className="text-gray-400">→</span>
              <input
                type="date"
                value={endDate}
                min={startDate}
                onChange={(e) => { setPreset('custom'); setEndDate(e.target.value) }}
                className="bg-transparent outline-none py-1 pr-2 text-gray-700 dark:text-gray-200 dark:[color-scheme:dark]"
              />
            </div>
          </div>
        </header>

        {loading ? (
          <div className="h-[500px] flex flex-col items-center justify-center text-gray-500 rounded-2xl bg-white dark:bg-[#0f0f0f] border border-gray-200 dark:border-[#1f1f1f]">
            <div className="w-8 h-8 border-[3px] border-[#257de0] border-t-transparent rounded-full animate-spin mb-3" />
            <span className="text-sm">Loading trends…</span>
          </div>
        ) : people.length === 0 ? (
          <div className="h-[400px] flex flex-col items-center justify-center text-center rounded-2xl bg-white dark:bg-[#0f0f0f] border border-gray-200 dark:border-[#1f1f1f]">
            <Clock className="w-8 h-8 text-gray-300 dark:text-gray-600 mb-3" />
            <p className="font-medium">No hours logged in this range</p>
            <p className="text-sm text-gray-500 dark:text-gray-400 mt-1">Try a wider date range.</p>
          </div>
        ) : (
          <>
            {/* KPI tiles */}
            <section className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
              <Kpi icon={Clock} label="Total hours" value={fmtH(kpis.total)} sub={`across ${days.length} days`} />
              <Kpi icon={Users} label="Active people" value={kpis.active} sub={`of ${rosterSize} on the roster`} />
              <Kpi icon={Gauge} label="Avg per working day" value={fmtH(kpis.avgDay)} sub="per person, days with hours" />
              <Kpi
                icon={CalendarDays}
                label="Busiest day"
                value={kpis.peak?.label}
                sub={`${fmtH(kpis.peak?.team)} · ${kpis.peak?.workers} working`}
              />
            </section>

            {/* Top 3 */}
            <section>
              <div className="flex items-center gap-2 mb-3 px-1">
                <Trophy className="w-4 h-4 text-amber-500" />
                <h2 className="font-semibold">Top performers</h2>
                <span className="text-sm text-gray-500 dark:text-gray-400">· most hours in this range</span>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3 sm:gap-4 md:items-end">
                {people.slice(0, 3).map((p, i) => (
                  <TopCard
                    key={p.id}
                    person={p}
                    rank={i + 1}
                    share={kpis.total ? p.total / kpis.total : 0}
                    selected={p.id === selectedId}
                    onClick={() => setSelectedId(p.id === selectedId ? null : p.id)}
                    bar={t.bar}
                  />
                ))}
              </div>
            </section>

            {/* Trend chart */}
            <section className="rounded-2xl bg-white dark:bg-[#0f0f0f] border border-gray-200 dark:border-[#1f1f1f] shadow-sm p-5 sm:p-6">
              <div className="flex flex-wrap items-start justify-between gap-3 mb-5">
                <div>
                  <h2 className="font-semibold">
                    {selected ? `${selected.name} — daily hours` : 'Team hours per day'}
                  </h2>
                  <p className="text-sm text-gray-500 dark:text-gray-400 mt-0.5">
                    {selected
                      ? 'Compared with the team average for each day'
                      : 'Sum of everyone’s logged hours. Pick a person below to see their trend.'}
                  </p>
                </div>
                <div className="flex items-center gap-4 text-xs text-gray-600 dark:text-gray-300">
                  {selected ? (
                    <>
                      <LegendKey swatch={<span className="w-3 h-3 rounded-[3px]" style={{ background: t.bar }} />} label={selected.name} />
                      <LegendKey swatch={<span className="w-4 border-t-2 border-dashed" style={{ borderColor: t.avg }} />} label="Team avg / person" />
                      <button
                        onClick={() => setSelectedId(null)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-gray-100 dark:bg-[#1c1c1c] hover:bg-gray-200 dark:hover:bg-[#262626] font-medium"
                      >
                        <X className="w-3 h-3" /> Show team
                      </button>
                    </>
                  ) : kpis.peak && (
                    <span className="text-gray-500 dark:text-gray-400">
                      Peak: <span className="font-semibold text-gray-900 dark:text-white">{kpis.peak.label}</span> · {fmtH(kpis.peak.team)}
                    </span>
                  )}
                </div>
              </div>

              <div className="h-[300px] sm:h-[340px]">
                <ResponsiveContainer width="100%" height="100%">
                  <ComposedChart data={series} margin={{ top: 8, right: 8, left: -12, bottom: 0 }} barCategoryGap="22%">
                    <CartesianGrid vertical={false} stroke={t.grid} />
                    <XAxis
                      dataKey="label"
                      tickLine={false}
                      axisLine={false}
                      tick={{ fill: t.tick, fontSize: 12 }}
                      interval="preserveStartEnd"
                      minTickGap={16}
                      dy={6}
                    />
                    <YAxis
                      tickLine={false}
                      axisLine={false}
                      tick={{ fill: t.tick, fontSize: 12 }}
                      tickFormatter={(v) => `${v}h`}
                      allowDecimals={false}
                      width={48}
                    />
                    <Tooltip
                      cursor={{ fill: isDark ? 'rgba(255,255,255,0.04)' : 'rgba(0,0,0,0.04)' }}
                      content={<ChartTooltip selected={selected} t={t} />}
                    />
                    <Bar
                      dataKey={selected ? 'person' : 'team'}
                      fill={t.bar}
                      radius={[4, 4, 0, 0]}
                      maxBarSize={36}
                      animationDuration={500}
                    />
                    {selected && (
                      <Line
                        dataKey="avg"
                        type="monotone"
                        stroke={t.avg}
                        strokeWidth={2}
                        strokeDasharray="5 4"
                        dot={false}
                        connectNulls
                        animationDuration={500}
                      />
                    )}
                  </ComposedChart>
                </ResponsiveContainer>
              </div>
            </section>

            {/* People × day heatmap */}
            <section className="rounded-2xl bg-white dark:bg-[#0f0f0f] border border-gray-200 dark:border-[#1f1f1f] shadow-sm">
              <div className="flex flex-wrap items-center justify-between gap-3 p-5 sm:p-6 pb-4">
                <div>
                  <h2 className="font-semibold">People</h2>
                  <p className="text-sm text-gray-500 dark:text-gray-400 mt-0.5">
                    {people.length} {people.length === 1 ? 'person' : 'people'} logged hours · click a row to see their trend
                  </p>
                </div>
                <div className="flex items-center gap-4">
                  <ScaleLegend t={t} />
                  <div className="relative">
                    <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
                    <input
                      value={query}
                      onChange={(e) => setQuery(e.target.value)}
                      placeholder="Search"
                      className="w-44 pl-9 pr-3 py-2 text-sm rounded-xl bg-gray-50 dark:bg-[#161616] border border-gray-200 dark:border-[#262626] outline-none focus:ring-2 focus:ring-[#257de0]/40"
                    />
                  </div>
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full border-separate border-spacing-0 text-sm">
                  <thead>
                    <tr className="text-[11px] uppercase tracking-wide text-gray-400 dark:text-gray-500">
                      <th className="sticky left-0 z-10 bg-white dark:bg-[#0f0f0f] text-left font-medium pl-5 sm:pl-6 pr-4 py-2 min-w-[200px]">Name</th>
                      {days.map((d) => (
                        <th key={d.key} className="font-medium px-[1px] py-2 text-center min-w-[26px]">
                          <div className="normal-case text-gray-400 dark:text-gray-500">{d.dow}</div>
                          <div className="text-gray-600 dark:text-gray-300 text-xs">{d.short}</div>
                        </th>
                      ))}
                      <th className="text-right font-medium pl-4 pr-2 py-2">Total</th>
                      <th className="text-right font-medium px-2 py-2">Days</th>
                      <th className="text-right font-medium pl-2 pr-5 sm:pr-6 py-2">Avg / day</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filtered.map((p) => {
                      const isSel = p.id === selectedId
                      const rowBg = isSel ? 'bg-[#eef5fe] dark:bg-[#0e1a2b]' : 'bg-white dark:bg-[#0f0f0f] group-hover:bg-gray-50 dark:group-hover:bg-[#151515]'
                      return (
                        <tr
                          key={p.id}
                          onClick={() => setSelectedId(isSel ? null : p.id)}
                          className="group cursor-pointer"
                        >
                          <td className={`sticky left-0 z-10 pl-5 sm:pl-6 pr-4 py-1.5 border-t border-gray-100 dark:border-[#1a1a1a] transition-colors ${rowBg}`}>
                            <div className="flex items-center gap-2.5">
                              <span className={`w-7 h-7 shrink-0 rounded-full grid place-items-center text-[11px] font-semibold ${
                                isSel ? 'bg-[#257de0] text-white' : 'bg-gray-100 text-gray-600 dark:bg-[#1f1f1f] dark:text-gray-300'
                              }`}>
                                {initials(p.name)}
                              </span>
                              <span className="font-medium truncate max-w-[150px]" title={p.name}>{p.name}</span>
                            </div>
                          </td>
                          {p.byDay.map((h, i) => (
                            <td key={days[i].key} className={`px-[1px] py-1.5 border-t border-gray-100 dark:border-[#1a1a1a] transition-colors ${rowBg}`}>
                              <div
                                onMouseEnter={(e) => {
                                  const r = e.currentTarget.getBoundingClientRect()
                                  setHoverCell({ x: r.left + r.width / 2, y: r.top, name: p.name, date: days[i].label, hours: h })
                                }}
                                onMouseLeave={() => setHoverCell(null)}
                                className="h-6 rounded-[4px] mx-auto w-full min-w-[22px] transition-transform hover:scale-110"
                                style={{ background: h > 0 ? t.ramp[bucketOf(h)] : t.empty }}
                              />
                            </td>
                          ))}
                          <td className={`pl-4 pr-2 py-1.5 border-t border-gray-100 dark:border-[#1a1a1a] text-right transition-colors ${rowBg}`}>
                            <div className="flex items-center justify-end gap-2">
                              <div className="hidden xl:block w-16 h-1.5 rounded-full bg-gray-100 dark:bg-[#1f1f1f] overflow-hidden">
                                <div className="h-full rounded-full" style={{ width: `${(p.total / maxTotal) * 100}%`, background: t.bar }} />
                              </div>
                              <span className="font-semibold tabular-nums whitespace-nowrap">{fmtH(p.total)}</span>
                            </div>
                          </td>
                          <td className={`px-2 py-1.5 border-t border-gray-100 dark:border-[#1a1a1a] text-right tabular-nums text-gray-600 dark:text-gray-300 transition-colors ${rowBg}`}>
                            {p.daysWorked}
                          </td>
                          <td className={`pl-2 pr-5 sm:pr-6 py-1.5 border-t border-gray-100 dark:border-[#1a1a1a] text-right tabular-nums text-gray-600 dark:text-gray-300 whitespace-nowrap transition-colors ${rowBg}`}>
                            {fmtH(p.avg)}
                          </td>
                        </tr>
                      )
                    })}
                    {filtered.length === 0 && (
                      <tr>
                        <td colSpan={days.length + 4} className="text-center text-gray-500 py-10">No one matches “{query}”.</td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
              <div className="h-3" />
            </section>
          </>
        )}
      </div>

      {/* Heatmap cell tooltip */}
      {hoverCell && (
        <div
          className="fixed z-50 pointer-events-none -translate-x-1/2 -translate-y-full -mt-2 px-3 py-2 rounded-xl text-xs shadow-xl bg-gray-900 text-white dark:bg-white dark:text-black"
          style={{ left: hoverCell.x, top: hoverCell.y - 6 }}
        >
          <div className="font-semibold">{hoverCell.name}</div>
          <div className="opacity-75">{hoverCell.date} · {hoverCell.hours > 0 ? fmtH(hoverCell.hours) : 'No hours'}</div>
        </div>
      )}

      <ThemeToggle />
    </div>
  )
}

// ---------------------------------------------------------------------------
function Kpi({ icon: Icon, label, value, sub }) {
  return (
    <div className="rounded-2xl bg-white dark:bg-[#0f0f0f] border border-gray-200 dark:border-[#1f1f1f] shadow-sm p-4 sm:p-5 min-w-0">
      <div className="flex items-center gap-2 text-xs font-medium text-gray-500 dark:text-gray-400">
        <Icon className="w-3.5 h-3.5" /> {label}
      </div>
      <div className="mt-2 text-2xl sm:text-[28px] font-semibold tracking-tight tabular-nums min-w-0">{value}</div>
      <div className="mt-1 text-xs text-gray-500 dark:text-gray-400">{sub}</div>
    </div>
  )
}

// Medal accents for rank 1–3 (gold, silver, bronze). Rank is always
// spelled out as text too, so the colour is never the only cue.
const MEDALS = {
  1: { ring: 'from-amber-300 via-yellow-400 to-amber-600', chip: 'bg-amber-100 text-amber-800 dark:bg-amber-500/15 dark:text-amber-300', glow: 'shadow-amber-500/10', label: '1st' },
  2: { ring: 'from-slate-200 via-slate-300 to-slate-500', chip: 'bg-slate-100 text-slate-700 dark:bg-slate-400/15 dark:text-slate-300', glow: 'shadow-slate-500/10', label: '2nd' },
  3: { ring: 'from-orange-300 via-amber-600 to-orange-800', chip: 'bg-orange-100 text-orange-800 dark:bg-orange-500/15 dark:text-orange-300', glow: 'shadow-orange-500/10', label: '3rd' },
}

function TopCard({ person, rank, share, selected, onClick, bar }) {
  const m = MEDALS[rank]
  const first = rank === 1
  // Podium order on wide screens: 2nd · 1st · 3rd
  const order = rank === 1 ? 'md:order-2' : rank === 2 ? 'md:order-1' : 'md:order-3'

  return (
    <button
      onClick={onClick}
      className={`${order} group relative text-left rounded-2xl p-[1.5px] transition-transform hover:-translate-y-0.5 ${
        first ? `bg-gradient-to-br ${m.ring} shadow-lg ${m.glow} ${selected ? 'ring-2 ring-[#257de0] ring-offset-2 ring-offset-[#f6f7fb] dark:ring-offset-black' : ''}` : selected ? 'bg-[#257de0]' : 'bg-gray-200 dark:bg-[#1f1f1f]'
      }`}
    >
      <div className={`h-full rounded-[15px] bg-white dark:bg-[#0f0f0f] p-5 ${first ? 'md:pt-7 md:pb-6' : ''}`}>
        <div className="flex items-start justify-between">
          {/* Avatar with medal ring */}
          <div className={`relative rounded-full p-[2px] bg-gradient-to-br ${m.ring}`}>
            <div className={`${first ? 'w-14 h-14 text-lg' : 'w-12 h-12 text-base'} rounded-full grid place-items-center font-semibold bg-white dark:bg-[#141414] text-gray-800 dark:text-gray-100`}>
              {initials(person.name)}
            </div>
            {first && (
              <Crown className="absolute -top-3 left-1/2 -translate-x-1/2 w-5 h-5 text-amber-500 fill-amber-400 drop-shadow" />
            )}
          </div>
          <span className={`text-xs font-semibold px-2.5 py-1 rounded-full ${m.chip}`}>{m.label}</span>
        </div>

        <div className={`mt-4 font-semibold tracking-tight truncate ${first ? 'text-xl' : 'text-lg'}`} title={person.name}>
          {person.name}
        </div>
        <div className={`mt-1 font-semibold tabular-nums tracking-tight ${first ? 'text-3xl' : 'text-2xl'}`}>
          {fmtH(person.total)}
        </div>

        <div className="mt-4">
          <div className="flex justify-between text-[11px] text-gray-500 dark:text-gray-400 mb-1.5">
            <span>Share of team hours</span>
            <span className="tabular-nums font-medium text-gray-700 dark:text-gray-300">{Math.round(share * 100)}%</span>
          </div>
          <div className="h-1.5 rounded-full bg-gray-100 dark:bg-[#1f1f1f] overflow-hidden">
            <div className="h-full rounded-full" style={{ width: `${Math.max(share * 100, 2)}%`, background: bar }} />
          </div>
        </div>

        <div className="mt-4 pt-3 border-t border-gray-100 dark:border-[#1f1f1f] flex justify-between text-xs text-gray-500 dark:text-gray-400">
          <span><span className="font-semibold text-gray-800 dark:text-gray-200 tabular-nums">{person.daysWorked}</span> days worked</span>
          <span><span className="font-semibold text-gray-800 dark:text-gray-200 tabular-nums">{fmtH(person.avg)}</span> avg/day</span>
        </div>
      </div>
    </button>
  )
}

function LegendKey({ swatch, label }) {
  return (
    <span className="inline-flex items-center gap-1.5">
      {swatch}
      <span className="truncate max-w-[140px]">{label}</span>
    </span>
  )
}

function ScaleLegend({ t }) {
  return (
    <div className="hidden md:flex items-center gap-1.5 text-[11px] text-gray-500 dark:text-gray-400">
      <span>0h</span>
      <span className="w-4 h-3 rounded-[3px]" style={{ background: t.empty }} />
      {t.ramp.map((c) => <span key={c} className="w-4 h-3 rounded-[3px]" style={{ background: c }} />)}
      <span>10h+</span>
    </div>
  )
}

function ChartTooltip({ active, payload, selected }) {
  if (!active || !payload?.length) return null
  const d = payload[0].payload
  return (
    <div className="rounded-xl px-3.5 py-2.5 text-xs shadow-xl bg-white dark:bg-[#161616] border border-gray-200 dark:border-[#2a2a2a] min-w-[180px]">
      <div className="font-semibold text-gray-900 dark:text-white mb-1.5">{d.label}</div>
      {selected ? (
        <>
          <Row label={selected.name} value={fmtH(d.person)} />
          <Row label="Team avg / person" value={d.avg != null ? fmtH(d.avg) : '—'} />
        </>
      ) : (
        <>
          <Row label="Team total" value={fmtH(d.team)} />
          <Row label="People working" value={d.workers} />
          <Row label="Avg / person" value={d.avg != null ? fmtH(d.avg) : '—'} />
        </>
      )}
    </div>
  )
}

function Row({ label, value }) {
  return (
    <div className="flex justify-between gap-4 py-0.5">
      <span className="text-gray-500 dark:text-gray-400 truncate max-w-[130px]">{label}</span>
      <span className="font-semibold tabular-nums text-gray-900 dark:text-white">{value}</span>
    </div>
  )
}
