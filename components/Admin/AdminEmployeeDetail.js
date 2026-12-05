'use client'
import Calendar from 'react-calendar'
import dayjs from 'dayjs'
import { useEffect, useMemo, useRef, useState } from 'react'
import 'react-calendar/dist/Calendar.css'
import { motion, AnimatePresence } from 'framer-motion'
import {
    Mail, Briefcase, CalendarCheck, CalendarX, ListChecks, Percent,
    Clock, CalendarRange, CalendarDays, FileText, MousePointerClick, Sun, ChevronLeft, ChevronRight, X,
} from 'lucide-react'
import { supabase } from '@/lib/supabaseClient'
import { fetchWeeklyMinutes, formatMinutes, TRACKING_START_DATE } from '@/lib/SharedFucntions'
import dynamic from 'next/dynamic'

const RichTextEditor = dynamic(() => import('../RichTextEditor'), { ssr: false })

const fadeUp = {
    hidden: { opacity: 0, y: 14 },
    show: (i = 0) => ({ opacity: 1, y: 0, transition: { duration: 0.45, delay: i * 0.06, ease: [0.22, 1, 0.36, 1] } }),
}

const card = 'rounded-2xl bg-white dark:bg-[#0f0f0f] border border-gray-200 dark:border-[#1f1f1f] shadow-sm'

const initials = (name = '') =>
    name.split(/[\s.@_-]+/).filter(Boolean).slice(0, 2).map((w) => w[0]?.toUpperCase()).join('')

const fmtShortH = (mins) => {
    if (!mins) return ''
    const h = mins / 60
    return h >= 10 ? `${Math.round(h)}h` : `${h.toFixed(1).replace(/\.0$/, '')}h`
}

