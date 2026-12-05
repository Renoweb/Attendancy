import dayjs from 'dayjs'
import { supabase } from '@/lib/supabaseClient'

// The attendance app went live in January 2026. Any attendance row dated
// before this is test/stray data and is ignored by attendance statistics.
export const TRACKING_START_DATE = '2026-01-01'

// Convert total minutes to "Xh YYm" format
export const formatMinutes = (totalMinutes) => {
    const h = Math.floor(totalMinutes / 60)
    const m = totalMinutes % 60
    return `${h}h ${m.toString().padStart(2, '0')}m`
}

// Sunday → Saturday, week range
export const getWeekRange = (date) => {
    const d = dayjs(date)
    const weekStart = d.startOf('week')   // Sunday
    const weekEnd = d.endOf('week')       // Saturday
    return {
        weekStart: weekStart.format('YYYY-MM-DD'),
        weekEnd: weekEnd.format('YYYY-MM-DD'),
    }
}

// Fetch total work session minutes for a user in a given week
export const fetchWeeklyMinutes = async (userId, date) => {
    const { weekStart, weekEnd } = getWeekRange(date)

    const { data, error } = await supabase
        .from('work_sessions')
        .select('duration_minutes')
        .eq('user_id', userId)
        .gte('date', weekStart)
        .lte('date', weekEnd)

    if (error) throw error

    const totalMinutes = data.reduce(
        (sum, s) => sum + (s.duration_minutes || 0),
        0
    )

    return {
        weekStart,
        weekEnd,
        totalMinutes,
    }
}

// First attendance date on/after the tracking start (null if none). Used so
// days before someone started aren't counted as missed.
export const fetchFirstAttendanceDate = async (userId) => {
    const { data } = await supabase
        .from('attendance')
        .select('date')
        .eq('user_id', userId)
        .gte('date', TRACKING_START_DATE)
        .order('date', { ascending: true })
        .limit(1)
    return data?.[0]?.date ? dayjs(data[0].date).format('YYYY-MM-DD') : null
}

// Missed working days in a month. A missed day is Mon–Sat, not a holiday,
// with no attendance, between the first attendance and today. Sundays and
// holidays are never missed; today only counts once it's over.
export const getMissedDays = ({ month, attendedSet, holidaySet, firstDate }) => {
    if (!firstDate) return []
    const today = dayjs().format('YYYY-MM-DD')
    let from = dayjs(month).startOf('month').format('YYYY-MM-DD')
    let to = dayjs(month).endOf('month').format('YYYY-MM-DD')
    if (from < firstDate) from = firstDate
    if (to >= today) to = dayjs().subtract(1, 'day').format('YYYY-MM-DD')
    const missed = []
    for (let d = dayjs(from); !d.isAfter(dayjs(to), 'day'); d = d.add(1, 'day')) {
        const key = d.format('YYYY-MM-DD')
        if (d.day() === 0 || holidaySet.has(key) || attendedSet.has(key)) continue
        missed.push(key)
    }
    return missed
}
