'use client'
import { useState, useEffect, useMemo } from 'react'
import dynamic from 'next/dynamic'
import dayjs from 'dayjs'
import 'react-calendar/dist/Calendar.css'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { supabase } from '@/lib/supabaseClient'
import { fetchFirstAttendanceDate, getMissedDays } from '@/lib/SharedFucntions'

const Calendar = dynamic(() => import('react-calendar'), { ssr: false })

export default function CalendarSection() {
  const [attendanceDates, setAttendanceDates] = useState([])
  const [holidays, setHolidays] = useState([])
  const [currentMonth, setCurrentMonth] = useState(dayjs()) // 🗓️ track current month
  const [firstDate, setFirstDate] = useState(null)

  const holidayMap = useMemo(() => {
    const map = {}
    holidays.forEach(h => {
      if (!map[h.date]) map[h.date] = []
      map[h.date].push(h.type)
    })
    return map
  }, [holidays])

  // Missed working days (Mon–Sat, not a holiday, no attendance)
  const missedSet = useMemo(() => new Set(getMissedDays({
    month: currentMonth,
    attendedSet: new Set(attendanceDates),
    holidaySet: new Set(Object.keys(holidayMap)),
    firstDate,
  })), [currentMonth, attendanceDates, holidayMap, firstDate])

  // ✅ Fetch data for a specific month
  const fetchMonthData = async (month) => {
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) return

    const startOfMonth = month.startOf('month').format('YYYY-MM-DD')
    const endOfMonth = month.endOf('month').format('YYYY-MM-DD')

    const [{ data: attData }, { data: holData }] = await Promise.all([
      supabase.from('attendance').select('date').eq('user_id', user.id)
        .gte('date', startOfMonth).lte('date', endOfMonth),
      supabase.from('holidays').select('date, type')
        .gte('date', startOfMonth).lte('date', endOfMonth),
    ])

    setAttendanceDates(attData?.map(a => dayjs(a.date).format('YYYY-MM-DD')) || [])
    setHolidays(
      holData?.map(h => ({
        date: dayjs(h.date).format('YYYY-MM-DD'),
        type: h.type
      })) || []
    )
  }

  // ✅ Fetch data on load
  useEffect(() => {
    fetchMonthData(currentMonth)
    supabase.auth.getUser().then(({ data: { user } }) => {
      if (user) fetchFirstAttendanceDate(user.id).then(setFirstDate)
    })

    // Re-render calendar instantly when attendance is marked
    const handleMarked = (e) => {
      const d = e.detail
      setAttendanceDates((prev) => [...new Set([...prev, d])])
      setFirstDate((prev) => prev || d)
    }
    window.addEventListener('attendance-marked', handleMarked)
    return () => window.removeEventListener('attendance-marked', handleMarked)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // ✅ Refetch when month changes
  const handleActiveStartDateChange = ({ activeStartDate }) => {
    const newMonth = dayjs(activeStartDate)
    setCurrentMonth(newMonth)
    fetchMonthData(newMonth)

    // Dispatch a custom event so Dashboard stats can update too
    window.dispatchEvent(new CustomEvent('month-changed', { detail: newMonth.format('YYYY-MM') }))
  }

  // ✅ Tile color logic (classes styled by .emp-cal in globals.css)
  const tileClassName = ({ date, view }) => {
    if (view !== 'month') return null
    const d = dayjs(date).format('YYYY-MM-DD')
    const dayHolidays = holidayMap[d] || []

    // 🔵 Attendance ALWAYS wins
    if (attendanceDates.includes(d)) {
      if (dayHolidays.includes('GAZETTED')) return 'attended-holiday'
      if (dayHolidays.includes('RESTRICTED')) return 'attended-day restricted-ring'
      return 'attended-day'
    }
    if (dayHolidays.includes('GAZETTED')) return 'holiday-gazetted-ring'
    if (dayHolidays.includes('RESTRICTED')) return 'holiday-restricted-ring'
    if (missedSet.has(d)) return 'absent-day'
    return null
  }

  return (
    <section className="flex-1 flex flex-col rounded-2xl bg-white dark:bg-[#0f0f0f] border border-gray-200 dark:border-[#1f1f1f] shadow-sm p-5 sm:p-6">
      <div className="mb-3">
        <h2 className="font-semibold">Attendance calendar</h2>
        <p className="text-sm text-gray-500 dark:text-gray-400 mt-0.5">Your attendance and holidays this month</p>
      </div>

      <div className="emp-cal emp-cal--dash mb-4">
        <Calendar
          locale="en-US"
          tileClassName={tileClassName}
          onActiveStartDateChange={handleActiveStartDateChange}
          prevLabel={<ChevronLeft className="w-4 h-4" />}
          nextLabel={<ChevronRight className="w-4 h-4" />}
          prev2Label={null}
          next2Label={null}
        />
      </div>

      <div className="mt-auto pt-4 border-t border-gray-100 dark:border-[#1a1a1a] grid grid-cols-2 gap-x-4 gap-y-2.5 text-xs text-gray-600 dark:text-gray-300">
        <LegendItem swatch="bg-blue-500" label="Attendance marked" />
        <LegendItem swatch="ring-[2.5px] ring-inset ring-yellow-400" label="Restricted (optional) holiday" />
        <LegendItem swatch="ring-[2.5px] ring-inset ring-red-500" label="Gazetted holiday" />
        <LegendItem swatch="bg-gray-200 ring-[2.5px] ring-inset ring-violet-500" label="Worked on gazetted holiday" />
        <LegendItem swatch="bg-red-100 ring-1 ring-inset ring-red-300 dark:bg-red-500/15 dark:ring-red-500/40" label="Missed working day" />
      </div>
    </section>
  )
}

function LegendItem({ swatch, label }) {
  return (
    <span className="inline-flex items-center gap-2">
      <span className={`w-4 h-4 shrink-0 rounded-[5px] ${swatch}`} />
      {label}
    </span>
  )
}