export default function AdminEmployeeDetail({ employee, attendance }) {
    const [selectedDate, setSelectedDate] = useState(null)
    const [sessions, setSessions] = useState([])
    const [loadingSessions, setLoadingSessions] = useState(false)
    const [selectedSummary, setSelectedSummary] = useState(null)
    const [holidays, setHolidays] = useState([])
    const [monthMinutes, setMonthMinutes] = useState({}) // { 'YYYY-MM-DD': minutes } for the visible month

    // Weekly stats
    const [weeklyTotal, setWeeklyTotal] = useState(null)
    const [weeklyRange, setWeeklyRange] = useState(null)

    // Date range picker
    const [rangeStart, setRangeStart] = useState(null)
    const [rangeEnd, setRangeEnd] = useState(null)
    const [rangeTotal, setRangeTotal] = useState(null)
    const [showPicker, setShowPicker] = useState(null) // 'start' | 'end' | null
    const [currentMonth, setCurrentMonth] = useState(dayjs())
    const pickerRef = useRef(null)

    // ---- Lookups ---------------------------------------------------------------
    const attendanceMap = useMemo(() => {
        const map = {}
        attendance.forEach((a) => { map[dayjs(a.date).format('YYYY-MM-DD')] = a })
        return map
    }, [attendance])

    const holidayMap = useMemo(() => {
        const map = {}
        holidays.forEach((h) => {
            if (!map[h.date]) map[h.date] = []
            map[h.date].push(h.type)
        })
        return map
    }, [holidays])

    // ---- Attendance maths ---------------------------------------------------------
    // Attendance rows are only ever written as 'present' (on log-off), so a missed
    // day is a day with NO row. Expected working days = Mon–Sat that are not a
    // holiday. Sundays and holidays are never "missed"; working on one counts as a
    // bonus day. Dates are de-duplicated so a double insert can't inflate counts.
    const attendedDates = useMemo(() => {
        const set = new Set()
        attendance.forEach((a) => {
            if (a.status && a.status !== 'present') return
            const d = dayjs(a.date).format('YYYY-MM-DD')
            if (d < TRACKING_START_DATE) return // stray rows from before the app went live
            set.add(d)
        })
        return set
    }, [attendance])

    const firstDate = useMemo(() => {
        let min = null
        attendedDates.forEach((d) => { if (!min || d < min) min = d })
        return min
    }, [attendedDates])

    // All holidays since the first record (the calendar only loads one month)
    const [allHolidayMap, setAllHolidayMap] = useState({})
    useEffect(() => {
        if (!firstDate) return
        supabase.from('holidays').select('date, type').gte('date', firstDate).lte('date', dayjs().format('YYYY-MM-DD'))
            .then(({ data }) => {
                const map = {}
                data?.forEach((h) => {
                    const d = dayjs(h.date).format('YYYY-MM-DD')
                    ;(map[d] ??= []).push(h.type)
                })
                setAllHolidayMap(map)
            })
    }, [firstDate])

    const tally = (from, to) => {
        const r = { present: 0, workingDays: 0, presentOnWorking: 0, missed: 0, offDaysWorked: 0, missedDates: [] }
        if (!from || !to || from > to) return { ...r, rate: null }
        const todayKey = dayjs().format('YYYY-MM-DD')
        for (let d = dayjs(from); !d.isAfter(dayjs(to), 'day'); d = d.add(1, 'day')) {
            const key = d.format('YYYY-MM-DD')
            const attended = attendedDates.has(key)
            if (attended) r.present++
            const off = d.day() === 0 || (allHolidayMap[key]?.length > 0)
            if (off) { if (attended) r.offDaysWorked++; continue }
            if (key === todayKey && !attended) continue // today isn't over yet
            r.workingDays++
            if (attended) r.presentOnWorking++
            else { r.missed++; r.missedDates.push(key) }
        }
        return { ...r, rate: r.workingDays ? Math.round((r.presentOnWorking / r.workingDays) * 100) : null }
    }

    const stats = useMemo(
        () => tally(firstDate, dayjs().format('YYYY-MM-DD')),
        // eslint-disable-next-line react-hooks/exhaustive-deps
        [firstDate, attendedDates, allHolidayMap]
    )

    const missedSet = useMemo(() => new Set(stats.missedDates), [stats])
    const [missedView, setMissedView] = useState(null) // 'all' | 'month' | null

    const monthStats = useMemo(() => {
        const mStart = currentMonth.startOf('month').format('YYYY-MM-DD')
        const mEnd = currentMonth.endOf('month').format('YYYY-MM-DD')
        const today = dayjs().format('YYYY-MM-DD')
        const from = firstDate && firstDate > mStart ? firstDate : mStart
        const to = mEnd < today ? mEnd : today
        const t = tally(firstDate ? from : null, to)
        const minutes = Object.values(monthMinutes).reduce((a, b) => a + b, 0)
        const daysWithHours = Object.values(monthMinutes).filter(Boolean).length
        return { ...t, minutes, avgMinutes: daysWithHours ? Math.round(minutes / daysWithHours) : 0, from, to }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [currentMonth, firstDate, attendedDates, allHolidayMap, monthMinutes])

    // ---- Data loading ------------------------------------------------------------
    const fetchMonthData = async (month) => {
        const startOfMonth = month.startOf('month').format('YYYY-MM-DD')
        const endOfMonth = month.endOf('month').format('YYYY-MM-DD')

        const [{ data: hol }, { data: ses }] = await Promise.all([
            supabase.from('holidays').select('date, type').gte('date', startOfMonth).lte('date', endOfMonth),
            supabase.from('work_sessions').select('date, duration_minutes')
                .eq('user_id', employee.id).gte('date', startOfMonth).lte('date', endOfMonth),
        ])

        setHolidays(hol?.map((h) => ({ date: dayjs(h.date).format('YYYY-MM-DD'), type: h.type })) || [])
        const mins = {}
        ses?.forEach((s) => { mins[s.date] = (mins[s.date] || 0) + (s.duration_minutes || 0) })
        setMonthMinutes(mins)
    }

    const loadWeeklyHours = async (date) => {
        const { totalMinutes, weekStart, weekEnd } = await fetchWeeklyMinutes(employee.id, date)
        setWeeklyTotal(totalMinutes)
        setWeeklyRange({ weekStart, weekEnd })
    }

    useEffect(() => {
        fetchMonthData(currentMonth)
        loadWeeklyHours(dayjs().format('YYYY-MM-DD'))
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [])

    const handleActiveStartDateChange = ({ activeStartDate }) => {
        const newMonth = dayjs(activeStartDate)
        setCurrentMonth(newMonth)
        fetchMonthData(newMonth)
    }

    // Custom range
    const handleRangeSelect = (date) => {
        const d = dayjs(date).format('YYYY-MM-DD')
        if (showPicker === 'start') {
            setRangeStart(d)
            if (rangeEnd && d > rangeEnd) setRangeEnd(null)
            setShowPicker(rangeEnd && d <= rangeEnd ? null : 'end') // flow straight into picking the end
            return
        }
        if (showPicker === 'end') setRangeEnd(d)
        setShowPicker(null)
    }

    useEffect(() => {
        const load = async () => {
            if (!rangeStart || !rangeEnd) return
            const { data } = await supabase
                .from('work_sessions')
                .select('duration_minutes')
                .eq('user_id', employee.id)
                .gte('date', rangeStart)
                .lte('date', rangeEnd)
            setRangeTotal(data?.reduce((sum, s) => sum + (s.duration_minutes || 0), 0) || 0)
        }
        load()
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [rangeStart, rangeEnd])

    // Close the range picker on outside click
    useEffect(() => {
        if (!showPicker) return
        const onDown = (e) => { if (pickerRef.current && !pickerRef.current.contains(e.target)) setShowPicker(null) }
        document.addEventListener('mousedown', onDown)
        return () => document.removeEventListener('mousedown', onDown)
    }, [showPicker])

    const clearRange = () => { setRangeStart(null); setRangeEnd(null); setRangeTotal(null); setShowPicker(null) }

    // ---- Calendar tiles ------------------------------------------------------------
    const tileClassName = ({ date, view }) => {
        if (view !== 'month') return null
        const d = dayjs(date).format('YYYY-MM-DD')
        const record = attendanceMap[d]
        const dayHolidays = holidayMap[d] || []

        // Attendance always wins
        if (record?.status === 'present') {
            if (dayHolidays.includes('GAZETTED')) return 'attended-holiday'
            if (dayHolidays.includes('RESTRICTED')) return 'attended-day restricted-ring'
            return 'attended-day'
        }
        if (record?.status === 'absent' || missedSet.has(d)) return 'absent-day'
        if (dayHolidays.includes('GAZETTED')) return 'holiday-gazetted-ring'
        if (dayHolidays.includes('RESTRICTED')) return 'holiday-restricted-ring'
        return null
    }

    const tileContent = ({ date, view }) => {
        if (view !== 'month') return null
        const d = dayjs(date).format('YYYY-MM-DD')
        const mins = monthMinutes[d]
        if (!mins) return null
        return <span className="tile-hours">{fmtShortH(mins)}</span>
    }

    const handleDateClick = async (date) => {
        const d = dayjs(date).format('YYYY-MM-DD')
        setSelectedDate(d)
        setLoadingSessions(true)

        const [, { data }] = await Promise.all([
            loadWeeklyHours(d),
            supabase.from('work_sessions').select('*').eq('user_id', employee.id).eq('date', d)
                .order('start_time', { ascending: true }),
        ])

        setSessions(data || [])
        setSelectedSummary(attendanceMap[d]?.work_summary || null)
        setLoadingSessions(false)
    }

    const calendarRef = useRef(null)
    const goToDate = (d) => {
        const m = dayjs(d)
        if (!m.isSame(currentMonth, 'month')) { setCurrentMonth(m); fetchMonthData(m) }
        setMissedView(null)
        handleDateClick(m.toDate())
        calendarRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' })
    }

    const formatTime = (t) => (t ? dayjs(t).format('hh:mm A') : 'In progress')
    const totalMinutes = sessions.reduce((sum, s) => sum + (s.duration_minutes || 0), 0)

    // Status of the selected day, for the badge
    const dayStatus = useMemo(() => {
        if (!selectedDate) return null
        const rec = attendanceMap[selectedDate]
        const hol = holidayMap[selectedDate] || []
        const tags = []
        if (rec?.status === 'present') tags.push({ label: 'Present', cls: 'bg-blue-50 text-blue-700 dark:bg-blue-500/15 dark:text-blue-300' })
        else if (rec?.status === 'absent') tags.push({ label: 'Absent', cls: 'bg-red-50 text-red-700 dark:bg-red-500/15 dark:text-red-300' })
        else tags.push({ label: 'No attendance', cls: 'bg-gray-100 text-gray-600 dark:bg-[#1c1c1c] dark:text-gray-400' })
        if (hol.includes('GAZETTED')) tags.push({ label: 'Gazetted holiday', cls: 'bg-red-50 text-red-700 dark:bg-red-500/15 dark:text-red-300' })
        if (hol.includes('RESTRICTED')) tags.push({ label: 'Restricted holiday', cls: 'bg-yellow-50 text-yellow-800 dark:bg-yellow-500/15 dark:text-yellow-300' })
        return tags
    }, [selectedDate, attendanceMap, holidayMap])


    return (
        <div className="space-y-5">
            {/* ===== Profile hero ===== */}
            <motion.section variants={fadeUp} initial="hidden" animate="show" custom={0}
                className={`${card} relative overflow-hidden p-6 sm:p-7`}>
                <div className="pointer-events-none absolute -top-24 -right-24 w-72 h-72 rounded-full bg-blue-500/10 blur-3xl" />
                <div className="relative flex flex-col lg:flex-row lg:items-center gap-6">
                    <div className="flex items-center gap-4 min-w-0 flex-1">
                        <div className="shrink-0 w-16 h-16 sm:w-20 sm:h-20 rounded-2xl grid place-items-center text-2xl sm:text-3xl font-semibold text-white bg-gradient-to-br from-blue-500 to-indigo-600 shadow-lg shadow-blue-500/20">
                            {initials(employee.name)}
                        </div>
                        <div className="min-w-0">
                            <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight truncate">{employee.name}</h1>
                            <div className="mt-2 flex flex-wrap items-center gap-2 text-sm">
                                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-gray-100 dark:bg-[#1a1a1a] text-gray-700 dark:text-gray-300">
                                    <Briefcase className="w-3.5 h-3.5" /> {employee.role || 'No role'}
                                </span>
                                <a href={`mailto:${employee.email}`}
                                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-gray-100 dark:bg-[#1a1a1a] text-gray-700 dark:text-gray-300 hover:text-blue-600 dark:hover:text-blue-400 transition-colors min-w-0">
                                    <Mail className="w-3.5 h-3.5 shrink-0" /> <span className="truncate">{employee.email}</span>
                                </a>
                            </div>
                        </div>
                    </div>

                    {/* Attendance overview */}
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 lg:w-[600px]">
                        <Stat icon={CalendarCheck} label="Days present" value={stats.present} tone="text-emerald-600 dark:text-emerald-400"
                            sub={stats.offDaysWorked ? `incl. ${stats.offDaysWorked} Sun/holiday` : 'all on working days'} />
                        <Stat icon={ListChecks} label="Working days" value={stats.workingDays}
                            sub={firstDate ? `since ${dayjs(firstDate).format('MMM D, YYYY')}` : 'no records yet'} />
                        <Stat icon={CalendarX} label="Days missed" value={stats.missed} tone={stats.missed ? 'text-red-500 dark:text-red-400' : ''}
                            sub={stats.missed ? undefined : 'absent on working days'}
                            hint={stats.missed ? 'Click here to see all absent days' : undefined}
                            onClick={stats.missed ? () => setMissedView('all') : undefined} />
                        <Stat icon={Percent} label="Attendance" value={stats.rate == null ? '—' : `${stats.rate}%`}>
                            <div className="mt-2 h-1 rounded-full bg-gray-200 dark:bg-[#262626] overflow-hidden">
                                <motion.div className="h-full rounded-full bg-emerald-500"
                                    initial={{ width: 0 }} animate={{ width: `${stats.rate ?? 0}%` }}
                                    transition={{ duration: 0.9, ease: [0.22, 1, 0.36, 1], delay: 0.2 }} />
                            </div>
                        </Stat>
                    </div>
                </div>
            </motion.section>

            {/* ===== Monthly metrics (follows the calendar's month) ===== */}
            <motion.section variants={fadeUp} initial="hidden" animate="show" custom={1} className={`${card} p-5 sm:p-6`}>
                <div className="flex flex-wrap items-end justify-between gap-2 mb-4">
                    <div>
                        <h2 className="font-semibold">
                            <AnimatePresence mode="wait">
                                <motion.span key={currentMonth.format('YYYY-MM')} className="inline-block"
                                    initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6 }} transition={{ duration: 0.2 }}>
                                    {currentMonth.format('MMMM YYYY')}
                                </motion.span>
                            </AnimatePresence>
                        </h2>
                        <p className="text-sm text-gray-500 dark:text-gray-400 mt-0.5">
                            Monthly breakdown · change the month on the calendar to compare
                        </p>
                    </div>
                    {monthStats.rate != null && (
                        <span className="text-xs text-gray-500 dark:text-gray-400">
                            Counted {dayjs(monthStats.from).format('MMM D')} – {dayjs(monthStats.to).format('MMM D')}
                        </span>
                    )}
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-6 gap-2.5">
                    <Stat icon={CalendarCheck} label="Days present" value={monthStats.present} tone="text-emerald-600 dark:text-emerald-400" animateKey={currentMonth.format('YYYY-MM')} />
                    <Stat icon={ListChecks} label="Working days" value={monthStats.workingDays} animateKey={currentMonth.format('YYYY-MM')} />
                    <Stat icon={CalendarX} label="Days missed" value={monthStats.missed} tone={monthStats.missed ? 'text-red-500 dark:text-red-400' : ''} animateKey={currentMonth.format('YYYY-MM')}
                        hint={monthStats.missed ? 'Click here to see all absent days' : undefined} onClick={monthStats.missed ? () => setMissedView('month') : undefined} />
                    <Stat icon={Sun} label="Sun / holiday worked" value={monthStats.offDaysWorked} tone={monthStats.offDaysWorked ? 'text-violet-600 dark:text-violet-400' : ''} animateKey={currentMonth.format('YYYY-MM')} />
                    <Stat icon={Clock} label="Hours worked" value={formatMinutes(monthStats.minutes)} animateKey={currentMonth.format('YYYY-MM')} />
                    <Stat icon={Percent} label="Attendance" value={monthStats.rate == null ? '—' : `${monthStats.rate}%`}
                        sub={monthStats.avgMinutes ? `${formatMinutes(monthStats.avgMinutes)} avg / day worked` : ' '} animateKey={currentMonth.format('YYYY-MM')} />
                </div>
            </motion.section>

            {/* ===== Main grid ===== */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
                {/* LEFT: calendar + hours */}
                <div className="lg:col-span-7 space-y-5">
                    <motion.section variants={fadeUp} initial="hidden" animate="show" custom={1} className={`${card} p-5 sm:p-6`}>
                        <div className="flex items-start justify-between gap-3 mb-4">
                            <div>
                                <h2 className="font-semibold">Attendance calendar</h2>
                                <p className="text-sm text-gray-500 dark:text-gray-400 mt-0.5">Click a day to see sessions and work summary</p>
                            </div>
                        </div>

                        <div className="emp-cal" ref={calendarRef}>
                            <Calendar
                                locale="en-US"
                                tileClassName={tileClassName}
                                tileContent={tileContent}
                                onClickDay={handleDateClick}
                                activeStartDate={currentMonth.startOf('month').toDate()}
                                value={selectedDate ? dayjs(selectedDate).toDate() : null}
                                onActiveStartDateChange={handleActiveStartDateChange}
                                prevLabel={<ChevronLeft className="w-4 h-4" />}
                                nextLabel={<ChevronRight className="w-4 h-4" />}
                                prev2Label={null}
                                next2Label={null}
                            />
                        </div>

                        {/* Legend */}
                        <div className="mt-5 pt-4 border-t border-gray-100 dark:border-[#1a1a1a] flex flex-wrap gap-x-5 gap-y-2.5 text-xs text-gray-600 dark:text-gray-300">
                            <LegendItem swatch="bg-blue-500" label="Attendance marked" />
                            <LegendItem swatch="ring-[2.5px] ring-inset ring-yellow-400" label="Restricted holiday" />
                            <LegendItem swatch="ring-[2.5px] ring-inset ring-red-500" label="Gazetted holiday" />
                            <LegendItem swatch="bg-gray-200 ring-[2.5px] ring-inset ring-violet-500" label="Worked on gazetted holiday" />
                            <LegendItem swatch="bg-red-100 ring-1 ring-inset ring-red-300 dark:bg-red-500/15 dark:ring-red-500/40" label="Missed working day" />
                        </div>
                    </motion.section>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
                        {/* Week */}
                        <motion.section variants={fadeUp} initial="hidden" animate="show" custom={2} className={`${card} p-5`}>
                            <div className="flex items-center gap-2 text-sm font-medium text-gray-500 dark:text-gray-400">
                                <CalendarDays className="w-4 h-4" /> Week total
                            </div>
                            <motion.div key={weeklyTotal ?? 'none'} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }}
                                className="mt-3 text-3xl font-semibold tracking-tight tabular-nums">
                                {weeklyTotal !== null ? formatMinutes(weeklyTotal) : '—'}
                            </motion.div>
                            <div className="mt-1 text-xs text-gray-500 dark:text-gray-400">
                                {weeklyRange
                                    ? `${dayjs(weeklyRange.weekStart).format('MMM D')} – ${dayjs(weeklyRange.weekEnd).format('MMM D')}`
                                    : 'Loading…'}
                                {selectedDate ? ' · week of the selected day' : ' · this week'}
                            </div>
                        </motion.section>

                        {/* Custom range */}
                        <motion.section variants={fadeUp} initial="hidden" animate="show" custom={3} className={`${card} p-5 relative`} ref={pickerRef}>
                            <div className="flex items-center justify-between">
                                <div className="flex items-center gap-2 text-sm font-medium text-gray-500 dark:text-gray-400">
                                    <CalendarRange className="w-4 h-4" /> Custom date range
                                </div>
                                {(rangeStart || rangeEnd) && (
                                    <button onClick={clearRange} className="text-gray-400 hover:text-gray-700 dark:hover:text-gray-200" aria-label="Clear range">
                                        <X className="w-4 h-4" />
                                    </button>
                                )}
                            </div>

                            <div className="mt-3 flex items-center gap-2">
                                <RangeButton active={showPicker === 'start'} onClick={() => setShowPicker((p) => (p === 'start' ? null : 'start'))}>
                                    {rangeStart ? dayjs(rangeStart).format('DD MMM YYYY') : 'Start date'}
                                </RangeButton>
                                <span className="text-gray-400">→</span>
                                <RangeButton active={showPicker === 'end'} disabled={!rangeStart}
                                    onClick={() => setShowPicker((p) => (p === 'end' ? null : 'end'))}>
                                    {rangeEnd ? dayjs(rangeEnd).format('DD MMM YYYY') : 'End date'}
                                </RangeButton>
                            </div>

                            <div className="mt-3 h-9">
                                <AnimatePresence mode="wait">
                                    {rangeTotal !== null ? (
                                        <motion.div key={`${rangeStart}-${rangeEnd}`} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}
                                            className="text-3xl font-semibold tracking-tight tabular-nums">
                                            {formatMinutes(rangeTotal)}
                                        </motion.div>
                                    ) : (
                                        <motion.p key="hint" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
                                            className="text-xs text-gray-500 dark:text-gray-400 pt-2">
                                            Pick a start and end date to total the hours.
                                        </motion.p>
                                    )}
                                </AnimatePresence>
                            </div>

                            <AnimatePresence>
                                {showPicker && (
                                    <motion.div
                                        initial={{ opacity: 0, y: -6, scale: 0.98 }}
                                        animate={{ opacity: 1, y: 0, scale: 1 }}
                                        exit={{ opacity: 0, y: -6, scale: 0.98 }}
                                        transition={{ duration: 0.18 }}
                                        className="absolute z-30 left-0 right-0 sm:left-auto sm:right-0 top-[calc(100%+8px)] sm:w-[320px] rounded-2xl bg-white dark:bg-[#141414] shadow-2xl border border-gray-200 dark:border-[#262626] p-3"
                                    >
                                        <div className="px-1 pb-2 text-xs font-medium text-gray-500 dark:text-gray-400">
                                            Select {showPicker === 'start' ? 'start' : 'end'} date
                                        </div>
                                        <div className="emp-cal emp-cal--compact">
                                            <Calendar
                                                onClickDay={handleRangeSelect}
                                                value={showPicker === 'start' ? (rangeStart ? new Date(rangeStart) : null) : (rangeEnd ? new Date(rangeEnd) : null)}
                                                minDate={showPicker === 'end' && rangeStart ? new Date(rangeStart) : undefined}
                                                prevLabel={<ChevronLeft className="w-4 h-4" />}
                                                nextLabel={<ChevronRight className="w-4 h-4" />}
                                                prev2Label={null}
                                                next2Label={null}
                                            />
                                        </div>
                                    </motion.div>
                                )}
                            </AnimatePresence>
                        </motion.section>
                    </div>
                </div>

                {/* RIGHT: selected day detail */}
                <motion.aside variants={fadeUp} initial="hidden" animate="show" custom={2} className="lg:col-span-5 lg:sticky lg:top-6">
                    <div className={`${card} overflow-hidden`}>
                        <AnimatePresence mode="wait">
                            {!selectedDate ? (
                                <motion.div key="empty" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
                                    className="p-10 text-center">
                                    <div className="mx-auto w-12 h-12 rounded-2xl grid place-items-center bg-blue-50 dark:bg-blue-500/10 text-blue-600 dark:text-blue-400 mb-4">
                                        <MousePointerClick className="w-6 h-6" />
                                    </div>
                                    <p className="font-medium">Select a day</p>
                                    <p className="text-sm text-gray-500 dark:text-gray-400 mt-1">
                                        Pick a date on the calendar to see work sessions, hours and the work summary.
                                    </p>
                                </motion.div>
                            ) : (
                                <motion.div key={selectedDate}
                                    initial={{ opacity: 0, x: 16 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -16 }}
                                    transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}>
                                    {/* Day header */}
                                    <div className="p-5 sm:p-6 border-b border-gray-100 dark:border-[#1a1a1a]">
                                        <div className="text-xs font-medium uppercase tracking-wide text-gray-500 dark:text-gray-400">
                                            {dayjs(selectedDate).format('dddd')}
                                        </div>
                                        <div className="flex items-end justify-between gap-3 mt-1">
                                            <h3 className="text-2xl font-semibold tracking-tight">{dayjs(selectedDate).format('MMM D, YYYY')}</h3>
                                            <div className="text-right">
                                                <div className="text-[11px] text-gray-500 dark:text-gray-400">Hours worked</div>
                                                <div className="text-2xl font-semibold tabular-nums text-blue-600 dark:text-blue-400">
                                                    {loadingSessions ? '…' : formatMinutes(totalMinutes)}
                                                </div>
                                            </div>
                                        </div>
                                        <div className="mt-3 flex flex-wrap gap-1.5">
                                            {dayStatus?.map((tg) => (
                                                <span key={tg.label} className={`text-xs font-medium px-2.5 py-1 rounded-full ${tg.cls}`}>{tg.label}</span>
                                            ))}
                                        </div>
                                    </div>

                                    {/* Sessions */}
                                    <div className="p-5 sm:p-6">
                                        <div className="flex items-center gap-2 text-sm font-medium text-gray-500 dark:text-gray-400 mb-3">
                                            <Clock className="w-4 h-4" /> Sessions
                                        </div>

                                        {loadingSessions ? (
                                            <div className="space-y-2.5">
                                                {[0, 1].map((i) => <div key={i} className="h-14 rounded-xl bg-gray-100 dark:bg-[#161616] animate-pulse" />)}
                                            </div>
                                        ) : sessions.length === 0 ? (
                                            <p className="text-sm text-gray-500 dark:text-gray-400 py-3">No sessions recorded.</p>
                                        ) : (
                                            <>
                                                <DayTimeline sessions={sessions} date={selectedDate} />
                                                <ol className="mt-4 space-y-2">
                                                    {sessions.map((s, i) => (
                                                        <motion.li key={s.id}
                                                            initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}
                                                            transition={{ delay: 0.05 * i, duration: 0.25 }}
                                                            className="flex items-center justify-between gap-3 rounded-xl px-4 py-3 bg-gray-50 dark:bg-[#141414] border border-gray-100 dark:border-[#1f1f1f]">
                                                            <div className="flex items-center gap-3 min-w-0">
                                                                <span className="w-6 h-6 shrink-0 rounded-full grid place-items-center text-[11px] font-semibold bg-blue-100 text-blue-700 dark:bg-blue-500/15 dark:text-blue-300">
                                                                    {i + 1}
                                                                </span>
                                                                <span className="font-medium tabular-nums text-sm truncate">
                                                                    {formatTime(s.start_time)} – {formatTime(s.end_time)}
                                                                </span>
                                                            </div>
                                                            <span className="font-semibold tabular-nums text-sm text-blue-600 dark:text-blue-400 shrink-0">
                                                                {formatMinutes(s.duration_minutes || 0)}
                                                            </span>
                                                        </motion.li>
                                                    ))}
                                                </ol>
                                            </>
                                        )}
                                    </div>

                                    {/* Work summary */}
                                    <div className="px-5 sm:px-6 pb-6">
                                        <div className="flex items-center gap-2 text-sm font-medium text-gray-500 dark:text-gray-400 mb-3">
                                            <FileText className="w-4 h-4" /> Work summary
                                        </div>
                                        {selectedSummary ? (
                                            <div className="rounded-xl p-4 bg-blue-50/60 dark:bg-blue-500/[0.06] border border-blue-100 dark:border-blue-500/15 text-sm max-h-72 overflow-y-auto">
                                                <RichTextEditor value={selectedSummary} readOnly={true} />
                                            </div>
                                        ) : (
                                            <p className="text-sm text-gray-500 dark:text-gray-400">No work summary for this day.</p>
                                        )}
                                    </div>
                                </motion.div>
                            )}
                        </AnimatePresence>
                    </div>
                </motion.aside>
            </div>

            <MissedDaysDrawer
                open={!!missedView}
                onClose={() => setMissedView(null)}
                dates={missedView === 'month' ? monthStats.missedDates : stats.missedDates}
                title={missedView === 'month' ? currentMonth.format('MMMM YYYY') : `Since ${firstDate ? dayjs(firstDate).format('MMM D, YYYY') : ''}`}
                name={employee.name}
                onPick={goToDate}
            />

            {/* Calendar styling, scoped to .emp-cal so the dashboard calendar is untouched */}
            <style jsx global>{`
                .emp-cal .react-calendar { width: 100%; max-width: none; background: transparent !important; border: none !important; font-family: inherit; color: inherit !important; }
                .emp-cal .react-calendar__navigation { height: auto; margin-bottom: 12px; align-items: center; gap: 6px; }
                .emp-cal .react-calendar__navigation button,
                .dark .emp-cal .react-calendar__navigation button {
                    min-width: 36px; height: 36px; border-radius: 10px; background: transparent !important;
                    color: inherit !important; display: grid; place-items: center; transition: background .15s;
                }
                .emp-cal .react-calendar__navigation__label { font-weight: 600 !important; font-size: 15px; }
                .emp-cal .react-calendar__navigation button:enabled:hover { background: rgba(0,0,0,.05) !important; }
                .dark .emp-cal .react-calendar__navigation button:enabled:hover { background: #1a1a1a !important; }

                .emp-cal .react-calendar__month-view__weekdays,
                .dark .emp-cal .react-calendar__month-view__weekdays__weekday { font-size: 11px; font-weight: 500; text-transform: uppercase; color: #9ca3af !important; }
                .emp-cal .react-calendar__month-view__weekdays__weekday { padding: 6px 0; }
                .emp-cal .react-calendar__month-view__weekdays__weekday abbr { text-decoration: none; }

                /* Tile = transparent shell; the abbr is the visible chip */
                .emp-cal .react-calendar .react-calendar__tile,
                .dark .emp-cal .react-calendar .react-calendar__tile {
                    position: relative; padding: 3px; background: transparent !important; box-shadow: none !important;
                    color: inherit !important; border-radius: 0 !important; font-weight: 500; overflow: visible;
                }
                .emp-cal .react-calendar__tile abbr {
                    display: flex; align-items: flex-start; justify-content: center; padding-top: 9px;
                    height: 54px; border-radius: 12px; font-size: 13px; transition: background .15s, transform .15s, box-shadow .15s;
                    background: #f6f7f9;
                }
                .dark .emp-cal .react-calendar__tile abbr { background: #151515; }
                .emp-cal .react-calendar__tile:enabled:hover abbr { transform: translateY(-1px); background: #eceef2; }
                .dark .emp-cal .react-calendar__tile:enabled:hover abbr { background: #1f1f1f; }
                .emp-cal .react-calendar__month-view__days__day--neighboringMonth { opacity: .35; }
                .emp-cal .react-calendar__month-view__days__day--weekend { color: inherit !important; }

                .emp-cal .tile-hours {
                    position: absolute; left: 0; right: 0; bottom: 11px; text-align: center;
                    font-size: 10px; font-weight: 600; opacity: .7; pointer-events: none; font-variant-numeric: tabular-nums;
                }

                /* Today: small dot */
                .emp-cal .react-calendar__tile--now abbr::after {
                    content: ''; position: absolute; top: 8px; right: 9px; width: 5px; height: 5px; border-radius: 9999px; background: #3b82f6;
                }
                /* Selected day */
                .emp-cal .react-calendar__tile--active abbr { box-shadow: 0 0 0 2px #111827 !important; }
                .dark .emp-cal .react-calendar__tile--active abbr { box-shadow: 0 0 0 2px #f3f4f6 !important; }

                /* Status: blue = attendance marked */
                .emp-cal .react-calendar .attended-day abbr,
                .dark .emp-cal .react-calendar .attended-day abbr { background: #3b82f6 !important; }
                .emp-cal .react-calendar .react-calendar__tile.attended-day,
                .dark .emp-cal .react-calendar .react-calendar__tile.attended-day { color: #fff !important; }
                .emp-cal .react-calendar__tile.attended-day:enabled:hover abbr { background: #2f74e6 !important; }
                .emp-cal .react-calendar__tile--now.attended-day abbr::after { background: #fff; }

                /* Absent */
                .emp-cal .react-calendar .absent-day abbr { background: #fee2e2 !important; box-shadow: inset 0 0 0 1px #fca5a5; }
                .dark .emp-cal .react-calendar .absent-day abbr { background: rgba(239,68,68,.14) !important; box-shadow: inset 0 0 0 1px rgba(239,68,68,.35); }
                .emp-cal .react-calendar .react-calendar__tile.absent-day { color: #b91c1c !important; }
                .dark .emp-cal .react-calendar .react-calendar__tile.absent-day { color: #fca5a5 !important; }
                .emp-cal .react-calendar__tile--active.absent-day abbr { box-shadow: inset 0 0 0 1px #fca5a5, 0 0 0 2px currentColor !important; }

                /* Yellow ring: restricted holiday (also on attended days) */
                .emp-cal .holiday-restricted-ring abbr,
                .emp-cal .restricted-ring abbr { box-shadow: inset 0 0 0 2.5px #facc15 !important; }
                /* Red ring: gazetted holiday */
                .emp-cal .holiday-gazetted-ring abbr { box-shadow: inset 0 0 0 2.5px #ef4444 !important; }
                /* Violet ring + gray: worked on gazetted holiday */
                .emp-cal .react-calendar .attended-holiday abbr,
                .dark .emp-cal .react-calendar .attended-holiday abbr { background: #e5e7eb !important; box-shadow: inset 0 0 0 2.5px #8b5cf6 !important; }
                .emp-cal .react-calendar .react-calendar__tile.attended-holiday,
                .dark .emp-cal .react-calendar .react-calendar__tile.attended-holiday { color: #1f2937 !important; }

                /* Selected + ring: keep both visible */
                .emp-cal .react-calendar__tile--active.holiday-restricted-ring abbr,
                .emp-cal .react-calendar__tile--active.restricted-ring abbr { box-shadow: inset 0 0 0 2.5px #facc15, 0 0 0 2px currentColor !important; }
                .emp-cal .react-calendar__tile--active.holiday-gazetted-ring abbr { box-shadow: inset 0 0 0 2.5px #ef4444, 0 0 0 2px currentColor !important; }
                .emp-cal .react-calendar__tile--active.attended-holiday abbr { box-shadow: inset 0 0 0 2.5px #8b5cf6, 0 0 0 2px #8b5cf6 !important; }

                /* Compact variant for the range picker */
                .emp-cal--compact .react-calendar__tile abbr { height: 36px; padding-top: 0; align-items: center; font-size: 12px; border-radius: 10px; }
                .emp-cal--compact .react-calendar__tile:disabled abbr { opacity: .3; }
                .emp-cal--compact .react-calendar__tile--active abbr,
                .dark .emp-cal--compact .react-calendar__tile--active abbr { background: #3b82f6 !important; color: #fff; box-shadow: none !important; }
                .emp-cal--compact .react-calendar__navigation { margin-bottom: 6px; }
                .emp-cal .react-calendar__year-view .react-calendar__tile abbr,
                .emp-cal .react-calendar__decade-view .react-calendar__tile abbr,
                .emp-cal .react-calendar__century-view .react-calendar__tile abbr { height: 44px; align-items: center; padding-top: 0; }
            `}</style>
        </div>
    )
}

// ---------------------------------------------------------------------------
function Stat({ icon: Icon, label, value, tone = '', sub, hint, animateKey, onClick, children }) {
    const Tag = onClick ? 'button' : 'div'
    return (
        <Tag onClick={onClick}
            className={`text-left rounded-xl p-3.5 bg-gray-50 dark:bg-[#141414] border border-gray-100 dark:border-[#1f1f1f] min-w-0 ${onClick
                ? 'cursor-pointer transition-all hover:border-red-200 hover:bg-red-50/50 dark:hover:border-red-500/30 dark:hover:bg-red-500/[0.06] hover:-translate-y-0.5'
                : ''}`}>
            <div className="flex items-center gap-1.5 text-[11px] font-medium text-gray-500 dark:text-gray-400">
                <Icon className="w-3.5 h-3.5 shrink-0" /> <span className="truncate">{label}</span>
            </div>
            <motion.div key={animateKey} initial={animateKey ? { opacity: 0, y: 6 } : false} animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.25 }}
                className={`mt-1.5 text-2xl font-semibold tracking-tight tabular-nums truncate ${tone}`}>
                {value}
            </motion.div>
            {sub && <div className="mt-0.5 text-[11px] text-gray-500 dark:text-gray-400 truncate">{sub}</div>}
            {hint && (
                <div className="mt-1.5 flex items-start gap-1 text-[11px] leading-snug font-medium text-red-600 dark:text-red-400">
                    <MousePointerClick className="w-3.5 h-3.5 shrink-0 mt-px" />
                    <span className="underline underline-offset-2 decoration-red-300 dark:decoration-red-500/50">{hint}</span>
                </div>
            )}
            {children}
        </Tag>
    )
}

// Slide-over listing every missed working day, grouped by month
function MissedDaysDrawer({ open, onClose, dates, title, name, onPick }) {
    useEffect(() => {
        if (!open) return
        const onKey = (e) => { if (e.key === 'Escape') onClose() }
        window.addEventListener('keydown', onKey)
        return () => window.removeEventListener('keydown', onKey)
    }, [open, onClose])

    const groups = useMemo(() => {
        const g = []
        ;[...dates].sort((a, b) => (a < b ? 1 : -1)).forEach((d) => {
            const m = dayjs(d).format('MMMM YYYY')
            if (!g.length || g[g.length - 1].month !== m) g.push({ month: m, days: [] })
            g[g.length - 1].days.push(d)
        })
        return g
    }, [dates])

    return (
        <AnimatePresence>
            {open && (
                <>
                    <motion.div key="backdrop" className="fixed inset-0 z-40 bg-black/30 backdrop-blur-[2px]"
                        initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={onClose} />
                    <motion.aside key="panel"
                        initial={{ x: '100%' }} animate={{ x: 0 }} exit={{ x: '100%' }}
                        transition={{ type: 'spring', stiffness: 380, damping: 38 }}
                        className="fixed right-0 top-0 bottom-0 z-50 w-full max-w-md bg-white dark:bg-[#0f0f0f] border-l border-gray-200 dark:border-[#1f1f1f] shadow-2xl flex flex-col">
                        <div className="p-6 border-b border-gray-100 dark:border-[#1a1a1a] flex items-start justify-between gap-4">
                            <div>
                                <div className="flex items-center gap-2 text-sm font-medium text-red-600 dark:text-red-400">
                                    <CalendarX className="w-4 h-4" /> Missed working days
                                </div>
                                <h3 className="mt-1 text-xl font-semibold tracking-tight">{dates.length} {dates.length === 1 ? 'day' : 'days'} · {title}</h3>
                                <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">
                                    {name} logged no attendance on these Mon–Sat days. Sundays and holidays are not included.
                                </p>
                            </div>
                            <button onClick={onClose} aria-label="Close"
                                className="p-2 rounded-lg text-gray-400 hover:text-gray-900 hover:bg-gray-100 dark:hover:text-white dark:hover:bg-[#1a1a1a]">
                                <X className="w-5 h-5" />
                            </button>
                        </div>
                        <div className="flex-1 overflow-y-auto p-6 space-y-6">
                            {groups.map((g, gi) => (
                                <motion.div key={g.month} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.05 + gi * 0.04 }}>
                                    <div className="flex items-center justify-between mb-2.5">
                                        <span className="text-xs font-semibold uppercase tracking-wide text-gray-500 dark:text-gray-400">{g.month}</span>
                                        <span className="text-xs text-gray-400 tabular-nums">{g.days.length} missed</span>
                                    </div>
                                    <div className="grid grid-cols-2 gap-2">
                                        {g.days.map((d) => (
                                            <button key={d} onClick={() => onPick(d)}
                                                className="group flex items-center gap-3 text-left rounded-xl px-3 py-2.5 bg-gray-50 dark:bg-[#141414] border border-gray-100 dark:border-[#1f1f1f] hover:border-red-200 dark:hover:border-red-500/30 hover:bg-red-50/60 dark:hover:bg-red-500/[0.06] transition-colors">
                                                <span className="w-9 h-9 shrink-0 rounded-lg grid place-items-center text-sm font-semibold tabular-nums bg-red-100 text-red-700 dark:bg-red-500/15 dark:text-red-300">
                                                    {dayjs(d).format('D')}
                                                </span>
                                                <span className="min-w-0">
                                                    <span className="block text-sm font-medium">{dayjs(d).format('dddd')}</span>
                                                    <span className="block text-xs text-gray-500 dark:text-gray-400">{dayjs(d).format('MMM D, YYYY')}</span>
                                                </span>
                                                <ChevronRight className="w-4 h-4 ml-auto text-gray-300 group-hover:text-red-400 transition-colors" />
                                            </button>
                                        ))}
                                    </div>
                                </motion.div>
                            ))}
                        </div>
                    </motion.aside>
                </>
            )}
        </AnimatePresence>
    )
}

function LegendItem({ swatch, label }) {
    return (
        <span className="inline-flex items-center gap-2">
            <span className={`w-4 h-4 rounded-[5px] ${swatch}`} />
            {label}
        </span>
    )
}

function RangeButton({ children, active, disabled, onClick }) {
    return (
        <button
            onClick={onClick}
            disabled={disabled}
            className={`flex-1 min-w-0 truncate px-3 py-2 text-sm rounded-xl border transition-colors disabled:opacity-40 disabled:cursor-not-allowed ${active
                ? 'border-blue-500 ring-2 ring-blue-500/20 text-gray-900 dark:text-white'
                : 'border-gray-200 dark:border-[#262626] text-gray-700 dark:text-gray-300 hover:border-gray-300 dark:hover:border-[#333]'
                } bg-gray-50 dark:bg-[#141414]`}
        >
            {children}
        </button>
    )
}

// A 24-hour track showing when each session happened during the day
function DayTimeline({ sessions, date }) {
    const dayStart = dayjs(date).startOf('day')
    const pct = (t) => Math.min(100, Math.max(0, (dayjs(t).diff(dayStart, 'minute') / 1440) * 100))
    return (
        <div>
            <div className="relative h-8 rounded-lg bg-gray-100 dark:bg-[#161616] overflow-hidden">
                {[25, 50, 75].map((p) => (
                    <div key={p} className="absolute top-0 bottom-0 w-px bg-gray-200 dark:bg-[#262626]" style={{ left: `${p}%` }} />
                ))}
                {sessions.map((s, i) => {
                    if (!s.start_time) return null
                    const left = pct(s.start_time)
                    const end = s.end_time ? pct(s.end_time) : dayjs().isSame(dayStart, 'day') ? pct(dayjs()) : left
                    const width = Math.max(end - left, 0.8)
                    return (
                        <motion.div key={s.id}
                            initial={{ scaleX: 0 }} animate={{ scaleX: 1 }}
                            transition={{ delay: 0.1 + i * 0.08, duration: 0.5, ease: [0.22, 1, 0.36, 1] }}
                            style={{ left: `${left}%`, width: `${width}%`, originX: 0 }}
                            className="absolute top-1.5 bottom-1.5 rounded-md bg-blue-500"
                            title={`Session ${i + 1}`}
                        />
                    )
                })}
            </div>
            <div className="flex justify-between mt-1.5 text-[10px] text-gray-400 tabular-nums">
                <span>12 AM</span><span>6 AM</span><span>12 PM</span><span>6 PM</span><span>12 AM</span>
            </div>
        </div>
    )
}
